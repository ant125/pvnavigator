const OVERVIEW_STATS = [
  {
    value: "15",
    label: "Historische Wetterjahre (2006–2020)",
  },
  {
    value: "35.040",
    label: "Zeitschritte pro Modelljahr",
  },
  {
    value: "29",
    label: "Speicherszenarien (ohne Speicher sowie 3–30 kWh)",
  },
  {
    value: "27",
    label: "Reale Referenzhaushalte",
  },
] as const;

export function MethodikOverviewStats() {
  return (
    <dl className="mt-8 grid max-w-reading gap-x-6 gap-y-5 border-y border-line-soft py-5 sm:grid-cols-2">
      {OVERVIEW_STATS.map((stat) => (
        <div key={stat.label} className="min-w-0">
          <dt className="text-xs leading-snug text-ink-muted">{stat.label}</dt>
          <dd className="methodik-metric mt-1 text-2xl tracking-tight">
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
