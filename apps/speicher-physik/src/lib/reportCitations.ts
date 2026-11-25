/**
 * Visible citation marks. The number is the position in the report's
 * source list, which V3 builds in order of first appearance.
 * Internal registry ids stay inside the token and are never shown.
 */

const CITE_PATTERN = /«([^»]+)»/g;

export function cite(ids: readonly string[]): string {
  return `«${ids.join("|")}»`;
}

export type CitationPart =
  | { type: "text"; text: string }
  | { type: "cite"; ids: string[] };

export function splitCitations(text: string): CitationPart[] {
  const parts: CitationPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(CITE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      parts.push({ type: "text", text: text.slice(cursor, index) });
    }
    parts.push({
      type: "cite",
      ids: match[1].split("|").filter((id) => id.length > 0),
    });
    cursor = index + match[0].length;
  }
  if (cursor < text.length) {
    parts.push({ type: "text", text: text.slice(cursor) });
  }
  return parts;
}

export function citationNumbersOf(
  sources: readonly { id: string }[],
): Record<string, number> {
  return Object.fromEntries(sources.map((source, index) => [source.id, index + 1]));
}

export function reportSourceAnchor(id: string): string {
  return `quelle-${id}`;
}
