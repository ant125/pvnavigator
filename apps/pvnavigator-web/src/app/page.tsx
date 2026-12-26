import type { Metadata } from "next";
import Link from "next/link";
import { getMethodikUrl, getSpeicherGrenzeOrigin, getSpeicherwertOrigin } from "@pv-auth/session";

export const metadata: Metadata = {
  description:
    "SPEICHERGRENZE ermittelt, welche Speichergröße zu Ihrer PV-Anlage passt. SPEICHERWERT schätzt den finanziellen Nutzen über 10 und 15 Jahre. Nachvollziehbar und herstellerunabhängig.",
};

type Product = "speichergrenze" | "speicherwert";

type Door = {
  product: Product;
  index: string;
  name: string;
  question: string;
  text: string;
  href: string;
};

type Step = {
  product: Product | "konto";
  tag: string;
  title: string;
  text?: string;
  facts?: ReadonlyArray<readonly [string, string]>;
};

/** Shown host of a tool link, e.g. `speichergrenze.pvnavigator.de` (the local port in development). */
const hostOf = (origin: string) => new URL(origin).host;

/*
 * Copy reflects the implemented products only: SPEICHERGRENZE is physics
 * without prices; SPEICHERWERT reports the cumulative benefit against the
 * same PV system without storage after 10 and 15 years and excludes
 * investment costs (docs/internal/speicherwert-model.md §1).
 */
function doors(): Door[] {
  return [
    {
      product: "speichergrenze",
      index: "01",
      name: "SPEICHERGRENZE",
      question: "Welche Speichergröße ist für meine PV-Anlage sinnvoll?",
      text: "SPEICHERGRENZE vergleicht verschiedene Speicherkapazitäten für Ihre PV-Anlage und Ihren Verbrauch und empfiehlt, wie viel nutzbare Kapazität der Speicher beim Kauf haben sollte.",
      href: getSpeicherGrenzeOrigin(),
    },
    {
      product: "speicherwert",
      index: "02",
      name: "SPEICHERWERT",
      question: "Wie viel Geld kann ich mit einem Batteriespeicher sparen?",
      text: "SPEICHERWERT verwendet eine kompatible SPEICHERGRENZE-Berechnung, Ihren Strompreis und Ihre Einspeisevergütung. Daraus schätzt es den finanziellen Nutzen über 10 und 15 Jahre, verglichen mit derselben PV-Anlage ohne Speicher.",
      href: getSpeicherwertOrigin(),
    },
  ];
}

const STEPS: ReadonlyArray<Step> = [
  {
    product: "speichergrenze",
    tag: "01 · SPEICHERGRENZE",
    title: "Anlage berechnen",
    facts: [
      ["Eingaben", "Standort, PV-Anlage, Jahresverbrauch; optional Wärmepumpe und Elektroauto"],
      ["Verfahren", "Energiebilanz in 15-Minuten-Schritten, PV-Erzeugung aus PVGIS"],
      ["Ergebnis", "Technische Speichergrenze und empfohlene Anfangskapazität, mit PDF-Bericht"],
      ["Nicht enthalten", "Strompreise und Wirtschaftlichkeit"],
    ],
  },
  {
    product: "konto",
    tag: "PVNAVIGATOR_-Konto",
    title: "Berechnung bleibt gespeichert",
    text: "Jede Berechnung liegt in Ihrem Konto und lässt sich wieder öffnen. SPEICHERWERT greift auf diese Berechnungen zu; ein Konto gilt für beide Werkzeuge.",
  },
  {
    product: "speicherwert",
    tag: "02 · SPEICHERWERT",
    title: "Mit Ihren Preisen bewerten",
    facts: [
      ["Grundlage", "Eine kompatible SPEICHERGRENZE-Berechnung aus Ihrem Konto"],
      ["Eingaben", "Strompreis und Einspeisevergütung"],
      ["Ergebnis", "Finanzieller Nutzen je Speichergröße nach 10 und 15 Jahren"],
      ["Nicht enthalten", "Anschaffungs- und Installationskosten"],
    ],
  },
];

function ToolDoor({ door }: { door: Door }) {
  const questionId = `hm-door-${door.product}`;
  return (
    <article className="hm-door" data-product={door.product} aria-labelledby={questionId}>
      <header className="hm-door-band">
        <p className="hm-door-name">
          <span className="hm-door-index" aria-hidden="true">{door.index}</span>
          {door.name}
        </p>
        <p className="hm-live">Verfügbar</p>
      </header>
      <div className="hm-door-body">
        <h2 id={questionId} className="hm-door-q">„{door.question}“</h2>
        <p className="hm-door-text">{door.text}</p>
        {/* On phones this row sits directly under the question (CSS order). */}
        <div className="hm-door-foot">
          <a href={door.href} className="hm-door-cta">
            {door.name} öffnen <span aria-hidden="true">↗</span>
          </a>
          <span className="hm-door-host">{hostOf(door.href)}</span>
        </div>
      </div>
    </article>
  );
}

export default function HomePage() {
  return (
    <div className="hm-wrap">
      <section className="hm-hero" aria-labelledby="hm-title">
        <div className="hm-hero-head">
          <div>
            <p className="hm-kicker">PVNAVIGATOR_ / Werkzeuge für PV und Speicher</p>
            <h1 id="hm-title">Zwei Fragen vor dem Speicherkauf.</h1>
          </div>
          <p className="hm-lede">
            Für jede Frage gibt es ein eigenes Werkzeug, und beide sind heute verfügbar. Gerechnet wird mit Ihren
            eigenen Angaben, nachvollziehbar und herstellerunabhängig.
          </p>
        </div>
        <div className="hm-doors">
          {doors().map((door) => (
            <ToolDoor key={door.product} door={door} />
          ))}
        </div>
        <p className="hm-principles">Offen für alle · Privat und gewerblich kostenlos · Ein Konto für beide Werkzeuge</p>
      </section>

      <section className="hm-section" aria-labelledby="hm-flow-title">
        <h2 id="hm-flow-title" className="hm-band">So arbeiten beide Werkzeuge zusammen</h2>
        <ol className="hm-flow">
          {STEPS.map((step) => (
            <li key={step.title} data-product={step.product}>
              <p className="hm-flow-tag">{step.tag}</p>
              <h3>{step.title}</h3>
              {step.text ? <p className="hm-flow-text">{step.text}</p> : null}
              {step.facts ? (
                <dl className="hm-facts">
                  {step.facts.map(([term, value]) => (
                    <div key={term}>
                      <dt>{term}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <div className="hm-pair">
        <section className="hm-panel" aria-labelledby="hm-methodik-title">
          <p className="hm-kicker">Nachvollziehbarkeit</p>
          <h2 id="hm-methodik-title">Methodik und Annahmen einsehen</h2>
          <p>
            Die Methodik beschreibt die Energiesimulation von SPEICHERGRENZE: Datenquellen, Rechenschritte, Annahmen
            und Grenzen des Modells. SPEICHERWERT baut auf derselben Simulation auf.
          </p>
          <a className="hm-link" href={getMethodikUrl()}>Methodik lesen <span aria-hidden="true">→</span></a>
        </section>
        <section className="hm-panel" aria-labelledby="hm-konto-title">
          <p className="hm-kicker">Ihr Arbeitsbereich</p>
          <h2 id="hm-konto-title">Berechnungen wiederfinden</h2>
          <p>
            Gespeicherte Berechnungen und Berichte finden Sie in Ihrem Konto, geordnet nach Adresse. Von dort öffnen
            Sie jeden Bericht erneut.
          </p>
          <Link className="hm-link" href="/konto">Mein Konto öffnen <span aria-hidden="true">→</span></Link>
        </section>
      </div>

      <section className="hm-section hm-planned" aria-labelledby="hm-shadow-title">
        <h2 className="hm-band hm-band-quiet">In Planung</h2>
        <div className="hm-planned-body">
          <div className="hm-planned-head">
            <p className="hm-planned-index" aria-hidden="true">03</p>
            <h3 id="hm-shadow-title">Shadow</h3>
            <p className="hm-planned-status">Geplant</p>
          </div>
          <div>
            <p>
              Ein geplantes PVNAVIGATOR_-Werkzeug für Dachgeometrie und Verschattung, als Grundlage für die
              PV-Planung.
            </p>
            <p className="hm-planned-note">Noch nicht verfügbar. Adresse und Start werden später bekanntgegeben.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
