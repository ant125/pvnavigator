export type MethodikMetricCardItem = {
  value: string;
  label: string;
};

/** Scientific metric cards: large value, short label (as on the overview page). */
export function MethodikMetricCards({
  items,
  ariaLabel,
}: {
  items: readonly MethodikMetricCardItem[];
  ariaLabel?: string;
}) {
  return (
    <dl
      aria-label={ariaLabel}
      className="mt-6 grid max-w-reading gap-x-6 gap-y-5 border-y border-line-soft py-5 sm:grid-cols-2"
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs leading-snug text-ink-muted">{item.label}</dt>
          <dd className="methodik-metric mt-1 text-2xl tracking-tight">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
