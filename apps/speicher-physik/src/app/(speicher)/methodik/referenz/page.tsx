import type { Metadata } from "next";

import { PHYSICAL_KERNEL_SCHEMA_VERSION } from "../../../../../../../packages/pv-core";
import {
  REFERENZ_EINHEITEN_BACKLINKS,
  ReferenzEinheitenSections,
} from "@/app/(speicher)/methodik/_articles/referenzEinheiten";
import {
  REFERENZ_FACHBEGRIFFE_BACKLINKS,
  ReferenzFachbegriffeSections,
} from "@/app/(speicher)/methodik/_articles/referenzFachbegriffe";
import {
  REFERENZ_FORMELN_BACKLINKS,
  ReferenzFormelnSections,
} from "@/app/(speicher)/methodik/_articles/referenzFormeln";
import {
  REFERENZ_BACKLINKS,
  ReferenzKennzahlenSections,
} from "@/app/(speicher)/methodik/_articles/referenzKennzahlen";
import { MethodikBibliography } from "@/components/methodik/MethodikBibliography";
import { MethodikPageFrame } from "@/components/methodik/MethodikPageFrame";
import {
  MethodikP,
  MethodikSection,
} from "@/components/methodik/MethodikSection";
import { MethodikToc } from "@/components/methodik/MethodikToc";
import { collectMethodikHeadings } from "@/lib/methodik/headings";

const REFERENZ_ALL_BACKLINKS = [
  ...REFERENZ_BACKLINKS,
  ...REFERENZ_FORMELN_BACKLINKS,
  ...REFERENZ_FACHBEGRIFFE_BACKLINKS,
  ...REFERENZ_EINHEITEN_BACKLINKS,
] as const;

export const metadata: Metadata = {
  title: "Referenz | SPEICHERGRENZE",
  description:
    "Energetische Kennzahlen, mathematische Definitionen, technische Fachbegriffe und physikalische Einheiten von SPEICHERGRENZE.",
};

export default function ReferenzPage() {
  const sections = (
    <>
      <ReferenzKennzahlenSections />
      <ReferenzFormelnSections />
      <ReferenzFachbegriffeSections />
      <ReferenzEinheitenSections />
      <MethodikSection id="quellen-und-literatur" title="Quellen und Literatur">
        <MethodikBibliography backlinks={REFERENZ_ALL_BACKLINKS} />
      </MethodikSection>
    </>
  );
  const headings = collectMethodikHeadings(sections);

  return (
    <MethodikPageFrame toc={<MethodikToc headings={headings} variant="aside" />}>
      <article className="methodik-print-wide">
        <header>
          <p className="methodik-kicker">Dokumentation</p>
          <h1 className="methodik-title mt-2">Referenz</h1>
          <div className="mt-5 space-y-4">
            <MethodikP>
              Diese Referenz dokumentiert die energetischen Kennzahlen,
              mathematischen Definitionen, technischen Fachbegriffe und
              physikalischen Einheiten von SPEICHERGRENZE.
            </MethodikP>
            <MethodikP>
              Sie beschreibt die tatsächlich verwendeten Berechnungsverfahren und
              Bilanzierungsgrenzen. Abweichungen gegenüber anderen
              Berechnungsmodellen werden ausdrücklich erläutert.
            </MethodikP>
            <MethodikP>
              Wissenschaftliche Grundlagen, verwendete Datensätze und eigene
              Modellannahmen werden voneinander unterschieden.
            </MethodikP>
          </div>
          <aside className="methodik-version-box methodik-panel-muted mt-6 px-4 py-4 sm:px-5">
            <p className="methodik-kicker-muted">Gültigkeitsbereich</p>
            <dl className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-ink-muted">Batteriemodell</dt>
                <dd className="methodik-metric mt-0.5 text-sm font-medium">
                  1.3.1
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">
                  Physikalisches Berechnungsschema
                </dt>
                <dd className="methodik-metric mt-0.5 text-sm font-medium">
                  {PHYSICAL_KERNEL_SCHEMA_VERSION}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Zeitauflösung</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink">
                  15 Minuten
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Wetterjahre</dt>
                <dd className="mt-0.5 text-sm font-medium text-ink">
                  2006–2020
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
              Die nachfolgenden Definitionen beziehen sich auf die aktuelle
              Berechnungsmethodik. Ältere gespeicherte Berichte können auf
              früheren Modellversionen und abweichenden Dimensionierungskriterien
              beruhen.
            </p>
          </aside>
        </header>
        <MethodikToc headings={headings} variant="inline" />
        <div className="methodik-article-body">{sections}</div>
      </article>
    </MethodikPageFrame>
  );
}
