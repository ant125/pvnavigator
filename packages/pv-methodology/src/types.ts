/**
 * Central Methodik & Quellen registry types.
 *
 * Every engineering assumption used in production must eventually reference
 * a registered source here. See docs/ARCHITECTURE.md (Engineering Rule).
 */

export type MethodologyCategoryId =
  | "weather"
  | "load_profiles"
  | "battery_simulation"
  | "battery_manufacturers"
  | "research"
  | "standards"
  | "economics";

export type MethodologySourceType =
  | "api"
  | "dataset"
  | "documentation"
  | "manufacturer"
  | "research"
  | "standard"
  | "methodology"
  | "warranty";

/**
 * Optional verified deep links beyond the primary `url`.
 * Only register links that have been checked against the official publisher.
 */
export type MethodologyRelevantPageLink = {
  url: string;
  /** Printed page number(s) as cited in the document (e.g. "49", "30–31"). */
  printPage?: string;
  /**
   * 1-based PDF viewer page for `#page=N`.
   * Set only when verified; may differ from the printed page number.
   */
  pdfPage?: number;
  /**
   * Required explanation when print page and PDF viewer page differ,
   * or when the locator is a section rather than a page.
   */
  pageNote?: string;
};

/** A further verified deep link, selectable by `id` where a document cites it. */
export type MethodologyNamedPageLink = MethodologyRelevantPageLink & {
  /** Stable id (kebab-case), unique within the source. */
  id: string;
  /** Short German locator used as link label, e.g. "S. 28" or "Kap. 2.1". */
  label: string;
};

export type MethodologyResourceLinks = {
  /** Full-text PDF from the official publisher, when available. */
  pdf?: string;
  /** Deep link to the cited page or section. */
  relevantPage?: MethodologyRelevantPageLink;
  /**
   * Further verified deep links of the same document. Shown only where a
   * bibliography entry selects them by `id`; `relevantPage` stays the
   * default link of every existing entry.
   */
  relevantPages?: readonly MethodologyNamedPageLink[];
  /** DOI without URL scheme, e.g. 10.1038/…. */
  doi?: string;
  /** Dataset landing page or DOI URL. */
  datasetUrl?: string;
};

export type MethodologySource = {
  /** Stable unique id (kebab-case). */
  id: string;
  category: MethodologyCategoryId;
  title: string;
  organization: string;
  description: string;
  /** Official public URL, or null for internal methodology notes. */
  url: string | null;
  /** True when the URL points to an official publisher / manufacturer page. */
  official: boolean;
  sourceType: MethodologySourceType;
  /** Human-readable version or edition label when known. */
  version: string | null;
  /** Optional verified PDF / page / DOI / dataset links. */
  links?: MethodologyResourceLinks;
  /** ISO date when the entry was first registered (YYYY-MM-DD). */
  addedAt: string;
  /** ISO date when the entry was last reviewed or updated (YYYY-MM-DD). */
  updatedAt: string;
};

export type MethodologyCategory = {
  id: MethodologyCategoryId;
  title: string;
  /** Short German section intro for website / PDF. */
  description: string;
};

/**
 * Flat, PDF-oriented projection of the registry.
 * Future PDF reports must consume this helper — never duplicate source lists.
 */
export type MethodologySourcePdfEntry = {
  id: string;
  categoryId: MethodologyCategoryId;
  categoryTitle: string;
  title: string;
  organization: string;
  description: string;
  url: string | null;
  official: boolean;
  sourceType: MethodologySourceType;
  version: string | null;
  links?: MethodologyResourceLinks;
  addedAt: string;
  updatedAt: string;
};
