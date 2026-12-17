"use client";

import { useState } from "react";

import { formatReportDate, formatReportDateTime, tariffLine, type FinancialSlot } from "@/lib/accountReports";
import {
  calculationFacts,
  calculationResultHref,
  equipmentName,
  groupCalculations,
  productLabel,
  SPEICHER_GRENZE_PRODUCT_KEY,
  type CalculationListRow,
} from "@/lib/calculationsList";
import { OPEN_REPORT_LABEL, ProductLabel, REPORT_KIND } from "./AccountUi";

export function CalculationsEmptyState({ calculateUrl }: { calculateUrl: string }) {
  return (
    <div className="ac-empty">
      <p className="ac-empty-title">Noch keine Berechnungen vorhanden.</p>
      <p>Starten Sie Ihre erste Speicheranalyse. Abgeschlossene Berechnungen finden Sie anschließend hier.</p>
      <a href={calculateUrl} className="ac-btn ac-btn--sg is-solid">
        Erste Berechnung starten <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}

/** German copy of the financial-report states (one place for review). */
export const FINANCIAL_SLOT_TEXT = {
  eligible: "Für diese Berechnung ist noch keine finanzielle Bewertung gespeichert.",
  recalculation:
    "Für SPEICHERWERT ist eine Neuberechnung nötig: Öffnen Sie den technischen Bericht, wählen Sie „Eingaben bearbeiten“ und starten Sie die Berechnung neu.",
  invalid: "Diese Berechnung kann für SPEICHERWERT nicht verwendet werden. Bitte berechnen Sie die Anlage neu.",
  checkFailed:
    "Ob SPEICHERWERT diese Berechnung verwenden kann, lässt sich gerade nicht prüfen. Das liegt nicht an Ihrer Berechnung. Bitte laden Sie die Seite später erneut.",
  listFailed: "Gespeicherte Bewertungen konnten gerade nicht geladen werden. Bitte laden Sie die Seite später erneut.",
} as const;

function FinancialReport({ slot, title }: { slot: FinancialSlot; title: string }) {
  if (slot.kind === "off") return null;
  let body: React.ReactNode;
  switch (slot.kind) {
    case "evaluated": {
      const { evaluation } = slot;
      const tariff = tariffLine(evaluation);
      body = (
        <>
          <p className="ac-slot-status">Bewertet am {formatReportDateTime(evaluation.pricedAt)}</p>
          {tariff ? <p className="ac-slot-meta">{tariff}</p> : null}
          {evaluation.evaluationCount > 1 ? (
            <p className="ac-slot-text">{evaluation.evaluationCount} Preisvarianten gespeichert – geöffnet wird die neueste.</p>
          ) : null}
          <a
            href={slot.href}
            className="ac-btn ac-btn--sw is-solid"
            data-opens="speicherwert"
            aria-label={`${OPEN_REPORT_LABEL.speicherwert}: ${title}`}
          >
            {OPEN_REPORT_LABEL.speicherwert} <span className="ac-arrow" aria-hidden="true">→</span>
          </a>
        </>
      );
      break;
    }
    case "eligible":
      body = (
        <>
          <p className="ac-slot-status">Noch nicht berechnet</p>
          <p className="ac-slot-text">{FINANCIAL_SLOT_TEXT.eligible}</p>
          <a href={slot.href} className="ac-btn ac-btn--sw" aria-label={`Speicherwert berechnen: ${title}`}>
            Speicherwert berechnen <span className="ac-arrow" aria-hidden="true">→</span>
          </a>
        </>
      );
      break;
    case "recalculation-required":
      body = (
        <p className="ac-slot-note" data-tone="attention" data-reason={slot.reason}>
          {FINANCIAL_SLOT_TEXT.recalculation}
        </p>
      );
      break;
    case "invalid":
      body = <p className="ac-slot-note" data-tone="attention">{FINANCIAL_SLOT_TEXT.invalid}</p>;
      break;
    case "check-failed":
      body = <p className="ac-slot-note" data-tone="temporary" role="status">{FINANCIAL_SLOT_TEXT.checkFailed}</p>;
      break;
    case "list-failed":
      body = <p className="ac-slot-note" data-tone="temporary" role="status">{FINANCIAL_SLOT_TEXT.listFailed}</p>;
      break;
  }
  return (
    <div className="ac-slot" data-product="speicherwert" data-state={slot.kind}>
      <p className="ac-slot-head">
        <span className="ac-slot-kind">{REPORT_KIND.speicherwert}</span>
        <ProductLabel product="speicherwert" />
      </p>
      {body}
    </div>
  );
}

function CalculationCard({
  row,
  position,
  total,
  slot,
}: {
  row: CalculationListRow;
  position: number;
  total: number;
  slot: FinancialSlot;
}) {
  const href = calculationResultHref(row);
  const isSpeicherGrenze = row.product_key === SPEICHER_GRENZE_PRODUCT_KEY;
  const customName = row.name && row.name !== row.summary_address && row.name.toLowerCase() !== productLabel(row.product_key).toLowerCase();
  const heading = customName ? row.name : equipmentName(row) ?? `Berechnung vom ${formatReportDate(row.created_at)}`;
  const title = row.summary_address?.trim() || heading;
  const facts = calculationFacts(row);
  return (
    <li className="ac-calc" data-calculation-id={row.id}>
      <div className="ac-calc-head">
        <h4>{heading}</h4>
        <p className="ac-calc-ref">
          Berechnung {position} von {total} · {formatReportDateTime(row.created_at)}
        </p>
      </div>
      {facts.length ? (
        <ul className="ac-chips" aria-label="Eingaben">
          {facts.map((fact) => (
            <li key={fact.label} className="ac-chip"><b>{fact.label}</b> {fact.value}</li>
          ))}
        </ul>
      ) : null}
      <div className={`ac-slots${slot.kind === "off" ? " is-single" : ""}`}>
        <div className="ac-slot" data-product={isSpeicherGrenze ? "speichergrenze" : "other"}>
          <p className="ac-slot-head">
            <span className="ac-slot-kind">{isSpeicherGrenze ? REPORT_KIND.speichergrenze : "Bericht"}</span>
            {isSpeicherGrenze ? <ProductLabel product="speichergrenze" /> : <span className="ac-product">{productLabel(row.product_key)}</span>}
          </p>
          {href ? (
            <>
              <p className="ac-slot-status">Abgeschlossen</p>
              <p className="ac-slot-meta">Speichergrenze · Energiebilanz · PDF-Bericht</p>
              <a
                href={href}
                className="ac-btn ac-btn--sg is-solid"
                data-opens="speichergrenze"
                aria-label={`${OPEN_REPORT_LABEL.speichergrenze}: ${title}`}
              >
                {OPEN_REPORT_LABEL.speichergrenze} <span className="ac-arrow" aria-hidden="true">→</span>
              </a>
            </>
          ) : (
            <p className="ac-slot-text">Berichtzugriff noch nicht verfügbar.</p>
          )}
        </div>
        <FinancialReport slot={slot} title={title} />
      </div>
    </li>
  );
}

const OFF: FinancialSlot = { kind: "off" };

/**
 * All calculations, grouped by address and searchable. `slots`: the
 * financial-report state per calculation id (decided on the server); null
 * when SPEICHERWERT is not shown in the account.
 */
export function CalculationsHistory({
  rows,
  slots = null,
}: {
  rows: CalculationListRow[];
  slots?: Record<string, FinancialSlot> | null;
}) {
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(20);
  const slotOf = (row: CalculationListRow) => slots?.[row.id.toLowerCase()] ?? OFF;
  const groups = groupCalculations(rows, query, (row) =>
    slotOf(row).kind === "evaluated" ? "SPEICHERWERT finanzieller Bericht" : "",
  );
  // SPEICHERGRENZE first; other (former) products after it.
  groups.sort((a, b) => Number(b.productKey === SPEICHER_GRENZE_PRODUCT_KEY) - Number(a.productKey === SPEICHER_GRENZE_PRODUCT_KEY));
  const activity = (group: { rows: CalculationListRow[] }) =>
    Math.max(
      ...group.rows.map((row) => {
        const slot = slotOf(row);
        return Math.max(Date.parse(row.updated_at), slot.kind === "evaluated" ? Date.parse(slot.evaluation.pricedAt) : 0);
      }),
    );
  for (const group of groups) group.addresses.sort((a, b) => activity(b) - activity(a));
  const addressCount = groups.reduce((n, group) => n + group.addresses.length, 0);
  const showsSpeicherwert = slots !== null;

  return (
    <div className="ac-history">
      <div className="ac-search">
        <div>
          <label htmlFor="calculation-search">Adresse oder Berechnung suchen</label>
          <input
            id="calculation-search"
            type="search"
            className="ac-input"
            placeholder="Straße, Ort, PLZ oder Bezeichnung"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(20);
            }}
          />
        </div>
        <p role="status" className="ac-search-status">
          {addressCount} {addressCount === 1 ? "Adresse" : "Adressen"} · nach letzter Aktivität
        </p>
      </div>
      {showsSpeicherwert ? (
        <p className="ac-legend">
          <span><ProductLabel product="speichergrenze" /> {REPORT_KIND.speichergrenze}</span>
          <span><ProductLabel product="speicherwert" /> {REPORT_KIND.speicherwert}</span>
        </p>
      ) : null}
      {groups.length === 0 ? <p className="ac-inline-notice">Keine passenden Berechnungen gefunden. Ändern Sie den Suchbegriff.</p> : null}
      {groups.map((service) => (
        <section className="ac-service" key={service.productKey} aria-label={productLabel(service.productKey)}>
          {groups.length > 1 || service.productKey !== SPEICHER_GRENZE_PRODUCT_KEY ? (
            <h3 className="ac-service-heading">
              {productLabel(service.productKey)}
              <span>{service.addresses.length} {service.addresses.length === 1 ? "Adresse" : "Adressen"}</span>
            </h3>
          ) : null}
          {service.addresses.slice(0, visibleCount).map((address, index) => {
            const chronological = [...address.rows].sort(
              (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
            );
            const positionOf = new Map(chronological.map((row, i) => [row.id, i + 1]));
            const newestFirst = [...chronological].reverse();
            const evaluated = address.rows.filter((row) => slotOf(row).kind === "evaluated").length;
            return (
              <details className="ac-address" key={`${address.key}:${query}`} open={query.trim() ? true : index === 0}>
                <summary>
                  <span className="ac-toggle" aria-hidden="true" />
                  <strong className="ac-address-title">{address.label}</strong>
                  <span className="ac-address-meta">
                    {address.rows.length} {address.rows.length === 1 ? "Berechnung" : "Berechnungen"}
                    {showsSpeicherwert && evaluated > 0 ? ` · ${evaluated} mit SPEICHERWERT` : ""}
                    {` · zuletzt ${formatReportDate(new Date(activity(address)).toISOString())}`}
                  </span>
                </summary>
                <ol className="ac-calcs">
                  {newestFirst.map((row) => (
                    <CalculationCard
                      key={row.id}
                      row={row}
                      position={positionOf.get(row.id) ?? 0}
                      total={address.rows.length}
                      slot={slotOf(row)}
                    />
                  ))}
                </ol>
              </details>
            );
          })}
        </section>
      ))}
      {groups.some((group) => group.addresses.length > visibleCount) ? (
        <button type="button" className="ac-btn ac-more" onClick={() => setVisibleCount((n) => n + 20)}>
          Weitere Adressen anzeigen
        </button>
      ) : null}
    </div>
  );
}
