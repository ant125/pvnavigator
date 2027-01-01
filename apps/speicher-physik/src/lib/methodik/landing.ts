/**
 * Structure of the Methodik landing page: the five calculation steps shown in
 * the opening, and the short table-of-contents labels of the page sections.
 * Section ids are public anchors and must not change.
 */
import { SMART_METER_HOUSEHOLD_COUNT } from "@/lib/calculationProgress";
import { DC_FULL_CYCLES_PER_YEAR_MINIMUM } from "@/lib/speicherRecommendation";

import { getMethodikArticle } from "./catalog";
import {
  METHODIK_STORAGE_SCENARIOS,
  METHODIK_TIMESTEPS_PER_YEAR,
  METHODIK_WEATHER_YEARS,
  formatMethodikCountDe,
} from "./computeVolume";
import type { MethodikTocItem } from "./headings";

export type MethodikStepNumber = 1 | 2 | 3 | 4 | 5;

export type MethodikStepLink = { href: string; label: string };

export type MethodikStep = {
  step: MethodikStepNumber;
  title: string;
  /** First section of this page that explains the step. */
  sectionId: string;
  text: string;
  figure: { value: string; label: string };
  links: readonly MethodikStepLink[];
};

function articleLink(slug: string): MethodikStepLink {
  const article = getMethodikArticle(slug);
  if (!article) throw new Error(`Unknown Methodik article: ${slug}`);
  return { href: `/methodik/${article.slug}`, label: article.navTitle };
}

function referenzLink(anchor: string, label: string): MethodikStepLink {
  return { href: `/methodik/referenz#${anchor}`, label: `Referenz: ${label}` };
}

export const METHODIK_STEPS: readonly MethodikStep[] = [
  {
    step: 1,
    title: "Erzeugung und Verbrauch",
    sectionId: "historische-wetterdaten-statt-eines-pauschalen-jahresertrags",
    text: "PVGIS liefert den Erzeugungsverlauf für Standort und Dachflächen. Haushalt, Wärmepumpe und Elektroauto erhalten eigene Lastprofile.",
    figure: {
      value: String(METHODIK_WEATHER_YEARS),
      label: "historische Wetterjahre, 2006\u2060–\u20602020",
    },
    links: [
      articleLink("pv-erzeugung"),
      articleLink("haushaltslastprofil-h25"),
      articleLink("elektroauto-ladeprofil"),
    ],
  },
  {
    step: 2,
    title: "Simulation in 15-Minuten-Schritten",
    sectionId: "simulation-in-15-minuten-schritten",
    text: "Je Zeitschritt wird berechnet, was direkt genutzt, gespeichert, eingespeist oder aus Speicher und Netz bezogen wird.",
    figure: {
      value: formatMethodikCountDe(METHODIK_TIMESTEPS_PER_YEAR),
      label: "Zeitschritte pro Modelljahr",
    },
    links: [
      articleLink("physikalisches-speichermodell"),
      referenzLink("formeln", "Formeln"),
    ],
  },
  {
    step: 3,
    title: "Vergleich der Speichergrößen",
    sectionId: "vergleich-unterschiedlicher-speichergroessen",
    text: "Dieselbe Simulation läuft ohne Speicher und für jede nutzbare Kapazität von 3 bis 30 kWh.",
    figure: {
      value: String(METHODIK_STORAGE_SCENARIOS),
      label: "Speicherszenarien",
    },
    links: [referenzLink("kennzahlen", "Kennzahlen")],
  },
  {
    step: 4,
    title: "Speichergrenze und Anfangskapazität",
    sectionId: "technische-speichergrenze-und-empfohlene-anfangskapazitaet",
    text: "Die Speichergrenze ist die größte Kapazität, die das Auslastungskriterium erfüllt. Die Anfangskapazität rechnet eine Annahme zur Alterung und eine gewählte Notstromreserve ein.",
    figure: {
      value: `≥\u202f${DC_FULL_CYCLES_PER_YEAR_MINIMUM}`,
      label: "äquivalente DC-Vollzyklen pro Jahr (Orientierungswert)",
    },
    links: [
      articleLink("technische-speicherdimensionierung"),
      referenzLink("technische-speichergrenze", "Speichergrenze"),
      referenzLink("empfohlene-anfangskapazitaet", "Anfangskapazität"),
    ],
  },
  {
    step: 5,
    title: "Prüfung mit gemessenen Haushalten",
    sectionId: "robustheitsanalyse-mit-realen-haushaltsprofilen",
    text: "Gemessene Lastprofile ersetzen das Standardprofil. So zeigt sich, wie empfindlich das Ergebnis auf andere Verbrauchszeiten reagiert.",
    figure: {
      value: String(SMART_METER_HOUSEHOLD_COUNT),
      label: "reale Referenzhaushalte",
    },
    links: [referenzLink("robustheitsanalyse", "Robustheitsanalyse")],
  },
];

/** Page sections in reading order, with the step they belong to. */
export const METHODIK_LANDING_SECTIONS: readonly {
  id: string;
  tocTitle: string;
  step?: MethodikStepNumber;
}[] = [
  { id: "historische-wetterdaten-statt-eines-pauschalen-jahresertrags", tocTitle: "Wetterdaten", step: 1 },
  { id: "haushaltsverbrauch-waermepumpe-und-elektroauto", tocTitle: "Verbraucher", step: 1 },
  { id: "simulation-in-15-minuten-schritten", tocTitle: "15-Minuten-Schritte", step: 2 },
  { id: "physikalische-simulation-des-batteriespeichers", tocTitle: "Batteriemodell", step: 2 },
  { id: "pv-ueberschussladen-mit-bedarfsabsicherung", tocTitle: "PV-Überschussladen", step: 2 },
  { id: "vergleich-unterschiedlicher-speichergroessen", tocTitle: "Speichergrößen", step: 3 },
  { id: "technische-speichergrenze-und-empfohlene-anfangskapazitaet", tocTitle: "Speichergrenze", step: 4 },
  { id: "robustheitsanalyse-mit-realen-haushaltsprofilen", tocTitle: "Robustheit", step: 5 },
  { id: "umfang-einer-berechnung", tocTitle: "Rechenumfang" },
  { id: "transparenz-und-grenzen-des-modells", tocTitle: "Modellgrenzen" },
  { id: "dokumentierte-verfahren", tocTitle: "Dokumente" },
];

export const METHODIK_LANDING_TOC: readonly MethodikTocItem[] =
  METHODIK_LANDING_SECTIONS.map(({ id, tocTitle, step }) => ({
    id,
    title: tocTitle,
    level: 2,
    step,
  }));
