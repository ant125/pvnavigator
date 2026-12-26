import Link from "next/link";
import type { ReactNode } from "react";

import { BUTTON, SECONDARY_BUTTON } from "@/components/ui";

import { ExampleResult } from "./ExampleResult";
import { Faq } from "./Faq";
import { FinalCta } from "./FinalCta";
import { modelScope, ageingScenario } from "./modelFacts";
import { BODY, EYEBROW, H2, HOW_IT_WORKS_ID, TRUST_LINE, TRUST_LINE_CLASS, WORKSPACE_PATH } from "./shared";
import { GROWTH_OPTIONS } from "./storedSolar";
import { StoredSolarValue } from "./StoredSolarValue";

export { HOW_IT_WORKS_ID, WORKSPACE_PATH };

function Hero() {
  return (
    <section
      aria-labelledby="landing-title"
      className="grid min-w-0 gap-10 px-4 pb-12 pt-8 sm:px-8 sm:pb-12 sm:pt-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start lg:gap-14 lg:px-10 lg:pb-14 lg:pt-5"
    >
      {/* Upper-aligned with the example card; the offset lines the eyebrow up below the card's header band. */}
      <div className="min-w-0 lg:pt-12">
        <p className={`${EYEBROW} text-accent-text`}>Wirtschaftliche Speicheranalyse</p>
        <h1
          id="landing-title"
          className="mt-4 text-balance text-[2rem] font-extrabold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[clamp(2.25rem,4vw,3.5rem)] sm:leading-[1.05]"
        >
          Was bringt Ihnen Ihr Batteriespeicher?
        </h1>
        <p className="mt-5 max-w-reading text-lg font-semibold leading-snug text-ink sm:text-xl">
          Wie viel Geld können Sie sparen? Und lohnt sich ein größerer Speicher?
        </p>
        <p className={`mt-3 max-w-reading ${BODY}`}>
          SPEICHERWERT berechnet den finanziellen Nutzen verschiedener Speichergrößen über 10 und 15 Jahre –
          individuell für Ihre PV-Anlage und Ihren Stromverbrauch.
        </p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
          {/* No prefetch: the workspace is rendered per request and reads the session. */}
          <Link href={WORKSPACE_PATH} prefetch={false} className={`${BUTTON} min-h-11 sm:px-6`}>
            Berechnung starten
          </Link>
          <a href={`#${HOW_IT_WORKS_ID}`} className={`${SECONDARY_BUTTON} min-h-11 sm:px-6`}>
            So funktioniert es
          </a>
        </div>
        <p className={`mt-8 border-t border-line pt-4 ${TRUST_LINE_CLASS}`}>{TRUST_LINE}</p>
      </div>
      <ExampleResult />
    </section>
  );
}

type ProductPanel = {
  tone: "physics" | "economics";
  index: string;
  product: string;
  category: string;
  unit: string;
  question: string;
  text: string;
};

const PANELS: readonly [ProductPanel, ProductPanel] = [
  {
    tone: "physics",
    index: "01",
    product: "SPEICHERGRENZE",
    category: "Physikalische Analyse",
    unit: "kWh",
    question: "Wie groß sollte Ihr Batteriespeicher sein?",
    text: "Simulation Ihrer PV-Erzeugung, Ihres Stromverbrauchs und verschiedener Speichergrößen.",
  },
  {
    tone: "economics",
    index: "02",
    product: "SPEICHERWERT",
    category: "Wirtschaftliche Analyse",
    unit: "EUR",
    question: "Was darf Ihr Batteriespeicher kosten?",
    text: "Wirtschaftliche Bewertung auf Basis der physikalischen Simulation, Ihres Strompreises und Ihrer Einspeisevergütung.",
  },
];

const TONE = {
  physics: { text: "text-physics", band: "bg-physics-soft" },
  economics: { text: "text-accent-text", band: "bg-accent-soft" },
} as const;

/** The product name leads the panel; the unit is a secondary visual. */
function Panel({ panel, headingId }: { panel: ProductPanel; headingId: string }) {
  const tone = TONE[panel.tone];
  return (
    <article className="flex min-w-0 flex-1 flex-col border border-line bg-surface" aria-labelledby={headingId}>
      <header className={`border-b border-line-soft px-4 py-3.5 sm:px-5 sm:py-4 ${tone.band}`}>
        <h3
          id={headingId}
          className={`flex flex-wrap items-baseline gap-x-2 text-[1.25rem] font-extrabold leading-tight tracking-[-0.02em] sm:text-[1.5rem] lg:text-[1.25rem] xl:text-[1.75rem] ${tone.text}`}
        >
          <span aria-hidden className="whitespace-nowrap font-mono text-[0.9em] font-semibold tracking-normal">
            {panel.index} /
          </span>
          <span className="whitespace-nowrap">{panel.product}</span>
        </h3>
        <p className="mt-1 font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-ink-secondary sm:text-xs">
          {panel.category}
        </p>
      </header>
      <div className="flex flex-1 flex-col px-4 py-5 sm:px-5 sm:py-6">
        <p aria-hidden className={`text-[2.5rem] font-extrabold leading-none tracking-[-0.04em] ${tone.text}`}>
          {panel.unit}
        </p>
        <p className="mt-4 text-lg font-bold leading-[1.25] tracking-[-0.01em] text-ink sm:text-xl">{panel.question}</p>
        <p className={`mt-3 ${BODY}`}>{panel.text}</p>
      </div>
    </article>
  );
}

/**
 * Direction of the shared calculation: a horizontal arrow on desktop, a
 * vertical one on mobile. One label, one line, one arrowhead per breakpoint.
 */
function Connector() {
  return (
    <div
      className="flex items-center justify-center gap-3 py-3 lg:w-48 lg:flex-col lg:gap-2 lg:px-3 lg:py-0"
      role="presentation"
    >
      <div aria-hidden className="flex h-14 flex-col items-center lg:order-2 lg:h-auto lg:w-full lg:flex-row">
        <span className="w-px flex-1 bg-ink lg:h-px lg:w-auto" />
        <span className="h-0 w-0 border-x-[5px] border-t-[8px] border-x-transparent border-t-ink lg:hidden" />
        <span className="hidden h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-ink lg:block" />
      </div>
      <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-ink lg:order-1 lg:text-center">
        Berechnungsgrundlage
      </p>
    </div>
  );
}

function Relationship() {
  return (
    <section
      id={HOW_IT_WORKS_ID}
      aria-labelledby="landing-flow-title"
      className="scroll-mt-[4.5rem] min-w-0 border-t border-line bg-surface-muted/40 px-4 py-12 sm:px-8 sm:py-16 lg:px-10"
    >
      <p className={`${EYEBROW} text-accent-text`}>Zwei Analysen. Eine Entscheidung.</p>
      <h2 id="landing-flow-title" className={`mt-3 ${H2}`}>
        Von der Energie zur Wirtschaftlichkeit.
      </h2>
      <p className={`mt-3 max-w-reading ${BODY}`}>
        Eine wirtschaftliche Bewertung setzt voraus, dass wir wissen, wie ein Batteriespeicher in Ihrem Haushalt
        tatsächlich genutzt wird.
      </p>

      <div className="mt-8 flex min-w-0 flex-col lg:flex-row lg:items-stretch">
        <div className="flex min-w-0 lg:flex-1">
          <Panel panel={PANELS[0]} headingId="landing-panel-physics" />
        </div>
        <div className="lg:flex lg:items-center">
          <Connector />
        </div>
        <div className="flex min-w-0 lg:flex-1">
          <Panel panel={PANELS[1]} headingId="landing-panel-economics" />
        </div>
      </div>

      <div className="mt-6 max-w-reading space-y-2">
        <p className="text-sm font-semibold leading-[1.55] text-ink sm:text-base">
          SPEICHERWERT nutzt die Anlagen- und Verbrauchsdaten Ihrer SPEICHERGRENZE-Berechnung als Grundlage für die
          langfristige wirtschaftliche Bewertung.
        </p>
        <p className={BODY}>
          Eine gemeinsame Datengrundlage. Keine doppelte Dateneingabe bei Verwendung einer gespeicherten Berechnung.
        </p>
      </div>
    </section>
  );
}

const CELL_LABEL = `${EYEBROW} text-[0.6875rem] text-ink-secondary sm:text-[0.6875rem]`;
const BULLET = "mt-[0.45em] h-1.5 w-1.5 shrink-0 bg-accent";

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-2 space-y-2 text-sm leading-[1.5] text-ink-secondary">
      {items.map((item, index) => (
        <li key={index} className="flex gap-2.5">
          <span aria-hidden className={BULLET} />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Scenario wording comes from the economics engine's scenario set, not from a copy. */
function growthScenarioText(): string {
  const standard = GROWTH_OPTIONS.find((o) => o.isDefault)!;
  const others = GROWTH_OPTIONS.filter((o) => !o.isDefault).map((o) => `${o.pct} %`);
  return `${standard.pct} % pro Jahr (Standard); ${others.join(" und ")} zum Vergleich`;
}

function Metric({ value, unit, caption }: { value: string; unit: string; caption: string }) {
  return (
    <li className="min-w-0 bg-surface p-3.5 sm:p-4">
      <p className="flex flex-wrap items-baseline gap-x-1.5 text-ink">
        <span className="text-[1.625rem] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-accent-text sm:text-[1.875rem]">
          {value}
        </span>
        <span className="text-sm font-semibold">{unit}</span>
      </p>
      <p className="mt-1.5 text-xs leading-[1.45] text-ink-secondary">{caption}</p>
    </li>
  );
}

function HowItIsComputed() {
  const scope = modelScope();
  const ageing = ageingScenario();
  return (
    <div className="mt-12 min-w-0 border-t border-line pt-8">
      <h3 className="text-[1.375rem] font-bold leading-[1.2] tracking-[-0.01em] text-ink sm:text-[1.625rem]">
        So entsteht Ihr Speicherwert.
      </h3>
      <p className={`mt-3 max-w-reading ${BODY}`}>
        SPEICHERWERT übernimmt die Angaben Ihrer gespeicherten SPEICHERGRENZE-Berechnung und simuliert damit jede
        Speichergröße über 15 Betriebsjahre – jeweils im Vergleich zur Anlage ohne Batteriespeicher.
      </p>

      <ul
        aria-label="Umfang der Berechnung"
        className="mt-6 grid grid-cols-2 gap-px border border-line bg-line lg:grid-cols-4"
      >
        <Metric
          value={`${scope.minKwh}–${scope.maxKwh}`}
          unit="kWh"
          caption="Speichergrößen in 1-kWh-Schritten"
        />
        <Metric
          value={String(scope.sizeCount)}
          unit="Speichergrößen"
          caption="untersucht, dazu die Referenz ohne Speicher"
        />
        <Metric
          value={String(scope.weatherYearCount)}
          unit="Wetterjahre"
          caption={`historische Wetterdaten ${scope.firstWeatherYear}–${scope.lastWeatherYear}`}
        />
        <Metric value="10 und 15" unit="Betriebsjahre" caption="Auswertung des kumulierten Nutzens" />
      </ul>
      <p className="mt-2 text-xs leading-[1.5] text-ink-muted">
        Jedes Betriebsjahr wird mit allen {scope.weatherYearCount} Wetterjahren simuliert; der Jahresnutzen ist deren
        Mittelwert.
      </p>

      <div className="mt-5 grid min-w-0 divide-y divide-line border border-line bg-surface md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="min-w-0 p-4 sm:p-5">
          <p className={CELL_LABEL}>Aus der Simulation</p>
          <p className="mt-2 text-sm leading-[1.5] text-ink-secondary">
            Je Speichergröße, im Vergleich zur Anlage ohne Speicher:
          </p>
          <Bullets
            items={[
              <>
                <strong className="font-semibold text-ink">Netzbezug:</strong> vermiedener Strombezug aus dem Netz
              </>,
              <>
                <strong className="font-semibold text-ink">Netzeinspeisung:</strong> entgangene Einspeisung ins Netz
              </>,
            ]}
          />
          <p className="mt-3 text-xs leading-[1.5] text-ink-muted">
            SPEICHERGRENZE zeigt unter anderem den Eigenverbrauch; für den Nutzen zählen nur diese zwei Größen.
            Speicherverluste, Standby und Selbstentladung sind darin bereits enthalten und werden nicht noch einmal
            abgezogen.
          </p>
        </div>

        <div className="min-w-0 p-4 sm:p-5">
          <p className={CELL_LABEL}>Wirtschaftliche Parameter</p>
          <p className="mt-2 text-sm font-semibold text-ink">Ihre Angaben</p>
          <Bullets items={["Strompreis im 1. Jahr (brutto, ohne Grundpreis)", "Einspeisevergütung (über 15 Jahre konstant)"]} />
          <p className="mt-3 text-sm font-semibold text-ink">Modellannahmen</p>
          <Bullets
            items={[
              <>Strompreissteigerung: {growthScenarioText()}</>,
              `Batteriealterung: Die nutzbare Kapazität sinkt linear auf ${ageing.after10Pct} % nach 10 und ${ageing.after15Pct} % nach 15 Jahren.`,
            ]}
          />
          <p className="mt-3 text-xs leading-[1.5] text-ink-muted">
            {`Szenarien, keine Prognosen. Die angenommene Restkapazität von ${ageing.after15Pct} % nach 15 Jahren ist eine Extrapolation, keine Herstellergarantie.`}
          </p>
        </div>

        <div className="min-w-0 p-4 sm:p-5">
          <p className={CELL_LABEL}>Finanzieller Nutzen</p>
          <p className="mt-2 border-l-2 border-accent pl-3 text-sm leading-[1.5] text-ink">
            Vermiedener Netzbezug × Strompreis
            <br />− entgangene Einspeisung × Einspeisevergütung
          </p>
          <Bullets
            items={[
              "Die Jahreswerte werden zum kumulierten Nutzen nach 10 und 15 Jahren addiert.",
            ]}
          />
          <p className="mt-3 text-xs leading-[1.5] text-ink-muted">
            Ohne Anschaffungs-, Installations- und Wartungskosten, ohne Abzinsung.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Static text of the right column; the interactive time development follows it. */
function ValueExplanation() {
  return (
    <div className="min-w-0 max-w-reading">
      <h3 className="text-[1.375rem] font-bold leading-[1.2] tracking-[-0.01em] text-ink sm:text-[1.625rem]">
        Weniger Strom kaufen. Mehr Solarstrom selbst nutzen.
      </h3>
      <ol className="mt-5 space-y-4">
        {[
          "Gespeicherter Solarstrom ersetzt Strom, den Sie sonst aus dem Netz beziehen müssten.",
          "Der finanzielle Nutzen ergibt sich aus den eingesparten Stromkosten abzüglich der entgangenen Einspeisevergütung.",
          "SPEICHERWERT bewertet diesen Nutzen für jede untersuchte Speichergröße über 10 und 15 Jahre – mit Strompreisentwicklung und Batteriealterung.",
        ].map((text, index) => (
          <li key={index} className="flex gap-3">
            <span
              aria-hidden
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border border-line bg-surface font-mono text-xs font-semibold text-accent-text"
            >
              {index + 1}
            </span>
            <span className={`min-w-0 ${BODY}`}>{text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function StoredSolarSection() {
  return (
    <section
      aria-labelledby="landing-value-title"
      className="min-w-0 border-t border-line px-4 py-12 sm:px-8 sm:py-16 lg:px-10"
    >
      <p className={`${EYEBROW} text-accent-text`}>Die Wirtschaftlichkeit Ihres Speichers</p>
      <h2 id="landing-value-title" className={`mt-3 ${H2}`}>
        Was ist gespeicherter Solarstrom wert?
      </h2>
      <p className={`mt-3 max-w-reading ${BODY}`}>
        Überschüssigen Solarstrom können Sie ins Netz einspeisen oder speichern und später selbst verbrauchen.
      </p>

      <StoredSolarValue explanation={<ValueExplanation />} />

      <HowItIsComputed />
    </section>
  );
}

/**
 * Public product landing page of SPEICHERWERT (`/`). Static text and the
 * illustrative example only: it reads no session and no stored calculation.
 * The calculation entry workspace is `/berechnung`.
 */
export function LandingPage() {
  return (
    <div className="min-w-0">
      <Hero />
      <Relationship />
      <StoredSolarSection />
      <Faq />
      <FinalCta />
    </div>
  );
}
