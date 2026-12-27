'use client'

import { useState } from 'react'
import { DEFAULT_GROWTH_PCT, GROWTH_OPTIONS, STORED_SOLAR_DEFAULTS, storedSolarTimeline } from '../storedSolar'

const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 })
const cents = (value: number) => `${decimal.format(value)} ct`

/**
 * Benefit of the same 1 kWh in operating years 1, 5, 10 and 15 for the selected price growth scenario.
 * Prices and benefits come from `storedSolarTimeline` (price path of @energy-economics/core).
 */
export function PriceDevelopment() {
  const [rate, setRate] = useState(DEFAULT_GROWTH_PCT)
  const points = storedSolarTimeline(STORED_SOLAR_DEFAULTS, rate)
  return <figure aria-labelledby="solar-preisentwicklung-caption" className="mt-6 border-y border-[#aebdc7] bg-[#edf2f5]">
          <figcaption className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-[#aebdc7] px-4 py-4 sm:px-6">
            <span id="solar-preisentwicklung-caption" className="text-base font-bold">Zusätzlicher Nutzen je 1 kWh PV-Überschuss</span>
            <fieldset className="min-w-0">
              <legend className="mb-1.5 text-sm font-bold text-[#43545f]">Strompreissteigerung pro Jahr</legend>
              <div className="inline-flex gap-px border border-[#aebdc7] bg-[#aebdc7]">
                {GROWTH_OPTIONS.map(({ pct: option }) => <label key={option} className="cursor-pointer">
                  <input name="solar-preissteigerung" type="radio" value={option} checked={option === rate} onChange={() => setRate(option)} className="peer sr-only" />
                  <span className="grid min-h-11 min-w-14 place-items-center bg-[#fafafa] px-3 font-mono text-sm font-medium text-[#222d35] [input:not(:checked)~&]:hover:bg-[#dce5ec] [input:not(:checked)~&]:active:bg-[#c9d4dc] peer-checked:bg-[#222d35] peer-checked:text-[#fafafa] peer-focus-visible:relative peer-focus-visible:z-10 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#a33b19]">{option} %</span>
                </label>)}
              </div>
            </fieldset>
          </figcaption>
          <ol aria-live="polite" aria-atomic="true" className="grid gap-px bg-[#aebdc7] sm:grid-cols-2 lg:grid-cols-4">
            {points.map(({ operatingYear: year, purchaseCtPerKwh: yearPrice, benefitCt: benefit }) => {
              const horizon = year >= 10
              return <li key={year} className={`min-w-0 px-4 py-4 sm:px-6 sm:py-5 ${horizon ? 'bg-[#edf2f5]' : 'bg-[#fafafa]'}`}>
                <strong className={`inline-flex items-center gap-2 text-sm font-bold ${horizon ? 'text-[#a33b19]' : 'text-[#222d35]'}`}>
                  {horizon && <span aria-hidden="true" className="h-0.5 w-3 bg-[#e65b29]" />}
                  {year === 1 ? 'Heute' : `Jahr ${year}`}
                </strong>
                <p className="mt-1 text-sm leading-relaxed text-[#43545f]">Strompreis {cents(yearPrice)}/kWh</p>
                <p className="mt-4 font-mono text-[clamp(1.7rem,3.15vw,3.25rem)] leading-none font-medium tracking-[-0.05em] whitespace-nowrap text-[#a33b19] tabular-nums">+{cents(benefit)}</p>
                <div aria-hidden="true" className="mt-4 h-2 overflow-hidden rounded-full bg-[#dce5ec]">
                  <span className={`block h-full origin-left rounded-full ${horizon ? 'bg-[#e65b29]' : 'bg-[#657f8f]'} motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out`} style={{ transform: `scaleX(${benefit / 40})` }} />
                </div>
              </li>
            })}
          </ol>
        </figure>
}
