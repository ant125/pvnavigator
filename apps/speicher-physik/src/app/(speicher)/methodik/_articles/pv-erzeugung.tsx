import type * as React from "react";

import { MethodikArticle } from "@/components/methodik/MethodikArticle";
import { MethodikBibliography } from "@/components/methodik/MethodikBibliography";
import {
  MethodikAssumptionBox,
  MethodikExampleBox,
  MethodikLimitsBox,
} from "@/components/methodik/MethodikCallouts";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikFlowDiagram } from "@/components/methodik/MethodikFlowDiagram";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikTable } from "@/components/methodik/MethodikTable";
import { MethodikAzimuthDemo } from "@/components/methodik/MethodikAzimuthDemo";
import { MethodikQuarterHourDemo } from "@/components/methodik/MethodikQuarterHourDemo";
import { MethodikTemporalDistributionDemo } from "@/components/methodik/MethodikTemporalDistributionDemo";
import { MethodikWetterjahreChart } from "@/components/methodik/MethodikWetterjahreChart";
import type { MethodikArticleMeta } from "@/lib/methodik/catalog";
import {
  PV_ERZEUGUNG_BACKLINKS,
  PV_ERZEUGUNG_SOURCES,
} from "@/lib/methodik/pvErzeugungSources";
import {
  PV_ERZEUGUNG_WEATHER_YEARS,
  computePvErzeugungWeatherStats,
  formatPvErzeugungNumberDe,
} from "@/lib/methodik/pvErzeugungWeatherYears";

function DocLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className="font-semibold text-accent underline underline-offset-4"
    >
      {children}
    </a>
  );
}

export function PvErzeugungArticle({
  article,
}: {
  article: MethodikArticleMeta;
}) {
  const stats = computePvErzeugungWeatherStats();

  return (
    <MethodikArticle article={article}>
      <MethodikP>
        <strong>
          Wissenschaftliche Datengrundlage, zeitliche Aufbereitung und
          Verwendung in der physikalischen Speichersimulation
        </strong>
      </MethodikP>
      <MethodikP>
        15 historische Wetterjahre · 35.040 Zeitschritte pro Modelljahr · 15
        Minuten Simulationsauflösung
      </MethodikP>

      <MethodikSection title="Einordnung und Zielsetzung">
        <MethodikP>
          Die zeitliche Verteilung der photovoltaischen Stromerzeugung ist eine
          wesentliche Eingangsgröße für die Dimensionierung eines elektrischen
          Heimspeichers.
        </MethodikP>
        <MethodikP>
          Neben dem jährlichen PV-Ertrag beeinflusst insbesondere das zeitliche
          Zusammenspiel zwischen Stromerzeugung, Haushaltsverbrauch, zusätzlichen
          elektrischen Verbrauchern und Batteriespeicher die energetische
          Auslastung des Speichers.
        </MethodikP>
        <MethodikP>
          Ein identischer Jahresertrag kann bei unterschiedlichen zeitlichen
          Erzeugungsverläufen zu unterschiedlichen Ergebnissen hinsichtlich
          Eigenverbrauch, Netzbezug, Netzeinspeisung und{" "}
          <DocLink href="/methodik/referenz#fb-dc-vollzyklen">
            äquivalenten Batterie-Vollzyklen
          </DocLink>{" "}
          führen.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE verwendet daher keine ausschließlich auf
          Jahresenergiemengen basierende Betrachtung. Stattdessen werden
          historische PV-Erzeugungszeitreihen standortbezogen berechnet,
          zeitlich aufbereitet und gemeinsam mit den jeweiligen Lastprofilen
          simuliert.
        </MethodikP>
        <MethodikP>
          Die verwendeten Wetterjahre stellen historische Szenarien dar. Sie
          sind weder eine konkrete Wettervorhersage noch eine Garantie für
          zukünftige PV-Erträge.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Wissenschaftliche Datengrundlage">
        <MethodikSubSection title="Photovoltaic Geographical Information System (PVGIS)">
          <MethodikP>
            Die Berechnung der standortabhängigen PV-Erzeugung erfolgt auf
            Grundlage des Photovoltaic Geographical Information System (PVGIS)
            der Europäischen Kommission.
          </MethodikP>
          <MethodikP>
            PVGIS wird vom Joint Research Centre (JRC) bereitgestellt und
            ermöglicht die modellbasierte Bestimmung solarer Einstrahlung und
            photovoltaischer Stromerzeugung.{" "}
            <MethodikCite n={1} citeId="pv-pvgis-grundlage" />
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet die stündlichen PV-Leistungszeitreihen des
            nicht-interaktiven PVGIS-Dienstes <code>seriescalc</code> in Version
            5.2.
          </MethodikP>
          <MethodikP>
            Die in SPEICHERGRENZE verwendeten PV-Erzeugungszeitreihen sind
            berechnete Leistungsprofile und keine Messdaten einer konkreten
            installierten Photovoltaikanlage.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="PVGIS-SARAH2">
          <MethodikP>
            Als solare Datengrundlage wird der Datensatz PVGIS-SARAH2 verwendet.
          </MethodikP>
          <MethodikP>
            Die Datengrundlage geht auf satellitenbasierte Strahlungsdaten des
            Surface Radiation Data Set – Heliosat (SARAH), Edition 2.1, zurück.
            Dieser Datensatz wird im Rahmen des Climate Monitoring Satellite
            Application Facility (CM SAF) bereitgestellt.{" "}
            <MethodikCite n={[1, 5, 6]} citeId="pv-sarah2" />
          </MethodikP>
          <MethodikP>
            Für PVGIS 5.2 umfasst PVGIS-SARAH2 den Zeitraum von 2005 bis 2020.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet daraus die 15 vollständigen historischen
            UTC-Wetterjahre von 2006 bis einschließlich 2020. Die Auswahl dieses
            Zeitraums ist ein festgelegter Modellparameter von SPEICHERGRENZE.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Meteorologische Reanalysedaten">
          <MethodikP>
            Zusätzlich zu den solaren Strahlungsinformationen verwendet PVGIS
            meteorologische Eingangsgrößen für die modellbasierte Berechnung der
            PV-Leistung.
          </MethodikP>
          <MethodikP>
            In der überprüften PVGIS-5.2-Referenzabfrage wird ERA5 als
            meteorologische Datenquelle ausgewiesen.
          </MethodikP>
          <MethodikP>
            ERA5 ist eine atmosphärische Reanalyse des European Centre for
            Medium-Range Weather Forecasts (ECMWF). Sie stellt historische
            meteorologische Zustandsgrößen bereit.{" "}
            <MethodikCite n={7} citeId="pv-era5" />
          </MethodikP>
          <MethodikP>
            Temperatur und Windgeschwindigkeit können über das
            PVGIS-Erzeugungsmodell die berechnete Modultemperatur und damit die
            PV-Leistung beeinflussen.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE verwendet für die eigentliche Speichersimulation die
            von PVGIS berechnete PV-Leistung. Es erfolgt keine erneute
            eigenständige Berechnung der Modultemperatur innerhalb des
            Batteriespeichermodells.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Herkunft der Daten">
          <MethodikP>Technische Übersicht:</MethodikP>
          <MethodikP>CM SAF / SARAH-2.1 → Solare Strahlungsdaten</MethodikP>
          <MethodikP>ECMWF / ERA5 → Meteorologische Daten</MethodikP>
          <MethodikP>
            European Commission / JRC / PVGIS → Berechnete PV-Leistung
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE → Datenvalidierung, zeitliche Aufbereitung und
            physikalische Speichersimulation
          </MethodikP>
          <MethodikFlowDiagram
            nodes={[
              {
                label: "CM SAF / SARAH-2.1",
                join: "ECMWF / ERA5",
              },
              { label: "PVGIS / JRC" },
              { label: "Datenvalidierung" },
              { label: "Zeitliche Aufbereitung" },
              { label: "Physical Kernel" },
            ]}
            caption="Herkunft und Verarbeitung der solaren und meteorologischen Eingangsdaten."
          />
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Standort und Dachflächenmodell">
        <MethodikSubSection title="Geografischer Standort">
          <MethodikP>
            Der geografische Standort der Photovoltaikanlage wird anhand der
            eingegebenen Adresse bestimmt.
          </MethodikP>
          <MethodikP>
            Die Geokodierung liefert geografische Koordinaten, die für die
            standortbezogene PVGIS-Abfrage verwendet werden.
          </MethodikP>
          <MethodikP>
            Für sämtliche Dachflächen einer Anlage werden dieselben
            Standortkoordinaten verwendet.
          </MethodikP>
          <MethodikP>
            Die geografischen Koordinaten ermöglichen eine standortbezogene
            Erzeugungsberechnung. Sie stellen jedoch keine geometrische
            Vermessung des Gebäudes oder eine objektspezifische
            Verschattungsanalyse dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Eingangsparameter einer Dachfläche">
          <MethodikP>
            Jede Dachfläche wird durch folgende Eingangsgrößen beschrieben:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "parameter", header: "Parameter" },
              { key: "symbol", header: "Symbol" },
              { key: "unit", header: "Einheit" },
            ]}
            rowHeaders
            rows={[
              [
                "Installierte PV-Nennleistung",
                <MethodikMath
                  key="pstc"
                  math={String.raw`P_{\mathrm{STC}}`}
                />,
                <DocLink key="kwp" href="/methodik/referenz#fb-pv-nennleistung">
                  kWp
                </DocLink>,
              ],
              [
                "Dachneigung",
                <MethodikMath key="beta" math={String.raw`\beta`} />,
                "°",
              ],
              [
                "Geografischer Azimut",
                <MethodikMath
                  key="alpha"
                  math={String.raw`\alpha_{\mathrm{geo}}`}
                />,
                "°",
              ],
              [
                "Breitengrad",
                <MethodikMath key="phi" math={String.raw`\varphi`} />,
                "°",
              ],
              [
                "Längengrad",
                <MethodikMath key="lambda" math={String.raw`\lambda`} />,
                "°",
              ],
            ]}
          />
          <MethodikP>
            Die installierte PV-Nennleistung wird für jede Dachfläche separat
            berücksichtigt.
          </MethodikP>
          <MethodikP>
            Die Neigung und Ausrichtung einer Dachfläche werden nicht mit den
            entsprechenden Werten anderer Dachflächen gemittelt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Azimutkonvention">
          <MethodikP>
            Die geografische Azimutkonvention von SPEICHERGRENZE verwendet
            Norden als Bezugspunkt. Die Winkel nehmen im Uhrzeigersinn zu.
          </MethodikP>
          <MethodikP>
            PVGIS verwendet für fest ausgerichtete Anlagen eine auf Süden
            bezogene Winkelkonvention.{" "}
            <MethodikCite n={3} citeId="pv-azimut" />
          </MethodikP>
          <MethodikP>
            Für gültige geografische Azimutwerte von 0° bis 359° ergibt sich:
          </MethodikP>
          <MethodikMath
            math={String.raw`\alpha_{\mathrm{PVGIS}} = \alpha_{\mathrm{geo}} - 180^\circ`}
            display
          />
          <MethodikTable
            columns={[
              { key: "direction", header: "Dachausrichtung" },
              {
                key: "geo",
                header: "Geografischer Azimut",
                numeric: true,
              },
              { key: "pvgis", header: "PVGIS-Azimut", numeric: true },
            ]}
            rowHeaders
            rows={[
              ["Nord", "0°", "−180°"],
              ["Nordost", "45°", "−135°"],
              ["Ost", "90°", "−90°"],
              ["Südost", "135°", "−45°"],
              ["Süd", "180°", "0°"],
              ["Südwest", "225°", "+45°"],
              ["West", "270°", "+90°"],
              ["Nordwest", "315°", "+135°"],
            ]}
          />
          <MethodikAzimuthDemo />
          <MethodikP>
            Die PVGIS-spezifische Winkelumrechnung verändert ausschließlich die
            Darstellung der Ausrichtung, nicht die physische Orientierung der
            Anlage.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Anlagen mit mehreren Dachflächen">
          <MethodikP>
            Für Anlagen mit mehreren unterschiedlich ausgerichteten oder
            geneigten Dachflächen wird für jede Dachfläche eine separate
            PVGIS-Erzeugungszeitreihe berechnet.
          </MethodikP>
          <MethodikP>
            Die zeitlich aufbereiteten Einzelprofile werden anschließend
            intervallweise addiert.
          </MethodikP>
          <MethodikMath
            math={String.raw`E_{\mathrm{PV},y,h} = \sum_r E_{\mathrm{PV},r,y,h}`}
            display
          />
          <MethodikP>Dabei bezeichnet:</MethodikP>
          <MethodikList
            items={[
              "r die jeweilige Dachfläche;",
              "y das historische Wetterjahr;",
              "h den Stundenindex;",
              "E_PV,r,y,h die Energie einer einzelnen Dachfläche im betrachteten Stundenintervall;",
              "E_PV,y,h die gesamte PV-Energie der Anlage im betrachteten Stundenintervall.",
            ]}
          />
          <MethodikP>Beispiel:</MethodikP>
          <MethodikTable
            columns={[
              { key: "roof", header: "Dachfläche" },
              {
                key: "power",
                header: "Installierte Leistung",
                numeric: true,
              },
              { key: "tilt", header: "Neigung", numeric: true },
              { key: "aspect", header: "PVGIS-Azimut", numeric: true },
            ]}
            rowHeaders
            rows={[
              ["Süd", "6 kWp", "30°", "0°"],
              ["Ost", "3 kWp", "25°", "−90°"],
              ["West", "3 kWp", "25°", "+90°"],
              ["Gesamt", "12 kWp", "–", "–"],
            ]}
          />
          <MethodikP>
            Durch die zeitlich aufgelöste Addition bleiben die unterschiedlichen
            Erzeugungscharakteristiken der einzelnen Dachflächen erhalten.
          </MethodikP>
          <MethodikP>
            Eine Ost-West-Anlage wird somit nicht als Anlage mit einer
            rechnerisch gemittelten Südausrichtung behandelt.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="PV-Erzeugungsmodell und Systemverluste">
        <MethodikSubSection title="Parameter der PVGIS-Abfrage">
          <MethodikTable
            columns={[
              { key: "parameter", header: "Parameter" },
              { key: "value", header: "Verwendeter Wert" },
            ]}
            rowHeaders
            rows={[
              ["PVGIS API", "Version 5.2"],
              ["API-Dienst", "seriescalc"],
              ["Strahlungsdatenbank", "PVGIS-SARAH2"],
              ["Beginn des Zeitraums", "2006"],
              ["Ende des Zeitraums", "2020"],
              ["PV-Technologie", "crystSi"],
              ["Systemverluste", "14 %"],
              ["Installierte Leistung", "Dachflächenspezifisch"],
              ["Neigung", "Dachflächenspezifisch"],
              ["Azimut", "Dachflächenspezifisch"],
              ["Standort", "Geografische Koordinaten"],
              ["Nachführung", "Fest ausgerichtete Anlage"],
              [
                "Geländehorizont",
                "Aktiv gemäß überprüfter API-Antwort",
              ],
              [
                "Montageart",
                "Free-standing gemäß überprüfter API-Antwort",
              ],
            ]}
          />
          <MethodikP>
            Die installierte Leistung, Neigung und Ausrichtung werden
            entsprechend den Benutzereingaben an PVGIS übergeben.
          </MethodikP>
          <MethodikP>
            Die übrigen festgelegten Parameter bilden die Grundlage des
            verwendeten allgemeinen PV-Erzeugungsmodells.
          </MethodikP>
          <MethodikP>
            Die Parameter <code>mountingplace</code>,{" "}
            <code>trackingtype</code> und <code>usehorizon</code> werden in der
            aktuellen Implementierung nicht ausdrücklich übergeben. Die in der
            Tabelle angegebenen Eigenschaften entsprechen den Metadaten der
            überprüften PVGIS-5.2-Referenzabfrage.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Physikalische Effekte und Systemverluste">
          <MethodikP>
            Die PVGIS-Erzeugungsberechnung berücksichtigt technologieabhängige
            Einflüsse auf die Modulleistung, darunter Einstrahlung, Temperatur
            und weitere im PVGIS-Modell abgebildete physikalische Effekte.
          </MethodikP>
          <MethodikP>
            Darüber hinaus verwendet SPEICHERGRENZE einen pauschalen
            PVGIS-Systemverlust von 14 %.
          </MethodikP>
          <MethodikP>
            Dieser Wert entspricht der Empfehlung des Joint Research Centre für
            die zusammengefasste Berücksichtigung weiterer Systemverluste und
            des durchschnittlichen Einflusses der Modulalterung.{" "}
            <MethodikCite n={4} citeId="pv-systemverlust" />
          </MethodikP>
          <MethodikP>
            Der Parameter ist nicht mit der Gesamtheit sämtlicher Verluste einer
            Photovoltaikanlage gleichzusetzen.
          </MethodikP>
          <MethodikP>
            Er ersetzt insbesondere keine individuelle Berechnung von
            Kabelverlusten, Wechselrichterkennlinien, Abregelungsverlusten oder
            der tatsächlichen Anlagenalterung.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Montageart und Modultemperatur">
          <MethodikP>
            Die Montageart beeinflusst die Wärmeabfuhr auf der Rückseite der
            PV-Module und damit deren Betriebstemperatur.
          </MethodikP>
          <MethodikP>
            PVGIS unterscheidet zwei vereinfachte thermische Montagefälle:
          </MethodikP>
          <MethodikP>
            <strong>Free-standing:</strong> Module mit vergleichsweise freier
            rückseitiger Luftzirkulation.
          </MethodikP>
          <MethodikP>
            <strong>Building-integrated:</strong> Module mit stark
            eingeschränkter beziehungsweise fehlender rückseitiger
            Luftzirkulation.
          </MethodikP>
          <MethodikP>
            Aufdachanlagen mit Hinterlüftung können zwischen diesen beiden
            idealisierten Montagefällen liegen.{" "}
            <MethodikCite n={2} citeId="pv-mounting" />
          </MethodikP>
          <MethodikP>
            Die aktuelle PVGIS-Abfrage von SPEICHERGRENZE verwendet gemäß der
            überprüften API-Antwort das Free-standing-Modell.
          </MethodikP>
          <MethodikAssumptionBox>
            <p>
              Dies ist eine vereinfachte thermische Modellannahme und keine
              individuelle Bestimmung der Hinterlüftung einer konkreten Anlage.
            </p>
          </MethodikAssumptionBox>
        </MethodikSubSection>

        <MethodikSubSection title="Energetische Systemgrenze">
          <MethodikP>
            Die von PVGIS bereitgestellte Erzeugungsenergie wird nach
            Berücksichtigung der PVGIS-Systemverluste als energetische
            Eingangsgröße für das physikalische Speichermodell verwendet.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE behandelt diese Eingangsgröße in der Energiebilanz
            als verfügbare PV-Energie am modellierten Versorgungsbus.
          </MethodikP>
          <MethodikP>
            Es erfolgt keine erneute pauschale Reduktion der PV-Erzeugung um 14
            %.
          </MethodikP>
          <MethodikP>
            Die Lade-, Entlade- und sonstigen Speicherverluste werden separat
            innerhalb des Batteriespeichermodells berücksichtigt.
          </MethodikP>
          <MethodikLimitsBox>
            <p>
              Diese Modellgrenze stellt keine detaillierte elektrische
              Nachbildung eines konkreten AC- oder DC-gekoppelten
              Wechselrichtersystems dar.
            </p>
          </MethodikLimitsBox>
          <MethodikP>
            Weiterführende Informationen sind in der Dokumentation des
            physikalischen Speichermodells vorgesehen.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Zeitliche Aufbereitung der Wetterdaten">
        <MethodikSubSection title="Ursprüngliche Zeitauflösung">
          <MethodikP>
            PVGIS liefert die berechnete PV-Leistung als stündliche Zeitreihe.
            Die Zeitstempel werden in koordinierter Weltzeit (UTC) angegeben.
          </MethodikP>
          <MethodikP>
            Das verwendete Feld <code>P</code> bezeichnet die berechnete
            PV-Ausgangsleistung in Watt.{" "}
            <MethodikCite n={[2, 8]} citeId="pv-leistung-p" />
          </MethodikP>
          <MethodikP>
            Bei den satellitenbasierten SARAH-Daten entspricht der ursprüngliche
            Einstrahlungswert einem bestimmten Beobachtungszeitpunkt innerhalb
            der Stunde. PVGIS verwendet diesen Wert als Näherung für die
            mittlere Einstrahlung der zugeordneten Stunde.{" "}
            <MethodikCite n={2} citeId="pv-sarah-naeherung" />
          </MethodikP>
          <MethodikP>
            Die zeitliche Zuordnung kann deshalb Minutenwerte enthalten, die vom
            vollen Stundenbeginn abweichen.
          </MethodikP>
          <MethodikP>
            In der Referenzabfrage für 48,5° nördlicher Breite und 10,8°
            östlicher Länge lagen die Zeitstempel beispielsweise bei{" "}
            <code>HH:10</code>.
          </MethodikP>
          <MethodikP>
            Dieser Minutenwert wird nicht als allgemeingültiger Zeitversatz für
            sämtliche geografischen Standorte vorausgesetzt.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Umrechnung von Leistung in Energie">
          <MethodikP>
            Die berechnete stündliche PV-Leistung wird als Näherung für die
            mittlere Leistung des zugeordneten Stundenintervalls verwendet.
          </MethodikP>
          <MethodikP>Die Umrechnung erfolgt gemäß:</MethodikP>
          <MethodikMath
            math={String.raw`E_{\mathrm{PV},h} = \left(\frac{P_{\mathrm{PV},h}}{1000}\right) \cdot \Delta t_h`}
            display
          />
          <MethodikP>mit:</MethodikP>
          <MethodikList
            items={[
              "E_PV,h: Energie des Stundenintervalls in kWh;",
              "P_PV,h: PV-Leistung in W;",
              "Δt_h: Intervalllänge von 1 h.",
            ]}
          />
          <MethodikP>Beispiel:</MethodikP>
          <MethodikExampleBox>
            <p>
              4.000 W · 1 h / 1.000 = 4,0{" "}
              <DocLink href="/methodik/referenz#einheiten-kw-kwp-kwh">
                kWh
              </DocLink>
            </p>
          </MethodikExampleBox>
          <MethodikP>
            Die so ermittelte Energie stellt einen aus der stündlichen
            PV-Leistungszeitreihe abgeleiteten Modellwert dar.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Umrechnung auf die lokale Zeitbasis">
          <MethodikP>
            Die UTC-Zeitstempel werden der Zeitzone Europe/Berlin zugeordnet.
          </MethodikP>
          <MethodikP>
            Anschließend erfolgt die Abbildung der Daten auf eine feste{" "}
            <DocLink href="/methodik/referenz#fb-modelljahr">
              Modelljahresstruktur
            </DocLink>{" "}
            mit 365 Tagen und 24 Stunden je Tag.
          </MethodikP>
          <MethodikP>
            Bei dieser Aufbereitung wird die lokale Stunde des jeweiligen
            Zeitstempels verwendet. Eine gesonderte zeitliche Modellierung des
            Minutenoffsets innerhalb des Stundenintervalls findet nicht statt.
          </MethodikP>
          <MethodikP>
            Die resultierenden Zeitreihen werden innerhalb der
            Speichersimulation über feste Zeitindizes verarbeitet.
          </MethodikP>
          <MethodikP>
            Die PV-Erzeugung und die modellierten Lastprofile werden auf einer
            gemeinsamen zeitlichen Rasterstruktur bereitgestellt.
          </MethodikP>
          <MethodikP>
            Diese gemeinsame Rasterstruktur ist jedoch nicht mit einer
            lückenlosen Rekonstruktion sämtlicher realer lokaler
            Kalenderzeitintervalle gleichzusetzen.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Sommer- und Winterzeit">
          <MethodikP>
            Das Modelljahr verwendet unabhängig von der Zeitumstellung eine
            feste Anzahl von Stunden.
          </MethodikP>
          <MethodikP>
            Beim Wechsel auf die Sommerzeit bleibt der nicht existierende lokale
            Stundenplatz mit null Energie belegt.
          </MethodikP>
          <MethodikP>
            Beim Wechsel auf die Winterzeit werden die Energiewerte der beiden
            gleich bezeichneten lokalen Stunden dem gleichen Modellstundenplatz
            zugeordnet und addiert.
          </MethodikP>
          <MethodikP>
            Dieses Verfahren erhält die Summe der zugeordneten PV-Energie,
            bildet jedoch nicht die tatsächliche Abfolge eines 23- oder
            25-stündigen Kalendertages nach.
          </MethodikP>
          <MethodikP>
            Es handelt sich um eine modelltechnische Zeitnormalisierung.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Schaltjahre">
          <MethodikP>
            Für die einheitliche Modelljahresstruktur wird der lokale 29.
            Februar aus den historischen PV-Zeitreihen entfernt.
          </MethodikP>
          <MethodikP>
            Die diesem Tag zugeordnete PV-Energie wird nicht auf andere Tage
            verteilt. Eine nachträgliche Normierung des Jahresertrags erfolgt
            nicht.
          </MethodikP>
          <MethodikP>
            Die Kalenderzuordnung der verbleibenden Tage bleibt erhalten.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "property", header: "Eigenschaft" },
              { key: "regular", header: "Reguläres Jahr", numeric: true },
              { key: "leap", header: "Schaltjahr", numeric: true },
            ]}
            rowHeaders
            rows={[
              ["Ursprüngliche UTC-Stunden", "8.760", "8.784"],
              ["Stunden des Modelljahres", "8.760", "8.760"],
              ["Viertelstunden des Modelljahres", "35.040", "35.040"],
            ]}
          />
          <MethodikP>
            Das verwendete Modelljahr ist somit eine vereinheitlichte
            Simulationsstruktur und nicht in jedem Fall ein vollständiges
            historisches Kalenderjahr.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Jahresgrenzen">
          <MethodikP>
            Die aktuelle Implementierung gruppiert die PVGIS-Zeitreihen zunächst
            nach UTC-Jahren.
          </MethodikP>
          <MethodikP>
            Bei der anschließenden Zuordnung zu lokalen Stunden kann der letzte
            UTC-Stundenwert eines Jahres aufgrund der lokalen Zeitverschiebung
            dem ersten Stundenplatz desselben Modelljahres zugeordnet werden.
          </MethodikP>
          <MethodikP>
            In der numerisch untersuchten Referenzabfrage betrug die betreffende
            PV-Energie null. Dadurch ergab sich für die untersuchte
            PV-Zeitreihe kein zusätzlicher Energieunterschied.
          </MethodikP>
          <MethodikP>
            Für andere meteorologische Größen kann eine solche Zuordnung
            relevant sein.
          </MethodikP>
          <MethodikP>
            Die derzeitige Modelljahresstruktur stellt daher keine vollständig
            kalenderjahrübergreifende Rekonstruktion lokaler Wetterzeitreihen
            dar.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Umrechnung in Viertelstundenwerte">
        <MethodikSubSection title="Zeitdiskretisierung">
          <MethodikP>
            Die physikalische Speichersimulation arbeitet mit einer festen
            Intervalllänge von 15 Minuten.
          </MethodikP>
          <MethodikP>
            Da die verwendeten PVGIS-Erzeugungsdaten stündlich vorliegen, wird
            die Energie eines Stundenintervalls gleichmäßig auf vier
            aufeinanderfolgende Viertelstundenintervalle verteilt.
          </MethodikP>
          <MethodikMath
            math={String.raw`E_{\mathrm{PV},h,j} = \frac{E_{\mathrm{PV},h}}{4}`}
            display
          />
          <MethodikP>mit j = 0, 1, 2, 3.</MethodikP>
          <MethodikP>
            Die Methode setzt eine konstante mittlere PV-Leistung innerhalb der
            zugeordneten Stunde voraus.
          </MethodikP>
          <MethodikP>
            Es erfolgt keine Interpolation zwischen benachbarten Stundenwerten
            und keine Rekonstruktion kurzfristiger Einstrahlungsschwankungen
            anhand zusätzlicher Wetterdaten.
          </MethodikP>
          <MethodikQuarterHourDemo />
        </MethodikSubSection>

        <MethodikSubSection title="Energieerhaltung">
          <MethodikP>
            Die Summe der vier Viertelstundenwerte entspricht der Energie des
            ursprünglichen Stundenintervalls:
          </MethodikP>
          <MethodikMath
            math={String.raw`\sum_{j=0}^{3} E_{\mathrm{PV},h,j} = E_{\mathrm{PV},h}`}
            display
          />
          <MethodikP>
            Für das aufbereitete Modelljahr gilt entsprechend:
          </MethodikP>
          <MethodikMath
            math={String.raw`\sum E_{\mathrm{PV},15\mathrm{min}} = \sum E_{\mathrm{PV},1\mathrm{h}}`}
            display
          />
          <MethodikP>
            Die Viertelstundenaufbereitung selbst verändert die zuvor
            aufbereitete Jahresenergiemenge nicht.
          </MethodikP>
          <MethodikP>
            Die Aussage zur Energieerhaltung bezieht sich auf die Umrechnung
            nach der beschriebenen Zeitnormalisierung. Zuvor entfernte
            Schaltagenergie ist darin nicht enthalten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Numerisches Beispiel">
          <MethodikTable
            columns={[
              { key: "interval", header: "Modellintervall" },
              {
                key: "power",
                header: "Mittlere Leistung",
                numeric: true,
              },
              { key: "energy", header: "Energie", numeric: true },
            ]}
            rowHeaders
            rows={[
              ["Stunde", "4,0 kW", "4,0 kWh"],
              ["Viertelstunde 1", "4,0 kW", "1,0 kWh"],
              ["Viertelstunde 2", "4,0 kW", "1,0 kWh"],
              ["Viertelstunde 3", "4,0 kW", "1,0 kWh"],
              ["Viertelstunde 4", "4,0 kW", "1,0 kWh"],
              ["Summe", "–", "4,0 kWh"],
            ]}
          />
        </MethodikSubSection>

        <MethodikSubSection title="Grenzen der zeitlichen Auflösung">
          <MethodikP>
            Die zeitliche Auflösung einer Simulation darf nicht mit der
            ursprünglichen Auflösung der zugrunde liegenden Wetterdaten
            gleichgesetzt werden.
          </MethodikP>
          <MethodikP>
            Die Viertelstundensimulation ermöglicht eine zeitlich
            differenziertere Abbildung des Speichers und der Lastprofile. Sie
            erzeugt jedoch keine zusätzlichen unabhängigen meteorologischen
            Beobachtungen.
          </MethodikP>
          <MethodikP>
            Kurzfristige Wolkenbewegungen, Leistungsspitzen und
            Erzeugungsschwankungen innerhalb einer Stunde werden durch das
            gleichmäßige Verteilungsverfahren nicht rekonstruiert.
          </MethodikP>
          <MethodikP>
            Das Verfahren kann deshalb die zeitliche Übereinstimmung von
            Erzeugung und Verbrauch beeinflussen.
          </MethodikP>
          <MethodikP>
            Wissenschaftliche Untersuchungen zeigen, dass die zeitliche
            Auflösung von Last- und Erzeugungsprofilen Auswirkungen auf die
            Ergebnisse von Eigenverbrauchs- und Speichersimulationen haben
            kann.{" "}
            <MethodikCite n={9} citeId="pv-zeitliche-aufloesung" />
          </MethodikP>
          <MethodikP>
            Diese Untersuchungen stellen keine direkte Validierung des
            C250-Kriteriums oder der konkreten Viertelstundenaufbereitung von
            SPEICHERGRENZE dar.
          </MethodikP>
          <MethodikTemporalDistributionDemo />
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Simulation historischer Wetterjahre">
        <MethodikSubSection title="Unabhängige Jahressimulationen">
          <MethodikP>
            SPEICHERGRENZE verwendet sämtliche historischen Wetterjahre von 2006
            bis 2020 separat.
          </MethodikP>
          <MethodikP>
            Die stündlichen beziehungsweise viertelstündlichen
            Erzeugungsprofile werden nicht vor der physikalischen Simulation zu
            einem gemeinsamen Durchschnittsprofil zusammengeführt.
          </MethodikP>
          <MethodikP>
            Für jedes Wetterjahr und jede untersuchte Speichergröße erfolgt eine
            eigenständige Simulation mit den für das Batteriespeichermodell
            vorgesehenen Anfangsbedingungen.
          </MethodikP>
          <MethodikP>
            Die daraus resultierenden jährlichen Kennzahlen werden anschließend
            über die betrachteten Wetterjahre aggregiert.
          </MethodikP>
          <MethodikP>
            Der arithmetische Mittelwert einer jährlichen Kennzahl X ergibt sich
            aus:
          </MethodikP>
          <MethodikMath
            math={String.raw`\bar{X} = \frac{1}{N} \sum_y X_y`}
            display
          />
          <MethodikP>mit N = 15.</MethodikP>
          <MethodikP>
            Für die technische Speicherdimensionierung werden die über die
            Wetterjahre gemittelten{" "}
            <DocLink href="/methodik/referenz#aequivalente-dc-vollzyklen">
              äquivalenten DC-Vollzyklen
            </DocLink>{" "}
            der jeweiligen Speichergröße verwendet.
          </MethodikP>
          <MethodikP>
            Dadurch bleiben die zeitlichen Unterschiede der historischen
            Erzeugungsverläufe während der eigentlichen physikalischen
            Simulation erhalten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Umfang der Batteriesimulationen">
          <MethodikP>
            Für die Untersuchung der Speichergrößen von 3 bis 30 kWh ergeben
            sich:
          </MethodikP>
          <MethodikList
            items={[
              "28 untersuchte Speichergrößen;",
              "15 historische Wetterjahre;",
              "420 Kombinationen aus Wetterjahr und Speichergröße;",
              "35.040 Zeitschritte je Jahressimulation;",
              "14.716.800 Zeitschritte für diese 420 Batteriesimulationen.",
            ]}
          />
          <MethodikP>
            Die Referenzberechnung ohne Speicher sowie zusätzliche Berechnungen
            für Elektromobilität und Robustheitsanalysen sind in diesem
            Rechenumfang nicht enthalten.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Historische Schwankungen der PV-Erzeugung">
          <MethodikP>
            Zur numerischen Veranschaulichung wurde eine
            PVGIS-5.2-Referenzabfrage mit folgenden Eingangsparametern
            untersucht:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "parameter", header: "Parameter" },
              { key: "value", header: "Wert" },
            ]}
            rowHeaders
            rows={[
              ["Breitengrad", "48,5° N"],
              ["Längengrad", "10,8° E"],
              ["PV-Nennleistung", "10 kWp"],
              ["Dachneigung", "30°"],
              ["Dachausrichtung", "Süd"],
              ["Systemverluste", "14 %"],
              ["Wetterdatensatz", "PVGIS-SARAH2"],
              ["Untersuchungszeitraum", "2006–2020"],
            ]}
          />
          <MethodikP>
            Die nach der beschriebenen Zeitaufbereitung ermittelten{" "}
            <DocLink href="/methodik/referenz#pv-jahresertrag">
              Jahreserträge
            </DocLink>{" "}
            betragen:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "year", header: "Wetterjahr", numeric: true },
              {
                key: "yield",
                header: "Jahresertrag in kWh",
                numeric: true,
              },
            ]}
            rows={PV_ERZEUGUNG_WEATHER_YEARS.map((row) => [
              String(row.year),
              formatPvErzeugungNumberDe(row.yieldKwh, 3),
            ])}
          />
          <MethodikP>
            Statistische Kennzahlen der betrachteten 15 Wetterjahre:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "metric", header: "Kennzahl" },
              { key: "value", header: "Wert", numeric: true },
            ]}
            rowHeaders
            rows={[
              [
                "Arithmetischer Mittelwert",
                `${formatPvErzeugungNumberDe(stats.meanKwh, 2)} kWh/a`,
              ],
              [
                "Median",
                `${formatPvErzeugungNumberDe(stats.medianKwh, 2)} kWh/a`,
              ],
              [
                "Minimum",
                `${formatPvErzeugungNumberDe(stats.minKwh, 2)} kWh/a`,
              ],
              [
                "Maximum",
                `${formatPvErzeugungNumberDe(stats.maxKwh, 2)} kWh/a`,
              ],
              [
                "Standardabweichung der betrachteten Jahre",
                `${formatPvErzeugungNumberDe(stats.populationStdDevKwh, 2)} kWh`,
              ],
              [
                "Variationskoeffizient",
                `${formatPvErzeugungNumberDe(stats.coefficientOfVariationPct, 2)} %`,
              ],
              [
                <DocLink
                  key="specific-yield"
                  href="/methodik/referenz#spezifischer-pv-ertrag"
                >
                  Mittlerer spezifischer PV-Ertrag
                </DocLink>,
                `${formatPvErzeugungNumberDe(stats.specificYieldKwhPerKwp, 2)} kWh/(kWp·a)`,
              ],
            ]}
          />
          <MethodikP>
            Die Differenz zwischen dem höchsten und dem niedrigsten untersuchten
            Jahresertrag beträgt{" "}
            {formatPvErzeugungNumberDe(stats.rangeKwh, 2)} kWh.
          </MethodikP>
          <MethodikP>
            Diese Werte beschreiben ausschließlich das untersuchte
            Referenzsystem und dessen historische Wetterzeitreihen.
          </MethodikP>
          <MethodikP>
            Sie stellen weder eine allgemeingültige Schwankungsbreite für
            Deutschland noch ein statistisches Prognoseintervall zukünftiger
            PV-Erträge dar.
          </MethodikP>
          <MethodikWetterjahreChart />
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Auswahl des repräsentativen Wetterjahres">
        <MethodikP>
          Für ausgewählte zeitlich aufgelöste Darstellungen verwendet
          SPEICHERGRENZE ein ertragsbezogen repräsentatives historisches
          Wetterjahr.
        </MethodikP>
        <MethodikP>
          Hierfür wird zunächst der arithmetische Mittelwert der Jahreserträge
          aller betrachteten Wetterjahre bestimmt.
        </MethodikP>
        <MethodikP>
          Anschließend wird das Wetterjahr ausgewählt, dessen Jahresertrag die
          geringste absolute Abweichung vom Mittelwert aufweist.
        </MethodikP>
        <MethodikMath
          math={String.raw`y_{\mathrm{rep}} = \operatorname*{arg\,min}_y \left|E_{\mathrm{PV},y} - \bar{E}_{\mathrm{PV}}\right|`}
          display
        />
        <MethodikP>
          Bei gleicher Abweichung wird das chronologisch frühere Jahr
          ausgewählt.
        </MethodikP>
        <MethodikP>Für das dargestellte Referenzsystem ergibt sich:</MethodikP>
        <MethodikTable
          columns={[
            { key: "metric", header: "Kennzahl" },
            { key: "value", header: "Wert", numeric: true },
          ]}
          rowHeaders
          rows={[
            [
              "Mittlerer PV-Jahresertrag",
              `${formatPvErzeugungNumberDe(stats.meanKwh, 2)} kWh`,
            ],
            ["Repräsentatives Wetterjahr", String(stats.representativeYear)],
            [
              "Jahresertrag des ausgewählten Jahres",
              `${formatPvErzeugungNumberDe(stats.representativeYieldKwh, 2)} kWh`,
            ],
            [
              "Abweichung vom Mittelwert",
              `${formatPvErzeugungNumberDe(stats.representativeDeltaKwh, 2)} kWh`,
            ],
            [
              "Relative Abweichung",
              `${formatPvErzeugungNumberDe(stats.representativeRelativeDeltaPct, 3)} %`,
            ],
          ]}
        />
        <MethodikP>
          Das ausgewählte Wetterjahr ist hinsichtlich seines Jahresertrags
          repräsentativ.
        </MethodikP>
        <MethodikP>
          Es muss jedoch nicht hinsichtlich der saisonalen Verteilung, einzelner
          Wetterperioden oder des zeitlichen Verlaufs der PV-Erzeugung
          repräsentativ sein.
        </MethodikP>
        <MethodikP>
          Es handelt sich nicht um ein nach meteorologischen Kriterien
          zusammengesetztes Typical Meteorological Year (TMY).
        </MethodikP>
        <MethodikP>
          Die Auswahl dient der zeitlich aufgelösten Ergebnisdarstellung.
        </MethodikP>
        <MethodikP>
          Die technische Speichergrenze wird weiterhin auf Grundlage aller 15
          historischen Wetterjahre bestimmt.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Datenintegrität und numerische Validierung">
        <MethodikSubSection title="Validierung der ursprünglichen PVGIS-Zeitreihen">
          <MethodikP>
            Eine fehlende PV-Erzeugungsinformation darf nicht mit einem
            physikalisch gültigen Erzeugungswert von null gleichgesetzt werden.
          </MethodikP>
          <MethodikP>
            SPEICHERGRENZE validiert deshalb die ursprünglichen PVGIS-Daten vor
            ihrer zeitlichen Normalisierung und vor dem Beginn der
            physikalischen Simulation.
          </MethodikP>
          <MethodikP>
            Für die angeforderten UTC-Wetterjahre werden insbesondere folgende
            Eigenschaften überprüft:
          </MethodikP>
          <MethodikList
            items={[
              "Vollständigkeit des angeforderten Zeitraums;",
              "genau ein Datensatz je erwartetem UTC-Stundenintervall;",
              "Gültigkeit der Kalenderzeitstempel;",
              "Zugehörigkeit zum angeforderten Zeitraum;",
              "Vorhandensein der PV-Leistung;",
              "numerische Gültigkeit der Leistungswerte;",
              "Ausschluss negativer Leistungswerte;",
              "Ausschluss mehrfach belegter UTC-Stundenintervalle.",
            ]}
          />
          <MethodikP>Ein numerischer Leistungswert von null ist zulässig.</MethodikP>
          <MethodikP>
            Fehlende, ungültige oder nicht numerische Leistungsinformationen
            werden nicht durch null ersetzt.
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "input", header: "Eingangsdaten" },
              { key: "behavior", header: "Verhalten" },
            ]}
            rowHeaders
            rows={[
              ["P = 0", "Gültig"],
              ["Fehlender Leistungswert", "Berechnung abgebrochen"],
              ["Negativer Leistungswert", "Berechnung abgebrochen"],
              ["Nicht endlicher Leistungswert", "Berechnung abgebrochen"],
              ["Fehlender UTC-Stundenwert", "Berechnung abgebrochen"],
              ["Doppelter UTC-Stundenwert", "Berechnung abgebrochen"],
              [
                "Vollständiges Schaltjahr",
                "Gültig, anschließende Modellnormalisierung",
              ],
            ]}
          />
        </MethodikSubSection>

        <MethodikSubSection title="Abbruch bei unvollständigen Eingangsgrößen">
          <MethodikP>
            Erfüllt eine PVGIS-Zeitreihe die Datenvalidierung nicht, wird die
            physikalische Hauptberechnung nicht durchgeführt.
          </MethodikP>
          <MethodikP>
            Dies gilt auch dann, wenn bei einer Anlage mit mehreren Dachflächen
            lediglich die Erzeugungszeitreihe einer einzelnen Dachfläche
            fehlerhaft ist.
          </MethodikP>
          <MethodikP>
            Aus einem solchen fehlerhaften Berechnungsvorgang wird keine
            erfolgreiche Speicherempfehlung abgeleitet und kein erfolgreicher
            Berechnungsdatensatz gespeichert.
          </MethodikP>
          <MethodikP>
            Die vorgesehene Modellnormalisierung von Schaltjahren sowie Sommer-
            und Winterzeit wird erst nach der Validierung der ursprünglichen
            UTC-Zeitreihen angewendet.
          </MethodikP>
          <MethodikP>
            Damit wird zwischen fehlerhaften Eingangsdaten und definierten
            Modelltransformationen unterschieden.
          </MethodikP>
          <MethodikP>
            Die Validierung prüft die strukturelle und numerische Integrität der
            Daten. Sie ist keine unabhängige messtechnische Überprüfung der
            meteorologischen Richtigkeit jedes einzelnen PVGIS-Wertes.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Numerische Überprüfung der Zeitaufbereitung">
          <MethodikP>
            Für die dargestellte Referenzanlage wurden insgesamt 131.496
            ursprüngliche Stundenwerte untersucht.
          </MethodikP>
          <MethodikP>Davon entfallen:</MethodikP>
          <MethodikList
            items={[
              "11 reguläre Jahre mit jeweils 8.760 Stunden;",
              "4 Schaltjahre mit jeweils 8.784 Stunden.",
            ]}
          />
          <MethodikP>
            Die Energieerhaltung nach der zeitlichen Normalisierung und bei der
            anschließenden Viertelstundenaufbereitung wurde numerisch überprüft.
          </MethodikP>
          <MethodikP>
            Für die entfernten lokalen Schaltage ergeben sich:
          </MethodikP>
          <MethodikTable
            columns={[
              { key: "year", header: "Schaltjahr", numeric: true },
              {
                key: "energy",
                header: "Entfernte PV-Energie",
                numeric: true,
              },
            ]}
            rows={[
              ["2008", "10,246 kWh"],
              ["2012", "27,221 kWh"],
              ["2016", "6,092 kWh"],
              ["2020", "20,320 kWh"],
              ["Summe", "63,879 kWh"],
            ]}
          />
          <MethodikP>
            Dies entspricht rund 0,039 % der ursprünglichen PV-Energiemenge über
            den gesamten untersuchten Zeitraum.
          </MethodikP>
          <MethodikP>
            Dieser Wert ist standort- und anlagenspezifisch. Er erlaubt keine
            allgemeingültige Aussage über den Einfluss der Schaltagbehandlung
            auf die technische Speichergrenze.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Überprüfung der numerischen Äquivalenz">
          <MethodikP>
            Im Rahmen der Weiterentwicklung der Eingangsvalidierung wurde die
            Berechnung vor und nach Einführung der strengeren Datenprüfung
            anhand derselben gespeicherten PVGIS-Referenzdaten verglichen.
          </MethodikP>
          <MethodikP>
            Bei unveränderten Last- und Modellparametern wurde für die
            überprüfte Referenzberechnung eine bitidentische Übereinstimmung der
            relevanten PV-Zeitreihen und Berechnungsergebnisse festgestellt.
          </MethodikP>
          <MethodikP>
            Die zusätzliche Eingangsvalidierung änderte somit die Ergebnisse
            dieser gültigen Referenzberechnung nicht.
          </MethodikP>
          <MethodikP>
            Die numerische Überprüfung stellt eine softwaretechnische
            Validierung des untersuchten Verarbeitungspfades dar. Sie ersetzt
            keinen Vergleich mit langfristigen Messdaten einer realen
            PV-Speicheranlage.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Verwendung und Reproduzierbarkeit der PV-Zeitreihen">
        <MethodikSubSection title="Hauptberechnung und Robustheitsanalyse">
          <MethodikP>
            Die aufbereiteten PV-Erzeugungszeitreihen werden sowohl in der
            Hauptberechnung als auch in den zugehörigen Robustheitsanalysen
            verwendet.
          </MethodikP>
          <MethodikP>
            Bei einer Robustheitsanalyse werden die gespeicherten
            PV-Erzeugungszeitreihen erneut verwendet, während die dafür
            vorgesehenen Lastprofile variiert werden.
          </MethodikP>
          <MethodikP>
            Dadurch bleibt die PV-Erzeugungsgrundlage innerhalb der betreffenden
            Robustheitsuntersuchung unverändert.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Speicherung der Wetterzeitreihen">
          <MethodikP>
            Für die Wiederverwendung werden die aufbereiteten PV-Zeitreihen
            gemeinsam mit technischen Metadaten in einem Wetterdatenartefakt
            gespeichert.
          </MethodikP>
          <MethodikP>
            Die numerischen Werte werden in einem Float64-basierten Format
            abgelegt.
          </MethodikP>
          <MethodikP>
            Ein SHA-256-Prüfwert dient der Überprüfung der Datenintegrität im
            vorgesehenen Speicher- und Wiederverwendungspfad.
          </MethodikP>
          <MethodikP>
            Für die überprüfte Wiederverwendung der gespeicherten
            PV-Zeitreihen wurde eine bitidentische Übereinstimmung nachgewiesen.
          </MethodikP>
        </MethodikSubSection>

        <MethodikSubSection title="Grenzen langfristiger Reproduzierbarkeit">
          <MethodikP>
            Bei einer vollständig neuen Hauptberechnung werden die benötigten
            PVGIS-Daten erneut abgerufen.
          </MethodikP>
          <MethodikP>
            Änderungen an externen Datenquellen, Berechnungsdiensten oder deren
            Implementierungen können deshalb bei zukünftigen Abrufen zu
            abweichenden Ergebnissen führen.
          </MethodikP>
          <MethodikP>
            Die Wiederverwendung einer gespeicherten PV-Zeitreihe ist von einem
            erneuten externen Datenabruf zu unterscheiden.
          </MethodikP>
          <MethodikP>
            Das derzeitige Wetterdatenartefakt enthält zudem nicht sämtliche
            Metadaten einer vollständigen wissenschaftlichen Archivierung der
            ursprünglichen PVGIS-Abfrage.
          </MethodikP>
          <MethodikP>
            Die vollständige langfristige Reproduzierbarkeit setzt neben
            identischen Eingangsdaten auch die Kenntnis der jeweiligen
            Berechnungsverfahren und Modellversionen voraus.
          </MethodikP>
        </MethodikSubSection>
      </MethodikSection>

      <MethodikSection title="Modellannahmen und Modellgrenzen">
        <MethodikTable
          columns={[
            { key: "property", header: "Eigenschaft" },
            {
              key: "assumption",
              header: "Modellannahme oder Modellgrenze",
            },
          ]}
          rowHeaders
          rows={[
            ["Historische Wetterjahre", "Keine konkrete Zukunftsprognose"],
            ["PVGIS-SARAH2", "Festgelegte externe Datengrundlage"],
            ["Zeitraum 2006–2020", "Festgelegte Modellauswahl"],
            [
              "PV-Technologie",
              "Allgemeines kristallines Siliziummodell",
            ],
            ["Systemverluste", "Pauschaler Parameter von 14 %"],
            ["Montageart", "Vereinfachtes Free-standing-Modell"],
            ["Wetterdatenauflösung", "Stündliche Ausgangsdaten"],
            ["Simulationsauflösung", "15 Minuten"],
            [
              "Viertelstundenaufbereitung",
              "Gleichmäßige Energieverteilung innerhalb der Stunde",
            ],
            ["Schaltage", "Entfernung ohne energetische Umverteilung"],
            ["Zeitumstellung", "Feste Modelljahresstruktur"],
            [
              "Jahresgrenzen",
              "Vereinfachte Zuordnung lokaler Stunden innerhalb des UTC-Jahres",
            ],
            [
              "Geländehorizont",
              "Gemäß der überprüften PVGIS-Konfiguration berücksichtigt",
            ],
            [
              "Objektnahe Verschattung",
              "Keine individuelle dreidimensionale Analyse",
            ],
            [
              "Anlagenkomponenten",
              "Keine individuelle Wechselrichter- oder Modulkennlinie",
            ],
            [
              "Wechselrichterbegrenzung",
              "Keine zusätzliche komponentenspezifische Clipping-Simulation",
            ],
            [
              "Schnee und Verschmutzung",
              "Keine individuelle zeitaufgelöste Modellierung",
            ],
            [
              "PV-Normierung",
              "Keine nachträgliche Anpassung an einen gemessenen Jahresertrag",
            ],
            [
              "Repräsentatives Wetterjahr",
              "Auswahl anhand des Jahresertrags",
            ],
            [
              "Datenvalidierung",
              "Strukturelle und numerische Prüfung, keine messtechnische Wettervalidierung",
            ],
          ]}
        />
        <MethodikP>
          Die Bedeutung der zeitlichen Diskretisierung für das konkrete
          C250-Ergebnis wurde bisher nicht durch eine umfassende
          Sensitivitätsanalyse mit unabhängigen hochaufgelösten PV-Messdaten
          bestimmt.
        </MethodikP>
        <MethodikP>
          SPEICHERGRENZE stellt eine physikalisch orientierte Simulations- und
          Dimensionierungsmethode dar. Die Ergebnisse sind als modellbasierte
          technische Abschätzung und nicht als Garantie für den tatsächlichen
          Betrieb einer konkreten Anlage zu verstehen.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Weiterführende Dokumentation">
        <ul className="max-w-reading space-y-2">
          {[
            ["/methodik", "Methodik – Übersicht"],
            ["/methodik/referenz#pv-jahresertrag", "Technische Referenz – Kennzahlen"],
            ["/methodik/referenz#f-02", "Technische Referenz – Formeln"],
            ["/methodik/referenz#fb-spezifischer-pv-ertrag", "Technische Referenz – Fachbegriffe"],
            ["/methodik/referenz#einheiten-kw-kwp-kwh", "Technische Referenz – Einheiten"],
            ["/methodik/haushaltslastprofil-h25", "Haushaltslastprofil H25"],
            ["/methodik/elektroauto-ladeprofil", "Elektroauto-Ladeprofil"],
          ].map(([href, label]) => (
            <li key={href} className="methodik-body flex items-start gap-2.5">
              <span
                className="mt-[0.65em] h-1 w-1 shrink-0 rounded-full bg-accent"
                aria-hidden
              />
              <DocLink href={href}>{label}</DocLink>
            </li>
          ))}
        </ul>
        <MethodikP>
          Verweise auf weitere technische Dokumente dürfen erst als aktive Links
          eingebunden werden, wenn die entsprechenden Dokumente und Ziel-Anker
          tatsächlich existieren.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Quellen und Literatur">
        <MethodikBibliography
          sources={PV_ERZEUGUNG_SOURCES}
          backlinks={PV_ERZEUGUNG_BACKLINKS}
        />
      </MethodikSection>
    </MethodikArticle>
  );
}
