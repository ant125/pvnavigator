"use client";

import { useState } from "react";

import { formatReportDate, formatReportTime, tariffLine, type FinancialSlot } from "@/lib/accountReports";
import {
  calculationFacts,
  calculationResultHref,
  equipmentName,
  groupCalculations,
  productLabel,
  roofLabel,
  roofOrientation,
  roofSurfaces,
  SPEICHER_GRENZE_PRODUCT_KEY,
  type CalculationListRow,
} from "@/lib/calculationsList";
import { OPEN_REPORT_LABEL, type Product } from "./AccountUi";

export function CalculationsEmptyState({ calculateUrl }: { calculateUrl: string }) {
  return (
    <div className="ac-panel ac-empty">
      <p className="ac-empty-title">Noch keine Berechnungen vorhanden.</p>
      <p>Starten Sie Ihre erste Speicheranalyse. Abgeschlossene Berechnungen finden Sie anschließend hier.</p>
      <a href={calculateUrl} className="ac-btn ac-btn--sg is-solid">
        Erste Berechnung starten <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}

/** German copy of the states without a financial report (one place for review). */
export const FINANCIAL_SLOT_TEXT = {
  recalculation:
    "Für SPEICHERWERT ist eine Neuberechnung nötig: Bericht öffnen, „Eingaben bearbeiten“ wählen und neu berechnen.",
  invalid: "Für SPEICHERWERT nicht verwendbar. Bitte berechnen Sie die Anlage neu.",
  checkFailed: "Ob SPEICHERWERT möglich ist, lässt sich gerade nicht prüfen. Bitte laden Sie die Seite später erneut.",
  listFailed:
    "Gespeicherte SPEICHERWERT-Bewertungen konnten gerade nicht geladen werden. Bitte laden Sie die Seite später erneut.",
} as const;

function OpenReportLink({ product, href, context }: { product: Product; href: string; context: string }) {
  return (
    <a
      href={href}
      className="ac-open"
      data-opens={product}
      aria-label={`${OPEN_REPORT_LABEL[product]}: ${context}`}
    >
      <span>{OPEN_REPORT_LABEL[product]}</span>
      <span className="ac-arrow" aria-hidden="true">→</span>
    </a>
  );
}

function FinancialReport({ slot, context }: { slot: FinancialSlot; context: string }) {
  switch (slot.kind) {
    // `list-failed` is said once above the list, not on every entry.
    case "off":
    case "list-failed":
      return null;
    case "evaluated": {
      const { evaluation } = slot;
      const tariff = tariffLine(evaluation);
      const day = formatReportDate(evaluation.pricedAt);
      return (
        <div data-state={slot.kind}>
          <OpenReportLink product="speicherwert" href={slot.href} context={context} />
          <p className="ac-entry-note">
            {tariff ? <span>{tariff}</span> : null}
            <span>
              {evaluation.evaluationCount > 1
                ? `Neueste von ${evaluation.evaluationCount} Bewertungen, ${day}`
                : `Bewertet am ${day}`}
            </span>
          </p>
        </div>
      );
    }
    case "eligible":
      return (
        <div data-state={slot.kind}>
          <a href={slot.href} className="ac-start" aria-label={`Speicherwert berechnen: ${context}`}>
            Speicherwert berechnen
          </a>
        </div>
      );
    case "recalculation-required":
      return (
        <p className="ac-entry-note" data-state={slot.kind} data-tone="attention" data-reason={slot.reason}>
          {FINANCIAL_SLOT_TEXT.recalculation}
        </p>
      );
    case "invalid":
      return <p className="ac-entry-note" data-state={slot.kind} data-tone="attention">{FINANCIAL_SLOT_TEXT.invalid}</p>;
    case "check-failed":
      return <p className="ac-entry-note" data-state={slot.kind} data-tone="temporary">{FINANCIAL_SLOT_TEXT.checkFailed}</p>;
  }
}

/** A name the user gave; the automatic names repeat the address or the product. */
function customName(row: CalculationListRow): string | null {
  const name = row.name?.trim();
  if (!name || name === row.summary_address?.trim()) return null;
  return name.toLowerCase() === productLabel(row.product_key).toLowerCase() ? null : name;
}

/** Output and orientation per roof. The output of a single roof is the total above. */
function RoofLine({ row }: { row: CalculationListRow }) {
  const roofs = roofSurfaces(row);
  if (!roofs) return null;
  return (
    <ul className="ac-roofs" aria-label="Dachflächen">
      {roofs.length === 1 ? (
        <li><b>Ausrichtung</b> {roofOrientation(roofs[0])}</li>
      ) : (
        roofs.map((roof, index) => (
          <li key={index}><b>Dach {index + 1}</b> {roofLabel(roof)}</li>
        ))
      )}
    </ul>
  );
}

/** One source calculation: when, which configuration, and its reports. */
function CalculationEntry({ row, slot, address }: { row: CalculationListRow; slot: FinancialSlot; address: string }) {
  const href = calculationResultHref(row);
  const name = customName(row);
  const facts = calculationFacts(row);
  const day = formatReportDate(row.created_at);
  const time = formatReportTime(row.created_at);
  const context = `${address}, Berechnung vom ${day}, ${time} Uhr`;
  return (
    <li className="ac-entry" data-calculation-id={row.id}>
      <h4 className="ac-entry-date">
        <span className="hub-sr">Berechnung vom </span>
        <time dateTime={row.created_at}>
          <b>{day}</b> <span>{time} Uhr</span>
        </time>
      </h4>
      <div className="ac-entry-config">
        {name && name !== address ? <p className="ac-entry-name">{name}</p> : null}
        {facts.length ? (
          <dl className="ac-specs">
            {facts.map((fact) => (
              <div key={fact.label} data-fact={fact.label}>
                <dt>{fact.label}</dt>
                <dd>
                  {fact.value}
                  {fact.detail ? <span>{fact.detail}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <RoofLine row={row} />
      </div>
      <div className="ac-entry-reports">
        {href ? (
          <OpenReportLink product="speichergrenze" href={href} context={context} />
        ) : (
          <p className="ac-entry-note">{productLabel(row.product_key)}: Berichtzugriff noch nicht verfügbar.</p>
        )}
        <FinancialReport slot={slot} context={context} />
      </div>
    </li>
  );
}

const OFF: FinancialSlot = { kind: "off" };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * All calculations, grouped by address and searchable; one entry per source
 * calculation, newest first. `slots`: the financial-report state per
 * calculation id (decided on the server); null when SPEICHERWERT is not shown
 * in the account.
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
    [equipmentName(row), slotOf(row).kind === "evaluated" ? "SPEICHERWERT" : null].filter(Boolean).join(" "),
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
  const addresses = groups.flatMap((group) => group.addresses);
  const calculationCount = addresses.reduce((n, address) => n + address.rows.length, 0);
  const listFailed = Object.values(slots ?? {}).some((slot) => slot.kind === "list-failed");

  return (
    <div className="ac-history">
      <div className="ac-toolbar">
        <label htmlFor="calculation-search" className="hub-sr">Adresse oder Berechnung suchen</label>
        <input
          id="calculation-search"
          type="search"
          className="ac-input"
          placeholder="Adresse oder Berechnung suchen"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(20);
          }}
        />
        <p role="status">
          {count(addresses.length, "Adresse", "Adressen")} · {count(calculationCount, "Berechnung", "Berechnungen")}
        </p>
      </div>
      {listFailed ? (
        <p role="status" className="ac-notice" data-state="list-failed">{FINANCIAL_SLOT_TEXT.listFailed}</p>
      ) : null}
      {groups.length === 0 ? (
        <p className="ac-notice">Keine passenden Berechnungen gefunden. Ändern Sie den Suchbegriff.</p>
      ) : null}
      {groups.map((service) => (
        <section className="ac-service" key={service.productKey} aria-label={productLabel(service.productKey)}>
          {groups.length > 1 ? <h2 className="ac-service-heading">{productLabel(service.productKey)}</h2> : null}
          {service.addresses.slice(0, visibleCount).map((address) => (
            <details className="ac-address" key={`${address.key}:${query}`} open>
              <summary>
                <h3>{address.label}</h3>
                <span className="ac-address-count">{count(address.rows.length, "Berechnung", "Berechnungen")}</span>
                <span className="ac-toggle" aria-hidden="true" />
              </summary>
              <ol className="ac-entries">
                {[...address.rows]
                  .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
                  .map((row) => (
                    <CalculationEntry key={row.id} row={row} slot={slotOf(row)} address={address.label} />
                  ))}
              </ol>
            </details>
          ))}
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
