'use client'

import { useMemo, useState } from 'react'
import { PLANNING_KWH, REFERENCE, amounts, capacitiesKwh, DEFAULT_RATE, nf, initialPrices, periods, priceReference, rates, signed, type DemoFacts, type PricedReference } from './reference'

const label = 'font-mono text-sm font-medium uppercase tracking-[0.14em]'
const appBorder = 'border-[#d7d0bf]'
const appQuiet = 'text-[#57554d]'
const appBar = `${label} bg-[#285361] px-3 py-2.5 text-white`
const appButton = 'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-sm bg-[#285361] px-3 text-sm font-bold text-white hover:bg-[#1a404c]'
const views = ['Überblick', 'Speichergröße', 'Aufschlüsselung', 'Annahmen'] as const

function Chart({ k, rate, priced, onSelect, facts, compact = false }: { k: number; rate: number; priced: PricedReference; onSelect: (k: number) => void; facts: DemoFacts; compact?: boolean }) {
  const { minKwh: MIN_KWH, maxKwh: MAX_KWH } = facts
  const capacities = capacitiesKwh
  const series = [{ period: 15, color: '#285361' }, { period: 10, color: '#58818e' }] as const
  const values = series.map(({ period }) => capacities.map((cap) => amounts(priced, cap, period, rate).benefit))
  const all = values.flat()
  const min = Math.min(0, Math.floor(Math.min(...all) / 2000) * 2000)
  const max = Math.max(min + 2000, Math.ceil(Math.max(...all) / 2000) * 2000)
  const atX = (cap: number) => (cap - MIN_KWH) * 100 / (MAX_KWH - MIN_KWH)
  const atY = (val: number) => 100 - (val - min) * 100 / (max - min)
  return <div className="min-w-0">
    <div className={`flex flex-wrap gap-x-4 gap-y-2 text-sm ${appQuiet}`}>
      {series.map(({ period, color }) => <span key={period} className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-5 border-t-2" style={{ borderColor: color }} />Nach {period} Jahren</span>)}
      <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 border-l-2 border-[#302f2a]" />Planungsgröße · {PLANNING_KWH} kWh</span>
    </div>
    <div className={`relative mt-5 mr-3 ml-13 ${compact ? 'h-34 sm:h-40' : 'h-48 sm:h-64'}`}>
      <div role="img" aria-label={`Kumulierter Nutzen bei ${k} Kilowattstunden: ${signed(amounts(priced, k, 10, rate).benefit)} nach 10 Jahren und ${signed(amounts(priced, k, 15, rate).benefit)} nach 15 Jahren. Planungsgröße ${PLANNING_KWH} Kilowattstunden.`} className="absolute inset-0">
        {[0, 1, 2, 3, 4].map((i) => {
          const value = min + i * (max - min) / 4
          return <div key={i} className={`absolute inset-x-0 border-t ${appBorder}`} style={{ top: `${atY(value)}%` }}><span className={`absolute right-full mr-2 -translate-y-1/2 font-mono text-xs ${appQuiet}`}>{nf.format(value)}</span></div>
        })}
        {[MIN_KWH, PLANNING_KWH, 14, 19, 24, MAX_KWH].map((cap) => <span key={cap} className={`absolute top-full mt-2 -translate-x-1/2 font-mono text-xs ${appQuiet}`} style={{ left: `${atX(cap)}%` }}>{cap}</span>)}
        <div className="absolute inset-y-0 border-l border-[#302f2a]" style={{ left: `${atX(PLANNING_KWH)}%` }} />
        {k !== PLANNING_KWH && <div className="absolute inset-y-0 border-l border-dashed border-[#3d6c79]" style={{ left: `${atX(k)}%` }} />}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          {series.map(({ period, color }, i) => <polyline key={period} points={values[i].map((v, j) => `${atX(capacities[j])},${atY(v)}`).join(' ')} fill="none" stroke={color} strokeWidth={period === 15 ? 2.5 : 2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
        {series.flatMap(({ period, color }, i) => values[i].map((v, j) => {
          const cap = capacities[j]
          return <span key={`${period}-${cap}`} className={`absolute -translate-1/2 rounded-full ${cap === k ? 'size-3.5 border-2 border-white ring-1 ring-[#285361]' : 'size-1.5'}`} style={{ left: `${atX(cap)}%`, top: `${atY(v)}%`, backgroundColor: color }} />
        }))}
      </div>
      <div aria-hidden="true" className="absolute inset-0 cursor-crosshair" onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect()
        onSelect(Math.min(MAX_KWH, Math.max(MIN_KWH, Math.round(MIN_KWH + (MAX_KWH - MIN_KWH) * (event.clientX - bounds.left) / bounds.width))))
      }} />
    </div>
    <p className={`mt-8 text-sm ${appQuiet}`}>Nutzbare Kapazität beim Kauf (kWh) · Kumulierter Nutzen (€)</p>
  </div>
}

export default function SolarDemo({ facts }: { facts: DemoFacts }) {
  const { minKwh: MIN_KWH, maxKwh: MAX_KWH } = facts
  const capacities = capacitiesKwh
  const [view, setView] = useState(0)
  const [k, setK] = useState(PLANNING_KWH)
  const [rate, setRate] = useState<number>(DEFAULT_RATE)
  const [prices, setPrices] = useState(initialPrices)
  const [draft, setDraft] = useState({ buy: String(initialPrices.buy).replace('.', ','), feed: String(initialPrices.feed).replace('.', ',') })
  const read = (price: string) => price.trim() === '' ? NaN : Number(price.replace(',', '.'))
  const valid = [read(draft.buy), read(draft.feed)].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)
  const pending = read(draft.buy) !== prices.buy || read(draft.feed) !== prices.feed
  const priced = useMemo(() => priceReference(prices), [prices])
  const current = periods.map((p) => amounts(priced, k, p, rate))
  return <section id="demo" aria-label="Interaktive SPEICHERWERT-Produktdemo" className="scroll-mt-4">
    <div className="overflow-hidden border rounded-md border-[#687984] bg-[#222d35] shadow-[0_16px_32px_-16px_#222d3566]">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-3"><span aria-hidden="true" className="flex gap-1.5">{['#e65b29', '#f4c36a', '#9aaebc'].map((color) => <span key={color} className="size-2 rounded-full" style={{ backgroundColor: color }} />)}</span><span className="font-mono text-sm text-[#fafafa]">Produktdemo</span></div>
        <span className="flex items-center gap-2 font-mono text-xs tracking-wide text-[#f4c36a]"><span aria-hidden="true" className="size-1.5 rounded-full bg-current" /> INTERAKTIV</span>
      </div>
      <div className="bg-[#f1ede3] font-[Arial,sans-serif] text-[#2c2c27]">
        <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b ${appBorder} px-3 py-3 sm:px-5`}>
          <p className={`${label} tracking-[0.08em]`}>PVNAVIGATOR_ / SPEICHERWERT</p>
          <p className={`text-sm ${appQuiet}`}>Beispielanalyse mit Referenzdaten</p>
        </div>
        <div className="p-2.5 sm:p-4 lg:p-5">
          <h2 className="mb-3 text-2xl leading-tight font-bold tracking-[-0.025em] sm:mb-4 sm:text-[32px]">Ihre Speicherwert-Analyse</h2>
          <div className="grid items-start gap-2.5 lg:grid-cols-[minmax(245px,0.34fr)_minmax(0,1fr)]">
            <details open className={`min-w-0 border ${appBorder} bg-[#f9f7ef]`}>
              <summary className={`${appBar} min-h-11 cursor-pointer`}>01 Eingabedaten</summary>
              <div className="p-2.5">
                <div className={`border ${appBorder}`}>
                  <p className={`border-b ${appBorder} bg-[#f4f0e6] px-2.5 py-2 text-sm font-bold`}>Quelle <span className={`float-right font-mono text-xs ${appQuiet}`}>SPEICHERGRENZE</span></p>
                  <dl className="px-2.5">
                    {[['PV-Anlage', `${nf.format(REFERENCE.system.pvSystemKwP)} kWp`], ['Jahresverbrauch', `${nf.format(REFERENCE.system.annualConsumptionKwh)} kWh`], ['Planungsgröße', `${PLANNING_KWH} kWh`]].map(([name, value]) => <div key={name} className={`flex flex-wrap justify-between gap-x-2 border-b ${appBorder} py-2 text-sm last:border-0`}><dt className={appQuiet}>{name}</dt><dd className="font-mono">{value}</dd></div>)}
                  </dl>
                </div>
                <form className={`mt-2.5 border ${appBorder}`} onSubmit={(e) => { e.preventDefault(); if (valid) setPrices({ buy: read(draft.buy), feed: read(draft.feed) }) }}>
                  <p className={`border-b ${appBorder} bg-[#f4f0e6] px-2.5 py-2 text-sm font-bold`}>Preise</p>
                  <div className="space-y-3 p-2.5">
                    {([['buy', 'Strompreis im 1. Jahr'], ['feed', 'Einspeisevergütung']] as const).map(([id, name]) => <label key={id} className="block text-sm font-bold">{name} <span className={`font-normal ${appQuiet}`}>(ct/kWh)</span>
                      <input inputMode="decimal" value={draft[id]} onChange={(e) => setDraft({ ...draft, [id]: e.target.value })} aria-invalid={!Number.isFinite(read(draft[id])) || read(draft[id]) < 0 || read(draft[id]) > 100} className="mt-1 block min-h-11 w-full rounded-[3px] border border-[#928c7d] bg-white px-2.5 font-normal" />
                    </label>)}
                    <button type="submit" disabled={!valid} className={`${appButton} disabled:cursor-not-allowed disabled:bg-[#595951]`}>Mit neuen Preisen bewerten</button>
                    {!valid && <p role="status" className="text-sm text-[#873618]">Bitte Werte zwischen 0 und 100 ct/kWh eingeben.</p>}
                    <p aria-live="polite" className={`text-sm leading-snug ${appQuiet}`}>{pending && valid ? 'Änderungen noch nicht übernommen.' : `Bewertet mit ${nf.format(prices.buy)} ct/kWh Strompreis und ${nf.format(prices.feed)} ct/kWh Einspeisevergütung.`}</p>
                  </div>
                </form>
              </div>
            </details>
            <div className={`min-w-0 border ${appBorder} bg-[#f9f7ef]`}>
              <p className={appBar}>02 Ergebnis</p>
              <div role="tablist" aria-label="Ergebnisansicht" className={`flex flex-wrap border-b ${appBorder}`} onKeyDown={(event) => {
                const index = event.key === 'ArrowRight' ? (view + 1) % views.length : event.key === 'ArrowLeft' ? (view + views.length - 1) % views.length : event.key === 'Home' ? 0 : event.key === 'End' ? views.length - 1 : null
                if (index === null) return
                event.preventDefault()
                setView(index)
                event.currentTarget.querySelectorAll('button')[index]?.focus()
              }}>
                {views.map((name, i) => <button key={name} type="button" role="tab" id={`ergebnis-tab-${i}`} tabIndex={view === i ? 0 : -1} aria-selected={view === i} aria-controls={`ergebnis-panel-${i}`} onClick={() => setView(i)} className={`min-h-11 cursor-pointer border-b-2 px-2.5 font-mono text-sm font-medium hover:text-[#285361] xl:px-4 ${view === i ? 'border-[#285361] text-[#242923]' : 'border-transparent text-[#57554d]'}`}>{name}</button>)}
              </div>
              <div className="p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <p className={`${label} text-[#285361]`}>Kumulierter Speichernutzen</p>
                  <div role="group" aria-label="Strompreisanstieg pro Jahr" className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={`text-sm ${appQuiet}`}>Strompreisanstieg pro Jahr</span>
                    <div className="flex border border-[#a7bdc1] bg-[#e1ecee] p-0.5">
                      {rates.map((r) => <button key={r} type="button" aria-pressed={rate === r} onClick={() => setRate(r)} className={`min-h-11 min-w-11 cursor-pointer text-sm font-bold ${rate === r ? 'bg-[#285361] text-white' : 'hover:bg-[#cbdde0]'}`}>{r} %</button>)}
                    </div>
                  </div>
                </div>
                <div className={`mt-3 grid grid-cols-2 border ${appBorder} bg-white sm:grid-cols-[1.1fr_1fr_1fr]`} aria-live="polite" aria-atomic="true">
                  <div className={`col-span-2 border-b ${appBorder} p-2.5 sm:col-span-1 sm:border-r sm:border-b-0`}>
                    <p className={`text-sm ${appQuiet}`}>Nutzbare Kapazität</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <button type="button" aria-label="Kapazität um 1 kWh verringern" disabled={k === MIN_KWH} onClick={() => setK(k - 1)} className="size-11 cursor-pointer border border-[#59574f] text-lg hover:bg-[#e1ecee] disabled:cursor-not-allowed disabled:text-[#66635a]">−</button>
                      <strong className="text-[clamp(1.3rem,2.35vw,2.15rem)] tracking-tight tabular-nums">{k} kWh</strong>
                      <button type="button" aria-label="Kapazität um 1 kWh erhöhen" disabled={k === MAX_KWH} onClick={() => setK(k + 1)} className="size-11 cursor-pointer border border-[#59574f] text-lg hover:bg-[#e1ecee] disabled:cursor-not-allowed disabled:text-[#66635a]">+</button>
                    </div>
                    {k === PLANNING_KWH ? <p className="mt-1.5 text-sm text-[#285361]">Planungsgröße aus SPEICHERGRENZE</p> : <button className="min-h-11 cursor-pointer text-left text-sm text-[#285361] underline underline-offset-2" type="button" onClick={() => setK(PLANNING_KWH)}>Planungsgröße wählen</button>}
                  </div>
                  {periods.map((p, i) => <div key={p} className={`p-3 ${i === 0 ? `border-r ${appBorder}` : 'text-[#285361]'}`}><p className={`text-sm ${appQuiet}`}>Nach {p} Jahren</p><p className="mt-2 text-[clamp(1.45rem,3.35vw,3rem)] leading-none font-bold tracking-[-0.035em] tabular-nums">{signed(current[i].benefit)}</p></div>)}
                </div>
                <p className={`mt-2 text-sm ${appQuiet}`}>Referenzsimulation einer anonymen Beispielanlage. Gegenüber derselben PV-Anlage ohne Speicher, vor Anschaffungs-, Installations- und Wartungskosten, ohne Abzinsung.</p>
                {views.map((name, i) => <div key={name} id={`ergebnis-panel-${i}`} role="tabpanel" aria-labelledby={`ergebnis-tab-${i}`} tabIndex={view === i ? 0 : -1} hidden={view !== i} className={`mt-4 border-t ${appBorder} pt-3`}>
                  {view === i && <div className="motion-safe:animate-[preview-reveal_230ms_ease-out_both]">
                    {i <= 1 && <>
                      <h3 className="mb-2 text-xl font-bold">Nutzen nach Speichergröße</h3>
                      <Chart k={k} rate={rate} priced={priced} onSelect={setK} facts={facts} compact={i === 0} />
                      <p className={`mt-1 text-sm ${appQuiet}`}>Beträge aus der Referenzsimulation einer anonymen Beispielanlage, bewertet mit den eingestellten Preisen. Keine individuelle Berechnung.</p>
                      {i === 1 && <>
                        <label className="mt-3 block text-sm font-bold">Speichergröße wählen · {k} kWh<input type="range" min={MIN_KWH} max={MAX_KWH} value={k} onChange={(e) => setK(e.target.valueAsNumber)} aria-valuetext={`${k} Kilowattstunden`} className="block h-11 w-full cursor-pointer accent-[#285361]" /></label>
                        <p className="text-sm"><strong>Eine kWh mehr:</strong> {k === MAX_KWH ? `${MAX_KWH} kWh ist die größte untersuchte Kapazität.` : `${signed(amounts(priced, k + 1, 10, rate).benefit - current[0].benefit)} nach 10 Jahren · ${signed(amounts(priced, k + 1, 15, rate).benefit - current[1].benefit)} nach 15 Jahren.`}</p>
                        <details className="mt-2 text-sm">
                          <summary className="min-h-11 cursor-pointer py-3 font-bold text-[#285361]">Werte als Tabelle anzeigen</summary>
                          <table className="w-full text-left"><thead><tr>{['Kapazität', '10 Jahre', '15 Jahre'].map((item) => <th key={item} scope="col" className={`border-b ${appBorder} p-1.5`}>{item}</th>)}</tr></thead><tbody>{capacities.map((cap) => <tr key={cap} className={cap === k ? 'bg-[#e1ecee]' : ''}><th scope="row" className="p-1.5 font-normal">{cap} kWh {cap === PLANNING_KWH && <span className="sr-only">(Planungsgröße)</span>}</th>{periods.map((p) => <td key={p} className="p-1.5">{signed(amounts(priced, cap, p, rate).benefit)}</td>)}</tr>)}</tbody></table>
                        </details>
                      </>}
                    </>}
                    {i === 2 && <>
                      <h3 className="text-xl font-bold">Woraus sich der Nutzen zusammensetzt</h3>
                      <div className="mt-3 grid gap-4 sm:grid-cols-2">{periods.map((p, j) => <div key={p}>
                        <p className={`${label} mb-2 text-[#285361]`}>Nach {p} Jahren</p>
                        <dl>{[
                          ['Weniger Netzbezug', `${nf.format(Math.round(current[j].avoidedGrid))} kWh`],
                          ['Ersparnis beim Netzbezug', signed(current[j].saved)],
                          ['Weniger Einspeisung', `${nf.format(Math.round(current[j].lostExport))} kWh`],
                          ['Entgangene Einspeisevergütung', signed(-current[j].lost)],
                          ['Finanzieller Nutzen', signed(current[j].benefit)],
                        ].map(([title, value]) => <div key={title} className={`flex flex-wrap justify-between gap-x-2 border-t ${appBorder} py-2 text-sm`}><dt>{title}</dt><dd className="font-mono font-medium">{value}</dd></div>)}</dl>
                      </div>)}</div>
                      <p className={`mt-2 text-sm ${appQuiet}`}>Gerundete Werte. Lade- und Entladeverluste, Standby und Selbstentladung sind in den Energieflüssen bereits berücksichtigt.</p>
                    </>}
                    {i === 3 && <>
                      <h3 className="mb-3 text-xl font-bold">Grundlagen und Grenzen</h3>
                      <dl className="grid gap-3 text-sm sm:grid-cols-2">{[
                        ['Vergleich', 'Dieselbe PV-Anlage ohne Speicher'],
                        ['Strompreis im 1. Jahr', `${nf.format(prices.buy)} ct/kWh`],
                        ['Einspeisevergütung', `${nf.format(prices.feed)} ct/kWh, konstant`],
                        ['Strompreisanstieg', `${rate} % pro Jahr · Szenario, keine Prognose`],
                        ['Batteriealterung', `${facts.ageingAfter10Pct} % Kapazität am Ende von Jahr 10, ${facts.ageingAfter15Pct} % am Ende von Jahr 15`],
                        ['Wetterdaten der Anwendung', `${facts.weatherYearCount} historische Wetterjahre · ${facts.firstWeatherYear}–${facts.lastWeatherYear}`],
                      ].map(([title, value]) => <div key={title} className={`border-t ${appBorder} pt-2`}><dt className={appQuiet}>{title}</dt><dd className="mt-1 font-bold">{value}</dd></div>)}</dl>
                      <p className={`mt-3 text-sm ${appQuiet}`}>Die Demo bewertet die vorab simulierten Energieflüsse einer Referenzanlage (Batteriemodell {REFERENCE.versions.batteryModel}) mit den eingestellten Preisen. Die physikalische Simulation läuft nicht im Browser und wird bei Preisänderungen nicht wiederholt. Die Restkapazität nach 15 Jahren ist eine Modellannahme, keine Herstellergarantie.</p>
                    </>}
                  </div>}
                </div>)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 px-1 text-sm text-[#43545f]"><span>Beispielanlage · {nf.format(REFERENCE.system.pvSystemKwP)} kWp PV · {nf.format(REFERENCE.system.annualConsumptionKwh)} kWh Jahresverbrauch</span><span>Bedienbare Vorschau · keine individuelle Berechnung</span></div>
  </section>
}
