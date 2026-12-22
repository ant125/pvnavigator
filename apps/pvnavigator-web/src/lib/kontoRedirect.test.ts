import { describe, expect, it } from "vitest";

import { INVOICE_HISTORY_HINTS } from "./billing/invoicePortal";
import { kontoRedirectTarget } from "./kontoRedirect";

describe("/konto", () => {
  it("opens the calculations by default", () => {
    expect(kontoRedirectTarget()).toBe("/konto/berechnungen");
    expect(kontoRedirectTarget({ profil: "x", hinweis: "unbekannt" })).toBe("/konto/berechnungen");
    expect(kontoRedirectTarget({ hinweis: "constructor" })).toBe("/konto/berechnungen");
  });

  it("keeps the answers of the profile form and of the invoice portal", () => {
    expect(kontoRedirectTarget({ profil: "gespeichert" })).toBe("/konto/profil?profil=gespeichert");
    expect(kontoRedirectTarget({ profil: ["ungueltig"] })).toBe("/konto/profil?profil=ungueltig");
    const hints = Object.keys(INVOICE_HISTORY_HINTS);
    expect(hints.length).toBeGreaterThan(0);
    for (const hint of hints) expect(kontoRedirectTarget({ hinweis: hint })).toBe(`/konto/profil?hinweis=${hint}#rechnungen`);
  });
});
