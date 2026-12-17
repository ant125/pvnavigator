import { describe, expect, it } from "vitest";

import { urlWithEvaluation, urlWithPrices } from "./urlState";

const PAGE = "https://speicherwert.pvnavigator.de/berechnung/ab0b27a9-30a1-469c-99ca-679aa597f80f";
const JOB = "33333333-3333-4333-8333-333333333333";
const OLD = "44444444-4444-4444-8444-444444444444";
const NEW = "55555555-5555-4555-8555-555555555555";

describe("calculation URL", () => {
  it("names the stored evaluation after pricing and drops the prices, so a reload only reads", () => {
    const running = urlWithPrices(PAGE, { importCtPerKwh: 32.55, feedInCtPerKwh: 7.86 });
    expect(running.search).toBe("?strompreis=32%2C55&einspeisung=7%2C86");
    const done = urlWithEvaluation(running.href, { jobId: JOB, pricingId: OLD });
    expect(done.href).toBe(`${PAGE}?auftrag=${JOB}&bewertung=${OLD}`);
  });

  it("replaces the evaluation after a tariff change and keeps unrelated parameters", () => {
    const reprice = urlWithPrices(`${PAGE}?auftrag=${JOB}&bewertung=${OLD}&utm=x`, { importCtPerKwh: 40, feedInCtPerKwh: 0 });
    // While the new prices run, the old evaluation is no longer named.
    expect(reprice.searchParams.get("bewertung")).toBeNull();
    expect(reprice.searchParams.get("utm")).toBe("x");
    const done = urlWithEvaluation(reprice.href, { jobId: JOB, pricingId: NEW });
    expect([...done.searchParams.keys()].sort()).toEqual(["auftrag", "bewertung", "utm"]);
    expect(done.searchParams.get("bewertung")).toBe(NEW);
  });
});
