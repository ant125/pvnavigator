import Link from "next/link";
import type { ReactNode } from "react";

import {
  MethodikAssumptionBox,
  MethodikExampleBox,
  MethodikInfoBox,
} from "@/components/methodik/MethodikCallouts";
import type { MethodikBacklink } from "@/components/methodik/MethodikBibliography";
import { MethodikCite, MethodikMetric } from "@/components/methodik/MethodikCite";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikTable } from "@/components/methodik/MethodikTable";

export const REFERENZ_BACKLINKS: readonly MethodikBacklink[] = [
  { sourceNumber: 1, citeId: "pv-jahresertrag", label: "PV-Jahresertrag" },
  {
    sourceNumber: 2,
    citeId: "direktverbrauch-gl-4-1",
    label: "Direktverbrauch",
  },
  {
    sourceNumber: 2,
    citeId: "eigenverbrauchsquote-gl-4-2",
    label: "Eigenverbrauchsquote",
  },
  { sourceNumber: 2, citeId: "autarkiegrad-gl-4-3", label: "Autarkiegrad" },
  {
    sourceNumber: 2,
    citeId: "dc-vollzyklen-gl-4-9",
    label: "DC-Vollzyklen",
  },
  {
    sourceNumber: 3,
    citeId: "technische-speichergrenze-vz",
    label: "Technische Speichergrenze",
  },
  {
    sourceNumber: 4,
    citeId: "anfangskapazitaet-inspektion",
    label: "Anfangskapazität",
  },
  { sourceNumber: 5, citeId: "dc-vollzyklen-alterung", label: "DC-Vollzyklen" },
  {
    sourceNumber: 5,
    citeId: "anfangskapazitaet-alterung",
    label: "Anfangskapazität",
  },
  { sourceNumber: 6, citeId: "robustheit-wpuq", label: "Robustheitsanalyse" },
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

export function ReferenzKennzahlenSections() {
  return (
    <MethodikSection id="kennzahlen" title="Kennzahlen">
      <MethodikSubSection
        id="berechnungs-und-bilanzierungsgrundlagen"
        title="Berechnungs- und Bilanzierungsgrundlagen"
      >
        <MethodikP>
          Soweit nicht anders angegeben, beziehen sich die jährlichen
          energetischen Kennzahlen auf das arithmetische Mittel der 15
          untersuchten Wetterjahre.
        </MethodikP>
        <MethodikP>
          Die einzelnen Wetterjahre werden unabhängig voneinander simuliert. Sie
          bilden keinen fortlaufenden Zeitraum der Batteriealterung ab.
        </MethodikP>
        <MethodikP>
          Der Mittelwert einer jährlichen Energiegröße wird wie folgt bestimmt:
        </MethodikP>
        <MethodikMath
          display
          math={String.raw`\overline{E}=\frac{1}{15}\sum_{y=2006}^{2020}E_y`}
        />
        <MethodikP>
          Prozentuale Ergebnisgrößen werden aus den gemittelten Energiemengen
          berechnet. Sie entsprechen daher nicht zwangsläufig dem arithmetischen
          Mittel der einzelnen Jahresquoten.
        </MethodikP>
        <MethodikP>
          Die energetischen Kennzahlen der Hauptberechnung beziehen sich bei der
          aktuellen Dimensionierungsmethodik grundsätzlich auf die empfohlene
          Anfangskapazität, sofern diese innerhalb des untersuchten
          Kapazitätsbereichs liegt.
        </MethodikP>
        <MethodikP>
          Die technische Speichergrenze wird dagegen anhand der Auslastung aller
          untersuchten Speicherkapazitäten bestimmt.
        </MethodikP>
        <MethodikP>
          Liegt die empfohlene Anfangskapazität außerhalb des simulierten
          Bereichs, werden dafür keine energetischen Kennzahlen durch die Werte
          einer anderen Speicherkapazität ersetzt.
        </MethodikP>
      </MethodikSubSection>

      <MethodikSubSection
        id="pv-erzeugung-und-strombedarf"
        title="1. PV-Erzeugung und Strombedarf"
      >
        <MethodikMetric id="pv-jahresertrag" title="PV-Jahresertrag" unit="kWh/a">
          <MethodikP>
            Der PV-Jahresertrag beschreibt die modellierte elektrische Energie,
            die von der gesamten Photovoltaikanlage innerhalb eines Modelljahres
            erzeugt wird.
          </MethodikP>
          <MethodikP>
            Die Berechnung berücksichtigt den Standort, die installierte
            PV-Leistung sowie die Ausrichtung und Neigung der angegebenen
            Dachflächen.
          </MethodikP>
          <MethodikP>
            Datengrundlage sind die zeitlich aufgelösten Erzeugungsdaten von
            PVGIS.
            <MethodikCite n={1} citeId="pv-jahresertrag" />
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV},y}=\sum_{i=1}^{35040}E_{\mathrm{PV},i,y}`}
          />
          <MethodikP>
            Dabei bezeichnet{" "}
            <MethodikMath math={String.raw`E_{\mathrm{PV},i,y}`} /> die
            modellierte PV-Energie innerhalb des jeweiligen
            15-Minuten-Intervalls.
          </MethodikP>
          <MethodikP>
            Der ausgewiesene Jahresertrag entspricht dem Mittelwert der 15
            Wetterjahre.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="spezifischer-pv-ertrag"
          title="Spezifischer PV-Ertrag"
          unit="kWh/(kWp · a)"
        >
          <MethodikP>
            Der spezifische PV-Ertrag setzt die durchschnittliche jährliche
            Stromerzeugung ins Verhältnis zur installierten PV-Nennleistung.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`Y_{\mathrm{spec}}=\frac{\overline{E_{\mathrm{PV}}}}{P_{\mathrm{PV,STC}}}`}
          />
          <MethodikP>
            Bei mehreren Dachflächen entspricht die installierte PV-Nennleistung
            der Summe ihrer angegebenen Leistungen.
          </MethodikP>
          <MethodikExampleBox>
            <MethodikP>PV-Leistung: 10 kWp</MethodikP>
            <MethodikP>Mittlerer Jahresertrag: 9.800 kWh/a</MethodikP>
            <MethodikMath
              display
              math={String.raw`Y_{\mathrm{spec}}=\frac{9800}{10}=980\;\mathrm{kWh/(kWp\cdot a)}`}
            />
          </MethodikExampleBox>
          <MethodikP>
            Der spezifische Ertrag ermöglicht einen Vergleich unterschiedlich
            großer Photovoltaikanlagen. Er ist jedoch keine Aussage über den
            zeitlichen Verlauf der Stromerzeugung.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="jahresstromverbrauch"
          title="Jahresstromverbrauch"
          unit="kWh/a"
        >
          <MethodikP>
            Der Jahresstromverbrauch beschreibt den elektrischen Energiebedarf
            der betrachteten Verbraucher.
          </MethodikP>
          <MethodikP>SPEICHERGRENZE unterscheidet zwischen:</MethodikP>
          <MethodikList
            items={[
              "Haushaltsstrom ohne Wärmepumpe und Elektroauto;",
              "elektrischem Energiebedarf der Wärmepumpe;",
              "Energiebedarf für das Laden des Elektroautos am Wohnort.",
            ]}
          />
          <MethodikP>
            Der modellierte Gesamtverbrauch ergibt sich aus diesen
            Verbrauchskomponenten.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Last}}=E_{\mathrm{HH}}+E_{\mathrm{WP}}+E_{\mathrm{EV,Heim}}`}
          />
          <MethodikP>
            Das Laden am Arbeitsplatz ist nicht Bestandteil der Energiebilanz
            des Wohngebäudes.
          </MethodikP>
          <MethodikP>
            Der Eigenbedarf des Batteriespeichersystems wird ebenfalls getrennt
            bilanziert.
          </MethodikP>
          <MethodikP>
            Bei der Berechnung des Autarkiegrads wird der tatsächlich
            modellierte mittlere Energiebedarf verwendet. Dieser kann
            insbesondere bei der Modellierung der Fahrzeugladung von der Summe
            vereinfachter Eingabewerte abweichen.
          </MethodikP>
          <MethodikP>
            Weiterführende Dokumentation:{" "}
            <DocLink href="/methodik/haushaltslastprofil-h25">
              Haushaltslastprofil H25
            </DocLink>{" "}
            und{" "}
            <DocLink href="/methodik/elektroauto-ladeprofil">
              Elektroauto-Ladeprofil
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      <MethodikSubSection
        id="eigenversorgung-und-netzbilanz"
        title="2. Eigenversorgung und Netzbilanz"
      >
        <MethodikMetric
          id="direktverbrauch-ohne-speicher"
          title="Direktverbrauch ohne Speicher"
          unit="kWh/a"
        >
          <MethodikP>
            Der Direktverbrauch ohne Speicher beschreibt die PV-Energie, die im
            Referenzszenario ohne Heimspeicher unmittelbar zur Versorgung der
            betrachteten Verbraucher genutzt wird.
          </MethodikP>
          <MethodikP>
            Für eine vorgegebene elektrische Last ergibt sich die direkt
            nutzbare PV-Energie eines Zeitintervalls aus:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{direkt},i}=\min(E_{\mathrm{PV},i},E_{\mathrm{Last},i})`}
          />
          <MethodikP>
            Dieses Prinzip entspricht der energetischen Betrachtung zeitgleicher
            Erzeugung und Last nach Weniger.
            <MethodikCite
              n={2}
              citeId="direktverbrauch-gl-4-1"
              note="Gl. 4.1"
            />
          </MethodikP>
          <MethodikP>
            Bei PV-Überschussladen wird zusätzlich die unmittelbar mit
            verfügbarem Solarstrom versorgte Fahrzeugladung berücksichtigt.
          </MethodikP>
          <MethodikP>
            In der Strategie „PV-Überschuss bevorzugen“ zählt die als
            Netzladung eingeplante Fahrzeugladung vollständig als Netzbezug.
            Sie gehört nicht zur Last, die PV-Erzeugung direkt decken kann.
            Für jeden 15-Minuten-Schritt i gilt in dieser Strategie:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{direkt},i}=\min(E_{\mathrm{PV},i},E_{\mathrm{Last},i}-E_{\mathrm{EV,Netz},i})`}
          />
          <MethodikP>
            Der Speicherbetrieb behandelt diese Netzladung genauso. Der
            Vergleich mit und ohne Speicher verwendet daher dieselbe
            Zuordnung.
          </MethodikP>
          <MethodikP>
            Auch ohne Heimspeicher kann ein Elektroauto somit zur Erhöhung des
            direkten Solarstromverbrauchs beitragen.
          </MethodikP>
          <MethodikP>
            Mathematische Herleitung:{" "}
            <DocLink href="#f-04">F-04 — Direkter PV-Verbrauch</DocLink>.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="eigenverbrauch-mit-speicher"
          title="Eigenverbrauch mit Speicher"
          unit="kWh/a"
        >
          <MethodikP>
            Der Eigenverbrauch beschreibt in SPEICHERGRENZE die nutzbare
            PV-Energie, die den betrachteten elektrischen Verbrauchern
            unmittelbar oder nach Zwischenspeicherung im Heimspeicher zur
            Verfügung gestellt wird.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{EV}}=E_{\mathrm{PV\rightarrow Last}}+E_{\mathrm{Bat\rightarrow Last}}`}
          />
          <MethodikP>
            Bei PV-Überschussladen wird die zusätzlich direkt aus
            PV-Überschüssen versorgte Fahrzeugladung einbezogen, sofern diese
            nicht bereits in der betrachteten Last enthalten ist.
          </MethodikP>
          <MethodikP>
            Nicht als nutzbarer Eigenverbrauch berücksichtigt werden:
          </MethodikP>
          <MethodikList
            items={[
              "Umwandlungsverluste des Batteriespeichers;",
              "Selbstentladungsverluste;",
              "der separat bilanzierte Eigenbedarf des Speichersystems.",
            ]}
          />
          <MethodikP>
            Die in SPEICHERGRENZE verwendete Definition beschreibt damit die
            tatsächlich den betrachteten Verbrauchern zugeführte Solarenergie.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="eigenverbrauchsquote"
          title="Eigenverbrauchsquote"
          unit="%"
        >
          <MethodikP>
            Die Eigenverbrauchsquote beschreibt den Anteil der erzeugten
            PV-Energie, der zur Versorgung der betrachteten elektrischen
            Verbraucher genutzt wird.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`q_{\mathrm{EV}}=\frac{\overline{E_{\mathrm{EV}}}}{\overline{E_{\mathrm{PV}}}}\cdot100`}
          />
          <MethodikExampleBox>
            <MethodikP>PV-Jahresertrag: 10.000 kWh</MethodikP>
            <MethodikP>Nutzbarer Eigenverbrauch: 4.800 kWh</MethodikP>
            <MethodikMath
              display
              math={String.raw`q_{\mathrm{EV}}=48\,\%`}
            />
          </MethodikExampleBox>
          <MethodikInfoBox title="Abgrenzung zu anderen Berechnungsverfahren">
            <MethodikP>
              Die Definition der Eigenverbrauchsquote ist abhängig von der
              gewählten energetischen Bilanzierungsgrenze.
            </MethodikP>
            <MethodikP>
              Weniger verwendet in Gleichung (4.2) den direkten PV-Verbrauch und
              die der Batterieladung zugeführte Energie.
              <MethodikCite n={2} citeId="eigenverbrauchsquote-gl-4-2" />
            </MethodikP>
            <MethodikP>
              SPEICHERGRENZE berücksichtigt hingegen die tatsächlich zur
              Versorgung der Verbraucher genutzte Batterieentladung.
            </MethodikP>
            <MethodikP>Beispiel:</MethodikP>
            <MethodikList
              items={[
                "PV-Erzeugung: 10.000 kWh",
                "Direktverbrauch: 3.000 kWh",
                "Energie zur Batterieladung: 2.000 kWh",
                "Nutzbare Batterieentladung: 1.800 kWh",
              ]}
            />
            <MethodikP>
              Nach dem ladebezogenen Ansatz beträgt die Eigenverbrauchsquote 50
              %. Nach der verbraucherbezogenen Definition von SPEICHERGRENZE
              beträgt sie 48 %.
            </MethodikP>
            <MethodikP>
              Das vereinfachte Beispiel berücksichtigt keinen zusätzlichen
              Hilfsenergiebedarf und setzt einen ausgeglichenen
              Speicherenergieinhalt voraus.
            </MethodikP>
            <MethodikP>
              Die unterschiedlichen Ergebnisse sind auf die abweichenden
              Bilanzierungsgrenzen zurückzuführen.
            </MethodikP>
            <MethodikP>
              Bei einem Vergleich mit anderen Berechnungsprogrammen oder
              Messwerten muss deshalb die jeweils verwendete Definition
              berücksichtigt werden.
            </MethodikP>
          </MethodikInfoBox>
        </MethodikMetric>

        <MethodikMetric id="autarkiegrad" title="Autarkiegrad" unit="%">
          <MethodikP>
            Der Autarkiegrad beschreibt den Anteil des betrachteten elektrischen
            Energiebedarfs, der durch die eigene Photovoltaikanlage und den
            Heimspeicher gedeckt wird.
            <MethodikCite n={2} citeId="autarkiegrad-gl-4-3" note="Gl. 4.3" />
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`a=\frac{\overline{E_{\mathrm{EV}}}}{\overline{E_{\mathrm{Last}}}}\cdot100`}
          />
          <MethodikExampleBox>
            <MethodikP>Modellierter Stromverbrauch: 6.000 kWh</MethodikP>
            <MethodikP>Nutzbarer Eigenverbrauch: 4.800 kWh</MethodikP>
            <MethodikMath display math={String.raw`a=80\,\%`} />
          </MethodikExampleBox>
          <MethodikP>
            Der Autarkiegrad bezieht sich auf den modellierten Verbrauch des
            Wohngebäudes einschließlich der berücksichtigten Wärmepumpe und
            Fahrzeugladung am Wohnort.
          </MethodikP>
          <MethodikP>
            Der separat ausgewiesene Systemverbrauch des Batteriespeichers ist
            nicht Bestandteil dieser Bezugsgröße.
          </MethodikP>
          <MethodikP>
            Ein Autarkiegrad von 80 % bedeutet nicht, dass das Gebäude während 80
            % des Jahres vollständig ohne Netzanschluss betrieben werden kann.
          </MethodikP>
          <MethodikP>
            Die Kennzahl beschreibt ein Verhältnis von Energiemengen und keine
            zeitliche Verfügbarkeit einer netzunabhängigen Stromversorgung.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="eigenverbrauchsquote-und-autarkiegrad"
          title="Unterschied zwischen Eigenverbrauchsquote und Autarkiegrad"
        >
          <MethodikP>
            Beide Kennzahlen verwenden in SPEICHERGRENZE dieselbe nutzbare
            Eigenverbrauchsenergie, jedoch unterschiedliche Bezugsgrößen.
          </MethodikP>
          <MethodikP>Eigenverbrauchsquote:</MethodikP>
          <MethodikMath
            display
            math={String.raw`\frac{4800}{10000}\cdot100=48\,\%`}
          />
          <MethodikP>Autarkiegrad:</MethodikP>
          <MethodikMath
            display
            math={String.raw`\frac{4800}{6000}\cdot100=80\,\%`}
          />
          <MethodikP>
            Eine hohe Eigenverbrauchsquote führt daher nicht zwangsläufig zu
            einem hohen Autarkiegrad.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="netzbezug-haushalt"
          title="Netzbezug Haushalt"
          unit="kWh/a"
        >
          <MethodikP>
            Der Netzbezug Haushalt bezeichnet die elektrische Energie, die aus
            dem öffentlichen Stromnetz zur Versorgung der betrachteten
            Verbraucher am Wohnort bezogen wird.
          </MethodikP>
          <MethodikP>
            Hierzu gehören der Haushaltsstrom, die Wärmepumpe und die
            berücksichtigte Fahrzeugladung.
          </MethodikP>
          <MethodikP>
            Der Netzbezug für den Eigenbedarf des Batteriespeichersystems und
            der Netzbezug zur Erhaltung der Notstromreserve werden separat
            bilanziert.
          </MethodikP>
          <MethodikP>
            Der ausgewiesene Netzbezug Haushalt entspricht deshalb nicht
            zwangsläufig dem gesamten Netzbezug eines realen Stromzählers. Berichte
            ab Batteriemodell 1.3.0 weisen deshalb zusätzlich den gesamten
            Netzbezug aus (Haushalt, Netzanteil des Systemverbrauchs und
            Reservenerhaltung, jeweils einmal gezählt); mit Notstromreserve
            ist der Anteil für die Reservenerhaltung benannt. Ältere Berichte
            behalten ihre ursprüngliche Darstellung.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="modellierte-netzeinspeisung"
          title="Modellierte Netzeinspeisung"
          unit="kWh/a"
        >
          <MethodikP>
            Die modellierte Netzeinspeisung beschreibt die elektrische Energie,
            die nach Berücksichtigung der zeitgleichen Last, der modellierten
            Speicherladung, des Hilfsenergiebedarfs und gegebenenfalls der
            PV-Überschussladung des Elektroautos für die Netzeinspeisung
            verbleibt.
          </MethodikP>
          <MethodikP>
            Die Energiemenge wird im Rahmen der zeitlich aufgelösten
            Energiebilanz bestimmt.
          </MethodikP>
          <MethodikP>
            Sie entspricht nicht grundsätzlich der einfachen Differenz zwischen
            PV-Jahresertrag und nutzbarem Eigenverbrauch.
          </MethodikP>
          <MethodikP>
            Die Kennzahl stellt einen modellierten Energiewert dar und keinen
            gemessenen oder abrechnungsrelevanten Einspeisewert.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="zusaetzlicher-eigenverbrauch"
          title="Zusätzlicher Eigenverbrauch"
          unit="kWh/a"
        >
          <MethodikP>
            Der zusätzliche Eigenverbrauch beschreibt die Veränderung des
            nutzbaren Eigenverbrauchs gegenüber dem Referenzszenario ohne
            Heimspeicher.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`\Delta E_{\mathrm{EV}}=\overline{E_{\mathrm{EV,mit}}}-\overline{E_{\mathrm{EV,ohne}}}`}
          />
          <MethodikExampleBox>
            <MethodikP>Eigenverbrauch ohne Speicher: 3.000 kWh/a</MethodikP>
            <MethodikP>Eigenverbrauch mit Speicher: 4.800 kWh/a</MethodikP>
            <MethodikP>
              Zusätzlicher Eigenverbrauch: 1.800 kWh/a.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikP>
            Bei einer PV-optimierten Fahrzeugladung kann sich auch das
            Ladeprofil des Elektroautos zwischen den beiden Speicherszenarien
            verändern.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      <MethodikSubSection id="batteriespeicher" title="3. Batteriespeicher">
        <MethodikMetric
          id="pv-energie-zur-batterieladung"
          title="PV-Energie zur Batterieladung"
          unit="kWh/a"
        >
          <MethodikP>
            Diese Kennzahl beschreibt die modellierte PV-Energie, die dem
            Ladepfad des Batteriespeichers zugeführt wird.
          </MethodikP>
          <MethodikP>
            Die Energiemenge wird vor Berücksichtigung der modellierten
            Ladeverluste bestimmt.
          </MethodikP>
          <MethodikP>
            Sie ist daher nicht mit der tatsächlich im Batteriespeicher
            aufgenommenen Energie gleichzusetzen.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="batterieenergie-zur-versorgung"
          title="Batterieenergie zur Versorgung der Verbraucher"
          unit="kWh/a"
        >
          <MethodikP>
            Die Kennzahl beschreibt die AC-seitig aus dem Batteriespeicher
            bereitgestellte Energie zur Versorgung der betrachteten elektrischen
            Verbraucher.
          </MethodikP>
          <MethodikP>
            Sie berücksichtigt die bereits im Modell wirksamen Entladeverluste.
          </MethodikP>
          <MethodikP>
            Eine gegebenenfalls aus dem Batteriespeicher bereitgestellte Energie
            zur Versorgung des Speichersystems selbst wird getrennt erfasst.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="gesamte-speicherentladung"
          title="Gesamte Speicherentladung"
          unit="kWh/a"
        >
          <MethodikP>
            Die gesamte AC-seitige Speicherentladung umfasst sowohl die
            Versorgung der betrachteten Verbraucher als auch die gegebenenfalls
            durch den Batteriespeicher gedeckte Hilfsenergie.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{dis,AC}}=E_{\mathrm{Bat\rightarrow Last}}+E_{\mathrm{Bat\rightarrow Aux}}`}
          />
          <MethodikP>
            Die gesamte AC-seitige Speicherentladung ist von der DC-seitig
            abgegebenen Energie zu unterscheiden.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="systemverbrauch-standby"
          title="Systemverbrauch / Standby"
          unit="kWh/a"
        >
          <MethodikP>
            Das Speichermodell berücksichtigt einen konstanten elektrischen
            Hilfsenergiebedarf von 15 W.
          </MethodikP>
          <MethodikP>
            Dieser Wert stellt eine eigene Modellannahme von SPEICHERGRENZE dar
            und ist kein garantierter Verbrauch eines bestimmten Batteriespeichers
            oder Wechselrichters.
          </MethodikP>
          <MethodikP>
            Für ein Modelljahr mit 8.760 Stunden ergibt sich:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Aux}}=0{,}015\;\mathrm{kW}\cdot8760\;\mathrm{h}=131{,}4\;\mathrm{kWh}`}
          />
          <MethodikP>
            Der Hilfsenergiebedarf kann entsprechend der modellierten
            Betriebssituation durch die Photovoltaikanlage, den Batteriespeicher
            oder das Stromnetz gedeckt werden.
          </MethodikP>
          <MethodikP>
            Er wird getrennt vom Haushaltsverbrauch und vom nutzbaren
            Eigenverbrauch ausgewiesen.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="batterieverluste"
          title="Batterieverluste"
          unit="kWh/a"
        >
          <MethodikP>
            Die Batterieverluste umfassen die im Modell berücksichtigten
            Energieverluste beim Laden und Entladen sowie durch Selbstentladung.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{Verlust,Bat}}=E_{\mathrm{Verlust,Ladung}}+E_{\mathrm{Verlust,Entladung}}+E_{\mathrm{Verlust,SD}}`}
          />
          <MethodikP>
            Der separat bilanzierte Hilfsenergiebedarf des Speichersystems ist von
            diesen Verlusten zu unterscheiden.
          </MethodikP>
          <MethodikP>
            Die angezeigte Summe wird vor der Rundung aus den ungerundeten
            Einzelwerten bestimmt. Dadurch können geringfügige
            Rundungsabweichungen gegenüber der Summe der angezeigten Einzelwerte
            entstehen.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="selbstentladung" title="Selbstentladung" unit="kWh/a">
          <MethodikP>
            Selbstentladung bezeichnet die Abnahme des gespeicherten
            Energieinhalts unabhängig von einer beabsichtigten Energieabgabe an
            elektrische Verbraucher.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet eine modellierte Selbstentladungsrate von 1
            % pro Monat.
          </MethodikP>
          <MethodikP>
            Die entsprechende zeitabhängige Verringerung des gespeicherten
            Energieinhalts wird innerhalb der Simulation berücksichtigt. Sie
            betrifft den gesamten Energieinhalt einschließlich einer
            Notstromreserve.
          </MethodikP>
          <MethodikP>
            Der verwendete Wert stellt eine Modellannahme dar und ersetzt keine
            produktspezifische Angabe des Batterieherstellers.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="ladezustand-soc"
          title="Ladezustand – State of Charge (SOC)"
          unit="%"
        >
          <MethodikP>
            Der Ladezustand beschreibt den aktuellen gespeicherten Energieinhalt
            im Verhältnis zur modellierten nutzbaren Speicherkapazität.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`SOC=\frac{E_{\mathrm{gespeichert}}}{C_{\mathrm{nutzbar}}}\cdot100`}
          />
          <MethodikP>
            Ein Speicher mit einer nutzbaren Kapazität von 10 kWh und einem
            gespeicherten Energieinhalt von 6 kWh besitzt einen modellierten
            Ladezustand von 60 %.
          </MethodikP>
          <MethodikP>
            Der Ladezustand verändert sich innerhalb der Simulation durch
            Ladung, Entladung und Selbstentladung.
          </MethodikP>
          <MethodikP>
            Die Bezugsgröße ist die nutzbare Kapazität, nicht die
            Bruttokapazität der Batterie.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="notstromreserve" title="Notstromreserve" unit="kWh">
          <MethodikP>
            Die Notstromreserve definiert einen Energieinhalt, der im normalen
            Speicherbetrieb nicht zur regulären Entladung zur Verfügung stehen
            soll.
          </MethodikP>
          <MethodikP>
            Die Reserve reduziert den für die alltägliche Eigenversorgung
            verfügbaren Entladebereich.
          </MethodikP>
          <MethodikP>Beispiel:</MethodikP>
          <MethodikP>Nutzbare Speicherkapazität: 10 kWh</MethodikP>
          <MethodikP>Konfigurierte Notstromreserve: 2 kWh</MethodikP>
          <MethodikP>
            Der regulär verfügbare Entladebereich umfasst damit höchstens 8 kWh.
          </MethodikP>
          <MethodikP>
            Die gewählte Notstromreserve steht für die reguläre
            Eigenverbrauchsoptimierung nicht zur Verfügung.
          </MethodikP>
          <MethodikP>
            Im Modell werden Selbstentladungsverluste der Reserve automatisch
            ausgeglichen – vorrangig durch PV-Überschüsse, bei Bedarf durch
            Netzstrom (Batteriemodell 1.3.0;{" "}
            <DocLink href="#f-07-3">F-07.3</DocLink>).
          </MethodikP>
          <MethodikP>
            Der hierfür erforderliche Netzstrom wird separat bilanziert und bei
            der wirtschaftlichen Bewertung berücksichtigt. Er ist kein
            Haushaltsverbrauch und wird nicht dem Eigenverbrauch zugerechnet.
          </MethodikP>
          <MethodikP>
            Die Simulation setzt eine entsprechende Ladefunktion voraus. Die
            tatsächliche Notstromfähigkeit des Speichersystems wird nicht
            geprüft. Die Notstromreserve ist eine modellierte Betriebsgrenze und
            keine Garantie für einen jederzeit verfügbaren Energieinhalt oder
            eine bestimmte Dauer der Ersatzstromversorgung.
          </MethodikP>
          <MethodikP>
            Für die Dimensionierung ist die Notstromreserve ein zusätzlicher
            Kapazitätsbedarf, der nicht zur täglichen
            Eigenverbrauchsoptimierung vorgesehen ist. Die technische
            Speichergrenze wird ohne Notstromreserve bestimmt; die empfohlene
            Anfangskapazität enthält die Reserve zusätzlich (
            <DocLink href="#empfohlene-anfangskapazitaet">
              Empfohlene Anfangskapazität
            </DocLink>
            ).
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      <MethodikSubSection
        id="speicherdimensionierung"
        title="4. Speicherdimensionierung"
      >
        <MethodikMetric
          id="aequivalente-dc-vollzyklen"
          title="Äquivalente DC-Vollzyklen"
          unit="1/a"
        >
          <MethodikP>
            Die äquivalenten DC-Vollzyklen beschreiben die energetische
            Auslastung eines Batteriespeichers innerhalb eines Jahres.
          </MethodikP>
          <MethodikP>
            Die wissenschaftliche Definition setzt die DC-seitig entladene
            Energie ins Verhältnis zur nutzbaren Speicherkapazität.
            <MethodikCite
              n={2}
              citeId="dc-vollzyklen-gl-4-9"
              note="Gl. 4.9, S. 31"
            />
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}=\frac{\overline{E_{\mathrm{dis,DC}}}}{C_{\mathrm{nutzbar}}}`}
          />
          <MethodikP>
            SPEICHERGRENZE bestimmt die für dieses Kriterium verwendete
            DC-Energie aus der AC-seitigen Speicherentladung und den
            modellierten Verlusten des Umwandlungspfades Batterie → AC.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}=\frac{\overline{E_{\mathrm{dis,AC}}}+\overline{E_{\mathrm{Verlust,DC\rightarrow AC}}}}{C_{\mathrm{nutzbar}}}`}
          />
          <MethodikP>
            Bei dem aktuell angesetzten Umwandlungswirkungsgrad von 98 %
            entspricht dies:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`n_{\mathrm{DC}}=\frac{\overline{E_{\mathrm{dis,AC}}}}{0{,}98\cdot C_{\mathrm{nutzbar}}}`}
          />
          <MethodikP>
            Der Umwandlungswirkungsgrad ist ein eigener Modellparameter von
            SPEICHERGRENZE.
          </MethodikP>
          <MethodikExampleBox>
            <MethodikP>Nutzbare Speicherkapazität: 10 kWh</MethodikP>
            <MethodikP>
              Jährliche AC-seitige Speicherentladung: 2.450 kWh
            </MethodikP>
            <MethodikMath
              display
              math={String.raw`n_{\mathrm{DC}}=\frac{2450}{0{,}98\cdot10}=250\;\mathrm{a}^{-1}`}
            />
          </MethodikExampleBox>
          <MethodikP>
            Äquivalente Vollzyklen werden energetisch bestimmt. Mehrere
            Teilentladungen können zusammen einem äquivalenten Vollzyklus
            entsprechen.
          </MethodikP>
          <MethodikP>
            Die Kennzahl ist nicht mit der Anzahl einzelner Lade- und
            Entladevorgänge gleichzusetzen.
          </MethodikP>
          <MethodikP>
            Aus der Zyklenzahl allein kann keine verlässliche Aussage über die
            verbleibende Lebensdauer einer Batterie abgeleitet werden.
            <MethodikCite n={5} citeId="dc-vollzyklen-alterung" />
          </MethodikP>
          <MethodikP>
            Mathematische Herleitung:{" "}
            <DocLink href="#f-09-1">F-09.1 — Äquivalente DC-Vollzyklen</DocLink>.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="technische-speichergrenze"
          title="Technische Speichergrenze"
          unit="kWh"
        >
          <MethodikP>
            Die technische Speichergrenze bezeichnet die größte untersuchte
            nutzbare Speicherkapazität, welche das von SPEICHERGRENZE verwendete
            Auslastungskriterium erfüllt.
          </MethodikP>
          <MethodikP>
            Das Kriterium beträgt mindestens 250 äquivalente DC-Vollzyklen pro
            Jahr im Mittel der 15 untersuchten Wetterjahre.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`C_{\mathrm{tech}}=\max\{C\in\{3,4,\ldots,30\}:n_{\mathrm{DC}}(C)\geq250\}`}
          />
          <MethodikP>
            Die DC-Vollzyklen für dieses Kriterium werden ohne Notstromreserve
            simuliert. Eine gewählte Notstromreserve verändert die technische
            Speichergrenze deshalb nicht; sie wird bei der empfohlenen
            Anfangskapazität zusätzlich berücksichtigt.
          </MethodikP>
          <MethodikP>
            Erreicht keine der untersuchten Speicherkapazitäten das
            Auslastungskriterium von mindestens 250 äquivalenten DC-Vollzyklen
            pro Jahr, wird keine technische Speichergrenze ausgewiesen. In
            diesem Fall erfolgt auch keine Empfehlung einer Anfangskapazität auf
            Grundlage dieses Kriteriums. Das bedeutet nicht, dass ein
            Batteriespeicher grundsätzlich ungeeignet ist, sondern dass das
            gewählte Auslastungskriterium innerhalb des untersuchten
            Kapazitätsbereichs nicht erfüllt wird.
          </MethodikP>
          <MethodikP>
            Die Verbraucherzentrale Rheinland-Pfalz nennt eine jährliche Nutzung
            von mindestens 250 vollständigen Lade- und Entladeäquivalenten als
            Orientierung für eine gute Speicherauslastung.
            <MethodikCite n={3} citeId="technische-speichergrenze-vz" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE übernimmt diesen Orientierungswert als eigenes
            technisches Dimensionierungskriterium und operationalisiert ihn
            anhand der beschriebenen DC-Vollzyklen.
          </MethodikP>
          <MethodikP>
            Die Schwelle von 250 Vollzyklen stellt keine physikalische
            Gesetzmäßigkeit, keine technische Norm und keinen Nachweis eines
            wirtschaftlichen Optimums dar.
          </MethodikP>
          <MethodikExampleBox>
            <MethodikTable
              columns={[
                { key: "c", header: "Nutzbare Kapazität" },
                { key: "n", header: "DC-Vollzyklen pro Jahr", numeric: true },
              ]}
              rows={[
                ["8 kWh", "291"],
                ["9 kWh", "273"],
                ["10 kWh", "253"],
                ["11 kWh", "237"],
                ["12 kWh", "222"],
              ]}
            />
            <MethodikP>
              Wenn keine größere untersuchte Kapazität das Auslastungskriterium
              erfüllt, beträgt die technische Speichergrenze in diesem Beispiel
              10 kWh.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikP>
            Die Speichergrenze gilt innerhalb des untersuchten
            Kapazitätsbereichs und unter den gewählten Modellannahmen.
          </MethodikP>
          <MethodikP>
            Mathematische Herleitung:{" "}
            <DocLink href="#f-09-2">
              F-09.2 — Technische Speichergrenze
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="empfohlene-anfangskapazitaet"
          title="Empfohlene Anfangskapazität"
          unit="kWh"
        >
          <MethodikP>
            Die empfohlene Anfangskapazität bezeichnet die nutzbare
            Speicherkapazität, die bei der Neuanschaffung unter Berücksichtigung
            einer planerischen Restkapazitätsannahme vorgesehen wird.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet eine angenommene verbleibende nutzbare
            Kapazität von 80 % nach zehn Jahren.
          </MethodikP>
          <MethodikP>
            Die Annahme orientiert sich unter anderem an den in der
            Stromspeicher-Inspektion 2026 diskutierten Herstellergarantien.
            <MethodikCite
              n={4}
              citeId="anfangskapazitaet-inspektion"
              note="S. 49"
            />
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`C_{\mathrm{Anfang}}=\left\lceil\frac{C_{\mathrm{tech}}+E_{\mathrm{Reserve}}}{0{,}80}\right\rceil`}
          />
          <MethodikP>
            Ohne Notstromreserve ist{" "}
            <MethodikMath math={String.raw`E_{\mathrm{Reserve}}=0`} />. Mit
            Notstromreserve sollen nach zehn Jahren die technische
            Speichergrenze für den täglichen Betrieb und zusätzlich die fest in
            kWh angenommene Reserve verbleiben. Die Trennung beider
            Kapazitätsanteile ist die Planungsmethodik von SPEICHERGRENZE.
          </MethodikP>
          <MethodikP>
            Nur die berechnete Kapazität wird auf die nächste volle
            Kilowattstunde aufgerundet; die Notstromreserve geht ungerundet ein.
          </MethodikP>
          <MethodikExampleBox>
            <MethodikP>Technische Speichergrenze: 10 kWh</MethodikP>
            <MethodikMath
              display
              math={String.raw`C_{\mathrm{Anfang}}=\left\lceil\frac{10}{0{,}80}\right\rceil=13\;\mathrm{kWh}`}
            />
            <MethodikP>
              Bei einer verbleibenden Kapazität von 80 % entsprechen 13 kWh
              rechnerisch noch 10,4 kWh nutzbarer Kapazität.
            </MethodikP>
            <MethodikP>Mit einer Notstromreserve von 2 kWh:</MethodikP>
            <MethodikMath
              display
              math={String.raw`C_{\mathrm{Anfang}}=\left\lceil\frac{10+2}{0{,}80}\right\rceil=15\;\mathrm{kWh}`}
            />
            <MethodikP>
              Nach zehn Jahren verbleiben rechnerisch 12 kWh: 2 kWh
              Notstromreserve und 10 kWh für den täglichen Betrieb.
            </MethodikP>
          </MethodikExampleBox>
          <MethodikAssumptionBox title="Modellannahme">
            <MethodikP>
              Die angenommene Restkapazität ist eine planerische Größe und keine
              individuelle Alterungsprognose.
            </MethodikP>
            <MethodikP>
              Reale Kapazitätsverluste hängen unter anderem von der
              Batteriechemie, den Betriebsbedingungen, dem Ladezustand, der
              Temperatur und der Beanspruchung ab.
              <MethodikCite n={5} citeId="anfangskapazitaet-alterung" />
            </MethodikP>
          </MethodikAssumptionBox>
          <MethodikP>
            Die technischen Kennzahlen der Hauptberechnung werden für den neuen
            Speicher mit der empfohlenen Anfangskapazität ausgewiesen, sofern
            diese Kapazität innerhalb des simulierten Bereichs liegt. Mit
            Notstromreserve gelten sie für den Speicher mit dieser Reserve. Die
            DC-Vollzyklen dieses Speichers beziehen sich auf seine gesamte
            nutzbare Kapazität und können unter 250 liegen; die technische
            Speichergrenze bleibt davon unberührt.
          </MethodikP>
          <MethodikP>
            Mathematische Herleitung:{" "}
            <DocLink href="#f-09-3">
              F-09.3 — Empfohlene Anfangskapazität
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      <MethodikSubSection id="elektromobilitaet" title="5. Elektromobilität">
        <MethodikP>
          Die nachfolgenden Kennzahlen beziehen sich auf die modellierte
          Fahrzeugladung am Wohnort.
        </MethodikP>
        <MethodikP>
          Die Fahrzeugbatterie wird getrennt vom stationären Heimspeicher
          modelliert.
        </MethodikP>
        <MethodikP>
          Die gesonderte Ausweisung der PV- und Netzladeenergie sowie der
          entsprechenden Ladeanteile erfolgt für die modellierte
          PV-Überschussladestrategie. Die Kennzahlen zur Heimladung und
          Arbeitsplatzladung stehen grundsätzlich für beide Ladestrategien zur
          Verfügung.
        </MethodikP>

        <MethodikMetric
          id="heimladeenergie"
          title="Heimladeenergie"
          unit="kWh/a"
        >
          <MethodikP>
            Die Heimladeenergie beschreibt die gesamte modellierte Energie, die
            dem Elektroauto am Wohnort zugeführt wird.
          </MethodikP>
          <MethodikP>
            Sie ist vom gesamten jährlichen Fahrenergiebedarf zu unterscheiden,
            da ein Teil der benötigten Energie gegebenenfalls am Arbeitsplatz
            geladen werden kann.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="pv-ladeenergie" title="PV-Ladeenergie" unit="kWh/a">
          <MethodikP>
            Die PV-Ladeenergie beschreibt beim modellierten PV-Überschussladen
            die Energie, die dem Elektroauto aus dem dafür verfügbaren
            PV-Überschuss zugeführt wird.
          </MethodikP>
          <MethodikP>
            Die verfügbare Energiemenge hängt unter anderem von der
            PV-Erzeugung, dem übrigen Stromverbrauch, der Heimspeicherkapazität
            und den Anschlusszeiten des Fahrzeugs ab.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="netzladeenergie"
          title="Netzladeenergie"
          unit="kWh/a"
        >
          <MethodikP>
            Die Netzladeenergie beschreibt die im Rahmen der modellierten
            Ladestrategie aus dem öffentlichen Stromnetz bereitgestellte
            Fahrzeugladeenergie am Wohnort.
          </MethodikP>
          <MethodikP>
            Sie dient beim PV-Überschussladen mit Bedarfsabsicherung dazu, den
            modellierten Ladebedarf zu decken, soweit dies innerhalb der
            verfügbaren Ladezeiten und Leistungsgrenzen möglich ist.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="pv-ladeanteil" title="PV-Ladeanteil" unit="%">
          <MethodikP>
            Der PV-Ladeanteil beschreibt den Anteil der Heimladeenergie, der im
            betrachteten PV-Überschussladeszenario durch verfügbaren Solarstrom
            bereitgestellt wird.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`q_{\mathrm{PV,EV}}=\frac{\overline{E_{\mathrm{PV,EV}}}}{\overline{E_{\mathrm{Heimladung}}}}\cdot100`}
          />
        </MethodikMetric>

        <MethodikMetric id="netzladeanteil" title="Netzladeanteil" unit="%">
          <MethodikMath
            display
            math={String.raw`q_{\mathrm{Netz,EV}}=\frac{\overline{E_{\mathrm{Netz,EV}}}}{\overline{E_{\mathrm{Heimladung}}}}\cdot100`}
          />
          <MethodikExampleBox>
            <MethodikP>Heimladeenergie: 2.500 kWh/a</MethodikP>
            <MethodikP>PV-Ladeenergie: 1.500 kWh/a</MethodikP>
            <MethodikP>Netzladeenergie: 1.000 kWh/a</MethodikP>
            <MethodikP>PV-Ladeanteil: 60 %</MethodikP>
            <MethodikP>Netzladeanteil: 40 %</MethodikP>
          </MethodikExampleBox>
          <MethodikP>
            Die Ladeanteile beziehen sich ausschließlich auf die Heimladung und
            nicht auf den gesamten Energiebedarf des Fahrzeugs einschließlich
            externer Ladevorgänge.
          </MethodikP>
          <MethodikP>
            Bei einer modellierten Heimladeenergie von null werden die
            Ladeanteile mit 0 % ausgegeben.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="arbeitsplatzladung"
          title="Arbeitsplatzladung"
          unit="kWh/a"
        >
          <MethodikP>
            Die Arbeitsplatzladung beschreibt die außerhalb des Wohngebäudes am
            Arbeitsplatz in das Fahrzeug aufgenommene modellierte Ladeenergie.
          </MethodikP>
          <MethodikP>
            Sie beeinflusst den Ladezustand der Fahrzeugbatterie und den
            verbleibenden Ladebedarf am Wohnort.
          </MethodikP>
          <MethodikP>
            Sie ist nicht Bestandteil der AC-Energiebilanz des Wohngebäudes.
          </MethodikP>
          <MethodikP>
            Weiterführende Dokumentation:{" "}
            <DocLink href="/methodik/elektroauto-ladeprofil">
              Elektroauto-Ladeprofil
            </DocLink>
            .
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      <MethodikSubSection id="robustheitsanalyse" title="6. Robustheitsanalyse">
        <MethodikP>
          Die Robustheitsanalyse untersucht die Empfindlichkeit der
          Speicherempfehlung gegenüber unterschiedlichen zeitlichen
          Verbrauchsverläufen.
        </MethodikP>
        <MethodikP>
          Für die Untersuchung werden 27 ausgewählte gemessene Haushaltsprofile
          aus dem WPuQ-Datensatz verwendet.
          <MethodikCite n={6} citeId="robustheit-wpuq" />
        </MethodikP>
        <MethodikP>
          Die Haushaltsprofile werden auf den angegebenen Jahresverbrauch
          normiert.
        </MethodikP>
        <MethodikP>
          Bei Wasser/Wasser-Wärmepumpen erfolgt eine zusätzliche Untersuchung
          anhand von 24 Referenzprofilen.
        </MethodikP>
        <MethodikP>
          Statistische Auswertungsverfahren:{" "}
          <DocLink href="#f-12">F-12 — Statistische Auswertung</DocLink>.
        </MethodikP>

        <MethodikMetric id="median" title="Median">
          <MethodikP>
            Der Median bezeichnet den mittleren Wert einer nach Größe sortierten
            Ergebnisverteilung.
          </MethodikP>
          <MethodikP>
            Er beschreibt die zentrale Lage der Ergebnisse innerhalb der
            betrachteten Referenzkohorte.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="unteres-quartil-p25" title="Unteres Quartil – P25">
          <MethodikP>
            Das untere Quartil beschreibt das 25. Perzentil der
            Ergebnisverteilung.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="oberes-quartil-p75" title="Oberes Quartil – P75">
          <MethodikP>
            Das obere Quartil beschreibt das 75. Perzentil der
            Ergebnisverteilung.
          </MethodikP>
          <MethodikP>
            Der Bereich zwischen P25 und P75 umfasst den mittleren Teil der
            beobachteten Ergebnisverteilung.
          </MethodikP>
          <MethodikP>
            Bei SPEICHERGRENZE werden die Perzentile durch lineare Interpolation
            der sortierten Ergebniswerte bestimmt.
          </MethodikP>
          <MethodikP>
            Für die interne statistische Auswertung der Haushaltskohorte werden
            Minimum, Maximum, Median sowie das untere und obere Quartil (P25 und
            P75) berechnet. In der Ergebnisdarstellung für Anwender wird die
            beobachtete Spannweite zwischen Minimum und Maximum ausgewiesen.
          </MethodikP>
          <MethodikP>
            Für die zusätzliche Wasser/Wasser-Kohorte werden Minimum, Maximum,
            Median und arithmetischer Mittelwert berechnet.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric id="minimum-und-maximum" title="Minimum und Maximum">
          <MethodikP>
            Minimum und Maximum bezeichnen den kleinsten und den größten
            beobachteten Ergebniswert innerhalb der jeweiligen Referenzkohorte.
          </MethodikP>
          <MethodikP>
            Sie beschreiben die Spannweite der untersuchten Ergebnisse, nicht
            die Gesamtheit aller theoretisch möglichen Verbrauchsverläufe.
          </MethodikP>
        </MethodikMetric>

        <MethodikMetric
          id="uebereinstimmung-technische-speichergrenze"
          title="Übereinstimmung der technischen Speichergrenze"
        >
          <MethodikP>
            Diese Kennzahl beschreibt, bei wie vielen Referenzprofilen dieselbe
            technische Speichergrenze wie in der individuellen Hauptberechnung
            ermittelt wurde.
          </MethodikP>
          <MethodikP>Beispiel:</MethodikP>
          <MethodikP>
            Technische Speichergrenze der Hauptberechnung: 10 kWh.
          </MethodikP>
          <MethodikP>
            Bei 18 von 27 Referenzprofilen beträgt die ermittelte technische
            Speichergrenze ebenfalls 10 kWh.
          </MethodikP>
          <MethodikP>
            Die beobachtete Übereinstimmung beträgt somit 18 von 27 Profilen
            beziehungsweise rund 67 %.
          </MethodikP>
          <MethodikP>
            Die Referenzprofile stellen keine statistisch repräsentative
            Zufallsstichprobe aller Haushalte dar.
          </MethodikP>
          <MethodikP>
            Die Übereinstimmung ist deshalb nicht als Wahrscheinlichkeit oder
            als statistisches Konfidenzniveau für die Richtigkeit der
            individuellen Speicherempfehlung zu interpretieren.
          </MethodikP>
        </MethodikMetric>
      </MethodikSubSection>

      <MethodikSubSection
        id="darstellung-und-rundung"
        title="Darstellung und Rundung"
      >
        <MethodikP>
          Jährliche Energiemengen werden in der Ergebnisdarstellung überwiegend
          auf volle Kilowattstunden gerundet.
        </MethodikP>
        <MethodikP>
          Eigenverbrauchsquoten und Autarkiegrade werden in ganzen Prozentwerten
          dargestellt.
        </MethodikP>
        <MethodikP>
          Der spezifische PV-Ertrag wird mit einer Nachkommastelle angegeben.
        </MethodikP>
        <MethodikP>
          Die physikalische Berechnung erfolgt vor der Rundung der
          Ergebnisdarstellung.
        </MethodikP>
      </MethodikSubSection>
    </MethodikSection>
  );
}
