import { getHubOrigin, getMethodikUrl } from '@pv-auth/session'
import Link from 'next/link'

import { faqItems } from '../faqContent'
import { WORKSPACE_PATH, TRUST_LINE } from '../shared'
import { ageingScenario, modelScope } from '../modelFacts'
import { AccountActions } from './AccountActions'
import { Arrow } from './Arrow'
import ProcessStory from './ProcessStory'
import { SolarBrand as Brand } from './SolarBrand'
import SolarDemo from './SolarDemo'
import { SolarEducation } from './SolarEducation'
import { SolarHeader } from './SolarHeader'
import { SolarOffers } from './SolarOffers'
import { demoFacts, growthScenarioText } from './solarFacts'
import { action, container, darkAction, rail, sectionTitle } from './styles'

const formula = [
  ['+', 'Vermiedene Stromkosten', 'Vermiedener Netzbezug × Strompreis'],
  ['−', 'Entgangene Einspeisevergütung', 'Entgangene Einspeisung × Einspeisevergütung'],
  ['=', 'Finanzieller Nutzen', 'Aufsummiert über 10 oder 15 Jahre'],
]

/**
 * Public landing page of SPEICHERWERT (`/`, Solar Intelligence design). Static text, illustrative prototype
 * demo and the real session in the header only: it reads no stored calculation. The calculation entry is `/berechnung`.
 */
export function SolarLanding() {
  const hub = getHubOrigin()
  const scope = modelScope()
  const ageing = ageingScenario()
  const facts = demoFacts()
  return <div id="start" className="bg-[#fafafa] text-[#222d35] selection:bg-[#f4c36a] selection:text-[#222d35]">
    <SolarHeader accountMobile={<AccountActions />} accountDesktop={<AccountActions />} />
    <main>
      <section aria-labelledby="solar-title" className={`${container} relative pt-6 pb-6 sm:pt-10 sm:pb-9 lg:pt-12 lg:pb-10`}>
        <p className={`${rail} flex items-center gap-1.5 text-[#43545f] sm:gap-2.5`}><span className="h-0.5 w-3 shrink-0 bg-[#e65b29] sm:w-6" aria-hidden="true" />Wirtschaftliche Speicheranalyse</p>
        <div className="mt-4 grid min-w-0 gap-y-5 sm:mt-5 lg:mt-7 lg:grid-cols-12 lg:items-center lg:gap-x-12 xl:items-end">
          <h1 id="solar-title" className="min-w-0 text-[clamp(2.1rem,5.9vw,5.5rem)] leading-[1.02] font-extrabold tracking-[-0.04em] lg:col-span-7">Was bringt <span className="lg:block">Ihnen Ihr</span> <span className="text-[#a33b19] lg:block">Batteriespeicher?</span></h1>
          <div className="min-w-0 lg:col-span-5 lg:border-l lg:border-[#c9d4dc] lg:pl-8">
            <p className="max-w-[52ch] text-base leading-[1.55] font-semibold text-[#43545f] sm:text-lg">Wie viel Geld können Sie sparen? Und lohnt sich ein größerer Speicher?</p>
            <p className="mt-3 max-w-[60ch] leading-relaxed text-[#43545f]">SPEICHERWERT berechnet den finanziellen Nutzen verschiedener Speichergrößen über 10 und 15 Jahre – individuell für Ihre PV-Anlage und Ihren Stromverbrauch.</p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 sm:mt-5">
              <a href="#demo" className={`${action} bg-[#e65b29] text-[#191f23] hover:bg-[#f4c36a]`}>Produktdemo ausprobieren <Arrow dir="down" /></a>
              <Link href={WORKSPACE_PATH} prefetch={false} className="inline-flex min-h-12 items-center gap-2 text-sm font-bold underline-offset-4 hover:underline">Berechnung starten <Arrow /></Link>
            </div>
            <p className="mt-3 text-sm font-semibold text-[#43545f]">{TRUST_LINE}</p>
          </div>
        </div>
      </section>
      <div className="relative isolate border-y border-[#afbfca] bg-[#dce5ec]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(#8ea3b32e_1px,transparent_1px),linear-gradient(90deg,#8ea3b32e_1px,transparent_1px)] bg-size-[24px_24px] [mask-image:linear-gradient(black,transparent_76%)]" />
        <div className={`${container} py-4 sm:py-6`}>
          <SolarDemo facts={facts} />
        </div>
      </div>
      <div className={`${container} pt-6 pb-10 sm:pt-8 sm:pb-14`}>
        <dl className="grid divide-y divide-[#c9d4dc] border-y border-[#c9d4dc] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[[String(scope.sizeCount), `Speichergrößen von ${scope.minKwh} bis ${scope.maxKwh} kWh`], [String(scope.weatherYearCount), 'historische Wetterjahre'], ['10 / 15', 'Jahre im wirtschaftlichen Vergleich']].map(([n, text]) => <div key={n} className="flex min-w-0 items-center gap-3 px-2 py-3 sm:block sm:px-5 sm:py-4 first:sm:pl-0 lg:flex lg:gap-4"><dt className="order-2 text-sm font-semibold text-[#43545f]">{text}</dt><dd className="order-1 whitespace-nowrap font-mono text-3xl tracking-[-0.045em] sm:text-4xl">{n}</dd></div>)}
        </dl>
      </div>
      <section id="ablauf" aria-labelledby="ablauf-title" className={`${container} scroll-mt-5 pb-13 sm:pb-20`}>
        <span id="so-funktioniert-es" aria-hidden="true" />
        <p className={`${rail} text-[#a33b19]`}>01 / Der Ablauf</p>
        <p className="mt-3 text-sm font-bold text-[#43545f]">Zwei Analysen. Eine Entscheidung.</p>
        <h2 id="ablauf-title" className={`${sectionTitle} mt-2`}>Von der Energie zur Wirtschaftlichkeit.</h2>
        <p className="mt-4 max-w-[76ch] leading-relaxed text-[#43545f]">Eine wirtschaftliche Bewertung setzt voraus, dass wir wissen, wie ein Batteriespeicher in Ihrem Haushalt tatsächlich genutzt wird.</p>
        <p className="mt-4 text-lg font-extrabold text-[#222d35]">Einmal simulieren. Mit neuen Preisen bewerten.</p>
        <ProcessStory />
        <div className="mt-5 grid gap-y-4 border-t border-[#c9d4dc] pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(150px,.34fr)_minmax(0,1fr)] lg:gap-x-3 xl:gap-x-5">
          <div>
            <p className={`${rail} text-[#2c473a]`}>Physikalische Analyse · kWh</p>
            <h3 className="mt-1 font-extrabold">Wie groß sollte Ihr Batteriespeicher sein?</h3>
            <p className="mt-1 leading-relaxed text-[#43545f]">Simulation Ihrer PV-Erzeugung, Ihres Stromverbrauchs und verschiedener Speichergrößen.</p>
          </div>
          <div className="lg:col-start-3">
            <p className={`${rail} text-[#285361]`}>Wirtschaftliche Analyse · EUR</p>
            <h3 className="mt-1 font-extrabold">Was darf Ihr Batteriespeicher kosten?</h3>
            <p className="mt-1 leading-relaxed text-[#43545f]">Wirtschaftliche Bewertung auf Basis der physikalischen Simulation, Ihres Strompreises und Ihrer Einspeisevergütung.</p>
          </div>
        </div>
        <div className="mt-5 max-w-[83ch]">
          <h3 className="font-extrabold">Berechnungsgrundlage</h3>
          <p className="mt-1 leading-relaxed text-[#43545f]">SPEICHERWERT nutzt die Anlagen- und Verbrauchsdaten Ihrer SPEICHERGRENZE-Berechnung als Grundlage für die langfristige wirtschaftliche Bewertung.</p>
          <p className="mt-2 font-semibold">Eine gemeinsame Datengrundlage. Keine doppelte Dateneingabe bei Verwendung einer gespeicherten Berechnung.</p>
        </div>
      </section>
      <SolarEducation />
      <section id="methodik" className="relative isolate scroll-mt-5 border-t-4 border-[#e65b29] bg-[#222d35] py-12 text-[#fafafa] sm:py-17">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#293640_0%,transparent_48%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute top-0 right-0 -z-10 h-[26rem] w-[75%] bg-[linear-gradient(#a9becb12_1px,transparent_1px),linear-gradient(90deg,#a9becb12_1px,transparent_1px)] bg-size-[24px_24px] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_73%)]" />
        <div className={container}>
          <p className={`${rail} text-[#f4c36a]`}>02 / Hinter dem Ergebnis</p>
          <h2 className={`${sectionTitle} mt-3 max-w-[21ch]`}>So entsteht Ihr Speicherwert.</h2>
          <div className="mt-6 grid gap-y-6 lg:grid-cols-2 lg:items-start lg:gap-x-12 xl:gap-x-16">
            <div className="max-w-[66ch] space-y-4 leading-relaxed text-[#dce5ec]">
              <p>SPEICHERWERT übernimmt die Angaben Ihrer gespeicherten SPEICHERGRENZE-Berechnung und simuliert damit jede Speichergröße über 15 Betriebsjahre – jeweils im Vergleich zur Anlage ohne Batteriespeicher.</p>
              <p>Die Speichergrößen von {scope.minKwh} bis {scope.maxKwh} kWh werden in 1-kWh-Schritten untersucht, dazu die Referenz ohne Speicher. Jedes Betriebsjahr wird mit allen {scope.weatherYearCount} historischen Wetterjahren ({scope.firstWeatherYear}–{scope.lastWeatherYear}) simuliert. Der Jahresnutzen ergibt sich aus dem Mittelwert über alle {scope.weatherYearCount} Wetterjahre.</p>
            </div>
            <figure className="relative min-w-0 border-y border-[#647783] bg-[#293640] px-4 py-4 sm:px-6 lg:-mt-1">
              <figcaption className={`${rail} text-[#dce5ec]`}>Simulationsumfang</figcaption>
              <ul className="mt-2 divide-y divide-[#647783]">
                {[
                  [String(scope.sizeCount), 'Speichergrößen', `${scope.minKwh} bis ${scope.maxKwh} kWh · Referenz ohne Speicher`, '#dce5ec'],
                  [String(scope.weatherYearCount), 'Historische Wetterjahre', `${scope.firstWeatherYear}–${scope.lastWeatherYear} · Datengrundlage je Betriebsjahr`, '#dce5ec'],
                  ['15', 'Simulierte Betriebsjahre', 'Zeitraum der Simulation je Speichergröße', '#f4c36a'],
                ].map(([count, label, detail, ink]) => <li key={label} className="grid grid-cols-[3.15rem_minmax(0,1fr)] items-baseline gap-x-3 py-2.5 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-x-4">
                  <span style={{ color: ink }} className="font-mono text-3xl leading-none tracking-[-0.06em] sm:text-4xl">{count}</span>
                  <div><p className="font-bold">{label}</p><p className="mt-0.5 text-sm leading-relaxed text-[#dce5ec]">{detail}</p></div>
                </li>)}
              </ul>
            </figure>
          </div>
          <div className="mt-9 grid gap-y-8 lg:mt-12 lg:grid-cols-2 lg:gap-x-12 xl:gap-x-16">
            <div className="border-t border-[#647783] pt-5">
              <h3 className="text-2xl font-extrabold tracking-[-0.025em] text-[#f4c36a]">Aus der Simulation</h3>
              <p className="mt-3 leading-relaxed text-[#dce5ec]">Je Speichergröße, im Vergleich zur Anlage ohne Speicher:</p>
              <ul className="mt-4 divide-y divide-[#647783] border-y border-[#647783] text-[#dce5ec]">
                <li className="py-3"><strong className="text-[#fafafa]">Vermiedener Netzbezug</strong></li>
                <li className="py-3"><strong className="text-[#fafafa]">Entgangene Netzeinspeisung</strong></li>
              </ul>
              <p className="mt-5 max-w-[64ch] leading-relaxed text-[#dce5ec]">SPEICHERGRENZE zeigt unter anderem den Eigenverbrauch; für den Nutzen zählen nur diese zwei Größen. Speicherverluste, Standby und Selbstentladung sind darin bereits enthalten und werden nicht noch einmal abgezogen.</p>
            </div>
            <div className="border-t border-[#647783] pt-5">
              <h3 className="text-2xl font-extrabold tracking-[-0.025em] text-[#f4c36a]">Wirtschaftliche Parameter</h3>
              <div className="mt-4 grid gap-y-5 xl:grid-cols-2 xl:gap-x-6">
                <div className="min-w-0">
                  <h4 className="font-bold">Ihre Angaben</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed text-[#dce5ec]">
                    <li>Strompreis im 1. Jahr (brutto, ohne Grundpreis)</li>
                    <li>Einspeisevergütung (über 15 Jahre konstant)</li>
                  </ul>
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold">Modellannahmen</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed text-[#dce5ec]">
                    <li>Strompreissteigerung: {growthScenarioText()}</li>
                    <li>Batteriealterung: Die nutzbare Kapazität sinkt im Modell linear auf {ageing.after10Pct} % der Anfangskapazität nach 10 Jahren und auf {ageing.after15Pct} % nach 15 Jahren.</li>
                  </ul>
                </div>
              </div>
            </div>
            <div className="grid gap-y-4 lg:col-span-2 lg:grid-cols-2 lg:items-center lg:gap-x-12 xl:gap-x-16">
              <figure className="min-w-0 border-y border-[#647783] bg-[#293640] px-4 py-4 sm:px-5">
                <figcaption className="text-sm font-bold text-[#dce5ec]">Nutzbare Batteriekapazität · Modellannahme</figcaption>
                <ol className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-4">
                  {[['100 %', 'Zu Beginn', '100%'], [`${ageing.after10Pct} %`, 'Nach 10 Jahren', `${ageing.after10Pct}%`], [`${ageing.after15Pct} %`, 'Nach 15 Jahren', `${ageing.after15Pct}%`]].map(([capacity, year, width]) => <li key={year} className="min-w-0 border-l border-[#647783] pl-2 sm:pl-3">
                    <p className="font-mono text-xl leading-none tracking-tight text-[#f4c36a] sm:text-2xl">{capacity}</p>
                    <div aria-hidden="true" className="mt-2 h-1 bg-[#43545f]"><div className="h-full bg-[#f4c36a]" style={{ width }} /></div>
                    <p className="mt-2 text-sm leading-snug text-[#dce5ec]">{year}</p>
                  </li>)}
                </ol>
              </figure>
              <p className="max-w-[52ch] border-l-2 border-[#647783] pl-3 text-sm leading-relaxed text-[#dce5ec]">Szenarien, keine Prognosen. Die angenommene Restkapazität von {ageing.after15Pct} % nach 15 Jahren ist eine Extrapolation, keine Herstellergarantie.</p>
            </div>
          </div>
          <h3 className="mt-9 text-2xl font-extrabold tracking-[-0.025em] text-[#f4c36a] lg:mt-12">Finanzieller Nutzen</h3>
          <div className="mt-4 grid border-y border-[#647783] md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)] md:divide-x md:divide-[#647783]">
            {formula.map(([op, title, text], i) => <div key={title} className={`min-w-0 border-b border-[#647783] px-3 py-4 last:border-b-0 md:border-b-0 md:px-4 lg:px-6 lg:py-6 ${i === 2 ? 'bg-[#32434d]' : ''}`}>
              <div className="pl-10 lg:pl-14">
                <h4 className={`text-lg leading-tight font-extrabold hyphens-auto wrap-break-word lg:text-xl ${i === 2 ? 'text-[#f4c36a]' : ''}`} lang="de">
                  <span aria-hidden="true" className="relative inline-block size-0 align-baseline">
                    <svg viewBox="0 0 24 24" fill="none" className="absolute right-3 bottom-[0.5ex] h-6 w-7 translate-y-1/2 text-[#f4c36a] lg:right-4 lg:h-9 lg:w-10">
                      <path d={op === '+' ? 'M3 12h18M12 3v18' : op === '−' ? 'M3 12h18' : 'M3 9h18m-18 6h18'} stroke="currentColor" strokeWidth="1.6" />
                    </svg>
                  </span><span className="sr-only">{i === 0 ? 'plus ' : i === 1 ? 'minus ' : 'ergibt '}</span>{title}
                </h4>
                <p className="mt-2 text-sm leading-relaxed text-[#dce5ec]">{text}</p>
              </div>
            </div>)}
          </div>
          <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
            <div className="max-w-[80ch]">
              <p className="leading-relaxed text-[#dce5ec]">Die Jahreswerte werden zum kumulierten Nutzen nach 10 und 15 Jahren addiert.</p>
              <p className="mt-2 text-sm leading-relaxed text-[#dce5ec]">Ohne Anschaffungs-, Installations- und Wartungskosten, ohne Abzinsung.</p>
            </div>
            <a href={getMethodikUrl()} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#f4c36a] underline underline-offset-4 hover:text-[#fafafa] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f4c36a]">Methodik der physikalischen Simulation <Arrow /></a>
          </div>
        </div>
      </section>
      <SolarOffers />
      <section id="fragen" className={`${container} scroll-mt-5 py-12 sm:py-20`}>
        <p className={`${rail} text-[#a33b19]`}>03 / Häufig gestellte Fragen</p>
        <h2 className={`${sectionTitle} mt-3`}>Was Sie vor dem Speicherkauf wissen sollten.</h2>
        <div className="mt-6 max-w-4xl border-t border-[#aebdc7]">{faqItems().map(({ question, answer: paragraphs }, i) => <details key={question} className="group border-b border-[#aebdc7]">
          <summary className="grid min-h-14 cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 py-3 font-bold hover:text-[#a33b19] sm:gap-4 [&::-webkit-details-marker]:hidden"><span aria-hidden="true" className="font-mono text-sm font-normal text-[#43545f]">{String(i + 1).padStart(2, '0')}</span>{question}<span aria-hidden="true" className="text-xl text-[#a33b19] motion-safe:transition-transform group-open:rotate-45">+</span></summary>
          <div className="space-y-3 pb-5 pl-6 leading-relaxed text-[#43545f] sm:pl-8">{paragraphs.map((text) => <p key={text}>{text}</p>)}</div>
        </details>)}</div>
      </section>
      <section className="relative isolate overflow-hidden border-y border-[#c28030] bg-[#f4c36a] py-10 sm:py-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[34%] bg-[repeating-linear-gradient(135deg,transparent_0_19px,#9a572548_20px,transparent_21px_24px)] [mask-image:linear-gradient(90deg,transparent,black)] sm:block" />
        <div className={`${container} flex flex-wrap items-end justify-between gap-6`}>
          <div><p className={rail}>Ihre Anlage. Ihre Entscheidung.</p><h2 className={`${sectionTitle} mt-3 max-w-[23ch]`}>Finden Sie heraus, was Ihr Batteriespeicher wert ist.</h2><p className="mt-3 max-w-[65ch] leading-relaxed">Vergleichen Sie verschiedene Speichergrößen und treffen Sie Ihre Kaufentscheidung auf Grundlage einer individuellen technischen und wirtschaftlichen Analyse.</p></div>
          <div>
            <Link href={WORKSPACE_PATH} prefetch={false} className={darkAction}>Berechnung starten <Arrow /></Link>
            <p className="mt-3 text-sm font-semibold">{TRUST_LINE}</p>
          </div>
        </div>
      </section>
    </main>
    <footer className={`${container} flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5`}>
      <Brand />
      <div className="flex flex-wrap gap-x-5 text-sm font-semibold text-[#43545f]">
        {[
          ['PVNAVIGATOR_', hub],
          ['Methodik', getMethodikUrl()],
          ['Feedback geben', `${hub}/feedback`],
          ['Kontakt', `${hub}/kontakt`],
          ['Impressum', `${hub}/impressum`],
          ['Datenschutz', `${hub}/datenschutz`],
        ].map(([text, href]) => <a key={href} href={href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{text}</a>)}
      </div>
    </footer>
  </div>
}
