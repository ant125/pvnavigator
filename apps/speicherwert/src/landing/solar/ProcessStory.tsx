'use client'

import { useEffect, useRef, useState } from 'react'
import { ReferenceDayChart } from './ReferenceDayChart'
import motion from './ProcessStory.module.css'
import { DEFAULT_RATE, PLANNING_KWH, REFERENCE, dayLabel, headlineAmounts, initialPrices, nf, signed } from './reference'

const appLabel = 'flex min-h-10 items-center justify-between gap-2 px-3 font-mono text-sm font-medium tracking-wide text-white sm:px-4'
const panel = 'flex min-w-0 flex-col overflow-hidden rounded-sm border border-[#b9b6a8] bg-[#f8f6ef]'
const copy = 'min-w-0 text-sm leading-relaxed text-[#43545f] sm:text-base'
const channels = [15, 22, 29]

function Transfer() {
  return <div className="grid min-w-0 justify-items-center gap-1.5 self-center text-center lg:col-start-2 lg:row-start-1">
    <p className="max-w-full text-sm leading-snug font-bold text-[#43545f] [overflow-wrap:anywhere]">Simulationsergebnisse</p>
    <span className="font-mono text-sm font-medium text-[#2c473a] lg:hidden">kWh</span>
    <div className="relative h-28 w-11 lg:contents">
      <svg aria-hidden="true" viewBox="0 0 148 44" className="max-w-full max-lg:absolute max-lg:top-1/2 max-lg:left-1/2 max-lg:h-11 max-lg:w-28 max-lg:max-w-none max-lg:-translate-x-1/2 max-lg:-translate-y-1/2 max-lg:rotate-90 lg:h-9 lg:w-full">
        <path d="M13 10v24m122-24v24" fill="none" stroke="#788d91" />
        {channels.map((y) => <g key={y}>
          <path d={`M13 ${y}h122`} stroke="#a0b0b4" />
          <path d={`M13 ${y}h122`} stroke="#d58043" className={motion.channel} />
          <circle cx="13" cy={y} r="2.2" fill="#2c473a" />
          <circle cx="135" cy={y} r="2.2" fill="#285361" />
          <path d={`M13 ${y}h10`} stroke="#a33b19" strokeWidth="2.2" strokeLinecap="round" className={motion.packet} />
        </g>)}
        <path d="m140 18 4 4-4 4" fill="none" stroke="#285361" strokeWidth="1.25" />
      </svg>
    </div>
    <span className="font-mono text-sm font-medium text-[#285361] lg:hidden">EUR</span>
    <div className="hidden w-36 max-w-full items-center justify-between gap-2 px-2 font-mono text-sm font-medium lg:flex">
      <span className="text-[#2c473a]">kWh</span><span aria-hidden="true" className="text-[#a33b19]">→</span><span className="text-[#285361]">EUR</span>
    </div>
  </div>
}

export default function ProcessStory() {
  const story = useRef<HTMLDivElement>(null)
  const [run, setRun] = useState(0)
  const headline = headlineAmounts()

  useEffect(() => {
    if (!story.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return
      setRun((current) => current || 1)
      observer.disconnect()
    }, { threshold: 0.25 })
    observer.observe(story.current)
    return () => observer.disconnect()
  }, [])

  return <div ref={story} className="mt-6 sm:mt-9">
    <div key={run} data-playing={run > 0 ? 'true' : undefined} className={`${motion.story} grid gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(150px,.34fr)_minmax(0,1fr)] lg:gap-x-3 xl:gap-x-5`}>
      <article aria-labelledby="prozess-grenze" className={`${panel} lg:col-start-1 lg:row-start-1`}>
        <h3 id="prozess-grenze" className={`${appLabel} shrink-0 bg-[#2c473a]`}><span>SPEICHERGRENZE</span><span aria-hidden="true" className="text-[#dce8de]">01</span></h3>
        <figure className="grid flex-1 content-center px-2 py-2 sm:px-3">
          <div className="relative">
            <ReferenceDayChart day={REFERENCE.day} />
            <div aria-hidden="true" className="pointer-events-none absolute top-[5%] right-[3%] bottom-[9%] left-[5%] overflow-hidden">
              <span className={`${motion.scan} absolute inset-y-0 left-0 w-px bg-[#a33b19] shadow-[-5px_0_12px_2px_#e65b2966]`} />
            </div>
          </div>
        </figure>
      </article>
      <p className={`${copy} lg:col-start-1 lg:row-start-2`}>Simuliert die Energieflüsse Ihrer PV-Anlage anhand Ihres Verbrauchsprofils und ermittelt eine Planungsgröße für den Speicher.</p>
      <Transfer />
      <article aria-labelledby="prozess-wert" aria-describedby="prozess-beispiel" className={`${panel} ${motion.receiver} lg:col-start-3 lg:row-start-1`}>
        <h3 id="prozess-wert" className={`${appLabel} shrink-0 bg-[#285361]`}><span>SPEICHERWERT</span><span aria-hidden="true" className="text-[#dce5ec]">02</span></h3>
        <div className="grid flex-1 content-center gap-y-2 px-3 py-2.5 sm:px-4">
          <dl className="grid grid-cols-2 gap-2 border-b border-[#d7d0bf] pb-2 text-sm">
            {[['Strompreis', `${nf.format(initialPrices.buy)} ct/kWh`], ['Einspeisevergütung', `${nf.format(initialPrices.feed)} ct/kWh`]].map(([name, value]) => <div key={name} className="min-w-0">
              <dt className="text-[#57554d] [overflow-wrap:anywhere]">{name}</dt><dd className="mt-0.5 font-mono font-medium text-[#222d35]">{value}</dd>
            </div>)}
          </dl>
          <p className="text-sm leading-snug text-[#57554d]">{PLANNING_KWH} kWh nutzbar · {DEFAULT_RATE} % Strompreisanstieg pro Jahr</p>
          <div>
            <p className={`${motion.results} mb-1.5 text-sm font-bold text-[#285361]`}>Kumulierter Speichernutzen</p>
            <dl className="grid grid-cols-2 divide-x divide-[#d7d0bf] border border-[#d7d0bf] bg-white">
              {([10, 15] as const).map((period) => <div key={period} className="px-2 py-1.5 sm:px-3">
                <dt className="text-sm text-[#57554d]">Nach {period} Jahren</dt>
                <dd className={`${motion.results} mt-0.5 font-mono text-[clamp(1.15rem,2.3vw,1.8rem)] leading-tight font-medium whitespace-nowrap text-[#285361]`}>{signed(headline[period].benefit)}</dd>
              </div>)}
            </dl>
          </div>
        </div>
      </article>
      <p className={`${copy} lg:col-start-3 lg:row-start-2`}>Übernimmt die simulierten Netzflüsse und bewertet sie mit Strompreis und Einspeisevergütung. Batteriealterung und Strompreisszenarien fließen in die Analyse ein.</p>
    </div>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-1 border-y border-[#c9d4dc] py-2">
      <div className="min-w-0 flex-1 basis-[28rem] text-sm leading-relaxed text-[#43545f]">
        <p id="prozess-beispiel"><strong>Referenzsimulation einer anonymen Beispielanlage.</strong> Das Diagramm zeigt einen einzelnen simulierten Tag ({dayLabel(REFERENCE.day)}, Planungsgröße {PLANNING_KWH} kWh). Die Beträge rechts stammen nicht aus diesem Tag, sondern aus den simulierten Jahres-Energieflüssen über {REFERENCE.weatherYears.length} Wetterjahre und 15 Betriebsjahre.</p>
        <p>Der Scan veranschaulicht die Übergabe. Übertragen werden numerische Simulationsergebnisse, keine Bilddaten.</p>
      </div>
      <button type="button" onClick={() => setRun((current) => current + 1)} className="min-h-11 cursor-pointer px-1 text-sm font-bold text-[#a33b19] underline-offset-4 hover:underline motion-reduce:hidden">Ablauf erneut abspielen</button>
    </div>
    <p className="mt-4 border-l-2 border-[#e65b29] pl-3 text-sm leading-relaxed font-bold">Ändern sich die Preise, bleiben die simulierten Energieflüsse dieselben. Eine erneute Simulation ist nicht nötig.</p>
  </div>
}
