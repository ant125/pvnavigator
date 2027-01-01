import type { ReactNode } from "react";

type CalloutTone =
  | "info"
  | "warning"
  | "example"
  | "note"
  | "assumption"
  | "limits"
  | "source";

const TONE: Record<
  CalloutTone,
  { bar: string; bg: string; label: string }
> = {
  info: {
    bar: "border-accent",
    bg: "bg-accent-soft/70",
    label: "text-accent-text",
  },
  warning: {
    bar: "border-warning",
    bg: "bg-warning-soft",
    label: "text-warning",
  },
  example: {
    bar: "border-line-strong",
    bg: "bg-surface-muted",
    label: "text-ink",
  },
  note: {
    bar: "border-line-strong",
    bg: "bg-surface",
    label: "text-ink-muted",
  },
  assumption: {
    bar: "border-accent",
    bg: "bg-surface",
    label: "text-accent-text",
  },
  limits: {
    bar: "border-line-strong",
    bg: "bg-surface-muted",
    label: "text-ink-secondary",
  },
  source: {
    bar: "border-line",
    bg: "bg-surface",
    label: "text-ink-muted",
  },
};

function Callout({
  tone,
  kicker,
  title,
  children,
}: {
  tone: CalloutTone;
  kicker: string;
  title?: string;
  children: ReactNode;
}) {
  const style = TONE[tone];

  return (
    <aside
      className={`my-6 max-w-reading border-l-2 ${style.bar} ${style.bg} px-4 py-3 sm:px-5`}
    >
      <p
        className={`font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${style.label}`}
      >
        {kicker}
      </p>
      {title ? (
        <p className="mt-1.5 text-sm font-semibold text-ink">{title}</p>
      ) : null}
      <div className="mt-1.5 space-y-2 text-sm leading-relaxed text-ink">
        {children}
      </div>
    </aside>
  );
}

export function MethodikInfoBox({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="info" kicker="Hinweis" title={title}>
      {children}
    </Callout>
  );
}

export function MethodikWarningBox({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="warning" kicker="Achtung" title={title}>
      {children}
    </Callout>
  );
}

export function MethodikExampleBox({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="example" kicker="Rechenbeispiel" title={title}>
      {children}
    </Callout>
  );
}

export function MethodikEngineeringNote({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="note" kicker="Engineering Note" title={title}>
      {children}
    </Callout>
  );
}

export function MethodikAssumptionBox({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="assumption" kicker="Modellannahme" title={title}>
      {children}
    </Callout>
  );
}

export function MethodikLimitsBox({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="limits" kicker="Modellgrenzen" title={title}>
      {children}
    </Callout>
  );
}

export function MethodikSourceBox({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <Callout tone="source" kicker="Quelle" title={title}>
      {children}
    </Callout>
  );
}

const EVIDENCE = {
  "scientific-basis": { tone: "source", kicker: "Wissenschaftliche Grundlage" },
  "expert-guideline": { tone: "info", kicker: "Fachlicher Orientierungswert" },
  "own-method": { tone: "assumption", kicker: "Eigene methodische Festlegung" },
} as const satisfies Record<string, { tone: CalloutTone; kicker: string }>;

/** Classifies a statement: published definition, published guideline or own methodological decision. */
export function MethodikEvidenceBox({
  kind,
  children,
}: {
  kind: keyof typeof EVIDENCE;
  children: ReactNode;
}) {
  const { tone, kicker } = EVIDENCE[kind];
  return (
    <Callout tone={tone} kicker={kicker}>
      {children}
    </Callout>
  );
}
