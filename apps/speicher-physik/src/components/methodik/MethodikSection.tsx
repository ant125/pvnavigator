import type { ReactNode } from "react";

import { slugifyHeading } from "@/lib/methodik/headings";

type SectionProps = {
  id?: string;
  title: string;
  children?: ReactNode;
};

export function MethodikSection({
  id,
  title,
  kicker,
  children,
}: SectionProps & { kicker?: string }) {
  const headingId = id ?? slugifyHeading(title);

  return (
    <section
      aria-labelledby={headingId}
      className="mt-8 border-t border-line pt-6 print:break-inside-avoid-page lg:mt-10 lg:pt-8"
    >
      {kicker ? (
        <p className="methodik-kicker mb-2" data-section-step>
          {kicker}
        </p>
      ) : null}
      <h2 id={headingId} className="methodik-h2">
        {title}
      </h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

MethodikSection.methodikLevel = 2 as const;

export function MethodikSubSection({ id, title, children }: SectionProps) {
  const headingId = id ?? slugifyHeading(title);

  return (
    <section
      aria-labelledby={headingId}
      className="methodik-subsection !mt-3 border-l border-line pl-4 pt-1 sm:pl-5"
    >
      <h3 id={headingId} className="methodik-h3">
        {title}
      </h3>
      <div className="mt-2.5 space-y-4">{children}</div>
    </section>
  );
}

MethodikSubSection.methodikLevel = 3 as const;

export function MethodikMinorHeading({ id, title, children }: SectionProps) {
  const headingId = id ?? slugifyHeading(title);

  return (
    <section aria-labelledby={headingId} className="pt-2">
      <h3 id={headingId} className="methodik-h3 text-lg sm:text-xl">
        {title}
      </h3>
      {children ? <div className="mt-3 space-y-4">{children}</div> : null}
    </section>
  );
}

export function MethodikKickerHeading({ title }: { title: string }) {
  return <h4 className="text-base font-semibold tracking-tight text-ink">{title}</h4>;
}

export function MethodikP({ children }: { children: ReactNode }) {
  return <p className="methodik-body">{children}</p>;
}

export function MethodikList({ items }: { items: readonly string[] }) {
  return (
    <ul className="max-w-reading space-y-2">
      {items.map((item) => (
        <li key={item} className="methodik-body flex items-start gap-2.5">
          <span
            className="mt-[0.65em] h-1 w-1 shrink-0 rounded-full bg-accent"
            aria-hidden
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
