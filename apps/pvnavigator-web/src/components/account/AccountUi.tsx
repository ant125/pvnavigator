import type { ReactNode } from "react";

export type Product = "speichergrenze" | "speicherwert";

export const PRODUCT_NAME: Record<Product, string> = {
  speichergrenze: "SPEICHERGRENZE",
  speicherwert: "SPEICHERWERT",
};

export const REPORT_KIND: Record<Product, string> = {
  speichergrenze: "Technischer Bericht",
  speicherwert: "Finanzieller Bericht",
};

/**
 * Labels of the links that open a finished report, exactly as set by the
 * owner (2026-12-17). Starting a new evaluation keeps „Speicherwert berechnen“.
 */
export const OPEN_REPORT_LABEL: Record<Product, string> = {
  speichergrenze: "Speichergrenze-Bericht öffnen",
  speicherwert: "Speicherwert-Bericht öffnen",
};

/** Numbered section with a dark band, as in the reports ("01 EINGABEDATEN"). */
export function AccountSection({
  number,
  id,
  title,
  aside,
  children,
}: {
  number: number;
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="ac-section" aria-labelledby={id}>
      <header className="ac-band">
        <span className="ac-band-no" aria-hidden="true">{String(number).padStart(2, "0")}</span>
        <h2 id={id}>{title}</h2>
        {aside ? <div className="ac-band-aside">{aside}</div> : null}
      </header>
      <div className="ac-panel">{children}</div>
    </section>
  );
}

export function ProductLabel({ product }: { product: Product }) {
  return (
    <span className="ac-product" data-product={product}>
      {PRODUCT_NAME[product]}
    </span>
  );
}
