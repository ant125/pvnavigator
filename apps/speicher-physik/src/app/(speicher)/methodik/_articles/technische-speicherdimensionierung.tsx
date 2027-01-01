import type { ReactNode } from "react";

import {
  BATTERY_MODEL_VERSION,
  DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH,
  DEFAULT_MULTI_YEAR_YEARS,
  PHYSICAL_KERNEL_SCHEMA_VERSION,
  TIME_STEP_MINUTES_15,
} from "../../../../../../../packages/pv-core";
import { MethodikArticle } from "@/components/methodik/MethodikArticle";
import { MethodikBibliography } from "@/components/methodik/MethodikBibliography";
import { MethodikEvidenceBox } from "@/components/methodik/MethodikCallouts";
import { MethodikCapacitySweepFlow } from "@/components/methodik/MethodikCapacitySweepFlow";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikLimitSelectionFigure } from "@/components/methodik/MethodikLimitSelectionFigure";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import { MethodikMetricCards } from "@/components/methodik/MethodikMetricCards";
import { MethodikModelMeta } from "@/components/methodik/MethodikModelMeta";
import {
  MethodikKickerHeading,
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikTable } from "@/components/methodik/MethodikTable";
import type { MethodikArticleMeta } from "@/lib/methodik/catalog";
import { slugifyHeading } from "@/lib/methodik/headings";
import {
  PLANNING_HORIZON_YEARS,
  illustrativeCapacitySeries,
} from "@/lib/methodik/speicherdimensionierung";
import {
  DIMENSIONIERUNG_BACKLINKS,
  DIMENSIONIERUNG_CITE_IDS as CITE,
  DIMENSIONIERUNG_SOURCES,
} from "@/lib/methodik/speicherdimensionierungSources";
import { SPEICHERMODELL_ROADMAP } from "@/lib/methodik/speichermodellRoadmap";
import { studyAnchor } from "@/lib/methodik/speichermodellValidation";
import { formatDeNumber, simulationScope } from "@/lib/methodik/timeStepEnergy";
import { DC_FULL_CYCLES_PER_YEAR_MINIMUM } from "@/lib/speicherRecommendation";

/**
 * "Technische Speicherdimensionierung" (Abschnitte 01–04 und Quellen).
 * Die Abschnittsplanung steht in `lib/methodik/speicherdimensionierung.ts`.
 * Der deutsche Text stammt vom Projekteigner; Modellstand, Kapazitätsreihe,
 * Schwellenwert und Simulationsumfang kommen aus den Produktionskonstanten.
 */

const SPEICHERMODELL_PATH = "/methodik/physikalisches-speichermodell";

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

/** Link to a section of the article "Physikalisches Speichermodell". */
function SpeichermodellLink({ section }: { section: string }) {
  const entry = SPEICHERMODELL_ROADMAP.find((item) => item.number === section);
  if (!entry) {
    throw new Error(`technische-speicherdimensionierung: no Speichermodell section ${section}`);
  }
  return (
    <DocLink href={`${SPEICHERMODELL_PATH}#${slugifyHeading(entry.title)}`}>
      Physikalisches Speichermodell, Abschnitt {section} – {entry.title}
    </DocLink>
  );
}

const tex = String.raw;

export function TechnischeSpeicherdimensionierungArticle({
  article,
}: {
  article: MethodikArticleMeta;
}) {
  const scope = simulationScope();
  const sizes = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;
  const minKwh = sizes[0];
  const maxKwh = sizes[sizes.length - 1];
  const stepKwh = sizes[1] - sizes[0];
  const capacityRange = `${minKwh}–${maxKwh} kWh`;
  const threshold = DC_FULL_CYCLES_PER_YEAR_MINIMUM;
  const stepsPerSeries = scope.capacityCount * scope.stepsPerCapacity;
  const example = illustrativeCapacitySeries();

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
            { label: "Kapazitätsbereich", value: capacityRange },
            { label: "Kapazitätsschrittweite", value: `${stepKwh} kWh` },
            {
              label: "Technisches Auslastungskriterium",
              value: `${threshold} DC-Vollzyklen pro Jahr`,
            },
            {
              label: "Planerischer Betrachtungszeitraum",
              value: `${PLANNING_HORIZON_YEARS} Jahre`,
            },
          ]}
        />
      }
    >
      {/* ——— 01 ——— */}
      <MethodikSection kicker="01" title="Zielsetzung">
        <MethodikSubSection title="Aufgabenstellung der technischen Speicherdimensionierung">
          <MethodikP>
            Die nutzbare Kapazität eines Batteriespeichers beeinflusst, welcher
            Anteil der erzeugten PV-Energie zeitlich verschoben und zu einem
            späteren Zeitpunkt für elektrische Verbraucher genutzt werden kann.
          </MethodikP>
          <MethodikP>
            Eine größere Speicherkapazität ermöglicht grundsätzlich die Aufnahme
            größerer Energiemengen, sofern diese als PV-Überschüsse zur
            Verfügung stehen und zu einem späteren Zeitpunkt benötigt werden.
          </MethodikP>
          <MethodikP>
            Die tatsächlich nutzbare zusätzliche Speicherkapazität hängt jedoch
            von den zeitlichen Zusammenhängen zwischen PV-Erzeugung,
            Strombedarf, Speicherleistung und Betriebsstrategie ab.
          </MethodikP>
          <MethodikP>
            Die Verbraucherzentrale Rheinland-Pfalz erläutert anhand eines
            Beispielhaushalts, dass mit zunehmender Speicherkapazität die
            energetische Auslastung des Speichers und der zusätzliche Nutzen
            weiterer Kapazitätsanteile abnehmen können.{" "}
            <MethodikCite n={3} citeId={CITE.vzAuslastung} note="S. 4–5, Abb. 2–3" />
          </MethodikP>
          <MethodikP>
            Eine ausschließlich am jährlichen Stromverbrauch oder an der
            installierten PV-Leistung orientierte Dimensionierung kann diese
            zeitlichen Zusammenhänge nur eingeschränkt berücksichtigen.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet deshalb eine zeitaufgelöste energetische
            Simulation unterschiedlicher nutzbarer Speicherkapazitäten.
          </MethodikP>
          <MethodikP>
            Ziel ist es, diejenige Kapazitätsgrenze zu bestimmen, bis zu der ein
            festgelegtes technisches Auslastungskriterium unter den jeweiligen
            Modellbedingungen erfüllt wird.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Technische und wirtschaftliche Bewertung">
          <MethodikP>
            Innerhalb von PVNAVIGATOR_ werden zwei unterschiedliche
            Bewertungsaufgaben betrachtet:
          </MethodikP>
          <MethodikKickerHeading title="SPEICHERGRENZE" />
          <MethodikP>
            Bestimmung einer technischen Speichergrenze anhand der simulierten
            energetischen Auslastung und Ableitung einer empfohlenen
            Anfangskapazität.
          </MethodikP>
          <MethodikKickerHeading title="SPEICHERWERT" />
          <MethodikP>
            Wirtschaftliche Bewertung unterschiedlicher Speicherkapazitäten
            anhand der berechneten Energieflüsse und der jeweils angesetzten
            wirtschaftlichen Rahmenbedingungen.
          </MethodikP>
          <MethodikP>
            Eine hohe energetische Auslastung eines Batteriespeichers ist nicht
            zwangsläufig mit einer hohen Wirtschaftlichkeit gleichzusetzen.
          </MethodikP>
          <MethodikP>
            Die technische Speichergrenze stellt deshalb weder ein
            nachgewiesenes wirtschaftliches Optimum noch eine verbindliche
            Obergrenze für die Installation eines Batteriespeichers dar.
          </MethodikP>
          <MethodikP>
            Die wirtschaftliche Bewertung erfolgt getrennt von der technischen
            Dimensionierung.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Physikalische Berechnungsgrundlage">
          <MethodikP>
            Die technische Speicherdimensionierung basiert auf dem
            physikalischen Speichermodell von SPEICHERGRENZE.
          </MethodikP>
          <MethodikP>
            Dieses beschreibt die Energieflüsse innerhalb eines
            PV-Haushaltssystems in {TIME_STEP_MINUTES_15}-Minuten-Intervallen
            unter Berücksichtigung von:
          </MethodikP>
          <MethodikList
            items={[
              "nutzbarer Speicherkapazität;",
              "zeitabhängigem Ladezustand;",
              "Lade- und Entladeleistung;",
              "Umwandlungsverlusten;",
              "Hilfsenergiebedarf;",
              "Selbstentladung;",
              "gewählter Betriebsstrategie.",
            ]}
          />
          <MethodikP>
            Die vollständige mathematische Beschreibung des Berechnungsmodells
            und die Ergebnisse der numerischen Untersuchungen sind im Dokument{" "}
            <DocLink href={SPEICHERMODELL_PATH}>
              „Physikalisches Speichermodell“
            </DocLink>{" "}
            enthalten.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 02 ——— */}
      <MethodikSection kicker="02" title="Wissenschaftliche Grundlagen">
        <MethodikSubSection title="Energetische Auslastung eines Batteriespeichers">
          <MethodikP>
            Die energetische Auslastung beschreibt, in welchem Umfang die
            verfügbare Speicherkapazität innerhalb eines bestimmten
            Betrachtungszeitraums für die Energieübertragung genutzt wird.
          </MethodikP>
          <MethodikP>
            Ein Batteriespeicher kann mehrfach teilweise geladen und entladen
            werden. Die Anzahl einzelner Ladevorgänge stellt daher allein keine
            geeignete energetische Vergleichsgröße für unterschiedliche
            Speicherkapazitäten dar.
          </MethodikP>
          <MethodikP>
            Weniger verwendet zur Beschreibung der jährlichen
            Speicherauslastung die DC-seitig abgegebene Batterieenergie bezogen
            auf die nutzbare Speicherkapazität.{" "}
            <MethodikCite n={2} citeId={CITE.wenigerZyklen} note="S. 31, Gl. 4.9" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet auf Grundlage dieses Definitionsprinzips
            die mittlere jährliche Anzahl äquivalenter DC-Vollzyklen.
          </MethodikP>
          <MethodikMath
            display
            math={tex`n_{\mathrm{DC}}(C)=\frac{\overline{E_{\mathrm{dis,DC}}}(C)}{C}`}
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <ul className="max-w-reading space-y-2">
            {[
              { math: "C", text: "die untersuchte nutzbare Speicherkapazität in kWh;" },
              {
                math: tex`\overline{E_{\mathrm{dis,DC}}}(C)`,
                text: "die mittlere jährliche DC-seitige Entladeenergie in kWh/a;",
              },
              {
                math: tex`n_{\mathrm{DC}}(C)`,
                text: "die mittlere jährliche Anzahl äquivalenter DC-Vollzyklen.",
              },
            ].map((item) => (
              <li key={item.math} className="methodik-body flex items-start gap-2.5">
                <span
                  className="mt-[0.65em] h-1 w-1 shrink-0 rounded-full bg-accent"
                  aria-hidden
                />
                <span>
                  <MethodikMath math={item.math} /> {item.text}
                </span>
              </li>
            ))}
          </ul>
          <MethodikP>
            Die Abgrenzung zwischen interner Energieentnahme, DC-seitiger
            Entladeenergie und AC-seitiger Energieabgabe ist im physikalischen
            Speichermodell ausführlich dokumentiert.
          </MethodikP>
          <MethodikP>
            Siehe <SpeichermodellLink section="12" /> und Technische Referenz,{" "}
            <DocLink href="/methodik/referenz#f-09-1">
              F-09.1 – Äquivalente DC-Vollzyklen
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Fachliche Grundlage des Schwellenwerts von 250 Vollzyklen">
          <MethodikP>
            Die Verbraucherzentrale Rheinland-Pfalz betrachtet in ihrem
            Faktencheck zur Speicherdimensionierung den Zusammenhang zwischen
            Speicherkapazität, energetischer Auslastung und den Kosten des
            zwischengespeicherten Stroms.
          </MethodikP>
          <MethodikP>
            Als Orientierung für eine gute Speicherauslastung wird eine
            jährliche Nutzung der vollständigen Speicherkapazität von mindestens
            250 Lade- und Entladezyklen empfohlen.{" "}
            <MethodikCite n={3} citeId={CITE.vzOrientierungswert} note="S. 4" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE überträgt diesen Orientierungswert auf die nach dem
            eigenen physikalischen Modell berechneten äquivalenten
            DC-Vollzyklen.
          </MethodikP>
          <MethodikP>Der gewählte technische Schwellenwert beträgt:</MethodikP>
          <MethodikMath
            display
            math={tex`n_{\mathrm{Grenze}}=${threshold}\,\mathrm{a^{-1}}`}
          />
          <MethodikP>
            Die Verbindung des Orientierungswerts der Verbraucherzentrale mit
            der DC-bezogenen Zyklenkennzahl nach Weniger stellt eine eigene
            methodische Festlegung von SPEICHERGRENZE dar.
          </MethodikP>
          <MethodikP>
            Die Veröffentlichungen definieren nicht gemeinsam das konkrete
            Berechnungsverfahren von SPEICHERGRENZE.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Wissenschaftliche und methodische Einordnung">
          <MethodikEvidenceBox kind="scientific-basis">
            <p>
              Weniger (2013): Definition der jährlichen DC-bezogenen Zyklenzahl.{" "}
              <MethodikCite n={2} citeId={CITE.wenigerEinordnung} note="S. 31, Gl. 4.9" />
            </p>
          </MethodikEvidenceBox>
          <MethodikEvidenceBox kind="expert-guideline">
            <p>
              Verbraucherzentrale Rheinland-Pfalz (2024): Empfehlung einer guten
              jährlichen Speicherauslastung.{" "}
              <MethodikCite n={3} citeId={CITE.vzEinordnung} note="S. 4" />
            </p>
          </MethodikEvidenceBox>
          <MethodikEvidenceBox kind="own-method">
            <p>
              Anwendung eines Schwellenwerts von {threshold} äquivalenten
              DC-Vollzyklen auf die simulierte mittlere jährliche
              Speicherauslastung.
            </p>
          </MethodikEvidenceBox>
          <MethodikP>
            Der Schwellenwert von {threshold} DC-Vollzyklen pro Jahr ist keine
            allgemeingültige technische Norm.
          </MethodikP>
          <MethodikP>
            Er beschreibt weder eine physikalische Funktionsgrenze des
            Batteriespeichers noch eine notwendige Voraussetzung für dessen
            Wirtschaftlichkeit.
          </MethodikP>
          <MethodikP>
            Er dient innerhalb von SPEICHERGRENZE als einheitliches technisches
            Auslastungskriterium.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 03 ——— */}
      <MethodikSection kicker="03" title="Kapazitätsabhängige Simulation">
        <MethodikSubSection title="Untersuchte nutzbare Speicherkapazitäten">
          <MethodikP>
            Für die technische Dimensionierung wird eine diskrete Menge
            unterschiedlicher nutzbarer Speicherkapazitäten untersucht:
          </MethodikP>
          <MethodikMath
            display
            math={tex`\mathcal{C}=\{${sizes[0]},${sizes[1]},\ldots,${maxKwh}\}\,\mathrm{kWh}`}
          />
          <MethodikP>Die Schrittweite beträgt:</MethodikP>
          <MethodikMath display math={tex`\Delta C=${stepKwh}\,\mathrm{kWh}`} />
          <MethodikP>
            Der untersuchte Kapazitätsbereich umfasst damit{" "}
            {scope.capacityCount} unterschiedliche Speicherkapazitäten.
          </MethodikP>
          <MethodikP>
            Zusätzlich wird ein Referenzszenario ohne Batteriespeicher
            berechnet.
          </MethodikP>
          <MethodikP>
            Die Kapazitätsangaben beziehen sich auf die nutzbare
            Speicherkapazität und nicht auf die nominelle Bruttokapazität eines
            konkreten kommerziellen Batteriesystems.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Zeitaufgelöste Berechnung">
          <MethodikP>
            Für jede untersuchte Speicherkapazität werden die elektrischen
            Energieflüsse anhand des physikalischen Speichermodells berechnet.
          </MethodikP>
          <MethodikP>
            Die Simulation erfolgt für {scope.weatherYears} historische
            Wetterjahre von {scope.firstWeatherYear} bis {scope.lastWeatherYear}.
          </MethodikP>
          <MethodikP>
            Die PV-Erzeugungsdaten basieren auf PVGIS.{" "}
            <MethodikCite n={1} citeId={CITE.pvgisErzeugungsdaten} />
          </MethodikP>
          <MethodikP>
            Jedes Wetterjahr wird unabhängig von den übrigen Wetterjahren
            simuliert.
          </MethodikP>
          <MethodikP>
            Die jährliche DC-seitige Entladeenergie ergibt sich aus der Summe
            der entsprechenden Intervallenergien:
          </MethodikP>
          <MethodikMath
            display
            math={tex`E_{\mathrm{dis,DC},y}(C)=\sum_{i=1}^{${scope.stepsPerYear}}E_{\mathrm{dis,DC},i,y}(C)`}
          />
          <MethodikP>
            Die mittlere jährliche Entladeenergie beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={tex`\overline{E_{\mathrm{dis,DC}}}(C)=\frac{1}{${scope.weatherYears}}\sum_{y=${scope.firstWeatherYear}}^{${scope.lastWeatherYear}}E_{\mathrm{dis,DC},y}(C)`}
          />
          <MethodikP>
            Die Auslastung jeder untersuchten Kapazität ergibt sich anschließend
            aus der Division dieser mittleren jährlichen Entladeenergie durch
            die jeweilige nutzbare Speicherkapazität.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Umfang der Kapazitätsuntersuchung">
          <MethodikP>Für eine einzelne Kapazität ergeben sich:</MethodikP>
          <MethodikMath
            display
            math={tex`${scope.weatherYears}\cdot${scope.stepsPerYear}=${scope.stepsPerCapacity}`}
          />
          <MethodikP>Simulationsintervalle.</MethodikP>
          <MethodikP>
            Für die vollständige Kapazitätsreihe ergibt sich rechnerisch:
          </MethodikP>
          <MethodikMath
            display
            math={tex`${scope.capacityCount}\cdot${scope.weatherYears}\cdot${scope.stepsPerYear}=${stepsPerSeries}`}
          />
          <MethodikP>
            Dieser Umfang beschreibt eine reguläre vollständige Kapazitätsreihe
            mit {scope.capacityCount} Speicherkapazitäten. Das Referenzszenario
            ohne Speicher und ein gegebenenfalls erforderlicher zusätzlicher
            Simulationsdurchlauf werden hierbei nicht mitgezählt.
          </MethodikP>
          <MethodikMetricCards
            ariaLabel="Umfang der Kapazitätsuntersuchung"
            items={[
              {
                value: formatDeNumber(scope.capacityCount, 0),
                label: "untersuchte Speicherkapazitäten",
              },
              {
                value: formatDeNumber(scope.weatherYears, 0),
                label: "historische Wetterjahre",
              },
              {
                value: formatDeNumber(scope.stepsPerCapacity, 0),
                label: "Intervalle je Speicherkapazität",
              },
              {
                value: formatDeNumber(stepsPerSeries, 0),
                label: "Intervalle je vollständiger Kapazitätsreihe",
              },
            ]}
          />
          <MethodikP>
            Der technische Auslastungsvergleich erfolgt unter einheitlichen
            Modellbedingungen.
          </MethodikP>
          <MethodikP>
            Die für die technische Speichergrenze maßgebliche Kapazitätsreihe
            wird stets ohne zusätzliche Notstromreserve berechnet.
          </MethodikP>
          <MethodikP>
            Die Berücksichtigung einer gewählten Notstromreserve bei der
            empfohlenen Anfangskapazität wird in einem späteren Abschnitt
            erläutert.
          </MethodikP>

          <MethodikCapacitySweepFlow
            label="Abbildung 1: Ablauf der kapazitätsabhängigen energetischen Untersuchung zur Bestimmung der technischen Speichergrenze."
            caption="Eigene Darstellung der Berechnungsmethodik."
            weatherYears={DEFAULT_MULTI_YEAR_YEARS}
            timeStepMinutes={TIME_STEP_MINUTES_15}
            capacityRange={capacityRange}
            thresholdCycles={threshold}
          />
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 04 ——— */}
      <MethodikSection kicker="04" title="Technische Speichergrenze C250">
        <MethodikSubSection title="Mathematische Definition">
          <MethodikP>
            Für jede untersuchte Speicherkapazität C wird die mittlere jährliche
            Anzahl äquivalenter DC-Vollzyklen berechnet.
          </MethodikP>
          <MethodikP>
            Anschließend wird bestimmt, welche Kapazitäten den festgelegten
            technischen Schwellenwert erreichen oder überschreiten.
          </MethodikP>
          <MethodikP>
            Die Menge der qualifizierenden Kapazitäten lautet:
          </MethodikP>
          <MethodikMath
            display
            math={tex`\mathcal{C}_{${threshold}}=\{C\in\mathcal{C}:n_{\mathrm{DC}}(C)\geq${threshold}\}`}
          />
          <MethodikP>
            Sofern diese Menge nicht leer ist, ergibt sich die technische
            Speichergrenze aus ihrer größten enthaltenen Kapazität:
          </MethodikP>
          <MethodikMath
            display
            math={tex`C_{\mathrm{tech}}=\max(\mathcal{C}_{${threshold}})`}
          />
          <MethodikP>
            Die technische Speichergrenze bezeichnet somit die größte
            untersuchte nutzbare Speicherkapazität, welche das festgelegte
            technische Auslastungskriterium ohne zusätzliche Notstromreserve
            erfüllt.
          </MethodikP>
          <MethodikP>
            Eine Zyklenzahl von genau {threshold} erfüllt das Kriterium
            ebenfalls.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Rechenbeispiel">
          <MethodikP>
            Zur Erläuterung der mathematischen Definition wird ein vereinfachter
            Ausschnitt einer hypothetischen Kapazitätsreihe betrachtet.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "size", header: "Nutzbare Kapazität" },
              { key: "cycles", header: "DC-Vollzyklen pro Jahr", numeric: true },
              { key: "ok", header: "Kriterium erfüllt" },
            ]}
            rows={example.points.map((point) => [
              `${point.sizeKwh} kWh`,
              formatDeNumber(point.cyclesPerYear, 0),
              point.qualifies ? "Ja" : "Nein",
            ])}
            rowHeaders
          />
          <MethodikP>
            Unter der zusätzlichen Voraussetzung, dass keine größere untersuchte
            Kapazität das Kriterium erfüllt, ergibt sich:
          </MethodikP>
          <MethodikMath
            display
            math={tex`C_{\mathrm{tech}}=${example.technicalLimitKwh}\,\mathrm{kWh}`}
          />
          <MethodikP>
            Die dargestellten Zyklenzahlen sind frei gewählte Beispielwerte zur
            Erläuterung des Auswahlverfahrens.
          </MethodikP>
          <MethodikP>
            Sie stammen nicht aus einer konkreten Haushaltssimulation.
          </MethodikP>

          <MethodikLimitSelectionFigure
            label="Abbildung 2: Beispielhafte Auswahl der größten untersuchten Kapazität, die das technische Auslastungskriterium erfüllt."
            caption="Schematisches Rechenbeispiel, keine Ergebnisse einer konkreten Haushaltssimulation."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Diskrete Auswahl statt kontinuierlicher Interpolation">
          <MethodikP>
            Die technische Speichergrenze wird ausschließlich aus den
            tatsächlich untersuchten Kapazitätswerten bestimmt.
          </MethodikP>
          <MethodikP>
            Eine kontinuierlich interpolierte Kapazität zwischen zwei
            benachbarten Untersuchungspunkten wird nicht als reguläre technische
            Speichergrenze ausgegeben.
          </MethodikP>
          <MethodikP>
            Die Schrittweite von {stepKwh} kWh ist eine eigene methodische
            Festlegung.
          </MethodikP>
          <MethodikP>
            Eine interpolierte Vergleichsgröße wurde ausschließlich im Rahmen
            der eigenen Sensitivitätsanalyse verwendet.
          </MethodikP>
          <MethodikP>
            Siehe <SpeichermodellLink section="14" />.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Behandlung nichtmonotoner Verläufe">
          <MethodikP>
            Für die Bestimmung der technischen Speichergrenze ist kein streng
            monoton fallender Verlauf der Zyklenkennzahl erforderlich.
          </MethodikP>
          <MethodikP>
            Das Auswahlverfahren berücksichtigt sämtliche untersuchten
            Kapazitäten und bestimmt den größten Wert, welcher das
            Auslastungskriterium erfüllt.
          </MethodikP>
          <MethodikP>
            Auch bei mehreren voneinander getrennten Bereichen qualifizierender
            Kapazitäten gilt diese mathematische Definition.
          </MethodikP>
          <MethodikP>
            Die eigenen numerischen Untersuchungen zeigen für die betrachteten
            Referenzfälle ohne Notstromreserve überwiegend fallende Verläufe der
            Zyklenkennzahl.
          </MethodikP>
          <MethodikP>
            Daraus wird jedoch keine allgemeingültige Monotoniegarantie für
            beliebige Eingabekonfigurationen abgeleitet.
          </MethodikP>
          <MethodikP>
            Siehe <SpeichermodellLink section="13" /> und{" "}
            <DocLink href={`${SPEICHERMODELL_PATH}#${studyAnchor("V1")}`}>
              Untersuchung V1
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Sonderfälle innerhalb des Untersuchungsbereichs">
          <MethodikKickerHeading title="Keine Kapazität erfüllt das Kriterium" />
          <MethodikP>
            Ist die Menge der qualifizierenden Kapazitäten leer, wird keine
            technische Speichergrenze auf Grundlage des C250-Kriteriums
            ausgewiesen.
          </MethodikP>
          <MethodikP>
            Eine technisch nicht ermittelte Speichergrenze bedeutet nicht
            zwangsläufig, dass ein Batteriespeicher unter den jeweiligen
            Bedingungen grundsätzlich ungeeignet ist.
          </MethodikP>
          <MethodikP>
            Insbesondere werden Kapazitäten unterhalb von {minKwh} kWh durch die
            reguläre Kapazitätsreihe nicht untersucht.
          </MethodikP>
          <MethodikKickerHeading title="Die obere Kapazitätsgrenze erfüllt das Kriterium" />
          <MethodikP>
            Erfüllt die Kapazität von {maxKwh} kWh das Auslastungskriterium,
            befindet sich die ermittelte technische Speichergrenze am oberen
            Rand des untersuchten Kapazitätsbereichs.
          </MethodikP>
          <MethodikP>
            Hieraus kann nicht abgeleitet werden, dass größere Kapazitäten das
            Kriterium nicht ebenfalls erfüllen würden.
          </MethodikP>
          <MethodikKickerHeading title="Genaues Erreichen des Schwellenwerts" />
          <MethodikP>
            Eine untersuchte Kapazität mit genau {threshold} äquivalenten
            DC-Vollzyklen pro Jahr gehört zur Menge der qualifizierenden
            Kapazitäten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber der empfohlenen Anfangskapazität">
          <MethodikP>
            Die technische Speichergrenze beschreibt die anhand des
            C250-Kriteriums bewertete Kapazität für die reguläre energetische
            Speichernutzung.
          </MethodikP>
          <MethodikP>
            Sie ist von der empfohlenen Anfangskapazität zu unterscheiden.
          </MethodikP>
          <MethodikP>
            Bei der Bestimmung der empfohlenen Anfangskapazität werden
            zusätzlich die gewählte Notstromreserve und eine planerisch
            angenommene langfristige Verringerung der nutzbaren
            Speicherkapazität berücksichtigt.
          </MethodikP>
          <MethodikP>
            Die mathematische Herleitung dieser Kapazitätskorrektur erfolgt in
            den nachfolgenden Abschnitten.
          </MethodikP>
          <MethodikP>
            Siehe Technische Referenz,{" "}
            <DocLink href="/methodik/referenz#f-09-2">
              F-09.2 – Technische Speichergrenze
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/referenz#f-09-3">
              F-09.3 – Empfohlene Anfangskapazität
            </DocLink>
            .
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— Quellen (Abschnitt 10 der Planung; Nummer erst mit 05–09) ——— */}
      <MethodikSection title="Wissenschaftliche Quellen">
        <MethodikBibliography
          sources={DIMENSIONIERUNG_SOURCES}
          backlinks={DIMENSIONIERUNG_BACKLINKS}
        />
      </MethodikSection>
    </MethodikArticle>
  );
}
