export type ReferenzGlossarySeeLink = {
  href: string;
  label: string;
};

export type ReferenzGlossaryCite = {
  n: number | readonly number[];
  citeId: string;
  note?: string;
};

export type ReferenzGlossaryTerm = {
  id: string;
  letter: string;
  title: string;
  paragraphs: readonly string[];
  see?: readonly ReferenzGlossarySeeLink[];
  cites?: readonly ReferenzGlossaryCite[];
};

export const REFERENZ_GLOSSARY_LETTERS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "U",
  "V",
  "W",
  "X",
  "Y",
  "Z",
] as const;

export const REFERENZ_GLOSSARY_TERMS: readonly ReferenzGlossaryTerm[] = [
  {
    id: "fb-ac",
    letter: "A",
    title: "AC – Alternating Current",
    paragraphs: [
      "Wechselstrom.",
      "Die elektrische Energieversorgung der betrachteten Verbraucher und der Energieaustausch mit dem öffentlichen Stromnetz werden in SPEICHERGRENZE an einem AC-bezogenen energetischen Bilanzierungspunkt betrachtet.",
    ],
    see: [{ href: "#f-03", label: "F-03 – Elektrische Energiebilanz" }],
  },
  {
    id: "fb-ac-seitige-speicherentladung",
    letter: "A",
    title: "AC-seitige Speicherentladung",
    paragraphs: [
      "Elektrische Energie, die nach Berücksichtigung der modellierten Entladeverluste am AC-bezogenen Ausgang des Speicherpfades zur Verfügung steht.",
    ],
    see: [{ href: "#f-06", label: "F-06 – Batterieentladung" }],
  },
  {
    id: "fb-anfangskapazitaet",
    letter: "A",
    title: "Anfangskapazität",
    paragraphs: [
      "Nutzbare Speicherkapazität, die bei der Neuanschaffung unter Berücksichtigung der planerisch angenommenen Restkapazität vorgesehen wird.",
      "Sie ist von der technischen Speichergrenze zu unterscheiden.",
      "Eine gewählte Notstromreserve ist in der empfohlenen Anfangskapazität zusätzlich zur technischen Speichergrenze enthalten.",
    ],
    see: [
      {
        href: "#empfohlene-anfangskapazitaet",
        label: "Kennzahlen – Empfohlene Anfangskapazität",
      },
      { href: "#f-09-3", label: "F-09.3" },
    ],
  },
  {
    id: "fb-autarkiegrad",
    letter: "A",
    title: "Autarkiegrad",
    paragraphs: [
      "Anteil des betrachteten elektrischen Energiebedarfs, der durch die eigene Photovoltaikanlage und den Heimspeicher gedeckt wird.",
      "Der Autarkiegrad beschreibt ein energetisches Verhältnis und nicht die Dauer eines netzunabhängigen Betriebs.",
    ],
    see: [{ href: "#autarkiegrad", label: "Kennzahlen – Autarkiegrad" }],
  },
  {
    id: "fb-azimut",
    letter: "A",
    title: "Azimut",
    paragraphs: [
      "Horizontaler Orientierungswinkel einer Fläche.",
      "In SPEICHERGRENZE entspricht Norden 0°, Osten 90°, Süden 180° und Westen 270°.",
      "Die Winkelkonvention wird für die Verwendung der PVGIS-Schnittstelle entsprechend umgerechnet.",
    ],
    see: [{ href: "#f-02-3", label: "F-02.3" }],
  },
  {
    id: "fb-aequivalenter-vollzyklus",
    letter: "A",
    title: "Äquivalenter Vollzyklus",
    paragraphs: [
      "Energetische Bezugsgröße zur Beschreibung der Speicherauslastung.",
      "Mehrere Teilentladungen können zusammen einem äquivalenten Vollzyklus entsprechen.",
      "Ein äquivalenter Vollzyklus ist nicht mit einem einzelnen realen Lade- und Entladevorgang gleichzusetzen.",
    ],
    see: [{ href: "#f-09-1", label: "F-09.1" }],
  },
  {
    id: "fb-batteriekapazitaet",
    letter: "B",
    title: "Batteriekapazität",
    paragraphs: [
      "Elektrische Energiemenge, die ein Batteriespeicher innerhalb der definierten Betriebsgrenzen aufnehmen beziehungsweise speichern kann.",
      "Die Kapazität wird in SPEICHERGRENZE in Kilowattstunden angegeben.",
    ],
  },
  {
    id: "fb-bedarfsabsicherung",
    letter: "B",
    title: "Bedarfsabsicherung",
    paragraphs: [
      "Bestandteil der modellierten PV-Überschussladestrategie für Elektroautos.",
      "Reicht die verfügbare PV-Energie innerhalb der vorgesehenen Anschlusszeiten nicht aus, wird die erforderliche Netzladung unter Berücksichtigung der modellierten Fahrzeugverfügbarkeit und Ladeleistungsgrenzen eingeplant.",
      "Eine uneingeschränkte Deckung jedes beliebigen Ladebedarfs wird dadurch nicht garantiert.",
    ],
    see: [{ href: "#f-11-4", label: "F-11.4" }],
  },
  {
    id: "fb-bdew",
    letter: "B",
    title: "BDEW",
    paragraphs: [
      "Bundesverband der Energie- und Wasserwirtschaft e. V.",
      "SPEICHERGRENZE verwendet das vom BDEW veröffentlichte Standardlastprofil H25 als Grundlage für die Modellierung des zeitlichen Haushaltsstromverbrauchs.",
    ],
    see: [
      {
        href: "/methodik/haushaltslastprofil-h25",
        label: "Haushaltslastprofil H25",
      },
      { href: "#f-10", label: "F-10" },
    ],
  },
  {
    id: "fb-bilanzierungsgrenze",
    letter: "B",
    title: "Bilanzierungsgrenze",
    paragraphs: [
      "Festgelegte Abgrenzung der Energieflüsse, Verbraucher und Verluste, die bei der Berechnung einer energetischen Größe berücksichtigt werden.",
      "Unterschiedliche Bilanzierungsgrenzen können bei identischen physikalischen Energieflüssen zu unterschiedlichen Kennzahlen führen.",
    ],
    see: [{ href: "#f-03", label: "F-03" }],
  },
  {
    id: "fb-bruttokapazitaet",
    letter: "B",
    title: "Bruttokapazität",
    paragraphs: [
      "Gesamte nominelle Speicherkapazität eines Batteriesystems.",
      "Die tatsächlich für den Betrieb freigegebene nutzbare Kapazität kann aufgrund gerätespezifischer Betriebsgrenzen geringer sein.",
      "SPEICHERGRENZE dimensioniert auf Grundlage der nutzbaren Kapazität.",
      "Eine pauschale Umrechnung von Brutto- in Nettokapazität erfolgt nicht.",
    ],
  },
  {
    id: "fb-c250",
    letter: "C",
    title: "C250",
    paragraphs: [
      "Bezeichnung des in SPEICHERGRENZE verwendeten technischen Auslastungskriteriums.",
      "Untersucht wird, welche nutzbaren Speicherkapazitäten im Mittel mindestens 250 äquivalente DC-Vollzyklen pro Jahr erreichen.",
      "C250 ist keine allgemeingültige technische Norm.",
    ],
    see: [{ href: "#f-09-2", label: "F-09.2" }],
  },
  {
    id: "fb-dc",
    letter: "D",
    title: "DC – Direct Current",
    paragraphs: [
      "Gleichstrom.",
      "Photovoltaikmodule und Batteriezellen arbeiten grundsätzlich mit Gleichstrom.",
      "In SPEICHERGRENZE werden die DC-bezogenen Speicherenergiegrößen von den AC-bezogenen Energieflüssen unterschieden.",
    ],
  },
  {
    id: "fb-dc-vollzyklen",
    letter: "D",
    title: "DC-Vollzyklen",
    paragraphs: [
      "Äquivalente Vollzyklen auf Grundlage der DC-seitig abgegebenen Batterieenergie.",
      "Die Kennzahl dient als Grundlage für die Bestimmung der technischen Speichergrenze.",
    ],
    see: [{ href: "#f-09-1", label: "F-09.1" }],
  },
  {
    id: "fb-direktverbrauch",
    letter: "D",
    title: "Direktverbrauch",
    paragraphs: [
      "PV-Energie, die zeitgleich zur Versorgung elektrischer Verbraucher genutzt wird, ohne zuvor im Heimspeicher zwischengespeichert zu werden.",
    ],
    see: [{ href: "#f-04", label: "F-04" }],
  },
  {
    id: "fb-dod",
    letter: "D",
    title: "DoD – Depth of Discharge",
    paragraphs: [
      "Entladetiefe.",
      "Sie beschreibt den Anteil der betrachteten Batteriekapazität, der entnommen wurde beziehungsweise innerhalb definierter Betriebsgrenzen entnommen werden kann.",
      "SPEICHERGRENZE arbeitet mit der bereits als nutzbar definierten Speicherkapazität. Die modellierte obere SOC-Grenze von 100 % bezieht sich deshalb nicht auf die vollständige Bruttokapazität einer realen Batterie.",
    ],
  },
  {
    id: "fb-dynamisierung",
    letter: "D",
    title: "Dynamisierung",
    paragraphs: [
      "Saisonale Anpassung eines Standardlastprofils durch zeitabhängige Faktoren.",
      "Bei H25 dient die Dynamisierung der Abbildung saisonaler Unterschiede im Haushaltsstromverbrauch.",
      "Die anschließende Normierung erhält den vorgegebenen Jahresenergiebedarf.",
    ],
    see: [{ href: "#f-10", label: "F-10" }],
  },
  {
    id: "fb-eigenverbrauch",
    letter: "E",
    title: "Eigenverbrauch",
    paragraphs: [
      "In SPEICHERGRENZE die nutzbare PV-Energie, die unmittelbar oder nach Zwischenspeicherung den betrachteten elektrischen Verbrauchern zugeführt wird.",
      "Speicherverluste und der separat bilanzierte Hilfsenergiebedarf werden dabei nicht als nutzbarer Eigenverbrauch gewertet.",
    ],
  },
  {
    id: "fb-eigenverbrauchsquote",
    letter: "E",
    title: "Eigenverbrauchsquote",
    paragraphs: [
      "Anteil der erzeugten PV-Energie, der gemäß der verwendeten Bilanzierungsgrenze zur Versorgung der betrachteten Verbraucher genutzt wird.",
    ],
    see: [
      {
        href: "#eigenverbrauchsquote",
        label: "Kennzahlen – Eigenverbrauchsquote",
      },
    ],
  },
  {
    id: "fb-energie",
    letter: "E",
    title: "Energie",
    paragraphs: [
      "Physikalische Größe zur Beschreibung der Fähigkeit eines Systems, Arbeit zu verrichten oder Energie zu übertragen.",
      "Elektrische Energie wird in SPEICHERGRENZE überwiegend in Kilowattstunden angegeben.",
    ],
  },
  {
    id: "fb-energiebilanz",
    letter: "E",
    title: "Energiebilanz",
    paragraphs: [
      "Gegenüberstellung der innerhalb einer definierten Systemgrenze zugeführten, abgegebenen, verbrauchten und gegebenenfalls gespeicherten Energie.",
    ],
    see: [{ href: "#f-03", label: "F-03" }],
  },
  {
    id: "fb-energiefluss",
    letter: "E",
    title: "Energiefluss",
    paragraphs: [
      "Energetische Zuordnung zwischen einer Quelle und einem Verbraucher, Speicher oder dem öffentlichen Stromnetz.",
    ],
  },
  {
    id: "fb-h25",
    letter: "H",
    title: "H25",
    paragraphs: [
      "Aktualisiertes Standardlastprofil des BDEW für Haushaltsstrom.",
      "Es dient der Modellierung typischer zeitlicher Stromverbrauchsverläufe und ersetzt keine individuelle Messung des Haushaltslastgangs.",
    ],
    see: [
      {
        href: "/methodik/haushaltslastprofil-h25",
        label: "Haushaltslastprofil H25",
      },
    ],
  },
  {
    id: "fb-heimladung",
    letter: "H",
    title: "Heimladung",
    paragraphs: [
      "Elektrische Energie, die einem Elektroauto am Wohnort zugeführt wird.",
      "Die Heimladung ist Bestandteil des betrachteten Stromverbrauchs am Wohngebäude.",
    ],
  },
  {
    id: "fb-heimspeicher",
    letter: "H",
    title: "Heimspeicher",
    paragraphs: [
      "Stationärer Batteriespeicher zur zeitlichen Verschiebung der Nutzung elektrischer Energie im Wohngebäude.",
    ],
  },
  {
    id: "fb-hilfsenergie",
    letter: "H",
    title: "Hilfsenergie",
    paragraphs: [
      "Energiebedarf für den Betrieb des Speichersystems selbst.",
      "SPEICHERGRENZE berücksichtigt hierfür im aktuellen Modell eine konstante Leistungsaufnahme von 15 W.",
    ],
    see: [{ href: "#f-08-1", label: "F-08.1" }],
  },
  {
    id: "fb-kapazitaetsbereich",
    letter: "K",
    title: "Kapazitätsbereich",
    paragraphs: [
      "Menge der in der aktuellen Speicherberechnung untersuchten nutzbaren Speicherkapazitäten.",
      "SPEICHERGRENZE untersucht 3 bis 30 kWh in Schritten von 1 kWh sowie ein Referenzszenario ohne Heimspeicher.",
    ],
  },
  {
    id: "fb-kohorte",
    letter: "K",
    title: "Kohorte",
    paragraphs: [
      "Gruppe von Referenzprofilen, die für eine gemeinsame statistische Auswertung verwendet wird.",
      "Die Haushaltskohorte umfasst in SPEICHERGRENZE 27 ausgewählte gemessene Haushaltsprofile.",
      "Die zusätzliche Wasser/Wasser-Kohorte umfasst 24 Referenzprofile.",
    ],
  },
  {
    id: "fb-ladeleistung",
    letter: "L",
    title: "Ladeleistung",
    paragraphs: [
      "Leistung, mit der einem Batteriespeicher Energie über den betrachteten Ladepfad zugeführt wird.",
      "Die innerhalb eines Zeitintervalls umsetzbare Energie hängt von der Ladeleistung und der Dauer des Zeitintervalls ab.",
    ],
    see: [{ href: "#f-05", label: "F-05" }],
  },
  {
    id: "fb-ladezustand",
    letter: "L",
    title: "Ladezustand",
    paragraphs: ["Siehe: State of Charge (SOC)."],
    see: [{ href: "#fb-soc", label: "State of Charge (SOC)" }],
  },
  {
    id: "fb-ladeverluste",
    letter: "L",
    title: "Ladeverluste",
    paragraphs: [
      "Differenz zwischen der dem Ladepfad zugeführten Energie und der tatsächlich im Batteriespeicher aufgenommenen Energie.",
    ],
  },
  {
    id: "fb-last",
    letter: "L",
    title: "Last",
    paragraphs: [
      "Elektrischer Energie- oder Leistungsbedarf der betrachteten Verbraucher.",
      "Die konkrete Bedeutung hängt von der verwendeten physikalischen Einheit ab.",
    ],
  },
  {
    id: "fb-lastgang",
    letter: "L",
    title: "Lastgang",
    paragraphs: [
      "Zeitlicher Verlauf der elektrischen Leistungsaufnahme beziehungsweise der auf einzelne Zeitintervalle bezogenen Energiemengen.",
    ],
  },
  {
    id: "fb-lastprofil",
    letter: "L",
    title: "Lastprofil",
    paragraphs: [
      "Zeitlich aufgelöste Darstellung oder Modellierung des elektrischen Verbrauchs.",
      "Lastprofile können auf Messdaten, statistischen Referenzdaten oder modellierten Betriebsabläufen beruhen.",
    ],
  },
  {
    id: "fb-luft-wasser-waermepumpe",
    letter: "L",
    title: "Luft/Wasser-Wärmepumpe",
    paragraphs: [
      "Wärmepumpe, die der Außenluft Wärme entzieht und diese an ein wassergeführtes Heizsystem überträgt.",
      "Die zeitliche Modellierung ihres elektrischen Verbrauchs ist vom thermischen Wärmebedarf des Gebäudes zu unterscheiden.",
    ],
  },
  {
    id: "fb-median",
    letter: "M",
    title: "Median",
    paragraphs: [
      "Mittlerer Wert einer nach Größe sortierten Ergebnisverteilung.",
      "Bei einer geraden Anzahl von Beobachtungen wird bei der verwendeten Medianberechnung zwischen den beiden mittleren Werten interpoliert.",
    ],
    see: [{ href: "#f-12-4", label: "F-12.4" }],
  },
  {
    id: "fb-modellannahme",
    letter: "M",
    title: "Modellannahme",
    paragraphs: [
      "Festgelegte Vereinfachung oder Parametrisierung, die für die Durchführung einer Simulation erforderlich ist.",
      "Modellannahmen stellen keine universellen Naturgesetze oder garantierten Eigenschaften konkreter Geräte dar.",
    ],
  },
  {
    id: "fb-modellgrenze",
    letter: "M",
    title: "Modellgrenze",
    paragraphs: [
      "Beschränkung des Gültigkeitsbereichs einer Modellrechnung.",
      "Beispiele sind die zeitliche Auflösung, die vereinfachten Wirkungsgrade und der untersuchte Kapazitätsbereich.",
    ],
  },
  {
    id: "fb-modelljahr",
    letter: "M",
    title: "Modelljahr",
    paragraphs: [
      "Einheitlicher Simulationszeitraum mit 365 Tagen beziehungsweise 35.040 Viertelstundenintervallen.",
    ],
  },
  {
    id: "fb-modellparameter",
    letter: "M",
    title: "Modellparameter",
    paragraphs: [
      "Numerischer oder kategorialer Eingabewert, der die Eigenschaften oder das Verhalten eines Berechnungsmodells bestimmt.",
    ],
  },
  {
    id: "fb-neigungswinkel",
    letter: "N",
    title: "Neigungswinkel",
    paragraphs: [
      "Winkel einer geneigten Fläche gegenüber der Horizontalen.",
      "Eine horizontale Fläche besitzt einen Neigungswinkel von 0°, eine vertikale Fläche einen Neigungswinkel von 90°.",
    ],
  },
  {
    id: "fb-netzbezug",
    letter: "N",
    title: "Netzbezug",
    paragraphs: [
      "Elektrische Energie, die aus dem öffentlichen Stromnetz bezogen wird.",
      "In SPEICHERGRENZE ist zwischen dem Netzbezug der betrachteten Verbraucher und dem gesamten Netzbezug einschließlich Hilfsenergie und Reservenerhaltung zu unterscheiden.",
    ],
    see: [{ href: "#f-03-2", label: "F-03.2" }],
  },
  {
    id: "fb-netzeinspeisung",
    letter: "N",
    title: "Netzeinspeisung",
    paragraphs: [
      "Elektrische Energie, die nach Berücksichtigung der modellierten Energieflüsse an das öffentliche Stromnetz abgegeben wird.",
    ],
  },
  {
    id: "fb-normierung",
    letter: "N",
    title: "Normierung",
    paragraphs: [
      "Anpassung eines zeitlichen Profils an eine festgelegte Gesamtenergiemenge unter Beibehaltung seiner relativen zeitlichen Struktur.",
    ],
    see: [{ href: "#f-10-2", label: "F-10.2" }],
  },
  {
    id: "fb-notstromreserve",
    letter: "N",
    title: "Notstromreserve",
    paragraphs: [
      "Konfigurierte untere Entladegrenze des Heimspeichers, die den für den regulären Betrieb verfügbaren Entladebereich reduziert.",
      "Bei der Bemessung ist sie ein zusätzlicher Kapazitätsbedarf: Die technische Speichergrenze wird ohne Reserve bestimmt, die empfohlene Anfangskapazität enthält die Reserve zusätzlich.",
      "Selbstentladungsverluste der Reserve werden im Modell automatisch ausgeglichen, vorrangig durch PV-Überschuss, bei Bedarf durch Netzstrom (Reservenerhaltung).",
      "Die Reserve allein weist keine technische Notstrom- oder Ersatzstromfähigkeit eines konkreten Geräts nach.",
    ],
    see: [
      {
        href: "#empfohlene-anfangskapazitaet",
        label: "Kennzahlen – Empfohlene Anfangskapazität",
      },
      { href: "#f-09-3", label: "F-09.3" },
    ],
  },
  {
    id: "fb-perzentil",
    letter: "P",
    title: "Perzentil",
    paragraphs: [
      "Statistische Kenngröße, die die Position innerhalb einer sortierten Ergebnisverteilung beschreibt.",
      "SPEICHERGRENZE verwendet für die interne Auswertung der Haushaltskohorte unter anderem das 25., 50. und 75. Perzentil.",
    ],
    see: [{ href: "#f-12-4", label: "F-12.4" }],
  },
  {
    id: "fb-photovoltaik",
    letter: "P",
    title: "Photovoltaik (PV)",
    paragraphs: [
      "Direkte Umwandlung von Strahlungsenergie in elektrische Energie mithilfe von Solarzellen.",
    ],
  },
  {
    id: "fb-pvgis",
    letter: "P",
    title: "PVGIS",
    paragraphs: [
      "Photovoltaic Geographical Information System.",
      "Informations- und Berechnungsdienst des Joint Research Centre der Europäischen Kommission für solarbezogene Strahlungs- und Photovoltaikdaten.",
      "SPEICHERGRENZE verwendet PVGIS als Datengrundlage für die standortbezogene Modellierung der PV-Erzeugung.",
    ],
  },
  {
    id: "fb-pv-nennleistung",
    letter: "P",
    title: "PV-Nennleistung",
    paragraphs: [
      "Elektrische Nennleistung der Photovoltaikmodule unter Standard-Testbedingungen.",
      "Sie wird üblicherweise in Wp oder kWp angegeben.",
    ],
  },
  {
    id: "fb-pv-ueberschuss",
    letter: "P",
    title: "PV-Überschuss",
    paragraphs: [
      "PV-Energie, die nach Deckung der zuvor berücksichtigten Energiebedarfe verbleibt.",
      "Die genaue Bedeutung ist abhängig von der jeweiligen Position innerhalb der Energieverteilungsstrategie.",
    ],
  },
  {
    id: "fb-pv-ueberschussladen",
    letter: "P",
    title: "PV-Überschussladen",
    paragraphs: [
      "Ladestrategie, bei der verfügbare PV-Überschüsse zur Ladung eines Elektroautos verwendet werden.",
      "In SPEICHERGRENZE wird bei der aktuellen Strategie der Heimspeicher vor der flexiblen Fahrzeugladung berücksichtigt.",
    ],
    see: [
      {
        href: "/methodik/elektroauto-ladeprofil",
        label: "Elektroauto-Ladeprofil",
      },
      { href: "#f-11", label: "F-11" },
    ],
  },
  {
    id: "fb-referenzszenario",
    letter: "R",
    title: "Referenzszenario",
    paragraphs: [
      "Vergleichsszenario, das als Ausgangspunkt für die Bewertung anderer Speicherszenarien dient.",
      "Das Referenzszenario ohne Heimspeicher ermöglicht beispielsweise die Berechnung des zusätzlichen Eigenverbrauchs.",
    ],
  },
  {
    id: "fb-reservenerhaltung",
    letter: "R",
    title: "Reservenerhaltung",
    paragraphs: [
      "Ausgleich der Selbstentladungsverluste einer Notstromreserve über den Ladepfad, vorrangig aus PV-Überschuss, bei Bedarf aus dem Netz.",
      "Der dafür bezogene Netzstrom wird separat bilanziert und ist kein Haushaltsverbrauch; er ist im gesamten Netzbezug enthalten.",
    ],
    see: [{ href: "#f-07-3", label: "F-07.3" }],
  },
  {
    id: "fb-restkapazitaet",
    letter: "R",
    title: "Restkapazität",
    paragraphs: [
      "Verbleibende nutzbare Speicherkapazität im Verhältnis zu einem definierten Ausgangszustand.",
      "Die für die Kapazitätsplanung angenommene Restkapazität ist von einer individuell gemessenen Batteriealterung zu unterscheiden.",
    ],
  },
  {
    id: "fb-robustheitsanalyse",
    letter: "R",
    title: "Robustheitsanalyse",
    paragraphs: [
      "Untersuchung der Empfindlichkeit von Berechnungsergebnissen gegenüber veränderten Eingabeverläufen oder Modellbedingungen.",
      "In SPEICHERGRENZE werden ausgewählte Referenzlastprofile verwendet, um die Stabilität der technischen Speichergrenze gegenüber unterschiedlichen zeitlichen Verbrauchsverläufen zu untersuchen.",
      "Die Ergebnisse sind nicht als statistisches Konfidenzintervall zu interpretieren.",
    ],
  },
  {
    id: "fb-roundtrip-wirkungsgrad",
    letter: "R",
    title: "Roundtrip-Wirkungsgrad",
    paragraphs: [
      "Verhältnis der nach einem vollständigen Lade- und Entladepfad wieder verfügbaren Energie zur ursprünglich zugeführten Energie unter definierten Bedingungen.",
      "Der aus den konstanten Modellwirkungsgraden berechnete Wert berücksichtigt nicht automatisch sämtliche zeitabhängigen Systemverluste.",
    ],
    see: [{ href: "#f-08-2", label: "F-08.2" }],
  },
  {
    id: "fb-sarah2",
    letter: "S",
    title: "SARAH2",
    paragraphs: [
      "Satellitengestützter Datensatz zur Solarstrahlung, der in PVGIS für die Modellierung historischer solarer Erzeugungsbedingungen verwendet wird.",
    ],
  },
  {
    id: "fb-selbstentladung",
    letter: "S",
    title: "Selbstentladung",
    paragraphs: [
      "Abnahme der gespeicherten Energie unabhängig von einer beabsichtigten Energieabgabe an Verbraucher.",
      "Sie wirkt auf den gesamten Energieinhalt einschließlich einer Notstromreserve.",
    ],
    see: [{ href: "#f-07-2", label: "F-07.2" }],
  },
  {
    id: "fb-simulation",
    letter: "S",
    title: "Simulation",
    paragraphs: [
      "Numerische Abbildung des Verhaltens eines definierten Systems unter Berücksichtigung seiner Eingabedaten, Zustandsgrößen und Modellparameter.",
    ],
  },
  {
    id: "fb-spezifischer-pv-ertrag",
    letter: "S",
    title: "Spezifischer PV-Ertrag",
    paragraphs: [
      "Jährliche PV-Energie bezogen auf die installierte PV-Nennleistung.",
      "Er ermöglicht den Vergleich der energetischen Erträge unterschiedlich großer PV-Anlagen.",
    ],
  },
  {
    id: "fb-standardlastprofil",
    letter: "S",
    title: "Standardlastprofil (SLP)",
    paragraphs: [
      "Standardisierter zeitlicher Verbrauchsverlauf für eine definierte Verbrauchergruppe.",
      "Ein Standardlastprofil bildet keine individuellen Verbrauchsgewohnheiten eines konkreten Haushalts vollständig ab.",
    ],
  },
  {
    id: "fb-standardladen",
    letter: "S",
    title: "Standardladen",
    paragraphs: [
      "Modellierte Fahrzeugladestrategie ohne gezielte zeitliche Steuerung anhand verfügbarer PV-Überschüsse.",
      "Eine zeitgleiche PV-Erzeugung kann dennoch zur Versorgung der Fahrzeugladung beitragen.",
    ],
  },
  {
    id: "fb-standby-verbrauch",
    letter: "S",
    title: "Standby-Verbrauch",
    paragraphs: [
      "Elektrischer Energiebedarf eines Systems außerhalb seiner unmittelbar nutzbaren Hauptfunktion.",
      "SPEICHERGRENZE verwendet für den modellierten Hilfsenergiebedarf einen konstanten Leistungswert.",
    ],
  },
  {
    id: "fb-soc",
    letter: "S",
    title: "State of Charge (SOC)",
    paragraphs: [
      "Relativer Ladezustand eines Batteriespeichers.",
      "In SPEICHERGRENZE wird der SOC auf die modellierte nutzbare Speicherkapazität bezogen.",
      "Intern wird der SOC als dimensionslose Zahl geführt, in der Darstellung üblicherweise als Prozentwert.",
    ],
  },
  {
    id: "fb-soh",
    letter: "S",
    title: "State of Health (SOH)",
    paragraphs: [
      "Kenngröße zur Beschreibung des Gesundheitszustands einer Batterie im Vergleich zu einem definierten Referenzzustand.",
      "Je nach Definition können unter anderem Kapazität, Leistungsfähigkeit und Innenwiderstand berücksichtigt werden.",
      "SPEICHERGRENZE berechnet keine individuelle zeitabhängige SOH-Prognose.",
    ],
  },
  {
    id: "fb-stc",
    letter: "S",
    title: "STC – Standard Test Conditions",
    paragraphs: [
      "Standardisierte Prüfbedingungen zur Bestimmung der Nennleistung von Photovoltaikmodulen.",
      "Die Referenzbedingungen umfassen eine Bestrahlungsstärke von 1.000 W/m², eine Zelltemperatur von 25 °C sowie das Referenzspektrum AM1.5G.",
      "Die unter diesen Bedingungen bestimmte Nennleistung ist keine garantierte maximale Betriebsleistung unter allen realen Umgebungsbedingungen.",
    ],
    cites: [
      { n: [10, 11], citeId: "fb-stc-quellen", note: "PVGIS; PVMet" },
    ],
  },
  {
    id: "fb-storage-first",
    letter: "S",
    title: "Storage-first",
    paragraphs: [
      "Bezeichnung für die in SPEICHERGRENZE verwendete Priorisierung des stationären Heimspeichers vor der flexiblen PV-Überschussladung des Elektroautos.",
    ],
  },
  {
    id: "fb-systemverbrauch",
    letter: "S",
    title: "Systemverbrauch",
    paragraphs: [
      "Separat modellierter elektrischer Hilfsenergiebedarf des Batteriespeichersystems.",
      "Er ist vom eigentlichen Haushaltsverbrauch und den energetischen Lade- und Entladeverlusten zu unterscheiden.",
    ],
  },
  {
    id: "fb-technische-speichergrenze",
    letter: "T",
    title: "Technische Speichergrenze",
    paragraphs: [
      "Größte untersuchte nutzbare Speicherkapazität, die das definierte technische Auslastungskriterium erreicht.",
      "Die Kennzahl stellt keine allgemeingültige physikalische oder wirtschaftliche Obergrenze dar.",
    ],
  },
  {
    id: "fb-thermbuild",
    letter: "T",
    title: "ThermBuild",
    paragraphs: [
      "Bezeichnung einer verwendeten Datengrundlage für die Modellierung zeitlicher Wärmepumpenlastprofile.",
      "Die konkrete Verwendung, Herkunft und Aufbereitung der Daten wird in der weiterführenden Wärmepumpenmethodik beschrieben.",
    ],
  },
  {
    id: "fb-verbrauch",
    letter: "V",
    title: "Verbrauch",
    paragraphs: [
      "Elektrischer Energiebedarf der betrachteten Verbraucher innerhalb eines definierten Zeitraums.",
    ],
  },
  {
    id: "fb-verlustenergie",
    letter: "V",
    title: "Verlustenergie",
    paragraphs: [
      "Energie, die innerhalb eines betrachteten Umwandlungs- oder Speicherprozesses nicht als vorgesehene Nutzenergie zur Verfügung steht.",
    ],
    see: [{ href: "#f-08", label: "F-08" }],
  },
  {
    id: "fb-vollzyklus",
    letter: "V",
    title: "Vollzyklus",
    paragraphs: ["Siehe: Äquivalenter Vollzyklus und DC-Vollzyklen."],
    see: [
      { href: "#fb-aequivalenter-vollzyklus", label: "Äquivalenter Vollzyklus" },
      { href: "#fb-dc-vollzyklen", label: "DC-Vollzyklen" },
    ],
  },
  {
    id: "fb-wallbox",
    letter: "W",
    title: "Wallbox",
    paragraphs: [
      "Ladeeinrichtung zur elektrischen Versorgung eines Elektrofahrzeugs.",
    ],
  },
  {
    id: "fb-wasser-wasser-waermepumpe",
    letter: "W",
    title: "Wasser/Wasser-Wärmepumpe",
    paragraphs: [
      "Wärmepumpe, die Wasser als Wärmequelle nutzt und Wärme an ein wassergeführtes Heizsystem abgibt.",
      "In SPEICHERGRENZE wird für diesen Wärmepumpentyp eine zusätzliche Robustheitsanalyse durchgeführt.",
    ],
  },
  {
    id: "fb-wetterjahr",
    letter: "W",
    title: "Wetterjahr",
    paragraphs: [
      "Historischer Zeitraum mit zeitlich aufgelösten meteorologischen beziehungsweise daraus abgeleiteten PV-Erzeugungsdaten.",
      "Die Wetterjahre werden in SPEICHERGRENZE unabhängig voneinander simuliert.",
    ],
  },
  {
    id: "fb-wirkungsgrad",
    letter: "W",
    title: "Wirkungsgrad",
    paragraphs: [
      "Verhältnis zwischen nutzbarer abgegebener und zugeführter Energie beziehungsweise Leistung innerhalb einer definierten Systemgrenze.",
    ],
  },
  {
    id: "fb-wpuq",
    letter: "W",
    title: "WPuQ",
    paragraphs: [
      "Wärmepumpen und Quartiere.",
      "Wissenschaftliche Datengrundlage mit gemessenen elektrischen Lastprofilen von Haushalten und Wärmepumpen.",
      "SPEICHERGRENZE verwendet ausgewählte Profile dieses Datensatzes für die Robustheitsanalyse.",
    ],
    cites: [{ n: 6, citeId: "fb-wpuq-quelle" }],
  },
  {
    id: "fb-zeitschritt",
    letter: "Z",
    title: "Zeitschritt",
    paragraphs: [
      "Zeitintervall, innerhalb dessen die diskrete energetische Modellrechnung durchgeführt wird.",
      "In SPEICHERGRENZE beträgt der Zeitschritt 15 Minuten.",
    ],
  },
  {
    id: "fb-zeitreihe",
    letter: "Z",
    title: "Zeitreihe",
    paragraphs: [
      "Geordnete Folge zeitlich zugeordneter Mess- oder Modellwerte.",
    ],
  },
  {
    id: "fb-zyklenzahl",
    letter: "Z",
    title: "Zyklenzahl",
    paragraphs: [
      "Energetische Kenngröße zur Beschreibung der Beanspruchung eines Batteriespeichers durch Lade- und Entladevorgänge.",
    ],
    see: [
      { href: "#fb-aequivalenter-vollzyklus", label: "Äquivalenter Vollzyklus" },
      { href: "#f-09-1", label: "F-09.1" },
    ],
  },
] as const;

export function getReferenzGlossaryLetterGroups() {
  const present = new Set(REFERENZ_GLOSSARY_TERMS.map((term) => term.letter));
  return REFERENZ_GLOSSARY_LETTERS.map((letter) => ({
    letter,
    active: present.has(letter),
    terms: REFERENZ_GLOSSARY_TERMS.filter((term) => term.letter === letter),
  }));
}

export function referenzGlossaryLetterAnchor(letter: string): string {
  return `glossar-${letter.toLowerCase()}`;
}

export function referenzGlossarySearchText(
  term: ReferenzGlossaryTerm
): string {
  return [term.title, ...term.paragraphs, ...(term.see?.map((s) => s.label) ?? [])]
    .join(" ")
    .toLocaleLowerCase("de-DE");
}
