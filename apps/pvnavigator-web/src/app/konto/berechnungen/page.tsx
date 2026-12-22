import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSpeicherGrenzeCalculateUrl } from "@pv-auth/session";

import { AccountCalculations } from "@/components/account/AccountCalculations";
import { AccountShell, AccountUnavailable } from "@/components/account/AccountShell";
import { LegacyKontoRedirect } from "@/components/account/LegacyKontoRedirect";
import { getServerUser } from "@/lib/auth";
import { loadAccountCalculations, loadAccountNav } from "@/lib/accountWorkspace";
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

  const [data, evaluations, nav] = await Promise.all([
    loadAccountCalculations(user.id),
    loadAccountSpeicherwert(),
    loadAccountNav(),
  ]);
  // The check runs only for listed calculations without a saved evaluation.
  const speicherwert = data.loadError ? evaluations : await withEligibility(user.id, data.calculations, evaluations);
  const calculateUrl = getSpeicherGrenzeCalculateUrl();
  return (
    <AccountShell
      title="Meine Berechnungen"
      subtitle="Ihre gespeicherten Berichte, nach Adresse geordnet"
      nav={nav}
      // Below md the header has no room for this button.
      actions={<a href={calculateUrl} className="ac-cta ac-mobile-cta">Neue Berechnung</a>}
    >
      <LegacyKontoRedirect />
      <AccountCalculations {...data} calculateUrl={calculateUrl} speicherwert={speicherwert} />
    </AccountShell>
  );
}
