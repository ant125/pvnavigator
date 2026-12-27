export type MethodikModelMetaItem = {
  label: string;
  value: string;
  /** Monospace value (version numbers, counts). */
  mono?: boolean;
};

/**
 * Model status of a Methodik article (battery model, schema, grid).
 * Same panel style as the Methodik-Version box.
 */
export function MethodikModelMeta({
  items,
  title = "Modellstand",
}: {
  items: readonly MethodikModelMetaItem[];
  title?: string;
}) {
  return (
    <aside
      aria-label={title}
      className="methodik-model-meta methodik-panel-muted px-4 py-4 sm:px-5"
    >
      <p className="methodik-kicker-muted">{title}</p>
      <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-ink-muted">{item.label}</dt>
            <dd
              className={
                item.mono
                  ? "methodik-metric mt-0.5 text-sm font-medium"
                  : "mt-0.5 text-sm font-medium text-ink"
              }
            >
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
