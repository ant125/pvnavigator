import type { ReactNode } from "react";

import {
  BATTERY_MODEL_VERSION,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  PHYSICAL_KERNEL_SCHEMA_VERSION,
  TIME_STEP_MINUTES_15,
} from "../../../../../../../packages/pv-core";
import { MethodikArticle } from "@/components/methodik/MethodikArticle";
import { MethodikBibliography } from "@/components/methodik/MethodikBibliography";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikEnergyFlowFigure } from "@/components/methodik/MethodikEnergyFlowFigure";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import { MethodikMetricCards } from "@/components/methodik/MethodikMetricCards";
import { MethodikModelMeta } from "@/components/methodik/MethodikModelMeta";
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

      <MethodikSection title="Quellen und Literatur">
        <MethodikBibliography
          sources={SPEICHERMODELL_SOURCES}
          backlinks={SPEICHERMODELL_BACKLINKS}
        />
      </MethodikSection>
    </MethodikArticle>
  );
}
