import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  ROBUSTNESS_BROWSER_CLOSE_NOTE,
  ROBUSTNESS_EXTENDED_TITLE,
  ROBUSTNESS_INDIVIDUAL_READY_NOTE,
  ROBUSTNESS_VIEW_RESULTS_WHILE_RUNNING,
  RobustnessPendingPanel,
  robustnessHouseholdIntro,
  robustnessHouseholdProgressLabel,
  robustnessWwProgressLabel,
} from "./RobustnessPendingPanel";

describe("RobustnessPendingPanel", () => {
  it("shows German progress copy with persisted household counts", () => {
    const html = renderToStaticMarkup(
      <RobustnessPendingPanel
        progress={{
          householdCompleted: 12,
          householdTotal: 27,
          wwCompleted: 0,
          wwTotal: 0,
          running: true,
          failed: false,
        }}
      />,
    );
    expect(html).toContain(ROBUSTNESS_EXTENDED_TITLE);
    expect(html).toContain(ROBUSTNESS_INDIVIDUAL_READY_NOTE);
    expect(html).toContain(robustnessHouseholdIntro(27));
    expect(html).toContain(robustnessHouseholdProgressLabel(12, 27));
    expect(html).toContain(ROBUSTNESS_VIEW_RESULTS_WHILE_RUNNING);
    expect(html).toContain(ROBUSTNESS_BROWSER_CLOSE_NOTE);
    expect(html).not.toContain("Wasser/Wasser");
  });

  it("includes Wasser/Wasser progress when wwTotal is set", () => {
    const html = renderToStaticMarkup(
      <RobustnessPendingPanel
        progress={{
          householdCompleted: 27,
          householdTotal: 27,
          wwCompleted: 8,
          wwTotal: 24,
          running: true,
          failed: false,
        }}
      />,
    );
    expect(html).toContain(robustnessWwProgressLabel(8, 24));
  });

  it("keeps individual-result messaging and resume on failure", () => {
    const onResume = vi.fn();
    const html = renderToStaticMarkup(
      <RobustnessPendingPanel
        progress={{
          householdCompleted: 4,
          householdTotal: 27,
          wwCompleted: 0,
          wwTotal: 0,
          running: false,
          failed: true,
          onResume,
        }}
      />,
    );
    expect(html).toContain("individuellen Ergebnisse bleiben verfügbar");
    expect(html).toContain("Robustheitsanalyse fortsetzen");
    expect(html).not.toContain(ROBUSTNESS_VIEW_RESULTS_WHILE_RUNNING);
  });
});
