import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SPEICHERWERT_ACTION_LABEL, SpeicherwertAction } from "./SpeicherwertAction";

const ID = "68d070b0-9b45-488f-9d92-1522e91b6d01";
const URL = `https://speicherwert.pvnavigator.de/berechnung/${ID}`;
const render = (props: Partial<Parameters<typeof SpeicherwertAction>[0]> = {}) =>
  renderToStaticMarkup(
    <SpeicherwertAction calculationId={ID} sourceStatus="usable" robustnessPending={false} {...props} />,
  );

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SPEICHERWERT_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("SpeicherwertAction", () => {
  it("links to tariff entry of exactly this calculation", () => {
    const html = render();
    expect(html).toContain(`href="${URL}"`);
    expect(html).toContain(SPEICHERWERT_ACTION_LABEL);
    expect(html).not.toContain("target=");
  });

  it("stays available when the compatibility check itself failed", () => {
    expect(render({ sourceStatus: "unknown" })).toContain(`href="${URL}"`);
  });

  it("asks for a recalculation instead of linking an outdated report", () => {
    const html = render({ sourceStatus: "recalculation-required" });
    expect(html).toContain("Neuberechnung nötig");
    expect(html).toContain("„Eingaben");
    expect(html).not.toContain("href=");
    expect(html).not.toContain(SPEICHERWERT_ACTION_LABEL);
  });

  it("waits for the robustness analysis that runs in this tab", () => {
    const html = render({ robustnessPending: true });
    expect(html).toContain("disabled");
    expect(html).not.toContain("href=");
    expect(html).toContain("sobald die Robustheitsanalyse abgeschlossen ist");
  });

  it("shows nothing for a result that was not saved", () => {
    expect(render({ calculationId: null })).toBe("");
    expect(render({ calculationId: "calc-pending" })).toBe("");
  });
});
