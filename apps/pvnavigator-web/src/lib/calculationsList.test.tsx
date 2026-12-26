import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { CalculationsEmptyState, CalculationsHistory } from "@/components/account/CalculationsHistory";
import {
  calculationFacts, groupCalculations, heatPumpSummary, evSummary, roofLabel, roofSurfaces,
  calculationDisplayName,
  calculationResultHref,
  productLabel,
  type CalculationListRow,
} from "./calculationsList";

const speicherRow: CalculationListRow = {
  id: "11111111-1111-4111-8111-111111111111",
  product_key: "speicher_grenze",
  name: "SpeicherGrenze",
  summary_address: "Musterstraße 1, 80331 München",
  summary_pv_kwp: 10,
  summary_consumption_kwh: 4000,
  created_at: "2026-09-01T10:00:00.000Z",
  updated_at: "2026-09-08T10:00:00.000Z",
};

const secondRow: CalculationListRow = {
  id: "b",
  product_key: "pvshadow",
  name: "Dach A",
  summary_address: null,
  summary_pv_kwp: null,
  summary_consumption_kwh: null,
  created_at: "2026-08-01T10:00:00.000Z",
  updated_at: "2026-08-02T10:00:00.000Z",
};

describe("product_key labels", () => {
  it("maps known products without importing physics packages", () => {
    expect(productLabel("speicher_grenze")).toBe("SPEICHERGRENZE");
    expect(productLabel("wirtschaftlichkeit")).toBe("RENDITEGUIDE");
    expect(productLabel("pvshadow")).toBe("PVShadow");
    expect(productLabel("future_tool")).toBe("future_tool");
  });
});

describe("calculationResultHref", () => {
  it("links SpeicherGrenze rows to /result/[id] and leaves others unlinked", () => {
    expect(calculationResultHref(speicherRow)).toContain(
      "/result/11111111-1111-4111-8111-111111111111",
    );
    expect(calculationResultHref(secondRow)).toBeNull();
  });
});

describe("calculationDisplayName", () => {
  it("prefers the stored address, then name", () => {
    expect(calculationDisplayName(speicherRow)).toBe(
      "Musterstraße 1, 80331 München",
    );
    expect(calculationDisplayName(secondRow)).toBe("Dach A");
  });
});

describe("CalculationsHistory", () => {
  it("keeps the empty state when there are no rows", () => {
    const html = renderToStaticMarkup(
      <CalculationsEmptyState calculateUrl="https://speichergrenze.pvnavigator.de/calculate" />,
    );
    expect(html).toContain("Noch keine Berechnungen vorhanden.");
    expect(html).toContain("Erste Berechnung starten");
    expect(html).not.toContain("Speichergrenze-Bericht öffnen");
  });
  it("renders one SpeicherGrenze row as completed history", () => {
    const html = renderToStaticMarkup(
      <CalculationsHistory rows={[speicherRow]} />,
    );
    expect(html).toContain("Musterstraße 1, 80331 München");
    expect(html).toContain("01.09.2026");
    expect(html).toContain("12:00 Uhr");
    expect(html).toContain("10 kWp");
    expect(html).toContain("4.000 kWh/a");
    expect(html).toContain(
      `/result/11111111-1111-4111-8111-111111111111`,
    );
    expect(html).toContain("Speichergrenze-Bericht öffnen");
    // SPEICHERWERT not shown in the account: no financial-report slot at all.
    expect(html).not.toContain("SPEICHERWERT");
    expect(html).not.toContain("Speicherwert-Bericht");
    expect(html).not.toContain("Noch keine Berechnungen vorhanden.");
  });

  it("renders multiple rows", () => {
    const html = renderToStaticMarkup(
      <CalculationsHistory rows={[speicherRow, secondRow]} />,
    );
    expect(html).toContain("SPEICHERGRENZE");
    expect(html).toContain("PVShadow");
    expect(html).toContain("Dach A");
    expect(html).not.toContain("/result/b");
    expect(html).not.toMatch(/href="[^"]*pvshadow/);
  });
});

describe("stored configuration", () => {
  const roofs = [
    { systemSizeKwP: 6.2, tiltDeg: 35, azimuthDeg: 90 },
    { systemSizeKwP: 4.08, tiltDeg: 35, azimuthDeg: 270 },
    { systemSizeKwP: 2, tiltDeg: 10, azimuthDeg: 165 },
  ];

  it("reads every roof surface with output, orientation and tilt as stored", () => {
    expect(roofSurfaces({ ...speicherRow, pv_surfaces: roofs })?.map(roofLabel)).toEqual([
      "6,2 kWp · Ost · 35° Neigung",
      "4,08 kWp · West · 35° Neigung",
      "2 kWp · Azimut 165° · 10° Neigung",
    ]);
  });

  it("reads the single-roof fields of inputs without a surface list", () => {
    const legacy = { ...speicherRow, pv_system_kwp: 9.8, azimuth_deg: 180, tilt_deg: 35 };
    expect(roofSurfaces(legacy)).toEqual([{ kwp: 9.8, azimuthDeg: 180, tiltDeg: 35 }]);
    // The list wins over the single-roof fields, which repeat its first entry.
    expect(roofSurfaces({ ...legacy, pv_surfaces: roofs })).toHaveLength(3);
  });

  it("leaves unreadable or missing roof data out instead of guessing", () => {
    expect(roofSurfaces(speicherRow)).toBeNull();
    expect(roofSurfaces({ ...speicherRow, pv_surfaces: [roofs[0], { systemSizeKwP: 4 }] })).toBeNull();
    expect(roofSurfaces({ ...speicherRow, pv_surfaces: [{ ...roofs[0], azimuthDeg: "90" }] })).toBeNull();
    expect(roofSurfaces({ ...secondRow, pv_system_kwp: 9.8, azimuth_deg: 180, tilt_deg: 35 })).toBeNull();
    // The number of stored surfaces is still known.
    expect(calculationFacts({ ...speicherRow, pv_surfaces: [roofs[0], {}] })).toContainEqual({ label: "Dachflächen", value: "2" });
    expect(calculationFacts(speicherRow).map((fact) => fact.label)).toEqual(["PV-Leistung", "Haushalt"]);
  });

  it("lists the facts of a full configuration in a fixed order", () => {
    const full: CalculationListRow = {
      ...speicherRow,
      summary_pv_kwp: 12.28,
      pv_surfaces: roofs,
      heat_pump_enabled: true,
      heat_pump_consumption_kwh: 3800,
      heat_pump_technology: "luftwasser",
      ev_enabled: true,
      ev_annual_km: 15000,
      ev_charging_strategy: "pv-surplus",
      backup_reserve_kwh: 1.5,
    };
    expect(calculationFacts(full)).toEqual([
      { label: "PV-Leistung", value: "12,28 kWp" },
      { label: "Dachflächen", value: "3" },
      { label: "Haushalt", value: "4.000 kWh/a" },
      { label: "Wärmepumpe", value: "3.800 kWh/a", detail: "Luft/Wasser" },
      { label: "E-Auto", value: "15.000 km/a", detail: "PV-Überschussladen" },
      { label: "Notstromreserve", value: "1,5 kWh" },
    ]);
    const without = { ...full, heat_pump_enabled: false, ev_enabled: false, backup_reserve_kwh: 0 };
    expect(calculationFacts(without).map((fact) => fact.label)).toEqual(["PV-Leistung", "Dachflächen", "Haushalt"]);
  });
});

describe("object and variant grouping", () => {
  it("groups variants by stable address key and keeps services separate", () => {
    const rows = [speicherRow, {...speicherRow,id:"variant",heat_pump_enabled:true}, {...speicherRow,id:"other-service",product_key:"wirtschaftlichkeit"}];
    const groups = groupCalculations(rows);
    expect(groups).toHaveLength(2);
    expect(groups.find(g=>g.productKey==="speicher_grenze")?.addresses[0].rows).toHaveLength(2);
    expect(groupCalculations([{...speicherRow,address_key:"one"},{...speicherRow,id:"different-label",summary_address:"Musterstr. 1",address_key:"one"}])[0].addresses).toHaveLength(1);
  });
  it("joins legacy reports to an unambiguous saved address", () => {
    expect(groupCalculations([speicherRow,{...speicherRow,id:"new",address_key:"known"}])[0].addresses).toHaveLength(1);
  });
  it("does not merge unknown objects or different explicit address keys", () => {
    expect(groupCalculations([secondRow,{...secondRow,id:"c"}])[0].addresses).toHaveLength(2);
    expect(groupCalculations([{...speicherRow,address_key:"one"},{...speicherRow,id:"two",address_key:"two"}])[0].addresses).toHaveLength(2);
  });
  it("searches case-insensitively with multiple terms and preserves variants", () => {
    const groups = groupCalculations([speicherRow,{...speicherRow,id:"variant"},secondRow],"  MÜNCHEN 80331 ");
    expect(groups).toHaveLength(1);
    expect(groups[0].addresses[0].rows).toHaveLength(2);
    expect(groupCalculations([speicherRow],"Berlin")).toEqual([]);
  });
  it("distinguishes missing equipment data from disabled equipment and keeps zero values", () => {
    expect(heatPumpSummary(speicherRow)).toBe("Nicht gespeichert");
    expect(heatPumpSummary({...speicherRow,heat_pump_enabled:false})).toBe("Ohne Wärmepumpe");
    expect(heatPumpSummary({...speicherRow,heat_pump_enabled:true,heat_pump_consumption_kwh:0})).toBe("Mit · 0 kWh/a");
    expect(evSummary({...speicherRow,ev_enabled:false})).toBe("Ohne Elektroauto");
    expect(evSummary({...speicherRow,ev_enabled:true,ev_annual_km:15000,ev_consumption_per_100km:18})).toContain("18 kWh/100 km");
  });
});
