import Link from "next/link";
import type { ReactNode } from "react";

import { PHYSICAL_KERNEL_SCHEMA_VERSION } from "../../../../../../../packages/pv-core";
import { MethodikBatteryIntervalDemo } from "@/components/methodik/MethodikBatteryIntervalDemo";
import type { MethodikBacklink } from "@/components/methodik/MethodikBibliography";
import {
  MethodikAssumptionBox,
  MethodikExampleBox,
  MethodikInfoBox,
  MethodikLimitsBox,
  MethodikSourceBox,
} from "@/components/methodik/MethodikCallouts";
import { MethodikCite, MethodikMetric } from "@/components/methodik/MethodikCite";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikTable } from "@/components/methodik/MethodikTable";

export const REFERENZ_FORMELN_BACKLINKS: readonly MethodikBacklink[] = [
  { sourceNumber: 1, citeId: "f-02-pvgis", label: "F-02 PV-Erzeugung" },
  {
    sourceNumber: 1,
    citeId: "f-02-pvgis-manual",
    label: "F-02 PVGIS-Handbuch",
  },
  { sourceNumber: 2, citeId: "f-04-weniger-4-1", label: "F-04 Direktverbrauch" },
  { sourceNumber: 2, citeId: "f-09-weniger-4-9", label: "F-09 DC-Vollzyklen" },
  {
    sourceNumber: 3,
    citeId: "f-09-vz-auslastung",
    label: "F-09 Technische Speichergrenze",
  },
  {
    sourceNumber: 4,
    citeId: "f-09-inspektion",
    label: "F-09 Anfangskapazität",
  },
  { sourceNumber: 6, citeId: "f-12-wpuq", label: "F-12 Robustheit" },
  {
    sourceNumber: 13,
    citeId: "f-09-orth-reserve",
    label: "F-09 Notstromreserve",
  },
  {
    sourceNumber: 14,
    citeId: "f-05-orth-wirkungsgrade",
    label: "F-05 Wirkungsgrad des Ladepfades",
  },
  { sourceNumber: 7, citeId: "f-10-bdew", label: "F-10 H25" },
  { sourceNumber: 8, citeId: "f-11-wallbox", label: "F-11 Elektromobilität" },
] as const;

function DocLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="font-semibold text-accent underline underline-offset-4 transition-colors hover:text-accent-hover"
    >
      {children}
    </Link>
  );
}

const SYMBOL_COLUMNS = [
  { key: "symbol", header: "Symbol" },
  { key: "meaning", header: "Bedeutung" },
  { key: "unit", header: "Einheit" },
] as const;

const SYMBOL_COLUMNS_NO_UNIT = [
  { key: "symbol", header: "Symbol" },
  { key: "meaning", header: "Bedeutung" },
] as const;

export function ReferenzFormelnSections() {
  return (
    <MethodikSection id="formeln" title="Formeln">
      <MethodikP>
        Dieser Abschnitt dokumentiert die mathematischen Grundlagen und die
        tatsächlich implementierten Berechnungsverfahren von SPEICHERGRENZE.
      </MethodikP>
      <MethodikP>
        Allgemeine physikalische Beziehungen, wissenschaftliche Definitionen und
        eigene Modellannahmen werden ausdrücklich voneinander unterschieden.
      </MethodikP>
      <MethodikP>
        Die nachfolgenden Formeln beziehen sich auf das Batteriemodell 1.3.1 und
        das physikalische Berechnungsschema {PHYSICAL_KERNEL_SCHEMA_VERSION}.
      </MethodikP>

      {/* ——— F-01 ——— */}
      <MethodikSubSection id="f-01" title="F-01 — Zeitdiskretisierung">
        <MethodikMetric
          id="f-01-1"
          title="F-01.1 — Zusammenhang zwischen Leistung und Energie"
        >
          <MethodikP>
            Elektrische Leistung beschreibt die pro Zeiteinheit umgesetzte
            Energie. Für die energetische Simulation wird die mittlere Leistung
            innerhalb eines Zeitintervalls in eine Energiemenge umgerechnet.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_i=P_i\cdot\Delta t`}
          />
          <MethodikTable
            columns={SYMBOL_COLUMNS}
            rows={[
              [
                <MethodikMath key="e" math={String.raw`E_i`} />,
                "Energie im Zeitintervall",
                "kWh",
              ],
              [
                <MethodikMath key="p" math={String.raw`P_i`} />,
                "Mittlere Leistung im Zeitintervall",
                "kW",
              ],
              [
                <MethodikMath key="dt" math={String.raw`\Delta t`} />,
                "Dauer des Zeitintervalls",
                "h",
              ],
              [
                <MethodikMath key="i" math={String.raw`i`} />,
                "Index des Zeitintervalls",
                "–",
              ],
            ]}
          />
          <MethodikP>
            SPEICHERGRENZE verwendet eine konstante Zeitschrittweite von:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\Delta t=\frac{15}{60}=0{,}25\;\mathrm{h}`}
          />
          <MethodikExampleBox>
            <MethodikP>
              Ein elektrischer Verbraucher mit einer konstanten Leistung von
              2&nbsp;kW benötigt innerhalb von 15&nbsp;Minuten:
            </MethodikP>
            <MethodikMath
              display
              math={String.raw`E=2\cdot0{,}25=0{,}5\;\mathrm{kWh}`}
            />
          </MethodikExampleBox>
        </MethodikMetric>

        <MethodikMetric
          id="f-01-2"
          title="F-01.2 — Anzahl der Zeitintervalle"
        >
          <MethodikP>Ein Modelljahr umfasst 365 Tage.</MethodikP>
          <MethodikMath
            display
            math={String.raw`N=\frac{365\cdot24}{0{,}25}=35\,040`}
          />
          <MethodikP>
            Für 15 Wetterjahre ergibt sich je untersuchtem Speicherszenario:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`N_{15}=15\cdot35\,040=525\,600`}
          />
          <MethodikAssumptionBox>
            <MethodikP>
              Alle Wetterjahre werden auf eine einheitliche Modelljahreslänge
              von 365 Tagen abgebildet. Der 29.&nbsp;Februar wird nicht
              berücksichtigt.
            </MethodikP>
            <MethodikP>
              Diese Vereinheitlichung ist eine Entscheidung des
              Simulationsmodells und keine allgemeine Vorgabe für die Anwendung
              von Standardlastprofilen.
            </MethodikP>
          </MethodikAssumptionBox>
        </MethodikMetric>

        <MethodikMetric
          id="f-01-3"
          title="F-01.3 — Rückrechnung der mittleren Leistung"
        >
          <MethodikP>
            Aus einer innerhalb des Zeitintervalls umgesetzten Energiemenge kann
            die mittlere Leistung berechnet werden:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`P_i=\frac{E_i}{\Delta t}`}
          />
          <MethodikP>Bei einer Zeitauflösung von 15 Minuten gilt:</MethodikP>
          <MethodikMath display math={String.raw`P_i=4E_i`} />
          <MethodikP>
            Dabei wird die Energie in kWh und die resultierende Leistung in kW
            angegeben.
          </MethodikP>
          <MethodikP>
            Die berechnete mittlere Intervallleistung beschreibt keine
            kurzfristige Leistungsspitze innerhalb des Zeitintervalls.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-02 ——— */}
      <MethodikSubSection id="f-02" title="F-02 — PV-Erzeugungsprofil">
        <MethodikMetric
          id="f-02-1"
          title="F-02.1 — Umrechnung der PVGIS-Stundenwerte"
        >
          <MethodikP>
            Die zeitlich aufgelösten PV-Erzeugungsdaten stammen aus dem
            Photovoltaic Geographical Information System (PVGIS) des Joint
            Research Centre der Europäischen Kommission.
            <MethodikCite n={1} citeId="f-02-pvgis" />
          </MethodikP>
          <MethodikP>
            Verwendet werden historische Wetterdaten aus dem Datensatz
            PVGIS-SARAH2 für die Jahre 2006 bis 2020.
          </MethodikP>
          <MethodikP>
            Die stündlichen Erzeugungswerte werden in Energiegrößen überführt
            und gleichmäßig auf die vier zugehörigen Viertelstunden verteilt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{h,j}=\frac{E_h}{4}\qquad j\in\{0,1,2,3\}`}
          />
          <MethodikTable
            columns={SYMBOL_COLUMNS}
            rows={[
              [
                <MethodikMath key="eh" math={String.raw`E_h`} />,
                "Energie des Stundenintervalls",
                "kWh",
              ],
              [
                <MethodikMath key="ehj" math={String.raw`E_{h,j}`} />,
                "Energie des Viertelstundenintervalls",
                "kWh",
              ],
              [
                <MethodikMath key="j" math={String.raw`j`} />,
                "Viertelstunde innerhalb der Stunde",
                "–",
              ],
            ]}
          />
          <MethodikP>
            Die Umrechnung innerhalb einer Stunde ist energieerhaltend:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\sum_{j=0}^{3}E_{h,j}=E_h`}
          />
          <MethodikExampleBox>
            <MethodikP>
              Eine modellierte PV-Erzeugung von 3,2&nbsp;kWh innerhalb einer
              Stunde wird auf vier Zeitintervalle mit jeweils 0,8&nbsp;kWh
              verteilt.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikLimitsBox title="Modellgrenze">
            <MethodikP>
              Die Aufteilung erzeugt keine zusätzlichen Informationen über
              kurzfristige Schwankungen der Sonneneinstrahlung.
            </MethodikP>
            <MethodikP>
              Wolkenbewegungen und Leistungsspitzen innerhalb einer Stunde
              werden durch diese zeitliche Umrechnung nicht zusätzlich
              aufgelöst.
            </MethodikP>
          </MethodikLimitsBox>
        </MethodikMetric>

        <MethodikMetric id="f-02-2" title="F-02.2 — Mehrere Dachflächen">
          <MethodikP>
            Für jede angegebene Dachfläche wird ein standort- und
            ausrichtungsabhängiges Erzeugungsprofil bestimmt.
          </MethodikP>
          <MethodikP>
            Die gesamte modellierte PV-Energie eines Zeitintervalls ergibt sich
            aus der Summe der einzelnen Dachflächen:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV},i}=\sum_{r=1}^{R}E_{\mathrm{PV},r,i}`}
          />
          <MethodikP>
            Dabei bezeichnet <MethodikMath math={String.raw`R`} /> die Anzahl
            der berücksichtigten Dachflächen.
          </MethodikP>
          <MethodikP>
            Die unterschiedlichen zeitlichen Erzeugungsverläufe bleiben bei der
            Zusammenführung erhalten.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-02-3"
          title="F-02.3 — Umrechnung des Azimutwinkels"
        >
          <MethodikP>
            Die Benutzereingabe verwendet die geografische Orientierung:
          </MethodikP>
          <MethodikList
            items={[
              "Norden: 0°",
              "Osten: 90°",
              "Süden: 180°",
              "Westen: 270°",
            ]}
          />
          <MethodikP>
            Für die PVGIS-Schnittstelle wird diese Orientierung in die dort
            verwendete Konvention überführt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`a_{\mathrm{PVGIS}}=(a_{\mathrm{geo}}\bmod360^\circ)-180^\circ`}
          />
          <MethodikTable
            columns={[
              { key: "a", header: "Ausrichtung" },
              { key: "user", header: "Benutzereingabe", numeric: true },
              { key: "pvgis", header: "PVGIS", numeric: true },
            ]}
            rows={[
              ["Norden", "0°", "−180°"],
              ["Osten", "90°", "−90°"],
              ["Süden", "180°", "0°"],
              ["Westen", "270°", "90°"],
            ]}
            rowHeaders
          />
          <MethodikAssumptionBox title="Modellparameter">
            <MethodikP>
              PV-Technologie: kristallines Silizium (crystSi).
            </MethodikP>
            <MethodikP>PVGIS-Systemverlustparameter: 14&nbsp;%.</MethodikP>
            <MethodikP>
              Der Systemverlustparameter der PV-Erzeugungsberechnung ist von den
              zusätzlich modellierten Verlusten des Batteriespeichers zu
              unterscheiden.
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikSourceBox>
            <MethodikP>
              European Commission, JRC, PVGIS 5 User Manual, Abschnitt 9.
              <MethodikCite n={1} citeId="f-02-pvgis-manual" note="Abschn. 9" />
            </MethodikP>
          </MethodikSourceBox>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-03 ——— */}
      <MethodikSubSection id="f-03" title="F-03 — Elektrische Energiebilanz">
        <MethodikMetric id="f-03-1" title="F-03.1 — Systemgrenze">
          <MethodikP>
            Die energetische Modellierung verwendet einen gemeinsamen
            AC-bezogenen Bilanzierungspunkt für die betrachteten Energieflüsse.
          </MethodikP>
          <MethodikP>
            Die interne Energiespeicherung des Batteriespeichers wird separat
            über seinen Ladezustand fortgeschrieben.
          </MethodikP>
          <MethodikP>
            Innerhalb eines Zeitintervalls gilt für die vollständige
            AC-bezogene Energiebilanz:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV},i}+E_{\mathrm{Netz,Bezug},i}+E_{\mathrm{Bat,dis,AC},i}=E_{\mathrm{Last},i}+E_{\mathrm{Aux},i}+E_{\mathrm{Bat,ch},i}+E_{\mathrm{Netz,Ein},i}`}
          />
          <MethodikTable
            columns={SYMBOL_COLUMNS_NO_UNIT}
            rows={[
              [
                <MethodikMath key="pv" math={String.raw`E_{\mathrm{PV},i}`} />,
                "Modellierte PV-Erzeugung",
              ],
              [
                <MethodikMath
                  key="netz"
                  math={String.raw`E_{\mathrm{Netz,Bezug},i}`}
                />,
                "Gesamter Netzbezug einschließlich Hilfsenergie und Reservenerhaltung",
              ],
              [
                <MethodikMath
                  key="dis"
                  math={String.raw`E_{\mathrm{Bat,dis,AC},i}`}
                />,
                "Gesamte AC-seitige Batterieentladung",
              ],
              [
                <MethodikMath
                  key="last"
                  math={String.raw`E_{\mathrm{Last},i}`}
                />,
                "Energiebedarf der betrachteten Verbraucher",
              ],
              [
                <MethodikMath key="aux" math={String.raw`E_{\mathrm{Aux},i}`} />,
                "Hilfsenergiebedarf des Speichersystems",
              ],
              [
                <MethodikMath
                  key="ch"
                  math={String.raw`E_{\mathrm{Bat,ch},i}`}
                />,
                "Energie am Eingang des Batterieladepfades aus PV-Überschuss und, nur zur Reservenerhaltung, aus dem Netz",
              ],
              [
                <MethodikMath
                  key="ein"
                  math={String.raw`E_{\mathrm{Netz,Ein},i}`}
                />,
                "Modellierte Netzeinspeisung",
              ],
            ]}
          />
          <MethodikP>Alle Energiegrößen werden in kWh angegeben.</MethodikP>
          <MethodikP>
            Die Gleichung beschreibt die Bilanz am modellierten energetischen
            Bezugspunkt. Die internen Batterie- und Umwandlungsverluste werden
            im jeweiligen Lade- und Entladepfad berücksichtigt.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-03-2"
          title="F-03.2 — Aufteilung des Netzbezugs"
        >
          <MethodikP>
            Der gesamte Netzbezug setzt sich aus der Versorgung der
            betrachteten Verbraucher, dem Netzbezug für den Hilfsenergiebedarf
            und dem Netzbezug zur Erhaltung der Notstromreserve zusammen:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Netz,gesamt}}=E_{\mathrm{Netz,Last}}+E_{\mathrm{Netz,Aux}}+E_{\mathrm{Netz,Res}}`}
          />
          <MethodikP>
            SPEICHERGRENZE unterscheidet diese drei Energiegrößen. Jede wird
            genau einmal gezählt.{" "}
            <MethodikMath math={String.raw`E_{\mathrm{Netz,Res}}`} /> ist nur
            mit Notstromreserve von null verschieden (
            <DocLink href="#f-07-3">F-07.3</DocLink>); es fließt über den
            Ladepfad in den Speicher und ist kein Verbrauch der betrachteten
            Verbraucher.
          </MethodikP>
          <MethodikP>
            Der in den jährlichen Haushaltskennzahlen ausgewiesene Netzbezug
            enthält nicht den separat bilanzierten Netzbezug des Speichersystems
            (Hilfsenergie und Reservenerhaltung). Eigenverbrauch und
            Autarkiegrad enthalten keinen Netzstrom.
          </MethodikP>
          <MethodikP>
            Bei der Interpretation von Tagesprofilen und Jahreskennzahlen ist
            deshalb auf die jeweils ausgewiesene Bilanzierungsgrenze zu achten.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-03-3"
          title="F-03.3 — Priorisierung der Energieflüsse"
        >
          <MethodikP>
            Im stationären Speichermodell wird die verfügbare PV-Energie zunächst
            zur Deckung der zeitgleichen Last eingesetzt.
          </MethodikP>
          <MethodikP>
            Anschließend werden der Hilfsenergiebedarf und die mögliche Ladung
            des Heimspeichers berücksichtigt.
          </MethodikP>
          <MethodikP>
            Verbleibende Energie steht für die Netzeinspeisung oder, bei
            entsprechender Ladestrategie, für die PV-Überschussladung des
            Elektroautos zur Verfügung.
          </MethodikP>
          <MethodikP>
            Bei einem Energiedefizit kann der Heimspeicher zunächst die
            betrachtete Last und anschließend den verbleibenden
            Hilfsenergiebedarf versorgen.
          </MethodikP>
          <MethodikP>
            Nicht gedeckter Energiebedarf wird dem Netzbezug zugeordnet.
          </MethodikP>
          <MethodikAssumptionBox>
            <MethodikP>
              Die Reihenfolge der Energieverteilung stellt die in SPEICHERGRENZE
              implementierte Betriebsstrategie dar. Andere reale
              Energiemanagementsysteme können abweichende Prioritäten verwenden.
            </MethodikP>
          </MethodikAssumptionBox>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-04 ——— */}
      <MethodikSubSection id="f-04" title="F-04 — Direkter PV-Verbrauch">
        <MethodikMetric
          id="f-04-1"
          title="F-04.1 — Zeitgleiche Deckung der Last"
        >
          <MethodikP>
            Die unmittelbar nutzbare PV-Energie innerhalb eines Zeitintervalls
            wird durch die kleinere der beiden Energiegrößen Erzeugung und
            Verbrauch bestimmt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{direkt},i}=\min(E_{\mathrm{PV},i},E_{\mathrm{Last},i})`}
          />
          <MethodikP>
            Das Prinzip entspricht der zeitgleichen energetischen Betrachtung
            von PV-Erzeugung und elektrischer Last nach Weniger, Gleichung
            (4.1).
            <MethodikCite
              n={2}
              citeId="f-04-weniger-4-1"
              note="Gl. 4.1"
            />
          </MethodikP>
          <MethodikP>
            Kennzahlendefinition:{" "}
            <DocLink href="#direktverbrauch-ohne-speicher">
              Direktverbrauch ohne Speicher
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-04-2"
          title="F-04.2 — Verbleibender PV-Überschuss"
        >
          <MethodikP>
            Nach der direkten Versorgung der betrachteten Last verbleibt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{sur},i}=\max(0,E_{\mathrm{PV},i}-E_{\mathrm{Last},i})`}
          />
          <MethodikP>
            Bei einem höheren Verbrauch als PV-Erzeugung entsteht dagegen ein
            Energiedefizit:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{def},i}=\max(0,E_{\mathrm{Last},i}-E_{\mathrm{PV},i})`}
          />
          <MethodikExampleBox>
            <MethodikP>
              PV-Erzeugung: 2,0&nbsp;kWh innerhalb von 15&nbsp;Minuten.
            </MethodikP>
            <MethodikP>Elektrischer Energiebedarf: 0,5&nbsp;kWh.</MethodikP>
            <MethodikP>Direkter PV-Verbrauch: 0,5&nbsp;kWh.</MethodikP>
            <MethodikP>
              Verbleibender PV-Überschuss vor Berücksichtigung des
              Hilfsenergiebedarfs: 1,5&nbsp;kWh.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikP>
            Bei der PV-Überschussladung des Elektroautos wird die flexible
            Fahrzeugladung in einem zusätzlichen Berechnungspfad berücksichtigt.
            Siehe <DocLink href="#f-11">F-11</DocLink>.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-05 ——— */}
      <MethodikSubSection id="f-05" title="F-05 — Batterieladung">
        <MethodikMetric
          id="f-05-1"
          title="F-05.1 — Verfügbarer Speicherplatz"
        >
          <MethodikP>
            Der relative Ladezustand <MethodikMath math={String.raw`s_i`} />{" "}
            wird innerhalb der Simulation als dimensionslose Zahl geführt.
          </MethodikP>
          <MethodikP>Der verbleibende Speicherplatz ergibt sich aus:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{frei},i}=C(s_{\max}-s_i)`}
          />
          <MethodikP>
            Dabei bezeichnet <MethodikMath math={String.raw`C`} /> die
            modellierte nutzbare Speicherkapazität.
          </MethodikP>
          <MethodikP>
            Der maximale relative Ladezustand beträgt im Modell:
          </MethodikP>
          <MethodikMath display math={String.raw`s_{\max}=1`} />
          <MethodikP>
            Die nutzbare Speicherkapazität entspricht damit dem modellierten
            maximalen Energieinhalt.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-05-2"
          title="F-05.2 — Begrenzung der Ladeenergie"
        >
          <MethodikP>
            Nach der direkten Versorgung der Last und des berücksichtigten
            Hilfsenergiebedarfs wird die Ladeenergie durch drei Größen begrenzt:
          </MethodikP>
          <MethodikList
            items={[
              "verfügbaren PV-Überschuss;",
              "verbleibenden Speicherplatz, bezogen auf den Eingang des Ladepfades;",
              "maximale Ladeleistung innerhalb des Zeitintervalls.",
            ]}
          />
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{ch},i}=\min\left(E_{\mathrm{sur,rest},i},\frac{C(s_{\max}-s_i)}{\eta_{\mathrm{ch}}},P_{\mathrm{ch,max}}\Delta t\right)`}
          />
          <MethodikP>
            Der freie Speicherplatz{" "}
            <MethodikMath math={String.raw`E_{\mathrm{frei},i}`} /> ist
            gespeicherte Energie. Am Eingang des Ladepfades werden dafür{" "}
            <MethodikMath
              math={String.raw`E_{\mathrm{frei},i}/\eta_{\mathrm{ch}}`}
            />{" "}
            benötigt, weil die Ladeverluste vor dem Speicher entstehen (
            <DocLink href="#f-05-3">F-05.3</DocLink>). Ist dieser Term die
            kleinste der drei Größen, wird der Speicher im Zeitintervall genau
            gefüllt: Die gespeicherte Energie ist gleich{" "}
            <MethodikMath math={String.raw`E_{\mathrm{frei},i}`} />, der
            Ladezustand erreicht{" "}
            <MethodikMath math={String.raw`s_{\max}`} />. Eine nachträgliche
            Begrenzung des Ladezustands ist dafür nicht nötig; Energie entsteht
            oder verschwindet dabei nicht.
          </MethodikP>
          <MethodikP>
            Bis Batteriemodell 1.3.0 wurde der freie Speicherplatz direkt mit
            der Energie am Eingang des Ladepfades verglichen. Bei einer
            vollständigen Ladung wurden dadurch nur{" "}
            <MethodikMath
              math={String.raw`E_{\mathrm{frei},i}\cdot\eta_{\mathrm{ch}}`}
            />{" "}
            gespeichert, und der Speicher näherte sich dem vollen Ladezustand nur
            schrittweise an. Seit Batteriemodell 1.3.1 gilt die obige Grenze.
            Gespeicherte Berichte behalten die Werte des Modells, mit dem sie
            berechnet wurden.
          </MethodikP>
          <MethodikP>
            Mit Notstromreserve wird zuvor ein Defizit unterhalb der Reserve
            ausgeglichen (<DocLink href="#f-07-3">F-07.3</DocLink>). Der dafür
            eingesetzte PV-Überschuss ist in{" "}
            <MethodikMath math={String.raw`E_{\mathrm{sur,rest},i}`} /> nicht
            mehr enthalten, und die Ladeenergie der Reservenerhaltung verringert
            das gemeinsame Budget{" "}
            <MethodikMath math={String.raw`P_{\mathrm{ch,max}}\Delta t`} />.
          </MethodikP>
          <MethodikTable
            columns={SYMBOL_COLUMNS}
            rows={[
              [
                <MethodikMath key="ch" math={String.raw`E_{\mathrm{ch},i}`} />,
                "Energie am Eingang des Ladepfades",
                "kWh",
              ],
              [
                <MethodikMath
                  key="sur"
                  math={String.raw`E_{\mathrm{sur,rest},i}`}
                />,
                "Verbleibender PV-Überschuss",
                "kWh",
              ],
              [
                <MethodikMath key="c" math={String.raw`C`} />,
                "Nutzbare Speicherkapazität",
                "kWh",
              ],
              [
                <MethodikMath key="s" math={String.raw`s_i`} />,
                "Relativer Ladezustand nach Selbstentladung",
                "–",
              ],
              [
                <MethodikMath key="eta" math={String.raw`\eta_{\mathrm{ch}}`} />,
                "Wirkungsgrad des Ladepfades (F-05.3)",
                "–",
              ],
              [
                <MethodikMath
                  key="p"
                  math={String.raw`P_{\mathrm{ch,max}}`}
                />,
                "Maximale Ladeleistung",
                "kW",
              ],
              [
                <MethodikMath key="dt" math={String.raw`\Delta t`} />,
                "Zeitintervall",
                "h",
              ],
            ]}
          />
          <MethodikP>
            Die dargestellte Begrenzung beschreibt die aktuelle Implementierung
            von SPEICHERGRENZE. Sie ist keine allgemeingültige Gleichung für
            sämtliche Batteriesysteme.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-05-3"
          title="F-05.3 — Wirkungsgrad des Ladepfades"
        >
          <MethodikP>
            Der gesamte Ladewirkungsgrad wird als Produkt zweier konstanter
            Modellwirkungsgrade bestimmt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{ch}}=\eta_{\mathrm{PV\rightarrow Bat}}\cdot\eta_{\mathrm{chem,ch}}`}
          />
          <MethodikP>Mit den aktuell verwendeten Modellparametern:</MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{ch}}=0{,}98\cdot0{,}99=0{,}9702`}
          />
          <MethodikP>Die im Speicher aufgenommene Energie beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{stored},i}=E_{\mathrm{ch},i}\cdot\eta_{\mathrm{ch}}`}
          />
          <MethodikP>
            Füllt die Ladung den Speicher genau (
            <DocLink href="#f-05-2">F-05.2</DocLink>), gilt{" "}
            <MethodikMath
              math={String.raw`E_{\mathrm{stored},i}=E_{\mathrm{frei},i}`}
            />
            ; das ist dieselbe Beziehung, nach{" "}
            <MethodikMath math={String.raw`E_{\mathrm{ch},i}`} /> aufgelöst.
          </MethodikP>
          <MethodikP>Die Verluste des Ladepfades ergeben sich aus:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{loss,ch},i}=E_{\mathrm{ch},i}-E_{\mathrm{stored},i}`}
          />
          <MethodikAssumptionBox>
            <MethodikP>
              Die verwendeten Wirkungsgrade sind konstante Modellparameter von
              SPEICHERGRENZE.
            </MethodikP>
            <MethodikP>
              Eine gerätespezifische Wirkungsgradkennlinie in Abhängigkeit von
              der momentanen Ladeleistung wird dadurch nicht abgebildet.
            </MethodikP>
            <MethodikP>
              Messwerte von 26 kommerziellen PV-Batteriesystemen
              (Batteriewirkungsgrad 87,9&nbsp;% bis 98,0&nbsp;%, Mittelwert
              96,0&nbsp;%) veröffentlichen Orth et al.{" "}
              <MethodikCite
                n={14}
                citeId="f-05-orth-wirkungsgrade"
                note="S. 9–10 und 14"
              />{" "}
              Die Modellwirkungsgrade wurden nicht aus diesen Messwerten
              abgeleitet. Die Einordnung steht im Dokument{" "}
              <DocLink href="/methodik/physikalisches-speichermodell#wirkungsgrade-und-umwandlungsverluste">
                Physikalisches Speichermodell
              </DocLink>
              , Abschnitt 06.
            </MethodikP>
          </MethodikAssumptionBox>
        </MethodikMetric>

        <MethodikMetric
          id="f-05-4"
          title="F-05.4 — Maximale Lade- und Entladeleistung"
        >
          <MethodikP>
            Für die aktuelle Batterieparametrisierung wird eine vereinfachte
            kapazitätsabhängige Leistungsgrenze verwendet:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`P_{\max}(C)=\begin{cases}2{,}5\;\mathrm{kW}, & C\leq5\;\mathrm{kWh}\\5{,}0\;\mathrm{kW}, & C>5\;\mathrm{kWh}\end{cases}`}
          />
          <MethodikP>
            Innerhalb eines 15-Minuten-Intervalls entspricht dies:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\max}=P_{\max}\cdot0{,}25`}
          />
          <MethodikP>
            Bei einer Leistungsgrenze von 2,5&nbsp;kW beträgt die maximal
            umsetzbare Energie 0,625&nbsp;kWh.
          </MethodikP>
          <MethodikP>
            Bei einer Leistungsgrenze von 5&nbsp;kW beträgt sie 1,25&nbsp;kWh.
          </MethodikP>
          <MethodikP>
            Diese Werte sind Modellannahmen und keine verbindlichen technischen
            Leistungsgrenzen realer Batteriespeicher.
          </MethodikP>
        </MethodikMetric>

        <MethodikExampleBox title="Vollständiger Ladepfad">
          <MethodikP>PV-Leistung: 8&nbsp;kW.</MethodikP>
          <MethodikP>Mittlere Verbraucherleistung: 2&nbsp;kW.</MethodikP>
          <MethodikP>Nutzbare Speicherkapazität: 10&nbsp;kWh.</MethodikP>
          <MethodikP>Ladezustand nach Selbstentladung: 40&nbsp;%.</MethodikP>
          <MethodikP>Maximale Ladeleistung: 5&nbsp;kW.</MethodikP>
          <MethodikP>Dauer: 15&nbsp;Minuten.</MethodikP>
          <MethodikTable
            columns={[
              { key: "flow", header: "Energiefluss" },
              { key: "e", header: "Energie", numeric: true },
            ]}
            rows={[
              ["PV-Erzeugung", "2,00000 kWh"],
              ["Direkter Verbrauch", "0,50000 kWh"],
              ["PV-seitig gedeckte Hilfsenergie", "0,00375 kWh"],
              ["Verfügbarer PV-Überschuss", "1,49625 kWh"],
              ["Energie am Ladepfad", "1,25000 kWh"],
              ["Gespeicherte Energie", "1,21275 kWh"],
              ["Ladeverluste", "0,03725 kWh"],
              ["Verbleibende Netzeinspeisung", "0,24625 kWh"],
            ]}
            rowHeaders
          />
          <MethodikP>
            Der verbleibende Speicherplatz beträgt vor der Ladung 6&nbsp;kWh.
          </MethodikP>
          <MethodikP>
            Die Ladung wird in diesem Beispiel durch die maximale Ladeleistung
            begrenzt.
          </MethodikP>
          <MethodikP>Der neue Ladezustand beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`s_{\mathrm{neu}}=\frac{4+1{,}21275}{10}=0{,}521275`}
          />
          <MethodikP>Das entspricht rund 52,13&nbsp;%.</MethodikP>
          <MethodikP>
            Das Beispiel betrachtet einen einzelnen Ladezeitschritt ohne
            zusätzliche flexible Fahrzeugladung.
          </MethodikP>
        </MethodikExampleBox>
        <MethodikP>
          Interaktive Untersuchung desselben Intervalls:{" "}
          <DocLink href="#batterie-intervall-demo">
            Energieflüsse im Batteriespeicher
          </DocLink>
          .
        </MethodikP>
      </MethodikSubSection>

      <MethodikSubSection
        id="batterie-intervall-demo"
        title="Energieflüsse im Batteriespeicher – interaktives Rechenbeispiel"
      >
        <MethodikP>
          Untersuchen Sie anhand eines einzelnen Zeitintervalls, wie sich
          PV-Erzeugung, Stromverbrauch, Speicherkapazität und Ladezustand auf die
          Energieflüsse auswirken. Das Beispiel verwendet die Modellparameter von
          SPEICHERGRENZE.
        </MethodikP>
        <MethodikP>
          Die zugrunde liegenden Beziehungen sind in{" "}
          <DocLink href="#f-05">F-05 — Batterieladung</DocLink> und{" "}
          <DocLink href="#f-06">F-06 — Batterieentladung</DocLink> dokumentiert.
        </MethodikP>
        <MethodikBatteryIntervalDemo />
        <MethodikLimitsBox title="Modellgrenze">
          <MethodikP>
            Das Rechenbeispiel betrachtet ein einzelnes 15-Minuten-Intervall. Der
            eingegebene Ladezustand entspricht dem Zustand nach Berücksichtigung
            der Selbstentladung. Eine flexible Fahrzeugladung und der
            vollständige Jahresbetrieb werden in dieser Demonstration nicht
            abgebildet.
          </MethodikP>
        </MethodikLimitsBox>
      </MethodikSubSection>

      {/* ——— F-06 ——— */}
      <MethodikSubSection id="f-06" title="F-06 — Batterieentladung">
        <MethodikMetric
          id="f-06-1"
          title="F-06.1 — Verfügbare Speicherenergie"
        >
          <MethodikP>
            Die für die reguläre Entladung verfügbare interne Energie wird durch
            den aktuellen Ladezustand und die untere Betriebsgrenze bestimmt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{verf},i}=\max(0,C(s_i-s_{\min}))`}
          />
          <MethodikP>
            Die untere Betriebsgrenze berücksichtigt eine gegebenenfalls
            konfigurierte Notstromreserve.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-06-2"
          title="F-06.2 — Wirkungsgrad des Entladepfades"
        >
          <MethodikP>
            Der gesamte Entladewirkungsgrad ergibt sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{dis}}=\eta_{\mathrm{chem,dis}}\cdot\eta_{\mathrm{Bat\rightarrow AC}}`}
          />
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{dis}}=0{,}99\cdot0{,}98=0{,}9702`}
          />
        </MethodikMetric>

        <MethodikMetric
          id="f-06-3"
          title="F-06.3 — Begrenzung der Entladeenergie"
        >
          <MethodikP>
            Die maximal zur Verfügung stellbare AC-seitige Energie wird durch
            den verbleibenden Energiebedarf, den verfügbaren Speicherinhalt und
            die Entladeleistungsgrenze bestimmt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,AC},i}=\min\left(E_{\mathrm{Bedarf},i},E_{\mathrm{verf},i}\eta_{\mathrm{dis}},P_{\mathrm{dis,max}}\Delta t\right)`}
          />
          <MethodikP>
            Die tatsächlich dem internen Speicherenergieinhalt entnommene
            Energie beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{entnommen},i}=\frac{E_{\mathrm{dis,AC},i}}{\eta_{\mathrm{dis}}}`}
          />
          <MethodikP>
            Die Verluste des gesamten Entladepfades ergeben sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{loss,dis},i}=E_{\mathrm{entnommen},i}-E_{\mathrm{dis,AC},i}`}
          />
          <MethodikInfoBox title="Abgrenzung">
            <MethodikP>
              Die intern entnommene Speicherenergie ist nicht identisch mit der
              für das Dimensionierungskriterium verwendeten DC-seitigen
              Entladeenergie.
            </MethodikP>
            <MethodikP>
              Die entsprechende Definition der DC-Vollzyklen wird in{" "}
              <DocLink href="#f-09">F-09</DocLink> erläutert.
            </MethodikP>
          </MethodikInfoBox>
        </MethodikMetric>

        <MethodikExampleBox>
          <MethodikP>
            Der Batteriespeicher stellt AC-seitig 1&nbsp;kWh zur Verfügung.
          </MethodikP>
          <MethodikP>
            Der gesamte Entladewirkungsgrad beträgt 97,02&nbsp;%.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{entnommen}}=\frac{1}{0{,}9702}\approx1{,}0307\;\mathrm{kWh}`}
          />
          <MethodikP>
            Die Entladeverluste betragen in diesem vereinfachten Beispiel rund
            0,0307&nbsp;kWh.
          </MethodikP>
        </MethodikExampleBox>
        <MethodikP>
          Interaktive Untersuchung eines Entladeintervalls:{" "}
          <DocLink href="#batterie-intervall-demo">
            Energieflüsse im Batteriespeicher
          </DocLink>
          .
        </MethodikP>
      </MethodikSubSection>

      {/* ——— F-07 ——— */}
      <MethodikSubSection
        id="f-07"
        title="F-07 — Ladezustand, Selbstentladung und Betriebsgrenzen"
      >
        <MethodikMetric
          id="f-07-1"
          title="F-07.1 — Fortschreibung des Ladezustands"
        >
          <MethodikP>
            Der relative Ladezustand wird über die Änderung des gespeicherten
            Energieinhalts fortgeschrieben.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`s_{i+1}=s_i^*+\frac{E_{\mathrm{stored},i}-E_{\mathrm{entnommen},i}}{C}`}
          />
          <MethodikP>
            Dabei bezeichnet <MethodikMath math={String.raw`s_i^*`} /> den
            Ladezustand nach Berücksichtigung der Selbstentladung und vor dem
            jeweiligen Lade- oder Entladevorgang.
          </MethodikP>
          <MethodikP>
            Die Lade- und Entladegrenzen werden innerhalb der Simulation
            berücksichtigt.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="f-07-2" title="F-07.2 — Selbstentladung">
          <MethodikP>
            SPEICHERGRENZE verwendet eine konstante monatliche
            Selbstentladungsrate von:
          </MethodikP>
          <MethodikMath display math={String.raw`r_m=0{,}01`} />
          <MethodikP>
            Die entsprechende stündliche Restenergiequote ergibt sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`f_h=(1-r_m)^{1/\overline{h}_m}`}
          />
          <MethodikP>
            Dabei bezeichnet{" "}
            <MethodikMath math={String.raw`\overline{h}_m`} /> die im Modell
            verwendete mittlere Monatsdauer in Stunden.
          </MethodikP>
          <MethodikP>
            Die mittlere Monatsdauer beträgt im Modell 730 Stunden (8.760 Stunden
            / 12 Monate).
          </MethodikP>
          <MethodikP>
            Für ein Zeitintervall der Dauer{" "}
            <MethodikMath math={String.raw`\Delta t`} /> gilt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`s_i^*=s_i\cdot f_h^{\Delta t}`}
          />
          <MethodikP>
            Die innerhalb des Zeitintervalls durch Selbstentladung verlorene
            Energie ergibt sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SD},i}=C(s_i-s_i^*)`}
          />
          <MethodikP>
            Die Selbstentladungsrate ist eine eigene Modellannahme.
            Temperaturabhängige und gerätespezifische Selbstentladungsverläufe
            werden durch diesen konstanten Parameter nicht individuell
            abgebildet.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="f-07-3" title="F-07.3 — Notstromreserve">
          <MethodikP>
            Die konfigurierte Notstromreserve wird in eine relative untere
            Entladegrenze umgerechnet:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`s_{\min}=\min\left(1,\max\left(0,\frac{E_{\mathrm{Reserve}}}{C}\right)\right)`}
          />
          <MethodikP>
            Bei einer nutzbaren Kapazität von 10&nbsp;kWh und einer Reserve von
            2&nbsp;kWh ergibt sich:
          </MethodikP>
          <MethodikMath display math={String.raw`s_{\min}=0{,}2`} />
          <MethodikP>
            Die untere reguläre Entladegrenze beträgt somit 20&nbsp;%.
          </MethodikP>
          <MethodikP>
            Im Speichermodell ist die Notstromreserve keine zusätzliche
            Speicherkapazität. Sie ist ein Teil der nutzbaren Kapazität{" "}
            <MethodikMath math={String.raw`C`} /> und reduziert den für die
            gewöhnliche Entladung vorgesehenen Energieinhalt auf{" "}
            <MethodikMath math={String.raw`C-E_{\mathrm{Reserve}}`} />.
          </MethodikP>
          <MethodikP>
            Bei der Dimensionierung wird die Reserve deshalb als zusätzlicher
            Kapazitätsbedarf behandelt: Die technische Speichergrenze wird ohne
            Reserve bestimmt, die empfohlene Anfangskapazität enthält sie
            zusätzlich (
            <DocLink href="#f-09-3">F-09.3</DocLink>).
          </MethodikP>
          <MethodikP>
            <strong>Reservenerhaltung (ab Batteriemodell 1.3.0).</strong> Die
            Selbstentladung wirkt auf den gesamten Energieinhalt einschließlich
            der Reserve (<DocLink href="#f-07-2">F-07.2</DocLink>). Ein dadurch
            entstehendes Defizit unterhalb der Reserve wird im selben
            Zeitintervall ausgeglichen – vorrangig durch PV-Überschuss, bei
            Bedarf durch Netzstrom. Netzstrom wird ausschließlich hierfür
            geladen, nicht für den regulären Betrieb:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`D_i=\max\left(0,\;E_{\mathrm{Res,eff}}-C\,s_i^*\right),\qquad E_{\mathrm{Res,eff}}=\min\left(E_{\mathrm{Reserve}},\,C\,s_{\max}\right)`}
          />
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV,Res},i}=\min\left(E_{\mathrm{sur,Aux},i},\,\frac{D_i}{\eta_{\mathrm{ch}}},\,P_{\mathrm{ch,max}}\Delta t\right)`}
          />
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Netz,Res},i}=\min\left(\frac{D_i}{\eta_{\mathrm{ch}}}-E_{\mathrm{PV,Res},i},\,P_{\mathrm{ch,max}}\Delta t-E_{\mathrm{PV,Res},i}\right)`}
          />
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{stored,Res},i}=\eta_{\mathrm{ch}}\left(E_{\mathrm{PV,Res},i}+E_{\mathrm{Netz,Res},i}\right)\le D_i`}
          />
          <MethodikTable
            columns={SYMBOL_COLUMNS}
            rows={[
              [<MethodikMath key="d" math={String.raw`D_i`} />, "Defizit unterhalb der Reserve nach Selbstentladung", "kWh"],
              [<MethodikMath key="suraux" math={String.raw`E_{\mathrm{sur,Aux},i}`} />, "PV-Überschuss nach Versorgung der Last und des Hilfsenergiebedarfs", "kWh"],
              [<MethodikMath key="reff" math={String.raw`E_{\mathrm{Res,eff}}`} />, "Wirksame Reserve, höchstens der modellierte Energieinhalt", "kWh"],
              [<MethodikMath key="pvres" math={String.raw`E_{\mathrm{PV,Res},i}`} />, "PV-Überschuss zur Reservenerhaltung (Teil der PV-Energie zur Batterieladung)", "kWh"],
              [<MethodikMath key="netzres" math={String.raw`E_{\mathrm{Netz,Res},i}`} />, "Netzbezug zur Reservenerhaltung (Teil des gesamten Netzbezugs)", "kWh"],
              [<MethodikMath key="stres" math={String.raw`E_{\mathrm{stored,Res},i}`} />, "Wiederhergestellter Energieinhalt (Teil von E_stored in F-07.1)", "kWh"],
            ]}
          />
          <MethodikP>
            Für Netzstrom wird derselbe Ladewirkungsgrad{" "}
            <MethodikMath math={String.raw`\eta_{\mathrm{ch}}`} /> wie für
            PV-Ladung angenommen (<DocLink href="#f-05-3">F-05.3</DocLink>). Der
            Ladezustand wird nie nach oben gesetzt; die Energie wird über den
            Ladepfad zugeführt und mit ihren Verlusten bilanziert. Reicht die
            Ladeleistung nicht aus, bleibt ein Restdefizit, das in späteren
            Zeitintervallen ausgeglichen wird. Die äquivalenten Vollzyklen
            werden weiterhin aus der Entladung bestimmt; die Reservenerhaltung
            erzeugt keine Vollzyklen.
          </MethodikP>
          <MethodikExampleBox>
            <MethodikP>
              Reserve 2&nbsp;kWh ohne Last und ohne PV: Je Viertelstunde gehen
              rund 0,007&nbsp;Wh durch Selbstentladung verloren. Über ein Jahr
              werden etwa 0,241&nbsp;kWh wiederhergestellt; dafür sind
              0,241&nbsp;/&nbsp;0,9702&nbsp;≈&nbsp;0,249&nbsp;kWh Netzstrom
              nötig.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikLimitsBox title="Modellgrenze">
            <MethodikP>
              Die Reserve stellt keine Garantie für einen jederzeit tatsächlich
              vorhandenen Energieinhalt dar. Die Simulation setzt eine
              entsprechende Ladefunktion des Speichersystems voraus; die
              tatsächliche Notstromfähigkeit wird nicht geprüft.
            </MethodikP>
            <MethodikP>
              Ist die Reserve größer als der modellierte Energieinhalt (etwa bei
              gealterter Kapazität), gilt die wirksame Reserve{" "}
              <MethodikMath math={String.raw`E_{\mathrm{Res,eff}}`} />; eine
              reguläre Entladung findet dann nicht statt.
            </MethodikP>
            <MethodikP>
              Berichte mit Batteriemodell 1.2.0 oder älter wurden ohne
              Reservenerhaltung berechnet: Dort konnte der Ladezustand durch
              Selbstentladung leicht unter die Reserve sinken und wurde nur durch
              spätere PV-Ladung wieder angehoben. Gespeicherte Berichte werden
              nicht neu berechnet.
            </MethodikP>
          </MethodikLimitsBox>
        </MethodikMetric>

        <MethodikMetric id="f-07-4" title="F-07.4 — Anfangsbedingungen">
          <MethodikP>
            Die Simulation verwendet die definierte untere Betriebsgrenze als
            anfänglichen Ladezustand des jeweiligen Speicherjahres.
          </MethodikP>
          <MethodikP>
            Die historischen Wetterjahre werden unabhängig voneinander bewertet.
          </MethodikP>
          <MethodikP>
            Sie bilden keinen zusammenhängenden Alterungsverlauf des
            Batteriespeichers über 15 Kalenderjahre ab.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-08 ——— */}
      <MethodikSubSection
        id="f-08"
        title="F-08 — Systemverbrauch und Energieverluste"
      >
        <MethodikMetric id="f-08-1" title="F-08.1 — Hilfsenergiebedarf">
          <MethodikP>
            Die modellierte konstante Leistungsaufnahme des Speichersystems
            beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`P_{\mathrm{Aux}}=15\;\mathrm{W}`}
          />
          <MethodikP>
            Die entsprechende Energie innerhalb eines Zeitintervalls ergibt sich
            aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux},i}=\frac{P_{\mathrm{Aux}}}{1000}\cdot\Delta t`}
          />
          <MethodikP>Für 15 Minuten:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux},i}=0{,}00375\;\mathrm{kWh}`}
          />
          <MethodikP>Für ein Modelljahr:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux},a}=35\,040\cdot0{,}00375=131{,}4\;\mathrm{kWh}`}
          />
          <MethodikP>
            Die Hilfsenergie kann im Modell durch die PV-Anlage, den Heimspeicher
            oder das Stromnetz gedeckt werden:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux}}=E_{\mathrm{PV\rightarrow Aux}}+E_{\mathrm{Bat\rightarrow Aux}}+E_{\mathrm{Netz\rightarrow Aux}}`}
          />
        </MethodikMetric>

        <MethodikMetric
          id="f-08-2"
          title="F-08.2 — Rechnerischer Roundtrip-Wirkungsgrad"
        >
          <MethodikP>
            Aus den konstanten Lade- und Entladewirkungsgraden ergibt sich der
            rechnerische Wirkungsgrad eines vollständigen energetischen Lade-
            und Entladepfades:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{RT}}=\eta_{\mathrm{ch}}\cdot\eta_{\mathrm{dis}}`}
          />
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{RT}}=0{,}9702^2=0{,}94128804`}
          />
          <MethodikP>
            Der rechnerische Roundtrip-Wirkungsgrad beträgt damit rund
            94,13&nbsp;%.
          </MethodikP>
          <MethodikLimitsBox title="Modellgrenze">
            <MethodikP>
              Dieser Wert berücksichtigt weder den zusätzlichen
              Hilfsenergiebedarf noch die zeitabhängige Selbstentladung.
            </MethodikP>
            <MethodikP>
              Er entspricht deshalb nicht zwangsläufig dem über ein
              vollständiges Betriebsjahr erreichten energetischen
              Systemwirkungsgrad.
            </MethodikP>
          </MethodikLimitsBox>
        </MethodikMetric>

        <MethodikMetric
          id="f-08-3"
          title="F-08.3 — Gesamte Batterieverluste"
        >
          <MethodikP>
            Die gesamten modellierten Batterieverluste ergeben sich aus der
            Summe der Lade-, Entlade- und Selbstentladungsverluste:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Verlust,Bat}}=\sum_i\left(E_{\mathrm{loss,ch},i}+E_{\mathrm{loss,dis},i}+E_{\mathrm{SD},i}\right)`}
          />
          <MethodikP>
            Der Hilfsenergiebedarf wird getrennt ausgewiesen.
          </MethodikP>
          <MethodikP>
            Er darf nicht ohne Berücksichtigung der jeweiligen
            Bilanzierungsgrenze mit den bereits erfassten Speicherverlusten
            vermischt werden.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-09 ——— */}
      <MethodikSubSection id="f-09" title="F-09 — Speicherdimensionierung">
        <MethodikMetric
          id="f-09-1"
          title="F-09.1 — Äquivalente DC-Vollzyklen"
        >
          <MethodikP>
            Die technische Speicherauslastung wird anhand der durchschnittlichen
            jährlichen DC-seitig abgegebenen Batterieenergie bestimmt.
          </MethodikP>
          <MethodikP>
            Die wissenschaftliche Grundlage bildet die Definition nach Weniger,
            Gleichung (4.9), Seite 31.
            <MethodikCite
              n={2}
              citeId="f-09-weniger-4-9"
              note="Gl. 4.9, S. 31"
            />
          </MethodikP>
          <MethodikP>
            In SPEICHERGRENZE wird die entsprechende DC-Energie aus der
            AC-seitigen Entladung und den Verlusten des Umwandlungspfades
            Batterie → AC bestimmt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\overline{E_{\mathrm{dis,DC}}}=\overline{E_{\mathrm{dis,AC}}}+\overline{E_{\mathrm{loss,Bat\rightarrow AC}}}`}
          />
          <MethodikP>
            Die äquivalenten DC-Vollzyklen ergeben sich daraus zu:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}(C)=\frac{\overline{E_{\mathrm{dis,DC}}}}{C}`}
          />
          <MethodikP>
            Bei einem konstanten Umwandlungswirkungsgrad von 98&nbsp;% gilt in
            der aktuellen Implementierung:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}(C)=\frac{\overline{E_{\mathrm{dis,AC}}}}{0{,}98C}`}
          />
          <MethodikP>
            Der chemische Entladewirkungsgrad von 99&nbsp;% ist Bestandteil der
            internen Energiefortschreibung, aber nicht zusätzlich im Nenner
            dieser Dimensionierungskennzahl enthalten.
          </MethodikP>
          <MethodikP>
            Kennzahlendefinition:{" "}
            <DocLink href="#aequivalente-dc-vollzyklen">
              Äquivalente DC-Vollzyklen
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-09-2"
          title="F-09.2 — Technische Speichergrenze"
        >
          <MethodikP>
            Die untersuchten nutzbaren Speicherkapazitäten bilden die Menge:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\mathcal{C}=\{3,4,\ldots,30\}\;\mathrm{kWh}`}
          />
          <MethodikP>
            Für dieses Kriterium wird jede Kapazität ohne Notstromreserve
            simuliert (<MethodikMath math={String.raw`E_{\mathrm{Reserve}}=0`} />),
            auch wenn eine Reserve gewählt ist. Die technische Speichergrenze
            hängt deshalb nicht von der gewählten Notstromreserve ab.
          </MethodikP>
          <MethodikP>
            Die Menge der Kapazitäten, die das Auslastungskriterium erfüllen,
            lautet:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\mathcal{C}_{250}=\{C\in\mathcal{C}:n_{\mathrm{DC}}(C)\geq250\}`}
          />
          <MethodikP>
            Falls diese Menge nicht leer ist, ergibt sich die technische
            Speichergrenze zu:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`C_{\mathrm{tech}}=\max(\mathcal{C}_{250})`}
          />
          <MethodikP>
            Ist die Menge leer, wird keine technische Speichergrenze auf
            Grundlage dieses Kriteriums ausgewiesen.
          </MethodikP>
          <MethodikAssumptionBox>
            <MethodikP>
              Die Schwelle von 250 äquivalenten DC-Vollzyklen pro Jahr wird als
              eigenes technisches Auslastungskriterium verwendet.
            </MethodikP>
            <MethodikP>
              Sie orientiert sich an der Empfehlung der Verbraucherzentrale
              Rheinland-Pfalz zur Speicherauslastung.
              <MethodikCite n={3} citeId="f-09-vz-auslastung" />
            </MethodikP>
            <MethodikP>
              Sie stellt keine allgemeingültige physikalische Grenze und keinen
              Nachweis eines wirtschaftlichen Optimums dar.
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikP>
            Kennzahlendefinition:{" "}
            <DocLink href="#technische-speichergrenze">
              Technische Speichergrenze
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-09-3"
          title="F-09.3 — Empfohlene Anfangskapazität"
        >
          <MethodikP>
            Nach zehn Jahren soll die technische Speichergrenze zuzüglich einer
            gewählten Notstromreserve als nutzbare Kapazität verbleiben:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`C_{\mathrm{Ziel}}=C_{\mathrm{tech}}+E_{\mathrm{Reserve}}`}
          />
          <MethodikP>
            Für die planerische Berücksichtigung einer verbleibenden nutzbaren
            Kapazität von 80&nbsp;% nach zehn Jahren wird folgende Beziehung
            verwendet:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`C_{\mathrm{Anfang}}=\left\lceil\frac{C_{\mathrm{tech}}+E_{\mathrm{Reserve}}}{f_{\mathrm{Rest}}}\right\rceil`}
          />
          <MethodikMath
            display
            math={String.raw`f_{\mathrm{Rest}}=0{,}80`}
          />
          <MethodikP>
            Nur dieses Endergebnis wird auf volle Kilowattstunden aufgerundet;
            die Notstromreserve geht ungerundet ein. Ohne Notstromreserve gilt{" "}
            <MethodikMath math={String.raw`E_{\mathrm{Reserve}}=0`} />. Damit
            gilt nach zehn Jahren{" "}
            <MethodikMath
              math={String.raw`f_{\mathrm{Rest}}\,C_{\mathrm{Anfang}}-E_{\mathrm{Reserve}}\geq C_{\mathrm{tech}}`}
            />
            : Oberhalb der fest in kWh angenommenen Reserve bleibt mindestens
            die technische Speichergrenze für den täglichen Betrieb.
          </MethodikP>
          <MethodikExampleBox>
            <MethodikMath
              display
              math={String.raw`C_{\mathrm{tech}}=10\;\mathrm{kWh}`}
            />
            <MethodikMath
              display
              math={String.raw`C_{\mathrm{Anfang}}=\left\lceil\frac{10}{0{,}80}\right\rceil=13\;\mathrm{kWh}`}
            />
            <MethodikP>Mit einer Notstromreserve von 2&nbsp;kWh:</MethodikP>
            <MethodikMath
              display
              math={String.raw`C_{\mathrm{Anfang}}=\left\lceil\frac{10+2}{0{,}80}\right\rceil=15\;\mathrm{kWh},\qquad 0{,}80\cdot15-2=10\;\mathrm{kWh}`}
            />
          </MethodikExampleBox>
          <MethodikP>
            Die Trennung von technischer Speichergrenze und zusätzlicher
            Notstromreserve ist die Planungsmethodik von SPEICHERGRENZE. Sie
            folgt der Beobachtung, dass ersatzstromfähige PV-Speichersysteme
            oftmals über eine zusätzliche Kapazitätsreserve verfügen, die im
            Normalbetrieb nicht genutzt wird.
            <MethodikCite n={13} citeId="f-09-orth-reserve" note="S. 17" />{" "}
            Die Reservegröße, das 250-Zyklen-Kriterium und diese Formel stammen
            nicht aus dieser Veröffentlichung.
          </MethodikP>
          <MethodikP>
            Eigenverbrauch, Autarkie, Netzbezug und Einspeisung werden für den
            Speicher mit der festen Notstromreserve simuliert. Die äquivalenten
            DC-Vollzyklen beziehen sich weiterhin auf die gesamte nutzbare
            Kapazität (<DocLink href="#f-09-1">F-09.1</DocLink>). Ein Speicher
            mit zusätzlicher Notstromreserve erreicht deshalb oft weniger als
            250 Vollzyklen pro Jahr; das ist erwartet und stellt die technische
            Speichergrenze nicht in Frage.
          </MethodikP>
          <MethodikP>
            Diese Beziehung ist eine planerische Kapazitätskorrektur und keine
            dynamische Simulation der Batteriealterung.
          </MethodikP>
          <MethodikP>
            Die zugrunde liegende Restkapazitätsannahme orientiert sich unter
            anderem an den in der Stromspeicher-Inspektion 2026 diskutierten
            Garantiebedingungen.
            <MethodikCite n={4} citeId="f-09-inspektion" note="S. 49" />
          </MethodikP>
          <MethodikP>
            Weiterführende Definitionen:{" "}
            <DocLink href="#technische-speichergrenze">
              Technische Speichergrenze
            </DocLink>{" "}
            und{" "}
            <DocLink href="#empfohlene-anfangskapazitaet">
              Empfohlene Anfangskapazität
            </DocLink>{" "}
            im Abschnitt Kennzahlen.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-10 ——— */}
      <MethodikSubSection id="f-10" title="F-10 — Haushaltslastprofil H25">
        <MethodikMetric
          id="f-10-1"
          title="F-10.1 — Saisonale Dynamisierung"
        >
          <MethodikP>
            Das BDEW-Standardlastprofil H25 wird in seiner entdynamisierten Form
            bereitgestellt.
          </MethodikP>
          <MethodikP>
            Zur Abbildung des saisonalen Verlaufs wird die vom BDEW
            veröffentlichte Dynamisierungsfunktion verwendet:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\begin{aligned}F(t)={}&-3{,}92\cdot10^{-10}t^4\\&+3{,}20\cdot10^{-7}t^3\\&-7{,}02\cdot10^{-5}t^2\\&+2{,}10\cdot10^{-3}t\\&+1{,}24\end{aligned}`}
          />
          <MethodikP>
            Dabei bezeichnet <MethodikMath math={String.raw`t`} /> den Tag des
            Modelljahres.
          </MethodikP>
          <MethodikP>
            Der dynamisierte Viertelstundenwert ergibt sich grundsätzlich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`x_i=x_{0,i}\cdot F(t_i)`}
          />
          <MethodikP>
            Die Implementierung berücksichtigt die festgelegte
            Referenzskalierung der H25-Daten sowie die Rundung des
            Dynamisierungsfaktors auf vier und des resultierenden Profilwerts
            auf drei Nachkommastellen.
          </MethodikP>
          <MethodikSourceBox>
            <MethodikP>
              BDEW (2025): Hinweise zu den aktualisierten Standardlastprofilen
              Strom. Anwendungshilfe vom 17.&nbsp;März 2025, Abschnitt 2.1,
              Seiten 3–4.
              <MethodikCite n={7} citeId="f-10-bdew" note="Abschn. 2.1" />
            </MethodikP>
          </MethodikSourceBox>
          <MethodikInfoBox title="Abweichung der Modelljahreskonvention">
            <MethodikP>
              Während die BDEW-Anwendungshilfe für Schaltjahre bis zu 366
              Kalendertage vorsieht, verwendet SPEICHERGRENZE ein einheitliches
              Modelljahr mit 365 Tagen.
            </MethodikP>
            <MethodikP>
              Die Dynamisierungsfunktion wird dementsprechend auf die
              modellierte Tagesnummer angewendet.
            </MethodikP>
          </MethodikInfoBox>
        </MethodikMetric>

        <MethodikMetric
          id="f-10-2"
          title="F-10.2 — Normierung auf den Jahresverbrauch"
        >
          <MethodikP>
            Das Lastprofil wird auf den vom Anwender angegebenen jährlichen
            Haushaltsstromverbrauch normiert.
          </MethodikP>
          <MethodikP>
            Mit den dynamisierten Profilgewichten{" "}
            <MethodikMath math={String.raw`w_i`} /> ergibt sich:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{HH},i}=w_i\frac{E_{\mathrm{HH},a}}{\sum_{j=1}^{N}w_j}`}
          />
          <MethodikP>
            Damit gilt bis auf numerische Gleitkommaabweichungen:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\sum_{i=1}^{N}E_{\mathrm{HH},i}=E_{\mathrm{HH},a}`}
          />
          <MethodikP>
            Die Dynamisierung verändert die zeitliche Verteilung des
            Stromverbrauchs. Sie verändert nicht den vorgegebenen
            Jahresenergiebedarf.
          </MethodikP>
          <MethodikLimitsBox title="Modellgrenze">
            <MethodikP>
              Das Profil H25 basiert auf aggregierten Bilanzierungsdaten. Es ist
              kein individuell gemessener Lastgang des untersuchten Haushalts.
            </MethodikP>
            <MethodikP>
              Der BDEW weist außerdem darauf hin, dass das Profil bereits einen
              begrenzten Einfluss von PV-Eigenversorgung aus dem
              Kalibrierungszeitraum enthält.
            </MethodikP>
          </MethodikLimitsBox>
          <MethodikP>
            Weiterführende Dokumentation:{" "}
            <DocLink href="/methodik/haushaltslastprofil-h25">
              Haushaltslastprofil H25
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-11 ——— */}
      <MethodikSubSection
        id="f-11"
        title="F-11 — Elektroauto und PV-Überschussladen"
      >
        <MethodikMetric
          id="f-11-1"
          title="F-11.1 — Jährlicher Fahrenergiebedarf"
        >
          <MethodikP>
            Der rechnerische jährliche Fahrenergiebedarf ergibt sich
            grundsätzlich aus der angegebenen Fahrleistung und dem spezifischen
            Energieverbrauch:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Fahrt},a}=\frac{d_a\cdot e_{100}}{100}`}
          />
          <MethodikTable
            columns={SYMBOL_COLUMNS}
            rows={[
              [
                <MethodikMath key="d" math={String.raw`d_a`} />,
                "Jährliche Fahrleistung",
                "km/a",
              ],
              [
                <MethodikMath key="e" math={String.raw`e_{100}`} />,
                "Energieverbrauch je 100 km",
                "kWh/100 km",
              ],
              [
                <MethodikMath
                  key="ef"
                  math={String.raw`E_{\mathrm{Fahrt},a}`}
                />,
                "Rechnerischer Fahrenergiebedarf",
                "kWh/a",
              ],
            ]}
          />
          <MethodikP>
            Die tatsächlich modellierte Heimladeenergie hängt zusätzlich von den
            Fahrprofilen, Anschlusszeiten, der Fahrzeugbatterie und einer
            gegebenenfalls berücksichtigten Arbeitsplatzladung ab.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-11-2"
          title="F-11.2 — Speicherabhängiger PV-Überschuss"
        >
          <MethodikP>
            Beim PV-Überschussladen mit Bedarfsabsicherung wird die flexible
            Fahrzeugladung in Abhängigkeit vom verbleibenden PV-Überschuss nach
            dem stationären Speicherbetrieb modelliert.
          </MethodikP>
          <MethodikP>
            Der für das Fahrzeug verfügbare PV-Überschuss ist deshalb abhängig
            von der betrachteten Heimspeicherkapazität:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{sur,EV},i}=E_{\mathrm{sur,EV},i}(C)`}
          />
          <MethodikP>
            Die Fahrzeugladung wird für die untersuchten Speicherszenarien und
            Wetterjahre entsprechend neu bestimmt.
          </MethodikP>
          <MethodikP>
            Die Modellierung berücksichtigt außerdem die Verfügbarkeit des
            Fahrzeugs, die Ladeleistungsgrenzen und den modellierten
            Energiebedarf vor den vorgesehenen Fahrten.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="f-11-3" title="F-11.3 — Mindestladeleistung">
          <MethodikP>
            Bei einem angenommenen Mindestladestrom von 6&nbsp;A und einer
            nominalen Spannung von 230&nbsp;V ergibt sich für die einphasige
            Ladung:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`P_{\min,1\phi}=230\cdot6=1380\;\mathrm{W}`}
          />
          <MethodikP>
            Für die dreiphasige Ladung bei symmetrischer Phasenbelastung:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`P_{\min,3\phi}=3\cdot230\cdot6=4140\;\mathrm{W}`}
          />
          <MethodikTable
            columns={[
              { key: "phase", header: "Phasenkonfiguration" },
              {
                key: "p",
                header: "Rechnerische Mindestleistung",
                numeric: true,
              },
            ]}
            rows={[
              ["Einphasig", "1,38 kW"],
              ["Dreiphasig", "4,14 kW"],
            ]}
            rowHeaders
          />
          <MethodikP>
            Die Modellierung der Phasenkonfiguration orientiert sich unter
            anderem an den technischen Grundlagen der Wallbox-Inspektion 2025
            der HTW Berlin.
            <MethodikCite n={8} citeId="f-11-wallbox" />
          </MethodikP>
          <MethodikP>
            Die Werte beschreiben die verwendeten nominalen Modellschwellen. Die
            tatsächliche Ladeleistung kann abhängig von Netzspannung, Fahrzeug
            und Wallbox abweichen.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="f-11-4" title="F-11.4 — Bedarfsabsicherung">
          <MethodikP>
            Reicht der verfügbare Solarstrom innerhalb der vorgesehenen
            Anschlusszeiten nicht aus, berücksichtigt die modellierte
            Ladestrategie die erforderliche Netzladung.
          </MethodikP>
          <MethodikP>
            Die Berechnung erfolgt unter Berücksichtigung der
            Ladeleistungsgrenzen, der Fahrzeugverfügbarkeit und des modellierten
            Fahrenergiebedarfs.
          </MethodikP>
          <MethodikP>
            Die Fahrzeugladung lässt sich deshalb nicht vollständig durch eine
            einzelne statische Jahresformel beschreiben.
          </MethodikP>
          <MethodikP>
            Sie wird anhand eines zeitabhängigen Berechnungsverfahrens bestimmt.
          </MethodikP>
          <MethodikAssumptionBox>
            <MethodikP>
              Der Heimspeicher wird bei der Verteilung des PV-Überschusses vor
              dem Elektroauto berücksichtigt.
            </MethodikP>
            <MethodikP>
              Diese Priorisierung ist eine eigene Betriebsannahme von
              SPEICHERGRENZE.
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikP>
            Weiterführende Dokumentation:{" "}
            <DocLink href="/methodik/elektroauto-ladeprofil">
              Elektroauto-Ladeprofil
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      {/* ——— F-12 ——— */}
      <MethodikSubSection id="f-12" title="F-12 — Statistische Auswertung">
        <MethodikMetric id="f-12-1" title="F-12.1 — Jahresenergie">
          <MethodikP>
            Die jährliche Energiegröße ergibt sich aus der Summe der einzelnen
            Zeitintervalle:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_y=\sum_{i=1}^{35\,040}E_{i,y}`}
          />
        </MethodikMetric>

        <MethodikMetric
          id="f-12-2"
          title="F-12.2 — Mittelwert über 15 Wetterjahre"
        >
          <MethodikP>
            Für jedes untersuchte Speicherszenario wird der arithmetische
            Mittelwert der jährlichen Energiegrößen bestimmt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\overline{E}=\frac{1}{15}\sum_{y=2006}^{2020}E_y`}
          />
          <MethodikP>
            Der Mittelwert dient der energetischen Bewertung unter
            unterschiedlichen historischen Wetterbedingungen.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-12-3"
          title="F-12.3 — Verhältnis gemittelter Energiegrößen"
        >
          <MethodikP>
            Die Eigenverbrauchsquote und der Autarkiegrad werden in der
            aktuellen Methodik aus den gemittelten jährlichen Energiemengen
            bestimmt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`q_{\mathrm{EV}}=100\frac{\overline{E_{\mathrm{EV}}}}{\overline{E_{\mathrm{PV}}}}`}
          />
          <MethodikMath
            display
            math={String.raw`a=100\frac{\overline{E_{\mathrm{EV}}}}{\overline{E_{\mathrm{Last}}}}`}
          />
          <MethodikP>
            Die Kennzahlen werden damit nicht als einfacher Mittelwert der
            einzelnen Jahresquoten bestimmt.
          </MethodikP>
          <MethodikP>
            Kennzahlendefinitionen:{" "}
            <DocLink href="#eigenverbrauchsquote">Eigenverbrauchsquote</DocLink>
            , <DocLink href="#autarkiegrad">Autarkiegrad</DocLink>.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-12-4"
          title="F-12.4 — Perzentile der Robustheitsanalyse"
        >
          <MethodikP>
            Die Ergebniswerte der Referenzhaushalte werden der Größe nach
            sortiert.
          </MethodikP>
          <MethodikP>
            Für ein Perzentil <MethodikMath math={String.raw`p`} /> und eine
            Stichprobe mit <MethodikMath math={String.raw`n`} /> Werten wird
            der nullbasierte Interpolationsindex bestimmt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`h=(n-1)\frac{p}{100}`}
          />
          <MethodikP>Mit:</MethodikP>
          <MethodikMath display math={String.raw`j=\lfloor h\rfloor`} />
          <MethodikMath display math={String.raw`g=h-j`} />
          <MethodikP>
            Das Perzentil ergibt sich durch lineare Interpolation:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`Q_p=x_j+g(x_{j+1}-x_j)`}
          />
          <MethodikP>
            Liegt der Index am Ende der sortierten Reihe, wird der letzte
            vorhandene Wert verwendet.
          </MethodikP>
          <MethodikP>
            Für die interne statistische Auswertung der Haushaltskohorte werden
            Minimum, Maximum, Median, P25 und P75 bestimmt.
            <MethodikCite n={6} citeId="f-12-wpuq" />
          </MethodikP>
          <MethodikExampleBox>
            <MethodikP>
              Sortierte Speichergrenzen einer vereinfachten Referenzgruppe:
            </MethodikP>
            <MethodikMath
              display
              math={String.raw`x=(5,6,6,8,9,10)`}
            />
            <MethodikP>Für P25 ergibt sich:</MethodikP>
            <MethodikMath
              display
              math={String.raw`h=(6-1)\cdot0{,}25=1{,}25`}
            />
            <MethodikMath
              display
              math={String.raw`Q_{25}=6+0{,}25(6-6)=6`}
            />
            <MethodikP>Für den Median:</MethodikP>
            <MethodikMath
              display
              math={String.raw`Q_{50}=6+0{,}5(8-6)=7`}
            />
            <MethodikP>Für P75:</MethodikP>
            <MethodikMath
              display
              math={String.raw`Q_{75}=8+0{,}75(9-8)=8{,}75`}
            />
            <MethodikP>Minimum: 5&nbsp;kWh.</MethodikP>
            <MethodikP>Maximum: 10&nbsp;kWh.</MethodikP>
            <MethodikP>
              Die für Anwender dargestellte Spannweite beträgt 5–10&nbsp;kWh.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikP>
            Die zusätzliche Wasser/Wasser-Kohorte wird anhand von Minimum,
            Maximum, Median und arithmetischem Mittelwert ausgewertet.
          </MethodikP>
          <MethodikP>
            Die beobachtete Ergebnisverteilung stellt kein statistisches
            Konfidenzintervall und keine Wahrscheinlichkeitsprognose für den
            individuellen Haushalt dar.
          </MethodikP>
          <MethodikP>
            Kennzahlendefinition:{" "}
            <DocLink href="#robustheitsanalyse">Robustheitsanalyse</DocLink>.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="f-12-5"
          title="F-12.5 — Auswahl eines repräsentativen Wetterjahres"
        >
          <MethodikP>
            Für die Darstellung konkreter Jahres- und Tagesverläufe wird ein
            Wetterjahr ausgewählt, dessen modellierter PV-Jahresertrag dem
            Mittelwert aller betrachteten Wetterjahre am nächsten liegt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`y^*=\operatorname*{arg\,min}_{y}\left|E_{\mathrm{PV},y}-\overline{E_{\mathrm{PV}}}\right|`}
          />
          <MethodikP>
            Die Darstellung eines solchen Jahres ist von der Mittelwertbildung
            der jährlichen Kennzahlen zu unterscheiden.
          </MethodikP>
          <MethodikP>
            Es handelt sich um den zeitlichen Verlauf eines konkreten
            historischen Simulationsjahres und nicht um einen aus allen
            Wetterjahren gemittelten Tages- oder Jahresverlauf.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>
    </MethodikSection>
  );
}
