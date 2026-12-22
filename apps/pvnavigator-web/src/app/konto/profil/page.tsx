import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AccessCard } from "@/components/account/AccessCard";
import { AccountShell, AccountUnavailable } from "@/components/account/AccountShell";
import { AccountSection } from "@/components/account/AccountUi";
import { InvoiceHistoryCard } from "@/components/account/InvoiceHistoryCard";
import { ProfilePanel } from "@/components/account/ProfilePanel";
import { getServerUser } from "@/lib/auth";
import { loadAccountNav, loadAccountProfile, loadInvoiceAvailability } from "@/lib/accountWorkspace";
import { INVOICE_HISTORY_HINTS } from "@/lib/billing/invoicePortal";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Profil & Rechnungen | Mein Konto | PVNAVIGATOR_",
  description: "Profil, Zugang und Rechnungen des PVNAVIGATOR_-Kontos.",
};

type Param = string | string[] | undefined;
type SearchParams = Promise<{ profil?: Param; hinweis?: Param }>;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

export default async function ProfilPage({ searchParams }: { searchParams: SearchParams }) {
  if (!isSupabaseConfigured()) return <AccountUnavailable />;
  const user = await getServerUser();
  if (!user?.email) redirect("/anmelden?next=/konto/profil");

  const params = await searchParams;
  const profileKey = first(params.profil);
  const profileStatus = profileKey === "gespeichert" ? "saved" : profileKey === "ungueltig" ? "invalid" : null;
  const hintKey = first(params.hinweis);
  const invoiceHint = hintKey && Object.hasOwn(INVOICE_HISTORY_HINTS, hintKey) ? INVOICE_HISTORY_HINTS[hintKey] : null;
  const [profile, invoices, nav] = await Promise.all([
    loadAccountProfile(user.id),
    loadInvoiceAvailability(user.id),
    loadAccountNav(),
  ]);

  return (
    <AccountShell
      title="Profil & Rechnungen"
      subtitle="Ihre persönlichen Daten, Ihr Zugang und Ihre Rechnungen"
      nav={nav}
    >
      <div className="ac-profile-grid">
        <AccountSection number={1} id="profile-heading" title="Persönliche Daten">
          <ProfilePanel email={user.email} profile={profile} status={profileStatus} />
        </AccountSection>
        <div className="ac-stack">
          <AccountSection number={2} id="zugang" title="Zugang">
            <AccessCard />
          </AccountSection>
          <AccountSection number={3} id="rechnungen" title="Rechnungen">
            <InvoiceHistoryCard availability={invoices} hint={invoiceHint} />
          </AccountSection>
        </div>
      </div>
    </AccountShell>
  );
}
