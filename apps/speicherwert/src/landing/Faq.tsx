import { BODY, EYEBROW, H2 } from "./shared";
import { FAQ_EYEBROW, FAQ_TITLE, faqItems } from "./faqContent";

/**
 * Customer FAQ: native disclosure elements, all collapsed. The browser provides
 * keyboard operation (Enter/Space on the focused summary), the expanded/collapsed
 * state for assistive technology and find-in-page; the global :focus-visible
 * outline marks the focused question. Every answer is part of the server-rendered
 * HTML; nothing is fetched on open and no client script is involved.
 */
export function Faq() {
  const items = faqItems();
  return (
    <section
      aria-labelledby="landing-faq-title"
      className="min-w-0 border-t border-line px-4 py-12 sm:px-8 sm:py-16 lg:px-10"
    >
      <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] lg:gap-14">
        <div className="min-w-0">
          <p className={`${EYEBROW} text-accent-text`}>{FAQ_EYEBROW}</p>
          <h2 id="landing-faq-title" className={`mt-3 ${H2}`}>
            {FAQ_TITLE}
          </h2>
        </div>

        <div className="min-w-0 border-t border-line">
          {items.map((item) => (
            <details key={item.id} id={`faq-${item.id}`} className="group border-b border-line">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-4 py-4 text-base font-semibold leading-snug text-ink hover:text-accent-text sm:py-5 sm:text-[1.0625rem] [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">{item.question}</span>
                {/* Plus when collapsed, minus when open; purely decorative, the state is exposed by <details>. */}
                <span aria-hidden className="relative mt-[0.3em] h-3.5 w-3.5 shrink-0">
                  <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-current" />
                  <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-current group-open:hidden" />
                </span>
              </summary>
              <div className="max-w-reading space-y-3 pb-5 pr-8">
                {item.answer.map((paragraph, index) => (
                  <p key={index} className={BODY}>
                    {paragraph}
                  </p>
                ))}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
