/**
 * Integration tests of the geocoding limiter against the LOCAL Supabase
 * database (127.0.0.1:54322, the documented local default credentials).
 * Needs supabase/pvshadow-guard/20261225190000_pvshadow_geocode_guard.sql
 * applied locally (see supabase/pvshadow-guard/README.md).
 * Any other database is refused. Like the other local-Supabase test files in
 * this repository, these tests fail (not skip) when the local stack is down.
 *
 * For the run, the NOLOGIN role pvshadow_guard_client gets LOGIN with a random
 * password; afterwards it is set back to NOLOGIN without a password. The
 * guard tables are emptied before each test.
 */
import { randomBytes } from "node:crypto";

import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { admitGeocodeRequest, closeGuardConnection, GUARD_DATABASE_URL_ENV } from "./admission";

const HOST = "127.0.0.1";
const PORT = 54322;
const ADMIN_URL = `postgresql://postgres:postgres@${HOST}:${PORT}/postgres`;

type Sql = ReturnType<typeof postgres>;
type Row = { outcome: string; retry_after_seconds: number };

let admin: Sql;
let clientPool: Sql;
let clientUrl: string;

function assertLocal(url: string) {
  const parsed = new URL(url);
  if (parsed.hostname !== HOST || parsed.port !== String(PORT)) {
    throw new Error("guard database tests run only against the local Supabase database");
  }
}

const newHash = () => randomBytes(32);
const hex = (hash: Buffer) => hash.toString("hex");

async function asOwner<T>(work: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return (await admin.begin(async (tx) => {
    await tx`set local role pvshadow_guard_owner`;
    return work(tx);
  })) as T;
}

async function clean() {
  await asOwner(async (tx) => {
    await tx`delete from pvshadow_guard.client_requests`;
    await tx`delete from pvshadow_guard.daily_budget`;
  });
}

async function admit(sql: Sql, hash: Buffer): Promise<Row> {
  const rows = await sql<Row[]>`
    select outcome, retry_after_seconds
      from pvshadow_guard.admit_request(decode(${hex(hash)}::text, 'hex'))
  `;
  return rows[0];
}

async function insertPast(hash: Buffer, count: number, startMinutesAgo: number) {
  await asOwner(
    (tx) => tx`
      insert into pvshadow_guard.client_requests (client_hash, requested_at)
      select decode(${hex(hash)}::text, 'hex'), now() - make_interval(mins => ${startMinutesAgo}::int + g)
        from generate_series(0, ${count - 1}::int) g
    `
  );
}

async function counts(hash?: Buffer) {
  return asOwner(async (tx) => {
    const [clientRows] = hash
      ? await tx<{ n: number }[]>`select count(*)::int as n from pvshadow_guard.client_requests where client_hash = decode(${hex(hash)}::text, 'hex')`
      : await tx<{ n: number }[]>`select count(*)::int as n from pvshadow_guard.client_requests`;
    const [budget] = await tx<{ reserved: number | null }[]>`
      select (select reserved from pvshadow_guard.daily_budget
               where budget_day = (now() at time zone 'Europe/Berlin')::date) as reserved
    `;
    return { rows: clientRows.n, reserved: budget.reserved ?? 0 };
  });
}

async function sqlState(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

beforeAll(async () => {
  assertLocal(ADMIN_URL);
  admin = postgres(ADMIN_URL, { max: 2, onnotice: () => undefined });
  // Hex only, so it is safe inside the ALTER ROLE literal.
  const password = randomBytes(24).toString("hex");
  await admin.unsafe(`alter role pvshadow_guard_client login password '${password}'`);
  clientUrl = `postgresql://pvshadow_guard_client:${password}@${HOST}:${PORT}/postgres`;
  assertLocal(clientUrl);
  // Real parallelism: 15 connections (the role allows 20).
  clientPool = postgres(clientUrl, { max: 15, prepare: false, onnotice: () => undefined });
  process.env[GUARD_DATABASE_URL_ENV] = clientUrl;
});

afterAll(async () => {
  delete process.env[GUARD_DATABASE_URL_ENV];
  await closeGuardConnection();
  await clientPool?.end({ timeout: 2 });
  if (admin) {
    await clean();
    await admin.unsafe("alter role pvshadow_guard_client nologin password null");
    await admin.end({ timeout: 2 });
  }
});

beforeEach(async () => {
  await clean();
});

describe("admit_request limits", () => {
  it("admits a request, stores only the hash and reserves one budget unit", async () => {
    const hash = newHash();
    expect(await admit(clientPool, hash)).toEqual({ outcome: "admitted", retry_after_seconds: 0 });
    expect(await counts(hash)).toEqual({ rows: 1, reserved: 1 });
  });

  it("allows 10 requests per minute; limited requests do not consume the budget", async () => {
    const hash = newHash();
    for (let i = 0; i < 10; i++) expect((await admit(clientPool, hash)).outcome).toBe("admitted");
    const limited = await admit(clientPool, hash);
    expect(limited.outcome).toBe("client_limited");
    expect(limited.retry_after_seconds).toBeGreaterThanOrEqual(1);
    expect(limited.retry_after_seconds).toBeLessThanOrEqual(60);
    expect(await counts(hash)).toEqual({ rows: 10, reserved: 10 });
    // Another client is unaffected.
    expect((await admit(clientPool, newHash())).outcome).toBe("admitted");
  });

  it("allows 40 requests per hour", async () => {
    const hash = newHash();
    await insertPast(hash, 39, 2); // 2..40 minutes ago
    expect((await admit(clientPool, hash)).outcome).toBe("admitted");
    const limited = await admit(clientPool, hash);
    expect(limited.outcome).toBe("client_limited");
    // Oldest row in the hour is 40 min old: about 20 min until a slot frees.
    expect(limited.retry_after_seconds).toBeGreaterThan(19 * 60 - 10);
    expect(limited.retry_after_seconds).toBeLessThanOrEqual(20 * 60 + 10);
  });

  it("allows 100 requests per 24 hours", async () => {
    const hash = newHash();
    await insertPast(hash, 99, 120); // 2 h .. ~3.6 h ago
    expect((await admit(clientPool, hash)).outcome).toBe("admitted");
    const limited = await admit(clientPool, hash);
    expect(limited.outcome).toBe("client_limited");
    const oldestMinutesAgo = 120 + 98;
    const expected = (24 * 60 - oldestMinutesAgo) * 60;
    expect(Math.abs(limited.retry_after_seconds - expected)).toBeLessThan(30);
  });

  it("ignores and deletes records older than 24 hours", async () => {
    const hash = newHash();
    await insertPast(hash, 100, 25 * 60);
    expect((await admit(clientPool, hash)).outcome).toBe("admitted");
    expect((await counts(hash)).rows).toBe(1);
  });

  it("stops at 250 requests per day globally, also for new clients", async () => {
    await asOwner(
      (tx) => tx`
        insert into pvshadow_guard.daily_budget (budget_day, reserved)
        values ((now() at time zone 'Europe/Berlin')::date, 249)
      `
    );
    expect((await admit(clientPool, newHash())).outcome).toBe("admitted");
    const exhausted = await admit(clientPool, newHash());
    expect(exhausted.outcome).toBe("budget_exhausted");
    expect(exhausted.retry_after_seconds).toBeGreaterThan(0);
    expect(exhausted.retry_after_seconds).toBeLessThanOrEqual(25 * 3600);
    expect((await counts()).reserved).toBe(250);
    // A repeated attempt (retry) does not get through either.
    expect((await admit(clientPool, newHash())).outcome).toBe("budget_exhausted");
    expect((await counts()).rows).toBe(1);
  });
});

describe("admit_request under concurrency", () => {
  it("admits exactly 10 of 30 parallel requests of one client", async () => {
    const hash = newHash();
    const results = await Promise.all(Array.from({ length: 30 }, () => admit(clientPool, hash)));
    const admitted = results.filter((r) => r.outcome === "admitted").length;
    const limited = results.filter((r) => r.outcome === "client_limited").length;
    expect({ admitted, limited }).toEqual({ admitted: 10, limited: 20 });
    expect(await counts(hash)).toEqual({ rows: 10, reserved: 10 });
  });

  it("admits exactly 250 of 300 parallel requests of distinct clients", async () => {
    const results = await Promise.all(Array.from({ length: 300 }, () => admit(clientPool, newHash())));
    const admitted = results.filter((r) => r.outcome === "admitted").length;
    const exhausted = results.filter((r) => r.outcome === "budget_exhausted").length;
    expect({ admitted, exhausted }).toEqual({ admitted: 250, exhausted: 50 });
    expect(await counts()).toEqual({ rows: 250, reserved: 250 });
  });

  it("keeps the limits through the application module", async () => {
    const hash = newHash();
    const results = await Promise.all(Array.from({ length: 15 }, () => admitGeocodeRequest(hash)));
    expect(results.filter((r) => r.outcome === "admitted")).toHaveLength(10);
    expect(results.filter((r) => r.outcome === "client_limited")).toHaveLength(5);
  });
});

describe("guard database permissions", () => {
  it("the client role can only call admit_request", async () => {
    const forbidden = [
      clientPool`select * from pvshadow_guard.client_requests`,
      clientPool`select * from pvshadow_guard.daily_budget`,
      clientPool`update pvshadow_guard.daily_budget set reserved = 0`,
      clientPool`insert into pvshadow_guard.daily_budget (budget_day, reserved) values (current_date + 1, 0)`,
      clientPool`delete from pvshadow_guard.client_requests`,
      clientPool`select pvshadow_guard.purge_expired()`,
      clientPool`select count(*) from public.calculations`,
      clientPool`select count(*) from auth.users`,
      clientPool.unsafe("set role pvshadow_guard_owner"),
      clientPool.unsafe("set role postgres"),
      clientPool.unsafe("create table pvshadow_guard.x (id int)"),
      clientPool.unsafe("create function pvshadow_guard.f() returns int language sql as 'select 1'"),
      clientPool`select cron.schedule('x', '* * * * *', 'select 1')`,
    ];
    for (const query of forbidden) expect(await sqlState(query)).toBe("42501");
  });

  it("anon, authenticated, service_role and authenticator have no access", async () => {
    for (const role of ["anon", "authenticated", "service_role", "authenticator"]) {
      for (const statement of [
        "select * from pvshadow_guard.admit_request(decode(repeat('ab', 32), 'hex'))",
        "select count(*) from pvshadow_guard.client_requests",
        "select count(*) from pvshadow_guard.daily_budget",
        "select pvshadow_guard.purge_expired()",
      ]) {
        const state = await sqlState(
          admin.begin(async (tx) => {
            await tx.unsafe(`set local role ${role}`);
            await tx.unsafe(statement);
          })
        );
        expect(state, `${role}: ${statement}`).toBe("42501");
      }
    }
  });

  it("limits cannot be chosen by the caller and hashes are validated", async () => {
    const definition = await admin<{ args: string }[]>`
      select pg_get_function_arguments('pvshadow_guard.admit_request(bytea)'::regprocedure) as args
    `;
    expect(definition[0].args).toBe("p_client_hash bytea");
    expect(await sqlState(clientPool`select * from pvshadow_guard.admit_request(decode(repeat('ab', 31), 'hex'))`)).toBe("22023");
    expect(await sqlState(clientPool`select * from pvshadow_guard.admit_request(null)`)).toBe("22023");
  });

  it("purge_expired removes old records and the hourly job is scheduled", async () => {
    const old = newHash();
    const fresh = newHash();
    await insertPast(old, 5, 25 * 60);
    await insertPast(fresh, 3, 10);
    await asOwner(
      (tx) => tx`
        insert into pvshadow_guard.daily_budget (budget_day, reserved)
        values ((now() at time zone 'Europe/Berlin')::date - 91, 17)
      `
    );
    const [{ purged }] = await admin<{ purged: number }[]>`select pvshadow_guard.purge_expired() as purged`;
    expect(purged).toBe(6);
    expect((await counts(old)).rows).toBe(0);
    expect((await counts(fresh)).rows).toBe(3);
    const jobs = await admin<{ schedule: string; command: string }[]>`
      select schedule, command from cron.job where jobname = 'pvshadow-guard-purge'
    `;
    expect(jobs).toEqual([{ schedule: "23 * * * *", command: "select pvshadow_guard.purge_expired()" }]);
  });
});

describe("admitGeocodeRequest fails closed", () => {
  async function withUrl(url: string | undefined, run: () => Promise<void>) {
    await closeGuardConnection();
    if (url === undefined) delete process.env[GUARD_DATABASE_URL_ENV];
    else process.env[GUARD_DATABASE_URL_ENV] = url;
    try {
      await run();
    } finally {
      await closeGuardConnection();
      process.env[GUARD_DATABASE_URL_ENV] = clientUrl;
    }
  }

  it("when not configured", async () => {
    await withUrl(undefined, async () => {
      const failures: string[] = [];
      expect(await admitGeocodeRequest(newHash(), (f) => failures.push(f))).toEqual({ outcome: "unavailable" });
      expect(failures).toEqual(["not_configured"]);
    });
  });

  it("when the database is unreachable", async () => {
    await withUrl(clientUrl.replace(`:${PORT}/`, ":9/"), async () => {
      const failures: string[] = [];
      expect(await admitGeocodeRequest(newHash(), (f) => failures.push(f))).toEqual({ outcome: "unavailable" });
      expect(failures).toEqual(["query_failed"]);
    });
  });

  it("when the password is wrong", async () => {
    const wrong = new URL(clientUrl);
    wrong.password = "wrong-password";
    await withUrl(wrong.toString(), async () => {
      const failures: Array<[string, string | undefined]> = [];
      expect(await admitGeocodeRequest(newHash(), (f, s) => failures.push([f, s]))).toEqual({ outcome: "unavailable" });
      expect(failures).toEqual([["query_failed", "28P01"]]);
    });
  });

  it("refuses any user other than the guard client role", async () => {
    await withUrl(ADMIN_URL, async () => {
      const failures: string[] = [];
      expect(await admitGeocodeRequest(newHash(), (f) => failures.push(f))).toEqual({ outcome: "unavailable" });
      expect(failures).toEqual(["not_configured"]);
    });
    expect((await counts()).rows).toBe(0);
  });

  it("rejects a malformed hash without a database call", async () => {
    const failures: string[] = [];
    expect(await admitGeocodeRequest(randomBytes(16), (f) => failures.push(f))).toEqual({ outcome: "unavailable" });
    expect(failures).toEqual(["unexpected_result"]);
    expect((await counts()).rows).toBe(0);
  });
});
