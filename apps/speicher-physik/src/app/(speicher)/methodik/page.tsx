import type { Metadata } from "next";
import Link from "next/link";

import { MethodikComputeVolumeDemo } from "@/components/methodik/MethodikComputeVolumeDemo";
import { MethodikDocCard } from "@/components/methodik/MethodikDocCard";
import { MethodikFormula } from "@/components/methodik/MethodikFormula";
import { MethodikLimitFigure } from "@/components/methodik/MethodikLimitFigure";
import { MethodikPageFrame } from "@/components/methodik/MethodikPageFrame";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikSteps } from "@/components/methodik/MethodikSteps";
import { MethodikToc } from "@/components/methodik/MethodikToc";
import { METHODIK_ARTICLES } from "@/lib/methodik/catalog";
import {
  METHODIK_LANDING_TOC,
  METHODIK_STEPS,
  type MethodikStepNumber,
} from "@/lib/methodik/landing";

export const metadata: Metadata = {
  title: "Methodik | SPEICHERGRENZE",
  description:
    "Wie SPEICHERGRENZE rechnet: physikalische Speichersimulation, Wetterjahre, Lastprofile und technische Speichergrenze.",
};

function stepKicker(step: MethodikStepNumber): string {
  const entry = METHODIK_STEPS.find((candidate) => candidate.step === step);
  return entry ? `Schritt ${step} · ${entry.title}` : `Schritt ${step}`;
}

export default function MethodikIndexPage() {
  const sections = (
    <>
      <MethodikSection
        title="Historische Wetterdaten statt eines pauschalen Jahresertrags"
        kicker={stepKicker(1)}
      >
        <MethodikP>
          Die Stromerzeugung einer Photovoltaikanlage verändert sich im
          Tagesverlauf, zwischen den Jahreszeiten und von Jahr zu Jahr.
        </MethodikP>
        <MethodikP>
          Ein einzelnes Wetterjahr kann deshalb ein zu günstiges oder zu
          ungünstiges Bild der tatsächlichen Speicherauslastung vermitteln.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE verwendet 15 historische Wetterjahre aus dem Zeitraum
          2006 bis 2020.
        </MethodikP>
        <MethodikP>
          Die PV-Erzeugung wird standortbezogen über das Photovoltaic
          Geographical Information System (PVGIS) der Europäischen Kommission
          modelliert.
        </MethodikP>
        <MethodikP>
          Dabei werden die Leistung, Ausrichtung und Neigung der angegebenen
          Dachflächen berücksichtigt. Anlagen mit unterschiedlichen
          Dachausrichtungen werden entsprechend ihrer jeweiligen
          Erzeugungsprofile berechnet.
        </MethodikP>
        <MethodikP>
          Die Ergebnisse beruhen somit nicht auf einem einzigen angenommenen
          Jahresertrag, sondern auf zeitlich aufgelösten Erzeugungsreihen aus
          unterschiedlichen historischen Wetterjahren.
        </MethodikP>
        <MethodikP>
          Diese Wetterjahre dienen der energetischen Bewertung. Sie stellen
          weder eine Wetterprognose noch einen Alterungsverlauf des
          Batteriespeichers dar.
        </MethodikP>
        <MethodikP>
          Die wissenschaftliche Datengrundlage, zeitliche Aufbereitung und
          Verwendung der PV-Erzeugungszeitreihen sind im Dokument{" "}
          <Link
            href="/methodik/pv-erzeugung"
            className="font-semibold text-accent underline underline-offset-4"
          >
            PV-Erzeugung und Wetterdaten
          </Link>{" "}
          beschrieben.
        </MethodikP>
      </MethodikSection>

      <MethodikSection
        title="Haushaltsverbrauch, Wärmepumpe und Elektroauto"
        kicker={stepKicker(1)}
      >
        <MethodikP>
          Unterschiedliche elektrische Verbraucher besitzen unterschiedliche
          zeitliche Lastverläufe.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE behandelt den Haushaltsstrom, die Wärmepumpe und das
          Elektroauto deshalb als separate Bestandteile des Gesamtverbrauchs.
        </MethodikP>

        <MethodikSubSection title="Haushaltsstrom">
          <MethodikP>
            Der angegebene jährliche Haushaltsverbrauch wird anhand des
            BDEW-Standardlastprofils H25 zeitlich verteilt.
          </MethodikP>
          <MethodikP>
            Die saisonale Dynamisierung berücksichtigt jahreszeitliche
            Unterschiede, während der angegebene Jahresverbrauch unverändert
            bleibt.
          </MethodikP>
          <MethodikP>
            Das Standardlastprofil ist keine individuelle Verbrauchsmessung des
            untersuchten Haushalts.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Wärmepumpe">
          <MethodikP>
            Wärmepumpen verändern insbesondere den jahreszeitlichen Strombedarf
            eines Gebäudes.
          </MethodikP>
          <MethodikP>
            Während der Heizperiode kann ein hoher elektrischer Energiebedarf auf
            vergleichsweise geringe PV-Erträge treffen.
          </MethodikP>
          <MethodikP>
            Die zeitliche Modellierung der Wärmepumpe ermöglicht es, diesen
            Zusammenhang bei der Bewertung unterschiedlicher Speichergrößen zu
            berücksichtigen.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Elektroauto">
          <MethodikP>
            Ein Elektroauto wird nicht als gleichmäßig verteilter zusätzlicher
            Jahresverbrauch behandelt.
          </MethodikP>
          <MethodikP>
            Das Ladeprofil berücksichtigt die angegebene Fahrleistung, den
            Energiebedarf des Fahrzeugs, die nutzbare Fahrzeugbatteriekapazität,
            die verfügbaren Anschlusszeiten und gegebenenfalls das Laden am
            Arbeitsplatz.
          </MethodikP>
          <MethodikP>
            Für die Speicherbewertung ist nicht nur entscheidend, wie viel
            Energie das Fahrzeug benötigt, sondern auch, wann es geladen werden
            kann.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection
        title="Simulation in 15-Minuten-Schritten"
        kicker={stepKicker(2)}
      >
        <MethodikP>
          Ein Jahresverbrauch von beispielsweise 4.500 kWh sagt zunächst nichts
          darüber aus, zu welchen Zeitpunkten diese Energie benötigt wird.
        </MethodikP>
        <MethodikP>
          Für einen Batteriespeicher ist dieser zeitliche Zusammenhang jedoch
          entscheidend.
        </MethodikP>
        <MethodikP>
          Wird Strom erzeugt, während im Haushalt kein entsprechender Bedarf
          besteht, kann ein Überschuss entstehen. Wird später mehr Strom
          benötigt, als die PV-Anlage bereitstellt, kann der Batteriespeicher
          einen Teil dieses Bedarfs decken.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE berechnet diese Energieflüsse in 15-Minuten-Schritten.
        </MethodikP>
        <MethodikP>
          Ein Modelljahr besteht aus 35.040 Zeitintervallen. Für 15 Wetterjahre
          ergeben sich damit 525.600 Zeitintervalle je untersuchtem
          Speicherszenario.
        </MethodikP>
        <MethodikP>
          Die stündlichen Erzeugungswerte von PVGIS werden energieerhaltend auf
          Viertelstunden verteilt. Dadurch entstehen keine zusätzlichen
          meteorologischen Messinformationen.
        </MethodikP>
        <MethodikP>
          Die höhere zeitliche Auflösung dient der gemeinsamen Simulation von
          Erzeugung, Verbrauch und Speicherbetrieb.
        </MethodikP>
      </MethodikSection>

      <MethodikSection
        title="Physikalische Simulation des Batteriespeichers"
        kicker={stepKicker(2)}
      >
        <MethodikP>
          Der Batteriespeicher wird nicht als idealer Energiespeicher mit
          unbegrenzter Lade- und Entladeleistung betrachtet.
        </MethodikP>
        <MethodikP>Das Modell berücksichtigt unter anderem:</MethodikP>
        <MethodikList
          items={[
            "den zeitabhängigen Ladezustand (State of Charge, SOC),",
            "die nutzbare Speicherkapazität,",
            "die Lade- und Entladeleistung,",
            "die modellierten Umwandlungsverluste,",
            "die Selbstentladung,",
            "den Eigenbedarf des Speichersystems,",
            "eine optional konfigurierte Notstromreserve.",
          ]}
        />
        <MethodikP>
          Die Energieflüsse werden für jedes Zeitintervall fortgeschrieben. Der
          Ladezustand eines Zeitintervalls beeinflusst damit die verfügbaren
          Möglichkeiten im folgenden Intervall.
        </MethodikP>
        <MethodikP>
          Auf diese Weise wird die Nutzung des Batteriespeichers über das gesamte
          Modelljahr abgebildet.
        </MethodikP>
      </MethodikSection>

      <MethodikSection
        title="PV-Überschussladen mit Bedarfsabsicherung"
        kicker={stepKicker(2)}
      >
        <MethodikP>
          Bei einer PV-optimierten Ladestrategie beeinflussen sich der Heimspeicher
          und die Fahrzeugladung gegenseitig.
        </MethodikP>
        <MethodikP>
          Ein größerer Heimspeicher kann einen anderen zeitlichen Verlauf des
          verbleibenden PV-Überschusses verursachen als ein kleinerer
          Heimspeicher.
        </MethodikP>
        <MethodikP>
          Deshalb kann das Ladeprofil des Elektroautos in diesem Betriebsmodus
          nicht unabhängig von der untersuchten Heimspeichergröße berechnet
          werden.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE berechnet die Fahrzeugladung für jedes Speicherszenario
          und jedes Wetterjahr erneut.
        </MethodikP>
        <MethodikP>
          Die modellierte Ladestrategie berücksichtigt den verfügbaren
          PV-Überschuss, den Ladezustand der Fahrzeugbatterie, die
          Anschlusszeiten und die gewählte Phasenkonfiguration der Wallbox.
        </MethodikP>
        <MethodikP>
          Falls die verfügbare Solarenergie nicht ausreicht, wird die notwendige
          Netzladung zur Deckung des modellierten Fahrenergiebedarfs
          berücksichtigt, soweit die Anschlusszeiten und Ladegrenzen dies
          ermöglichen.
        </MethodikP>
        <MethodikP>
          Die Priorisierung des Heimspeichers vor dem Elektroauto ist eine
          definierte Modellannahme. Andere reale Energiemanagementsysteme können
          eine abweichende Priorisierung verwenden.
        </MethodikP>
        <MethodikP>
          Die Simulation beschreibt eine modellierte Ladestrategie und keine
          garantierte Arbeitsweise eines konkreten Wallbox- oder
          Energiemanagementsystems.
        </MethodikP>
      </MethodikSection>

      <MethodikSection
        title="Vergleich unterschiedlicher Speichergrößen"
        kicker={stepKicker(3)}
      >
        <MethodikP>
          Eine größere Batterie kann grundsätzlich mehr Energie aufnehmen. Daraus
          folgt jedoch nicht automatisch, dass eine größere Batterie für die
          jeweilige Photovoltaikanlage sinnvoller ist.
        </MethodikP>
        <MethodikP>
          Mit zunehmender Speicherkapazität kann der zusätzliche energetische
          Nutzen abnehmen. Gleichzeitig kann ein größerer Speicher seltener
          vollständig genutzt werden.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE untersucht 28 nutzbare Speicherkapazitäten zwischen 3 und
          30 kWh in Schritten von jeweils 1 kWh.
        </MethodikP>
        <MethodikP>
          Zusätzlich wird ein Referenzszenario ohne Batteriespeicher berechnet.
        </MethodikP>
        <MethodikP>
          Damit stehen insgesamt 29 Speicherszenarien zur Verfügung.
        </MethodikP>
        <MethodikP>
          Für jede untersuchte Kapazität werden die Energieflüsse über alle 15
          Wetterjahre simuliert und ausgewertet.
        </MethodikP>
        <MethodikP>
          Auf dieser Grundlage lassen sich unter anderem folgende Fragen
          beantworten:
        </MethodikP>
        <MethodikList
          items={[
            "Wie verändert sich der Eigenverbrauch mit zunehmender Speicherkapazität?",
            "Wie stark sinkt der Strombezug aus dem öffentlichen Netz?",
            "Wie häufig wird die verfügbare Speicherkapazität tatsächlich genutzt?",
            "Ab welcher Kapazität nimmt der zusätzliche energetische Nutzen deutlich ab?",
          ]}
        />
      </MethodikSection>

      <MethodikSection
        title="Technische Speichergrenze und empfohlene Anfangskapazität"
        kicker={stepKicker(4)}
      >
        <MethodikP>
          SPEICHERGRENZE unterscheidet zwischen der technischen Speichergrenze und
          der empfohlenen Anfangskapazität.
        </MethodikP>
        <MethodikP>
          Die technische Speichergrenze beschreibt die größte untersuchte
          nutzbare Kapazität, welche das gewählte Auslastungskriterium erfüllt.
        </MethodikP>
        <MethodikP>
          Als Orientierung werden mindestens 250 äquivalente DC-Vollzyklen pro
          Jahr im Mittel der untersuchten Wetterjahre verwendet.
        </MethodikP>
        <MethodikP>
          Diese Grenze ist weder eine gesetzliche Vorgabe noch eine
          allgemeingültige physikalische Obergrenze.
        </MethodikP>
        <MethodikP>
          Die empfohlene Anfangskapazität berücksichtigt zusätzlich eine
          planerische Annahme zur langfristig verbleibenden nutzbaren Kapazität
          des Batteriespeichers.
        </MethodikP>
        <MethodikP>
          Diese Annahme dient der Dimensionierung und ersetzt keine individuelle
          Alterungsprognose oder Herstellergarantie.
        </MethodikP>
        <MethodikP>
          Die Notstromreserve ist ein zusätzlicher Kapazitätsbedarf, der nicht
          zur täglichen Eigenverbrauchsoptimierung vorgesehen ist. Die
          technische Speichergrenze wird deshalb unabhängig von der gewählten
          Notstromreserve bestimmt.
        </MethodikP>
        <MethodikP>
          Ist eine Notstromreserve gewählt, wird sie zur technischen
          Speichergrenze addiert. Die empfohlene Anfangskapazität ist dann so
          bemessen, dass nach der planerischen Alterungsannahme die technische
          Speichergrenze und die Reserve gemeinsam noch nutzbar bleiben. Diese
          Aufteilung ist die Planungsmethodik von SPEICHERGRENZE; die Formel
          steht in der Technischen Referenz.
        </MethodikP>
        <MethodikP>
          Die Energiekennzahlen werden für die empfohlene Anfangskapazität mit
          der gewählten Reserve simuliert. Da die Reserve im regulären Betrieb
          nicht entladen wird, erreicht dieser Speicher in der Regel weniger
          als 250 äquivalente DC-Vollzyklen pro Jahr.
        </MethodikP>
        <MethodikP>
          Die tatsächlich verfügbare Notstromenergie hängt unter anderem vom
          Ladezustand und von den Eigenschaften des Speichersystems ab. Eine
          Notstrom- oder Ersatzstromfunktion wird in dieser Simulation nicht
          geprüft.
        </MethodikP>
        <MethodikP>
          Beide Werte werden getrennt ausgewiesen, damit die Herleitung der
          Speicherempfehlung nachvollziehbar bleibt.
        </MethodikP>
      </MethodikSection>

      <MethodikSection
        title="Robustheitsanalyse mit realen Haushaltsprofilen"
        kicker={stepKicker(5)}
      >
        <MethodikP>
          Ein standardisiertes Haushaltslastprofil kann das tatsächliche
          Verbrauchsverhalten eines einzelnen Haushalts nur näherungsweise
          beschreiben.
        </MethodikP>
        <MethodikP>
          Zwei Haushalte mit identischem Jahresverbrauch können unterschiedliche
          Ergebnisse erzielen, wenn sich ihre Verbrauchszeiten unterscheiden.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE überprüft deshalb zusätzlich, wie sich die technische
          Speichergrenze unter Verwendung unterschiedlicher gemessener
          Haushaltslastprofile verändert.
        </MethodikP>
        <MethodikP>
          Hierfür werden 27 ausgewählte Referenzhaushalte aus dem
          wissenschaftlich veröffentlichten WPuQ-Datensatz verwendet.
        </MethodikP>
        <MethodikP>
          Die Robustheitsanalyse dient nicht dazu, das zukünftige
          Verbrauchsverhalten eines konkreten Haushalts vorherzusagen.
        </MethodikP>
        <MethodikP>
          Sie untersucht vielmehr die Empfindlichkeit des Berechnungsergebnisses
          gegenüber unterschiedlichen zeitlichen Verbrauchsverläufen.
        </MethodikP>
        <MethodikP>
          Für Wasser/Wasser-Wärmepumpen wird eine zusätzliche Untersuchung anhand
          von 24 Referenzprofilen durchgeführt.
        </MethodikP>
        <MethodikP>
          Die Ergebnisse der Hauptberechnung und der Robustheitsanalyse werden
          getrennt ausgewiesen.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Umfang einer Berechnung">
        <MethodikP>
          Je nach Anlagenkonfiguration umfasst eine Berechnung mehrere tausend
          Jahressimulationen.
        </MethodikP>
        <MethodikP>
          Im Betriebsmodus PV-Überschussladen mit Bedarfsabsicherung wird die
          Fahrzeugladung für 29 Speicherszenarien, 15 historische Wetterjahre und
          die jeweils untersuchten Lastprofile berechnet.
        </MethodikP>
        <MethodikP>
          Unter Einbeziehung der Hauptberechnung und der 27 Referenzhaushalte
          ergeben sich:
        </MethodikP>
        <MethodikFormula>
          29 Speicherszenarien × 15 Wetterjahre × 28 Lastprofile = 12.180
          Jahresvarianten
        </MethodikFormula>
        <MethodikP>
          Bei 35.040 Zeitintervallen pro Modelljahr entspricht dies:
        </MethodikP>
        <MethodikFormula>
          426.787.200 Zeitintervallen je vollständigem Durchlauf aller
          Jahresvarianten.
        </MethodikFormula>

        <MethodikComputeVolumeDemo />
        <p className="max-w-reading text-xs leading-relaxed text-ink-muted">
          Rechenbeispiel für PV-Überschussladen mit Bedarfsabsicherung.
          Dargestellt ist die Anzahl der Zeitintervalle bei jeweils einem
          Durchlauf aller Jahresvarianten. Zusätzliche Solver-Iterationen sind
          nicht enthalten.
        </p>

        <MethodikP>
          Zusätzliche Iterationen zur Berechnung der Fahrzeugladung sowie weitere
          Referenzprofile können den tatsächlichen Rechenaufwand erhöhen.
        </MethodikP>
        <MethodikP>
          Die Berechnungstiefe dient dazu, zeitliche Wechselwirkungen zwischen
          Stromerzeugung, Verbrauch und Speicherbetrieb zu berücksichtigen.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Transparenz und Grenzen des Modells">
        <MethodikP>
          SPEICHERGRENZE ist ein technisches Analysewerkzeug zur energetischen
          Bewertung von Batteriespeichern.
        </MethodikP>
        <MethodikP>
          Die Qualität der Ergebnisse hängt von den eingegebenen Daten, den
          verwendeten Referenzprofilen und den Modellannahmen ab.
        </MethodikP>
        <MethodikP>
          Eine detaillierte Simulation kann Unsicherheiten des zukünftigen
          Verbrauchsverhaltens, der Wetterentwicklung oder der tatsächlichen
          Betriebsweise einzelner Geräte nicht vollständig beseitigen.
        </MethodikP>
        <MethodikP>
          Die technische Speicherempfehlung ersetzt keine individuelle
          Anlagenplanung, keine Herstellerauslegung und keine vollständige
          Wirtschaftlichkeitsberechnung.
        </MethodikP>
        <MethodikP>
          Deshalb werden die verwendeten Berechnungsverfahren, Datengrundlagen,
          Kennzahlen, Annahmen und Modellgrenzen in dieser Dokumentation
          offengelegt.
        </MethodikP>
        <MethodikP>
          Änderungen an der Berechnungsmethodik sollen nachvollziehbar
          dokumentiert und versioniert werden.
        </MethodikP>
        <MethodikP>
          Das Ziel ist nicht, eine scheinbar exakte Speichergröße zu
          versprechen, sondern eine nachvollziehbare technische
          Entscheidungsgrundlage zu schaffen.
        </MethodikP>
      </MethodikSection>

      <MethodikSection
        id="dokumentierte-verfahren"
        title="Dokumentierte Verfahren"
      >
        <ul className="max-w-reading space-y-4">
          {METHODIK_ARTICLES.map((article) => (
            <li key={article.slug}>
              <MethodikDocCard article={article} />
            </li>
          ))}
        </ul>
      </MethodikSection>
    </>
  );

  return (
    <MethodikPageFrame
      intro={
        <>
          <div className="methodik-opening">
            <div>
              <p className="methodik-kicker">Methodik</p>
              <h1 className="methodik-title methodik-title-landing mt-2">
                Wie SPEICHERGRENZE rechnet
              </h1>
              <p className="methodik-lede-landing">
                Bis zu welcher Größe wird ein Batteriespeicher an Ihrer
                PV-Anlage noch ausreichend genutzt? SPEICHERGRENZE berechnet
                dafür zwei Werte: die technische Speichergrenze und die
                empfohlene Anfangskapazität.
              </p>
              <p className="methodik-body mt-3">
                Jahresverbrauch und Anlagenleistung allein reichen dafür nicht
                aus. Entscheidend ist, wann Solarstrom erzeugt wird, wann er
                benötigt wird und wie viel davon gespeichert und später genutzt
                werden kann. Das bildet ein physikalisches Simulationsmodell ab.
              </p>
            </div>
            <MethodikLimitFigure />
          </div>
          <section aria-labelledby="rechenweg" className="mt-7">
            <div className="methodik-steps-head">
              <h2 id="rechenweg" className="methodik-h2">
                Der Rechenweg in fünf Schritten
              </h2>
              <p>
                Formeln, Kennzahlen und Fachbegriffe:{" "}
                <Link href="/methodik/referenz">Referenz</Link>
              </p>
            </div>
            <MethodikSteps />
          </section>
        </>
      }
      toc={
        <MethodikToc headings={METHODIK_LANDING_TOC} variant="aside" bySteps />
      }
    >
      <article className="methodik-print-wide">
        <MethodikToc headings={METHODIK_LANDING_TOC} variant="inline" bySteps />
        <div className="methodik-article-body methodik-landing-body">
          {sections}
        </div>
      </article>
    </MethodikPageFrame>
  );
}
