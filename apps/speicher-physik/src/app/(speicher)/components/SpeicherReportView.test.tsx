import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children?: ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/SpeicherChart", () => ({
  default: () => <div>speicher-chart</div>,
}));

vi.mock("@/app/home-demo/EnergyDemo", () => ({
  default: ({
    dayProfiles,
  }: {
    dayProfiles?: { weatherYear?: number; technicalCapacityKwh?: number } | null;
  }) => (
    <div>
      energy-demo
      {dayProfiles
        ? ` year-${dayProfiles.weatherYear} capacity-${dayProfiles.technicalCapacityKwh}`
        : " demo"}
    </div>
  ),
}));

import {
  SpeicherReportView,
  type SpeicherReportViewProps,
} from "./SpeicherReportView";
import { formatQuantityWithUnit } from "@/lib/formatQuantityDe";
import { formatEvKwh } from "@/lib/evReportPresentation";
import { commuterEvInput } from "@/test/evFixtures";
import {
  buildEvCalculationMeta,
  resolveEvLoadComponentForYear,
} from "@/load/resolveEvLoadComponent";
import { RESULT_SECTION_IDS } from "../calculate/resultNav";
import type { SpeicherGrenzPayload } from "@/lib/calculateSpeicherResult";
import type { WpuqRobustnessPayload } from "@/lib/wpuqRobustnessStats";

const range = {
  min: 5,
  max: 7,
  median: 6,
  p25: 5,
  p75: 6,
};

const speicherGrenz: SpeicherGrenzPayload = {
  batterySizes: [5, 6, 7, 8],
  average: { 5: 2100, 6: 2200, 7: 2280, 8: 2400 },
  averageBatteryChargedKwh: { 5: 400, 6: 450, 7: 500, 8: 540 },
  averageBatteryDischargedKwh: { 5: 1240, 6: 1490, 7: 1700, 8: 1760 },
  averageDirectPvToHouseholdKwh: { 5: 1700, 6: 1700, 7: 1700, 8: 1700 },
  averageDirectPvToAuxiliaryKwh: { 5: 0, 6: 0, 7: 0, 8: 0 },
  averageBatteryToHouseholdKwh: { 5: 380, 6: 430, 7: 480, 8: 520 },
  averageBatteryToAuxiliaryKwh: { 5: 0, 6: 0, 7: 0, 8: 0 },
  averageGridToHouseholdKwh: { 5: 1900, 6: 1850, 7: 1800, 8: 1600 },
  averageGridToAuxiliaryKwh: { 5: 0, 6: 0, 7: 0, 8: 0 },
  averageGridExportKwh: { 5: 7400, 6: 7300, 7: 7200, 8: 7100 },
  averageAuxiliaryConsumptionKwh: { 5: 0, 6: 0, 7: 0, 8: 0 },
  averageChargeLossKwh: { 5: 20, 6: 20, 7: 20, 8: 20 },
  averageDischargeLossKwh: { 5: 20, 6: 20, 7: 20, 8: 20 },
  averageChargeLossPvToBatteryKwh: { 5: 10, 6: 10, 7: 10, 8: 10 },
  averageChargeLossChemicalKwh: { 5: 10, 6: 10, 7: 10, 8: 10 },
  averageDischargeLossChemicalKwh: { 5: 10, 6: 10, 7: 10, 8: 10 },
  averageDischargeLossBatteryToAcKwh: { 5: 10, 6: 20, 7: 20, 8: 20 },
  averageSocStartKwh: { 5: 0, 6: 0, 7: 0 },
  averageSocEndKwh: { 5: 0, 6: 0, 7: 0 },
  averageSocEndPct: { 5: 0, 6: 0, 7: 0 },
  averageEnergyBalanceErrorKwh: { 5: 0, 6: 0, 7: 0 },
  averageSelfDischargeLossKwh: { 5: 0, 6: 0, 7: 0 },
  averageSelfConsumptionWithoutStorageKwh: 1800,
  averagePvYieldKwhAnnual: 9500,
  averageLoadKwhAnnual: 4000,
  batteryModelVersion: "1.2.0",
};

const robustness: WpuqRobustnessPayload = {
  cohortSize: 2,
  householdAnnualKwh: 4000,
  bdewTechnicalSizeKwh: 6,
  sizeUnchangedCount: 1,
  sizeFrequency: [{ sizeKwh: 6, householdCount: 2 }],
  ranges: {
    eigenverbrauchKwh: range,
    eigenverbrauchsquotePct: range,
    autarkiePct: range,
    netzbezugKwh: range,
    einspeisungKwh: range,
    technicalSpeichergrenzeKwh: range,
  },
  energyCapacityKwh: 8,
  conclusionParagraphs: ["Die empfohlene Größe bleibt robust."],
  houses: [
    {
      houseId: "h1",
      technicalSpeichergrenzeKwh: 6,
      eigenverbrauchKwh: 2200,
      eigenverbrauchsquotePct: 23,
      autarkiePct: 55,
      netzbezugKwh: 1800,
      einspeisungKwh: 7300,
    },
  ],
};

const sharedProps = {
  verifiedResult: {
    energy: {
      year: {
        selfConsumptionWithoutStorage: 1800,
        pvYieldKwhAnnual: 9500,
      },
    },
    batteryModelVersion: "1.1.0",
  },
  speicherGrenz,
  robustness,
  wasserWasserRobustness: null,
  ev: null,
  heatPumpCitation: null,
  displayAddress: "Musterstraße 1, 80331 München",
  surfaces: [{ systemSizeKwP: 10, tiltDeg: 35, azimuthDeg: 180 }],
  input: {
    annualConsumptionKwh: 4000,
    heatPumpEnabled: false,
    heatPumpConsumptionKwh: undefined,
    backupReserveKwh: 0,
  },
  totalKwPConfigured: 10,
};

function indexOf(html: string, snippet: string): number {
  const index = html.indexOf(snippet);
  expect(index).toBeGreaterThanOrEqual(0);
  return index;
}

describe("SpeicherReportView day diagram", () => {
  it("hides the day diagram when dayProfiles are missing or unavailable", () => {
    const without = renderToStaticMarkup(
      <SpeicherReportView mode="live" variant="workspace" {...sharedProps} />
    );
    expect(without).not.toContain("So arbeitet Ihre PV-Anlage im Tagesverlauf");
    expect(without).not.toContain("energy-demo");

    const unavailable = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...sharedProps}
        dayProfiles={{
          status: "unavailable",
          reason: "technical-capacity-not-in-simulation",
          note: "Zwei Kalendertage aus einem konkreten Simulationsjahr. Kein Mittel über die Wetterjahre 2006–2020.",
          technicalCapacityKwh: 31,
          simulatedBatterySizesKwh: [5, 10, 15],
          weatherDatabase: "PVGIS-SARAH2",
        }}
      />
    );
    expect(unavailable).not.toContain(
      "So arbeitet Ihre PV-Anlage im Tagesverlauf"
    );
  });

  it("shows the day diagram for ready dayProfiles after the recommendation", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...sharedProps}
        dayProfiles={{
          status: "ready",
          note: "Zwei Kalendertage aus einem konkreten Simulationsjahr. Kein Mittel über die Wetterjahre 2006–2020.",
          units: {} as never,
          weatherYear: 2014,
          weatherDatabase: "PVGIS-SARAH2",
          pvYieldKwh: 9000,
          averagePvYieldKwhAnnual: 9100,
          technicalCapacityKwh: 6,
          batteryModelVersion: "1.1.0",
          timeStepHours: 0.25,
          backupReserveKwh: 0,
          days: {
            summer: {
              label: "20. Juni",
              month: 6,
              day: 20,
              date: "2014-06-20",
              yearIndexStart: 16320,
              socStartKwh: 2,
              intervals: [],
            },
            winter: {
              label: "20. Dezember",
              month: 12,
              day: 20,
              date: "2014-12-20",
              yearIndexStart: 33888,
              socStartKwh: 1,
              intervals: [],
            },
          },
        }}
      />
    );
    const overview = html.slice(
      html.indexOf(`id="${RESULT_SECTION_IDS.overview}"`),
      html.indexOf(`id="${RESULT_SECTION_IDS.storageSize}"`)
    );
    expect(overview).toContain("So arbeitet Ihre PV-Anlage im Tagesverlauf");
    expect(overview).toContain(
      "Sehen Sie, wie Ihre PV-Anlage, Ihr Stromverbrauch und Ihr Batteriespeicher im 15-Minuten-Takt zusammenwirken."
    );
    expect(overview).toContain("empfohlene Anfangskapazität");
    expect(overview).toContain("PVGIS-Wetterjahr");
    expect(overview).toContain("2014");
    expect(overview).toContain("energy-demo year-2014 capacity-6");
    expect(overview.indexOf("Technische Speichergrenze")).toBeLessThan(
      overview.indexOf("So arbeitet Ihre PV-Anlage im Tagesverlauf")
    );
    expect(html).not.toContain("Jahresenergieanalyse");
  });

  it("adds the year analysis after the day diagram when a saved calculation exists", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="page"
        {...sharedProps}
        pdfCalculationId="68d070b0-9b45-488f-9d92-1522e91b6d01"
        dayProfiles={{
          status: "ready",
          note: "Zwei Kalendertage aus einem konkreten Simulationsjahr. Kein Mittel über die Wetterjahre 2006–2020.",
          units: {} as never,
          weatherYear: 2014,
          weatherDatabase: "PVGIS-SARAH2",
          pvYieldKwh: 9000,
          averagePvYieldKwhAnnual: 9100,
          technicalCapacityKwh: 6,
          batteryModelVersion: "1.1.0",
          timeStepHours: 0.25,
          backupReserveKwh: 0,
          days: {
            summer: {
              label: "20. Juni",
              month: 6,
              day: 20,
              date: "2014-06-20",
              yearIndexStart: 16320,
              socStartKwh: 2,
              intervals: [],
            },
            winter: {
              label: "20. Dezember",
              month: 12,
              day: 20,
              date: "2014-12-20",
              yearIndexStart: 33888,
              socStartKwh: 1,
              intervals: [],
            },
          },
        }}
      />
    );
    expect(html).toContain("So arbeitet Ihre PV-Anlage im Tagesverlauf");
    expect(html).toContain("energy-demo year-2014 capacity-6");
    expect(html).toContain("Jahresenergieanalyse");
    expect(html).toContain("Jahresanalyse wird geladen.");
    expect(html.indexOf("So arbeitet Ihre PV-Anlage im Tagesverlauf")).toBeLessThan(
      html.indexOf("Jahresenergieanalyse")
    );
    expect(html).not.toContain("Januar 10 kWh");
  });
});

describe("SpeicherReportView workspace layout", () => {
  it("uses semantic chapters, anchors, and reordered overview without tab panels", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        anlageOpen={false}
        anlageScene={<div>original-system-scene</div>}
        {...sharedProps}
      />
    );

    expect(html).not.toContain("Analyse abgeschlossen");
    expect(html).not.toContain("02 / Ergebnis");
    expect(html).not.toContain("03 / Ihre Eingabedaten");
    expect(html).not.toContain("04 / Technische Kennzahlen");
    expect(html).not.toContain("05 / Eigenverbrauch vs Speichergröße");
    expect(html).not.toContain("06 / Unsere Einschätzung");
    expect(html).not.toContain('role="tabpanel"');
    expect(html).not.toContain('hidden=""');

    expect(html).toContain("Überblick");
    expect(html).not.toContain("Berechnung nach BDEW H25");
    expect(html).toContain("Berechnungsgrundlage: BDEW H25");
    expect(html).not.toContain("Unsere Einschätzung");
    expect(html).toContain("Speichergröße");
    expect(html).toContain("Robustheit");
    expect(html).toContain("Bilanz");
    expect(html).toContain("Grundlage der Berechnung");
    expect(html).toContain("original-system-scene");
    expect(html).toContain("sg-anlage-collapsed");
    expect(html.match(/Grundlage der Berechnung/g)).toHaveLength(1);
    expect(html).toContain("speicher-chart");
    expect(html).not.toContain(`id="${RESULT_SECTION_IDS.foundation}"`);

    const anlage = indexOf(html, "Grundlage der Berechnung");
    const overview = indexOf(html, `id="${RESULT_SECTION_IDS.overview}"`);
    const storage = indexOf(html, `id="${RESULT_SECTION_IDS.storageSize}"`);
    const profiles = indexOf(html, `id="${RESULT_SECTION_IDS.profiles}"`);
    const balance = indexOf(html, `id="${RESULT_SECTION_IDS.balance}"`);
    const sources = indexOf(html, `id="${RESULT_SECTION_IDS.sources}"`);

    expect(anlage).toBeLessThan(overview);
    expect(overview).toBeLessThan(storage);
    expect(storage).toBeLessThan(profiles);
    expect(profiles).toBeLessThan(balance);
    expect(balance).toBeLessThan(sources);

    expect(html).toContain("Quellen &amp; wissenschaftliche Grundlagen");

    const overviewHtml = html.slice(overview, storage);
    const storageHtml = html.slice(storage, profiles);
    expect(overviewHtml).toContain("sg-result-pair");
    expect(overviewHtml).toContain("sg-result-value-technical");
    expect(overviewHtml).toContain("sg-result-value-planning");
    expect(overviewHtml).toContain("sg-result-planning");
    expect(overviewHtml).not.toContain("justify-between gap-4");
    expect(overviewHtml).toContain("Technische Speichergrenze");
    expect(overviewHtml).toContain("Empfohlene Anfangskapazität");
    expect(overviewHtml).toContain(
      "Nutzbare Kapazität beim Kauf. Planungsannahme: 80"
    );
    expect(overviewHtml).toContain("80 % nach 10 Jahren");
    expect(html).toContain("6,4");
    expect(overviewHtml).not.toContain("Alterungsreserve");
    expect(html).toContain(
      'class="sg-speicher-bar mt-2 h-2.5 w-full overflow-hidden rounded-[2px] bg-transparent"'
    );
    expect(html).toContain("bg-chart-grid");
    expect(overviewHtml).toContain("Robustheit der technischen Speichergrenze");
    expect(overviewHtml).toContain(
      "Bei 2 gemessenen WPuQ-Haushaltsprofilen liegt die simulierte technische Speichergrenze zwischen 5 und 7 kWh"
    );
    expect(overviewHtml).toContain("Das sind keine gemessenen Speichergrößen.");
    expect(overviewHtml).toContain("15 historische Wetterjahre");
    expect(overviewHtml).not.toContain("Datengrundlage:");
    expect(overviewHtml).not.toContain("Orth, Weniger");
    expect(overviewHtml).not.toContain("Stärker lastabhängig");
    expect(overviewHtml).toContain("Haushaltsprofile");
    expect(overviewHtml).not.toContain("Planerische Anfangskapazität =");
    expect(overviewHtml).not.toContain("75-%-Annahme");
    expect(overviewHtml.match(/Technische Speichergrenze/g)).toHaveLength(1);
    expect(overviewHtml.match(/Empfohlene Anfangskapazität/g)).toHaveLength(1);
    expect(overviewHtml).toContain("Was bringt Ihnen der Speicher?");
    expect(overviewHtml).toContain("Mehr Solarstrom selbst nutzen");
    expect(overviewHtml).toContain("Weniger Strom aus dem Netz");
    expect(overviewHtml).toContain("1 800");
    expect(overviewHtml).toContain("2 400");
    expect(overviewHtml).toContain("45");
    expect(overviewHtml).toContain("60");
    expect(overviewHtml).not.toContain("Eigenverbrauch ohne Speicher (jährlich)");
    expect(overviewHtml).not.toContain("Autarkie ohne Speicher:");
    expect(overviewHtml).not.toContain("Autarkie mit Speicher:");
    expect(overviewHtml).not.toContain("Prozentpunkte");
    expect(overviewHtml).not.toContain("3109");
    expect(overviewHtml).not.toContain("6508");
    expect(overviewHtml.match(/Eigener Solarstrom/g)).toHaveLength(1);
    expect(html).toContain(
      "15-Jahres-Mittel bei der empfohlenen Anfangskapazität"
    );
    const balanceHtml = html.slice(balance, sources);
    expect(balanceHtml).toContain(
      "bei der empfohlenen Anfangskapazität von"
    );
    expect(balanceHtml).not.toContain(
      "nicht auf die planerische Kaufempfehlung"
    );
    expect(html).toContain("Berechnungsgrundlage: BDEW H25");
    expect(storageHtml).toContain(
      "Die technische Speichergrenze liegt bei"
    );
    expect(storageHtml).toContain("250");
    expect(storageHtml).toContain("DC-Vollzyklen");
    expect(storageHtml).not.toContain("nur noch gering zu");
    expect(storageHtml).toContain(
      "Von der technischen Speichergrenze 6\u00A0kWh zur empfohlenen Anfangskapazität 8\u00A0kWh"
    );
    expect(storageHtml).toContain("zusätzlich 200\u00A0kWh");
    expect(storageHtml).toContain(
      "Kapazitäten oberhalb der empfohlenen Anfangskapazität sind Vergleichswerte"
    );
    expect(storageHtml).toContain("Das ist keine Kaufempfehlung.");
    expect(storageHtml).toContain("Empfohlene Anfangskapazität =");
    expect(storageHtml).toContain("0,80");
    expect(storageHtml).not.toContain("75-%-Annahme");
    expect(html).not.toContain("einschließlich Wärmepumpe");

    expect(indexOf(html, "Eigenverbrauch vs Speichergröße")).toBeLessThan(
      indexOf(html, "Technische Kennzahlen")
    );
    expect(indexOf(html, "Grundlage der Berechnung")).toBeLessThan(
      indexOf(html, "Technische Kennzahlen")
    );
    expect(html).toContain("sg-result-anchor");
    expect(html).toContain(
      "font-sans text-[1.5rem] font-bold leading-[1.15]"
    );
    expect(html).toContain("text-[11px]");
    expect(html).toContain("tracking-[0.14em]");
    expect(html).not.toContain('id="report-quellen-heading"');
    expect(indexOf(html, "Quellen &amp; wissenschaftliche Grundlagen")).toBeLessThan(
      indexOf(html, "PDF herunterladen"),
    );
    expect(indexOf(html, "Hinweis:")).toBeLessThan(indexOf(html, "PDF herunterladen"));

    const profilesHtml = html.slice(profiles, balance);
    expect(profilesHtml).toContain(
      "Eigenverbrauch, Eigenverbrauchsquote und Autarkie gelten bei der empfohlenen Anfangskapazität von 8",
    );
    expect(profilesHtml).not.toContain("jeweiligen technischen Speichergrenze");
    const autarkieRow = profilesHtml.slice(profilesHtml.indexOf(">Autarkie<"), profilesHtml.indexOf(">Autarkie<") + 500);
    expect(autarkieRow).toContain("60");
    expect(autarkieRow).not.toContain("55");
    expect(overviewHtml).toContain("60");
  });

  it("does not present technical-limit profile energy as the recommended capacity", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...sharedProps}
        robustness={{ ...robustness, energyCapacityKwh: null }}
      />
    );
    const profiles = indexOf(html, `id="${RESULT_SECTION_IDS.profiles}"`);
    const balance = indexOf(html, `id="${RESULT_SECTION_IDS.balance}"`);
    const profilesHtml = html.slice(profiles, balance);
    expect(profilesHtml).toContain("nicht aus der technischen Speichergrenze übernommen");
    const autarkieRow = profilesHtml.slice(
      profilesHtml.indexOf(">Autarkie<"),
      profilesHtml.indexOf(">Autarkie<") + 500,
    );
    expect(autarkieRow).toContain("60");
    expect(autarkieRow).toContain("—");
    expect(autarkieRow).not.toContain("55");
  });
});

describe("SpeicherReportView saved report variant", () => {
  it("keeps historical numbering, masthead, and original section order", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="historical"
        variant="page"
        savedAt="2026-09-01T10:00:00.000Z"
        batteryModelVersion="1.1.0"
        sizingMethodology="legacy-plateau"
        {...sharedProps}
      />
    );

    expect(html).toContain("Gespeicherter Bericht");
    expect(html).toContain("02 / Ergebnis");
    expect(html).not.toContain("Berechnung nach BDEW H25");
    expect(html).toContain("Berechnungsgrundlage: BDEW H25");
    expect(html).toContain("Was bringt Ihnen der Speicher?");
    expect(html).toContain("Für die Kaufplanung bei angenommenen 75");
    expect(html).toContain("Nutzbare Kapazität heute.");
    expect(html).not.toContain("gelten bei der empfohlenen Anfangskapazität");
    expect(html).not.toContain("nicht aus der technischen Speichergrenze übernommen");
    expect(html).toContain("Restkapazität");
    expect(html).not.toContain("Für die Kaufplanung mit 25");
    expect(html).toContain(
      'class="sg-speicher-bar mt-2 h-2.5 w-full overflow-hidden rounded-[2px] bg-transparent"'
    );
    expect(html).toContain("bg-chart-grid");
    expect(html).not.toContain("Eigenverbrauch ohne Speicher (jährlich)");
    expect(html).not.toContain("Autarkie ohne Speicher:");
    expect(html).toContain("03 / Ihre Eingabedaten");
    expect(html).toContain("Musterstraße");
    expect(html).toContain("04 / Technische Kennzahlen");
    expect(html).toContain("nicht auf die planerische Kaufempfehlung");
    expect(html).toContain("05 / Eigenverbrauch vs Speichergröße");
    expect(html).toContain("06 / Unsere Einschätzung");
    expect(html).not.toContain("Grundlage der Berechnung");
    expect(html).not.toContain(`id="${RESULT_SECTION_IDS.overview}"`);
    expect(html).not.toContain(`id="${RESULT_SECTION_IDS.sources}"`);
    expect(html).toContain('id="report-quellen-heading"');
    expect(html).toContain("Quellen &amp; wissenschaftliche Grundlagen");
    expect(indexOf(html, "Hinweis:")).toBeLessThan(indexOf(html, "PDF herunterladen"));
    expect(indexOf(html, "PDF herunterladen")).toBeLessThan(
      indexOf(html, "Neue Berechnung"),
    );
    expect(html).not.toContain("Ihre Meinung ist uns wichtig!");
    expect(html).not.toContain("trustpilot.com");

    expect(indexOf(html, "03 / Ihre Eingabedaten")).toBeLessThan(
      indexOf(html, "04 / Technische Kennzahlen")
    );
    expect(indexOf(html, "04 / Technische Kennzahlen")).toBeLessThan(
      indexOf(html, "05 / Eigenverbrauch vs Speichergröße")
    );
    expect(indexOf(html, "05 / Eigenverbrauch vs Speichergröße")).toBeLessThan(
      indexOf(html, "06 / Unsere Einschätzung")
    );
  });
});

describe("SpeicherReportView chart caption", () => {
  it("quotes the measured gain after the boundary from stored points", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="historical"
        variant="page"
        savedAt="2026-09-01T10:00:00.000Z"
        batteryModelVersion="1.1.0"
        presentationOverride={{
          recommendedTechnicalSize: 6,
          recommendedPlanningSize: 8,
        }}
        {...sharedProps}
        speicherGrenz={{
          ...speicherGrenz,
          average: { 5: 2100, 6: 2200.4, 7: 2230.9 },
        }}
      />
    );

    expect(html).toContain(
      "Von 6 auf 7\u00A0kWh: zusätzlich 31\u00A0kWh Solarstrom pro Jahr selbst genutzt."
    );
    expect(html).not.toContain("30,5");
    expect(html).not.toContain("30.5");
    expect(html).toContain("nur noch gering zu");
    expect(html).not.toContain("kein zusätzlicher");
    expect(html).not.toContain("Optimum");
  });
});

describe("SpeicherReportView balance helper", () => {
  it("mentions the heat pump in grid import only when one is part of the run", () => {
    const withoutHeatPump = renderToStaticMarkup(
      <SpeicherReportView mode="live" variant="workspace" {...sharedProps} />
    );
    const withHeatPump = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...sharedProps}
        input={{
          ...sharedProps.input,
          heatPumpEnabled: true,
          heatPumpConsumptionKwh: 4500,
          heatPumpTechnology: "luftwasser",
        }}
      />
    );

    expect(withoutHeatPump).not.toContain("einschließlich Wärmepumpe");
    expect(withHeatPump).toContain("einschließlich Wärmepumpe");
  });
});

describe("collapsible calculation basis", () => {
  function roofSurfaces(count: number) {
    return Array.from({ length: count }, (_, index) => ({
      systemSizeKwP: Math.round((1.4 + index * 0.35) * 100) / 100,
      tiltDeg: [30, 25, 40, 35, 15, 45, 60, 0, 22, 35][index] ?? 30,
      azimuthDeg: [180, 90, 270, 135, 225, 45, 315, 0, 150, 71][index] ?? 180,
    }));
  }

  function basisHtml(
    count: number,
    input: SpeicherReportViewProps["input"] = sharedProps.input,
  ) {
    const surfaces = roofSurfaces(count);
    return renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        anlageOpen
        anlageScene={<div>scene</div>}
        {...sharedProps}
        surfaces={surfaces}
        totalKwPConfigured={surfaces.reduce(
          (sum, surface) => sum + surface.systemSizeKwP,
          0,
        )}
        input={input}
      />,
    );
  }

  it("lays the address, roof table, and consumption out across the full width", () => {
    for (const count of [1, 6, 10]) {
      const html = basisHtml(count, {
        annualConsumptionKwh: 3000,
        heatPumpEnabled: true,
        heatPumpConsumptionKwh: 5000,
        heatPumpTechnology: "luftwasser",
        heatPumpDhwService: "space_heat_and_dhw",
        backupReserveKwh: 0,
      });
      const basis = html.slice(
        html.indexOf("Grundlage der Berechnung"),
        html.indexOf(`id="${RESULT_SECTION_IDS.overview}"`),
      );
      expect(basis, String(count)).toContain("Standort");
      expect(basis).toContain("Musterstraße 1, 80331 München");
      expect(basis).toContain("PV-Anlage");
      expect(basis).toContain(`auf ${count} Dachfläche`);
      expect(basis).toContain("Verbrauch &amp; Wärmepumpe");
      expect(basis).toContain("Hausverbrauch (ohne Wärmepumpe)");
      expect(basis).toContain("Luft/Wasser");
      expect(basis).toContain("Heizung und Warmwasser");
      expect(basis).toContain("Gesamtverbrauch");
      expect(basis).not.toContain("EV-Heimladung");
      expect(basis).not.toContain("sm:col-span-2");
      expect(basis.match(/<th scope="row"/g)).toHaveLength(count);
      expect(indexOf(basis, "Standort")).toBeLessThan(indexOf(basis, "PV-Anlage"));
      expect(indexOf(basis, "PV-Anlage")).toBeLessThan(indexOf(basis, "<table"));
      expect(indexOf(basis, "</table>")).toBeLessThan(
        indexOf(basis, "Verbrauch &amp; Wärmepumpe"),
      );
    }
  });

  it("leaves the saved-report input section on the previous datasheet", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView mode="historical" variant="page" {...sharedProps} />,
    );
    const inputs = html.slice(
      html.indexOf("03 / Ihre Eingabedaten"),
      html.indexOf("04 / Technische Kennzahlen"),
    );
    expect(inputs).toContain("Adresse:");
    expect(inputs).not.toContain("Standort");
    expect(inputs).not.toContain("<table");
  });
});

describe("SpeicherReportView Trustpilot invitation", () => {
  it("keeps the report free of the invitation on a new and a saved result", () => {
    for (const mode of ["live", "historical"] as const) {
      const html = renderToStaticMarkup(
        <SpeicherReportView
          mode={mode}
          variant={mode === "live" ? "workspace" : "page"}
          {...sharedProps}
        />,
      );
      expect(html).toContain("PDF herunterladen");
      expect(html).not.toContain("Ihre Meinung ist uns wichtig!");
      expect(html).not.toContain("Auf Trustpilot bewerten");
      expect(html).not.toContain("trustpilot.com");
      expect(html).not.toContain("widget.trustpilot.com");
    }
  });
});

describe("SpeicherReportView handoff to SPEICHERWERT", () => {
  const ID = "68d070b0-9b45-488f-9d92-1522e91b6d01";
  const LABEL = "In SPEICHERWERT weiterrechnen";
  const SECTION = "Wirtschaftlichkeit mit SPEICHERWERT prüfen";
  const render = (props: object) =>
    renderToStaticMarkup(
      <SpeicherReportView mode="live" variant="workspace" {...sharedProps} pdfCalculationId={ID} {...props} />,
    );

  it("offers it once, below the primary PDF download, for a saved calculation", () => {
    const html = render({});
    expect(html.split(LABEL)).toHaveLength(2);
    expect(html).toContain(`/berechnung/${ID}"`);
    expect(indexOf(html, "PDF herunterladen")).toBeLessThan(indexOf(html, SECTION));
    expect(indexOf(html, "Kostenloser Bericht.")).toBeLessThan(indexOf(html, SECTION));
    expect(indexOf(html, SECTION)).toBeLessThan(indexOf(html, LABEL));
    const pdfButton = html.slice(html.lastIndexOf("<button", indexOf(html, "PDF herunterladen")), indexOf(html, "PDF herunterladen"));
    expect(pdfButton).toContain("bg-accent");
    const handoff = html.slice(html.lastIndexOf("<a ", indexOf(html, LABEL)), indexOf(html, LABEL));
    expect(handoff).toContain(`/berechnung/${ID}"`);
    expect(handoff).not.toContain("bg-accent");
  });

  it("hides it while edited inputs no longer match the saved calculation", () => {
    const html = render({ bodyHidden: true });
    expect(html).not.toContain(LABEL);
    expect(html).not.toContain(SECTION);
    expect(html).toContain("PDF herunterladen");
  });

  it("does not offer it for an unsaved or outdated calculation", () => {
    expect(render({ pdfCalculationId: null })).not.toContain(LABEL);
    const outdated = render({ speicherwertSource: "recalculation-required" });
    expect(outdated).not.toContain(LABEL);
    expect(outdated).toContain("Neuberechnung nötig");
  });
});

describe("SpeicherReportView deferred Robustheit", () => {
  it("shows progress copy while the individual report remains available", () => {
    const html = renderToStaticMarkup(
      <SpeicherReportView
        mode="live"
        variant="workspace"
        {...sharedProps}
        robustness={null}
        robustnessPending
        robustnessProgress={{
          householdCompleted: 12,
          householdTotal: 27,
          wwCompleted: 0,
          wwTotal: 0,
          running: true,
          failed: false,
        }}
        pdfCalculationId="calc-pending"
      />,
    );
    expect(html).toContain("Erweiterte Robustheitsanalyse");
    expect(html).toContain("12 von 27 Haushaltsprofilen analysiert");
    expect(html).toContain(
      "Sie können Ihre individuellen Ergebnisse währenddessen bereits ansehen.",
    );
    expect(html).toContain("PDF herunterladen");
    expect(html).toContain('disabled=""');
    expect(html).toContain(
      "Der vollständige PDF-Bericht steht nach Abschluss der Robustheitsanalyse zum Download bereit.",
    );
    expect(html).not.toContain("Die Robustheitsanalyse ist nicht abgeschlossen.");
  });
});

describe("SpeicherReportView consumption total", () => {
  // Every rendered consumption total: the text of the value after each label.
  function totals(input: SpeicherReportViewProps["input"], extra: Partial<SpeicherReportViewProps> = {}) {
    const values: string[] = [];
    for (const variant of ["workspace", "page"] as const) {
      const html = renderToStaticMarkup(
        <SpeicherReportView
          mode="live"
          variant={variant}
          anlageOpen
          anlageScene={<div>scene</div>}
          {...sharedProps}
          {...extra}
          input={input}
        />,
      );
      const label = extra.ev != null ? "Gesamte modellierte Last" : "Gesamtverbrauch";
      let from = 0;
      for (;;) {
        const at = html.indexOf(`>${label}`, from);
        if (at < 0) break;
        const dd = html.indexOf("<dd", at);
        const value = html
          .slice(dd, html.indexOf("</div>", dd))
          .replace(/<[^>]+>/g, "")
          .trim();
        values.push(value);
        from = at + label.length;
      }
    }
    expect(values.length).toBeGreaterThanOrEqual(2);
    return [...new Set(values)];
  }

  it("shows the household consumption for a valid household-only report", () => {
    expect(totals(sharedProps.input)).toEqual([formatQuantityWithUnit(4000, "kWh/Jahr")]);
  });

  it("adds the heat pump for a valid household and heat-pump report", () => {
    expect(
      totals({
        annualConsumptionKwh: 3000,
        heatPumpEnabled: true,
        heatPumpConsumptionKwh: 5000,
        heatPumpTechnology: "luftwasser",
        heatPumpDhwService: "space_heat_and_dhw",
        backupReserveKwh: 0,
      }),
    ).toEqual([formatQuantityWithUnit(8000, "kWh/Jahr")]);
  });

  it("needs no heat-pump consumption when the heat pump is disabled", () => {
    expect(
      totals({
        annualConsumptionKwh: 4000,
        heatPumpEnabled: false,
        heatPumpConsumptionKwh: undefined,
        backupReserveKwh: 0,
      }),
    ).toEqual([formatQuantityWithUnit(4000, "kWh/Jahr")]);
  });

  it("shows no total for a damaged report without household consumption", () => {
    expect(
      totals({
        annualConsumptionKwh: undefined,
        heatPumpEnabled: true,
        heatPumpConsumptionKwh: 5000,
        heatPumpTechnology: "luftwasser",
        heatPumpDhwService: "space_heat_and_dhw",
        backupReserveKwh: 0,
      }),
    ).toEqual(["—"]);
  });

  it("shows no total for a damaged report with an enabled heat pump but no consumption", () => {
    for (const heatPumpConsumptionKwh of [undefined, 0]) {
      expect(
        totals({
          annualConsumptionKwh: 4000,
          heatPumpEnabled: true,
          heatPumpConsumptionKwh,
          heatPumpTechnology: "luftwasser",
          heatPumpDhwService: "space_heat_and_dhw",
          backupReserveKwh: 0,
        }),
        String(heatPumpConsumptionKwh),
      ).toEqual(["—"]);
    }
  });

  function evResult(): SpeicherReportViewProps["ev"] {
    const evInput = commuterEvInput();
    const y2018 = resolveEvLoadComponentForYear({ evInput, year: 2018 });
    return buildEvCalculationMeta({ 2018: y2018.meta }, [2018], evInput);
  }

  it("keeps the modelled total of a valid EV report", () => {
    expect(totals(sharedProps.input, { ev: evResult() })).toEqual([
      `${formatEvKwh(speicherGrenz.averageLoadKwhAnnual)}/Jahr`,
    ]);
  });

  it("shows no modelled total for an EV report whose stored load is missing", () => {
    const withoutLoad = { ...speicherGrenz, averageLoadKwhAnnual: undefined };
    expect(
      totals(sharedProps.input, {
        ev: evResult(),
        speicherGrenz: withoutLoad as unknown as SpeicherReportViewProps["speicherGrenz"],
      }),
    ).toEqual(["—"]);
  });
});
