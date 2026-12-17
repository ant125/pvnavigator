import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSpeicherGrenzeCalculateUrl } from "@pv-auth/session";

import { AccountCalculations } from "@/components/account/AccountCalculations";
import { AccountShell, AccountUnavailable } from "@/components/account/AccountShell";
import { getServerUser } from "@/lib/auth";
import { loadAccountWorkspace } from "@/lib/accountWorkspace";
import { loadAccountSpeicherwert, withEligibility } from "@/lib/speicherwertSummaries";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Meine Berechnungen | Mein Konto | PVNAVIGATOR_",
  description: "Gespeicherte PVNAVIGATOR_-Berechnungen und Berichte.",
};

export default async function BerechnungenPage() {
  if (!isSupabaseConfigured()) return <AccountUnavailable />;
  const user = await getServerUser();
  if (!user?.email) redirect("/anmelden?next=/konto/berechnungen");

  const [workspace, evaluations] = await Promise.all([loadAccountWorkspace(user.id), loadAccountSpeicherwert()]);
  // The check runs only for listed calculations without a saved evaluation.
  const speicherwert = workspace.loadError ? evaluations : await withEligibility(user.id, workspace.calculations, evaluations);
  return (
    <AccountShell
      title="Meine Berechnungen"
      subtitle="Technische und finanzielle Berichte, nach Adresse geordnet."
      unread={workspace.feedbackUnread}
      actions={<a href={getSpeicherGrenzeCalculateUrl()} className="ac-btn ac-btn--sg is-solid">Neue Berechnung <span aria-hidden="true">↗</span></a>}
    >
      <AccountCalculations
        calculations={workspace.calculations}
        calculateUrl={getSpeicherGrenzeCalculateUrl()}
        loadError={workspace.loadError}
        trustpilotShow={workspace.trustpilotShow}
        trustpilotRecordShown={workspace.trustpilotRecordShown}
        speicherwert={speicherwert}
      />
    </AccountShell>
  );
}
