import { modelScope } from "../modelFacts";
import { container, rail, sectionTitle } from "./styles";

/*
 * Preliminary price concept (variant A, "Preisblatt"). Nothing here is bookable:
 * payments, subscriptions and the PDF report are not implemented, so every
 * action is a disabled "Demnächst verfügbar" control.
 */
const privateFeatures = [
  `${modelScope().sizeCount} Speichergrößen im Vergleich`,
  "Finanzieller Nutzen über 10 und 15 Jahre",
  "Drei Strompreisszenarien",
  "Berücksichtigung der Batteriealterung",
  "Individuell für Ihre PV-Anlage",
  "Interaktive Analyseergebnisse",
  "Professioneller PDF-Bericht (geplant)",
];

const professionalFeatures = ["SPEICHERGRENZE", "SPEICHERWERT", "Professionelle PDF-Berichte", "Gewerbliche Nutzung"];

const plans = [
  { name: "PVNAVIGATOR_ LITE", price: "24,90 €", projects: 15 },
  { name: "PVNAVIGATOR_ PRO", price: "44,90 €", projects: 50 },
];

function Availability({ dark = false }: { dark?: boolean }) {
  return (
    <button
      type="button"
      disabled
      className={`inline-flex min-h-11 max-w-full cursor-not-allowed items-center gap-2 border px-3 py-2 text-left text-sm font-bold ${dark ? "border-[#8398a6] bg-[#32434d] text-[#fafafa]" : "border-[#aebdc7] bg-[#edf2f5] text-[#43545f]"}`}
    >
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dark ? "bg-[#f4c36a]" : "bg-[#a33b19]"}`} />
      Demnächst verfügbar
    </button>
  );
}

function PrivateFeatures() {
  return (
    <div className="min-w-0 bg-[#fafafa] px-5 py-6 sm:px-8 sm:py-8 lg:p-10">
      <h4 className="text-xl font-extrabold tracking-[-0.025em]">Geplanter Leistungsumfang</h4>
      <ul className="mt-3 grid sm:grid-cols-2 sm:gap-x-6">
        {privateFeatures.map((feature, i) => (
          <li key={feature} className="flex gap-x-3 border-b border-[#c9d4dc] py-3 text-sm leading-relaxed font-semibold">
            <span aria-hidden="true" className="font-mono font-medium text-[#a33b19]">
              {String(i + 1).padStart(2, "0")}
            </span>
            {feature}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Price() {
  return (
    <div className="min-w-0">
      <p className="font-mono text-[clamp(3.25rem,7vw,6.4rem)] leading-none font-medium tracking-[-0.075em] whitespace-nowrap text-[#f4c36a]">
        6,99&nbsp;€
      </p>
      <p className="mt-2 text-sm font-bold text-[#dce5ec]">Einmalzahlung · Endpreis</p>
    </div>
  );
}

function PrivateOffer() {
  return (
    <div className="mt-7 grid border-y border-[#c9d4dc] lg:grid-cols-[minmax(0,.78fr)_minmax(0,1.22fr)]">
      <div className="min-w-0 border-t-4 border-[#e65b29] bg-[#222d35] p-5 text-[#fafafa] sm:p-8 lg:p-10">
        <div className="min-w-0">
          <h3 className={`${rail} text-[#fafafa]`}>SPEICHERWERT</h3>
          <div className="mt-5">
            <Price />
          </div>
          <p className="mt-5 max-w-[36ch] text-lg leading-snug font-extrabold sm:text-xl">
            Individuelle Analyse inklusive geplantem PDF-Bericht.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[#dce5ec]">Kein Abonnement erforderlich.</p>
        </div>
        <div className="mt-5 border-t border-[#647783] pt-4">
          <Availability dark />
        </div>
      </div>
      <PrivateFeatures />
    </div>
  );
}

function ProfessionalOffers() {
  return (
    <div className="mt-10 grid gap-6 border-y border-[#aebdc7] bg-[#edf2f5] px-5 py-6 sm:mt-12 sm:px-8 sm:py-8 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.15fr)] lg:gap-10 lg:px-10">
      <div className="min-w-0">
        <h3 className="text-2xl leading-tight font-extrabold tracking-[-0.035em] sm:text-3xl">Sie sind PV-Fachbetrieb?</h3>
        <p className="mt-2 max-w-[53ch] text-base leading-relaxed text-[#43545f]">
          Nutzen Sie unsere Analysen regelmäßig für Ihre professionelle Kundenberatung.
        </p>
        <h4 className="mt-4 text-sm font-bold">Für beide Abos vorgesehen</h4>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-sm leading-relaxed text-[#43545f]">
          {professionalFeatures.map((feature) => (
            <li key={feature} className="flex gap-2">
              <span aria-hidden="true" className="mt-[0.6em] size-1 shrink-0 bg-[#a33b19]" />
              {feature}
            </li>
          ))}
        </ul>
        <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-[#43545f]">
          Ein Kundenprojekt soll beide Analysen und die zugehörigen PDF-Berichte umfassen.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {plans.map(({ name, price, projects }) => (
          <li key={name} className="min-w-0 border-t border-[#9fb1bd] pt-3">
            <div>
              <h4 className="font-mono text-sm font-bold tracking-wide">{name}</h4>
              <p className="mt-2 text-sm font-medium text-[#43545f]">{projects} Kundenprojekte pro Monat</p>
            </div>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-mono text-2xl leading-none font-medium tracking-[-0.05em] whitespace-nowrap">{price}</span>{" "}
              <span className="text-sm text-[#43545f]">pro Monat · netto</span>
            </p>
            <div className="mt-3">
              <Availability />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SolarOffers() {
  return (
    <section id="angebote" aria-labelledby="angebote-title" className="scroll-mt-5 border-b border-[#c9d4dc] bg-[#fafafa] py-12 sm:py-17">
      <div className={container}>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <p className={`${rail} text-[#a33b19]`}>IHRE INDIVIDUELLE SPEICHERANALYSE</p>
            <h2 id="angebote-title" className={`${sectionTitle} mt-3`}>
              Wissen, bevor Sie investieren.
            </h2>
            <p className="mt-4 max-w-[57ch] leading-relaxed text-[#43545f] sm:text-lg">
              Eine fundierte Entscheidung für Ihren Batteriespeicher beginnt mit einer individuellen Analyse.
            </p>
          </div>
        </div>
        <div className="mt-5 flex items-baseline gap-2 text-sm leading-relaxed text-[#43545f]">
          <span aria-hidden="true" className="size-2 shrink-0 bg-[#e65b29]" />
          <p>
            <strong>Vorläufiges Preiskonzept.</strong> Alle gezeigten Angebote sind geplant und noch nicht buchbar.
          </p>
        </div>
        <PrivateOffer />
        <ProfessionalOffers />
      </div>
    </section>
  );
}
