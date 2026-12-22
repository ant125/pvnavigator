import Link from "next/link";

import { METHODIK_STEPS } from "@/lib/methodik/landing";

/** The calculation in five steps: what happens, its key figure, where to read on. */
export function MethodikSteps() {
  return (
    <ol className="methodik-steps">
      {METHODIK_STEPS.map((step) => (
        <li key={step.step} className="methodik-step">
          <span className="methodik-step-number" aria-hidden>
            {step.step}
          </span>
          <div className="methodik-step-text">
            <h3>
              <a href={`#${step.sectionId}`}>{step.title}</a>
            </h3>
            <p>{step.text}</p>
          </div>
          <p className="methodik-step-figure">
            <span className="methodik-metric">{step.figure.value}</span>{" "}
            <span>{step.figure.label}</span>
          </p>
          <ul className="methodik-step-links">
            {step.links.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
