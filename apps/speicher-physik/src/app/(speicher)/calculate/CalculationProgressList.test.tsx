import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { CalculationProgressList } from "./CalculationProgressList";
import { INITIAL_CALCULATION_PROGRESS } from "@/lib/calculationProgress";

describe("CalculationProgressList", () => {
  it("names the household cohort while the follow-up requests are running", () => {
    const html = renderToStaticMarkup(
      <CalculationProgressList
        progress={{
          ...INITIAL_CALCULATION_PROGRESS,
          physics: true,
          smartmeterCompleted: 12,
          smartmeterTotal: 27,
        }}
        elapsedSeconds={40}
      />,
    );
    expect(html).toContain("Robustheitsanalyse: 12 von 27 Haushaltsprofilen");
  });
});
