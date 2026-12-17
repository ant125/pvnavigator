import Link from "next/link";

import type { FeedbackThreadSummary } from "@/lib/feedback";
import {
  formatReportDateTime,
  latestReports,
  SPEICHERWERT_OFF,
  tariffLine,
  type AccountReport,
  type AccountSpeicherwert,
} from "@/lib/accountReports";
import { calculationDisplayName, calculationFacts, equipmentName, type CalculationListRow } from "@/lib/calculationsList";
import { AccessCard } from "./AccessCard";
import { AccountSection, OPEN_REPORT_LABEL, ProductLabel, REPORT_KIND, type Product } from "./AccountUi";
import { InvoiceHistoryCard } from "./InvoiceHistoryCard";
import { FeedbackList } from "@/components/feedback/FeedbackList";

type Props = {
  calculations: CalculationListRow[];
  hasInvoices: boolean;
  invoiceHint?: string;
  calculateUrl: string;
  loadError?: boolean;
  isAdmin?: boolean;
  feedbackThreads?: FeedbackThreadSummary[];
  feedbackUnread?: number | null;
  feedbackError?: boolean;
  speicherwert?: AccountSpeicherwert;
};

export const OVERVIEW_REPORT_LIMIT = 10;

function unreadText(count: number): string {
  if (count === 0) return "Keine neuen Antworten";
  if (count === 1) return "1 neue Antwort";
  return `${count} neue Antworten`;
}

/** Which calculation a report belongs to, when its address has several ("Haushalt + Wärmepumpe"). */
function variantOf(row: CalculationListRow): string | null {
  const equipment = equipmentName(row);
  return equipment && equipment !== "Haushalt" ? equipment : null;
}

function reportMeta(report: AccountReport): string[] {
  const variant = variantOf(report.row);
  if (report.kind === "speicherwert") {
    const { evaluation } = report;
    const first = [`Bewertet ${formatReportDateTime(evaluation.pricedAt)}`, tariffLine(evaluation)].filter(Boolean).join(" · ");
    const basis = [
      `Grundlage: Berechnung vom ${formatReportDateTime(report.row.created_at)}`,
      variant,
      evaluation.evaluationCount > 1 ? `${evaluation.evaluationCount} Preisvarianten, die neueste wird geöffnet` : null,
    ].filter(Boolean).join(" · ");
    return [first, basis];
  }
  const facts = calculationFacts(report.row)
    .filter((fact) => fact.label === "PV" || fact.label === "Haushalt")
    .map((fact) => `${fact.label} ${fact.value}`);
  return [[`Berechnet ${formatReportDateTime(report.at)}`, ...facts].join(" · "), ...(variant ? [variant] : [])];
}

function OpenReportLink({ product, href, title }: { product: Product; href: string; title: string }) {
  const label = OPEN_REPORT_LABEL[product];
  return (
    <a
      href={href}
      className={`ac-btn ac-btn--${product === "speicherwert" ? "sw" : "sg"}`}
      data-opens={product}
      aria-label={`${label}: ${title}`}
    >
      {label} <span className="ac-arrow" aria-hidden="true">→</span>
    </a>
  );
}

function ReportRow({ report }: { report: AccountReport }) {
  const product = report.kind;
  const title = calculationDisplayName(report.row);
  const [meta, second] = reportMeta(report);
  return (
    <li className="ac-report" data-product={product}>
      <div className="ac-report-product">
        <ProductLabel product={product} />
        <span className="ac-product-kind">{REPORT_KIND[product]}</span>
      </div>
      <div className="ac-report-body">
        <p className="ac-report-title">{title}</p>
        <p className="ac-report-meta">{meta}</p>
        {second ? <p className="ac-report-meta is-secondary">{second}</p> : null}
      </div>
      <div className="ac-report-actions">
        <OpenReportLink product={product} href={report.href} title={title} />
        {/* A financial report also opens its exact technical source report. */}
        {report.kind === "speicherwert" && report.sourceHref ? (
          <OpenReportLink product="speichergrenze" href={report.sourceHref} title={title} />
        ) : null}
      </div>
    </li>
  );
}

export function AccountOverview({
  calculations,
  hasInvoices,
  invoiceHint,
  calculateUrl,
  loadError = false,
  isAdmin = false,
  feedbackThreads = [],
  feedbackUnread = null,
  feedbackError = false,
  speicherwert = SPEICHERWERT_OFF,
}: Props) {
  const reports = loadError ? [] : latestReports(calculations, speicherwert, OVERVIEW_REPORT_LIMIT);
  const recentFeedback = feedbackThreads.slice(0, 3);
  const evaluationsFailed = speicherwert.kind === "on" && !speicherwert.evaluations;
  const evaluated =
    speicherwert.kind === "on" && speicherwert.evaluations
      ? calculations.filter((row) => speicherwert.evaluations?.has(row.id.toLowerCase())).length
      : null;
  // Sections are numbered in the order they appear (01, 02, …).
  const shown = [
    !loadError && "reports",
    "account",
    recentFeedback.length > 0 && "feedback",
    hasInvoices && "invoices",
    isAdmin && "admin",
  ].filter((key): key is string => typeof key === "string");
  const numberOf = (key: string) => shown.indexOf(key) + 1;

  return (
    <div className="ac-overview">
      {invoiceHint ? <p role="status" className="hub-notice">{invoiceHint}</p> : null}
      {loadError ? <p role="alert" className="hub-notice">Die Berechnungen konnten nicht geladen werden. Bitte laden Sie die Seite erneut.</p> : null}
      {feedbackError ? <p role="alert" className="hub-notice">Die Anfragen konnten nicht geladen werden. Bitte laden Sie die Seite erneut.</p> : null}

      {!loadError ? (
        <AccountSection
          number={numberOf("reports")}
          id="recent-reports-heading"
          title="Letzte Berichte"
          aside={<Link href="/konto/berechnungen">Alle anzeigen <span aria-hidden="true">→</span></Link>}
        >
          {evaluationsFailed ? (
            <p role="alert" className="ac-inline-notice">
              Gespeicherte SPEICHERWERT-Bewertungen konnten gerade nicht geladen werden. Bitte laden Sie die Seite später erneut. Die SPEICHERGRENZE-Berichte sind vollständig aufgeführt.
            </p>
          ) : null}
          {reports.length > 0 ? (
            <ul className="ac-reports">
              {reports.map((report) => <ReportRow key={report.key} report={report} />)}
            </ul>
          ) : (
            <div className="ac-empty">
              <p className="ac-empty-title">Noch keine Berichte gespeichert.</p>
              <p>Starten Sie Ihre erste Speicheranalyse mit SPEICHERGRENZE. Abgeschlossene Berichte erscheinen anschließend hier.</p>
              <a href={calculateUrl} className="ac-btn ac-btn--sg is-solid">Neue Berechnung <span aria-hidden="true">↗</span></a>
            </div>
          )}
        </AccountSection>
      ) : null}

      <AccountSection number={numberOf("account")} id="account-facts-heading" title="Konto">
        <div className="ac-facts">
          <Link href="/konto/berechnungen" className="ac-fact ac-fact-link">
            <span className="ac-fact-label">Meine Berechnungen</span>
            <strong className="ac-fact-value">{loadError ? "—" : calculations.length}</strong>
            <span className="ac-fact-text">
              {loadError
                ? "Nicht geladen"
                : evaluated === null
                  ? "Gespeicherte Analysen"
                  : `Gespeicherte Analysen · ${evaluated} mit SPEICHERWERT-Bewertung`}
            </span>
          </Link>
          <div className="ac-fact">
            <span className="ac-fact-label">Zugang</span>
            <AccessCard />
          </div>
          <div className="ac-fact">
            <span className="ac-fact-label">Feedback &amp; Support</span>
            <strong className="ac-fact-value">{feedbackError || feedbackUnread == null ? "—" : feedbackUnread}</strong>
            <span className="ac-fact-text">{feedbackError || feedbackUnread == null ? "Nicht geladen" : unreadText(feedbackUnread)}</span>
            <span className="ac-fact-links">
              <Link href="/feedback">Anfragen ansehen</Link>
              <Link href="/feedback#new-feedback-heading">Neue Anfrage</Link>
            </span>
          </div>
        </div>
      </AccountSection>

      {recentFeedback.length > 0 ? (
        <AccountSection
          number={numberOf("feedback")}
          id="recent-feedback-heading"
          title="Letzte Anfragen"
          aside={<Link href="/feedback">Alle Anfragen <span aria-hidden="true">→</span></Link>}
        >
          <FeedbackList threads={recentFeedback} />
        </AccountSection>
      ) : null}

      {hasInvoices ? (
        <AccountSection number={numberOf("invoices")} id="invoices-section-heading" title="Rechnungen">
          <InvoiceHistoryCard />
        </AccountSection>
      ) : null}

      {isAdmin ? (
        <AccountSection number={numberOf("admin")} id="administration-heading" title="Administration">
          <div className="ac-admin">
            <p>Geschützter Bereich für die Verwaltung von PVNAVIGATOR_.</p>
            <Link href="/admin" className="ac-btn">Administration öffnen <span aria-hidden="true">→</span></Link>
          </div>
        </AccountSection>
      ) : null}
    </div>
  );
}
