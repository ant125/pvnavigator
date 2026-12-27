import type { ReactNode } from "react";

import {
  BATTERY_MODEL_VERSION,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  PHYSICAL_KERNEL_SCHEMA_VERSION,
  TIME_STEP_MINUTES_15,
} from "../../../../../../../packages/pv-core";
import { MethodikArticle } from "@/components/methodik/MethodikArticle";
import { MethodikBibliography } from "@/components/methodik/MethodikBibliography";
import { MethodikCapacityWindowFigure } from "@/components/methodik/MethodikCapacityWindowFigure";
import {
  MethodikAssumptionBox,
  MethodikExampleBox,
} from "@/components/methodik/MethodikCallouts";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikConversionChainFigure } from "@/components/methodik/MethodikConversionChainFigure";
import { MethodikEnergyFlowFigure } from "@/components/methodik/MethodikEnergyFlowFigure";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import { MethodikMetricCards } from "@/components/methodik/MethodikMetricCards";
import { MethodikModelMeta } from "@/components/methodik/MethodikModelMeta";
import { MethodikPowerLimitFigure } from "@/components/methodik/MethodikPowerLimitFigure";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikTable } from "@/components/methodik/MethodikTable";
import { MethodikTimeStepEnergyDemo } from "@/components/methodik/MethodikTimeStepEnergyDemo";
import type { MethodikArticleMeta } from "@/lib/methodik/catalog";
import {
  maxEnergyPerStepKwh,
  maxPowerKw,
  modelEfficiencies,
  powerLimitSegments,
} from "@/lib/methodik/speichermodellBattery";
import {
  SPEICHERMODELL_BACKLINKS,
  SPEICHERMODELL_CITE_IDS,
  SPEICHERMODELL_SOURCES,
} from "@/lib/methodik/speichermodellSources";
import {
  energyOfTimeStepKwh,
  formatDeNumber,
  simulationScope,
  texNumberDe,
  timeStepEnergyPowerOptionsKw,
} from "@/lib/methodik/timeStepEnergy";

/**
 * "Physikalisches Speichermodell", Teil 1 (Abschnitte 01–03 und Quellen).
 * Die Abschnittsplanung steht in `lib/methodik/speichermodellRoadmap.ts`.
 * Der deutsche Text stammt vom Projekteigner; Zahlen in Formeln, Kennzahlen
 * und Modellstand kommen aus den Produktionskonstanten.
 */

function DocLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="font-semibold text-accent underline underline-offset-4"
    >
      {children}
    </a>
  );
}

/** Bulleted list with formula items (same markup as `MethodikList`). */
function SymbolList({ items }: { items: readonly { key: string; content: ReactNode }[] }) {
  return (
    <ul className="max-w-reading space-y-2">
      {items.map((item) => (
        <li key={item.key} className="methodik-body flex items-start gap-2.5">
          <span
            className="mt-[0.65em] h-1 w-1 shrink-0 rounded-full bg-accent"
            aria-hidden
          />
          <span>{item.content}</span>
        </li>
      ))}
    </ul>
  );
}

const CITE = SPEICHERMODELL_CITE_IDS;

export function PhysikalischesSpeichermodellArticle({
  article,
}: {
  article: MethodikArticleMeta;
}) {
  const scope = simulationScope();
  const sizes = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;
  const eff = modelEfficiencies();
  const effPct = (value: number) => `${formatDeNumber(value * 100, 0, 2)} %`;
  const powerSegments = powerLimitSegments();
  const dt = texNumberDe(scope.timeStepHours, 2);
  const power = timeStepEnergyPowerOptionsKw();
  const equations = power.map((kw) => (
    <MethodikMath
      key={kw}
      display
      math={String.raw`E=${texNumberDe(kw, 1)}\,\mathrm{kW}\cdot${dt}\,\mathrm{h}=${texNumberDe(energyOfTimeStepKwh(kw), 3)}\,\mathrm{kWh}`}
    />
  ));

  return (
    <MethodikArticle
      article={article}
      kicker="Technische Dokumentation"
      lead={<p className="methodik-body">{article.summary}</p>}
      headerExtra={
        <MethodikModelMeta
          items={[
            { label: "Batteriemodell", value: BATTERY_MODEL_VERSION, mono: true },
            {
              label: "Physikalisches Berechnungsschema",
              value: PHYSICAL_KERNEL_SCHEMA_VERSION,
              mono: true,
            },
            {
              label: "Simulationsauflösung",
              value: `${TIME_STEP_MINUTES_15} Minuten`,
            },
            {
              label: "Historische Wetterjahre",
              value: `${scope.firstWeatherYear}–${scope.lastWeatherYear}`,
            },
            {
              label: "Zeitschritte je Modelljahr",
              value: formatDeNumber(scope.stepsPerYear, 0),
              mono: true,
            },
            {
              label: "Untersuchte Speicherkapazitäten",
              value: `${sizes[0]}–${sizes[sizes.length - 1]} kWh`,
            },
          ]}
        />
      }
    >
      {/* ——— 01 ——— */}
      <MethodikSection kicker="01" title="Modellbeschreibung">
        <MethodikSubSection title="Zielsetzung des physikalischen Speichermodells">
          <MethodikP>
            Das physikalische Speichermodell von SPEICHERGRENZE beschreibt das
            energetische Betriebsverhalten eines Batteriespeichers in einem
            Haushalt mit Photovoltaikanlage.
          </MethodikP>
          <MethodikP>
            Ziel des Modells ist es, die Nutzungsmöglichkeiten unterschiedlicher
            Speicherkapazitäten unter Berücksichtigung der zeitlichen
            Zusammenhänge zwischen Stromerzeugung, Strombedarf und
            Energiespeicherung abzuschätzen.
          </MethodikP>
          <MethodikP>
            Hierzu werden die elektrischen Energieflüsse zwischen
            Photovoltaikanlage, Batteriespeicher, elektrischen Verbrauchern und
            öffentlichem Stromnetz in aufeinanderfolgenden Zeitschritten
            berechnet.
          </MethodikP>
          <MethodikP>
            Im Gegensatz zu einer rein jahresbezogenen Energiebilanz
            berücksichtigt die zeitaufgelöste Simulation, wann elektrische
            Energie erzeugt, benötigt, gespeichert und wieder abgegeben wird.
          </MethodikP>
          <MethodikP>
            Die energetische Bilanzierung stellt einen vereinfachten Ansatz zur
            Modellierung des Betriebsverhaltens von Batteriespeichern dar.
            Weniger unterscheidet diesen Ansatz von detaillierteren empirischen,
            elektrischen und physikalisch-chemischen Batteriemodellen.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerBilanzmodell}
              note="S. 28"
            />
          </MethodikP>
          <MethodikP>Das Modell berücksichtigt insbesondere:</MethodikP>
          <MethodikList
            items={[
              "den zeitabhängigen Ladezustand des Batteriespeichers;",
              "die nutzbare Speicherkapazität;",
              "die maximal zulässige Lade- und Entladeleistung;",
              "energetische Verluste während der Lade- und Entladevorgänge;",
              "den elektrischen Eigenbedarf des Speichersystems;",
              "die natürliche Selbstentladung;",
              "eine optional vorgegebene Notstromreserve und deren automatische Erhaltung.",
            ]}
          />
          <MethodikP>
            Das physikalische Modell bildet die gemeinsame energetische
            Berechnungsgrundlage von SPEICHERGRENZE und SPEICHERWERT.
          </MethodikP>
          <MethodikP>
            Während SPEICHERGRENZE die technische Auslastung unterschiedlicher
            Speicherkapazitäten untersucht, verwendet SPEICHERWERT die
            berechneten Energieflüsse für deren wirtschaftliche Bewertung.
          </MethodikP>
          <MethodikP>
            Das Modell ist herstellerunabhängig und dient der energetischen
            Systembewertung. Es bildet weder die elektrochemischen Eigenschaften
            einzelner Batteriezellen noch die vollständige Regelungslogik eines
            konkreten kommerziellen Speichersystems ab.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 02 ——— */}
      <MethodikSection kicker="02" title="Systemgrenzen und Energieflüsse">
        <MethodikSubSection title="Energetische Systemgrenze">
          <MethodikP>
            Das Berechnungsmodell verwendet eine AC-äquivalente energetische
            Systemgrenze.
          </MethodikP>
          <MethodikP>
            Die aufbereiteten elektrischen PV-Erzeugungsdaten von PVGIS bilden
            die Eingangsgröße für die Verteilung der verfügbaren Energie
            innerhalb des betrachteten Haushaltssystems.{" "}
            <MethodikCite
              n={1}
              citeId={CITE.pvgisErzeugungsdaten}
              note="Abschn. 9"
            />
          </MethodikP>
          <MethodikP>
            Innerhalb dieser Systemgrenze werden die Energieflüsse zwischen der
            PV-Erzeugung, den elektrischen Verbrauchern, dem Batteriespeicher
            und dem öffentlichen Stromnetz bilanziert.
          </MethodikP>
          <MethodikP>
            Die im Batteriespeicher enthaltene Energie wird als interne
            Zustandsgröße geführt. Die beim Laden und Entladen auftretenden
            Verluste werden getrennt von den nutzbaren elektrischen
            Energieflüssen berücksichtigt.
          </MethodikP>

          <MethodikEnergyFlowFigure
            label="Abbildung 1 – Energetisches Ersatzmodell des PV-Speichersystems"
            caption="Vereinfachte Darstellung der energetischen Systemgrenze. Die Abbildung stellt kein elektrisches Anschlussschema dar. Der Netzbezug zur Batterieladung ist im Modell ausschließlich zur Erhaltung der Notstromreserve vorgesehen."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber AC- und DC-gekoppelten Speichersystemen">
          <MethodikP>
            Reale PV-Batteriesysteme können unterschiedliche elektrische
            Systemtopologien aufweisen. Insbesondere unterscheiden sich AC- und
            DC-gekoppelte Systeme hinsichtlich der Anzahl und Anordnung der
            erforderlichen Energieumwandlungsstufen.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerTopologie}
              note="Kap. 2.1"
            />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet keine detaillierte Nachbildung einer
            bestimmten Wechselrichter- oder Kopplungstopologie. Stattdessen
            werden die energetischen Auswirkungen der Lade- und
            Entladevorgänge durch definierte Wirkungsgrade innerhalb eines
            vereinfachten Ersatzmodells berücksichtigt.
          </MethodikP>
          <MethodikP>
            Dadurch lassen sich unterschiedliche Speicherkapazitäten unter
            einheitlichen Modellbedingungen vergleichen.
          </MethodikP>
          <MethodikP>
            Die Berechnung stellt folglich keine produktspezifische
            Wirkungsgradprognose für einen bestimmten Hybridwechselrichter oder
            Batteriespeicher dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Bilanzierte Energieflüsse">
          <MethodikTable
            columns={[
              { key: "size", header: "Energiegröße" },
              { key: "description", header: "Beschreibung" },
              { key: "unit", header: "Einheit" },
            ]}
            rows={[
              [
                <MethodikMath key="pv" math={String.raw`E_{\mathrm{PV}}`} />,
                "Elektrische PV-Erzeugung",
                "kWh",
              ],
              [
                <MethodikMath key="last" math={String.raw`E_{\mathrm{Last}}`} />,
                "Elektrischer Energiebedarf",
                "kWh",
              ],
              [
                <MethodikMath key="direkt" math={String.raw`E_{\mathrm{direkt}}`} />,
                "Direkt genutzte PV-Energie",
                "kWh",
              ],
              [
                <MethodikMath key="ladung" math={String.raw`E_{\mathrm{Bat,ch}}`} />,
                "Elektrische Energie zur Batterieladung",
                "kWh",
              ],
              [
                <MethodikMath
                  key="entladung"
                  math={String.raw`E_{\mathrm{Bat,dis,AC}}`}
                />,
                "Nutzbare elektrische Energie aus dem Speicher",
                "kWh",
              ],
              [
                <MethodikMath key="soc" math={String.raw`E_{\mathrm{SOC}}`} />,
                "Intern gespeicherte Energie",
                "kWh",
              ],
              [
                <MethodikMath key="netz" math={String.raw`E_{\mathrm{Netz,Bezug}}`} />,
                "Gesamter Netzbezug",
                "kWh",
              ],
              [
                <MethodikMath key="ein" math={String.raw`E_{\mathrm{Netz,Ein}}`} />,
                "Netzeinspeisung",
                "kWh",
              ],
              [
                <MethodikMath key="aux" math={String.raw`E_{\mathrm{Aux}}`} />,
                "Elektrischer Systemverbrauch",
                "kWh",
              ],
              [
                <MethodikMath key="verlust" math={String.raw`E_{\mathrm{Verlust,Bat}}`} />,
                "Energetische Verluste",
                "kWh",
              ],
            ]}
          />
          <MethodikP>
            Die mathematischen Definitionen und detaillierten Bilanzierungsregeln
            sind in der <DocLink href="/methodik/referenz">Technischen Referenz</DocLink>{" "}
            dokumentiert.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 03 ——— */}
      <MethodikSection
        kicker="03"
        title="Zeitliche Auflösung und Simulationszeitraum"
      >
        <MethodikSubSection title="Diskretisierung der Energieflüsse">
          <MethodikP>
            Die energetische Simulation erfolgt mit einer konstanten
            Zeitschrittweite von 15 Minuten.
          </MethodikP>
          <MethodikMath display math={String.raw`\Delta t=${dt}\,\mathrm{h}`} />
          <MethodikP>
            Die innerhalb eines Zeitschritts übertragene elektrische Energie
            ergibt sich aus der mittleren elektrischen Leistung und der Dauer
            des Zeitschritts:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_i=\overline{P}_i\cdot\Delta t`}
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <SymbolList
            items={[
              {
                key: "e",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_i`} /> die elektrische
                    Energie innerhalb des Zeitschritts in kWh;
                  </>
                ),
              },
              {
                key: "p",
                content: (
                  <>
                    <MethodikMath math={String.raw`\overline{P}_i`} /> die
                    mittlere elektrische Leistung innerhalb des Zeitschritts in
                    kW;
                  </>
                ),
              },
              {
                key: "dt",
                content: (
                  <>
                    <MethodikMath math={String.raw`\Delta t`} /> die Dauer des
                    Zeitschritts in Stunden.
                  </>
                ),
              },
            ]}
          />

          <MethodikTimeStepEnergyDemo
            equations={equations}
            label="Abbildung 2 – Energie innerhalb eines Zeitschritts"
            caption="Zusammenhang zwischen mittlerer Leistung, Zeitintervall und elektrischer Energie. Vereinfachtes Rechenbeispiel mit konstanter Leistung."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Jährlicher Simulationsumfang">
          <MethodikP>
            Ein Modelljahr umfasst 365 Tage beziehungsweise 8.760 Stunden.
            Daraus ergeben sich:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`N_{\mathrm{Jahr}}=\frac{${scope.hoursPerYear}}{${dt}}=${scope.stepsPerYear}`}
          />
          <MethodikP>
            Für jedes der 15 historischen Wetterjahre von 2006 bis 2020 wird
            die Simulation unabhängig durchgeführt.
          </MethodikP>
          <MethodikP>
            Pro untersuchter Speicherkapazität ergibt sich damit ein regulärer
            Simulationsumfang von:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`N_{\mathrm{gesamt}}=${scope.weatherYears}\cdot${scope.stepsPerYear}=${scope.stepsPerCapacity}`}
          />
          <MethodikMetricCards
            ariaLabel="Simulationsumfang"
            items={[
              {
                value: formatDeNumber(scope.stepsPerYear, 0),
                label: "Zeitschritte pro Modelljahr",
              },
              {
                value: formatDeNumber(scope.stepsPerCapacity, 0),
                label:
                  "Zeitschritte pro Speicherkapazität und regulärem Simulationsdurchlauf",
              },
              {
                value: formatDeNumber(scope.capacityCount, 0),
                label: "untersuchte Speicherkapazitäten",
              },
              {
                value: formatDeNumber(scope.referenceScenarios, 0),
                label: "Referenzszenario ohne Speicher",
              },
            ]}
          />
          <MethodikP>
            Bei aktivierter Notstromreserve wird für die Bestimmung der
            technischen Speichergrenze zusätzlich eine Kapazitätsreihe ohne
            Notstromreserve berechnet.
          </MethodikP>
          <MethodikP>
            Die historischen Wetterjahre stellen keine chronologisch
            aufeinanderfolgende Betriebsdauer desselben Batteriespeichers dar.
            Jedes Wetterjahr wird mit definierten Anfangsbedingungen unabhängig
            simuliert.
          </MethodikP>
          <MethodikP>
            Die Ergebnisse dienen der energetischen Bewertung unter
            unterschiedlichen meteorologischen Bedingungen. Ein fortlaufender
            Alterungsverlauf des Batteriespeichers wird durch diese
            Wetterjahresimulation nicht abgebildet.
          </MethodikP>
          <MethodikP>
            Weiterführende Informationen zur Aufbereitung der Erzeugungsdaten
            sind im Dokument{" "}
            <DocLink href="/methodik/pv-erzeugung">
              „PV-Erzeugung und Wetterdaten“
            </DocLink>{" "}
            beschrieben.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Zeitliche Modellgrenzen">
          <MethodikP>
            Innerhalb eines 15-Minuten-Intervalls werden die Energieflüsse auf
            Grundlage der jeweiligen Intervallenergien bilanziert.
          </MethodikP>
          <MethodikP>
            Kurzzeitige Leistungsspitzen und hochfrequente Schwankungen der
            PV-Erzeugung oder des Stromverbrauchs innerhalb eines Intervalls
            werden nicht gesondert aufgelöst.
          </MethodikP>
          <MethodikP>
            Die zeitliche Mittelung von Erzeugungs- und Lastprofilen kann die
            berechnete Aufteilung der PV-Energie zwischen Direktverbrauch und
            Batterieladung beeinflussen. Weniger untersucht diesen Zusammenhang
            anhand unterschiedlicher Simulationszeitschrittweiten.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerZeitschritt}
              note="S. 53"
            />
          </MethodikP>
          <MethodikP>
            Die Wahl einer Zeitschrittweite von 15 Minuten ist eine eigene
            methodische Festlegung von SPEICHERGRENZE. Aus der genannten
            Untersuchung wird keine allgemeingültige Genauigkeitsgarantie für
            das vorliegende Modell abgeleitet.
          </MethodikP>
          <MethodikP>
            Die zeitliche Auflösung ist daher für die energetische Bewertung
            ausgelegt, nicht für die Untersuchung elektrischer Schutzfunktionen,
            dynamischer Wechselrichterregelungen oder kurzzeitiger
            Netzbelastungen.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 04 ——— */}
      <MethodikSection kicker="04" title="Ladezustand und nutzbare Speicherkapazität">
        <MethodikSubSection title="Definition der nutzbaren Speicherkapazität">
          <MethodikP>
            Bei der energetischen Modellierung eines Batteriespeichers ist
            zwischen der installierten Nennkapazität und der tatsächlich
            nutzbaren Speicherkapazität zu unterscheiden.
          </MethodikP>
          <MethodikP>
            Die nutzbare Kapazität beschreibt den Energieinhalt innerhalb des
            für den Betrieb freigegebenen Ladezustandsbereichs. Sie kann von
            der angegebenen Nennkapazität abweichen.
          </MethodikP>
          <MethodikP>
            Laboruntersuchungen von Orth et al. an 26 kommerziellen
            PV-Batteriesystemen zeigen, dass auch zwischen der vom Hersteller
            angegebenen und der messtechnisch ermittelten nutzbaren Kapazität
            Unterschiede bestehen können.{" "}
            <MethodikCite n={14} citeId={CITE.orthKapazitaet} note="S. 1" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet für sämtliche Berechnungen die nutzbare
            Speicherkapazität <MethodikMath math={String.raw`C`} /> in kWh. Die
            außerhalb dieses nutzbaren Bereichs liegenden, herstellerseitig
            geschützten Kapazitätsanteile werden nicht zusätzlich modelliert.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Relativer Ladezustand">
          <MethodikP>
            Der Ladezustand des Batteriespeichers wird durch eine dimensionslose
            Zustandsgröße beschrieben. Das Verhältnis zwischen gespeichertem
            Energieinhalt und einer definierten Bezugskapazität entspricht dem
            grundlegenden Ansatz der energetischen Ladezustandsmodellierung nach
            Weniger.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerLadezustand}
              note="S. 29, Gl. 3.12"
            />
          </MethodikP>
          <MethodikP>
            In SPEICHERGRENZE wird der relative Ladezustand ausdrücklich auf die
            nutzbare Speicherkapazität bezogen:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`s_i=\frac{E_{\mathrm{SOC},i}}{C}`}
          />
          <MethodikP>Daraus ergibt sich der intern gespeicherte Energieinhalt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SOC},i}=C\cdot s_i`}
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <SymbolList
            items={[
              {
                key: "c",
                content: (
                  <>
                    <MethodikMath math={String.raw`C`} /> die nutzbare
                    Speicherkapazität in kWh;
                  </>
                ),
              },
              {
                key: "s",
                content: (
                  <>
                    <MethodikMath math={String.raw`s_i`} /> den relativen
                    Ladezustand;
                  </>
                ),
              },
              {
                key: "e",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{SOC},i}`} /> den
                    intern gespeicherten Energieinhalt in kWh.
                  </>
                ),
              },
            ]}
          />
          <MethodikP>Für die Darstellung in Prozent gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`SOC_i=100\cdot s_i\,\%`}
          />
        </MethodikSubSection>

        <MethodikSubSection title="Betriebsgrenzen des Speichers">
          <MethodikP>
            Der maximal zulässige relative Ladezustand beträgt innerhalb der
            modellierten nutzbaren Kapazität:
          </MethodikP>
          <MethodikMath display math={String.raw`s_{\max}=1`} />
          <MethodikP>
            Ohne zusätzliche Notstromreserve kann der gesamte modellierte
            nutzbare Kapazitätsbereich für die reguläre Energiespeicherung
            verwendet werden.
          </MethodikP>
          <MethodikP>
            Bei aktivierter Notstromreserve wird ein Teil der nutzbaren
            Speicherkapazität für die reguläre Entladung gesperrt.
          </MethodikP>
          <MethodikP>
            Mit der gewählten absoluten Reserve{" "}
            <MethodikMath math={String.raw`R`} /> ergibt sich:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`R_{\mathrm{eff}}=\min(R,C)`}
          />
          <MethodikMath
            display
            math={String.raw`s_{\min}=\frac{R_{\mathrm{eff}}}{C}`}
          />
          <MethodikP>
            Die für den regulären Betrieb maximal verfügbare interne
            Speicherkapazität beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`C_{\mathrm{Betrieb}}=C-R_{\mathrm{eff}}`}
          />
          <MethodikP>
            Die Reserve stellt eine untere Grenze für die reguläre Entladung
            dar. Der tatsächliche Energieinhalt kann beispielsweise infolge der
            Selbstentladung kurzfristig unter diese Grenze fallen. Die
            automatische Reservenerhaltung wird in Abschnitt 10 gesondert
            erläutert.
          </MethodikP>
          <MethodikP>
            Die genannten Beziehungen gelten für positive
            Speicherkapazitäten. Das Referenzszenario ohne Batteriespeicher
            wird separat berechnet.
          </MethodikP>

          <MethodikCapacityWindowFigure
            label="Abbildung 3 – Nutzbare Speicherkapazität und Betriebsfenster"
            caption="Aufteilung der nutzbaren Speicherkapazität in geschützte Notstromreserve, regulär verfügbare gespeicherte Energie und freien Speicherplatz. Eigenes Rechenbeispiel."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Anfangszustand der Simulation">
          <MethodikP>
            Jedes historische Wetterjahr wird unabhängig von den übrigen
            Wetterjahren simuliert.
          </MethodikP>
          <MethodikP>
            Ohne Notstromreserve beginnt das Modelljahr mit einem leeren
            Batteriespeicher.
          </MethodikP>
          <MethodikP>
            Bei aktivierter Notstromreserve wird der Speicher mit der bereits
            gefüllten effektiven Reserve initialisiert.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SOC},0}=R_{\mathrm{eff}}`}
          />
          <MethodikP>
            Die hierfür erforderliche anfängliche Ladeenergie wird nicht als
            Netzbezug des Modelljahres bilanziert. Der Anfangsenergieinhalt ist
            eine ausdrücklich festgelegte Randbedingung der Simulation.
          </MethodikP>
          <MethodikP>
            Der Ladezustand am Ende eines Modelljahres wird nicht auf das
            nächste historische Wetterjahr übertragen.
          </MethodikP>
          <MethodikP>
            Anfangs- und Endenergieinhalt werden bei der Prüfung der
            vollständigen Speicherenergiebilanz berücksichtigt.
          </MethodikP>
          <MethodikAssumptionBox>
            <MethodikP>
              Der Ladezustand von 0&nbsp;% beziehungsweise 100&nbsp;% bezieht
              sich ausschließlich auf den modellierten nutzbaren
              Kapazitätsbereich. Er beschreibt nicht unmittelbar die
              physikalischen Ladegrenzen einzelner Batteriezellen.
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikP>
            Die zugehörigen Definitionen stehen in der{" "}
            <DocLink href="/methodik/referenz">Technischen Referenz</DocLink>:{" "}
            <DocLink href="/methodik/referenz#f-05-1">
              F-05.1 – Verfügbarer Speicherplatz
            </DocLink>
            ,{" "}
            <DocLink href="/methodik/referenz#f-06-1">
              F-06.1 – Verfügbare Speicherenergie
            </DocLink>
            ,{" "}
            <DocLink href="/methodik/referenz#f-07-3">
              F-07.3 – Notstromreserve
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#f-07-4">
              F-07.4 – Anfangsbedingungen
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 05 ——— */}
      <MethodikSection kicker="05" title="Lade- und Entladevorgänge">
        <MethodikSubSection title="Energetisches Grundprinzip">
          <MethodikP>
            Die Ladung eines Batteriespeichers ermöglicht die zeitliche
            Verschiebung verfügbarer elektrischer Energie. Überschüssige
            PV-Energie kann gespeichert und zu einem späteren Zeitpunkt zur
            Deckung des elektrischen Energiebedarfs verwendet werden.
          </MethodikP>
          <MethodikP>
            Bei einer energetischen Batteriemodellierung ergibt sich die
            Änderung des gespeicherten Energieinhalts aus der aufgenommenen
            beziehungsweise entnommenen Energie unter Berücksichtigung der
            jeweiligen Wirkungsgrade. Ein entsprechender Modellierungsansatz
            wird bei Weniger beschrieben.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerEnergiebilanz}
              note="S. 29, Gl. 3.10–3.11"
            />
          </MethodikP>
          <MethodikP>
            Die nachfolgend beschriebenen Begrenzungen und Betriebsprioritäten
            entsprechen der eigenen Implementierung von SPEICHERGRENZE in
            Batteriemodell 1.3.1.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Begrenzung der Ladeenergie">
          <MethodikP>
            Nach der direkten Versorgung der betrachteten elektrischen Last, der
            Hilfsenergie und einer gegebenenfalls erforderlichen
            Reservenerhaltung verbleibt ein PV-Energieüberschuss für die
            reguläre Batterieladung.
          </MethodikP>
          <MethodikP>
            Die Aufnahme dieser Energie wird durch drei Bedingungen begrenzt:
          </MethodikP>
          <MethodikList
            items={[
              "die tatsächlich verfügbare überschüssige PV-Energie;",
              "den verbleibenden internen Speicherplatz;",
              "die innerhalb des Zeitintervalls noch verfügbare Ladeleistung.",
            ]}
          />
          <MethodikP>Der freie interne Speicherplatz ergibt sich aus:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{frei},i}=C(s_{\max}-s_i)`}
          />
          <MethodikP>
            Hier bezeichnet <MethodikMath math={String.raw`s_i`} /> den
            Ladezustand unmittelbar vor der regulären Batterieladung, nach
            Selbstentladung und gegebenenfalls bereits erfolgter
            Reservenerhaltung.
          </MethodikP>
          <MethodikP>
            Die Ladeenergie am Eingang des regulären Ladepfades wird bestimmt
            durch:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{ch},i}=\min\left(E_{\mathrm{sur,rest},i},\frac{E_{\mathrm{frei},i}}{\eta_{\mathrm{ch}}},B_{\mathrm{ch,rest},i}\right)`}
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <SymbolList
            items={[
              {
                key: "sur",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{sur,rest},i}`} />{" "}
                    den verbleibenden PV-Energieüberschuss in kWh;
                  </>
                ),
              },
              {
                key: "frei",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{frei},i}`} /> den
                    freien internen Speicherplatz in kWh;
                  </>
                ),
              },
              {
                key: "eta",
                content: (
                  <>
                    <MethodikMath math={String.raw`\eta_{\mathrm{ch}}`} /> den
                    gesamten Wirkungsgrad des Ladepfades;
                  </>
                ),
              },
              {
                key: "b",
                content: (
                  <>
                    <MethodikMath math={String.raw`B_{\mathrm{ch,rest},i}`} />{" "}
                    das nach der Reservenerhaltung verbleibende
                    Ladeenergiebudget in kWh.
                  </>
                ),
              },
            ]}
          />
          <MethodikP>Ohne vorherige Reservenerhaltung gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`B_{\mathrm{ch,rest},i}=P_{\mathrm{ch,max}}\Delta t`}
          />
          <MethodikP>Die tatsächlich intern gespeicherte Energie beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{stored},i}=E_{\mathrm{ch},i}\eta_{\mathrm{ch}}`}
          />
          <MethodikP>
            Der Energieverlust innerhalb des Ladepfades ergibt sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{loss,ch},i}=E_{\mathrm{ch},i}-E_{\mathrm{stored},i}`}
          />
        </MethodikSubSection>

        <MethodikSubSection title="Berücksichtigung der Ladeverluste an der Kapazitätsgrenze">
          <MethodikP>
            Der freie Speicherplatz beschreibt die intern speicherbare Energie
            und nicht die Energie am Eingang des Ladepfades.
          </MethodikP>
          <MethodikP>
            Da ein Teil der zugeführten Energie während der Ladung verloren
            geht, muss zur vollständigen Ausnutzung des freien Speicherplatzes
            eine entsprechend größere Energiemenge zugeführt werden:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{ch,erf}}=\frac{E_{\mathrm{frei}}}{\eta_{\mathrm{ch}}}`}
          />
          <MethodikP>
            Diese Beziehung ist seit Batteriemodell 1.3.1 Bestandteil der
            regulären Ladebegrenzung.
          </MethodikP>
          <MethodikP>
            Ist ausreichend überschüssige PV-Energie und Ladeleistung
            vorhanden, kann der verbleibende Speicherplatz innerhalb eines
            Zeitschritts vollständig genutzt werden.
          </MethodikP>
          <MethodikP>
            Eine nachträgliche künstliche Erhöhung oder Begrenzung des
            Energieinhalts ist dafür nicht erforderlich.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Rechenbeispiel — Vollständige Batterieladung">
          <MethodikP>
            Ausgangsbedingungen unmittelbar vor der regulären Ladung:
          </MethodikP>
          <MethodikList
            items={[
              "Nutzbare Speicherkapazität: 10 kWh",
              "Intern gespeicherte Energie: 9 kWh",
              "Verbleibender Speicherplatz: 1 kWh",
              "Ladewirkungsgrad: 97,02 %",
              "Maximal verfügbare Ladeleistung: 5 kW",
              "Zeitintervall: 15 Minuten",
              "Verbleibender PV-Energieüberschuss: 1,5 kWh",
              "Keine vorherige Reservenerhaltung innerhalb dieses Beispielintervalls",
            ]}
          />
          <MethodikP>Die erforderliche Ladeenergie beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{ch,erf}}=\frac{1}{0{,}9702}\approx1{,}030715\;\mathrm{kWh}`}
          />
          <MethodikP>Das maximale Ladeenergiebudget beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`B_{\mathrm{ch}}=5\cdot0{,}25=1{,}25\;\mathrm{kWh}`}
          />
          <MethodikP>
            Damit wird die Batterieladung in diesem Beispiel durch den freien
            Speicherplatz begrenzt.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "size", header: "Energiegröße" },
              { key: "result", header: "Ergebnis", numeric: true },
            ]}
            rows={[
              ["Energie am Ladepfad", "1,030715 kWh"],
              ["Intern gespeicherte Energie", "1,000000 kWh"],
              ["Ladeverluste", "0,030715 kWh"],
              ["Verbleibender PV-Überschuss", "0,469285 kWh"],
              ["Energieinhalt nach der Ladung", "10,000000 kWh"],
              ["Ladezustand nach der Ladung", "100 %"],
            ]}
            rowHeaders
          />
          <MethodikP>
            Der verbleibende PV-Überschuss kann entsprechend der gewählten
            Betriebsstrategie für weitere flexible Verbraucher genutzt oder in
            das öffentliche Stromnetz eingespeist werden.
          </MethodikP>
          <MethodikP>
            Die dargestellten Werte wurden für die Ausgabe gerundet.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Begrenzung der Entladeenergie">
          <MethodikP>
            Bei einem verbleibenden elektrischen Energiebedarf kann der
            Batteriespeicher Energie zur Verfügung stellen.
          </MethodikP>
          <MethodikP>
            Der regulär entnehmbare interne Energieinhalt ergibt sich aus dem
            aktuellen Ladezustand und der unteren Entladegrenze:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{verf},i}=\max(0,C(s_i-s_{\min}))`}
          />
          <MethodikP>
            Die maximal bereitstellbare AC-seitige Entladeenergie ergibt sich
            aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,AC},i}=\min\left(E_{\mathrm{Bedarf},i},E_{\mathrm{verf},i}\eta_{\mathrm{dis}},P_{\mathrm{dis,max}}\Delta t\right)`}
          />
          <MethodikP>Der intern entnommene Energieinhalt beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{entnommen},i}=\frac{E_{\mathrm{dis,AC},i}}{\eta_{\mathrm{dis}}}`}
          />
          <MethodikP>Die Verluste des Entladepfades ergeben sich aus:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{loss,dis},i}=E_{\mathrm{entnommen},i}-E_{\mathrm{dis,AC},i}`}
          />
          <MethodikP>
            Die reguläre Batterieentladung dient zunächst der Versorgung der
            betrachteten elektrischen Last und anschließend der Deckung des
            verbleibenden Hilfsenergiebedarfs. Beide Entladevorgänge unterliegen
            einem gemeinsamen Entladeleistungsbudget.
          </MethodikP>
          <MethodikP>
            Die Berücksichtigung einer flexiblen Fahrzeugladung erfolgt
            abhängig von der gewählten Ladestrategie.
          </MethodikP>
          <MethodikP>
            Die Notstromreserve steht für diese regulären Entladevorgänge nicht
            zur Verfügung.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Rechenbeispiel — Entladung bis zur Reservegrenze">
          <MethodikP>Ausgangsbedingungen unmittelbar vor der Entladung:</MethodikP>
          <MethodikList
            items={[
              "Nutzbare Speicherkapazität: 10 kWh",
              "Geschützte Notstromreserve: 2 kWh",
              "Intern gespeicherte Energie: 2,5 kWh",
              "Regulär entnehmbare interne Energie: 0,5 kWh",
              "Entladewirkungsgrad: 97,02 %",
              "Verbleibender elektrischer Energiebedarf: 1 kWh",
              "Ausreichendes Entladeleistungsbudget",
            ]}
          />
          <MethodikP>Die AC-seitig verfügbare Energie beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,AC}}=0{,}5\cdot0{,}9702=0{,}4851\;\mathrm{kWh}`}
          />
          <MethodikTable
            columns={[
              { key: "size", header: "Energiegröße" },
              { key: "result", header: "Ergebnis", numeric: true },
            ]}
            rows={[
              ["Intern entnommene Energie", "0,5000 kWh"],
              ["AC-seitig bereitgestellte Energie", "0,4851 kWh"],
              ["Entladeverluste", "0,0149 kWh"],
              ["Verbleibender Netzbezug", "0,5149 kWh"],
              ["Verbleibende Speicherenergie", "2,0000 kWh"],
            ]}
            rowHeaders
          />
          <MethodikP>
            Für das vereinfachte Rechenbeispiel wird kein zusätzlicher
            Hilfsenergiebedarf angesetzt.
          </MethodikP>
          <MethodikP>
            Die Batterie beendet ihre reguläre Entladung an der festgelegten
            Reservegrenze.
          </MethodikP>
          <MethodikP>
            Die Definitionen der Lade- und Entladevorgänge stehen in der
            Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-05">F-05 – Batterieladung</DocLink>{" "}
            (insbesondere{" "}
            <DocLink href="/methodik/referenz#f-05-2">
              F-05.2 – Begrenzung der Ladeenergie
            </DocLink>
            ) und{" "}
            <DocLink href="/methodik/referenz#f-06">F-06 – Batterieentladung</DocLink>{" "}
            (insbesondere{" "}
            <DocLink href="/methodik/referenz#f-06-3">
              F-06.3 – Begrenzung der Entladeenergie
            </DocLink>
            ).
          </MethodikP>
          <MethodikP>
            Ein einzelnes Zeitintervall lässt sich dort interaktiv
            untersuchen:{" "}
            <DocLink href="/methodik/referenz#batterie-intervall-demo">
              Energieflüsse im Batteriespeicher – interaktives Rechenbeispiel
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 06 ——— */}
      <MethodikSection kicker="06" title="Wirkungsgrade und Umwandlungsverluste">
        <MethodikSubSection title="Abbildung energetischer Verlustmechanismen">
          <MethodikP>
            Bei realen PV-Batteriesystemen treten Verluste sowohl während der
            elektrischen Energieumwandlung als auch innerhalb des
            Batteriespeichers auf.
          </MethodikP>
          <MethodikP>
            Die Höhe dieser Verluste hängt unter anderem von der
            Systemtopologie, der elektrischen Leistung und den Eigenschaften
            des Batteriesystems ab.
          </MethodikP>
          <MethodikP>
            Orth et al. untersuchen diese Verlustmechanismen anhand
            messtechnisch bestimmter Eigenschaften von 26 kommerziellen
            PV-Batteriesystemen.{" "}
            <MethodikCite
              n={14}
              citeId={CITE.orthVerlustmechanismen}
              note="S. 10 und 14"
            />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet zur energetischen Modellierung vier
            konstante Teilwirkungsgrade. Diese ermöglichen eine einheitliche
            Berechnung unterschiedlicher Speicherkapazitäten ohne die
            Festlegung auf ein konkretes Batteriesystem.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Modellparameter des Lade- und Entladepfades">
          <MethodikTable
            columns={[
              { key: "parameter", header: "Modellparameter" },
              { key: "symbol", header: "Symbol" },
              { key: "value", header: "Wert", numeric: true },
            ]}
            rows={[
              [
                "Energieumwandlung beim Laden",
                <MethodikMath key="pv" math={String.raw`\eta_{\mathrm{PV\rightarrow Bat}}`} />,
                effPct(eff.etaPvToBat),
              ],
              [
                "Interner Batteriewirkungsgrad beim Laden",
                <MethodikMath key="chc" math={String.raw`\eta_{\mathrm{chem,ch}}`} />,
                effPct(eff.etaChemCh),
              ],
              [
                "Interner Batteriewirkungsgrad beim Entladen",
                <MethodikMath key="chd" math={String.raw`\eta_{\mathrm{chem,dis}}`} />,
                effPct(eff.etaChemDis),
              ],
              [
                "Energieumwandlung beim Entladen",
                <MethodikMath key="ac" math={String.raw`\eta_{\mathrm{Bat\rightarrow AC}}`} />,
                effPct(eff.etaBatToAc),
              ],
            ]}
          />
          <MethodikP>
            <strong className="font-semibold text-ink">Einordnung:</strong>{" "}
            Eigene Modellannahmen.
          </MethodikP>
          <MethodikP>
            Die Bezeichnungen der Teilwirkungsgrade entsprechen der internen
            energetischen Aufteilung des Berechnungsmodells. Sie beschreiben
            keine vollständige Abbildung einer bestimmten elektrischen
            Wechselrichtertopologie.
          </MethodikP>
          <MethodikP>Der gesamte Ladewirkungsgrad ergibt sich aus:</MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{ch}}=\eta_{\mathrm{PV\rightarrow Bat}}\eta_{\mathrm{chem,ch}}`}
          />
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{ch}}=0{,}98\cdot0{,}99=0{,}9702`}
          />
          <MethodikP>Der gesamte Entladewirkungsgrad ergibt sich aus:</MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{dis}}=\eta_{\mathrm{chem,dis}}\eta_{\mathrm{Bat\rightarrow AC}}`}
          />
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{dis}}=0{,}99\cdot0{,}98=0{,}9702`}
          />
          <MethodikP>
            Für beide Richtungen ergibt sich damit jeweils ein modellierter
            Wirkungsgrad von 97,02&nbsp;%.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Energetischer Rundlaufwirkungsgrad">
          <MethodikP>
            Der energetische Rundlaufwirkungsgrad beschreibt das Verhältnis der
            nach einem vollständigen Lade- und Entladevorgang AC-seitig
            abgegebenen Energie zur zuvor am Ladepfad zugeführten Energie.
          </MethodikP>
          <MethodikP>
            Unter ausschließlicher Berücksichtigung der vier konstanten
            Teilwirkungsgrade gilt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{RT}}=\eta_{\mathrm{ch}}\eta_{\mathrm{dis}}`}
          />
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{RT}}=0{,}9702^2=0{,}94128804`}
          />
          <MethodikP>
            Der modellierte energetische Rundlaufwirkungsgrad beträgt somit rund
            94,13&nbsp;%.
          </MethodikP>
          <MethodikP>
            Dieser Wert berücksichtigt weder die Selbstentladung während der
            Speicherdauer noch den elektrischen Hilfsenergiebedarf. Er ist
            daher nicht mit dem tatsächlichen jährlichen
            Gesamtsystemwirkungsgrad gleichzusetzen.
          </MethodikP>

          <MethodikConversionChainFigure
            inputWh={1000}
            label="Abbildung 4 – Energieumwandlung während eines vollständigen Speicherzyklus"
            caption="Energetischer Lade- und Entladepfad des Batteriemodells 1.3.1. Eigene Modellrechnung mit 1.000 Wh Eingangsenergie, ohne Selbstentladung und Hilfsenergiebedarf."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Einordnung anhand veröffentlichter Messdaten">
          <MethodikP>
            Orth et al. ermitteln für die untersuchten Batteriesysteme einen
            DC-seitigen Batteriewirkungsgrad zwischen 87,9&nbsp;% und
            98,0&nbsp;%. Der Mittelwert beträgt 96,0&nbsp;%.{" "}
            <MethodikCite
              n={14}
              citeId={CITE.orthBatteriewirkungsgrad}
              note="S. 9–10, Abb. 6"
            />
          </MethodikP>
          <MethodikP>
            Für die untersuchten Umwandlungspfade werden unter anderem folgende
            mittlere Wirkungsgrade angegeben:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "path", header: "Umwandlungspfad" },
              { key: "mean", header: "Mittelwert der Untersuchung", numeric: true },
            ]}
            rows={[
              ["AC2BAT", "94,9 %"],
              ["BAT2AC", "94,6 %"],
            ]}
            rowHeaders
          />
          <MethodikP>
            Quelle: Orth et al. (2023), Tabelle VI.{" "}
            <MethodikCite
              n={14}
              citeId={CITE.orthUmwandlungspfade}
              note="S. 14"
            />
          </MethodikP>
          <MethodikP>
            Der innerhalb von SPEICHERGRENZE angesetzte interne
            Batteriewirkungsgrad eines Lade- und Entladevorgangs beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\eta_{\mathrm{chem,RT}}=0{,}99^2=0{,}9801`}
          />
          <MethodikP>
            Die verwendeten konstanten Modellwirkungsgrade liegen damit auf der
            optimistischen Seite der veröffentlichten Messwerte.
          </MethodikP>
          <MethodikP>
            Die Messgrößen der Untersuchung und die internen Teilwirkungsgrade
            des Berechnungsmodells sind aufgrund unterschiedlicher
            Bilanzierungsgrenzen und Messbedingungen nicht in jeder Hinsicht
            unmittelbar gleichzusetzen.
          </MethodikP>
          <MethodikP>
            Die gewählten Parameter sind eigene Modellannahmen. Sie wurden nicht
            als Mittelwerte aus der genannten Untersuchung übernommen.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Grenzen der Wirkungsgradmodellierung">
          <MethodikP>
            Reale Batteriesysteme weisen leistungs- und
            betriebszustandsabhängige Wirkungsgrade auf. Insbesondere können
            sich die Verluste im Teillastbetrieb deutlich von den Verlusten bei
            höheren Lade- oder Entladeleistungen unterscheiden.{" "}
            <MethodikCite
              n={14}
              citeId={CITE.orthTeillast}
              note="S. 14, Abb. 12"
            />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet dagegen konstante Wirkungsgrade.
          </MethodikP>
          <MethodikP>
            Temperaturabhängige Wirkungsgradänderungen, produktspezifische
            Teillastkennlinien und detaillierte elektrische Schaltvorgänge
            werden nicht gesondert modelliert.
          </MethodikP>
          <MethodikP>
            Die Ergebnisse sind daher als energetische Bewertung unter
            einheitlichen Modellannahmen zu verstehen und nicht als
            Wirkungsgradprognose für ein bestimmtes kommerzielles
            Batteriesystem.
          </MethodikP>
          <MethodikP>
            Der Einfluss abweichender Wirkungsgrade auf die Berechnungsergebnisse
            wird in der späteren Sensitivitätsanalyse dargestellt.
          </MethodikP>
          <MethodikP>
            Die Definitionen stehen in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-05-3">
              F-05.3 – Wirkungsgrad des Ladepfades
            </DocLink>
            ,{" "}
            <DocLink href="/methodik/referenz#f-06-2">
              F-06.2 – Wirkungsgrad des Entladepfades
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#f-08">
              F-08 – Systemverbrauch und Energieverluste
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 07 ——— */}
      <MethodikSection kicker="07" title="Lade- und Entladeleistung">
        <MethodikSubSection title="Unterschied zwischen Speicherkapazität und Speicherleistung">
          <MethodikP>
            Die nutzbare Speicherkapazität beschreibt die speicherbare
            Energiemenge in kWh.
          </MethodikP>
          <MethodikP>
            Die Lade- und Entladeleistung beschreibt dagegen die
            Geschwindigkeit, mit der Energie aufgenommen beziehungsweise
            abgegeben werden kann. Sie wird in kW angegeben.
          </MethodikP>
          <MethodikP>
            Ein Batteriespeicher kann daher trotz ausreichender freier
            Kapazität nicht zwangsläufig sämtliche gleichzeitig verfügbaren
            PV-Überschüsse aufnehmen.
          </MethodikP>
          <MethodikP>
            Ebenso kann ein ausreichend gefüllter Batteriespeicher einen hohen
            momentanen elektrischen Energiebedarf nur innerhalb seiner
            Leistungsgrenzen decken.
          </MethodikP>
          <MethodikP>
            Weniger untersucht den Einfluss der Speicherleistung auf die
            zeitlichen Energieflüsse und den Autarkiegrad anhand
            unterschiedlicher Systemkonfigurationen. Dabei zeigt sich, dass auch
            das zugrunde liegende Lastprofil für die erforderliche
            Speicherleistung von Bedeutung ist.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerSpeicherleistung}
              note="S. 40–41, Kap. 4.2.3"
            />
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Leistungsmodell von SPEICHERGRENZE">
          <MethodikP>
            Für die Berechnung unterschiedlicher Speicherkapazitäten verwendet
            SPEICHERGRENZE eine vereinfachte kapazitätsabhängige
            Leistungsgrenze.
          </MethodikP>
          <MethodikP>
            Die maximale reguläre Lade- und Entladeleistung beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`P_{\max}(C)=
\begin{cases}
2{,}5\,\mathrm{kW}, & 0<C\leq5\,\mathrm{kWh}\\
5{,}0\,\mathrm{kW}, & C>5\,\mathrm{kWh}
\end{cases}`}
          />
          <MethodikP>Für die Lade- und Entladepfade gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`P_{\mathrm{ch,max}}=P_{\mathrm{dis,max}}=P_{\max}(C)`}
          />
          <MethodikP>
            Die Ladeleistungsgrenze bezieht sich auf den Energieeingang des
            Ladepfades. Die Entladeleistungsgrenze bezieht sich auf die
            AC-seitig bereitgestellte Energie.
          </MethodikP>
          <MethodikP>
            Innerhalb eines einzelnen Zeitintervalls ergibt sich das maximal
            verfügbare Energiebudget aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\max}=P_{\max}\Delta t`}
          />
          <MethodikTable
            columns={[
              { key: "capacity", header: "Nutzbare Speicherkapazität" },
              { key: "power", header: "Maximale Leistung", numeric: true },
              { key: "energy", header: "Energiebudget je 15 min", numeric: true },
            ]}
            rows={powerSegments.map((segment, i) => [
              i === 0
                ? `${formatDeNumber(segment.fromKwh, 0)}–${formatDeNumber(segment.toKwh, 0)} kWh`
                : `Über ${formatDeNumber(segment.fromKwh, 0)} bis ${formatDeNumber(segment.toKwh, 0)} kWh`,
              `${formatDeNumber(maxPowerKw(segment.toKwh), 1)} kW`,
              `${formatDeNumber(maxEnergyPerStepKwh(segment.toKwh), 3)} kWh`,
            ])}
            rowHeaders
          />
          <MethodikAssumptionBox>
            <MethodikP>
              Die Leistungsgrenzen von 2,5&nbsp;kW und 5,0&nbsp;kW stellen
              eigene vereinfachte Modellparameter dar. Sie wurden nicht
              unmittelbar aus der Untersuchung von Weniger übernommen und sind
              keine verbindlichen Leistungsangaben für reale Batteriesysteme.
            </MethodikP>
          </MethodikAssumptionBox>

          <MethodikPowerLimitFigure
            label="Abbildung 5 – Kapazitätsabhängige Leistungsgrenze"
            caption="Vereinfachte kapazitätsabhängige Leistungsgrenze des Batteriemodells 1.3.1. Eigene Modellannahme; keine gemessene Leistungskennlinie eines kommerziellen Batteriespeichers."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Auswirkungen der Leistungsbegrenzung">
          <MethodikP>
            Eine begrenzte Ladeleistung kann dazu führen, dass PV-Energie in das
            öffentliche Stromnetz eingespeist wird, obwohl noch freier
            Speicherplatz vorhanden ist.
          </MethodikP>
          <MethodikP>
            Umgekehrt kann bei einer begrenzten Entladeleistung ein zusätzlicher
            Netzbezug entstehen, obwohl der Batteriespeicher noch ausreichend
            Energie enthält.
          </MethodikP>
          <MethodikExampleBox>
            <MethodikP>
              Bei einer maximalen Ladeleistung von 5&nbsp;kW und einem
              verbleibenden PV-Überschuss von 2&nbsp;kWh innerhalb eines
              15-Minuten-Intervalls können höchstens 1,25&nbsp;kWh dem Ladepfad
              zugeführt werden.
            </MethodikP>
            <MethodikP>
              Unter Annahme eines ausreichend großen freien Speicherplatzes und
              ohne vorherige Reservenerhaltung ergibt sich:
            </MethodikP>
            <MethodikMath
              display
              math={String.raw`E_{\mathrm{stored}}=1{,}25\cdot0{,}9702=1{,}21275\;\mathrm{kWh}`}
            />
            <MethodikP>
              Der verbleibende Überschuss beträgt 0,75&nbsp;kWh und steht für
              weitere flexible Verbraucher oder die Netzeinspeisung zur
              Verfügung.
            </MethodikP>
          </MethodikExampleBox>
        </MethodikSubSection>

        <MethodikSubSection title="Gemeinsames Ladeenergiebudget">
          <MethodikP>
            Bei aktivierter Notstromreserve wird die für deren Erhaltung
            eingesetzte Ladeenergie auf dasselbe Ladeleistungsbudget angerechnet
            wie die reguläre PV-Batterieladung.
          </MethodikP>
          <MethodikP>
            Die Reservenerhaltung stellt keine zusätzliche, von der regulären
            Ladeleistung unabhängige Ladeleistung zur Verfügung.
          </MethodikP>
          <MethodikP>
            Damit bleibt die modellierte Ladeleistungsgrenze auch bei
            kombinierter Reservenerhaltung und regulärer Batterieladung
            wirksam.
          </MethodikP>
          <MethodikP>
            Die Definition der Leistungsgrenze steht in der Technischen
            Referenz:{" "}
            <DocLink href="/methodik/referenz#f-05-4">
              F-05.4 – Maximale Lade- und Entladeleistung
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Quellen und Literatur">
        <MethodikBibliography
          sources={SPEICHERMODELL_SOURCES}
          backlinks={SPEICHERMODELL_BACKLINKS}
        />
      </MethodikSection>
    </MethodikArticle>
  );
}
