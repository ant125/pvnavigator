/**
 * Implementation roadmap of `/methodik/physikalisches-speichermodell`.
 *
 * The article is published section by section. Only sections with status
 * "veröffentlicht" exist on the page and in its table of contents; the others
 * are planning data and are never rendered (no empty sections, no anchors).
 * When a section is added, set its status here and add the section to
 * `_articles/physikalisches-speichermodell.tsx`; the article test compares
 * both.
 */

export type SpeichermodellSectionStatus = "veröffentlicht" | "geplant";

export type SpeichermodellSection = {
  number: string;
  /** Heading as rendered (`<h2>`), also the source of its anchor. */
  title: string;
  status: SpeichermodellSectionStatus;
};

export const SPEICHERMODELL_ROADMAP: readonly SpeichermodellSection[] = [
  { number: "01", title: "Modellbeschreibung", status: "veröffentlicht" },
  { number: "02", title: "Systemgrenzen und Energieflüsse", status: "veröffentlicht" },
  {
    number: "03",
    title: "Zeitliche Auflösung und Simulationszeitraum",
    status: "veröffentlicht",
  },
  { number: "04", title: "Ladezustand und nutzbare Speicherkapazität", status: "veröffentlicht" },
  { number: "05", title: "Lade- und Entladevorgänge", status: "veröffentlicht" },
  { number: "06", title: "Wirkungsgrade und Umwandlungsverluste", status: "veröffentlicht" },
  { number: "07", title: "Lade- und Entladeleistung", status: "veröffentlicht" },
  { number: "08", title: "Hilfsenergie und Systemverbrauch", status: "veröffentlicht" },
  { number: "09", title: "Selbstentladung", status: "veröffentlicht" },
  { number: "10", title: "Notstromreserve und Reservenerhaltung", status: "veröffentlicht" },
  { number: "11", title: "Energiebilanz", status: "veröffentlicht" },
  { number: "12", title: "Äquivalente DC-Vollzyklen", status: "veröffentlicht" },
  { number: "13", title: "Numerische Validierung", status: "veröffentlicht" },
  { number: "14", title: "Sensitivitätsanalyse", status: "veröffentlicht" },
  { number: "15", title: "Modellannahmen und Grenzen", status: "veröffentlicht" },
  { number: "16", title: "Wissenschaftliche Quellen", status: "veröffentlicht" },
] as const;
