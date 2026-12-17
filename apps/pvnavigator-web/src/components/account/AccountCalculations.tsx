import { financialSlot, SPEICHERWERT_OFF, type AccountSpeicherwert, type FinancialSlot } from "@/lib/accountReports";
import type { CalculationListRow } from "@/lib/calculationsList";
import { AccountSection } from "./AccountUi";
import { CalculationsEmptyState, CalculationsHistory } from "./CalculationsHistory";
import { TrustpilotInvitation } from "./TrustpilotInvitation";

/** Financial-report state per calculation, decided here on the server (links use server env). */
export function financialSlots(rows: readonly CalculationListRow[], speicherwert: AccountSpeicherwert): Record<string, FinancialSlot> | null {
  if (speicherwert.kind === "off") return null;
  return Object.fromEntries(rows.map((row) => [row.id.toLowerCase(), financialSlot(row, speicherwert)]));
}

export function AccountCalculations({
  calculations,
  calculateUrl,
  loadError = false,
  trustpilotShow = false,
  trustpilotRecordShown = false,
  speicherwert = SPEICHERWERT_OFF,
}: {
  calculations: CalculationListRow[];
  calculateUrl: string;
  loadError?: boolean;
  trustpilotShow?: boolean;
  trustpilotRecordShown?: boolean;
  speicherwert?: AccountSpeicherwert;
}) {
  const count = loadError ? "—" : String(calculations.length);
  return (
    <div className="ac-overview">
      <AccountSection
        number={1}
        id="calculations-heading"
        title="Meine Berechnungen"
        aside={<span>{count} {calculations.length === 1 && !loadError ? "Berechnung" : "Berechnungen"}</span>}
      >
        {loadError ? (
          <p role="alert" className="ac-inline-notice">Die Berechnungen konnten nicht geladen werden. Bitte laden Sie die Seite erneut.</p>
        ) : calculations.length ? (
          <CalculationsHistory rows={calculations} slots={financialSlots(calculations, speicherwert)} />
        ) : (
          <CalculationsEmptyState calculateUrl={calculateUrl} />
        )}
        <TrustpilotInvitation show={trustpilotShow && !loadError} recordShown={trustpilotRecordShown} />
      </AccountSection>
    </div>
  );
}
