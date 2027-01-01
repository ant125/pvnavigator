/**
 * Public Methodik documentation catalog.
 * Adding an article later should only require a catalog entry and a page body.
 */

export type MethodikStatus = "aktuell" | "entwurf" | "ersetzt";

export type MethodikGroupId =
  | "load"
  | "weather"
  | "storage-model"
  | "simulation"
  | "site"
  | "economics";

export type MethodikGroup = {
  id: MethodikGroupId;
  title: string;
  order: number;
};

export type MethodikArticleMeta = {
  slug: string;
  title: string;
  navTitle: string;
  summary: string;
  version: string;
  publishedAt: string;
  updatedAt: string;
  status: MethodikStatus;
  groupId: MethodikGroupId;
};

export const METHODIK_GROUPS: readonly MethodikGroup[] = [
  { id: "load", title: "Lastprofile", order: 1 },
  { id: "weather", title: "Wetter und PV-Erzeugung", order: 2 },
  { id: "storage-model", title: "Speichermodell und Dimensionierung", order: 3 },
  { id: "simulation", title: "Speichersimulation", order: 4 },
  { id: "site", title: "Standort und Dach", order: 5 },
  { id: "economics", title: "Wirtschaftlichkeit", order: 6 },
] as const;

export const METHODIK_ARTICLES: readonly MethodikArticleMeta[] = [
  {
    slug: "haushaltslastprofil-h25",
    title: "Haushaltslastprofil H25",
    navTitle: "Haushaltslastprofil H25",
    summary:
      "BDEW H25 in 15-Minuten-Schritten, mit saisonaler Dynamisierung und Normierung auf den angegebenen Jahresverbrauch.",
    version: "1.0",
    publishedAt: "2026-11-21",
    updatedAt: "2026-11-21",
    status: "aktuell",
    groupId: "load",
  },
  {
    slug: "elektroauto-ladeprofil",
    title: "Elektroauto-Ladeprofil (EV v1)",
    navTitle: "Elektroauto-Ladeprofil",
    summary:
      "Individuelles 15-Minuten-Heimladeprofil aus Fahrleistung, Fahrverhalten, Ladefenstern, Arbeitsplatzladung und Fahrzeugbatterie.",
    version: "1.0",
    publishedAt: "2026-09-01",
    updatedAt: "2026-09-01",
    status: "aktuell",
    groupId: "load",
  },
  {
    slug: "pv-erzeugung",
    title: "PV-Erzeugung und Wetterdaten",
    navTitle: "PV-Erzeugung und Wetterdaten",
    summary:
      "Wissenschaftliche Datengrundlage, zeitliche Aufbereitung und Verwendung historischer PVGIS-Erzeugungszeitreihen in der physikalischen Speichersimulation.",
    version: "1.0",
    publishedAt: "2026-12-06",
    updatedAt: "2026-12-06",
    status: "aktuell",
    groupId: "weather",
  },
  {
    slug: "physikalisches-speichermodell",
    title: "Physikalisches Speichermodell",
    navTitle: "Physikalisches Speichermodell",
    summary:
      "Zeitaufgelöste Simulation von Batteriespeichern in PV-Haushaltssystemen unter Berücksichtigung von Energieflüssen, Umwandlungsverlusten, Leistungsgrenzen und Betriebsstrategien.",
    version: "1.4",
    publishedAt: "2026-12-27",
    updatedAt: "2026-12-27",
    status: "aktuell",
    groupId: "storage-model",
  },
  {
    slug: "technische-speicherdimensionierung",
    title: "Technische Speicherdimensionierung",
    navTitle: "Technische Speicherdimensionierung",
    summary:
      "Methodische Bestimmung der technischen Speichergrenze und der empfohlenen nutzbaren Anfangskapazität von PV-Batteriespeichern anhand zeitaufgelöster energetischer Simulationen.",
    version: "1.0",
    publishedAt: "2027-01-01",
    updatedAt: "2027-01-01",
    status: "aktuell",
    groupId: "storage-model",
  },
] as const;

export const METHODIK_STATUS_LABEL: Record<MethodikStatus, string> = {
  aktuell: "Aktuell",
  entwurf: "Entwurf",
  ersetzt: "Ersetzt",
};

export function getMethodikArticle(slug: string): MethodikArticleMeta | undefined {
  return METHODIK_ARTICLES.find((article) => article.slug === slug);
}

export function getMethodikArticlesByGroup(): {
  group: MethodikGroup;
  articles: MethodikArticleMeta[];
}[] {
  return METHODIK_GROUPS.map((group) => ({
    group,
    articles: METHODIK_ARTICLES.filter((article) => article.groupId === group.id),
  })).filter((entry) => entry.articles.length > 0);
}

export function formatMethodikMonthYear(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  return new Intl.DateTimeFormat("de-DE", {
    month: "long",
    year: "numeric",
  }).format(date);
}
