import type { ReactNode } from "react";

/**
 * Figure 1 of `/methodik/physikalisches-speichermodell`: energetic
 * substitute model of a PV battery system.
 *
 * Qualitative only: no numerical values and no electrical connection
 * diagram. The central bar is the AC-equivalent balance point of the model
 * (Technische Referenz F-03.1); every flow arrow starts or ends there.
 * Portrait layout (viewBox 424 × 456) so the labels stay readable at phone
 * width. Colours come from the Methodik design tokens.
 */

const INK = "var(--color-ink)";
const INK_SECONDARY = "var(--color-ink-secondary)";
const INK_MUTED = "var(--color-ink-muted)";
const LINE = "var(--color-line-strong)";
const SURFACE = "var(--color-surface)";
const SURFACE_MUTED = "var(--color-surface-muted)";
const ACCENT = "var(--color-accent)";
const ACCENT_SOFT = "var(--color-accent-soft)";
const WARNING = "var(--color-warning)";
const WARNING_SOFT = "var(--color-warning-soft)";

const MARK_FLOW = "sm-flow-arrow";
const MARK_PV = "sm-flow-arrow-pv";
const MARK_RESERVE = "sm-flow-arrow-reserve";
const MARK_LOSS = "sm-flow-arrow-loss";

export const ENERGY_FLOW_TITLE = "Energetisches Ersatzmodell des PV-Speichersystems";

/** Screen-reader description: every drawn flow, in words. */
export const ENERGY_FLOW_DESCRIPTION =
  "Die AC-äquivalente Energieverteilung ist der zentrale Bilanzpunkt. " +
  "Die PV-Erzeugung (PVGIS) speist sie. Aus ihr werden die Verbraucher " +
  "(Haushalt, Wärmepumpe, Elektroauto), der Hilfsenergiebedarf des " +
  "Speichersystems und der Batteriespeicher versorgt. Der Batteriespeicher " +
  "führt intern gespeicherte Energie samt geschützter Reserve und gibt Energie " +
  "an die Verbraucher und den Hilfsenergiebedarf ab. Überschüssige PV-Energie " +
  "wird ins öffentliche Stromnetz eingespeist. Der übrige Bedarf wird aus dem " +
  "Netz gedeckt. Der Netzbezug zur Batterieladung ist ausschließlich zur " +
  "Erhaltung der Notstromreserve vorgesehen. Umwandlungsverluste und " +
  "Selbstentladung entstehen am Batteriespeicher. Die Zuordnung des " +
  "Elektroautos hängt von der gewählten Ladestrategie ab.";

type TextProps = {
  x: number;
  y: number;
  children: ReactNode;
  size?: number;
  weight?: number;
  fill?: string;
  anchor?: "start" | "middle" | "end";
  italic?: boolean;
};

function T({
  x,
  y,
  children,
  size = 11,
  weight = 400,
  fill = INK,
  anchor = "middle",
  italic = false,
}: TextProps) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      textAnchor={anchor}
      fontStyle={italic ? "italic" : undefined}
      fontFamily="inherit"
    >
      {children}
    </text>
  );
}

function Marker({ id, color }: { id: string; color: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="8.5"
      refY="5"
      markerWidth="7"
      markerHeight="7"
      orient="auto"
    >
      <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
    </marker>
  );
}

function Arrow({
  d,
  marker,
  stroke = LINE,
  dash,
  width = 1.5,
}: {
  d: string;
  marker: string;
  stroke?: string;
  dash?: string;
  width?: number;
}) {
  return (
    <path
      d={d}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeDasharray={dash}
      markerEnd={`url(#${marker})`}
    />
  );
}

export function MethodikEnergyFlowFigure({
  label,
  caption,
}: {
  /** Bold figure label, e.g. "Abbildung 1 – …". */
  label: string;
  caption: ReactNode;
}) {
  return (
    <figure id="abbildung-1" className="my-6">
      <div className="border border-line bg-surface px-2 py-4 sm:px-5">
        <svg
          viewBox="0 0 424 456"
          className="mx-auto h-auto w-full max-w-[28rem]"
          role="img"
          aria-labelledby="sm-flow-title sm-flow-desc"
        >
          <title id="sm-flow-title">{ENERGY_FLOW_TITLE}</title>
          <desc id="sm-flow-desc">{ENERGY_FLOW_DESCRIPTION}</desc>
          <defs>
            <Marker id={MARK_FLOW} color={LINE} />
            <Marker id={MARK_PV} color={ACCENT} />
            <Marker id={MARK_RESERVE} color={WARNING} />
            <Marker id={MARK_LOSS} color={INK_MUTED} />
          </defs>

          {/* Row 1: PV generation and public grid */}
          <rect x={8} y={8} width={180} height={50} rx={2} fill={ACCENT_SOFT} stroke={ACCENT} />
          <T x={98} y={29} size={13} weight={600}>PV-Erzeugung</T>
          <T x={98} y={46} size={11.5} fill={INK_SECONDARY}>(PVGIS)</T>

          <rect x={204} y={8} width={180} height={50} rx={2} fill={SURFACE} stroke={LINE} />
          <T x={294} y={38} size={13} weight={600}>Öffentliches Stromnetz</T>

          {/* Central AC-equivalent balance point */}
          <rect x={8} y={126} width={376} height={42} rx={2} fill={SURFACE_MUTED} stroke={LINE} />
          <T x={196} y={152} size={13.5} weight={600}>AC-äquivalente Energieverteilung</T>

          {/* PV → balance point; grid ↔ balance point */}
          <Arrow d="M 98 58 V 124" marker={MARK_PV} stroke={ACCENT} />
          <T x={106} y={96} size={10.5} fill={INK_SECONDARY} anchor="start">Erzeugung</T>

          <Arrow d="M 226 124 V 60" marker={MARK_FLOW} />
          <T x={234} y={84} size={10.5} fill={INK_SECONDARY} anchor="start">Einspeisung</T>

          <Arrow d="M 352 60 V 124" marker={MARK_FLOW} />
          <T x={344} y={110} size={10.5} fill={INK_SECONDARY} anchor="end">Netzbezug</T>

          {/* Balance point → consumers, auxiliary consumption */}
          <Arrow d="M 69 168 V 234" marker={MARK_FLOW} />
          <T x={77} y={206} size={10.5} fill={INK_SECONDARY} anchor="start">Versorgung</T>

          <Arrow d="M 195 168 V 234" marker={MARK_FLOW} />
          <T x={203} y={206} size={10.5} fill={INK_SECONDARY} anchor="start">Eigenbedarf</T>

          {/* Balance point ↔ battery */}
          <Arrow d="M 284 168 V 234" marker={MARK_FLOW} />
          <T x={292} y={190} size={10.5} fill={INK_SECONDARY} anchor="start">Ladung</T>

          <Arrow d="M 352 234 V 170" marker={MARK_FLOW} />
          <T x={344} y={216} size={10.5} fill={INK_SECONDARY} anchor="end">Entladung</T>

          {/* Consumers */}
          <rect x={8} y={236} width={122} height={96} rx={2} fill={SURFACE} stroke={LINE} />
          <T x={69} y={258} size={13} weight={600}>Verbraucher</T>
          <T x={69} y={278} size={11.5}>Haushalt</T>
          <T x={69} y={294} size={11.5}>Wärmepumpe</T>
          <T x={69} y={310} size={11.5}>Elektroauto*</T>

          {/* Auxiliary consumption */}
          <rect x={140} y={236} width={110} height={62} rx={2} fill={SURFACE} stroke={LINE} />
          <T x={195} y={262} size={11.5} weight={600}>Systemverbrauch</T>
          <T x={195} y={279} size={11.5}>(Hilfsenergie)</T>

          {/* Battery with internal stored energy and protected reserve */}
          <rect x={262} y={236} width={122} height={128} rx={2} fill={SURFACE} stroke={LINE} />
          <T x={323} y={254} size={12.5} weight={600}>Batteriespeicher</T>
          <rect x={270} y={264} width={106} height={92} rx={2} fill={ACCENT_SOFT} stroke={ACCENT} />
          <T x={323} y={282} size={10.5}>Intern gespeicherte</T>
          <T x={323} y={296} size={10.5}>Energie</T>
          <rect x={274} y={322} width={98} height={28} rx={2} fill={WARNING_SOFT} stroke={WARNING} />
          <T x={323} y={340} size={9.5}>Geschützte Reserve</T>

          {/* Conversion losses and self-discharge */}
          <Arrow d="M 323 364 V 402" marker={MARK_LOSS} stroke={INK_MUTED} dash="2 3" />
          <rect
            x={262}
            y={404}
            width={122}
            height={42}
            rx={2}
            fill={SURFACE}
            stroke={INK_MUTED}
            strokeDasharray="2 3"
          />
          <T x={323} y={421} size={10.5} fill={INK_SECONDARY}>Umwandlungsverluste</T>
          <T x={323} y={436} size={10.5} fill={INK_SECONDARY}>und Selbstentladung</T>

          {/* Grid charging, reserve maintenance only */}
          <Arrow
            d="M 384 33 H 404 V 300 H 386"
            marker={MARK_RESERVE}
            stroke={WARNING}
            dash="5 4"
          />
          <text
            transform="translate(415 166) rotate(-90)"
            fontSize={10}
            fill={WARNING}
            textAnchor="middle"
            fontFamily="inherit"
          >
            Netzladung nur zur Reservenerhaltung
          </text>

          {/* Footnote on the EV allocation */}
          <T x={8} y={354} size={9.5} fill={INK_MUTED} anchor="start" italic>
            * Die Zuordnung des Elektroautos hängt
          </T>
          <T x={8} y={367} size={9.5} fill={INK_MUTED} anchor="start" italic>
            von der gewählten Ladestrategie ab.
          </T>
        </svg>
      </div>
      <figcaption className="mt-2 max-w-reading text-xs leading-relaxed text-ink-muted">
        <strong className="font-semibold text-ink">{label}</strong>
        <br />
        {caption}
      </figcaption>
    </figure>
  );
}
