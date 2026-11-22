import { describe, expect, it } from "vitest";
import { createUserLoadProfile15MinForYear } from "../../../../packages/bdew-profile";
import { buildHeatPumpLoadComponent } from "@/load/resolveHeatPumpLoadComponent";
import { resolveEvLoadComponentForYear } from "@/load/resolveEvLoadComponent";
import { commuterEvInput } from "@/test/evFixtures";

/**
 * Phase 3: H25 Dynamisierung is household-only. WP and EV loaders must not
 * change when the household series is built with the opt-in flag.
 */
describe("H25 Dynamisierung leaves WP and EV profiles untouched", () => {
  it("9: heat-pump and EV series are identical beside both household variants", () => {
    const year = 2006;
    const hp = buildHeatPumpLoadComponent({
      annualElectricalKwh: 2500,
      year,
      technology: "luftwasser",
      dhwService: "space_heat_and_dhw",
    });
    const ev = resolveEvLoadComponentForYear({
      evInput: commuterEvInput(),
      year,
    });

    const hpBefore = hp.component.profile.slice();
    const evBefore = ev.component.profile.slice();

    const houseOff = createUserLoadProfile15MinForYear(5000, year);
    const houseOn = createUserLoadProfile15MinForYear(5000, year, {
      dynamisierungApplied: true,
    });

    expect(houseOn).not.toEqual(houseOff);
    expect(hp.component.profile).toEqual(hpBefore);
    expect(ev.component.profile).toEqual(evBefore);
    expect(hp.component.profile).toHaveLength(35040);
    expect(ev.component.profile).toHaveLength(35040);
  });
});
