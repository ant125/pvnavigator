import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  return { ...actual, ResponsiveContainer: ({ children }: { children: unknown }) => children };
});

import { buildJobReport } from "@/server/buildReport";
import { PRICES, VALID, pricedJob } from "@/test/pricedJobFixture";

import { ReportResult, SourcePanel } from "./SpeicherwertReport";

describe("job report (real data)", () => {
  it("is labelled as the user's system, never as the sample", () => {
    const report = buildJobReport(pricedJob(), PRICES, VALID);
    const html = renderToStaticMarkup(<ReportResult report={report} />);
    expect(html).toContain("Ihre Anlage");
    expect(html).not.toContain("Referenzanlage");
    expect(html).not.toContain("nicht für Ihre Anlage");
    expect(html).toContain("Strompreis und Einspeisevergütung sind Ihre Eingaben");
    // With heat pump / EV the summary chip names the household share, not the total.
    expect(html).toContain("Haushalt · 5");
    expect(html).not.toContain("Verbrauch · ");
  });

  it("explains a missing planning size instead of drawing a marker", () => {
    const report = buildJobReport(pricedJob(), PRICES, { ...VALID, provenanceValid: false });
    const html = renderToStaticMarkup(<ReportResult report={report} />);
    expect(html).toContain("keine Planungsgröße innerhalb der verglichenen Speichergrößen");
    expect(html).not.toContain("Planungsgröße aus SPEICHERGRENZE");
  });

  it("shows roofs, heat pump and EV strategy of the source", () => {
    const report = buildJobReport(pricedJob(), PRICES, VALID);
    const html = renderToStaticMarkup(<SourcePanel source={report.source} />);
    expect(html).toContain("3 Dachflächen");
    expect(html).toContain("Luft/Wasser");
    expect(html).toContain("Heimspeicher zuerst");
    expect(html).toContain("Haushaltsstrom pro Jahr");
  });

  it("lets a long address wrap while the figures stay on one line", () => {
    const report = buildJobReport(pricedJob(), PRICES, VALID);
    const address = "Beispielstraße 44, 86154 Augsburg–Oberhausen, Deutschland";
    const html = renderToStaticMarkup(
      <SourcePanel source={{ ...report.source, locationLabel: address }} />,
    );
    const values = [...html.matchAll(/<dd class="([^"]*)">([^<]*)</g)].map((m) => ({
      nowrap: m[1].split(" ").includes("whitespace-nowrap"),
      text: m[2],
    }));
    expect(values.filter((v) => !v.nowrap).map((v) => v.text)).toEqual([address]);
    expect(values.length).toBeGreaterThan(1);
  });

  it("notes the years in which the backup reserve takes all remaining capacity of the selected size", () => {
    // Reserve 2.5 kWh: 3 kWh × s_t ≤ 2.5 from year 9 (s_9 = 0.83); 4 kWh never.
    const report = buildJobReport(pricedJob({ reserveKwh: 2.5 }), PRICES, { ...VALID, provenanceValid: false });
    expect(report.reserveCoverage).toEqual([
      { nominalCapacityKwh: 3, operatingYears: [9, 10, 11, 12, 13, 14, 15], maxUsableCapacityKwh: 2.5 },
    ]);
    // Without a planning size the first compared size (3 kWh) is selected.
    const html = renderToStaticMarkup(<ReportResult report={report} />);
    expect(html).toContain('data-testid="reserve-coverage-note"');
    expect(html).toContain("In den Betriebsjahren 9–15 ist die");
    expect(html).toContain("höchstens 2,5\u00a0kWh");
    expect(html).toContain("Notstromreserve von 2,5\u00a0kWh");
    // Selected planning size (9 kWh) is not affected: no note.
    const planned = buildJobReport(pricedJob({ reserveKwh: 2.5 }), PRICES, VALID);
    expect(renderToStaticMarkup(<ReportResult report={planned} />)).not.toContain("reserve-coverage-note");
    // Default reserve (1 kWh): no size is affected.
    expect(buildJobReport(pricedJob(), PRICES, VALID).reserveCoverage).toEqual([]);
  });
});
