import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { InvoiceHistoryCard } from "./InvoiceHistoryCard";

describe("InvoiceHistoryCard", () => {
  it("posts to the invoice portal without a customer id or subscription action", () => {
    const html = renderToStaticMarkup(<InvoiceHistoryCard availability="available" />);
    expect(html).toContain("Rechnungen ansehen");
    expect(html).toContain('action="/api/billing/invoices"');
    expect(html).toContain("Ihre bisherigen Rechnungen bleiben verfügbar.");
    expect(html).not.toContain("Kündigung");
    expect(html).not.toContain("/api/billing/portal");
    expect(html).not.toContain("/api/billing/checkout");
    expect(html).not.toContain("Abo verwalten");
    expect(html).not.toContain("name=\"customer\"");
    expect(html).not.toContain("stripe_customer");
  });

  it("distinguishes no invoices from a failed check and offers the portal in neither case", () => {
    const none = renderToStaticMarkup(<InvoiceHistoryCard availability="none" />);
    const unknown = renderToStaticMarkup(<InvoiceHistoryCard availability="unknown" />);
    expect(none).toContain("Für dieses Konto liegen keine Rechnungen vor.");
    expect(unknown).toContain("lässt sich gerade nicht prüfen");
    expect(unknown).not.toContain("keine Rechnungen");
    for (const html of [none, unknown]) expect(html).not.toContain("/api/billing");
  });

  it("shows why the invoices could not be opened", () => {
    const html = renderToStaticMarkup(<InvoiceHistoryCard availability="available" hint="Hinweistext" />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Hinweistext");
    expect(html).toContain("Rechnungen ansehen");
  });
});
