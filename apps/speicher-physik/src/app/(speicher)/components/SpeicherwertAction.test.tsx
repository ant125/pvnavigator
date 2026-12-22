import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  SPEICHERWERT_ACTION_LABEL,
  SPEICHERWERT_SECTION_TITLE,
  SpeicherwertAction,
} from "./SpeicherwertAction";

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
    expect(SPEICHERWERT_ACTION_LABEL).toBe("In SPEICHERWERT weiterrechnen");
    expect(html).toContain(SPEICHERWERT_ACTION_LABEL);
    expect(html).not.toContain("target=");
  });

  it("is a separate, secondary section with its own heading and explanation", () => {
    const html = render();
    expect(html).toMatch(/^<section aria-labelledby="speicherwert-handoff-heading" class="[^"]*border-t/);
    expect(html).toContain(`<h2 id="speicherwert-handoff-heading"`);
    expect(html).toContain(SPEICHERWERT_SECTION_TITLE);
    expect(html).toContain(
      "SPEICHERWERT ist eine separate Anwendung. Sie übernimmt die Daten aus diesem Bericht und berechnet den finanziellen Nutzen anhand Ihres Strompreises und Ihrer Einspeisevergütung.",
    );
    const link = html.slice(html.indexOf("<a "), html.indexOf("</a>"));
    expect(link).toContain("border-line-strong");
    expect(link).not.toContain("bg-accent");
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
    expect(html).toContain(SPEICHERWERT_SECTION_TITLE);
    expect(html).not.toContain("übernimmt die Daten");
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
