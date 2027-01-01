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
import { MethodikExampleBox } from "@/components/methodik/MethodikCallouts";
import { MethodikCapacitySweepFlow } from "@/components/methodik/MethodikCapacitySweepFlow";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikCycleCurvesFigure } from "@/components/methodik/MethodikCycleCurvesFigure";
import { MethodikEquation } from "@/components/methodik/MethodikEquation";
import { MethodikInterannualFigure } from "@/components/methodik/MethodikInterannualFigure";
import { MethodikLimitSelectionFigure } from "@/components/methodik/MethodikLimitSelectionFigure";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import { MethodikModelMeta } from "@/components/methodik/MethodikModelMeta";
import {
  MethodikKickerHeading,
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikTable } from "@/components/methodik/MethodikTable";
import { C250_CURVES, C250_INTERANNUAL } from "@/lib/methodik/c250Study";
import type { MethodikArticleMeta } from "@/lib/methodik/catalog";
import { slugifyHeading } from "@/lib/methodik/headings";
import {
  DIMENSIONIERUNG_BACKLINKS,
  DIMENSIONIERUNG_CITE_IDS as CITE,
  DIMENSIONIERUNG_SOURCES,
} from "@/lib/methodik/speicherdimensionierungSources";
import { SPEICHERMODELL_ROADMAP } from "@/lib/methodik/speichermodellRoadmap";
import { simulationScope } from "@/lib/methodik/timeStepEnergy";
import { DC_FULL_CYCLES_PER_YEAR_MINIMUM } from "@/lib/speicherRecommendation";

/**
 * "Technische Speicherdimensionierung" (Abschnitte 01–04 und Quellen).
 * Der deutsche Text stammt vom Projekteigner und steht hier wörtlich. Der
 * Modellstand kommt aus den Produktionskonstanten; die Zahlen im Text prüft
 * der Artikeltest gegen Produktionscode und Untersuchungsdaten.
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

/** Address of a section of the article "Physikalisches Speichermodell". */
function speichermodellSection(section: string): string {
  const entry = SPEICHERMODELL_ROADMAP.find((item) => item.number === section);
  if (!entry) {
    throw new Error(`technische-speicherdimensionierung: no Speichermodell section ${section}`);
  }
  return `${SPEICHERMODELL_PATH}#${slugifyHeading(entry.title)}`;
}

const tex = String.raw;

export function TechnischeSpeicherdimensionierungArticle({
  article,
}: {
  article: MethodikArticleMeta;
}) {
  const scope = simulationScope();
  const sizes = DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH;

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
              label: "Untersuchte nutzbare Speicherkapazitäten",
              value: `${sizes[0]}–${sizes[sizes.length - 1]}\u00a0kWh`,
            },
            { label: "Kapazitätsschrittweite", value: `${sizes[1] - sizes[0]}\u00a0kWh` },
            { label: "Zeitliche Auflösung", value: `${TIME_STEP_MINUTES_15} Minuten` },
            {
              label: "Historische Wetterjahre",
              value: `${scope.firstWeatherYear}–${scope.lastWeatherYear}`,
            },
            {
              label: "Technisches Auslastungskriterium",
              value: `${DC_FULL_CYCLES_PER_YEAR_MINIMUM} äquivalente DC-Vollzyklen pro Jahr`,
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
            größerer Energiemengen, sofern entsprechende PV-Überschüsse zur
            Verfügung stehen und zu einem späteren Zeitpunkt ein ausreichender
            Energiebedarf besteht.
          </MethodikP>
          <MethodikP>
            Der energetische Nutzen einer zusätzlichen Kilowattstunde
            Speicherkapazität hängt insbesondere von der zeitlichen
            Übereinstimmung zwischen PV-Erzeugung, Strombedarf, verfügbarem
            Ladezustand sowie den technischen Leistungsgrenzen des
            Speichersystems ab.
          </MethodikP>
          <MethodikP>
            Während ein kleiner Batteriespeicher an Tagen mit hohen
            PV-Überschüssen seine verfügbare Kapazität frühzeitig ausschöpfen
            kann, wird ein größerer Speicher unter denselben Bedingungen
            möglicherweise nur teilweise geladen oder bis zum nächsten
            Erzeugungszeitraum nicht vollständig entladen.
          </MethodikP>
          <MethodikP>
            Die Verbraucherzentrale Rheinland-Pfalz veranschaulicht anhand eines
            Beispielhaushalts, dass mit zunehmender Speicherkapazität sowohl die
            energetische Auslastung des Speichers als auch der zusätzliche
            Nutzen weiterer Kapazitätsanteile abnehmen können.{" "}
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
            Ziel des Verfahrens ist die Bestimmung der größten untersuchten
            Speicherkapazität, die unter den jeweiligen Modellbedingungen ein
            festgelegtes technisches Auslastungskriterium erfüllt.
          </MethodikP>
          <MethodikP>
            Diese Kapazität wird im Folgenden als technische Speichergrenze
            bezeichnet.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Technische und wirtschaftliche Bewertung">
          <MethodikP>
            Innerhalb von PVNAVIGATOR_ werden zwei eigenständige
            Bewertungsaufgaben betrachtet.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "c0", header: "Berechnungsverfahren" },
              { key: "c1", header: "Aufgabenstellung" },
            ]}
            rows={[
              [
                "SPEICHERGRENZE",
                "Bestimmung einer technischen Speichergrenze anhand der simulierten energetischen Auslastung und Ableitung einer empfohlenen nutzbaren Anfangskapazität.",
              ],
              [
                "SPEICHERWERT",
                "Wirtschaftliche Bewertung unterschiedlicher Speicherkapazitäten anhand der berechneten Energieflüsse und der jeweils angesetzten wirtschaftlichen Rahmenbedingungen.",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikP>
            Eine hohe energetische Auslastung eines Batteriespeichers ist nicht
            zwangsläufig mit einer hohen Wirtschaftlichkeit gleichzusetzen.
          </MethodikP>
          <MethodikP>
            Die Wirtschaftlichkeit hängt zusätzlich von den Investitionskosten,
            den Strombezugspreisen, der Einspeisevergütung, der Entwicklung
            dieser Größen sowie der langfristigen energetischen
            Leistungsfähigkeit des Speichersystems ab.
          </MethodikP>
          <MethodikP>
            Die technische Speichergrenze stellt deshalb weder ein
            nachgewiesenes wirtschaftliches Optimum noch eine verbindliche
            Obergrenze für die Installation eines Batteriespeichers dar.
          </MethodikP>
          <MethodikP>
            Sie dient der technischen Einordnung unterschiedlicher
            Speicherkapazitäten unter vergleichbaren Modellbedingungen.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Physikalische Berechnungsgrundlage">
          <MethodikP>
            Die technische Speicherdimensionierung basiert auf dem
            physikalischen Speichermodell von SPEICHERGRENZE.
          </MethodikP>
          <MethodikP>
            Dieses beschreibt die Energieflüsse innerhalb eines
            PV-Haushaltssystems in 15-Minuten-Intervallen unter Berücksichtigung
            folgender Größen:
          </MethodikP>
          <MethodikList
            items={[
              "nutzbare Speicherkapazität",
              "zeitabhängiger Ladezustand",
              "Lade- und Entladeleistung",
              "Umwandlungsverluste",
              "Hilfsenergiebedarf des Speichersystems",
              "Selbstentladung",
              "zeitabhängige elektrische Verbraucherlast",
              "gewählte Betriebs- und Ladestrategie",
            ]}
          />
          <MethodikP>
            Die vollständige mathematische Beschreibung des Berechnungsmodells,
            seiner Modellannahmen und der zugrunde liegenden energetischen
            Bilanzierung ist im Dokument{" "}
            <DocLink href={SPEICHERMODELL_PATH}>Physikalisches
            Speichermodell</DocLink> enthalten.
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
            Ein Batteriespeicher kann innerhalb eines Tages mehrfach teilweise
            geladen und entladen werden. Die Anzahl einzelner Lade- oder
            Entladevorgänge stellt daher allein keine geeignete energetische
            Vergleichsgröße für unterschiedliche Speicherkapazitäten dar.
          </MethodikP>
          <MethodikP>
            Zur einheitlichen Bewertung des energetischen Durchsatzes können
            Teilentladungen rechnerisch zu äquivalenten Vollzyklen
            zusammengefasst werden.
          </MethodikP>
          <MethodikP>
            Weniger (2013) bestimmt die jährliche Zyklenzahl anhand der
            DC-seitig entladenen Batterieenergie und der nutzbaren
            Speicherkapazität.{" "}
            <MethodikCite n={2} citeId={CITE.wenigerZyklen} note="S. 31, Gl. 4.9" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet auf Grundlage dieses Definitionsprinzips
            die mittlere jährliche Anzahl äquivalenter DC-Vollzyklen.
          </MethodikP>
          <MethodikEquation
            n={1}
            math={tex`n_{\mathrm{DC}}(C) = \frac{\overline{E_{\mathrm{dis,DC}}}(C)}{C}`}
          />
          <MethodikP>
            Dabei bezeichnet
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "c0", header: "Symbol" },
              { key: "c1", header: "Bedeutung" },
              { key: "c2", header: "Einheit" },
            ]}
            rows={[
              [
                <MethodikMath key="symbol" math={tex`C`} />,
                "Untersuchte nutzbare Speicherkapazität",
                "kWh",
              ],
              [
                <MethodikMath key="symbol" math={tex`\overline{E_{\mathrm{dis,DC}}}(C)`} />,
                "Mittlere jährliche DC-seitige Entladeenergie",
                "kWh/a",
              ],
              [
                <MethodikMath key="symbol" math={tex`n_{\mathrm{DC}}(C)`} />,
                "Mittlere jährliche Anzahl äquivalenter DC-Vollzyklen",
                "a⁻¹",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikExampleBox>
            <MethodikP>
              Ein Batteriespeicher mit einer nutzbaren Kapazität von 8&nbsp;kWh
              gibt im Jahresmittel eine DC-seitige Entladeenergie von
              2.000&nbsp;kWh ab.
            </MethodikP>
            <MethodikP>
              Daraus ergibt sich:
            </MethodikP>
            <MethodikMath
              display
              math={tex`n_{\mathrm{DC}} = \frac{2.000\ \mathrm{kWh/a}} {8\ \mathrm{kWh}} = 250\ \mathrm{a}^{-1}`}
            />
            <MethodikP>
              Der jährliche energetische Durchsatz entspricht somit 250
              vollständigen Entladungen der nutzbaren Speicherkapazität.
            </MethodikP>
            <MethodikP>
              Die tatsächlichen Entladevorgänge können sich aus einer wesentlich
              größeren Anzahl unterschiedlich tiefer Teilentladungen
              zusammensetzen.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikP>
            Die äquivalente Zyklenzahl enthält allein keine vollständige
            Information über die Entladetiefen, die zeitliche Verteilung der
            Ladezustände oder die elektrochemische Alterung des
            Batteriespeichers.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Energetische Bilanzgrenze der Zyklenberechnung">
          <MethodikP>
            Für die Bestimmung äquivalenter Vollzyklen ist die Festlegung der
            energetischen Bilanzgrenze von wesentlicher Bedeutung.
          </MethodikP>
          <MethodikP>
            Innerhalb des physikalischen Speichermodells werden drei
            unterschiedliche Energiemengen unterschieden:
          </MethodikP>
          <MethodikList
            items={[
              "die dem internen Energieinhalt des Batteriespeichers entnommene Energie,",
              "die DC-seitig abgegebene Batterieenergie,",
              "die nach der Umwandlung auf der AC-Seite verfügbare Energie.",
            ]}
          />
          <MethodikP>
            SPEICHERGRENZE verwendet für die technische Auslastungsbewertung die
            DC-seitig abgegebene Batterieenergie.
          </MethodikP>
          <MethodikP>
            Bei dem im Batteriemodell 1.3.1 verwendeten konstanten Wirkungsgrad
            des Entladeumrichters ergibt sich für ein einzelnes Zeitintervall:
          </MethodikP>
          <MethodikEquation
            n={2}
            math={tex`E_{\mathrm{dis,DC},i} = \frac{ E_{\mathrm{Bat\rightarrow Last},i} + E_{\mathrm{Bat\rightarrow Aux},i} }{ \eta_{\mathrm{Bat\rightarrow AC}} }`}
          />
          <MethodikP>
            Dabei bezeichnet
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "c0", header: "Symbol" },
              { key: "c1", header: "Bedeutung" },
            ]}
            rows={[
              [
                <MethodikMath key="symbol" math={tex`E_{\mathrm{Bat\rightarrow Last},i}`} />,
                "AC-seitig an die berücksichtigten elektrischen Verbraucher abgegebene Batterieenergie",
              ],
              [
                <MethodikMath key="symbol" math={tex`E_{\mathrm{Bat\rightarrow Aux},i}`} />,
                "AC-seitig aus der Batterie gedeckter Hilfsenergiebedarf des Speichersystems",
              ],
              [
                <MethodikMath key="symbol" math={tex`\eta_{\mathrm{Bat\rightarrow AC}}`} />,
                "Wirkungsgrad der Umwandlung von der DC- auf die AC-Seite",
              ],
              [
                <MethodikMath key="symbol" math={tex`i`} />,
                "Index des betrachteten Zeitintervalls",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikP>
            Der im Modell angesetzte Umwandlungswirkungsgrad beträgt:
          </MethodikP>
          <MethodikMath
            display
            math={tex`\eta_{\mathrm{Bat\rightarrow AC}}=0{,}98`}
          />
        </MethodikSubSection>

        <MethodikSubSection title="Berücksichtigung des Hilfsenergiebedarfs">
          <MethodikP>
            Der Betrieb eines Batteriespeichersystems erfordert elektrische
            Energie für die zugehörigen Systemkomponenten.
          </MethodikP>
          <MethodikP>
            Das Batteriemodell 1.3.1 berücksichtigt hierfür eine konstante
            Hilfsleistung von 15&nbsp;W.
          </MethodikP>
          <MethodikP>
            Soweit dieser Energiebedarf aus dem Batteriespeicher gedeckt wird,
            führt er zu einer tatsächlichen Entladung des Speichers und wird bei
            der Ermittlung des DC-seitigen Energiedurchsatzes berücksichtigt.
          </MethodikP>
          <MethodikP>
            Direkt aus der PV-Erzeugung oder aus dem öffentlichen Stromnetz
            gedeckte Hilfsenergie erhöht die äquivalente Zyklenzahl nicht.
          </MethodikP>
          <MethodikP>
            Im Referenzszenario ohne Batteriespeicher entfällt sowohl der
            zusätzliche Hilfsenergiebedarf des Speichersystems als auch die
            entsprechende Leistungsreservierung bei der Ermittlung verfügbarer
            PV-Überschüsse für die Elektrofahrzeugladung.
          </MethodikP>
          <MethodikP>
            Die Berücksichtigung der batteriegespeisten Hilfsenergie kann dazu
            führen, dass die berechnete Zyklenzahl steigt, obwohl die an externe
            elektrische Verbraucher abgegebene Energiemenge sinkt.
          </MethodikP>
          <MethodikP>
            Die äquivalente DC-Zyklenzahl beschreibt daher den energetischen
            Durchsatz an der festgelegten Bilanzgrenze. Für die Bewertung der
            tatsächlich an externe Verbraucher abgegebenen Energie und des
            wirtschaftlichen Nutzens sind zusätzliche energetische und
            wirtschaftliche Kenngrößen erforderlich.
          </MethodikP>
          <MethodikP>
            Die mathematische Abgrenzung der Energieflüsse ist im Dokument{" "}
            <DocLink href={SPEICHERMODELL_PATH}>Physikalisches
            Speichermodell</DocLink>,{" "}
            <DocLink href={speichermodellSection("08")}>Abschnitt 08</DocLink>{" "}
            und <DocLink href={speichermodellSection("12")}>Abschnitt
            12</DocLink>, beschrieben.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Fachliche Grundlage des Schwellenwerts von 250 Vollzyklen">
          <MethodikP>
            Die Verbraucherzentrale Rheinland-Pfalz betrachtet in ihrem
            Faktencheck zur Speicherdimensionierung den Zusammenhang zwischen
            Speicherkapazität, energetischer Auslastung und den Kosten des
            zwischengespeicherten Stroms.{" "}
            <MethodikCite n={3} citeId={CITE.vzKosten} note="S. 3–5" />
          </MethodikP>
          <MethodikP>
            Als Orientierung für eine gute Speicherauslastung und möglichst
            geringe spezifische Speicherkosten empfiehlt sie eine jährliche
            Nutzung der vollständigen Speicherkapazität von mindestens 250 Lade-
            und Entladezyklen.{" "}
            <MethodikCite n={3} citeId={CITE.vzOrientierungswert} note="S. 4" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE überträgt diesen fachlichen Orientierungswert auf die
            nach dem eigenen physikalischen Modell berechneten äquivalenten
            DC-Vollzyklen.
          </MethodikP>
          <MethodikP>
            Der gewählte technische Schwellenwert beträgt:
          </MethodikP>
          <MethodikEquation
            n={3}
            math={tex`\boxed{ n_{\mathrm{Grenze}}=250\ \mathrm{a}^{-1} }`}
          />
          <MethodikP>
            Die Verbindung des Orientierungswerts der Verbraucherzentrale mit
            der DC-bezogenen Zyklenkennzahl nach Weniger sowie die Anwendung auf
            einen mehrjährigen Mittelwert stellen eigene methodische
            Festlegungen von SPEICHERGRENZE dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Wissenschaftliche und methodische Einordnung">
          <MethodikTable
            columns={[
              { key: "c0", header: "Grundlage" },
              { key: "c1", header: "Bedeutung für das Berechnungsverfahren" },
            ]}
            rows={[
              [
                "Wissenschaftliche Grundlage",
                <>Weniger (2013). Definition der jährlichen DC-bezogenen Zyklenzahl. <MethodikCite n={2} citeId={CITE.wenigerEinordnung} note="S. 31, Gl. 4.9" /></>,
              ],
              [
                "Fachlicher Orientierungswert",
                <>Verbraucherzentrale Rheinland-Pfalz (2024). Empfehlung zur guten jährlichen Speicherauslastung. <MethodikCite n={3} citeId={CITE.vzEinordnung} note="S. 4" /></>,
              ],
              [
                "Eigene methodische Festlegung",
                "Anwendung eines Schwellenwerts von 250 äquivalenten DC-Vollzyklen auf die simulierte mittlere jährliche Speicherauslastung unter Berücksichtigung der definierten energetischen Bilanzgrenze.",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikP>
            Der Schwellenwert von 250 DC-Vollzyklen pro Jahr ist keine
            allgemeingültige technische Norm.
          </MethodikP>
          <MethodikP>
            Er beschreibt weder eine physikalische Funktionsgrenze des
            Batteriespeichers noch eine notwendige Voraussetzung für dessen
            Wirtschaftlichkeit.
          </MethodikP>
          <MethodikP>
            Er dient innerhalb von SPEICHERGRENZE als einheitliches technisches
            Auslastungskriterium für den Vergleich unterschiedlicher nutzbarer
            Speicherkapazitäten.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 03 ——— */}
      <MethodikSection kicker="03" title="Kapazitätsabhängige Simulation">
        <MethodikSubSection title="Untersuchte nutzbare Speicherkapazitäten">
          <MethodikP>
            Für die technische Dimensionierung wird eine diskrete Menge
            unterschiedlicher nutzbarer Speicherkapazitäten untersucht.
          </MethodikP>
          <MethodikEquation
            n={4}
            math={tex`\mathcal{C} = \{3,4,5,\ldots,30\}\ \mathrm{kWh}`}
          />
          <MethodikP>
            Die Kapazitätsschrittweite beträgt:
          </MethodikP>
          <MethodikEquation
            n={5}
            math={tex`\Delta C=1\ \mathrm{kWh}`}
          />
          <MethodikP>
            Der untersuchte Kapazitätsbereich umfasst damit 28 unterschiedliche
            Speicherkapazitäten.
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

        <MethodikSubSection title="Festlegung des Untersuchungsbereichs">
          <MethodikP>
            Sowohl der Kapazitätsbereich von 3 bis 30&nbsp;kWh als auch die
            Schrittweite von 1&nbsp;kWh sind eigene methodische Festlegungen von
            SPEICHERGRENZE.
          </MethodikP>
          <MethodikP>
            Der gewählte Untersuchungsbereich begrenzt die reguläre technische
            Dimensionierung auf die innerhalb dieses Bereichs simulierten
            Speicherkapazitäten.
          </MethodikP>
          <MethodikP>
            Aus der unteren und oberen Bereichsgrenze kann keine
            allgemeingültige Aussage über die technische Eignung kleinerer oder
            größerer Batteriespeicher abgeleitet werden.
          </MethodikP>
          <MethodikP>
            Die einheitliche Schrittweite ermöglicht eine reproduzierbare und
            unmittelbar vergleichbare Auswertung der untersuchten Kapazitäten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Zeitaufgelöste Berechnung">
          <MethodikP>
            Für jede untersuchte Speicherkapazität werden die elektrischen
            Energieflüsse anhand des physikalischen Speichermodells berechnet.
          </MethodikP>
          <MethodikP>
            Die Simulation erfolgt für 15 historische Wetterjahre von 2006 bis
            2020.
          </MethodikP>
          <MethodikP>
            Die historischen PV-Erzeugungsdaten basieren auf dem Photovoltaic
            Geographical Information System (PVGIS) der Europäischen Kommission.{" "}
            <MethodikCite n={1} citeId={CITE.pvgisErzeugungsdaten} />
          </MethodikP>
          <MethodikP>
            Die Aufbereitung der Erzeugungsdaten ist im Dokument{" "}
            <DocLink href="/methodik/pv-erzeugung">PV-Erzeugung und
            Wetterdaten</DocLink> beschrieben.
          </MethodikP>
          <MethodikP>
            Jedes Wetterjahr wird unabhängig von den übrigen Wetterjahren
            simuliert. Hierbei werden für jedes Wetterjahr die im physikalischen
            Speichermodell festgelegten Anfangsbedingungen verwendet.
          </MethodikP>
          <MethodikP>
            Die historische Wetterjahresreihe beschreibt unterschiedliche
            meteorologische Bedingungen. Sie bildet keinen fortlaufenden
            Betriebs- oder Alterungsverlauf eines einzelnen Batteriespeichers
            ab.
          </MethodikP>
          <MethodikP>
            Für die Berechnung werden die Jahreszeitreihen auf jeweils 35.040
            Viertelstundenintervalle normiert.
          </MethodikP>
          <MethodikP>
            Die jährliche DC-seitige Entladeenergie ergibt sich aus der Summe
            der entsprechenden Intervallenergien.
          </MethodikP>
          <MethodikEquation
            n={6}
            math={tex`E_{\mathrm{dis,DC},y}(C) = \sum_{i=1}^{35\,040} E_{\mathrm{dis,DC},i,y}(C)`}
          />
          <MethodikP>
            Die mittlere jährliche DC-seitige Entladeenergie beträgt:
          </MethodikP>
          <MethodikEquation
            n={7}
            math={tex`\overline{E_{\mathrm{dis,DC}}}(C) = \frac{1}{15} \sum_{y=2006}^{2020} E_{\mathrm{dis,DC},y}(C)`}
          />
          <MethodikP>
            Die mittlere jährliche energetische Auslastung ergibt sich damit zu:
          </MethodikP>
          <MethodikEquation
            n={8}
            math={tex`\boxed{ n_{\mathrm{DC}}(C) = \frac{1}{15C} \sum_{y=2006}^{2020} E_{\mathrm{dis,DC},y}(C) }`}
          />
          <MethodikP>
            Alle berücksichtigten Wetterjahre gehen mit gleicher Gewichtung in
            die Mittelwertbildung ein.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Bedeutung der mehrjährigen Mittelwertbildung">
          <MethodikP>
            Die jährlich verfügbare PV-Energie und ihre zeitliche Verteilung
            unterscheiden sich zwischen den einzelnen Wetterjahren.
          </MethodikP>
          <MethodikP>
            Hierdurch können sich auch bei unveränderter installierter
            PV-Leistung, Speicherkapazität und Verbrauchskonfiguration
            unterschiedliche jährliche Lade- und Entladeenergiemengen ergeben.
          </MethodikP>
          <MethodikP>
            Die technische Speichergrenze wird deshalb anhand der mittleren
            jährlichen energetischen Auslastung über den gesamten untersuchten
            Wetterzeitraum bestimmt.
          </MethodikP>
          <MethodikP>
            Das Erreichen des festgelegten Schwellenwerts im mehrjährigen Mittel
            bedeutet nicht, dass dieser Schwellenwert in jedem einzelnen
            Wetterjahr erreicht wird.
          </MethodikP>
          <MethodikP>
            Die Mittelwertbildung dient der Bewertung der technischen
            Speicherauslastung unter verschiedenen historischen
            Erzeugungsbedingungen.
          </MethodikP>
          <MethodikP>
            Eine statistische Eintrittswahrscheinlichkeit für zukünftige
            Wetterjahre wird aus dem arithmetischen Mittel nicht abgeleitet.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Umfang der Kapazitätsuntersuchung">
          <MethodikP>
            Für eine einzelne untersuchte Speicherkapazität ergeben sich:
          </MethodikP>
          <MethodikMath
            display
            math={tex`15\cdot35\,040 = 525\,600`}
          />
          <MethodikP>
            Simulationsintervalle.
          </MethodikP>
          <MethodikP>
            Für die vollständige Kapazitätsreihe ergibt sich rechnerisch:
          </MethodikP>
          <MethodikMath
            display
            math={tex`28\cdot15\cdot35\,040 = 14\,716\,800`}
          />
          <MethodikTable
            columns={[
              { key: "c0", header: "Berechnungsgröße" },
              { key: "c1", header: "Umfang" },
            ]}
            rows={[
              [
                "Untersuchte Speicherkapazitäten",
                "28",
              ],
              [
                "Historische Wetterjahre",
                "15",
              ],
              [
                "Kapazitäts- und Wetterjahrkombinationen",
                "420",
              ],
              [
                "Intervalle je Wetterjahr",
                "35.040",
              ],
              [
                "Intervalle je Speicherkapazität",
                "525.600",
              ],
              [
                "Intervalle je vollständiger Kapazitätsreihe",
                "14.716.800",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikP>
            Dieser Umfang beschreibt eine reguläre vollständige Kapazitätsreihe
            mit 28 Speicherkapazitäten.
          </MethodikP>
          <MethodikP>
            Das Referenzszenario ohne Batteriespeicher und gegebenenfalls
            erforderliche zusätzliche Simulationsdurchläufe werden hierbei nicht
            mitgezählt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Einheitliche Modellbedingungen">
          <MethodikP>
            Der technische Auslastungsvergleich erfolgt unter einheitlichen
            Modellbedingungen.
          </MethodikP>
          <MethodikP>
            Die für die technische Speichergrenze maßgebliche Kapazitätsreihe
            wird stets ohne zusätzliche Notstromreserve berechnet.
          </MethodikP>
          <MethodikP>
            Dadurch wird verhindert, dass eine für die reguläre energetische
            Nutzung gesperrte Kapazität unmittelbar in die Bestimmung der
            technischen Speichergrenze einfließt.
          </MethodikP>
          <MethodikP>
            Bei einer gewählten Notstromreserve wird die technische
            Speichergrenze anhand einer zusätzlichen Kapazitätsreihe ohne
            Notstromreserve bestimmt.
          </MethodikP>
          <MethodikP>
            Die Berücksichtigung der Notstromreserve bei der empfohlenen
            nutzbaren Anfangskapazität wird gesondert behandelt.
          </MethodikP>
          <MethodikCapacitySweepFlow
            label="Abbildung 1 – Ablauf der kapazitätsabhängigen energetischen Untersuchung zur Bestimmung der technischen Speichergrenze."
            caption="Eigene Darstellung der Berechnungsmethodik."
            weatherYears={DEFAULT_MULTI_YEAR_YEARS}
            timeStepMinutes={TIME_STEP_MINUTES_15}
            capacitiesKwh={DEFAULT_MULTI_YEAR_BATTERY_SIZES_KWH}
            thresholdCycles={DC_FULL_CYCLES_PER_YEAR_MINIMUM}
          />
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— 04 ——— */}
      <MethodikSection kicker="04" title="Technische Speichergrenze C250">
        <MethodikSubSection title="Mathematische Definition">
          <MethodikP>
            Für jede untersuchte Speicherkapazität{" "}
            <MethodikMath math={tex`C`} /> wird die mittlere jährliche Anzahl
            äquivalenter DC-Vollzyklen berechnet.
          </MethodikP>
          <MethodikP>
            Anschließend wird bestimmt, welche Kapazitäten den festgelegten
            technischen Schwellenwert erreichen oder überschreiten.
          </MethodikP>
          <MethodikP>
            Die Menge der qualifizierenden Speicherkapazitäten lautet:
          </MethodikP>
          <MethodikEquation
            n={9}
            math={tex`\mathcal{C}_{250} = \left\{ C\in\mathcal{C} \mid n_{\mathrm{DC}}(C)\geq250\ \mathrm{a}^{-1} \right\}`}
          />
          <MethodikP>
            Sofern diese Menge nicht leer ist, ergibt sich die technische
            Speichergrenze aus ihrer größten enthaltenen Kapazität.
          </MethodikP>
          <MethodikEquation
            n={10}
            math={tex`\boxed{ C_{\mathrm{tech}} = \max(\mathcal{C}_{250}) }`}
          />
          <MethodikP>
            Die technische Speichergrenze bezeichnet somit die größte
            untersuchte nutzbare Speicherkapazität, welche das festgelegte
            technische Auslastungskriterium ohne zusätzliche Notstromreserve
            erfüllt.
          </MethodikP>
          <MethodikP>
            Eine Zyklenzahl von genau 250 äquivalenten DC-Vollzyklen pro Jahr
            erfüllt das Kriterium ebenfalls.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Rechenbeispiel">
          <MethodikP>
            Zur Erläuterung der mathematischen Definition wird ein vereinfachter
            Ausschnitt einer hypothetischen Kapazitätsreihe betrachtet.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "c0", header: "Nutzbare Speicherkapazität" },
              { key: "c1", header: "Äquivalente DC-Vollzyklen pro Jahr", numeric: true },
              { key: "c2", header: "Kriterium erfüllt" },
            ]}
            rows={[
              [
                "6 kWh",
                "280",
                "Ja",
              ],
              [
                "7 kWh",
                "263",
                "Ja",
              ],
              [
                "8 kWh",
                "248",
                "Nein",
              ],
              [
                "9 kWh",
                "230",
                "Nein",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikP>
            Unter der zusätzlichen Voraussetzung, dass keine größere untersuchte
            Kapazität das Kriterium erfüllt, ergibt sich:
          </MethodikP>
          <MethodikMath
            display
            math={tex`\boxed{C_{\mathrm{tech}}=7\ \mathrm{kWh}}`}
          />
          <MethodikP>
            Die dargestellten Zyklenzahlen sind frei gewählte Beispielwerte zur
            Erläuterung des Auswahlverfahrens.
          </MethodikP>
          <MethodikP>
            Sie stammen nicht aus einer konkreten Haushaltssimulation.
          </MethodikP>
          <MethodikLimitSelectionFigure
            label="Abbildung 2 – Beispielhafte Auswahl der größten untersuchten Speicherkapazität, die das technische Auslastungskriterium erfüllt."
            caption="Schematisches Rechenbeispiel mit frei gewählten Werten."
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
            Aufgrund der diskreten Schrittweite können bereits geringe
            Änderungen der berechneten Zyklenzahl in unmittelbarer Nähe des
            Schwellenwerts zu einer Änderung der ausgewiesenen technischen
            Speichergrenze um eine Kapazitätsstufe führen.
          </MethodikP>
          <MethodikP>
            Eine interpolierte Vergleichsgröße wurde im Rahmen der eigenen
            Sensitivitätsanalyse zur Untersuchung des Einflusses der
            Kapazitätsschrittweite verwendet.
          </MethodikP>
          <MethodikP>
            Siehe <DocLink href={speichermodellSection("14")}>Physikalisches
            Speichermodell, Abschnitt 14 – Sensitivitätsanalyse</DocLink>.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Behandlung nichtmonotoner Verläufe">
          <MethodikP>
            Für die mathematische Bestimmung der technischen Speichergrenze ist
            kein streng monoton fallender Verlauf der Zyklenkennzahl
            erforderlich.
          </MethodikP>
          <MethodikP>
            Das Auswahlverfahren berücksichtigt sämtliche untersuchten
            Speicherkapazitäten und bestimmt den größten Wert, welcher das
            Auslastungskriterium erfüllt.
          </MethodikP>
          <MethodikP>
            Auch bei mehreren voneinander getrennten Bereichen qualifizierender
            Speicherkapazitäten gilt diese mathematische Definition.
          </MethodikP>
          <MethodikP>
            Die Auswahl ist damit unabhängig davon, ob die Zyklenkennzahl über
            den gesamten untersuchten Kapazitätsbereich monoton verläuft.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Eigene numerische Untersuchung des Zyklenverlaufs">
          <MethodikP>
            Im Rahmen einer erweiterten numerischen Untersuchung wurde der
            kapazitätsabhängige Verlauf der äquivalenten DC-Vollzyklen für 96
            unterschiedliche Anlagen- und Verbrauchskonfigurationen untersucht.
          </MethodikP>
          <MethodikP>
            Die Untersuchung wurde mit dem Batteriemodell 1.3.1 unter Verwendung
            von 15 historischen Wetterjahren und ohne zusätzliche
            Notstromreserve durchgeführt.
          </MethodikP>
          <MethodikP>
            Der untersuchte Kapazitätsbereich umfasste sämtliche 28 regulären
            Speicherkapazitäten von 3 bis 30&nbsp;kWh.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "c0", header: "Untersuchungsgröße" },
              { key: "c1", header: "Ergebnis" },
            ]}
            rows={[
              [
                "Untersuchte Systemkonfigurationen",
                "96",
              ],
              [
                "Speicherkapazitäten je Konfiguration",
                "28",
              ],
              [
                "Historische Wetterjahre",
                "15",
              ],
              [
                "Jahressimulationen",
                "40.320",
              ],
              [
                "Simulationsintervalle",
                "1.412.812.800",
              ],
              [
                "Vergleiche benachbarter mittlerer Zyklenwerte",
                "2.592",
              ],
              [
                "Streng monoton fallende mittlere Zyklenverläufe",
                "96 von 96",
              ],
              [
                "Identische benachbarte Zyklenwerte",
                "0",
              ],
              [
                "Ansteigende benachbarte Zyklenwerte",
                "0",
              ],
              [
                "Mehrfache Schwellenwertdurchgänge",
                "0",
              ],
              [
                "Konfigurationen ohne qualifizierende Kapazität",
                "2",
              ],
              [
                "Konfigurationen mit qualifizierenden 30 kWh",
                "0",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikP>
            In sämtlichen 96 untersuchten Konfigurationen nahm die mittlere
            jährliche Anzahl äquivalenter DC-Vollzyklen mit zunehmender
            nutzbarer Speicherkapazität streng monoton ab.
          </MethodikP>
          <MethodikP>
            Die Auswertung erfolgte anhand der ungerundeten
            Berechnungsergebnisse.
          </MethodikP>
          <MethodikP>
            Auch die getrennte Betrachtung der insgesamt 1.440 konfigurations-
            und wetterjahresspezifischen Zyklenverläufe ergab innerhalb des
            untersuchten Kapazitätsbereichs ausschließlich streng monoton
            fallende Verläufe.
          </MethodikP>
          <MethodikCycleCurvesFigure
            study={C250_CURVES}
            label="Abbildung 3 – Kapazitätsabhängiger Verlauf der mittleren jährlichen äquivalenten DC-Vollzyklen für 96 untersuchte Systemkonfigurationen im Kapazitätsbereich von 3 bis 30 kWh."
            caption="Eigene numerische Untersuchung, PVNAVIGATOR_ (2027). Batteriemodell 1.3.1, 15 historische Wetterjahre, ohne zusätzliche Notstromreserve."
          />
        </MethodikSubSection>

        <MethodikSubSection title="Aussagegrenzen der Untersuchung">
          <MethodikP>
            Die Ergebnisse beziehen sich auf die untersuchte
            Konfigurationsmatrix unter den festgelegten Modellbedingungen.
          </MethodikP>
          <MethodikP>
            Die Untersuchung verwendet einen Standort im Raum München, eine
            südlich ausgerichtete PV-Anlage mit 35° Neigung sowie definierte
            Haushalts-, Wärmepumpen- und Elektrofahrzeugprofile.
          </MethodikP>
          <MethodikP>
            Die PV-Erzeugungszeitreihen der unterschiedlichen installierten
            Anlagenleistungen wurden durch lineare Skalierung einer gemeinsamen
            PV-Referenzzeitreihe erzeugt.
          </MethodikP>
          <MethodikP>
            Eine allgemeingültige mathematische Monotoniegarantie für beliebige
            Standorte, Anlagenausrichtungen, Lastprofile, Betriebsstrategien
            oder abweichende Speichermodelle lässt sich aus diesen Ergebnissen
            nicht ableiten.
          </MethodikP>
          <MethodikP>
            Die Untersuchung dient der numerischen Überprüfung des
            Modellverhaltens. Eine experimentelle Validierung anhand gemessener
            realer Batteriesysteme ist damit nicht verbunden.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Schwankungen zwischen einzelnen Wetterjahren">
          <MethodikP>
            Für 94 der 96 untersuchten Konfigurationen konnte innerhalb des
            betrachteten Kapazitätsbereichs eine technische Speichergrenze
            bestimmt werden.
          </MethodikP>
          <MethodikP>
            Für diese Konfigurationen wurde zusätzlich untersucht, in welchem
            Umfang die einzelnen wetterjahresspezifischen Zyklenzahlen vom
            festgelegten Schwellenwert abweichen.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "c0", header: "Untersuchungsergebnis" },
              { key: "c1", header: "Anzahl" },
            ]}
            rows={[
              [
                "Konfigurationen mit bestimmter technischer Speichergrenze",
                "94",
              ],
              [
                "Konfigurationen mit mindestens 250 Vollzyklen in sämtlichen Wetterjahren",
                "22",
              ],
              [
                "Konfigurationen mit mindestens einem Wetterjahr unterhalb des Schwellenwerts",
                "72",
              ],
              [
                "Ausgewertete einzelne Jahreswerte",
                "1.410",
              ],
              [
                "Jahreswerte unterhalb von 250 Vollzyklen",
                "260",
              ],
              [
                "Anteil der Jahreswerte unterhalb des Schwellenwerts",
                "18,4 %",
              ],
            ]}
            rowHeaders
            fitNarrow
          />
          <MethodikP>
            Bei zwei der untersuchten Konfigurationen lagen acht der jeweils 15
            einzelnen Jahreswerte unterhalb des Schwellenwerts, obwohl das
            arithmetische Mittel das Auslastungskriterium erfüllte.
          </MethodikP>
          <MethodikP>
            Die entsprechenden Mittelwerte betrugen 250,05 beziehungsweise
            250,82 äquivalente DC-Vollzyklen pro Jahr.
          </MethodikP>
          <MethodikInterannualFigure
            study={C250_INTERANNUAL}
            label="Abbildung 4 – Wetterjahresabhängige Schwankungen der äquivalenten DC-Vollzyklen an der technischen Speichergrenze von 15 kWh für die untersuchte Systemkonfiguration G96."
            caption={
              <>
                Eigene numerische Untersuchung, PVNAVIGATOR_ (2027). Historische
                Wetterjahre 2006–2020. Die einzelnen Wetterjahre werden unabhängig
                simuliert.
              </>
            }
          />
          <MethodikP>
            Die Ergebnisse verdeutlichen den Unterschied zwischen einer
            mehrjährigen mittleren Speicherauslastung und der energetischen
            Auslastung eines einzelnen Betriebsjahres.
          </MethodikP>
          <MethodikP>
            Die angegebenen Häufigkeiten beschreiben ausschließlich die
            untersuchte Konfigurationsmatrix. Sie stellen keine prognostizierten
            Eintrittswahrscheinlichkeiten für zukünftige Betriebsjahre dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Sonderfälle innerhalb des Untersuchungsbereichs">
          <MethodikKickerHeading title="Keine Speicherkapazität erfüllt das Kriterium" />
          <MethodikP>
            Ist die Menge der qualifizierenden Speicherkapazitäten leer,
          </MethodikP>
          <MethodikMath
            display
            math={tex`\mathcal{C}_{250}=\varnothing,`}
          />
          <MethodikP>
            wird keine technische Speichergrenze auf Grundlage des
            C250-Kriteriums ausgewiesen.
          </MethodikP>
          <MethodikP>
            Eine technisch nicht ermittelte Speichergrenze bedeutet nicht
            zwangsläufig, dass ein Batteriespeicher unter den jeweiligen
            Bedingungen grundsätzlich ungeeignet ist.
          </MethodikP>
          <MethodikP>
            Insbesondere werden Kapazitäten unterhalb von 3&nbsp;kWh durch die
            reguläre Kapazitätsreihe nicht untersucht.
          </MethodikP>
          <MethodikKickerHeading title="Die obere Kapazitätsgrenze erfüllt das Kriterium" />
          <MethodikP>
            Erfüllt die Kapazität von 30&nbsp;kWh das Auslastungskriterium,
            befindet sich die ermittelte technische Speichergrenze am oberen
            Rand des untersuchten Kapazitätsbereichs.
          </MethodikP>
          <MethodikP>
            Hieraus kann nicht abgeleitet werden, dass größere
            Speicherkapazitäten das Kriterium nicht ebenfalls erfüllen würden.
          </MethodikP>
          <MethodikKickerHeading title="Genaues Erreichen des Schwellenwerts" />
          <MethodikP>
            Eine untersuchte Speicherkapazität mit genau 250 äquivalenten
            DC-Vollzyklen pro Jahr gehört zur Menge der qualifizierenden
            Speicherkapazitäten.
          </MethodikP>
          <MethodikP>
            Die Beurteilung erfolgt anhand der ungerundeten Berechnungswerte.
          </MethodikP>
          <MethodikKickerHeading title="Unvollständige Berechnungsgrundlage" />
          <MethodikP>
            Liegen die für die Bestimmung der technischen Speichergrenze
            erforderlichen Entladeenergien nicht vollständig vor, ist eine
            vollständige Bewertung der Kapazitätsreihe nicht möglich.
          </MethodikP>
          <MethodikP>
            Dieser Fall wird von einer vollständig berechneten Kapazitätsreihe
            unterschieden, in der keine untersuchte Speicherkapazität das
            Auslastungskriterium erfüllt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Abgrenzung gegenüber der empfohlenen Anfangskapazität">
          <MethodikP>
            Die technische Speichergrenze beschreibt die anhand des
            C250-Kriteriums bewertete nutzbare Speicherkapazität für die
            reguläre energetische Speichernutzung.
          </MethodikP>
          <MethodikP>
            Sie ist von der empfohlenen nutzbaren Anfangskapazität zu
            unterscheiden.
          </MethodikP>
          <MethodikP>
            Bei der Bestimmung der empfohlenen Anfangskapazität werden
            zusätzlich die gewählte Notstromreserve sowie eine planerisch
            angenommene langfristige Verringerung der nutzbaren
            Speicherkapazität berücksichtigt.
          </MethodikP>
          <MethodikP>
            Die technische Speichergrenze bildet hierfür die energetische
            Berechnungsgrundlage.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      {/* ——— Quellen ——— */}
      <MethodikSection title="Wissenschaftliche Quellen">
        <MethodikBibliography
          sources={DIMENSIONIERUNG_SOURCES}
          backlinks={DIMENSIONIERUNG_BACKLINKS}
        />
        <MethodikSubSection title="Eigene numerische Untersuchungen">
          <div className="max-w-reading space-y-1.5 text-sm leading-relaxed text-ink-secondary">
            <p className="font-semibold text-ink">
              PVNAVIGATOR_ (2027) – Erweiterte numerische Untersuchung der
              technischen Speichergrenze C250.
            </p>
            <p>
              Batteriemodell 1.3.1, physikalisches Berechnungsschema 1.2.0 zum
              Zeitpunkt der ursprünglichen Untersuchung. Erneute numerische
              Überprüfung nach der Weiterentwicklung des Berechnungsschemas.
            </p>
            <p>
              96 Anlagen- und Verbrauchskonfigurationen, 28 Speicherkapazitäten,
              15 historische Wetterjahre und 40.320 Jahressimulationen.
            </p>
            <p>Einordnung: Eigene numerische Modelluntersuchung.</p>
            <p>
              Verwendung: Untersuchung der Monotonie, der Schwellenwertdurchgänge
              und der wetterjahresabhängigen Schwankungen der energetischen
              Speicherauslastung.
            </p>
          </div>
        </MethodikSubSection>
      </MethodikSection>
    </MethodikArticle>
  );
}
