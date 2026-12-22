import { buildLimitSchematic } from "@/lib/methodik/limitSchematic";
import { DC_FULL_CYCLES_PER_YEAR_MINIMUM } from "@/lib/speicherRecommendation";

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

/** Explains what the two results mean. A schematic, without calculated values. */
export function MethodikLimitFigure() {
  const { bars, thresholdHeight, limitPosition, initialPosition } =
    buildLimitSchematic();

  return (
    <figure className="methodik-limit">
      <p className="methodik-limit-head">
        <span>Vollzyklen pro Jahr je Speichergröße</span>
        <span className="methodik-limit-tag">Schema</span>
      </p>
      <div
        role="img"
        aria-label={`Schema: Die Vollzyklen pro Jahr sinken von 3 bis 30 kWh nutzbarer Kapazität. Die technische Speichergrenze ist die größte Kapazität, die ${DC_FULL_CYCLES_PER_YEAR_MINIMUM} Vollzyklen noch erreicht. Die empfohlene Anfangskapazität liegt etwas darüber.`}
      >
        <div className="methodik-limit-plot" aria-hidden>
          {bars.map((bar) => (
            <span
              key={bar.sizeKwh}
              className={`methodik-limit-bar methodik-limit-bar-${bar.kind}`}
              style={{ height: percent(bar.height) }}
            />
          ))}
          <span
            className="methodik-limit-threshold"
            style={{ bottom: percent(thresholdHeight) }}
          >
            {DC_FULL_CYCLES_PER_YEAR_MINIMUM} Vollzyklen (Orientierungswert)
          </span>
        </div>
        <div className="methodik-limit-axis" aria-hidden>
          <span>3 kWh</span>
          <span>30 kWh nutzbar</span>
          <span
            className="methodik-limit-callout"
            style={{ left: percent(initialPosition) }}
          >
            Empfohlene Anfangskapazität
          </span>
          <span
            className="methodik-limit-callout methodik-limit-callout-main"
            style={{ left: percent(limitPosition) }}
          >
            Technische Speichergrenze
          </span>
        </div>
      </div>
      <figcaption className="methodik-limit-note">
        Prinzipdarstellung ohne Berechnungswerte. Je größer der Speicher, desto
        seltener wird er typischerweise vollständig genutzt.
      </figcaption>
    </figure>
  );
}
