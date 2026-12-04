import { getMethodologySourceById } from "@pv-methodology/registry";
import { describe, expect, it } from "vitest";
import {
  EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID,
  EV_METHODOLOGY_SOURCE_IDS,
  EV_PV_SURPLUS_PREFERENCE_SOURCE_ID,
  EV_SURPLUS_METHODOLOGY_SOURCE_IDS,
} from "../src/index";

describe("EV v1 methodology registry", () => {
  it("registers every EV source id used by the package", () => {
    expect(EV_METHODOLOGY_SOURCE_IDS).toHaveLength(8);
    for (const id of EV_METHODOLOGY_SOURCE_IDS) {
      const source = getMethodologySourceById(id);
      expect(source, id).toBeDefined();
      expect(source?.category).toBe("load_profiles");
      expect(source?.url).toBeNull();
      expect(source?.sourceType).toBe("methodology");
      expect(source?.version).toBe("EV v1");
    }
  });

  it("registers PV-Überschuss bevorzugen without replacing the unmanaged list", () => {
    expect(EV_METHODOLOGY_SOURCE_IDS).not.toContain(
      EV_PV_SURPLUS_PREFERENCE_SOURCE_ID
    );
    expect(EV_SURPLUS_METHODOLOGY_SOURCE_IDS).toContain(
      EV_PV_SURPLUS_PREFERENCE_SOURCE_ID
    );
    expect(EV_SURPLUS_METHODOLOGY_SOURCE_IDS).not.toContain(
      "ev-v1-unmanaged-home-charging"
    );
    const source = getMethodologySourceById(EV_PV_SURPLUS_PREFERENCE_SOURCE_ID);
    expect(source?.category).toBe("load_profiles");
    expect(source?.url).toBeNull();
    expect(source?.description).toMatch(/Mitternacht allein/);
    expect(source?.description).toMatch(/15-W-Hilfsenergie/);
    expect(source?.description).toMatch(/Heimspeicher entlädt nicht/);
  });

  it("registers the all-day assumed charge window apart from PV surplus", () => {
    expect(EV_METHODOLOGY_SOURCE_IDS).not.toContain(
      EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID
    );
    expect(EV_SURPLUS_METHODOLOGY_SOURCE_IDS).not.toContain(
      EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID
    );
    const source = getMethodologySourceById(EV_ALL_DAY_ASSUMED_CHARGE_SOURCE_ID);
    expect(source?.category).toBe("load_profiles");
    expect(source?.url).toBeNull();
    expect(source?.description).toMatch(/11:00–16:00/);
    expect(source?.description).toMatch(/keine beobachtete Abfahrt/);
    expect(source?.description).toMatch(/00:00/);
    expect(source?.description).toMatch(/normalen Energiebilanz/);
    expect(source?.description).toMatch(/nicht die Strategie PV-Überschuss/);
  });
});
