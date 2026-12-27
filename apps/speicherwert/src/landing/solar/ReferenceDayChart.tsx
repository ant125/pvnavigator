import { dayLabel, nf, type ReferenceDataset } from './reference'

type Day = ReferenceDataset['day']

/* Geometry in viewBox units. The 1002 × 389 box and the plot margins match the approved
   chart image, so the scan overlay of ProcessStory (percent insets) stays aligned. */
const W = 1002
const H = 389
const X0 = 50
const X1 = 972
const PV_TOP = 20
const PV_ZERO = 243
const BAT_ZERO = 317
const BAT_HALF = 40
const SLOT = (X1 - X0) / 24
const GAP = 5
const hourTicks = [0, 4, 8, 12, 16, 20, 24]

const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`
const round = (value: number) => Math.round(value * 100) / 100

/**
 * Hourly day diagram of the reference simulation: PV generation (bars), consumption (step line),
 * battery charging (up) and discharging (down). Pure SVG from the stored hourly values of one
 * simulated day; values are kWh per clock hour, i.e. mean kW. No toolbar, legend or controls.
 */
export function ReferenceDayChart({ day }: { day: Day }) {
  const maxPower = Math.max(...day.hours.flatMap((h) => [h.pvKwh, h.loadKwh]))
  const axisMax = 4 * Math.max(1, Math.ceil(maxPower / 4))
  const ticks = [0, 1, 2, 3, 4].map((i) => (axisMax * i) / 4)
  const yPv = (kw: number) => PV_ZERO - (kw / axisMax) * (PV_ZERO - PV_TOP)
  const yBat = (kw: number) => (kw / axisMax) * BAT_HALF
  const left = (hour: number) => X0 + hour * SLOT
  const step = day.hours.map((h, i) => `${i === 0 ? 'M' : 'L'}${round(left(i))} ${round(yPv(h.loadKwh))}H${round(left(i + 1))}`).join('')
  const peak = day.hours.reduce((best, h, i) => (h.pvKwh > day.hours[best].pvKwh ? i : best), 0)
  const charged = day.hours.reduce((s, h) => s + h.batteryChargeKwh, 0)
  const discharged = day.hours.reduce((s, h) => s + h.batteryDischargeKwh, 0)
  const description = `Diagramm eines simulierten Tages (${dayLabel(day)}, Planungsgröße ${day.capacityKwh} kWh): orange Balken PV-Erzeugung mit Spitze von ${nf.format(round(day.hours[peak].pvKwh))} kW, schwarze Stufenlinie Verbrauch, grüne Balken Laden (${nf.format(round(charged))} kWh), orange Balken nach unten Entladen (${nf.format(round(discharged))} kWh).`

  const pctX = (x: number) => `${(x / W) * 100}%`
  const pctY = (y: number) => `${(y / H) * 100}%`
  const label = 'absolute whitespace-nowrap leading-none'

  return <div className="relative font-sans text-[11px] text-[#57554d] sm:text-xs">
    <svg role="img" aria-label={description} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
      <title>{description}</title>
      <g stroke="#e2dfd1" strokeWidth="1">
        {ticks.map((value) => <line key={value} x1={X0} x2={X1} y1={yPv(value)} y2={yPv(value)} />)}
      </g>
      <g fill="#c58a62">
        {day.hours.map((h, i) => h.pvKwh > 0 && <rect key={i} x={left(i) + GAP / 2} y={yPv(h.pvKwh)} width={SLOT - GAP} height={PV_ZERO - yPv(h.pvKwh)} />)}
      </g>
      <path d={step} fill="none" stroke="#1d1d1a" strokeWidth="2.25" strokeLinejoin="miter" />
      <line x1={X0} x2={X1} y1={BAT_ZERO} y2={BAT_ZERO} stroke="#8b8777" strokeWidth="1" />
      <g fill="#2f473b">
        {day.hours.map((h, i) => h.batteryChargeKwh > 0 && <rect key={i} x={left(i) + GAP / 2} y={BAT_ZERO - yBat(h.batteryChargeKwh)} width={SLOT - GAP} height={yBat(h.batteryChargeKwh)} />)}
      </g>
      <g fill="#a8531f">
        {day.hours.map((h, i) => h.batteryDischargeKwh > 0 && <rect key={i} x={left(i) + GAP / 2} y={BAT_ZERO} width={SLOT - GAP} height={yBat(h.batteryDischargeKwh)} />)}
      </g>
    </svg>
    {/* Labels are HTML on top of the SVG so they keep a readable size at every width. */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {/* Unit of the left axis: top-anchored just below the top gridline (y = axis maximum), so it never crosses a line or a tick label. */}
      <span className={label} style={{ left: pctX(X0 + 6), top: `calc(${pctY(PV_TOP)} + 4px)` }}>kW</span>
      {ticks.map((value) => <span key={value} className={`${label} -translate-y-1/2 -translate-x-full`} style={{ left: pctX(X0 - 8), top: pctY(yPv(value)) }}>{nf.format(value)}</span>)}
      <span className={`${label} -translate-y-1/2`} style={{ left: pctX(X0), top: pctY(262) }}>{`Batterie · + Laden / − Entladen · Skala ±${nf.format(axisMax)} kW`}</span>
      {hourTicks.map((hour) => <span key={hour} className={`${label} -translate-x-1/2 -translate-y-1/2`} style={{ left: pctX(left(hour)), top: pctY(373) }}>{clock(hour)}</span>)}
    </div>
  </div>
}
