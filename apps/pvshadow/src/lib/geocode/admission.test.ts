import { describe, expect, it } from "vitest";

import { guardConnectionSettings } from "./admission";

const CA = "-----BEGIN CERTIFICATE-----\nMIIBfakeFAKEfake\n-----END CERTIFICATE-----";
const POOLER = "postgresql://pvshadow_guard_client.abcdefghijklmnop:pw@aws-0-eu-central-1.pooler.supabase.com:6543/postgres";

describe("guardConnectionSettings", () => {
  it("uses no TLS only for the local database", () => {
    expect(guardConnectionSettings("postgresql://pvshadow_guard_client:pw@127.0.0.1:54322/postgres", undefined)).toEqual({ ssl: false });
    expect(guardConnectionSettings("postgres://pvshadow_guard_client:pw@localhost:54322/postgres", undefined)).toEqual({ ssl: false });
  });

  it("requires a CA certificate for remote hosts and then verifies the server", () => {
    expect(guardConnectionSettings(POOLER, undefined)).toBeNull();
    expect(guardConnectionSettings(POOLER, "")).toBeNull();
    expect(guardConnectionSettings(POOLER, "not a certificate")).toBeNull();
    expect(guardConnectionSettings(POOLER, CA)).toEqual({ ssl: { ca: CA, rejectUnauthorized: true } });
    expect(guardConnectionSettings(POOLER, CA.replace(/\n/g, "\\n"))).toEqual({ ssl: { ca: CA, rejectUnauthorized: true } });
  });

  it("accepts only the guard client role, with or without the pooler project suffix", () => {
    expect(guardConnectionSettings(POOLER.replace("pvshadow_guard_client.", "postgres."), CA)).toBeNull();
    expect(guardConnectionSettings(POOLER.replace("pvshadow_guard_client.abcdefghijklmnop", "service_role"), CA)).toBeNull();
    expect(guardConnectionSettings(POOLER.replace("pvshadow_guard_client.", "pvshadow_guard_clientX."), CA)).toBeNull();
    expect(guardConnectionSettings("postgresql://pvshadow_guard_client:pw@db.example.supabase.co:5432/postgres", CA)).not.toBeNull();
  });

  it("refuses URLs whose parameters could change TLS or the connection", () => {
    for (const suffix of ["?sslmode=disable", "?sslmode=require", "?sslrootcert=/etc/passwd", "#x"]) {
      expect(guardConnectionSettings(POOLER + suffix, CA)).toBeNull();
    }
    expect(guardConnectionSettings("mysql://pvshadow_guard_client:pw@host/db", CA)).toBeNull();
    expect(guardConnectionSettings("not a url", CA)).toBeNull();
  });
});
