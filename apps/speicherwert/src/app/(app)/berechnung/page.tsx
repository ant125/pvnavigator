import type { Metadata } from "next";
import { getServerUser } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isCalculationEnabled } from "@/server/config";
import { serverReadiness } from "@/server/readiness";
import { createServiceRoleClient } from "@/server/serviceClient";
import { loadSourceList } from "@/server/sourceList";
import { StartPage, type StartView } from "@/start/StartPage";

export const metadata: Metadata = {
  title: "Berechnung wählen | SPEICHERWERT",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

async function startView(): Promise<StartView> {
  // Logged on every fresh evaluation, also while the flow is off: rollout step 4
  // (docs/deploy.md) reads the deployment's readiness from this log line.
  const readiness = await serverReadiness();
  if (!isCalculationEnabled()) return { kind: "disabled" };

  const user = await getServerUser();
  if (!user) return { kind: "signed-out" };

  const service = createServiceRoleClient();
  if (!readiness.ready || !service) return { kind: "unavailable" };

  const list = await loadSourceList(await createServerSupabaseClient(), service, user.id);
  return list ? { kind: "list", list } : { kind: "load-failed" };
}

/** Calculation entry workspace; the product landing page lives at `/`. */
export default async function CalculationWorkspace() {
  return <StartPage view={await startView()} />;
}
