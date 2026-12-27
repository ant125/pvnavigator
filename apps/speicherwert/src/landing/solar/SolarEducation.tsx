import { PriceDevelopment } from './PriceDevelopment'
import { FEED_IN_EXAMPLE_NOTE, STORED_SOLAR_DEFAULTS, STORED_SOLAR_DISCLOSURE, STORED_SOLAR_EFFICIENCY_PCT, storedSolarExample } from '../storedSolar'
import { container, rail, sectionTitle } from './styles'

// All amounts come from the landing page's stored-solar module (itself built on @energy-economics/core
// for the price path); this file only formats them.
const example = storedSolarExample(STORED_SOLAR_DEFAULTS)
const price = STORED_SOLAR_DEFAULTS.purchaseCtPerKwh
const tariff = STORED_SOLAR_DEFAULTS.feedInCtPerKwh
const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
const twoDecimals = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const cents = (value: number) => `${decimal.format(value)} ct`

const outcomes = [
  { id: 'grid', context: 'Ohne Speicher', title: 'Ins Netz einspeisen', energy: `${decimal.format(example.exportedKwh)} kWh eingespeist`, label: 'Einspeisevergütung', amount: example.forgoneFeedInCt },
  { id: 'storage', context: 'Mit Speicher', title: 'Später selbst verbrauchen', energy: `${decimal.format(example.usableKwh)} kWh nutzbar · Speicherverluste ${decimal.format(example.lossKwh)} kWh`, label: 'Vermiedene Stromkosten', amount: example.avoidedCostCt },
] as const
const benefit = example.benefitCt
const netAmount = `+${cents(benefit)}`

function Outcome({ item }: { item: (typeof outcomes)[number] }) {
  return <div className="border-b border-[#aebdc7] py-4 first:border-t">
    <p className={`font-mono text-sm font-medium uppercase tracking-wide ${item.id === 'grid' ? 'text-[#43545f]' : 'text-[#a33b19]'}`}>{item.context}</p>
    <h3 className="mt-1 text-lg font-extrabold sm:text-xl">{item.title}</h3>
    <p className="mt-2 text-sm leading-relaxed text-[#43545f]">{item.energy}</p>
    <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0"><span className="font-mono text-2xl font-medium tabular-nums">{cents(item.amount)}</span><span className="text-sm font-semibold">{item.label}</span></p>
  </div>
}

function BalanceLine({ minus = false }: { minus?: boolean }) {
  return <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm leading-snug">
    <strong className="font-mono text-base whitespace-nowrap">{minus ? '−' : ''}{cents(minus ? example.forgoneFeedInCt : example.avoidedCostCt)}</strong>
    <span>{minus ? 'Entgangene Einspeisevergütung' : 'Vermiedene Stromkosten'}</span>
  </p>
}

function SurplusVisual() {
  return <div className="grid gap-6 bg-[#fafafa] px-4 py-5 sm:px-7 sm:py-7 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1fr)] lg:gap-10">
    <div>
      <p className="mb-3 font-mono text-sm font-medium text-[#43545f]">1 kWh PV-Überschuss</p>
      {outcomes.map((item) => <Outcome key={item.id} item={item} />)}
    </div>
    <div className="flex flex-col justify-center border-l-4 border-[#e65b29] bg-[#edf2f5] p-4 sm:p-6 lg:p-8">
      <p className="font-mono text-[clamp(2.75rem,7.1vw,6.2rem)] leading-none font-medium tracking-[-0.065em] whitespace-nowrap text-[#a33b19]">{netAmount}</p>
      <p className="mt-2 text-lg font-extrabold sm:text-2xl">Zusätzlicher finanzieller Nutzen</p>
      <div className="mt-4 space-y-2 border-t border-[#aebdc7] pt-3"><BalanceLine /><BalanceLine minus /></div>
    </div>
  </div>
}

function SurplusExample() {
  // A and C remain internal concepts; the public section always displays B.
  return <figure className="mt-7 border-y border-[#aebdc7]">
    <figcaption className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-[#aebdc7] py-3">
      <strong className="text-base">Beispiel: 1 kWh überschüssiger Solarstrom</strong>
      <span className="bg-[#dce5ec] px-2 py-1 font-mono text-xs font-medium uppercase tracking-wide">Vereinfacht</span>
    </figcaption>
    <dl className="grid gap-x-6 gap-y-2 border-b border-[#aebdc7] py-3 sm:grid-cols-3">
      <div><dt className="text-sm font-bold">Strompreis <span className="ml-2 font-mono">{cents(price)}/kWh</span></dt><dd className="text-sm text-[#43545f]">Brutto, ohne Grundpreis</dd></div>
      <div><dt className="text-sm font-bold">Einspeisevergütung <span className="ml-2 font-mono">{twoDecimals.format(tariff)} ct/kWh</span></dt><dd className="text-sm text-[#43545f]">Beispielwert, Stand 26.12.2026</dd></div>
      <div><dt className="text-sm font-bold">Vereinfachter Wirkungsgrad <span className="ml-2 font-mono">{STORED_SOLAR_EFFICIENCY_PCT} %</span></dt></div>
    </dl>
    <SurplusVisual />
  </figure>
}

const principles = [
  'Gespeicherter Solarstrom ersetzt Strom, den Sie sonst aus dem Netz beziehen müssten.',
  'Der finanzielle Nutzen ergibt sich aus den eingesparten Stromkosten abzüglich der entgangenen Einspeisevergütung.',
  'SPEICHERWERT bewertet diesen Nutzen für jede untersuchte Speichergröße über 10 und 15 Jahre – mit Strompreisentwicklung und Batteriealterung.',
]

export function SolarEducation() {
  return <>
    <section aria-labelledby="solarwert-title" className="border-y border-[#c9d4dc] bg-[#edf2f5] py-12 sm:py-18">
      <div className={container}>
        <p className={`${rail} text-[#a33b19]`}>Die Wirtschaftlichkeit Ihres Speichers</p>
        <h2 id="solarwert-title" className={`${sectionTitle} mt-3`}>Was ist gespeicherter Solarstrom wert?</h2>
        <p className="mt-4 max-w-[68ch] text-base leading-relaxed text-[#43545f] sm:text-lg">Überschüssigen Solarstrom können Sie ins Netz einspeisen oder speichern und später selbst verbrauchen.</p>

        <SurplusExample />
        <div className="mt-6 max-w-[88ch] space-y-2 text-sm leading-relaxed text-[#43545f] sm:mt-7">
          <p className="font-bold text-[#222d35]">Bei diesen Werten ist Speichern finanziell günstiger als Einspeisen.</p>
          <p>{STORED_SOLAR_DISCLOSURE}</p>
          <p>Der Wirkungsgrad von {STORED_SOLAR_EFFICIENCY_PCT} % ist eine vereinfachte Annahme zur Veranschaulichung, nicht der Wert eines simulierten Speichers; Verluste werden nur einmal berücksichtigt. Gemeint ist 1 kWh überschüssiger Strom, nicht 1 kWh Speicherkapazität.</p>
          <p>{FEED_IN_EXAMPLE_NOTE}</p>
          <p>Verglichen wird stets dieselbe PV-Anlage mit und ohne Speicher. Solarstrom, den Sie auch ohne Speicher direkt selbst verbrauchen würden, wird dem Speicher nicht zugerechnet.</p>
        </div>
      </div>
    </section>

    <section aria-labelledby="solarstrom-title" className={`${container} py-12 sm:py-18`}>
      <div className="grid gap-6 border-y border-[#aebdc7] py-5 sm:py-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-14">
        <h2 id="solarstrom-title" className="max-w-[17ch] text-[clamp(1.85rem,3.6vw,3rem)] leading-[1.12] font-extrabold tracking-[-0.04em]">Weniger Strom kaufen. Mehr Solarstrom selbst nutzen.</h2>
        <ol className="divide-y divide-[#c9d4dc]">
          {principles.map((line, i) => <li key={line} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 py-3 first:pt-0 last:pb-0">
            <span aria-hidden="true" className="font-mono text-sm font-medium text-[#a33b19]">0{i + 1}</span>
            <p className="leading-relaxed text-[#43545f]">{line}</p>
          </li>)}
        </ol>
      </div>

      <div className="mt-9 sm:mt-14">
        <h3 className="text-[clamp(1.8rem,3.5vw,2.85rem)] leading-tight font-extrabold tracking-[-0.04em]">Wie sich der Wert einer Kilowattstunde verändert.</h3>
        <p className="mt-3 max-w-[72ch] leading-relaxed text-[#43545f]">Steigt der Strompreis, ersetzt dieselbe gespeicherte kWh teureren Netzstrom. Die entgangene Einspeisevergütung bleibt in diesem Beispiel gleich.</p>
        <PriceDevelopment />
        <div className="mt-5 max-w-[83ch] border-l-2 border-[#aebdc7] pl-3 sm:mt-6 sm:pl-4">
          <p className="text-sm leading-relaxed font-bold">Je 1 kWh im jeweiligen Betriebsjahr, nicht kumuliert.</p>
          <p className="mt-2 text-sm leading-relaxed text-[#43545f]">Das sind keine Gesamtersparnisse über 10 oder 15 Jahre. Der Strompreis steigt jährlich um den gewählten Satz (Jahr 1 = heutiger Preis), die Einspeisevergütung bleibt konstant. Ohne Batteriealterung und Investitionskosten. Die Berechnung in SPEICHERWERT berücksichtigt die Batteriealterung.</p>
        </div>
      </div>
    </section>
  </>
}
