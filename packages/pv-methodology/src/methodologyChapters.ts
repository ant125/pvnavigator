/**
 * Methodik chapters for the public documentation page and the future PDF appendix.
 *
 * Engineering copy only. Official URLs stay in the registry.
 * Do not put website chrome, navigation hints, or "click here" phrasing here.
 */

export const METHODOLOGY_PAGE_TITLE = "Methodik";

export const METHODOLOGY_PAGE_SUBTITLE =
  "Wie PVNAVIGATOR_ rechnet und auf welchen wissenschaftlichen Grundlagen die Berechnung basiert.";

export const METHODOLOGY_SECTION_TITLE = "Methodik";

export const QUELLEN_SECTION_TITLE = "Quellen";

export const QUELLEN_SECTION_INTRO =
  "Die folgenden Quellen sind die dokumentierte Grundlage der Berechnung. Offizielle Nachweise stammen ausschließlich aus diesem Verzeichnis.";

export type MethodologyTable = {
  caption: string;
  columns: readonly string[];
  rows: readonly (readonly string[])[];
  /** When set, the first column is a row header. */
  rowHeaders?: boolean;
};

export type MethodologyCallout = {
  title: string;
  body: string;
};

export type MethodologyChapter = {
  id: string;
  number: number;
  title: string;
  paragraphs: readonly string[];
  bullets?: readonly string[];
  tables?: readonly MethodologyTable[];
  callouts?: readonly MethodologyCallout[];
  notes?: readonly string[];
  /** Optional figure key rendered by the documentation page. */
  figure?: "simulation" | "pv-expansion" | "validation";
};

export const METHODOLOGY_CHAPTERS: readonly MethodologyChapter[] = [
  {
    id: "15-minuten-simulation",
    number: 1,
    title: "15-Minuten-Simulation",
    figure: "simulation",
    paragraphs: [
      "PVNAVIGATOR_ berechnet PV-Erzeugung, Haushaltsverbrauch und Batteriespeicher als physikalische Zeitschrittsimulation. Die Kennzahlen entstehen aus dieser Jahresreihe, nicht aus typischen Monatstagen oder gemittelten Lastgängen.",
      "Jedes modellierte Jahr besteht aus 35.040 Intervallen von je 15 Minuten. Die Rechnung verwendet 15 unabhängige Wetterjahre. Jedes Wetterjahr wird vollständig und getrennt simuliert. Es findet keine monatliche Mittelwertbildung statt.",
      "Die Batterie wird in jedem Viertelstundenintervall physikalisch bilanziert: Ladung, Entladung, Verluste und Ladezustand.",
      "Ein Stundenmodell mittelt Erzeugung und Verbrauch innerhalb der Stunde. Kurze Überschüsse und Defizite, die für die Batterie entscheidend sind, gehen dabei verloren. In 15-Minuten-Schritten bleibt sichtbar, wann der Speicher tatsächlich laden oder entladen kann. Das ergibt ein realistischeres Speichermodell als eine stündliche Rechnung.",
    ],
    tables: [
      {
        caption: "Simulationsraster",
        columns: ["Größe", "Wert"],
        rowHeaders: true,
        rows: [
          ["Zeitschritt", "15 Minuten (Δt = 0,25 h)"],
          ["Simulationsschritte je Jahr", "35.040"],
          ["Wetterjahre", "15, jeweils unabhängig"],
          ["Mittelung", "keine monatliche Mittelwertbildung"],
          ["Speicher", "physikalische Zeitschrittsimulation"],
        ],
      },
    ],
  },
  {
    id: "pv-erzeugung",
    number: 2,
    title: "PV-Erzeugung",
    figure: "pv-expansion",
    paragraphs: [
      "Die PV-Erzeugung stammt aus PVGIS der Europäischen Kommission (Joint Research Centre). Als Strahlungsdatenbank dient SARAH2.",
      "Die Berechnung berücksichtigt Standort und Dachgeometrie, also Neigung und Ausrichtung. Bei mehreren Dachflächen wird jede Fläche getrennt berechnet. Es wird kein künstlich geglätteter Erzeugungsverlauf verwendet.",
      "Die Simulation umfasst 15 historische Wetterjahre. Jedes Jahr bleibt ein eigenes Wetterjahr und wird nicht zu einem Klimamitteljahr vermischt.",
      "PVGIS liefert stündliche Energiewerte. Diese werden konservativ auf 15-Minuten-Simulationsschritte verteilt, sodass die Jahresenergie erhalten bleibt. Es wird keine 15-Minuten-PVGIS-Schnittstelle verwendet.",
    ],
    bullets: [
      "Datenquelle: PVGIS (EU Joint Research Centre)",
      "Strahlungsdatenbank: SARAH2",
      "Dachgeometrie: Neigung und Ausrichtung je Dachfläche",
      "15 Wetterjahre, jeweils unabhängig",
      "keine künstliche Glättung der Erzeugung",
    ],
  },
  {
    id: "haushaltsverbrauch",
    number: 3,
    title: "Haushaltsverbrauch",
    paragraphs: [
      "Für den zeitlichen Verlauf des Haushaltsverbrauchs verwende ich das BDEW-Standardlastprofil H25. Es ist ein standardisiertes Profil aus Bilanzierungsdaten, kein gemessener Lastgang des einzelnen Haushalts.",
      "Die Simulation rechnet in 15-Minuten-Schritten, weil die BDEW-Profile diese Auflösung liefern und weil kürzere Überschüsse und Defizite für die Batterie sichtbar bleiben. PVGIS bleibt stündlich und wird energieerhaltend auf dieselben Schritte verteilt.",
      "Ich wende die saisonale Dynamisierung aus der BDEW-Anwendungshilfe vom 17.03.2025 an. Sie verändert die Verteilung über das Jahr: im Sommer liegt weniger Haushaltslast, im Winter mehr. Wärmepumpe, Elektroauto und PV-Erzeugung bleiben davon unberührt.",
      "Nach der Dynamisierung normiere ich die Haushaltsreihe einmal auf den angegebenen Jahresverbrauch. Bei 5.000 kWh ergeben alle 35.040 Intervalle zusammen 5.000 kWh. Die Dynamisierung ändert den Zeitpunkt, nicht die Jahressumme.",
      "Ein Standardprofil trifft den einzelnen Haushalt nicht. Zusätzlich folgt das Modelljahr nicht dem vollständigen BDEW-Kalender: Werktagsfeiertage bleiben Werktage, der 29. Februar entfällt, und jeder Modelltag hat 96 Intervalle. Ich beanspruche damit keine vollständige Übereinstimmung mit der Anwendungshilfe.",
    ],
  },
  {
    id: "validierung",
    number: 4,
    title: "Validierung mit realen Smart-Meter-Daten",
    figure: "validation",
    paragraphs: [
      "Die Produktionsberechnung verwendet das BDEW-Profil H25 mit saisonaler Dynamisierung. BDEW wurde nicht ersetzt.",
      "Die Vergleichskennwerte in der Tabelle wurden mit dem H25-Profil ohne saisonale Dynamisierung ermittelt. Sie werden nicht nachträglich als Ergebnis der dynamisierten Methode ausgegeben.",
      "Unabhängig davon wurde das technische Modell anhand des wissenschaftlichen Smart-Meter-Datensatzes WPuQ geprüft. Untersucht wurde, wie robust die Berechnung bleibt, wenn das offizielle BDEW-Profil durch gemessene Haushaltslastgänge ersetzt wird.",
      "Die Vergleichskennwerte gelten für ein festes Szenario: identische PV-Anlage, identisches Batteriemodell, identischer Jahresverbrauch. Variiert wurde ausschließlich die Form des Lastgangs.",
    ],
    tables: [
      {
        caption: "Validierungsaufbau",
        columns: ["Randbedingung", "Festlegung"],
        rowHeaders: true,
        rows: [
          ["Haushalte", "27 vollständige deutsche Einfamilienhäuser"],
          ["Messjahr", "vollständiges Kalenderjahr 2019"],
          ["Messung", "15-Minuten-Smart-Meter"],
          ["PV am Zähler", "keine"],
          ["PV-Anlage in der Simulation", "identisch"],
          ["Batteriemodell", "identisch"],
          ["Jahresverbrauch", "identisch"],
          ["Variiert", "nur die Form des Haushaltslastgangs"],
        ],
      },
      {
        caption: "Kennwerte der Validierung bei technischer Speichergröße 10 kWh",
        columns: ["Kennwert", "BDEW H25", "Vergleich mit 27 realen Haushalten"],
        rowHeaders: true,
        rows: [
          [
            "Technische Speichergröße",
            "10 kWh",
            "Bei der Mehrheit der Haushalte ebenfalls 10 kWh",
          ],
          [
            "Eigenverbrauchsquote",
            "41,8 %",
            "Typischer Bereich der realen Haushalte",
          ],
          [
            "Autarkie",
            "86,1 %",
            "Typischer Bereich der realen Haushalte",
          ],
        ],
      },
    ],
    callouts: [
      {
        title: "Technische Folgerung",
        body: "Die Untersuchung zeigte, dass die empfohlene technische Speichergröße gegenüber unterschiedlichen realen Verbrauchsprofilen weitgehend robust bleibt. Eigenverbrauch und Autarkie reagieren dagegen deutlich stärker auf das individuelle Nutzungsverhalten.",
      },
    ],
    notes: [
      "Diese Validierung beruht auf einer wissenschaftlichen Kohorte (WPuQ) und ist nicht als Abbildung jedes Haushalts in Deutschland gedacht.",
    ],
  },
  {
    id: "batteriespeicher",
    number: 5,
    title: "Batteriespeicher",
    paragraphs: [
      "Die Simulation rechnet mit der nutzbaren Speicherkapazität, also mit dem vom Hersteller ausgewiesenen nutzbaren Energieinhalt. Nominale Herstellerkapazität und nutzbare Kapazität werden nicht ineinander umgerechnet.",
      "Die technische Speichergrenze ist die größte untersuchte nutzbare Kapazität, die im Mittel der 15 Wetterjahre mindestens 250 äquivalente DC-Vollzyklen erreicht. Die DC-Entladung ist die AC-Abgabe zuzüglich des Verlusts der Stufe Speicher zu AC. 250 Zyklen sind eine Orientierung für eine gute Auslastung, keine gesetzliche Grenze.",
      "Die empfohlene Anfangskapazität ist die nutzbare Kaufkapazität. Sie wird so aufgerundet, dass bei einer Planungsannahme von 80 % Restkapazität nach 10 Jahren die technische Speichergrenze noch getragen wird. Das ist keine individuelle Degradationsprognose und keine Herstellergarantie.",
      "Eigenverbrauch, Netzbezug, Autarkie und die Speicherflüsse beschreiben den neuen Speicher mit dieser Anfangskapazität. Sie sind das Mittel der 15 Wetterjahre. Ein einzelnes Wetterjahr im Tages- oder Jahresprofil ist das repräsentative Klimajahr und kein Batterie-Betriebsjahr.",
    ],
    callouts: [
      {
        title: "Planungshinweis",
        body: "Die technische Speichergrenze und die empfohlene Anfangskapazität sind zwei nutzbare Kapazitäten. Die erste folgt dem Auslastungskriterium, die zweite der Planungsannahme von 80 % nach 10 Jahren.",
      },
    ],
  },
  {
    id: "waermepumpe",
    number: 6,
    title: "Wärmepumpe",
    paragraphs: [
      "Für Luft/Wasser-Wärmepumpen verwendet die Simulation gemessene elektrische Lastprofile in 15-Minuten-Auflösung. Die Profile stammen aus der ThermBuild-Messkampagne (Fraunhofer).",
      "Für Wasser/Wasser-Wärmepumpen verwendet die Simulation ein gemessenes elektrisches Referenzprofil aus dem WPuQ-Projekt. Das Profil liegt in 15-Minuten-Auflösung vor und stammt von bewohnten Einfamilienhäusern mit einem eigenen Wärmepumpenzähler.",
      "Die Simulation verwendet ein gemessenes Referenzprofil. Ihr angegebener Jahresstromverbrauch bestimmt die Energiemenge. Das Referenzprofil bestimmt deren zeitliche Verteilung über das Jahr.",
      "Das Referenzprofil wird gleichmäßig auf den angegebenen Jahresstromverbrauch skaliert: die zeitliche Struktur bleibt erhalten, die Amplitude folgt dem eingegebenen Jahreswert.",
      "Der Haushaltsstrom bleibt unabhängig von der Wärmepumpe BDEW H25.",
    ],
    bullets: [
      "Technologie: Luft/Wasser oder Wasser/Wasser",
      "Datengrundlage Luft/Wasser: ThermBuild-Messkampagne (Fraunhofer)",
      "Datengrundlage Wasser/Wasser: gemessene elektrische Profile bewohnter Einfamilienhäuser (WPuQ)",
      "Auflösung: elektrisches Lastprofil, 15 Minuten",
      "Jahresstromverbrauch: Energiemenge (wie viel)",
      "Referenzprofil: zeitliche Verteilung über das Jahr (wann)",
    ],
    notes: [
      "Die offiziellen Quellen der ThermBuild- und WPuQ-Wärmepumpenmessungen sind im Abschnitt Quellen verzeichnet.",
    ],
  },
];
