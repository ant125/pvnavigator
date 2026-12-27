import type { ReactNode } from "react";

import {
  BATTERY_MODEL_VERSION,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  PHYSICAL_KERNEL_SCHEMA_VERSION,
  TIME_STEP_MINUTES_15,
} from "../../../../../../../packages/pv-core";
import { MethodikArticle } from "@/components/methodik/MethodikArticle";
import { MethodikAuxLimitFigure } from "@/components/methodik/MethodikAuxLimitFigure";
import { MethodikBibliography } from "@/components/methodik/MethodikBibliography";
import { MethodikCapacityWindowFigure } from "@/components/methodik/MethodikCapacityWindowFigure";
import {
  MethodikAssumptionBox,
  MethodikExampleBox,
} from "@/components/methodik/MethodikCallouts";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikConversionChainFigure } from "@/components/methodik/MethodikConversionChainFigure";
import { MethodikDcCycleDemo } from "@/components/methodik/MethodikDcCycleDemo";
import { MethodikEnergyBalanceSankey } from "@/components/methodik/MethodikEnergyBalanceSankey";
import { MethodikEnergyFlowFigure } from "@/components/methodik/MethodikEnergyFlowFigure";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import { MethodikMetricCards } from "@/components/methodik/MethodikMetricCards";
import { MethodikModelMeta } from "@/components/methodik/MethodikModelMeta";
import { MethodikPowerLimitFigure } from "@/components/methodik/MethodikPowerLimitFigure";
import { MethodikReserveDimensioningFigure } from "@/components/methodik/MethodikReserveDimensioningFigure";
import { MethodikReserveMaintenanceFlow } from "@/components/methodik/MethodikReserveMaintenanceFlow";
import { MethodikSelfDischargeChart } from "@/components/methodik/MethodikSelfDischargeChart";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikSensitivityRangeFigure } from "@/components/methodik/MethodikSensitivityRangeFigure";
import { MethodikStandbyRangeFigure } from "@/components/methodik/MethodikStandbyRangeFigure";
import { MethodikStudyCite } from "@/components/methodik/MethodikStudyCite";
import { MethodikStudyList } from "@/components/methodik/MethodikStudyList";
import { MethodikTable } from "@/components/methodik/MethodikTable";
import { MethodikTimeStepEnergyDemo } from "@/components/methodik/MethodikTimeStepEnergyDemo";
import { MethodikValidationScopeFigure } from "@/components/methodik/MethodikValidationScopeFigure";
import { MethodikWeatherSpreadFigure } from "@/components/methodik/MethodikWeatherSpreadFigure";
import type { MethodikArticleMeta } from "@/lib/methodik/catalog";
import { slugifyHeading } from "@/lib/methodik/headings";
import {
  DC_CYCLE_DEMO,
  ENERGY_BALANCE_EXAMPLE_INPUT,
  ORTH_STANDBY_MEASUREMENTS,
  auxiliaryModel,
  chargeIntervalBalance,
  dcCycleEnergiesFromAc,
  dcCycleEnergiesFromInternal,
  maxEnergyPerStepKwh,
  maxPowerKw,
  modelEfficiencies,
  powerLimitSegments,
  reserveMaintenanceExample,
  selfDischargeModel,
  selfDischargeState,
} from "@/lib/methodik/speichermodellBattery";
import {
  SPEICHERMODELL_BACKLINKS,
  SPEICHERMODELL_CITE_IDS,
  SPEICHERMODELL_SOURCES,
} from "@/lib/methodik/speichermodellSources";
import { SPEICHERMODELL_ROADMAP } from "@/lib/methodik/speichermodellRoadmap";
import {
  AUX_SENSITIVITY,
  AUX_SENSITIVITY_POWERS_W,
  DIMENSIONING_STABILITY,
  EFFICIENCY_SETS,
  REFERENCE_SCENARIOS,
  STUDY_REF_IDS,
  chargeBoundaryRunCount,
  efficiencySetRoundTrip,
  stabilityConfigurationCount,
} from "@/lib/methodik/speichermodellValidation";
import {
  energyOfTimeStepKwh,
  formatDeNumber,
  simulationScope,
  texNumberDe,
  timeStepEnergyPowerOptionsKw,
} from "@/lib/methodik/timeStepEnergy";

/**
 * "Physikalisches Speichermodell" (Abschnitte 01–16, mit Quellen).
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
const REF = STUDY_REF_IDS;

/** Anchor of an article section by its number (same slug rule as `MethodikSection`). */
function sectionHref(number: string): string {
  const section = SPEICHERMODELL_ROADMAP.find((entry) => entry.number === number);
  if (!section) throw new Error(`physikalisches-speichermodell: no section ${number} in the roadmap`);
  return `#${slugifyHeading(section.title)}`;
}

/** Anchors of the section headings (same slug rule as `MethodikSection`). */
const CAPACITY_SECTION_ID = slugifyHeading("Ladezustand und nutzbare Speicherkapazität");
const RESERVE_SECTION_ID = slugifyHeading("Notstromreserve und Reservenerhaltung");

/** Table of section 09: initial energy and storage durations (months). */
const SELF_DISCHARGE_TABLE_INITIAL_KWH = 10;
const SELF_DISCHARGE_TABLE_MONTHS = [0, 1, 6, 12, 24] as const;
/** Reserves of the annual examples in section 10 (kWh). */
const RESERVE_EXAMPLE_KWH = [1.5, 2, 3] as const;

/** Numbered list (same markup as `SymbolList`, with decimal markers). */
function OrderedList({ items }: { items: readonly string[] }) {
  return (
    <ol className="max-w-reading list-decimal space-y-2 pl-6 marker:font-semibold marker:text-accent">
      {items.map((item) => (
        <li key={item} className="methodik-body pl-1">
          {item}
        </li>
      ))}
    </ol>
  );
}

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
  const aux = auxiliaryModel();
  const sd = selfDischargeModel();
  const [standbyDischarged, standbyCharged] = ORTH_STANDBY_MEASUREMENTS;
  const reserveExamples = RESERVE_EXAMPLE_KWH.map(reserveMaintenanceExample);
  const reserveExampleMain = reserveMaintenanceExample(2);
  const dt = texNumberDe(scope.timeStepHours, 2);
  // Section 11 (Abbildung 9) and section 12 (Abbildung 10): production constants only.
  const balanceExample = chargeIntervalBalance();
  const exampleChargePowerKw = maxPowerKw(balanceExample.usableCapacityKwh);
  const kwh5 = (value: number) => `${formatDeNumber(value, 5)} kWh`;
  const dcExample = dcCycleEnergiesFromAc(DC_CYCLE_DEMO.capacityDefaultKwh, DC_CYCLE_DEMO.acDefaultKwh);
  const dcFullWithdrawal = dcCycleEnergiesFromInternal(10, 10);
  // Sections 13 to 15: step of the capacity series and the parameter summary (production constants).
  const capacityStepKwh = sizes[1] - sizes[0];
  const [lowPowerSegment, highPowerSegment] = powerSegments;
  const sectionLink = (number: string) => (
    <DocLink href={sectionHref(number)}>Abschnitt {number}</DocLink>
  );
  const modelParameterRows: ReactNode[][] = [
    ["Simulationszeitschritt", `${TIME_STEP_MINUTES_15}\u00a0min`, "Eigene methodische Festlegung", sectionLink("03")],
    ["Modelljahresdauer", `${formatDeNumber(scope.hoursPerYear / 24, 0)} Tage`, "Eigene methodische Festlegung", sectionLink("03")],
    [
      "Historische Wetterjahre",
      `${scope.firstWeatherYear}–${scope.lastWeatherYear}`,
      <>
        Datengrundlage PVGIS <MethodikCite n={1} citeId={CITE.pvgisParameterTabelle} />
      </>,
      sectionLink("03"),
    ],
    ["Kapazitätsbereich", `${sizes[0]}–${sizes[sizes.length - 1]}\u00a0kWh`, "Untersuchungsbereich", sectionLink("03")],
    ["Kapazitätsschrittweite", `${formatDeNumber(capacityStepKwh, 0)}\u00a0kWh`, "Eigene methodische Festlegung", sectionLink("03")],
    ["Umwandlungswirkungsgrade", `${effPct(eff.etaPvToBat)} je Richtung`, "Eigene Modellannahme", sectionLink("06")],
    ["Interne Batteriewirkungsgrade", `${effPct(eff.etaChemCh)} je Richtung`, "Eigene Modellannahme", sectionLink("06")],
    ["Hilfsleistung", `${formatDeNumber(aux.powerW, 0)}\u00a0W`, "Eigene Modellannahme", sectionLink("08")],
    ["Selbstentladung", `${formatDeNumber(sd.monthlyRate * 100, 0, 1)} % je mittlerem Modellmonat`, "Eigene Modellannahme", sectionLink("09")],
    [`Leistungsgrenze bis einschließlich ${formatDeNumber(lowPowerSegment.toKwh, 0)}\u00a0kWh`, `${formatDeNumber(lowPowerSegment.powerKw, 1)}\u00a0kW`, "Eigene Modellannahme", sectionLink("07")],
    [`Leistungsgrenze oberhalb von ${formatDeNumber(highPowerSegment.fromKwh, 0)}\u00a0kWh`, `${formatDeNumber(highPowerSegment.powerKw, 0)}\u00a0kW`, "Eigene Modellannahme", sectionLink("07")],
    ["Nutzbarer Ladezustandsbereich ohne Reserve", "0–100 %", "Energetische Modellgrenze", sectionLink("04")],
    ["Notstromreserve", "Benutzerspezifische Vorgabe", "Eingabeparameter", sectionLink("10")],
    ["Automatische Reservenerhaltung", "PV-vorrangig, ergänzend Netz", "Eigene Betriebsstrategie", sectionLink("10")],
  ];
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
            automatische Reservenerhaltung wird in{" "}
            <DocLink href={`#${RESERVE_SECTION_ID}`}>Abschnitt 10</DocLink>{" "}
            gesondert erläutert.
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

      {/* ——— 08 ——— */}
      <MethodikSection kicker="08" title="Hilfsenergie und Systemverbrauch">
        <MethodikSubSection title="Elektrischer Eigenbedarf des Speichersystems">
          <MethodikP>
            Ein Batteriespeichersystem benötigt elektrische Energie nicht
            ausschließlich für die eigentlichen Lade- und Entladevorgänge.
          </MethodikP>
          <MethodikP>
            Auch die Steuerungselektronik, das Batteriemanagementsystem,
            Kommunikationsmodule, Messeinrichtungen und weitere
            Systemkomponenten können einen eigenen elektrischen Energiebedarf
            verursachen.
          </MethodikP>
          <MethodikP>
            Orth et al. unterscheiden bei der messtechnischen Untersuchung von
            PV-Batteriesystemen unter anderem zwischen AC-seitigem und
            DC-seitigem Systemverbrauch sowie dem Verbrauch zusätzlicher Mess-
            und Peripheriekomponenten.{" "}
            <MethodikCite
              n={14}
              citeId={CITE.orthSystemverbrauch}
              note="S. 17–18, Kap. 2.6"
            />
          </MethodikP>
          <MethodikP>
            Der Hilfsenergiebedarf ist von den eigentlichen
            Umwandlungsverlusten des Lade- und Entladepfades zu unterscheiden.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Modellierung des Hilfsenergiebedarfs">
          <MethodikP>
            SPEICHERGRENZE berücksichtigt den elektrischen Eigenbedarf des
            Speichersystems durch eine konstante Hilfsleistung:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`P_{\mathrm{Aux}}=${texNumberDe(aux.powerW, 0)}\,\mathrm{W}`}
          />
          <MethodikP>
            Diese Leistungsaufnahme wird während sämtlicher Zeitschritte des
            Modelljahres mit Batteriespeicher berücksichtigt.
          </MethodikP>
          <MethodikP>
            Der Hilfsenergiebedarf innerhalb eines Zeitintervalls beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux},i}=\frac{P_{\mathrm{Aux}}}{1000}\cdot\Delta t`}
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <SymbolList
            items={[
              {
                key: "p",
                content: (
                  <>
                    <MethodikMath math={String.raw`P_{\mathrm{Aux}}`} /> die
                    Hilfsleistung in W;
                  </>
                ),
              },
              {
                key: "dt",
                content: (
                  <>
                    <MethodikMath math={String.raw`\Delta t`} /> die Dauer des
                    Zeitintervalls in h;
                  </>
                ),
              },
              {
                key: "e",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{Aux},i}`} /> den
                    Hilfsenergiebedarf innerhalb des Zeitintervalls in kWh.
                  </>
                ),
              },
            ]}
          />
          <MethodikP>Für ein 15-Minuten-Intervall ergibt sich:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux},i}=${texNumberDe(aux.powerW / 1000, 3)}\cdot${dt}=${texNumberDe(aux.energyPerStepKwh, 5)}\,\mathrm{kWh}`}
          />
          <MethodikP>Der jährliche Hilfsenergiebedarf beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux},a}=${texNumberDe(aux.powerW / 1000, 3)}\cdot${scope.hoursPerYear}=${texNumberDe(aux.annualKwh, 1)}\,\mathrm{kWh/a}`}
          />
          <MethodikMetricCards
            ariaLabel="Kennzahlen des Hilfsenergiebedarfs"
            items={[
              {
                value: `${formatDeNumber(aux.powerW, 0)} W`,
                label: "Konstante Hilfsleistung",
              },
              {
                value: `${formatDeNumber(aux.energyPerStepWh, 2)} Wh`,
                label: "Hilfsenergie je Zeitschritt",
              },
              {
                value: `${formatDeNumber(aux.annualKwh, 1)} kWh/a`,
                label: "Jährlicher Hilfsenergiebedarf",
              },
            ]}
          />
          <MethodikP>
            Im Referenzszenario ohne Batteriespeicher wird dieser zusätzliche
            Hilfsenergiebedarf des Speichersystems nicht angesetzt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Versorgung des Hilfsenergiebedarfs">
          <MethodikP>
            Die zur Versorgung des Speichersystems benötigte elektrische Energie
            kann im Modell aus drei Quellen bereitgestellt werden:
          </MethodikP>
          <MethodikList
            items={[
              "aus der unmittelbar verfügbaren PV-Erzeugung;",
              "aus der regulär verfügbaren Energie des Batteriespeichers;",
              "aus dem öffentlichen Stromnetz.",
            ]}
          />
          <MethodikP>Für die Versorgung des Hilfsenergiebedarfs gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux},i}=E_{\mathrm{PV\rightarrow Aux},i}+E_{\mathrm{Bat\rightarrow Aux},i}+E_{\mathrm{Netz\rightarrow Aux},i}`}
          />
          <MethodikP>
            Die direkte PV-Versorgung der betrachteten elektrischen Last erfolgt
            vorrangig.
          </MethodikP>
          <MethodikP>
            Anschließend wird die noch verfügbare PV-Energie zur Deckung des
            Hilfsenergiebedarfs verwendet.
          </MethodikP>
          <MethodikP>
            Kann der Hilfsenergiebedarf nicht vollständig durch PV-Energie
            gedeckt werden, steht die regulär entnehmbare Energie des
            Batteriespeichers zur Verfügung. Die Versorgung der betrachteten
            elektrischen Last hat dabei Vorrang vor der Versorgung des
            verbleibenden Hilfsenergiebedarfs aus dem Batteriespeicher.
          </MethodikP>
          <MethodikP>
            Ein anschließend verbleibender Hilfsenergiebedarf wird aus dem
            öffentlichen Stromnetz gedeckt.
          </MethodikP>
          <MethodikP>
            Die Entladeleistung zur Versorgung des Hilfsenergiebedarfs ist
            Bestandteil des gemeinsamen Entladeleistungsbudgets. Die geschützte
            Notstromreserve darf hierfür nicht entladen werden.
          </MethodikP>
          <MethodikP>
            Der jährliche Hilfsenergiebedarf von{" "}
            {formatDeNumber(aux.annualKwh, 1)}&nbsp;kWh entspricht folglich
            nicht zwangsläufig einem zusätzlichen Netzbezug in gleicher Höhe.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber Haushaltsverbrauch und Batterieverlusten">
          <MethodikP>
            Der elektrische Hilfsenergiebedarf des Speichersystems wird getrennt
            vom Energiebedarf der betrachteten Verbraucher bilanziert.
          </MethodikP>
          <MethodikP>
            Er wird weder dem nutzbaren Eigenverbrauch der Verbraucher noch
            deren Eigenversorgung zugerechnet.
          </MethodikP>
          <MethodikP>
            Der durch Netzstrom gedeckte Anteil des Hilfsenergiebedarfs ist
            jedoch Bestandteil des gesamten Netzbezugs.
          </MethodikP>
          <MethodikP>
            Auch bei der wirtschaftlichen Bewertung in SPEICHERWERT werden die
            Auswirkungen des Hilfsenergiebedarfs auf die bilanzierten
            Netzflüsse berücksichtigt.
          </MethodikP>
          <MethodikP>
            Umwandlungsverluste, Selbstentladungsverluste und
            Hilfsenergiebedarf stellen unterschiedliche energetische Größen dar
            und dürfen bei der Bilanzierung nicht mehrfach berücksichtigt
            werden.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection
          id="einordnung-standby-messdaten"
          title="Einordnung anhand veröffentlichter Messdaten"
        >
          <MethodikP>
            Die Untersuchung von Orth et al. zeigt erhebliche Unterschiede im
            Standby-Verbrauch kommerzieller PV-Batteriesysteme.
          </MethodikP>
          <MethodikP>
            Bei vollständig entladenen Batteriespeichern wurden
            Leistungsaufnahmen zwischen {standbyDischarged.minW}&nbsp;W und{" "}
            {standbyDischarged.maxW}&nbsp;W ermittelt. Der Mittelwert beträgt{" "}
            {standbyDischarged.meanW}&nbsp;W, der Median{" "}
            {standbyDischarged.medianW}&nbsp;W.
          </MethodikP>
          <MethodikP>
            Im vollständig geladenen Zustand liegt der entsprechende
            Wertebereich zwischen {standbyCharged.minW}&nbsp;W und{" "}
            {standbyCharged.maxW}&nbsp;W. Der Mittelwert beträgt{" "}
            {standbyCharged.meanW}&nbsp;W, der Median {standbyCharged.medianW}
            &nbsp;W.{" "}
            <MethodikCite
              n={14}
              citeId={CITE.orthStandbyMesswerte}
              note="S. 17–18, Abb. 16"
            />
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "state", header: "Betriebszustand" },
              { key: "range", header: "Messbereich", numeric: true },
              { key: "mean", header: "Mittelwert", numeric: true },
              { key: "median", header: "Median", numeric: true },
            ]}
            rows={ORTH_STANDBY_MEASUREMENTS.map((row) => [
              row.label,
              `${row.minW}–${row.maxW} W`,
              `${row.meanW} W`,
              `${row.medianW} W`,
            ])}
            rowHeaders
          />

          <MethodikStandbyRangeFigure
            label="Abbildung 6 – Vergleich des Standby-Verbrauchs mit der Modellannahme"
            caption={
              <>
                Vergleich veröffentlichter Standby-Messwerte mit der konstanten
                Hilfsleistung des Batteriemodells {BATTERY_MODEL_VERSION}.
                Eigene Darstellung nach Orth et al. (2023), S. 17–18, Abb. 16.{" "}
                <MethodikCite n={14} citeId={CITE.orthStandbyAbbildung} />
              </>
            }
          />
        </MethodikSubSection>

        <MethodikSubSection title="Grenzen der Hilfsenergiemodellierung">
          <MethodikP>
            Die in SPEICHERGRENZE angesetzte Hilfsleistung von{" "}
            {formatDeNumber(aux.powerW, 0)}&nbsp;W liegt innerhalb der in der
            genannten Untersuchung dokumentierten Messwertbereiche.
          </MethodikP>
          <MethodikP>
            Sie stellt jedoch weder den Mittelwert dieser Untersuchung noch eine
            messtechnisch ermittelte Jahresdurchschnittsleistung eines
            konkreten Speichersystems dar.
          </MethodikP>
          <MethodikP>
            Reale Batteriesysteme können unterschiedliche Bereitschafts-,
            Ruhe- und Betriebszustände aufweisen. Die damit verbundenen
            Änderungen der Leistungsaufnahme werden im vorliegenden Modell
            nicht individuell aufgelöst.
          </MethodikP>
          <MethodikAssumptionBox>
            <MethodikP>
              Die konstante Hilfsleistung ist eine eigene vereinfachende
              Modellannahme.
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikP>
            Der Einfluss abweichender Hilfsleistungen auf die
            Simulationsergebnisse wird in der Sensitivitätsanalyse untersucht.
          </MethodikP>
          <MethodikP>
            Die Definitionen stehen in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-08-1">
              F-08.1 – Hilfsenergiebedarf
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#systemverbrauch-standby">
              Systemverbrauch / Standby
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 09 ——— */}
      <MethodikSection kicker="09" title="Selbstentladung">
        <MethodikSubSection title="Abgrenzung des Selbstentladungsverlustes">
          <MethodikP>
            Die Selbstentladung beschreibt in diesem Modell die zeitabhängige
            Abnahme des intern gespeicherten Energieinhalts, unabhängig von
            einer gezielten Energieentnahme zur Versorgung elektrischer
            Verbraucher.
          </MethodikP>
          <MethodikP>
            Sie wird getrennt vom elektrischen Hilfsenergiebedarf sowie von den
            Umwandlungsverlusten beim Laden und Entladen berücksichtigt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Modellannahme zur monatlichen Selbstentladung">
          <MethodikP>
            SPEICHERGRENZE verwendet eine konstante relative
            Selbstentladungsrate von:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`r_m=${texNumberDe(sd.monthlyRate, 2)}`}
          />
          <MethodikP>
            Dies entspricht einer modellierten Selbstentladung von{" "}
            {formatDeNumber(sd.monthlyRate * 100, 0, 2)}&nbsp;% des vorhandenen
            Energieinhalts innerhalb eines mittleren Modellmonats.
          </MethodikP>
          <MethodikP>
            Ein Modelljahr umfasst {formatDeNumber(scope.hoursPerYear, 0)}{" "}
            Stunden. Die mittlere Monatsdauer beträgt daher:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\overline{h}_m=\frac{${scope.hoursPerYear}}{12}=${texNumberDe(sd.hoursPerMonth, 0)}\,\mathrm{h}`}
          />
          <MethodikP>
            Die Selbstentladungsrate bezieht sich auf den jeweils vorhandenen
            Energieinhalt und nicht auf die maximale Speicherkapazität.
          </MethodikP>
          <MethodikP>
            Ein leerer Speicher verliert durch diesen Modellmechanismus keine
            weitere gespeicherte Energie.
          </MethodikP>
          <MethodikAssumptionBox>
            <MethodikP>
              Die gewählte monatliche Selbstentladungsrate ist eine eigene
              Modellannahme von SPEICHERGRENZE.
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikP>
            Weniger nennt für Lithium-Ionen-Batterien unter Verweis auf eine
            frühere Veröffentlichung eine Selbstentladung in der
            Größenordnung von 1&nbsp;% pro Monat. In seinem Simulationsmodell
            wird sie jedoch vernachlässigt.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerSelbstentladung}
              note="S. 29"
            />{" "}
            SPEICHERGRENZE berücksichtigt die Selbstentladung dagegen
            ausdrücklich als zeitabhängigen Verlust des gespeicherten
            Energieinhalts.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Umrechnung auf einzelne Simulationsintervalle">
          <MethodikP>
            Da die Simulation in 15-Minuten-Intervallen durchgeführt wird, muss
            die monatliche Selbstentladungsrate auf die Dauer eines einzelnen
            Zeitschritts umgerechnet werden.
          </MethodikP>
          <MethodikP>Die stündliche Restenergiequote beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`f_h=(1-r_m)^{1/\overline{h}_m}`}
          />
          <MethodikP>
            Für ein Zeitintervall der Dauer Δt ergibt sich die entsprechende
            Restenergiequote:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`f_{\Delta t}=(1-r_m)^{\Delta t/\overline{h}_m}`}
          />
          <MethodikP>
            Der relative Ladezustand nach Berücksichtigung der Selbstentladung
            ergibt sich aus:
          </MethodikP>
          <MethodikMath display math={String.raw`s_i^*=s_i f_{\Delta t}`} />
          <MethodikP>
            Der intern gespeicherte Energieinhalt nach der Selbstentladung
            beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SOC},i}^*=E_{\mathrm{SOC},i}f_{\Delta t}`}
          />
          <MethodikP>
            Die während des Zeitintervalls verlorene Energie ergibt sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SD},i}=E_{\mathrm{SOC},i}-E_{\mathrm{SOC},i}^*`}
          />
          <MethodikP>beziehungsweise:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SD},i}=C(s_i-s_i^*)`}
          />
          <MethodikP>
            Durch diese multiplikative Fortschreibung entspricht der
            verbleibende Energieanteil nach {texNumberDe(sd.hoursPerMonth, 0)}{" "}
            Stunden ohne weitere Energieflüsse genau{" "}
            {formatDeNumber((1 - sd.monthlyRate) * 100, 0, 2)}&nbsp;% des
            ursprünglichen Energieinhalts.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Zeitlicher Verlauf ohne Ladung und Entladung">
          <MethodikP>
            Für einen isoliert betrachteten Speicher ohne weitere Lade- und
            Entladevorgänge ergibt sich nach t Stunden:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E(t)=E_0(1-r_m)^{t/\overline{h}_m}`}
          />
          <MethodikP>
            Wird die Zeit in mittleren Modellmonaten m angegeben, vereinfacht
            sich die Beziehung zu:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E(m)=E_0\cdot${texNumberDe(1 - sd.monthlyRate, 2)}^m`}
          />
          <MethodikP>
            Für einen anfänglichen Energieinhalt von{" "}
            {formatDeNumber(SELF_DISCHARGE_TABLE_INITIAL_KWH, 0)}&nbsp;kWh
            ergeben sich beispielsweise:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "duration", header: "Speicherdauer" },
              { key: "remaining", header: "Verbleibender Energieinhalt", numeric: true },
            ]}
            rows={SELF_DISCHARGE_TABLE_MONTHS.map((months) => [
              months === 0
                ? "Anfangszustand"
                : `${months} ${months === 1 ? "Monat" : "Monate"}`,
              `${formatDeNumber(selfDischargeState(SELF_DISCHARGE_TABLE_INITIAL_KWH, months).remainingKwh, 3)} kWh`,
            ])}
            rowHeaders
          />
          <MethodikP>
            Nach zwölf mittleren Modellmonaten verbleiben in diesem isolierten
            Beispiel rund{" "}
            {formatDeNumber(
              selfDischargeState(SELF_DISCHARGE_TABLE_INITIAL_KWH, 12).remainingShare * 100,
              2
            )}
            &nbsp;% des ursprünglichen Energieinhalts.
          </MethodikP>
          <MethodikP>
            Die Selbstentladung wird nicht als linearer jährlicher Abzug von
            12&nbsp;% der nutzbaren Speicherkapazität modelliert.
          </MethodikP>

          <MethodikSelfDischargeChart
            label="Abbildung 7 – Zeitlicher Verlauf der Selbstentladung"
            caption="Isoliertes Rechenbeispiel zur modellierten Selbstentladung. Ohne Lade- und Entladevorgänge, ohne Hilfsenergiebedarf und ohne automatische Reservenerhaltung. Eigene Modellrechnung."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Berücksichtigung innerhalb der Simulation">
          <MethodikP>
            Die Selbstentladung wird zu Beginn jedes Zeitschritts auf den
            vorhandenen internen Energieinhalt angewendet.
          </MethodikP>
          <MethodikP>
            Die anschließend berechneten Lade- und Entladevorgänge
            berücksichtigen den durch die Selbstentladung bereits veränderten
            Ladezustand.
          </MethodikP>
          <MethodikP>
            Die Selbstentladung wirkt auf den gesamten gespeicherten
            Energieinhalt einschließlich einer gegebenenfalls vorhandenen
            Notstromreserve.
          </MethodikP>
          <MethodikP>
            Eine aufgrund der Selbstentladung unterschrittene Reservegrenze wird
            nicht durch eine künstliche Anhebung des Ladezustands korrigiert.
          </MethodikP>
          <MethodikP>
            Stattdessen erfolgt die in{" "}
            <DocLink href={`#${RESERVE_SECTION_ID}`}>Abschnitt 10</DocLink>{" "}
            beschriebene energetisch bilanzierte Reservenerhaltung.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber Batteriealterung">
          <MethodikP>
            Die Selbstentladung führt zu einer zeitabhängigen Abnahme des
            aktuell gespeicherten Energieinhalts.
          </MethodikP>
          <MethodikP>
            Sie ist von der langfristigen Abnahme der maximal nutzbaren
            Speicherkapazität infolge der Batteriealterung zu unterscheiden.
          </MethodikP>
          <MethodikP>
            Durch erneutes Laden kann ein infolge der Selbstentladung
            entstandener Energieverlust ausgeglichen werden. Eine altersbedingt
            reduzierte Speicherkapazität wird dadurch nicht wiederhergestellt.
          </MethodikP>
          <MethodikP>
            Innerhalb der einzelnen historischen Wetterjahressimulationen von
            SPEICHERGRENZE wird die jeweils untersuchte nutzbare
            Speicherkapazität als konstant behandelt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Grenzen der Selbstentladungsmodellierung">
          <MethodikP>
            Temperaturabhängige, ladezustandsabhängige, altersabhängige und
            zellspezifische Selbstentladungsverläufe werden nicht individuell
            modelliert.
          </MethodikP>
          <MethodikP>
            Der Wert von {formatDeNumber(sd.monthlyRate * 100, 0, 2)}&nbsp;% pro
            mittlerem Modellmonat ist ein festgelegter Modellparameter und keine
            aus einer produktspezifischen Messung übernommene
            Selbstentladungskennlinie.
          </MethodikP>
          <MethodikP>
            Die zeitliche Umrechnung beschreibt die mathematische Umsetzung
            dieser Annahme.
          </MethodikP>
          <MethodikP>
            Die Definition steht in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-07-2">
              F-07.2 – Selbstentladung
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 10 ——— */}
      <MethodikSection kicker="10" title="Notstromreserve und Reservenerhaltung">
        <MethodikSubSection title="Zweck einer zusätzlichen Notstromreserve">
          <MethodikP>
            Bei ersatzstromfähigen PV-Batteriesystemen kann ein Teil der
            verfügbaren Speicherkapazität für eine mögliche Stromversorgung bei
            Netzausfall vorgehalten werden.
          </MethodikP>
          <MethodikP>
            Orth, Weniger und Meissner weisen darauf hin, dass ein solcher
            zusätzlicher Kapazitätsbedarf von der im gewöhnlichen Betrieb
            genutzten Speicherkapazität zu unterscheiden ist.{" "}
            <MethodikCite n={13} citeId={CITE.orthReserveKontext} note="S. 17" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE berücksichtigt diese Anforderung durch eine optional
            konfigurierbare Notstromreserve.
          </MethodikP>
          <MethodikP>
            Die Reserve reduziert den Energieinhalt, der für die reguläre
            Eigenverbrauchsoptimierung entnommen werden darf.
          </MethodikP>
          <MethodikP>
            Sie wird als absoluter Energiewert in kWh vorgegeben und nicht als
            unveränderlicher prozentualer Ladezustand.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Geschützter Kapazitätsbereich">
          <MethodikP>
            Für eine nutzbare Speicherkapazität C und eine gewählte
            Notstromreserve R ergibt sich:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`R_{\mathrm{eff}}=\min(R,C)`}
          />
          <MethodikMath
            display
            math={String.raw`s_{\min}=\frac{R_{\mathrm{eff}}}{C}`}
          />
          <MethodikP>Der regulär verfügbare Kapazitätsbereich beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`C_{\mathrm{Betrieb}}=C-R_{\mathrm{eff}}`}
          />
          <MethodikP>
            Die Reserve wird nicht zur Versorgung folgender regulärer
            Energiebedarfe entladen:
          </MethodikP>
          <MethodikList
            items={[
              "Haushaltsstrom;",
              "Wärmepumpe;",
              "Elektroauto;",
              "Hilfsenergiebedarf des Speichersystems.",
            ]}
          />
          <MethodikP>
            Auch eine reguläre Netzeinspeisung aus der Batterie ist im Modell
            nicht vorgesehen.
          </MethodikP>
          <MethodikP>
            Die geschützte Reserve wird bei der Ermittlung des regulär
            entnehmbaren Energieinhalts berücksichtigt.
          </MethodikP>
          <MethodikP>
            Ist die wirksame Speicherkapazität kleiner als die gewünschte
            Reserve, kann die gewünschte Reserve nicht vollständig
            bereitgestellt werden.
          </MethodikP>
          <MethodikP>
            In diesem Fall wird die wirksame Reserve durch die vorhandene
            Speicherkapazität begrenzt. Eine reguläre Batterieentladung findet
            nicht statt.
          </MethodikP>
          <MethodikP>
            Die Aufteilung der nutzbaren Speicherkapazität in geschützte
            Reserve, regulär verfügbare Energie und freien Speicherplatz zeigt{" "}
            <DocLink href="#abbildung-3">Abbildung 3</DocLink> in{" "}
            <DocLink href={`#${CAPACITY_SECTION_ID}`}>Abschnitt 04</DocLink>.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Automatische Reservenerhaltung">
          <MethodikP>
            Die natürliche Selbstentladung wirkt auch auf den für die
            Notstromreserve vorgesehenen Energieinhalt.
          </MethodikP>
          <MethodikP>
            Seit Batteriemodell 1.3.0 berücksichtigt SPEICHERGRENZE eine
            automatische energetische Erhaltung der konfigurierten
            Notstromreserve.
          </MethodikP>
          <MethodikP>
            Wird die Reservegrenze infolge der Selbstentladung unterschritten,
            wird die fehlende Energie nach Möglichkeit über den Ladepfad wieder
            zugeführt.
          </MethodikP>
          <MethodikP>Dabei gilt folgende Priorität:</MethodikP>
          <OrderedList
            items={[
              "Verwendung des nach der direkten Lastversorgung und PV-Versorgung des Hilfsenergiebedarfs verbleibenden PV-Überschusses.",
              "Ergänzender Netzbezug, soweit der verfügbare PV-Überschuss nicht ausreicht.",
              "Fortsetzung der regulären PV-Batterieladung innerhalb des verbleibenden Ladeenergiebudgets.",
            ]}
          />
          <MethodikP>
            Netzstrom wird im aktuellen Modell ausschließlich zur
            Wiederherstellung der geschützten Notstromreserve geladen.
          </MethodikP>
          <MethodikP>
            Eine allgemeine Batterieladung aus dem Netz, beispielsweise zur
            Nutzung zeitvariabler Stromtarife, ist nicht Bestandteil dieser
            Betriebsstrategie.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Berechnung des Reservedefizits">
          <MethodikP>
            Nach der Selbstentladung ergibt sich das interne Energiedefizit
            unterhalb der wirksamen Reserve aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`D_i=\max(0,R_{\mathrm{eff}}-E_{\mathrm{SOC},i}^*)`}
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <SymbolList
            items={[
              {
                key: "d",
                content: (
                  <>
                    <MethodikMath math={String.raw`D_i`} /> das auszugleichende
                    interne Reservedefizit in kWh;
                  </>
                ),
              },
              {
                key: "r",
                content: (
                  <>
                    <MethodikMath math={String.raw`R_{\mathrm{eff}}`} /> die
                    wirksame Notstromreserve in kWh;
                  </>
                ),
              },
              {
                key: "e",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{SOC},i}^*`} /> den
                    intern gespeicherten Energieinhalt nach Selbstentladung in
                    kWh.
                  </>
                ),
              },
            ]}
          />
          <MethodikP>
            Die zum vollständigen Ausgleich dieses Defizits erforderliche
            Energie am Eingang des Ladepfades beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Res,erf},i}=\frac{D_i}{\eta_{\mathrm{ch}}}`}
          />
          <MethodikP>
            Der Ladewirkungsgrad wird mit derselben Modellannahme berücksichtigt
            wie bei der regulären PV-Batterieladung.
          </MethodikP>
          <MethodikP>
            Für die Ladung aus dem Netz wird im Modell ebenfalls dieser
            Ladewirkungsgrad angesetzt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Reservenerhaltung aus PV-Überschuss">
          <MethodikP>Mit dem maximalen Ladeenergiebudget</MethodikP>
          <MethodikMath
            display
            math={String.raw`B_{\mathrm{ch},i}=P_{\mathrm{ch,max}}\Delta t`}
          />
          <MethodikP>
            ergibt sich die zur Reservenerhaltung eingesetzte PV-Energie aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV,Res},i}=\min\left(E_{\mathrm{sur,Aux},i},\frac{D_i}{\eta_{\mathrm{ch}}},B_{\mathrm{ch},i}\right)`}
          />
          <MethodikP>
            Dabei bezeichnet{" "}
            <MethodikMath math={String.raw`E_{\mathrm{sur,Aux},i}`} /> den nach
            direkter Lastversorgung und PV-Versorgung des
            Hilfsenergiebedarfs verbleibenden PV-Überschuss.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Ergänzende Reservenerhaltung aus dem Netz">
          <MethodikP>
            Kann die Reserve mit dem verfügbaren PV-Überschuss nicht vollständig
            wiederhergestellt werden, wird das verbleibende Defizit innerhalb
            des noch verfügbaren Ladeenergiebudgets durch Netzstrom
            ausgeglichen:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Netz,Res},i}=\min\left(\frac{D_i}{\eta_{\mathrm{ch}}}-E_{\mathrm{PV,Res},i},B_{\mathrm{ch},i}-E_{\mathrm{PV,Res},i}\right)`}
          />
          <MethodikP>Der wiederhergestellte interne Energieinhalt beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{stored,Res},i}=\eta_{\mathrm{ch}}\left(E_{\mathrm{PV,Res},i}+E_{\mathrm{Netz,Res},i}\right)`}
          />
          <MethodikP>
            Die zur Reservenerhaltung aufgenommene Energie wird auf dasselbe
            Ladeenergiebudget angerechnet wie die reguläre PV-Batterieladung.
          </MethodikP>
          <MethodikP>
            Das für die anschließende reguläre Ladung verbleibende
            Energiebudget beträgt somit:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`B_{\mathrm{ch,rest},i}=B_{\mathrm{ch},i}-E_{\mathrm{PV,Res},i}-E_{\mathrm{Netz,Res},i}`}
          />
          <MethodikP>
            Reicht die verfügbare Ladeleistung innerhalb des Zeitschritts nicht
            zur vollständigen Wiederherstellung der Reserve aus, verbleibt ein
            Energiedefizit.
          </MethodikP>
          <MethodikP>
            Dieses wird innerhalb der nachfolgenden Zeitschritte erneut
            berücksichtigt.
          </MethodikP>
          <MethodikP>
            Eine künstliche Erhöhung des Ladezustands ohne entsprechende
            Energiezufuhr findet nicht statt.
          </MethodikP>

          <MethodikReserveMaintenanceFlow
            label="Abbildung 8 – Ablauf der automatischen Reservenerhaltung"
            caption={`Ablauf der automatischen Reservenerhaltung im Batteriemodell ${BATTERY_MODEL_VERSION}. Eigene Darstellung der implementierten Betriebsstrategie.`}
          />
        </MethodikSubSection>

        <MethodikSubSection title="Rechenbeispiel — Jährlicher Energiebedarf zur Reservenerhaltung">
          <MethodikP>
            Zur isolierten Betrachtung der Reservenerhaltung wird ein
            Batteriespeicher mit einer konstant vorgehaltenen Reserve von{" "}
            {formatDeNumber(reserveExampleMain.reserveKwh, 0)}&nbsp;kWh
            betrachtet.
          </MethodikP>
          <MethodikP>
            Der Speicher befindet sich zu Beginn jedes Zeitschritts genau an der
            Reservegrenze. Es stehen keine PV-Überschüsse zur Reservenerhaltung
            zur Verfügung.
          </MethodikP>
          <MethodikP>
            Weitere Energieflüsse, insbesondere der Hilfsenergiebedarf, werden
            für dieses vereinfachte Rechenbeispiel getrennt betrachtet.
          </MethodikP>
          <MethodikP>
            Die durch Selbstentladung verlorene Energie je Zeitschritt ergibt
            sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SD,Res},i}=R\left(1-f_{\Delta t}\right)`}
          />
          <MethodikP>
            Für R&nbsp;=&nbsp;{formatDeNumber(reserveExampleMain.reserveKwh, 0)}
            &nbsp;kWh und eine Zeitschrittweite von 15 Minuten beträgt dieser
            Verlust rund{" "}
            {formatDeNumber(reserveExampleMain.stepLossKwh * 1000, 3)}&nbsp;Wh
            je Zeitschritt.
          </MethodikP>
          <MethodikP>
            Bei vollständiger Wiederherstellung der Reserve nach jedem
            Zeitschritt ergibt sich für ein Modelljahr:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{stored,Res},a}=N_{\mathrm{Jahr}}R(1-f_{\Delta t})`}
          />
          <MethodikP>
            Dabei bezeichnet{" "}
            <MethodikMath math={String.raw`N_{\mathrm{Jahr}}`} /> die Anzahl der
            Zeitschritte eines Modelljahres (
            {formatDeNumber(scope.stepsPerYear, 0)}).
          </MethodikP>
          <MethodikP>
            Unter Berücksichtigung des Ladewirkungsgrads beträgt der
            erforderliche Netzbezug:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Netz,Res},a}=\frac{N_{\mathrm{Jahr}}R(1-f_{\Delta t})}{\eta_{\mathrm{ch}}}`}
          />
          <MethodikP>
            Mit dem Ladewirkungsgrad von {effPct(eff.etaCh)} ergeben sich
            folgende gerundete Werte:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "reserve", header: "Notstromreserve" },
              {
                key: "grid",
                header: "Jährlicher Netzbezug zur Reservenerhaltung",
                numeric: true,
              },
            ]}
            rows={reserveExamples.map((example) => [
              `${formatDeNumber(example.reserveKwh, 1)} kWh`,
              `${formatDeNumber(example.gridImportKwhPerYear, 2)} kWh/a`,
            ])}
            rowHeaders
          />
          <MethodikP>
            Die angegebenen Werte beziehen sich ausschließlich auf das isolierte
            Rechenbeispiel mit kontinuierlicher Wiederherstellung der Reserve
            aus Netzstrom.
          </MethodikP>
          <MethodikP>
            Der tatsächliche modellierte Netzbezug zur Reservenerhaltung hängt
            vom zeitlichen Ladezustandsverlauf und den verfügbaren
            PV-Überschüssen ab.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Energetische und wirtschaftliche Bilanzierung">
          <MethodikP>
            Der Netzbezug zur Reservenerhaltung wird separat vom Netzbezug der
            betrachteten Verbraucher und vom Netzanteil des
            Hilfsenergiebedarfs erfasst.
          </MethodikP>
          <MethodikP>Für den gesamten Netzbezug gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Netz,gesamt}}=E_{\mathrm{Netz,Last}}+E_{\mathrm{Netz,Aux}}+E_{\mathrm{Netz,Res}}`}
          />
          <MethodikP>
            Sämtliche Energieanteile werden jeweils einmal in der Netzbilanz
            berücksichtigt.
          </MethodikP>
          <MethodikP>
            Die zur Reservenerhaltung aus dem Netz bezogene Energie wird nicht
            dem PV-Eigenverbrauch oder der solaren Eigenversorgung zugerechnet.
          </MethodikP>
          <MethodikP>
            In SPEICHERWERT wird sie als bezogene elektrische Energie
            wirtschaftlich berücksichtigt.
          </MethodikP>
          <MethodikP>
            Die bloße Wiederherstellung der Reserve erzeugt keine äquivalenten
            Vollzyklen. Diese werden im Modell anhand der abgegebenen
            DC-seitigen Entladeenergie bestimmt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Berücksichtigung bei der Speicherdimensionierung">
          <MethodikP>
            Die Reserve stellt bei der Dimensionierung einen zusätzlichen
            Kapazitätsbedarf dar.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE bestimmt deshalb die technische Speichergrenze
            unabhängig von der gewählten Notstromreserve.
          </MethodikP>
          <MethodikP>
            Die Reserve wird anschließend bei der Bestimmung der empfohlenen
            Anfangskapazität berücksichtigt.
          </MethodikP>
          <MethodikP>
            Dadurch bleibt das technische Auslastungskriterium auf den
            regulären energetischen Einsatz des Batteriespeichers ausgerichtet.
          </MethodikP>
          <MethodikP>
            Die energetischen Ergebnisse des empfohlenen Speichers werden
            dagegen unter Berücksichtigung der tatsächlich gewählten Reserve
            berechnet.
          </MethodikP>
          <MethodikP>
            Die vollständige Dimensionierungsmethodik wird in einem gesonderten
            Dokument erläutert.
          </MethodikP>
          <MethodikP>
            Die Definition steht in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-09-3">
              F-09.3 – Empfohlene Anfangskapazität
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber tatsächlicher Notstromfähigkeit">
          <MethodikP>
            Die modellierte Notstromreserve beschreibt einen geschützten
            internen Energieinhalt des Batteriespeichers.
          </MethodikP>
          <MethodikP>
            Sie stellt keine Prüfung der elektrischen Ersatzstromfähigkeit eines
            konkreten Systems dar.
          </MethodikP>
          <MethodikP>
            Insbesondere werden folgende Eigenschaften nicht untersucht:
          </MethodikP>
          <MethodikList
            items={[
              "die technische Fähigkeit zum Insel- oder Ersatzstrombetrieb;",
              "die bei Netzausfall tatsächlich verfügbare elektrische Leistung;",
              "die Umschaltzeit bei Netzausfall;",
              "die Versorgung einzelner Stromkreise oder des gesamten Gebäudes;",
              "das Verhalten bei längeren Stromausfällen;",
              "produktspezifische Lade-, Schutz- und Abschaltfunktionen.",
            ]}
          />
          <MethodikP>
            Die automatische Reservenerhaltung setzt eine entsprechende
            Ladefunktion des realen Speichersystems sowie die Verfügbarkeit
            einer geeigneten Energiequelle voraus.
          </MethodikP>
          <MethodikP>
            Die tatsächliche Verfügbarkeit der gewünschten Reserve kann unter
            realen Betriebsbedingungen nicht garantiert werden.
          </MethodikP>
          <MethodikAssumptionBox>
            <MethodikP>
              Die konfigurierte Reservegröße und der implementierte Algorithmus
              zur Reservenerhaltung sind eigene methodische Festlegungen von
              SPEICHERGRENZE.
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikP>
            Die Untersuchung von Orth et al. (2022) liefert den fachlichen
            Kontext zur zusätzlichen Reservekapazität, jedoch keine
            unmittelbare wissenschaftliche Herleitung unseres konkreten
            Ladealgorithmus oder der angebotenen Reservegrößen.{" "}
            <MethodikCite
              n={13}
              citeId={CITE.orthReserveAbgrenzung}
              note="S. 17"
            />
          </MethodikP>
          <MethodikP>
            Die Definitionen stehen in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-07-3">
              F-07.3 – Notstromreserve
            </DocLink>
            ,{" "}
            <DocLink href="/methodik/referenz#f-03-2">
              F-03.2 – Aufteilung des Netzbezugs
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#f-09-3">
              F-09.3 – Empfohlene Anfangskapazität
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 11 ——— */}
      <MethodikSection kicker="11" title="Energiebilanz">
        <MethodikSubSection title="Grundlagen der energetischen Bilanzierung">
          <MethodikP>
            Die energetische Modellierung eines PV-Batteriesystems erfordert
            eine konsistente Bilanzierung sämtlicher zugeführter, abgegebener,
            gespeicherter und umgewandelter Energiemengen.
          </MethodikP>
          <MethodikP>
            Die Beschreibung der Batterie über ihren gespeicherten
            Energieinhalt sowie die getrennte Betrachtung von PV-Erzeugung,
            Direktverbrauch, Batterieentladung und Netzflüssen entsprechen dem
            grundlegenden energetischen Modellierungsansatz nach Weniger.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerBilanzierung}
              note="S. 29–31, Gl. 3.10–3.11 und 4.1–4.6"
            />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE erweitert diesen Ansatz um eine separate
            Bilanzierung des Hilfsenergiebedarfs, der Selbstentladung und der
            automatischen Reservenerhaltung.
          </MethodikP>
          <MethodikP>
            Innerhalb des Berechnungsmodells werden zwei energetische
            Betrachtungsebenen unterschieden:
          </MethodikP>
          <MethodikList
            items={[
              "die AC-äquivalente Bilanz der elektrischen Energieflüsse;",
              "die interne Energiebilanz des Batteriespeichers.",
            ]}
          />
          <MethodikP>
            Durch die Verknüpfung beider Betrachtungsebenen lässt sich die
            vollständige energetische Systembilanz bestimmen.
          </MethodikP>
          <MethodikAssumptionBox title="Eigene Implementierung">
            <MethodikP>
              Die erweiterten Energiebilanzgleichungen dieses Abschnitts und
              die darauf aufbauenden Rechenbeispiele sind die eigene
              Implementierung und die eigenen Rechnungen von SPEICHERGRENZE
              (Batteriemodell {BATTERY_MODEL_VERSION}). Aus der Literatur
              stammt das energetische Modellierungsprinzip.
            </MethodikP>
          </MethodikAssumptionBox>
        </MethodikSubSection>

        <MethodikSubSection title="AC-äquivalente Energiebilanz">
          <MethodikP>Für jedes Simulationsintervall gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV},i}+E_{\mathrm{Netz,Bezug},i}+E_{\mathrm{Bat,dis,AC},i}=E_{\mathrm{Last},i}+E_{\mathrm{Aux},i}+E_{\mathrm{Bat,ch},i}+E_{\mathrm{Netz,Ein},i}`}
          />
          <MethodikTable
            columns={[
              { key: "size", header: "Energiegröße" },
              { key: "meaning", header: "Bedeutung" },
            ]}
            rows={[
              [
                <MethodikMath key="pv" math={String.raw`E_{\mathrm{PV}}`} />,
                "Modellierte PV-Erzeugung",
              ],
              [
                <MethodikMath key="netz" math={String.raw`E_{\mathrm{Netz,Bezug}}`} />,
                "Gesamter Netzbezug",
              ],
              [
                <MethodikMath key="dis" math={String.raw`E_{\mathrm{Bat,dis,AC}}`} />,
                "AC-seitig abgegebene Batterieenergie",
              ],
              [
                <MethodikMath key="last" math={String.raw`E_{\mathrm{Last}}`} />,
                "Energiebedarf der betrachteten Verbraucher",
              ],
              [
                <MethodikMath key="aux" math={String.raw`E_{\mathrm{Aux}}`} />,
                "Elektrischer Hilfsenergiebedarf",
              ],
              [
                <MethodikMath key="ch" math={String.raw`E_{\mathrm{Bat,ch}}`} />,
                "Gesamte Energie am Eingang des Batterieladepfades",
              ],
              [
                <MethodikMath key="ein" math={String.raw`E_{\mathrm{Netz,Ein}}`} />,
                "Netzeinspeisung",
              ],
            ]}
          />
          <MethodikP>Sämtliche Energiegrößen werden in kWh angegeben.</MethodikP>
          <MethodikP>
            Die Energie am Eingang des Batterieladepfades umfasst sowohl die
            reguläre PV-Batterieladung als auch die gegebenenfalls erforderliche
            Reservenerhaltung aus PV-Überschüssen und Netzstrom.
          </MethodikP>
          <MethodikP>
            Die AC-seitige Batterieentladung umfasst die Energie zur
            Versorgung der betrachteten Verbraucher sowie den aus der Batterie
            gedeckten Anteil des Hilfsenergiebedarfs.
          </MethodikP>
          <MethodikP>
            Die internen Umwandlungsverluste werden innerhalb dieser
            AC-bezogenen Bilanz nicht zusätzlich angesetzt. Sie sind bereits in
            der Beziehung zwischen Ladeenergie, Entladeenergie und internem
            Energieinhalt enthalten.
          </MethodikP>
          <MethodikP>
            Bei der vollständigen Bilanz des Wohngebäudes wird auch die
            modellierte Fahrzeugladung am Wohnort berücksichtigt. Erfolgt die
            PV-Überschussladung des Elektroautos nach dem stationären
            Speicherbetrieb, werden die entsprechenden Energieflüsse aus dem
            verbleibenden PV-Überschuss und dem ergänzenden Netzbezug
            bilanziert.
          </MethodikP>
          <MethodikP>
            Die Fahrzeugladung darf dabei nicht mehrfach als Energiebedarf oder
            PV-Verbrauch berücksichtigt werden.
          </MethodikP>
          <MethodikP>
            Eine ausführliche Beschreibung der unterschiedlichen
            Fahrzeugladestrategien findet sich im Dokument „
            <DocLink href="/methodik/elektroauto-ladeprofil">
              Elektroauto-Ladeprofil
            </DocLink>
            “.
          </MethodikP>
          <MethodikP>
            Die Definition steht in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-03-1">
              F-03.1 – Systemgrenze
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Aufteilung des Netzbezugs">
          <MethodikP>
            Der gesamte Netzbezug setzt sich aus drei getrennt bilanzierten
            Energieanteilen zusammen:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Netz,gesamt}}=E_{\mathrm{Netz,Last}}+E_{\mathrm{Netz,Aux}}+E_{\mathrm{Netz,Res}}`}
          />
          <MethodikP>
            Der Netzbezug der betrachteten Verbraucher umfasst den
            Haushaltsstrombedarf sowie gegebenenfalls die Wärmepumpe und die
            Fahrzeugladung am Wohnort.
          </MethodikP>
          <MethodikP>
            Der Netzbezug zur Versorgung des Speichersystems und der Netzbezug
            zur Erhaltung der Notstromreserve werden separat erfasst.
          </MethodikP>
          <MethodikP>
            Diese Unterscheidung ist insbesondere für die Interpretation der
            energetischen Kennzahlen und die wirtschaftliche Bewertung von
            Bedeutung.
          </MethodikP>
          <MethodikP>
            Der Netzbezug der betrachteten Verbraucher ist nicht zwangsläufig
            mit dem gesamten Netzbezug am modellierten Netzanschlusspunkt
            identisch.
          </MethodikP>
          <MethodikP>
            SPEICHERWERT berücksichtigt den gesamten Netzbezug bei der
            wirtschaftlichen Bewertung.
          </MethodikP>
          <MethodikP>
            Die Definition steht in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-03-2">
              F-03.2 – Aufteilung des Netzbezugs
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Interne Energiebilanz des Batteriespeichers">
          <MethodikP>
            Der Batteriespeicher wird durch seinen zeitabhängigen internen
            Energieinhalt beschrieben.
          </MethodikP>
          <MethodikP>Für jedes Simulationsintervall ergibt sich:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{SOC},i+1}=E_{\mathrm{SOC},i}+E_{\mathrm{stored},i}-E_{\mathrm{entnommen},i}-E_{\mathrm{SD},i}`}
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <SymbolList
            items={[
              {
                key: "soc",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{SOC},i}`} /> den
                    internen Energieinhalt zu Beginn des Zeitschritts;
                  </>
                ),
              },
              {
                key: "soc1",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{SOC},i+1}`} /> den
                    internen Energieinhalt am Ende des Zeitschritts;
                  </>
                ),
              },
              {
                key: "stored",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{stored},i}`} /> die
                    gesamte intern gespeicherte Ladeenergie einschließlich der
                    Reservenerhaltung;
                  </>
                ),
              },
              {
                key: "entn",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{entnommen},i}`} />{" "}
                    die gesamte intern entnommene Energie;
                  </>
                ),
              },
              {
                key: "sd",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{SD},i}`} /> den
                    Selbstentladungsverlust.
                  </>
                ),
              },
            ]}
          />
          <MethodikP>
            Die intern gespeicherte Energie ergibt sich aus der gesamten
            zugeführten Ladeenergie unter Berücksichtigung des
            Ladewirkungsgrads:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{stored},i}=E_{\mathrm{Bat,ch},i}\,\eta_{\mathrm{ch}}`}
          />
          <MethodikP>
            Die intern entnommene Energie ergibt sich aus der abgegebenen
            AC-seitigen Entladeenergie:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{entnommen},i}=\frac{E_{\mathrm{Bat,dis,AC},i}}{\eta_{\mathrm{dis}}}`}
          />
          <MethodikP>
            Die Änderung des gespeicherten Energieinhalts kann sowohl positiv
            als auch negativ sein.
          </MethodikP>
          <MethodikP>
            Die gespeicherte Energie wird weder durch die Festlegung einer
            Entladegrenze noch durch die Reservenerhaltung ohne entsprechende
            Energiezufuhr erhöht.
          </MethodikP>
          <MethodikP>
            Die Definitionen stehen in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-07-1">
              F-07.1 – Fortschreibung des Ladezustands
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#f-07-2">
              F-07.2 – Selbstentladung
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Vollständige energetische Systembilanz">
          <MethodikP>
            Die gesamte Verlustenergie des Batteriespeichers ergibt sich aus
            den Ladeverlusten, den Entladeverlusten und der Selbstentladung:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Verlust,Bat},i}=E_{\mathrm{loss,ch},i}+E_{\mathrm{loss,dis},i}+E_{\mathrm{SD},i}`}
          />
          <MethodikP>
            Der elektrische Hilfsenergiebedarf wird getrennt von diesen
            Verlustgrößen bilanziert.
          </MethodikP>
          <MethodikP>
            Durch die Verknüpfung der AC-äquivalenten Energiebilanz mit der
            internen Speicherenergiebilanz ergibt sich:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV},i}+E_{\mathrm{Netz,Bezug},i}=E_{\mathrm{Last},i}+E_{\mathrm{Aux},i}+E_{\mathrm{Netz,Ein},i}+E_{\mathrm{Verlust,Bat},i}+\Delta E_{\mathrm{SOC},i}`}
          />
          <MethodikP>mit</MethodikP>
          <MethodikMath
            display
            math={String.raw`\Delta E_{\mathrm{SOC},i}=E_{\mathrm{SOC},i+1}-E_{\mathrm{SOC},i}`}
          />
          <MethodikP>
            Diese Gleichung umfasst die Energiezufuhr, die Versorgung
            elektrischer Verbraucher, den Hilfsenergiebedarf, die
            Netzeinspeisung, die Batterieverluste und die Änderung des
            gespeicherten Energieinhalts.
          </MethodikP>
          <MethodikP>
            Die Batterie erscheint innerhalb dieser vollständigen Systembilanz
            nicht als zusätzliche Energiequelle. Sie verschiebt Energie
            zeitlich und verursacht dabei modellierte Verluste.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Rechenbeispiel — Energiebilanz eines Ladeintervalls">
          <MethodikP>
            Betrachtet wird ein einzelnes 15-Minuten-Intervall mit folgenden
            Ausgangsbedingungen:
          </MethodikP>
          <MethodikList
            items={[
              `Nutzbare Speicherkapazität: ${formatDeNumber(balanceExample.usableCapacityKwh, 0)} kWh`,
              `Anfänglicher Energieinhalt: ${formatDeNumber(ENERGY_BALANCE_EXAMPLE_INPUT.initialSocKwh, 0)} kWh`,
              "Notstromreserve: deaktiviert",
              `PV-Erzeugung: ${formatDeNumber(balanceExample.pvKwh, 0)} kWh`,
              `Elektrischer Energiebedarf der Verbraucher: ${formatDeNumber(balanceExample.loadKwh, 1)} kWh`,
              `Hilfsenergiebedarf: ${formatDeNumber(balanceExample.auxKwh, 5)} kWh`,
              `Maximale Ladeleistung: ${formatDeNumber(exampleChargePowerKw, 0)} kW`,
              `Ladewirkungsgrad: ${formatDeNumber(eff.etaCh * 100, 2)} %`,
            ]}
          />
          <MethodikP>
            Der Batteriespeicher ist zu Beginn des Intervalls leer. Daher
            entsteht in diesem Intervall vor der Ladung kein
            Selbstentladungsverlust.
          </MethodikP>
          <MethodikP>
            Das maximal verfügbare Ladeenergiebudget beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Bat,ch,max}}=${texNumberDe(exampleChargePowerKw, 0)}\cdot${dt}=${texNumberDe(balanceExample.maxChargePathKwh, 2)}\,\mathrm{kWh}`}
          />
          <MethodikP>
            Nach der Versorgung der Verbraucher und des Hilfsenergiebedarfs
            verbleibt ein PV-Überschuss von:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{sur,Aux}}=${texNumberDe(balanceExample.pvKwh, 0)}-${texNumberDe(balanceExample.loadKwh, 1)}-${texNumberDe(balanceExample.auxKwh, 5)}=${texNumberDe(balanceExample.surplusAfterAuxKwh, 5)}\,\mathrm{kWh}`}
          />
          <MethodikP>
            Die Batterieladung wird daher durch die verfügbare Ladeleistung
            begrenzt.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "size", header: "Energiegröße" },
              { key: "result", header: "Ergebnis", numeric: true },
            ]}
            rows={[
              ["PV-Erzeugung", kwh5(balanceExample.pvKwh)],
              ["Versorgung der Verbraucher", kwh5(balanceExample.loadKwh)],
              ["Hilfsenergiebedarf", kwh5(balanceExample.auxKwh)],
              ["Energie am Ladepfad", kwh5(balanceExample.chargePathKwh)],
              ["Intern gespeicherte Energie", kwh5(balanceExample.storedKwh)],
              ["Ladeverluste", kwh5(balanceExample.chargeLossKwh)],
              ["Netzeinspeisung", kwh5(balanceExample.exportKwh)],
              ["Netzbezug", kwh5(balanceExample.importKwh)],
            ]}
          />
          <MethodikP>Für die vollständige Systembilanz gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`${texNumberDe(balanceExample.pvKwh, 0)}=${texNumberDe(balanceExample.loadKwh, 1)}+${texNumberDe(balanceExample.auxKwh, 5)}+${texNumberDe(balanceExample.exportKwh, 5)}+${texNumberDe(balanceExample.chargeLossKwh, 5)}+${texNumberDe(balanceExample.storedKwh, 5)}`}
          />
          <MethodikP>
            Sämtliche Energiemengen sind damit innerhalb der definierten
            Systemgrenze vollständig bilanziert.
          </MethodikP>

          <MethodikEnergyBalanceSankey
            label="Abbildung 9 – Vollständige Energiebilanz eines Ladeintervalls"
            caption="Vollständige energetische Bilanz eines beispielhaften 15-Minuten-Intervalls. Eigene Modellrechnung nach Batteriemodell 1.3.1."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Bilanzierung eines vollständigen Modelljahres">
          <MethodikP>
            Für ein Modelljahr werden die Energieflüsse sämtlicher Zeitschritte
            aufsummiert.
          </MethodikP>
          <MethodikP>
            Dabei ergibt sich die gesamte Änderung des internen Energieinhalts
            aus der Differenz zwischen dem Endenergieinhalt und dem
            Anfangsenergieinhalt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\Delta E_{\mathrm{SOC},y}=E_{\mathrm{SOC,Ende},y}-E_{\mathrm{SOC,Anfang},y}`}
          />
          <MethodikP>Die jährliche Systembilanz lautet:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV},y}+E_{\mathrm{Netz,Bezug},y}=E_{\mathrm{Last},y}+E_{\mathrm{Aux},y}+E_{\mathrm{Netz,Ein},y}+E_{\mathrm{Verlust,Bat},y}+\Delta E_{\mathrm{SOC},y}`}
          />
          <MethodikP>
            Der Energieinhalt des Batteriespeichers am Anfang und am Ende eines
            Modelljahres muss nicht identisch sein.
          </MethodikP>
          <MethodikP>
            Die Differenz wird deshalb ausdrücklich berücksichtigt und nicht
            als zusätzlicher Energieverlust interpretiert.
          </MethodikP>
          <MethodikP>
            Bei aktivierter Notstromreserve ist die anfänglich bereits gefüllte
            Reserve eine definierte Simulationsrandbedingung. Die zur
            Herstellung dieses Anfangszustands erforderliche Ladeenergie wird
            nicht als Netzbezug des Modelljahres erfasst.
          </MethodikP>
          <MethodikP>
            Die einzelnen historischen Wetterjahre werden unabhängig
            voneinander bilanziert.
          </MethodikP>
          <MethodikP>
            Die arithmetischen Mittelwerte jährlicher Energiegrößen werden aus
            den {scope.weatherYears} Wetterjahressimulationen bestimmt.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\overline{E}=\frac{1}{${scope.weatherYears}}\sum_{y=${scope.firstWeatherYear}}^{${scope.lastWeatherYear}}E_y`}
          />
          <MethodikP>
            Da die Energiebilanz linear ist, bleibt sie auch bei der
            Mittelwertbildung über die Wetterjahre erhalten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung energetischer Kennzahlen">
          <MethodikP>
            Eine vollständige Energiebilanz ist nicht mit der Berechnung des
            nutzbaren Eigenverbrauchs gleichzusetzen.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE berücksichtigt als nutzbaren Eigenverbrauch die
            PV-Energie, die den betrachteten elektrischen Verbrauchern
            unmittelbar oder nach Zwischenspeicherung zur Verfügung gestellt
            wird.
          </MethodikP>
          <MethodikP>
            Die bloße Zuführung von PV-Energie zum Ladepfad entspricht deshalb
            nicht automatisch nutzbarem Eigenverbrauch in gleicher Höhe.
          </MethodikP>
          <MethodikP>
            Weniger verwendet für den Eigenverbrauchsanteil eine Definition auf
            Basis der direkt genutzten PV-Energie und der Energie zur
            Batterieladung.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerEigenverbrauchsanteil}
              note="S. 30, Gl. 4.2"
            />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet dagegen eine verbraucherbezogene
            Definition.
          </MethodikP>
          <MethodikP>
            Umwandlungsverluste, Selbstentladungsverluste und
            Hilfsenergiebedarf werden dem nutzbaren Eigenverbrauch der
            betrachteten Verbraucher nicht zugerechnet.
          </MethodikP>
          <MethodikP>
            Auch der zur Reservenerhaltung bezogene Netzstrom wird nicht als
            PV-Eigenverbrauch bilanziert.
          </MethodikP>
          <MethodikP>
            Bei der Interpretation und beim Vergleich energetischer Kennzahlen
            sind daher die jeweils verwendeten Bilanzierungsgrenzen zu
            berücksichtigen.
          </MethodikP>
          <MethodikP>
            Die Definitionen stehen in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#eigenverbrauch-mit-speicher">
              Eigenverbrauch mit Speicher
            </DocLink>
            ,{" "}
            <DocLink href="/methodik/referenz#eigenverbrauchsquote">
              Eigenverbrauchsquote
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#autarkiegrad">
              Autarkiegrad
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Numerische Überprüfung der Energiebilanz">
          <MethodikP>
            Die vollständige Energiebilanz bildet eine zentrale
            Prüfmöglichkeit für die mathematische Konsistenz des
            Simulationsmodells.
          </MethodikP>
          <MethodikP>
            Dazu werden die zugeführten und bilanzierten Energiemengen auf
            Ebene einzelner Zeitschritte und vollständiger Modelljahre
            miteinander verglichen.
          </MethodikP>
          <MethodikP>
            Bei mathematisch konsistenter Bilanzierung muss die Differenz bis
            auf numerische Rundungsabweichungen null ergeben.
          </MethodikP>
          <MethodikP>
            Eine geschlossene Energiebilanz weist die rechnerische Konsistenz
            der modellierten Energieflüsse nach. Sie stellt für sich allein
            jedoch keinen Nachweis der Übereinstimmung mit dem Betriebsverhalten
            eines realen Batteriesystems dar.
          </MethodikP>
          <MethodikP>
            Die Ergebnisse der eigenen numerischen Untersuchungen werden in{" "}
            <DocLink href={sectionHref("13")}>Abschnitt 13</DocLink>{" "}
            dargestellt.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 12 ——— */}
      <MethodikSection kicker="12" title="Äquivalente DC-Vollzyklen">
        <MethodikSubSection title="Energetische Beschreibung der Speicherauslastung">
          <MethodikP>
            Die Anzahl einzelner Lade- und Entladevorgänge ist für die
            energetische Bewertung eines Batteriespeichers nur eingeschränkt
            aussagekräftig.
          </MethodikP>
          <MethodikP>
            Ein Speicher kann innerhalb eines Tages mehrfach teilweise geladen
            und entladen werden, ohne dabei seine gesamte nutzbare Kapazität zu
            durchlaufen.
          </MethodikP>
          <MethodikP>
            Zur Beschreibung der energetischen Auslastung wird deshalb die
            abgegebene Batterieenergie auf eine definierte Speicherkapazität
            bezogen.
          </MethodikP>
          <MethodikP>
            Mehrere Teilentladungen können zusammen einem äquivalenten
            Vollzyklus entsprechen.
          </MethodikP>
          <MethodikP>
            Die in SPEICHERGRENZE verwendete Definition basiert auf dem Ansatz
            von Weniger, bei dem die jährlich DC-seitig abgegebene
            Batterieenergie durch die nutzbare Speicherkapazität dividiert
            wird.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerZyklenAuslastung}
              note="S. 31, Gl. 4.9"
            />
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Wissenschaftliche Definition nach Weniger">
          <MethodikP>
            Weniger beschreibt die jährliche Zyklenzahl durch folgende
            Beziehung:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_a=\frac{E_{\mathrm{BE,DC}}}{E_{\mathrm{NB}}}=\frac{E_{\mathrm{BE}}}{E_{\mathrm{NB}}\,\eta_{\mathrm{BWR}}}`}
          />
          <MethodikP>
            <MethodikCite
              n={2}
              citeId={CITE.wenigerZyklenDefinition}
              note="S. 31, Gl. 4.9"
            />
          </MethodikP>
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <SymbolList
            items={[
              {
                key: "bedc",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{BE,DC}}`} /> die
                    jährlich DC-seitig abgegebene Batterieenergie;
                  </>
                ),
              },
              {
                key: "nb",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{NB}}`} /> die
                    nutzbare Speicherkapazität;
                  </>
                ),
              },
              {
                key: "be",
                content: (
                  <>
                    <MethodikMath math={String.raw`E_{\mathrm{BE}}`} /> die
                    jährlich AC-seitig abgegebene Batterieenergie;
                  </>
                ),
              },
              {
                key: "bwr",
                content: (
                  <>
                    <MethodikMath math={String.raw`\eta_{\mathrm{BWR}}`} /> den
                    Wirkungsgrad des Batterie-Wechselrichters;
                  </>
                ),
              },
              {
                key: "na",
                content: (
                  <>
                    <MethodikMath math={String.raw`n_a`} /> die jährliche
                    äquivalente Zyklenzahl.
                  </>
                ),
              },
            ]}
          />
          <MethodikP>
            Die Berechnung basiert somit auf der energetischen Entladung des
            Batteriespeichers und nicht auf dem Zählen einzelner Ladevorgänge.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Umsetzung in SPEICHERGRENZE">
          <MethodikP>
            Innerhalb des Batteriemodells werden drei unterschiedliche
            Energiegrößen des Entladepfades unterschieden:
          </MethodikP>
          <OrderedList
            items={[
              "Der intern aus dem Speicher entnommene Energieinhalt.",
              "Die DC-seitig abgegebene Batterieenergie nach Berücksichtigung der internen Entladeverluste.",
              "Die AC-seitig verfügbare Energie nach Berücksichtigung der Umwandlungsverluste.",
            ]}
          />
          <MethodikP>Für den DC-seitigen Energieanteil gilt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,DC},i}=E_{\mathrm{entnommen},i}\,\eta_{\mathrm{chem,dis}}`}
          />
          <MethodikP>Die AC-seitige Entladeenergie ergibt sich aus:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,AC},i}=E_{\mathrm{dis,DC},i}\,\eta_{\mathrm{Bat\rightarrow AC}}`}
          />
          <MethodikP>Daraus folgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,DC},i}=E_{\mathrm{dis,AC},i}+E_{\mathrm{loss,Bat\rightarrow AC},i}`}
          />
          <MethodikP>
            Bei einem konstanten Umwandlungswirkungsgrad von{" "}
            {effPct(eff.etaBatToAc)} gilt entsprechend:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,DC},i}=\frac{E_{\mathrm{dis,AC},i}}{${texNumberDe(eff.etaBatToAc, 2)}}`}
          />
          <MethodikP>
            Der interne Entladewirkungsgrad von {effPct(eff.etaChemDis)}{" "}
            beeinflusst die Fortschreibung des gespeicherten Energieinhalts. Er
            wird jedoch nicht zusätzlich zur Umrechnung der AC-seitigen in die
            DC-seitige Entladeenergie verwendet.
          </MethodikP>
          <MethodikAssumptionBox title="Eigene Implementierung">
            <MethodikP>
              Die Aufteilung des Entladepfades in interne Entnahme, DC-seitige
              und AC-seitige Energie sowie die Rechenbeispiele dieses Abschnitts
              sind die eigene Implementierung und die eigenen Rechnungen von
              SPEICHERGRENZE. Aus der Literatur stammt das Definitionsprinzip
              der jährlichen Zyklenzahl.
            </MethodikP>
          </MethodikAssumptionBox>
        </MethodikSubSection>

        <MethodikSubSection title="Jährliche äquivalente DC-Vollzyklen">
          <MethodikP>
            Für ein vollständiges Modelljahr wird die gesamte DC-seitige
            Entladeenergie aufsummiert:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,DC},y}=\sum_{i=1}^{${scope.stepsPerYear}}E_{\mathrm{dis,DC},i,y}`}
          />
          <MethodikP>
            Die jährliche äquivalente DC-Zyklenzahl einer Speicherkapazität C
            ergibt sich aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC},y}(C)=\frac{E_{\mathrm{dis,DC},y}(C)}{C}`}
          />
          <MethodikP>
            Dabei bezeichnet C die gesamte modellierte nutzbare
            Speicherkapazität.
          </MethodikP>
          <MethodikP>
            Die Kennzahl berücksichtigt die gesamte reguläre Batterieentladung,
            einschließlich der aus dem Batteriespeicher bereitgestellten
            Hilfsenergie.
          </MethodikP>
          <MethodikP>
            Die zur Reservenerhaltung aufgenommene Ladeenergie stellt für sich
            allein keine Batterieentladung dar und erzeugt deshalb keine
            äquivalenten DC-Vollzyklen.
          </MethodikP>
          <MethodikP>
            Auch die Selbstentladung wird nicht als DC-seitig abgegebene
            Batterieenergie gezählt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Mittelwert über die historischen Wetterjahre">
          <MethodikP>
            Für die energetische Bewertung einer Speicherkapazität wird die
            mittlere jährliche DC-seitige Entladeenergie aus den{" "}
            {scope.weatherYears} Wetterjahressimulationen bestimmt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\overline{E_{\mathrm{dis,DC}}}(C)=\frac{1}{${scope.weatherYears}}\sum_{y=${scope.firstWeatherYear}}^{${scope.lastWeatherYear}}E_{\mathrm{dis,DC},y}(C)`}
          />
          <MethodikP>
            Daraus ergibt sich die mittlere jährliche äquivalente
            DC-Zyklenzahl:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}(C)=\frac{\overline{E_{\mathrm{dis,DC}}}(C)}{C}`}
          />
          <MethodikP>
            Da dieselbe nutzbare Speicherkapazität C innerhalb aller
            betrachteten Wetterjahre einer Kapazitätsvariante verwendet wird,
            gilt ebenfalls:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}(C)=\frac{1}{${scope.weatherYears}}\sum_{y=${scope.firstWeatherYear}}^{${scope.lastWeatherYear}}n_{\mathrm{DC},y}(C)`}
          />
          <MethodikP>
            Die Kennzahl beschreibt somit die mittlere jährliche energetische
            Auslastung und nicht die Summe der Zyklen über {scope.weatherYears}{" "}
            aufeinanderfolgende Betriebsjahre.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Rechenbeispiel — Berechnung der DC-Vollzyklen">
          <MethodikP>
            Für einen Batteriespeicher mit einer nutzbaren Kapazität von{" "}
            {formatDeNumber(dcExample.usableCapacityKwh, 0)}&nbsp;kWh wird
            beispielhaft eine mittlere jährliche AC-seitige Entladeenergie von{" "}
            {formatDeNumber(dcExample.acKwh, 0)}&nbsp;kWh angenommen.
          </MethodikP>
          <MethodikP>
            Die zugehörige DC-seitige Entladeenergie beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\overline{E_{\mathrm{dis,DC}}}=\frac{${texNumberDe(dcExample.acKwh, 0)}}{${texNumberDe(eff.etaBatToAc, 2)}}=${texNumberDe(dcExample.dcKwh, 0)}\,\mathrm{kWh/a}`}
          />
          <MethodikP>Daraus ergibt sich:</MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}=\frac{${texNumberDe(dcExample.dcKwh, 0)}}{${texNumberDe(dcExample.usableCapacityKwh, 0)}}=${texNumberDe(dcExample.dcCycles, 0)}\,\mathrm{a^{-1}}`}
          />
          <MethodikTable
            columns={[
              { key: "size", header: "Energie- bzw. Bewertungsgröße" },
              { key: "result", header: "Ergebnis", numeric: true },
            ]}
            rows={[
              ["Nutzbare Speicherkapazität", `${formatDeNumber(dcExample.usableCapacityKwh, 0)} kWh`],
              ["Intern entnommene Energie", `${formatDeNumber(dcExample.internalKwh, 2)} kWh/a`],
              ["DC-seitige Entladeenergie", `${formatDeNumber(dcExample.dcKwh, 2)} kWh/a`],
              ["AC-seitige Entladeenergie", `${formatDeNumber(dcExample.acKwh, 2)} kWh/a`],
              ["Äquivalente DC-Vollzyklen", `${formatDeNumber(dcExample.dcCycles, 0)} pro Jahr`],
            ]}
          />
          <MethodikP>
            Das Beispiel stellt keine Prognose für einen konkreten Haushalt
            dar. Die angenommene jährliche Entladeenergie dient ausschließlich
            der Erläuterung der Berechnungsbeziehung.
          </MethodikP>

          <MethodikDcCycleDemo
            label="Abbildung 10 – Berechnung der äquivalenten DC-Vollzyklen"
            caption={
              <>
                Zusammenhang zwischen interner Energieentnahme, DC-seitiger
                Entladeenergie und AC-seitiger Energieabgabe. Eigene
                Modellrechnung nach dem Definitionsprinzip von Weniger (2013),
                Gl. 4.9.{" "}
                <MethodikCite n={2} citeId={CITE.wenigerAbbildung10} />
              </>
            }
          />
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber vollständigen Ladezustandsänderungen">
          <MethodikP>
            Ein vollständiger Durchlauf des internen nutzbaren Energieinhalts
            entspricht innerhalb des Modells nicht zwangsläufig exakt einem
            äquivalenten DC-Vollzyklus.
          </MethodikP>
          <MethodikP>
            Wird beispielsweise ein interner Energieinhalt von{" "}
            {formatDeNumber(dcFullWithdrawal.internalKwh, 0)}&nbsp;kWh
            vollständig entnommen, ergeben sich unter ausschließlicher
            Berücksichtigung der Entladewirkungsgrade:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,DC}}=${texNumberDe(dcFullWithdrawal.internalKwh, 0)}\cdot${texNumberDe(eff.etaChemDis, 2)}=${texNumberDe(dcFullWithdrawal.dcKwh, 1)}\,\mathrm{kWh}`}
          />
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,AC}}=${texNumberDe(dcFullWithdrawal.dcKwh, 1)}\cdot${texNumberDe(eff.etaBatToAc, 2)}=${texNumberDe(dcFullWithdrawal.acKwh, 3)}\,\mathrm{kWh}`}
          />
          <MethodikP>Die daraus resultierende DC-Zyklenzahl beträgt:</MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}=\frac{${texNumberDe(dcFullWithdrawal.dcKwh, 1)}}{${texNumberDe(dcFullWithdrawal.usableCapacityKwh, 0)}}=${texNumberDe(dcFullWithdrawal.dcCycles, 2)}`}
          />
          <MethodikP>
            Diese Abweichung ergibt sich aus der ausdrücklich gewählten
            energetischen Bilanzierungsgrenze.
          </MethodikP>
          <MethodikP>
            Das Beispiel betrachtet die kumulierte vollständige Entnahme des
            internen Energieinhalts ohne weitere Ladung, Selbstentladung oder
            geschützte Reserve. Es beschreibt keinen einzelnen
            15-Minuten-Zeitschritt.
          </MethodikP>
          <MethodikP>
            Eine auf interner Energieentnahme basierende Zyklenkennzahl würde
            für denselben Vorgang den Wert{" "}
            {formatDeNumber(dcFullWithdrawal.internalKwh / dcFullWithdrawal.usableCapacityKwh, 1)}{" "}
            ergeben.
          </MethodikP>
          <MethodikP>
            Unterschiedliche Definitionen äquivalenter Vollzyklen sind daher
            nicht ohne Berücksichtigung ihrer jeweiligen energetischen
            Bezugsgrößen unmittelbar vergleichbar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Einfluss einer Notstromreserve auf die Zyklenkennzahl">
          <MethodikP>
            Die äquivalenten DC-Vollzyklen werden auch bei aktivierter
            Notstromreserve auf die gesamte nutzbare Speicherkapazität C
            bezogen.
          </MethodikP>
          <MethodikP>
            Die Reserve wird für diese Kennzahl nicht vom Nenner abgezogen.
          </MethodikP>
          <MethodikP>
            Die durch die Reserve eingeschränkte reguläre Batterieentladung
            kann daher zu einer geringeren äquivalenten Zyklenzahl führen.
          </MethodikP>
          <MethodikP>
            Für die Bestimmung der technischen Speichergrenze verwendet
            SPEICHERGRENZE einen gesonderten Simulationsdurchlauf ohne
            Notstromreserve.
          </MethodikP>
          <MethodikP>
            Die energetischen Kennzahlen eines empfohlenen Speichers werden
            dagegen mit der tatsächlich gewählten Notstromreserve berechnet,
            sofern die empfohlene Kapazität innerhalb des simulierten Bereichs
            liegt.
          </MethodikP>
          <MethodikP>
            Die vollständige Herleitung des technischen Auslastungskriteriums
            und der empfohlenen Anfangskapazität erfolgt im gesonderten
            Dokument „Technische Speicherdimensionierung“.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Aussagekraft und Grenzen der Zyklenkennzahl">
          <MethodikP>
            Die äquivalente DC-Zyklenzahl beschreibt die energetische
            Auslastung eines Batteriespeichers unter den jeweiligen
            Modellbedingungen.
          </MethodikP>
          <MethodikP>
            Sie ist weder eine direkte Zählung physisch vollständiger Lade- und
            Entladevorgänge noch eine eigenständige Prognose der
            Batterielebensdauer.
          </MethodikP>
          <MethodikP>
            Bei einer Lebensdauerbetrachtung ist insbesondere zwischen
            zyklischen und kalendarischen Alterungseinflüssen zu
            unterscheiden.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerLebensdauer}
              note="S. 31, Gl. 4.7–4.8"
            />
          </MethodikP>
          <MethodikP>
            Unterschiedliche Entladetiefen, Temperaturen, Ladeleistungen und
            Ladezustandsverläufe können bei gleicher energetischer Zyklenzahl zu
            unterschiedlicher Batteriealterung führen.
          </MethodikP>
          <MethodikP>
            Das physikalische Speichermodell von SPEICHERGRENZE bildet keine
            detaillierte elektrochemische Alterung auf Grundlage einzelner
            Lade- und Entladevorgänge ab.
          </MethodikP>
          <MethodikP>
            Die Zyklenkennzahl dient als Grundlage des eigenen technischen
            Dimensionierungskriteriums von SPEICHERGRENZE.
          </MethodikP>
          <MethodikP>
            Die Definitionen stehen in der Technischen Referenz:{" "}
            <DocLink href="/methodik/referenz#f-09-1">
              F-09.1 – Äquivalente DC-Vollzyklen
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#f-09-2">
              F-09.2 – Technische Speichergrenze
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 13 ——— */}
      <MethodikSection kicker="13" title="Numerische Validierung">
        <MethodikSubSection title="Zielsetzung der numerischen Untersuchungen">
          <MethodikP>
            Die Entwicklung des physikalischen Speichermodells wurde durch
            eigene numerische Untersuchungen begleitet.
          </MethodikP>
          <MethodikP>
            Ziel dieser Untersuchungen war es, die mathematische Konsistenz der
            implementierten Energieflüsse, die korrekte Anwendung der
            Betriebsgrenzen und die Auswirkungen einzelner Modellannahmen auf
            die Simulationsergebnisse zu überprüfen.
          </MethodikP>
          <MethodikP>
            Hierzu wurden analytisch nachvollziehbare Einzelintervalle,
            vollständige Wetterjahressimulationen, unabhängige
            Referenzimplementierungen und systematische Parametervergleiche
            verwendet. <MethodikStudyCite refId={REF.scopeIntro} />
          </MethodikP>
          <MethodikP>
            Die Untersuchungen stellen eine numerische Verifikation des
            Berechnungsmodells dar.
          </MethodikP>
          <MethodikP>
            Eine empirische Validierung anhand zeitaufgelöster Messdaten
            vollständiger realer PV-Batteriesysteme wurde im Rahmen dieser
            Untersuchungen nicht durchgeführt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Datengrundlage der Untersuchungen">
          <MethodikP>
            Für die jährlichen Vergleichssimulationen wurden lokal vorliegende
            historische PV-Erzeugungsdaten aus PVGIS-SARAH2 für die Jahre{" "}
            {scope.firstWeatherYear} bis {scope.lastWeatherYear} verwendet.{" "}
            <MethodikCite n={1} citeId={CITE.pvgisUntersuchungsdaten} />
          </MethodikP>
          <MethodikP>
            Die untersuchten Erzeugungsprofile beziehen sich auf den Standort
            München, eine Modulneigung von 35° sowie südlich beziehungsweise
            östlich und westlich ausgerichtete PV-Generatoren.
          </MethodikP>
          <MethodikP>
            Die ursprünglichen Erzeugungsprofile wurden für die untersuchten
            PV-Anlagengrößen proportional skaliert.
          </MethodikP>
          <MethodikP>
            Diese Skalierung stellt eine eigene Vereinfachung der
            Untersuchungsmethodik dar.
          </MethodikP>
          <MethodikP>
            Für die elektrischen Lasten wurden die innerhalb von SPEICHERGRENZE
            verwendeten Haushalts-, Wärmepumpen- und Elektrofahrzeugmodelle
            eingesetzt.
          </MethodikP>
          <MethodikP>
            Die Wetterdaten stammen aus historischen meteorologischen
            Datensätzen. Die betrachteten Haushaltskonfigurationen stellen
            dagegen definierte Untersuchungsszenarien und keine vollständigen
            Messreihen realer Haushalte dar.
          </MethodikP>
          <MethodikP>
            Die numerischen Untersuchungen wurden unabhängig von laufenden
            PVGIS-Abfragen anhand lokal gespeicherter Datensätze durchgeführt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Referenzszenarien">
          <MethodikP>
            Für die systematische Untersuchung wurden fünf zentrale
            Referenzszenarien definiert. <MethodikStudyCite refId={REF.scenarios} />
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "scenario", header: "Szenario" },
              { key: "pv", header: "PV-Leistung" },
              { key: "orientation", header: "Ausrichtung" },
              { key: "household", header: "Haushaltsstrom", numeric: true },
              { key: "loads", header: "Zusätzliche Verbraucher" },
            ]}
            rows={REFERENCE_SCENARIOS.map((s) => [
              s.id,
              `${formatDeNumber(s.pvKwp, 0)} kWp`,
              s.orientation,
              `${formatDeNumber(s.householdKwhPerYear, 0)} kWh/a`,
              s.loads,
            ])}
            rowHeaders
          />
          <MethodikP>
            Für die Wärmepumpe wurde ein jährlicher elektrischer Energiebedarf
            von 3.000 kWh angesetzt. <MethodikStudyCite refId={REF.scenarioEv} />
          </MethodikP>
          <MethodikP>
            Das untersuchte Elektrofahrzeugmodell verwendet unter anderem:
          </MethodikP>
          <MethodikList
            items={[
              "jährliche Fahrleistung: 15.000 km;",
              "spezifischer Fahrzeugverbrauch: 18 kWh/100 km;",
              "Fahrzeugbatteriekapazität: 60 kWh;",
              "Wallbox-Leistung: 11 kW;",
              "zusätzliche Lademöglichkeit am Arbeitsplatz: 80 kWh pro Monat.",
            ]}
          />
          <MethodikP>
            Die genannten Parameter dienen der Definition reproduzierbarer
            Vergleichsszenarien. Sie sind nicht als allgemeingültige
            Verbrauchswerte für Haushalte oder Elektrofahrzeuge zu verstehen.
          </MethodikP>
          <MethodikP>
            Ergänzend wurden Varianten ohne Elektrofahrzeug beziehungsweise mit
            abweichenden Fahrzeugladestrategien untersucht.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Prüfung der energetischen Konsistenz">
          <MethodikP>
            Im Rahmen der numerischen Untersuchungen wurden unter anderem
            folgende Bilanzbeziehungen überprüft:
          </MethodikP>
          <MethodikList
            items={[
              "Aufteilung der verfügbaren PV-Erzeugung;",
              "vollständige Versorgung der modellierten elektrischen Last;",
              "Versorgung des Hilfsenergiebedarfs;",
              "Umwandlungsverluste während der Batterieladung und Batterieentladung;",
              "zeitliche Fortschreibung des gespeicherten Energieinhalts;",
              "Selbstentladungsverluste;",
              "Reservenerhaltung aus PV-Überschüssen und Netzstrom;",
              "gesamter Netzbezug und Netzeinspeisung;",
              "vollständige Systembilanz einzelner Zeitschritte und Modelljahre.",
            ]}
          />
          <MethodikP>
            Die Überprüfung erfolgte sowohl anhand einzelner analytisch
            nachvollziehbarer Zustände als auch anhand vollständiger
            historischer Wetterjahressimulationen.
          </MethodikP>
          <MethodikP>
            Für die vollständige energetische Systembilanz wurde der
            verbleibende Bilanzfehler bestimmt:{" "}
            <MethodikStudyCite refId={REF.balanceError} />
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\varepsilon_i=E_{\mathrm{PV},i}+E_{\mathrm{Netz,Bezug},i}-E_{\mathrm{Last},i}-E_{\mathrm{Aux},i}-E_{\mathrm{Netz,Ein},i}-E_{\mathrm{Verlust,Bat},i}-\Delta E_{\mathrm{SOC},i}`}
          />
          <MethodikP>
            Bei vollständiger energetischer Bilanzierung muss diese Differenz
            bis auf numerische Rundungsabweichungen null ergeben.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Entwicklung und Prüfung der Modellversionen">
          <MethodikP>
            Die Untersuchungen wurden in mehreren aufeinander aufbauenden
            Entwicklungsphasen durchgeführt.{" "}
            <MethodikStudyCite refId={REF.versionTable} />
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "version", header: "Modellversion" },
              { key: "focus", header: "Untersuchungsschwerpunkt" },
            ]}
            rows={[
              [
                "1.2.0",
                "Grundlegende energetische Konsistenz, Leistungsmodell, Wirkungsgrade, Selbstentladung, Hilfsenergie, Jahresrandbedingungen und ursprüngliche Reservebehandlung",
              ],
              [
                "1.3.0",
                "Automatische Reservenerhaltung und Erweiterung der Netzenergiebilanz",
              ],
              [
                "1.3.1",
                "Mathematische Korrektur der regulären Ladebegrenzung unter Berücksichtigung des Ladewirkungsgrads",
              ],
            ]}
            rowHeaders
          />
          <MethodikP>
            Die Ergebnisse früherer Untersuchungen werden im Folgenden
            ausdrücklich der jeweils untersuchten Modellversion zugeordnet.
          </MethodikP>
          <MethodikP>
            Sie dürfen nicht ohne weitere Prüfung als vollständige Untersuchung
            der späteren Modellversion interpretiert werden.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Überprüfung der ursprünglichen Modellstruktur">
          <MethodikP>
            Im Rahmen der Untersuchungen des Batteriemodells 1.2.0 wurde die
            energetische Konsistenz des Simulationskerns für unterschiedliche
            Lade- und Entladezustände sowie vollständige Wetterjahre
            überprüft.
          </MethodikP>
          <MethodikP>
            Zusätzlich wurden 96 Systemkonfigurationen ohne Notstromreserve
            untersucht.
          </MethodikP>
          <MethodikP>
            Dabei wurden PV-Anlagengrößen zwischen 4 und 15 kWp,
            Haushaltsstrombedarfe zwischen 2.000 und 6.000 kWh pro Jahr sowie
            unterschiedliche Kombinationen mit Wärmepumpe und Elektrofahrzeug
            betrachtet. <MethodikStudyCite refId={REF.grid96} />
          </MethodikP>
          <MethodikP>
            In diesen 96 Konfigurationen wurde kein nichtmonotoner Verlauf der
            äquivalenten DC-Zyklenzahl über den untersuchten Kapazitätsbereich
            festgestellt.
          </MethodikP>
          <MethodikP>
            Auch mehrfaches Kreuzen des technischen Schwellenwerts von 250
            DC-Vollzyklen pro Jahr trat innerhalb dieser Untersuchung nicht
            auf. <MethodikStudyCite refId={REF.grid96Result} />
          </MethodikP>
          <MethodikP>
            Dieses Ergebnis beschreibt ausschließlich die untersuchten
            Systemkonfigurationen.
          </MethodikP>
          <MethodikP>
            Eine allgemeingültige mathematische Monotoniegarantie für beliebige
            PV-Erzeugungs- und Lastprofile lässt sich daraus nicht ableiten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Überprüfung der automatischen Reservenerhaltung">
          <MethodikP>
            Mit Batteriemodell 1.3.0 wurde die automatische Reservenerhaltung
            eingeführt.
          </MethodikP>
          <MethodikP>
            Eine separat implementierte numerische Referenzsimulation wurde
            verwendet, um das Verhalten des Produktionsmodells zu überprüfen.
          </MethodikP>
          <MethodikP>
            Die Untersuchung umfasste 242 Einzelprüfungen, unter anderem:{" "}
            <MethodikStudyCite refId={REF.reserve242} />
          </MethodikP>
          <MethodikList
            items={[
              "isolierte Reservenerhaltung ohne PV-Erzeugung;",
              "längere Zeiträume ohne PV-Überschuss;",
              "kombinierte Reservenerhaltung aus PV- und Netzenergie;",
              "begrenzte Ladeleistung;",
              "verringerte wirksame Speicherkapazität;",
              "nicht vollständig erreichbare Reservevorgaben;",
              "deaktivierte Selbstentladung;",
              "vollständige energetische Bilanzierung.",
            ]}
          />
          <MethodikP>
            Sämtliche 242 Prüfungen wurden erfolgreich abgeschlossen.{" "}
            <MethodikStudyCite refId={REF.reserve242Result} />
          </MethodikP>
          <MethodikP>
            Darüber hinaus wurden 420 Kombinationen aus Wetterjahr und
            Speicherkapazität eines zusätzlichen Referenzfalls mit einer
            Reserve von 1,5 kWh untersucht.{" "}
            <MethodikStudyCite refId={REF.reserve420} />
          </MethodikP>
          <MethodikP>
            Die unabhängig implementierte Referenzberechnung stimmte dabei bis
            auf maximale numerische Abweichungen von 2,6 × 10⁻¹¹ kWh mit den
            entsprechenden energetischen Ergebnisgrößen des Produktionsmodells
            überein. <MethodikStudyCite refId={REF.reserve420Deviation} />
          </MethodikP>
          <MethodikP>
            Die Untersuchungen bestätigen die rechnerische Umsetzung der
            vorgesehenen Reservenerhaltungsstrategie. Sie stellen keinen
            Nachweis der Ersatzstromfähigkeit realer Batteriesysteme dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Überprüfung der korrigierten Ladebegrenzung">
          <MethodikP>
            Batteriemodell 1.3.1 berücksichtigt bei der Begrenzung der
            regulären Ladeenergie die Umrechnung des freien internen
            Speicherplatzes in die erforderliche Energie am Eingang des
            Ladepfades.
          </MethodikP>
          <MethodikP>
            Zur Überprüfung wurden 450 vollständige Jahresläufe durchgeführt.{" "}
            <MethodikStudyCite refId={REF.charge450} />
          </MethodikP>
          <MethodikP>Die Untersuchungsmatrix umfasste:</MethodikP>
          <MethodikList
            items={[
              "fünf Systemkonfigurationen: A, B, C, D und eine Variante des Szenarios E ohne Elektroauto;",
              "15 historische Wetterjahre;",
              "drei Speicherkapazitäten: 5, 10 und 15 kWh;",
              "zwei Reservevorgaben: 0 und 2 kWh.",
            ]}
          />
          <MethodikP>Damit ergibt sich:</MethodikP>
          <MethodikMath
            display
            math={String.raw`N_{\text{Jahresläufe}}=5\cdot15\cdot3\cdot2=${chargeBoundaryRunCount()}`}
          />
          <MethodikP>
            Die Ergebnisse des korrigierten Produktionsmodells wurden mit einer
            separat implementierten numerischen Referenzberechnung verglichen.
          </MethodikP>
          <MethodikP>
            Die maximale festgestellte Abweichung innerhalb einzelner
            Simulationsintervalle betrug 2,1 × 10⁻¹³ kWh.{" "}
            <MethodikStudyCite refId={REF.charge450Deviation} />
          </MethodikP>
          <MethodikP>
            Der maximale jährliche Bilanzfehler innerhalb einer ergänzenden
            Regression der Referenzfälle betrug 8,8 × 10⁻¹⁰ kWh.{" "}
            <MethodikStudyCite refId={REF.charge450Balance} />
          </MethodikP>
          <MethodikP>
            Diese Abweichungen liegen im Bereich numerischer Rundungsfehler der
            durchgeführten Berechnungen.
          </MethodikP>
          <MethodikP>
            Sie sind keine Angaben zur Prognosegenauigkeit gegenüber realen
            Energiemessungen.
          </MethodikP>

          <MethodikValidationScopeFigure
            label="Abbildung 11 – Umfang der numerischen Untersuchungen"
            caption={
              <>
                Umfang ausgewählter eigener numerischer Untersuchungen während
                der Entwicklung der Batteriemodelle 1.2.0 bis 1.3.1.{" "}
                <MethodikStudyCite refId={REF.figure11} />
              </>
            }
          />
        </MethodikSubSection>

        <MethodikSubSection title="Stabilität der technischen Dimensionierung">
          <MethodikP>
            Für die fünf zentralen Referenzszenarien wurde die technische
            Dimensionierung zusätzlich mit vier verschiedenen Reservevorgaben
            untersucht:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`R\in\{0;\ 1{,}5;\ 2;\ 3\}\,\mathrm{kWh}`}
          />
          <MethodikP>
            Hieraus ergeben sich {stabilityConfigurationCount()}{" "}
            Vergleichskonfigurationen.{" "}
            <MethodikStudyCite refId={REF.stabilityIntro} />
          </MethodikP>
          <MethodikP>
            Der Übergang von Batteriemodell 1.3.0 zu Batteriemodell 1.3.1
            führte in keiner dieser Konfigurationen zu einer Änderung der
            technischen Speichergrenze oder der empfohlenen Anfangskapazität.{" "}
            <MethodikStudyCite refId={REF.stabilityNoChange} />
          </MethodikP>
          <MethodikP>
            Die Ergebnisse lauten: <MethodikStudyCite refId={REF.stabilityTable} />
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "scenario", header: "Szenario" },
              { key: "limit", header: "Technische Speichergrenze", numeric: true },
              { key: "r0", header: "Anfangskapazität ohne Reserve", numeric: true },
              { key: "r15", header: "Mit 1,5 kWh Reserve", numeric: true },
              { key: "r2", header: "Mit 2 kWh Reserve", numeric: true },
              { key: "r3", header: "Mit 3 kWh Reserve", numeric: true },
            ]}
            rows={DIMENSIONING_STABILITY.map((row) => [
              row.scenario,
              `${row.technicalLimitKwh} kWh`,
              ...row.initialCapacityKwh.map((kwh) => `${kwh} kWh`),
            ])}
            rowHeaders
          />
          <MethodikP>
            Die maximale Änderung der mittleren jährlichen DC-Zyklenzahl
            infolge der Korrektur der Ladebegrenzung betrug innerhalb der
            untersuchten Kapazitätsreihen rund 0,011 Zyklen pro Jahr.{" "}
            <MethodikStudyCite refId={REF.stabilityCycles} />
          </MethodikP>
          <MethodikP>
            Die dargestellten Ergebnisse bestätigen die Stabilität der
            Dimensionierung gegenüber dieser konkreten mathematischen Korrektur
            innerhalb der untersuchten Referenzfälle.
          </MethodikP>
          <MethodikP>
            Sie stellen keine allgemeingültige Stabilitätsgarantie für
            beliebige Eingabekonfigurationen oder Modelländerungen dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Einordnung der numerischen Ergebnisse">
          <MethodikP>
            Die numerischen Untersuchungen bestätigen insbesondere:
          </MethodikP>
          <MethodikList
            items={[
              "die konsistente Bilanzierung der implementierten Energieflüsse;",
              "die Einhaltung der modellierten Kapazitäts- und Leistungsgrenzen;",
              "die korrekte Berücksichtigung der geschützten Notstromreserve;",
              "die konsistente Berechnung der äquivalenten DC-Vollzyklen;",
              "die Stabilität der untersuchten technischen Dimensionierung gegenüber der Korrektur der Ladebegrenzung.",
            ]}
          />
          <MethodikP>
            Die erreichte numerische Übereinstimmung beschreibt die
            rechnerische Konsistenz der Implementierung unter den definierten
            Modellannahmen.
          </MethodikP>
          <MethodikP>
            Die Aussagekraft gegenüber realen Batteriesystemen hängt zusätzlich
            von der Qualität der Eingangsdaten, den gewählten Modellparametern
            und der Eignung der vereinfachten Betriebsstrategie ab.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 14 ——— */}
      <MethodikSection kicker="14" title="Sensitivitätsanalyse">
        <MethodikSubSection title="Zielsetzung">
          <MethodikP>
            Eine Sensitivitätsanalyse untersucht, wie sich Veränderungen
            einzelner Modellparameter oder Modellannahmen auf die
            Berechnungsergebnisse auswirken.
          </MethodikP>
          <MethodikP>
            Im Rahmen der Entwicklung von SPEICHERGRENZE wurden insbesondere
            die Auswirkungen folgender Einflussgrößen untersucht:
          </MethodikP>
          <MethodikList
            items={[
              "Lade- und Entladewirkungsgrade;",
              "maximal verfügbare Lade- und Entladeleistung;",
              "elektrischer Hilfsenergiebedarf;",
              "Selbstentladung;",
              "energetische Systemtopologie;",
              "Anfangs- und Endzustand eines Modelljahres;",
              "Notstromreserve;",
              "mathematische Begrenzung der Ladeenergie.",
            ]}
          />
          <MethodikP>
            Die grundlegende systematische Parameteruntersuchung wurde mit
            Batteriemodell 1.2.0 durchgeführt.{" "}
            <MethodikStudyCite refId={REF.sensIntro} />
          </MethodikP>
          <MethodikP>
            Die nachfolgenden Entwicklungsphasen überprüften gezielt die
            Auswirkungen der geänderten Reservebehandlung und der korrigierten
            Ladebegrenzung.
          </MethodikP>
          <MethodikP>
            Eine vollständige Wiederholung sämtlicher ursprünglicher
            Parametervariationen mit Batteriemodell 1.3.1 war nicht
            Bestandteil dieser Untersuchungen.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Bewertungsgrößen">
          <MethodikP>
            Die reguläre technische Speichergrenze wird innerhalb eines
            diskreten Kapazitätsrasters mit einer Schrittweite von{" "}
            {formatDeNumber(capacityStepKwh, 0)} kWh bestimmt.
          </MethodikP>
          <MethodikP>
            Eine geringe Veränderung der Zyklenkennzahl muss deshalb nicht
            zwangsläufig zu einer Änderung der ausgegebenen Speicherkapazität
            führen.
          </MethodikP>
          <MethodikP>
            Um auch Veränderungen unterhalb dieser diskreten Schrittweite
            untersuchen zu können, wurde ergänzend eine kontinuierliche
            Vergleichsgröße C* bestimmt.
          </MethodikP>
          <MethodikP>
            Hierzu wurde der Verlauf der mittleren jährlichen DC-Zyklenzahl
            zwischen zwei benachbarten Kapazitätspunkten im Bereich des
            Schwellenwerts von 250 Zyklen linear interpoliert.{" "}
            <MethodikStudyCite refId={REF.cStar} />
          </MethodikP>
          <MethodikP>
            Für zwei benachbarte Kapazitäten C₁ und C₂ mit n₁ ≥ 250 und n₂ &lt;
            250 gilt:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`C^*=C_1+\frac{n_1-250}{n_1-n_2}(C_2-C_1)`}
          />
          <MethodikP>
            Diese Beziehung wurde ausschließlich für die vergleichende
            wissenschaftliche Untersuchung verwendet.
          </MethodikP>
          <MethodikP>
            Sie stellt keine zusätzliche Produktempfehlung dar und ersetzt
            nicht das reguläre diskrete Dimensionierungsverfahren.
          </MethodikP>
          <MethodikP>
            Die Änderung gegenüber dem jeweiligen Referenzfall wird
            beschrieben durch:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\Delta C^*=C^*_{\mathrm{Variante}}-C^*_{\mathrm{Referenz}}`}
          />
        </MethodikSubSection>

        <MethodikSubSection title="Einfluss der Wirkungsgrade">
          <MethodikP>
            In der ursprünglichen Sensitivitätsanalyse wurden neben den
            regulären Modellwirkungsgraden zwei alternative Parametersätze
            untersucht. <MethodikStudyCite refId={REF.efficiencyTable} />
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "set", header: "Parametersatz" },
              { key: "conv", header: "Umwandlung je Richtung", numeric: true },
              { key: "int", header: "Interner Wirkungsgrad je Richtung", numeric: true },
              { key: "rt", header: "Rundlaufwirkungsgrad", numeric: true },
            ]}
            rows={EFFICIENCY_SETS.map((set) => [
              set.id,
              effPct(set.conversion),
              set.internalLabel,
              `${formatDeNumber(efficiencySetRoundTrip(set) * 100, 2)} %`,
            ])}
            rowHeaders
          />
          <MethodikP>
            Die alternativen Parametersätze stellen hypothetische
            Untersuchungskonfigurationen dar. Sie entsprechen keinen konkret
            vermessenen kommerziellen Batteriesystemen.
          </MethodikP>
          <MethodikP>
            Zusätzlich wurden Veränderungen ausschließlich auf dem Ladepfad
            beziehungsweise ausschließlich auf dem Entladepfad untersucht.
          </MethodikP>
          <MethodikP>
            Über die betrachteten Varianten ergaben sich Änderungen der
            interpolierten Kapazitätsgrenze zwischen −0,20 und +0,15 kWh.{" "}
            <MethodikStudyCite refId={REF.efficiency} />
          </MethodikP>
          <MethodikP>
            In den Szenarien A bis D blieb die diskrete technische
            Speichergrenze unverändert.
          </MethodikP>
          <MethodikP>
            Im Szenario E führte eine Verringerung der Wirkungsgrade in
            mehreren Varianten zu einer Änderung der technischen
            Speichergrenze von 8 auf 7 kWh.
          </MethodikP>
          <MethodikP>
            Dieses Szenario befand sich bereits im Referenzfall mit rund 251,4
            DC-Vollzyklen bei einer Kapazität von 8 kWh nahe dem technischen
            Schwellenwert. <MethodikStudyCite refId={REF.efficiencyScenarioE} />
          </MethodikP>
          <MethodikP>
            Die Ergebnisse zeigen, dass sich vergleichsweise geringe
            Veränderungen der kontinuierlichen Bewertungsgröße bei der
            diskreten Dimensionierung dennoch als Kapazitätsänderung von 1 kWh
            auswirken können.
          </MethodikP>
          <MethodikP>
            Gleichzeitig beeinflussen geringere Wirkungsgrade die energetischen
            Ergebnisse, auch wenn die technische Speichergrenze unverändert
            bleibt.
          </MethodikP>
          <MethodikP>
            Die gemessenen Wirkungsgrade realer Batteriesysteme und ihre
            Einordnung wurden in{" "}
            <DocLink href={sectionHref("06")}>Abschnitt 06</DocLink> anhand von
            Orth et al. erläutert.{" "}
            <MethodikCite n={14} citeId={CITE.orthWirkungsgradeSensitivitaet} />
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Einfluss der Lade- und Entladeleistung">
          <MethodikP>
            Neben der regulären kapazitätsabhängigen Leistungsbegrenzung wurden
            folgende alternative Leistungsmodelle untersucht:
          </MethodikP>
          <MethodikList
            items={[
              "eine kapazitätsproportionale Leistungsgrenze von 0,5 kW je kWh;",
              "dieselbe kapazitätsproportionale Leistungsgrenze mit einer Begrenzung auf 5 kW;",
              "eine konstante Leistungsgrenze von 2,5 kW;",
              "eine konstante Leistungsgrenze von 5 kW.",
            ]}
          />
          <MethodikP>
            Für die meisten untersuchten Kombinationen blieb die Änderung der
            interpolierten Kapazitätsgrenze innerhalb von 0,25 kWh.{" "}
            <MethodikStudyCite refId={REF.power} />
          </MethodikP>
          <MethodikP>
            Eine deutlich größere Abweichung trat im Szenario D bei einer
            konstanten Lade- und Entladeleistungsgrenze von 2,5 kW auf.
          </MethodikP>
          <MethodikP>
            Die interpolierte Kapazitätsgrenze verringerte sich um rund 1,13
            kWh. Die diskrete technische Speichergrenze änderte sich von 10 auf
            9 kWh. <MethodikStudyCite refId={REF.powerOutlier} />
          </MethodikP>
          <MethodikP>
            Ursächlich war die eingeschränkte Möglichkeit des stationären
            Batteriespeichers, den erhöhten zeitgleichen Energiebedarf während
            der regulären Fahrzeugladung zu decken.
          </MethodikP>
          <MethodikP>
            Die Ergebnisse verdeutlichen, dass der Einfluss einer
            Leistungsbegrenzung nicht ausschließlich von der Speicherkapazität,
            sondern insbesondere von der zeitlichen Struktur des elektrischen
            Lastprofils abhängt.
          </MethodikP>
          <MethodikP>
            Dieser Zusammenhang wurde auch in den Untersuchungen von Weniger
            zur Speicherleistung betrachtet.{" "}
            <MethodikCite
              n={2}
              citeId={CITE.wenigerLeistungSensitivitaet}
              note="S. 40–41, Kap. 4.2.3"
            />
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Einfluss des Hilfsenergiebedarfs">
          <MethodikP>
            Für den elektrischen Eigenbedarf des Speichersystems wurden
            konstante Hilfsleistungen von 0, 5, 15, 30 und 60 W untersucht.
          </MethodikP>
          <MethodikP>
            Die reguläre Modellannahme beträgt {formatDeNumber(aux.powerW, 0)} W.{" "}
            <MethodikStudyCite refId={REF.auxTable} />
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "power", header: "Hilfsleistung" },
              ...AUX_SENSITIVITY.map((row) => ({
                key: row.scenario,
                header: `Szenario ${row.scenario}`,
                numeric: true,
              })),
            ]}
            rows={AUX_SENSITIVITY_POWERS_W.map((watt, index) => [
              `${watt} W`,
              ...AUX_SENSITIVITY.map((row) => String(row.limitKwh[index])),
            ])}
            rowHeaders
          />
          <MethodikP>
            Alle Tabellenwerte beschreiben die technische Speichergrenze in
            kWh für die ursprüngliche Untersuchung mit Batteriemodell 1.2.0.
          </MethodikP>
          <MethodikP>
            Bei der Variation zwischen 0 und 60 W ergaben sich Änderungen der
            interpolierten Kapazitätsgrenze zwischen −0,20 und +0,60 kWh.{" "}
            <MethodikStudyCite refId={REF.aux} />
          </MethodikP>
          <MethodikP>
            Die teilweise höhere technische Speichergrenze bei erhöhtem
            Hilfsenergiebedarf ist durch die verwendete Definition der
            äquivalenten DC-Vollzyklen erklärbar.
          </MethodikP>
          <MethodikP>
            Die aus dem Batteriespeicher bereitgestellte Hilfsenergie ist
            Bestandteil der energetischen Batterieentladung und erhöht damit
            gegebenenfalls die berechnete Zyklenkennzahl.
          </MethodikP>
          <MethodikP>
            Eine höhere Zyklenkennzahl infolge eines erhöhten Systemverbrauchs
            ist jedoch nicht mit einem höheren energetischen Nutzen für die
            Verbraucher oder einer verbesserten Wirtschaftlichkeit
            gleichzusetzen.
          </MethodikP>
          <MethodikP>
            Der zusätzliche Hilfsenergiebedarf stellt einen energetischen
            Aufwand dar.
          </MethodikP>

          <MethodikAuxLimitFigure
            label="Abbildung 12 – Einfluss der Hilfsleistung auf die technische Speichergrenze"
            caption={
              <>
                Einfluss ausgewählter konstanter Hilfsleistungen auf die
                technische Speichergrenze. Eigene Sensitivitätsanalyse mit
                Batteriemodell 1.2.0, ohne Notstromreserve.{" "}
                <MethodikStudyCite refId={REF.figure12} />
              </>
            }
          />
        </MethodikSubSection>

        <MethodikSubSection title="Einfluss der Selbstentladung">
          <MethodikP>
            Die monatliche Selbstentladungsrate wurde innerhalb der
            ursprünglichen Sensitivitätsanalyse zwischen 0 und 2 % variiert.
          </MethodikP>
          <MethodikP>
            Die untersuchten Parameterwerte betrugen 0 %, 0,5 %, 1 % und 2 %
            pro mittlerem Modellmonat.
          </MethodikP>
          <MethodikP>
            In den betrachteten Referenzszenarien blieb die diskrete technische
            Speichergrenze unverändert.
          </MethodikP>
          <MethodikP>
            Die Änderung der interpolierten Kapazitätsgrenze betrug weniger als
            0,01 kWh. <MethodikStudyCite refId={REF.selfDischarge} />
          </MethodikP>
          <MethodikP>
            Bei der regulären Modellannahme von 1 % pro Monat lagen die
            jährlichen Selbstentladungsverluste an den jeweiligen technischen
            Speichergrenzen in diesen Referenzfällen zwischen rund 0,2 und 0,9
            kWh. <MethodikStudyCite refId={REF.selfDischargeLoss} />
          </MethodikP>
          <MethodikP>
            Die Ergebnisse beziehen sich auf die betrachteten zeitaufgelösten
            Betriebsverläufe.
          </MethodikP>
          <MethodikP>
            Sie dürfen nicht unmittelbar auf langfristig ungenutzte,
            vollständig geladene Batteriespeicher übertragen werden.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Einfluss der energetischen Systemtopologie">
          <MethodikP>
            Ergänzend wurde untersucht, wie sich eine alternative energetische
            Abbildung eines DC-gekoppelten Ladepfades auf die Dimensionierung
            auswirken könnte.
          </MethodikP>
          <MethodikP>
            Hierzu wurden unterschiedliche hypothetische Wirkungsgrade eines
            PV-Wechselrichters angesetzt und die entsprechenden
            Energieumwandlungspfade innerhalb eines vereinfachten
            energetischen Ersatzmodells verändert.
          </MethodikP>
          <MethodikP>
            Die Änderungen der interpolierten Kapazitätsgrenze lagen in den
            untersuchten Fällen zwischen +0,02 und +0,12 kWh.{" "}
            <MethodikStudyCite refId={REF.topology} />
          </MethodikP>
          <MethodikP>
            Die diskrete technische Speichergrenze blieb unverändert.
          </MethodikP>
          <MethodikP>
            Diese Untersuchung stellt keine vollständige elektrische Simulation
            eines DC-gekoppelten Batteriesystems dar.
          </MethodikP>
          <MethodikP>
            Sie beschreibt ausschließlich die Sensitivität gegenüber einer
            alternativen energetischen Bilanzierungsannahme.
          </MethodikP>
          <MethodikP>
            Die reguläre Modellarchitektur bleibt das in{" "}
            <DocLink href={sectionHref("02")}>Abschnitt 02</DocLink>{" "}
            beschriebene AC-äquivalente Ersatzmodell.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Einfluss der Jahresrandbedingungen">
          <MethodikP>
            Die reguläre Wetterjahressimulation beginnt mit einem definierten
            Anfangsenergieinhalt und endet mit dem sich aus der Simulation
            ergebenden Endenergieinhalt.
          </MethodikP>
          <MethodikP>
            Als alternative Randbedingung wurde eine zyklische Initialisierung
            untersucht, bei der der Anfangs- und Endenergieinhalt des
            jeweiligen Modelljahres übereinstimmen.
          </MethodikP>
          <MethodikP>
            Die diskrete technische Speichergrenze änderte sich in keinem der
            betrachteten Referenzfälle.
          </MethodikP>
          <MethodikP>
            Die Änderung der interpolierten Kapazitätsgrenze betrug höchstens
            rund 0,03 kWh. <MethodikStudyCite refId={REF.boundary} />
          </MethodikP>
          <MethodikP>
            Die größte festgestellte Änderung des jährlichen nutzbaren
            Eigenverbrauchs innerhalb der betrachteten Kapazitätsvarianten
            betrug rund 5,7 kWh.{" "}
            <MethodikStudyCite refId={REF.boundaryEnergy} />
          </MethodikP>
          <MethodikP>
            Diese Ergebnisse beziehen sich auf die untersuchten historischen
            Wetterjahre und Lastprofile.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Zusammenfassung der Parameteruntersuchungen">
          <MethodikP>
            Die Tabelle fasst ausgewählte Ergebnisse der ursprünglichen
            Sensitivitätsanalyse mit Batteriemodell 1.2.0 zusammen.{" "}
            <MethodikStudyCite refId={REF.summaryTable} />
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "factor", header: "Einflussgröße" },
              { key: "change", header: "Untersuchte Änderung" },
              { key: "dc", header: "Änderung ΔC*" },
              { key: "limit", header: "Änderung der diskreten Speichergrenze" },
            ]}
            rows={[
              ["Hilfsenergie", "0–60 W", "−0,20 bis +0,60 kWh", "In einzelnen Szenarien"],
              [
                "Leistungsmodell",
                "Alternative Leistungsgrenzen",
                "Überwiegend innerhalb ±0,25 kWh; Ausnahme −1,13 kWh",
                "Szenario D",
              ],
              [
                "Wirkungsgrade",
                "Alternative Lade- und Entladeparameter",
                "−0,20 bis +0,15 kWh",
                "Szenario E",
              ],
              [
                "Topologie",
                "Alternative energetische Abbildung",
                "+0,02 bis +0,12 kWh",
                "Keine",
              ],
              [
                "Jahresrandbedingung",
                "Zyklische Initialisierung",
                "Maximal ±0,03 kWh",
                "Keine",
              ],
              ["Selbstentladung", "0–2 %/Monat", "Betrag < 0,01 kWh", "Keine"],
            ]}
            rowHeaders
          />
          <MethodikP>
            Die Notstromreserve wird aufgrund der späteren methodischen
            Änderung gesondert betrachtet.
          </MethodikP>

          <MethodikSensitivityRangeFigure
            label="Abbildung 13 – Sensitivität der interpolierten Kapazitätsgrenze"
            caption={
              <>
                Änderungen der interpolierten technischen Kapazitätsgrenze C*
                bei ausgewählten Parametervariationen. Eigene
                Sensitivitätsanalyse mit Batteriemodell 1.2.0. Die
                dargestellten Bereiche sind keine statistischen
                Konfidenzintervalle.{" "}
                <MethodikStudyCite refId={REF.figure13} />
              </>
            }
          />
        </MethodikSubSection>

        <MethodikSubSection title="Notstromreserve als eigenständiger Kapazitätsbedarf">
          <MethodikP>
            Die ursprüngliche Dimensionierungsmethodik berücksichtigte die
            gewählte Notstromreserve unmittelbar innerhalb der zur Bestimmung
            der technischen Speichergrenze verwendeten Kapazitätsreihe.
          </MethodikP>
          <MethodikP>
            Dadurch verringerte sich der für die reguläre Batterieentladung
            verfügbare Energieinhalt, während die Zyklenkennzahl weiterhin auf
            die gesamte nutzbare Speicherkapazität bezogen wurde.
          </MethodikP>
          <MethodikP>
            Bei der Untersuchung der fünf Referenzszenarien mit drei
            unterschiedlichen Reservevorgaben von 1,5, 2 und 3 kWh konnte in
            14 von 15 Konfigurationen keine technische Speichergrenze nach dem
            ursprünglichen Kriterium ermittelt werden.{" "}
            <MethodikStudyCite refId={REF.reserveOld} />
          </MethodikP>
          <MethodikP>
            Dieses Ergebnis zeigte, dass die gemeinsame Bewertung der regulären
            energetischen Speicherauslastung und des zusätzlichen geschützten
            Kapazitätsbedarfs innerhalb derselben Dimensionierungsreihe zu
            unerwünschten methodischen Effekten führte.
          </MethodikP>
          <MethodikP>
            Die Dimensionierung wurde deshalb in zwei getrennte
            Betrachtungsschritte überführt:
          </MethodikP>
          <OrderedList
            items={[
              "Bestimmung der technischen Speichergrenze anhand der regulären Speichernutzung ohne zusätzliche Notstromreserve.",
              "Berücksichtigung der gewählten Notstromreserve als zusätzlicher Kapazitätsbedarf bei der empfohlenen Anfangskapazität.",
            ]}
          />
          <MethodikP>
            Mit dieser reserve-additiven Dimensionierung konnte in sämtlichen
            15 betrachteten Konfigurationen eine technische Speichergrenze
            ermittelt werden. <MethodikStudyCite refId={REF.reserveAdditive} />
          </MethodikP>
          <MethodikP>
            Die energetischen Berechnungen für den empfohlenen Speicher
            berücksichtigen weiterhin die tatsächlich gewählte
            Notstromreserve.
          </MethodikP>
          <MethodikP>
            Die fachliche Einordnung der Reserve als zusätzlicher
            Kapazitätsbedarf wird durch Orth, Weniger und Meissner
            beschrieben.{" "}
            <MethodikCite
              n={13}
              citeId={CITE.orthReserveDimensionierung}
              note="S. 17"
            />
          </MethodikP>
          <MethodikAssumptionBox title="Eigene methodische Entwicklung">
            <MethodikP>
              Die konkrete reserve-additive Dimensionierungsmethode von
              SPEICHERGRENZE ist eine eigene methodische Entwicklung.
            </MethodikP>
          </MethodikAssumptionBox>

          <MethodikReserveDimensioningFigure
            label="Abbildung 14 – Vergleich der Reserve-Dimensionierung"
            caption={
              <>
                Vergleich der ursprünglichen und der reserve-additiven
                Dimensionierungsmethode anhand von 15 Referenzkonfigurationen
                mit zusätzlicher Notstromreserve. Eigene methodische
                Untersuchung. <MethodikStudyCite refId={REF.figure14} />
              </>
            }
          />
        </MethodikSubSection>

        <MethodikSubSection title="Bedeutung historischer Wettervariabilität">
          <MethodikP>
            Die Wetterbedingungen der einzelnen Modelljahre stellen einen
            weiteren Einflussfaktor auf die energetische Speicherauslastung
            dar.
          </MethodikP>
          <MethodikP>
            Beispielsweise lag die jährliche DC-Zyklenzahl im Szenario E bei
            einer Speicherkapazität von 8 kWh innerhalb der ursprünglichen
            Untersuchung zwischen rund 237 und 262 Zyklen.{" "}
            <MethodikStudyCite refId={REF.weather} />
          </MethodikP>
          <MethodikP>Der Mittelwert betrug rund 251,4 Zyklen pro Jahr.</MethodikP>
          <MethodikP>
            Damit lag die Zyklenzahl in fünf der 15 einzelnen Wetterjahre
            unterhalb des technischen Schwellenwerts.{" "}
            <MethodikStudyCite refId={REF.weatherBelow} />
          </MethodikP>
          <MethodikP>
            Die technische Speichergrenze wird jedoch anhand der mittleren
            jährlichen energetischen Auslastung über sämtliche betrachteten
            Wetterjahre bestimmt.
          </MethodikP>
          <MethodikP>
            Einzelne Wetterjahre müssen den Schwellenwert folglich nicht
            jeweils für sich erfüllen.
          </MethodikP>
          <MethodikP>
            Die Betrachtung mehrerer Wetterjahre ermöglicht eine breitere
            meteorologische Bewertungsgrundlage als die Verwendung eines
            einzelnen Referenzjahres.
          </MethodikP>
          <MethodikP>
            Sie stellt jedoch keine Garantie für zukünftige meteorologische
            Bedingungen dar.
          </MethodikP>

          <MethodikWeatherSpreadFigure
            label="Abbildung 15 – Wetterjahresabhängige Speicherauslastung"
            caption={
              <>
                Spannweite und Mittelwert der jährlichen DC-Zyklenzahl in
                Szenario E bei 8 kWh nutzbarer Speicherkapazität. Eigene
                Untersuchung mit Batteriemodell 1.2.0.{" "}
                <MethodikStudyCite refId={REF.figure15} />
              </>
            }
          />
        </MethodikSubSection>

        <MethodikSubSection title="Einordnung der Sensitivitätsanalyse">
          <MethodikP>
            Die Untersuchungen zeigen, dass die technische Speichergrenze
            innerhalb der betrachteten Referenzkonfigurationen gegenüber
            mehreren untersuchten physikalischen Modellparametern
            vergleichsweise stabil war.
          </MethodikP>
          <MethodikP>
            Größere Auswirkungen können insbesondere bei leistungsbegrenzten
            Lastsituationen, bei Kapazitäten nahe dem technischen Schwellenwert
            und bei Änderungen der Dimensionierungsmethodik entstehen.
          </MethodikP>
          <MethodikP>
            Eine unveränderte technische Speichergrenze bedeutet nicht, dass
            auch Eigenverbrauch, Autarkiegrad, Netzbezug oder wirtschaftliche
            Ergebnisse unverändert bleiben.
          </MethodikP>
          <MethodikP>
            Die Sensitivitätsanalyse stellt keine statistische
            Unsicherheitsrechnung dar.
          </MethodikP>
          <MethodikP>
            Sie untersucht ausgewählte Parameteränderungen unter definierten
            Vergleichsbedingungen. Wechselwirkungen beliebiger Modellparameter
            und eine vollständige statistische Beschreibung der
            Modellunsicherheit wurden nicht untersucht.
          </MethodikP>
          <MethodikP>
            Aus den dargestellten Ergebnissen kann daher keine
            allgemeingültige Genauigkeitsangabe für sämtliche Haushalts- und
            PV-Konfigurationen abgeleitet werden.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 15 ——— */}
      <MethodikSection kicker="15" title="Modellannahmen und Grenzen">
        <MethodikSubSection title="Charakter des Berechnungsmodells">
          <MethodikP>
            Das physikalische Speichermodell von SPEICHERGRENZE ist ein
            zeitaufgelöstes energetisches Ersatzmodell zur vergleichenden
            Bewertung von Batteriespeicherkapazitäten.
          </MethodikP>
          <MethodikP>
            Es ist auf die energetische Nutzung eines Batteriespeichers unter
            definierten Betriebsbedingungen ausgerichtet.
          </MethodikP>
          <MethodikP>
            Die Ergebnisse beschreiben die innerhalb des Modells berechneten
            Energieflüsse und stellen keine produktspezifische technische
            Auslegung eines Batteriesystems dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Zusammenfassung der Modellparameter">
          <MethodikTable
            columns={[
              { key: "parameter", header: "Parameter" },
              { key: "value", header: "Modellwert" },
              { key: "class", header: "Einordnung" },
              { key: "section", header: "Abschnitt" },
            ]}
            rows={modelParameterRows}
            rowHeaders
          />
        </MethodikSubSection>

        <MethodikSubSection title="Elektrische und elektrochemische Modellgrenzen">
          <MethodikP>
            Das Berechnungsmodell bildet insbesondere folgende Eigenschaften
            nicht detailliert ab:
          </MethodikP>
          <MethodikList
            items={[
              "spannungs- und stromabhängige elektrische Vorgänge innerhalb einzelner Batteriezellen;",
              "produktspezifische Lade- und Entladekennlinien;",
              "temperaturabhängige Wirkungsgrade und Leistungsbegrenzungen;",
              "dynamische Teillastwirkungsgrade;",
              "produktspezifische Batteriemanagement- und Schutzfunktionen;",
              "detaillierte Regelungsstrategien kommerzieller Wechselrichter;",
              "hochfrequente elektrische Schaltvorgänge;",
              "Wechselwirkungen zwischen PV-Wechselrichterbegrenzung und einer konkreten DC-seitigen Batterietopologie.",
            ]}
          />
          <MethodikP>
            Die gewählten konstanten Wirkungsgrade und Leistungsgrenzen
            ermöglichen eine einheitliche energetische Bewertung, bilden jedoch
            nicht sämtliche Eigenschaften realer Batteriesysteme ab.
          </MethodikP>
          <MethodikP>
            Die in <DocLink href={sectionHref("06")}>Abschnitt 06</DocLink> und{" "}
            <DocLink href={sectionHref("08")}>Abschnitt 08</DocLink>{" "}
            dargestellten Messdaten aus der Fachliteratur dienen der
            fachlichen Einordnung dieser Vereinfachungen.{" "}
            <MethodikCite n={14} citeId={CITE.orthModellgrenzen} />
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Zeitliche und meteorologische Modellgrenzen">
          <MethodikP>
            Die zeitliche Auflösung von 15 Minuten berücksichtigt keine
            vollständig aufgelösten kurzzeitigen Leistungsschwankungen
            innerhalb eines Simulationsintervalls.
          </MethodikP>
          <MethodikP>
            Die Eingangsdaten für die{" "}
            <DocLink href="/methodik/pv-erzeugung">PV-Erzeugung</DocLink> und
            den{" "}
            <DocLink href="/methodik/haushaltslastprofil-h25">
              elektrischen Energiebedarf
            </DocLink>{" "}
            werden entsprechend den in der Methodik beschriebenen
            Aufbereitungs- und Profilverfahren bereitgestellt.
          </MethodikP>
          <MethodikP>
            Abweichungen des tatsächlichen Verbrauchsverhaltens oder der
            zukünftigen Wetterbedingungen von diesen Eingangsdaten können zu
            abweichenden energetischen Ergebnissen führen.
          </MethodikP>
          <MethodikP>
            Die historischen Wetterjahre werden als voneinander unabhängige
            Modelljahre behandelt.
          </MethodikP>
          <MethodikP>
            Aus ihrer Betrachtung ergibt sich keine chronologische Vorhersage
            des zukünftigen Anlagenbetriebs.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber detaillierter Batteriealterung">
          <MethodikP>
            Innerhalb der einzelnen historischen Wetterjahressimulationen von
            SPEICHERGRENZE bleibt die jeweils untersuchte nutzbare
            Speicherkapazität konstant.
          </MethodikP>
          <MethodikP>
            Eine detaillierte elektrochemische Alterungsberechnung anhand von
            Temperaturverläufen, Entladetiefen, Ladezuständen und einzelnen
            Batteriezyklen erfolgt nicht.
          </MethodikP>
          <MethodikP>
            Die Berücksichtigung einer langfristig verringerten nutzbaren
            Speicherkapazität im Rahmen der technischen Dimensionierung stellt
            eine gesonderte planerische Betrachtung dar.
          </MethodikP>
          <MethodikP>
            SPEICHERWERT berücksichtigt Kapazitätsänderungen während seiner
            wirtschaftlichen Betriebsjahressimulation anhand der dort
            dokumentierten Alterungsannahmen.
          </MethodikP>
          <MethodikP>
            Diese Betrachtung ist von der meteorologischen
            Mehrjahressimulation von SPEICHERGRENZE zu unterscheiden.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Grenzen des untersuchten Kapazitätsbereichs">
          <MethodikP>
            Die reguläre Kapazitätsreihe umfasst nutzbare Speicherkapazitäten
            von {sizes[0]} bis {sizes[sizes.length - 1]} kWh.
          </MethodikP>
          <MethodikP>
            Außerhalb dieses Bereichs werden innerhalb der regulären
            Kapazitätsreihe keine energetischen Simulationsergebnisse
            bereitgestellt.
          </MethodikP>
          <MethodikP>
            Eine gegebenenfalls außerhalb des untersuchten Bereichs liegende
            empfohlene Anfangskapazität darf deshalb nicht ohne zusätzliche
            Berechnung mit den energetischen Ergebnissen einer anderen
            Speicherkapazität gleichgesetzt werden.
          </MethodikP>
          <MethodikP>
            Auch eine technische Speichergrenze am oberen Rand des untersuchten
            Bereichs bedeutet nicht, dass der tatsächliche Übergang des
            Dimensionierungskriteriums oberhalb dieses Bereichs bereits
            untersucht wurde.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Grenzen der Notstrommodellierung">
          <MethodikP>
            Die geschützte Notstromreserve beschreibt ausschließlich einen für
            die reguläre Entladung gesperrten Energieinhalt und die modellierte
            Strategie zu dessen Erhaltung.
          </MethodikP>
          <MethodikP>
            Die tatsächliche Ersatzstromfähigkeit, Versorgungssicherheit bei
            Netzausfällen und technische Eignung einzelner Anlagenkomponenten
            werden nicht überprüft.
          </MethodikP>
          <MethodikP>
            Das Modell setzt die für die Reservenerhaltung erforderlichen
            Betriebsfunktionen und verfügbaren Energiequellen voraus.
          </MethodikP>
          <MethodikP>
            Eine Garantie der tatsächlichen Ersatzstromversorgung lässt sich
            aus der Simulation nicht ableiten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Wissenschaftliche Einordnung und Aussagekraft">
          <MethodikP>
            Das Berechnungsmodell verbindet etablierte energetische
            Bilanzierungsprinzipien mit ausdrücklich definierten eigenen
            Modellannahmen.
          </MethodikP>
          <MethodikP>
            Die verwendeten wissenschaftlichen Veröffentlichungen dienen als
            Grundlage für die fachliche Einordnung einzelner
            Modellierungsansätze, Kenngrößen und Verlustmechanismen.
          </MethodikP>
          <MethodikP>
            Sie stellen keine unabhängige wissenschaftliche Zertifizierung oder
            vollständige empirische Validierung von SPEICHERGRENZE dar.
          </MethodikP>
          <MethodikP>
            Die eigenen numerischen Untersuchungen bestätigen die
            mathematische Konsistenz der geprüften Modellimplementierung.
          </MethodikP>
          <MethodikP>
            Die Aussagekraft der Ergebnisse bleibt jedoch an die beschriebenen
            Modellannahmen, Eingangsdaten und Untersuchungsgrenzen gebunden.
          </MethodikP>
          <MethodikP>
            Die technische Dimensionierung dient der nachvollziehbaren
            energetischen Bewertung unterschiedlicher Batteriespeicherkapazitäten.
          </MethodikP>
          <MethodikP>
            Sie ersetzt weder eine herstellerspezifische Produktauslegung noch
            eine individuelle elektrische Anlagenplanung.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 16 ——— */}
      <MethodikSection kicker="16" title="Wissenschaftliche Quellen">
        {/* The id keeps the anchor of the former heading "Quellen und Literatur" valid. */}
        <div id="quellen-und-literatur" className="methodik-anchor-target">
          <MethodikBibliography
            sources={SPEICHERMODELL_SOURCES}
            backlinks={SPEICHERMODELL_BACKLINKS}
          />
        </div>

        <MethodikSubSection title="Eigene numerische Untersuchungen">
          <MethodikP>
            Die in den Abschnitten{" "}
            <DocLink href={sectionHref("13")}>13</DocLink> und{" "}
            <DocLink href={sectionHref("14")}>14</DocLink> dargestellten
            Untersuchungsergebnisse stammen aus eigenen numerischen
            Untersuchungen von PVNAVIGATOR_ im Dezember 2026. Die
            Untersuchungen wurden anhand dokumentierter Referenzszenarien,
            lokal gespeicherter historischer PV-Erzeugungsdaten, gezielter
            Parameteränderungen und separater numerischer
            Referenzimplementierungen durchgeführt.
          </MethodikP>
          <MethodikStudyList />
        </MethodikSubSection>
      </MethodikSection>
    </MethodikArticle>
  );
}
