import { BillingPostButton } from "@/components/tariffs/BillingPostButton";
import type { InvoiceAvailability } from "@/lib/accountWorkspace";

const TEXT: Record<InvoiceAvailability, string> = {
  available: "Ihre bisherigen Rechnungen bleiben verfügbar.",
  none: "Für dieses Konto liegen keine Rechnungen vor.",
  unknown: "Ob Rechnungen vorliegen, lässt sich gerade nicht prüfen. Bitte laden Sie die Seite später erneut.",
};

/** Opens the invoice-history portal, offered only when this account has invoices. */
export function InvoiceHistoryCard({
  availability,
  hint = null,
}: {
  availability: InvoiceAvailability;
  /** Answer of a previous attempt to open the invoices. */
  hint?: string | null;
}) {
  return (
    <div className="ac-panel-body ac-prose" data-invoices={availability}>
      {hint ? <p role="status" className="hub-notice">{hint}</p> : null}
      {hint === TEXT[availability] ? null : <p>{TEXT[availability]}</p>}
      {availability === "available" ? (
        <div className="mt-4 w-full max-w-[22.5rem]">
          <BillingPostButton
            action="/api/billing/invoices"
            label="Rechnungen ansehen"
            pendingLabel="Wird geöffnet…"
            tone="ghost"
          />
        </div>
      ) : null}
    </div>
  );
}
