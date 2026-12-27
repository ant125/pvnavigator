import { MethodikMath } from "@/components/methodik/MethodikMath";
import {
  conversionChain,
  modelEfficiencies,
} from "@/lib/methodik/speichermodellBattery";
import { formatDeNumber } from "@/lib/methodik/timeStepEnergy";

/**
 * Abbildung 4 of `/methodik/physikalisches-speichermodell`: energy remaining
 * after each conversion stage of one full charge and discharge cycle.
 *
 * Own model calculation with the production partial efficiencies
 * (`conversionChain`), without self-discharge and auxiliary energy. Every
 * bar is scaled to the starting energy; the hatched part is the energy lost
 * up to that stage. Built as a list so the values are readable by screen
 * readers and the layout follows the page width.
 */

const wh = (value: number) => `${formatDeNumber(value, 2)}\u00a0Wh`;
const percent = (value: number) => `${formatDeNumber(value * 100, 2)}\u00a0%`;

export function MethodikConversionChainFigure({
  inputWh,
  label,
  caption,
}: {
  inputWh: number;
  label: string;
  caption: string;
}) {
  const chain = conversionChain(inputWh);
  const e = modelEfficiencies();

  return (
    <figure id="abbildung-4" className="my-6">
      <div className="border border-line bg-surface px-3 py-4 sm:px-5">
        <p className="methodik-kicker-muted">
          Eigene Modellrechnung mit {wh(chain.inputWh)} Eingangsenergie
        </p>
        <ol className="mt-3 space-y-4">
          {chain.stages.map((stage) => {
            const remainingShare = (stage.remainingWh / chain.inputWh) * 100;
            const lostShare = 100 - remainingShare;
            return (
              <li key={stage.id}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold text-ink">{stage.label}</span>
                  <span className="methodik-metric text-sm tabular-nums text-ink">
                    {wh(stage.remainingWh)}
                  </span>
                </div>
                <div
                  className="mt-1.5 flex h-4 w-full overflow-hidden border border-line bg-surface-muted"
                  aria-hidden="true"
                >
                  <span
                    className="h-full bg-accent"
                    style={{ width: `${remainingShare}%` }}
                  />
                  {lostShare > 0 ? (
                    <span
                      className="h-full border-l border-warning"
                      style={{
                        width: `${lostShare}%`,
                        backgroundImage:
                          "repeating-linear-gradient(45deg, var(--color-warning-soft) 0 4px, var(--color-surface) 4px 8px)",
                      }}
                    />
                  ) : null}
                </div>
                {stage.efficiency !== null && stage.efficiencySymbolTex ? (
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    Verlust in dieser Stufe:{" "}
                    <span className="methodik-metric tabular-nums text-warning">
                      {wh(stage.lossWh)}
                    </span>{" "}
                    (<MethodikMath math={stage.efficiencySymbolTex} />{" "}
                    = {percent(stage.efficiency)})
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
        <dl className="mt-5 grid gap-x-6 gap-y-1.5 border-t border-line pt-3 text-sm grid-cols-[1fr_auto]">
          <div className="contents">
            <dt className="text-ink-secondary">Gesamte Umwandlungsverluste</dt>
            <dd className="methodik-metric tabular-nums text-ink text-right">
              {wh(chain.totalLossWh)}
            </dd>
          </div>
          <div className="contents">
            <dt className="text-ink-secondary">
              Energetischer Rundlaufwirkungsgrad{" "}
              <MethodikMath math={String.raw`\eta_{\mathrm{RT}}`} />
            </dt>
            <dd className="methodik-metric tabular-nums text-ink text-right">
              {percent(e.etaRoundTrip)}
            </dd>
          </div>
        </dl>
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-5 bg-accent" aria-hidden="true" />
            verbleibende Energie
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-5 border border-warning"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(45deg, var(--color-warning-soft) 0 4px, var(--color-surface) 4px 8px)",
              }}
              aria-hidden="true"
            />
            bis hierhin umgewandelte Verluste
          </span>
        </p>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
