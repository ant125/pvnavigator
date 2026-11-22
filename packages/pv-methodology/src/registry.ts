import type { MethodologySource } from "./types";

/**
 * Single source of truth for every official engineering source cited by PVNAVIGATOR_.
 *
 * To register a new assumption:
 * 1. Add a source object below (or in a focused file that you re-export into this array).
 * 2. Reference the source `id` from docs / UI / future PDF — never paste raw URLs elsewhere.
 * 3. Only then wire the number into production physics / economics code.
 */
export const METHODOLOGY_SOURCES: readonly MethodologySource[] = [
  // ── Weather ──────────────────────────────────────────────────────────────
  {
    id: "pvgis-jrc",
    category: "weather",
    title: "PVGIS (Photovoltaic Geographical Information System)",
    organization: "European Commission – Joint Research Centre (JRC)",
    description:
      "Offizielle EU-JRC-Plattform für PV-Ertragsabschätzung. PVNAVIGATOR_ bezieht stündliche Erzeugungsserien über die PVGIS-API (seriescalc) und gleicht sie auf Europe/Berlin an.",
    url: "https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis_en",
    official: true,
    sourceType: "documentation",
    version: "PVGIS 5.2 API",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "pvgis-sarah2",
    category: "weather",
    title: "PVGIS-SARAH2 Solar Radiation Data",
    organization: "European Commission – Joint Research Centre (JRC) / CM SAF",
    description:
      "Satellitenbasierte Strahlungsdatenbank SARAH-2, in PVNAVIGATOR_ als raddatabase=PVGIS-SARAH2 für die Produktionsphysik verwendet.",
    url: "https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/general-information/geospatial-data-download/sarah-2-solar-radiation-data_en",
    official: true,
    sourceType: "dataset",
    version: "SARAH-2 (PVGIS)",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "weather-years-2006-2020",
    category: "weather",
    title: "15 Wetterjahre (2006–2020)",
    organization: "PVNAVIGATOR_ / PVGIS-SARAH2",
    description:
      "Die physikalische Mehrjahressimulation nutzt die historischen Wetterjahre 2006 bis 2020 inklusive. Jedes Jahr wird unabhängig simuliert; es gibt keine monatliche Mittelwertbildung über die Jahre.",
    url: "https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-5/pvgis-5-user-manual_en",
    official: true,
    sourceType: "methodology",
    version: "2006–2020",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "pvgis-sarah2-horizontal",
    category: "weather",
    title: "PVGIS-SARAH2 horizontale Strahlungskomponenten",
    organization: "European Commission – Joint Research Centre (JRC)",
    description:
      "Für das repräsentative Wetterjahr einer SPEICHERGRENZE-Berechnung wird eine zusätzliche seriescalc-Abfrage gestellt: raddatabase=PVGIS-SARAH2, angle=0, aspect=0, components=1, pvcalculation=0, ein Kalenderjahr. Sie liefert die horizontale Direkt-, Diffus- und reflektierte Bestrahlungsstärke sowie die Sonnenhöhe. Die Lufttemperatur T2m stammt aus der meteorologischen Datenbank, die PVGIS in derselben Antwort nennt; in der geprüften SARAH2-Antwort ist das ERA5. Windgeschwindigkeit und das Rekonstruktionsflag werden nur übernommen, wenn die Antwort sie enthält. Stunden mit Sonnenhöhe über 0° sind keine gemessene Sonnenscheindauer. Die Dachabfragen und die PV-Leistung bleiben unverändert.",
    url: "https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/using-pvgis-5/pvgis-5-user-manual_en",
    official: true,
    sourceType: "dataset",
    version: "PVGIS 5.2 / SARAH-2",
    addedAt: "2026-11-22",
    updatedAt: "2026-11-22",
  },

  // ── Load profiles ────────────────────────────────────────────────────────
  {
    id: "bdew-h25",
    category: "load_profiles",
    title: "BDEW Standardlastprofil H25",
    organization: "BDEW Bundesverband der Energie- und Wasserwirtschaft e.V.",
    description:
      "Aktualisiertes Haushalts-Standardlastprofil 2025. Neue SPEICHERGRENZE-Berechnungen verwenden H25 mit der saisonalen Dynamisierung (bdew-h25-dynamized-v1). Gespeicherte Berichte ohne Kennung und der explizite Vergleichspfad bleiben bei bdew-h25-undynamized.",
    url: "https://www.bdew.de/energie/standardlastprofile-strom/",
    official: true,
    sourceType: "documentation",
    version: "2025",
    addedAt: "2026-08-29",
    updatedAt: "2026-11-20",
  },
  {
    id: "bdew-h25-quarter-hour",
    category: "load_profiles",
    title: "BDEW H25 – 15-Minuten-Auflösung",
    organization: "BDEW Bundesverband der Energie- und Wasserwirtschaft e.V.",
    description:
      "Die offiziellen BDEW-2025-Profile liefern nativ 96 Viertelstundenwerte pro Typtag. Die Produktionsphysik verwendet diese 15-Minuten-Auflösung ohne Stundenaggregation der Last. Neue Berechnungen wenden danach die saisonale Dynamisierung an und normieren auf den eingegebenen Jahresverbrauch.",
    url: "https://www.bdew.de/energie/standardlastprofile-strom/",
    official: true,
    sourceType: "dataset",
    version: "H25 / 96 slots/day",
    addedAt: "2026-08-29",
    updatedAt: "2026-11-20",
  },
  {
    id: "bdew-h25-undynamized",
    category: "load_profiles",
    title: "BDEW H25 2025 ohne Dynamisierung",
    organization: "BDEW Bundesverband der Energie- und Wasserwirtschaft e.V.",
    description:
      "Frühere Haushaltsmethodik von SPEICHERGRENZE und Vergleichspfad. BDEW-Standardlastprofil H25 2025 ohne die saisonale Dynamisierungsfunktion aus der Anwendungshilfe „Hinweise zu den aktualisierten Standardlastprofilen Strom“ (17.03.2025), Abschnitt 2.1. Snapshot-Kennung: h25-undynamized. Eine fehlende Kennung bleibt diese Variante und wird nicht auf die dynamisierte Methode umgeschrieben.",
    url: "https://www.bdew.de/energie/standardlastprofile-strom/",
    official: true,
    sourceType: "methodology",
    version: "H25 2025, ohne Dynamisierung",
    addedAt: "2026-11-20",
    updatedAt: "2026-11-20",
  },
  {
    id: "bdew-h25-dynamized-v1",
    category: "load_profiles",
    title: "BDEW H25 2025 mit Dynamisierung",
    organization: "BDEW Bundesverband der Energie- und Wasserwirtschaft e.V.",
    description:
      "Produktive Haushaltsmethodik neuer SPEICHERGRENZE-Berechnungen. BDEW-Standardlastprofil H25 2025 mit der Dynamisierungsfunktion aus der Anwendungshilfe „Hinweise zu den aktualisierten Standardlastprofilen Strom“ (17.03.2025), Abschnitt 2.1. Die Dynamisierung ändert die zeitliche Verteilung, nicht die Jahressumme. Snapshot-Kennung: h25-dynamized-v1. Keine vollständige BDEW-Konformität: Feiertage werden nicht bundeslandspezifisch umgelegt, der 29. Februar entfällt, und jeder Modelltag hat 96 Intervalle.",
    url: "https://www.bdew.de/energie/standardlastprofile-strom/",
    official: true,
    sourceType: "methodology",
    version: "H25 2025, Dynamisierung v1",
    addedAt: "2026-11-20",
    updatedAt: "2026-11-21",
  },
  {
    id: "thermbuild-fordatis-486",
    category: "load_profiles",
    title: "ThermBuild TwinHouse Wärmepumpenmessungen",
    organization: "Fraunhofer IBP / Fordatis",
    description:
      "Gemessene 15-Minuten-Stromaufnahme von Luft/Wasser-Wärmepumpen aus der ThermBuild-Messkampagne (Fraunhofer IBP). PVNAVIGATOR_ verwendet das Profil als repräsentatives ingenieurtechnisches Referenzprofil und skaliert es gleichmäßig auf den angegebenen Jahresstromverbrauch der Wärmepumpe. Es handelt sich nicht um den Lastgang der Nutzer-Wärmepumpe. Der Haushaltsstrom bleibt BDEW H25.",
    url: "https://fordatis.fraunhofer.de/handle/fordatis/486",
    official: true,
    sourceType: "dataset",
    version: "Fordatis 486 / DOI 10.24406/fordatis/445",
    addedAt: "2026-08-31",
    updatedAt: "2026-08-31",
  },
  {
    id: "wpuq-wasserwasser-heatpump",
    category: "load_profiles",
    title: "WPuQ Wasser/Wasser-Wärmepumpenmessungen",
    organization: "Schlemminger et al., Scientific Data (2022)",
    description:
      "Gemessene 15-Minuten-Stromaufnahme von Wasser/Wasser-Wärmepumpen in bewohnten deutschen Einfamilienhäusern (WPuQ-Projekt, eigener HEATPUMP-Zähler, kaltes Nahwärmenetz). Das Profil ist als Wasser/Wasser-Referenzprofil für SPEICHERGRENZE vorgesehen und wird gleichmäßig auf den angegebenen Jahresstromverbrauch der Wärmepumpe skaliert. Es handelt sich nicht um den Lastgang der Nutzer-Wärmepumpe. Der Haushaltsstrom bleibt BDEW H25. Getrennt von der WPuQ-Haushalts-Robustheit (`wpuq-scientific-data`).",
    url: "https://www.nature.com/articles/s41597-022-01156-1",
    official: true,
    sourceType: "dataset",
    version: "Sci Data 9, 56 (2022) / 2019 HEATPUMP P_TOT",
    addedAt: "2026-09-02",
    updatedAt: "2026-09-02",
  },
  {
    id: "ev-v1-generated-load",
    category: "load_profiles",
    title: "EV v1 – generiertes Heimladeprofil",
    organization: "PVNAVIGATOR_",
    description:
      "SPEICHERGRENZE EV v1 erzeugt für jedes Wetterjahr ein deterministisches 15-Minuten-Heimladeprofil (35.040 Schritte). Es handelt sich um ein zustandsbehaftetes generiertes Lastprofil, nicht um ein gemessenes Template mit einheitlicher Jahresskalierung. Nur die Heimladung geht in die Haushaltslast; Arbeitsplatzladung erscheint nicht im Lastprofil.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-05",
  },
  {
    id: "ev-v1-annual-km-normalization",
    category: "load_profiles",
    title: "EV v1 – Jahreskilometer als Energiemenge",
    organization: "PVNAVIGATOR_",
    description:
      "Die eingegebene Jahresfahrleistung ist die maßgebliche Energiemenge. Typische WD-/SA-/SU-Tagesstrecken bestimmen nur die zeitliche Verteilung und werden je Zieljahr so skaliert, dass die Summe der modellierten Tageskilometer der Jahresfahrleistung entspricht. Ein fester 261/52/52-Referenzmix dient nur der Metadaten-Konsistenz, nicht als physikalischer Schwellenwert.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-05",
  },
  {
    id: "ev-v1-wd-sa-su-timing",
    category: "load_profiles",
    title: "EV v1 – WD/SA/SU-Zeitverhalten",
    organization: "PVNAVIGATOR_",
    description:
      "EV nutzt dieselbe kanonische Europe/Berlin-Tagesklassifikation wie das Haushalts-BDEW-Profil: Werktag (Montag–Freitag), Samstag, Sonntag. Feiertage werden nicht umbelegt. Der 29. Februar entfällt. Das EV-Profil wird für jedes Wetterjahr neu aus dessen Kalender erzeugt.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-05",
  },
  {
    id: "ev-v1-workplace-event-placement",
    category: "load_profiles",
    title: "EV v1 – deterministische Arbeitsplatz-Ladeereignisse",
    organization: "PVNAVIGATOR_",
    description:
      "Arbeitsplatzenergie wird nicht auf alle Werktage geglättet. Je Monat werden n Ladeereignisse auf die modellierten Montag–Freitag-Tage gesetzt: idx(k) = floor(((2k+1)·W)/(2n)). Keine Zufälligkeit, keine Wochentagspräferenz, keine Freitagsregel. Die Monatsenergie wird gleichmäßig auf die Ereignisse verteilt.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-05",
  },
  {
    id: "ev-v1-vehicle-energy-buffer",
    category: "load_profiles",
    title: "EV v1 – Fahrzeug-Energiepuffer",
    organization: "PVNAVIGATOR_",
    description:
      "Die nutzbare EV-Batterie ist ein interner Energiezustand 0 ≤ E_vehicle ≤ nutzbare Kapazität. Sie ist kein zweiter Heimspeicher in pv-core und kein V2H. Fahren, Arbeitsplatzladung und Heimladung ändern nur diesen Puffer. Nicht bedienbare Fahrenergie ist physikalische Unzulässigkeit, keine stillschweigende Kilometerkürzung.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-05",
  },
  {
    id: "ev-v1-cyclic-year-boundary",
    category: "load_profiles",
    title: "EV v1 – zyklische Jahresgrenze",
    organization: "PVNAVIGATOR_",
    description:
      "Das ausgewiesene EV-Jahr darf nicht von einem willkürlichen 1.-Januar-Ladezustand abhängen. Jedes Wetterjahr wird unabhängig per Wiederholungsjahr / Fixpunkt-Warm-up gelöst, bis E_end ≈ E_start. Der Startwert 0 der ersten verworfenen Passage ist nur ein numerischer Seed. Es gibt keinen Energieübertrag von 2006 nach 2007.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-05",
  },
  {
    id: "ev-v1-unmanaged-home-charging",
    category: "load_profiles",
    title: "EV v1 – ungesteuerte Heimladung in Nutzerfenstern",
    organization: "PVNAVIGATOR_",
    description:
      "Heimladung findet nur in den explizit angegebenen WD-/SA-/SU-Ladefenstern statt, ungesteuert und ohne PV-, Strahlungs-, Tarif- oder Heimspeicher-SOC-abhängige Dispatch-Logik. Jeder Tag hat ein begrenztes oder über Mitternacht reichendes Fenster. start = end ist ungültig und bedeutet nicht 24 Stunden. Es gibt keinen versteckten Ganztagszustand und keine Mitternachtskonvention für die Heimladung. Geladen wird nur innerhalb des Fensters, wenn der EV-Energiepuffer Energie benötigt.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-06",
  },
  {
    id: "ev-v1-consumption-as-charging-energy",
    category: "load_profiles",
    title: "EV v1 – kWh/100 km als Ladeenergie",
    organization: "PVNAVIGATOR_",
    description:
      "Der eingegebene Verbrauch in kWh/100 km ist die Ladeenergie des Modells. Fahrenergie = Jahreskilometer × Verbrauch / 100. Es wird kein zusätzlicher versteckter Ladeverlustfaktor auf Heim- oder Arbeitsplatzladung angewendet.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "EV v1",
    addedAt: "2026-09-05",
    updatedAt: "2026-09-05",
  },

  // ── Battery simulation (own methodology) ─────────────────────────────────
  {
    id: "sim-35040-steps",
    category: "battery_simulation",
    title: "35.040 Simulationsschritte pro Jahr",
    organization: "PVNAVIGATOR_",
    description:
      "Jedes modellierte Jahr besteht aus genau 35.040 Intervallen à 15 Minuten (Δt = 0,25 h). Die Batteriesimulation läuft auf diesem Raster, nicht auf Monatsmitteln.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "v1",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "sim-15-minute",
    category: "battery_simulation",
    title: "15-Minuten-Simulation",
    organization: "PVNAVIGATOR_",
    description:
      "PV-Erzeugung (stündlich von PVGIS, energieerhaltend auf 15 Minuten verteilt) und Haushaltslast (nativ 15 Minuten) werden in jedem Viertelstundenintervall mit dem Speicher abgeglichen.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "v1",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "sim-no-monthly-averaging",
    category: "battery_simulation",
    title: "Keine monatliche Mittelwertbildung",
    organization: "PVNAVIGATOR_",
    description:
      "Eigenverbrauch, Autarkie und Speicherflüsse entstehen aus der vollständigen Zeitschrittsimulation. Es werden keine typischen Monatstage oder monatlichen Durchschnittsprofile als Ersatz für die Jahresreihe verwendet.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "v1",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "sim-independent-weather-years",
    category: "battery_simulation",
    title: "Unabhängige Wetterjahre",
    organization: "PVNAVIGATOR_",
    description:
      "Jedes Wetterjahr 2006–2020 wird separat simuliert. Kennzahlen werden anschließend über die Jahre aggregiert; die Jahre werden nicht zu einem künstlichen Klimamitteljahr vermischt.",
    url: null,
    official: false,
    sourceType: "methodology",
    version: "v1",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },

  // ── Battery manufacturers ────────────────────────────────────────────────
  {
    id: "huawei-luna",
    category: "battery_manufacturers",
    title: "Huawei LUNA2000 Smart String ESS",
    organization: "Huawei Technologies",
    description:
      "Offizielle Herstellerseite zum residenzialen LUNA2000-Energiespeicher. Dient als dokumentierter Herstellerkontext, nicht als Produktempfehlung.",
    url: "https://solar.huawei.com/eu",
    official: true,
    sourceType: "manufacturer",
    version: null,
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "byd-battery-box",
    category: "battery_manufacturers",
    title: "BYD Battery-Box",
    organization: "BYD Company Ltd.",
    description:
      "Offizielle Produktseite der BYD Battery-Box (Premium HVS/HVM u. a.). Herstellerkontext für Speichersysteme, keine Empfehlung.",
    url: "https://www.bydbatterybox.com/",
    official: true,
    sourceType: "manufacturer",
    version: null,
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "tesla-powerwall",
    category: "battery_manufacturers",
    title: "Tesla Powerwall",
    organization: "Tesla, Inc.",
    description:
      "Offizielle Tesla-Produktseite Powerwall. Herstellerkontext für Heimspeicher, keine Empfehlung.",
    url: "https://www.tesla.com/powerwall",
    official: true,
    sourceType: "manufacturer",
    version: null,
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "sonnen-batterie-10-performance",
    category: "battery_manufacturers",
    title: "sonnenBatterie 10 performance",
    organization: "sonnen GmbH",
    description:
      "Offizielle Produktseite. Beispiel für herstellerspezifische Restkapazitäts- und Zyklenangaben im Kontext der planerischen Alterungsreserve.",
    url: "https://www.sonnen.de/stromspeicher/sonnenbatterie-10-performance",
    official: true,
    sourceType: "manufacturer",
    version: null,
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "enphase-iq-battery-5p-warranty",
    category: "battery_manufacturers",
    title: "Enphase IQ Battery 5P – Garantie (DE/AT)",
    organization: "Enphase Energy",
    description:
      "Offizielle Garantiedokumentation. Beispiel für abweichende Laufzeiten, Durchsatzbedingungen und Restkapazitätsschwellen.",
    url: "https://enphase.com/de-de/download/iq-battery-5p-de-de-austria-2024-10-25-warranty",
    official: true,
    sourceType: "warranty",
    version: "2024-10-25",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "tesla-powerwall-2-warranty-europe",
    category: "battery_manufacturers",
    title: "Tesla Powerwall 2 – European Warranty (historisch)",
    organization: "Tesla, Inc.",
    description:
      "Historisches, produkt- und dokumentenspezifisches Garantiebeispiel für europäische Powerwall-2-Installationen.",
    url: "https://www.tesla.com/sites/default/files/pdfs/powerwall/Powerwall_2_DC_Warranty_Europe_1-1_English.pdf",
    official: true,
    sourceType: "warranty",
    version: "1.1",
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },

  // ── Research ─────────────────────────────────────────────────────────────
  {
    id: "htw-berlin-unabhaengigkeitsrechner",
    category: "research",
    title: "HTW Berlin Unabhängigkeitsrechner",
    organization: "HTW Berlin – Hochschule für Technik und Wirtschaft Berlin",
    description:
      "Wissenschaftlicher Online-Rechner zu Autarkiegrad und Eigenverbrauchsanteil von PV-Batteriesystemen. Referenz zur Einordnung, kein Identitätsanspruch an unsere Simulation.",
    url: "https://solar.htw-berlin.de/rechner/unabhaengigkeitsrechner/",
    official: true,
    sourceType: "research",
    version: null,
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "fraunhofer-ise",
    category: "research",
    title: "Fraunhofer ISE",
    organization: "Fraunhofer-Institut für Solare Energiesysteme ISE",
    description:
      "Eines der weltweit größten Solarforschungsinstitute. Institutionelle Referenz für PV-, Speicher- und Systemforschung.",
    url: "https://www.ise.fraunhofer.de/",
    official: true,
    sourceType: "research",
    version: null,
    addedAt: "2026-08-29",
    updatedAt: "2026-08-29",
  },
  {
    id: "wpuq-scientific-data",
    category: "research",
    title: "WPuQ Smart-Meter-Datensatz",
    organization: "Schlemminger et al., Scientific Data (2022)",
    description:
      "Wissenschaftliche Publikation zu gemessenen Smart-Meter-Lastgängen deutscher Einfamilienhäuser. PVNAVIGATOR_ nutzt 27 vollständige NO_PV-Haushalte des Messjahres 2019 für die Robustheitsprüfung der Speicherempfehlung.",
    url: "https://www.nature.com/articles/s41597-022-01156-1",
    official: true,
    sourceType: "research",
    version: "Sci Data 9, 56 (2022)",
    addedAt: "2026-08-30",
    updatedAt: "2026-08-30",
  },

  // standards: intentionally empty until production logic cites VDI/DIN
  // economics: intentionally empty until tariff / cost assumptions are registered
] as const;

export function getMethodologySourceById(
  id: string,
): MethodologySource | undefined {
  return METHODOLOGY_SOURCES.find((s) => s.id === id);
}

export function getMethodologySourcesByCategory(
  category: MethodologySource["category"],
): MethodologySource[] {
  return METHODOLOGY_SOURCES.filter((s) => s.category === category);
}
