import type { MethodikBacklink } from "@/components/methodik/MethodikBibliography";
import {
  MethodikExampleBox,
  MethodikSourceBox,
} from "@/components/methodik/MethodikCallouts";
import { MethodikCite } from "@/components/methodik/MethodikCite";
import { MethodikMath } from "@/components/methodik/MethodikMath";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
  MethodikSubSection,
} from "@/components/methodik/MethodikSection";
import { MethodikTable } from "@/components/methodik/MethodikTable";

export const REFERENZ_EINHEITEN_BACKLINKS: readonly MethodikBacklink[] = [
  { sourceNumber: 9, citeId: "einheiten-bipm", label: "Einheiten – SI" },
  {
    sourceNumber: 12,
    citeId: "einheiten-nist-kwh",
    label: "Einheiten – Energie",
  },
] as const;

export function ReferenzEinheitenSections() {
  return (
    <MethodikSection id="einheiten" title="Einheiten">
      <MethodikP>
        Die verwendeten physikalischen Einheiten orientieren sich am
        Internationalen Einheitensystem (SI) sowie an den in der Elektrotechnik,
        Photovoltaik und Energietechnik gebräuchlichen ergänzenden Schreibweisen.
        <MethodikCite n={9} citeId="einheiten-bipm" />
      </MethodikP>
      <MethodikSourceBox>
        <MethodikP>
          Bureau International des Poids et Mesures (BIPM), The International
          System of Units, SI Brochure.
        </MethodikP>
      </MethodikSourceBox>

      <MethodikSubSection
        id="einheiten-elektrische-leistung"
        title="Elektrische Leistung"
      >
        <MethodikTable
          columns={[
            { key: "symbol", header: "Symbol" },
            { key: "name", header: "Bezeichnung" },
            { key: "meaning", header: "Bedeutung" },
          ]}
          rows={[
            ["W", "Watt", "Elektrische Leistung"],
            ["kW", "Kilowatt", "1.000 W"],
            ["Wp", "Watt peak", "PV-Nennleistung unter STC"],
            ["kWp", "Kilowatt peak", "1.000 Wp"],
          ]}
        />
        <MethodikP>W und kW sind Leistungseinheiten.</MethodikP>
        <MethodikP>
          Wp und kWp kennzeichnen die unter definierten Standard-Testbedingungen
          bestimmte PV-Nennleistung. Das zusätzliche p bezeichnet die
          Referenzbedingung und keine eigenständige physikalische Dimension.
        </MethodikP>
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-elektrische-energie"
        title="Elektrische Energie"
      >
        <MethodikTable
          columns={[
            { key: "symbol", header: "Symbol" },
            { key: "name", header: "Bezeichnung" },
            { key: "meaning", header: "Bedeutung" },
          ]}
          rows={[
            ["J", "Joule", "SI-Einheit der Energie"],
            ["Wh", "Wattstunde", "3.600 J"],
            ["kWh", "Kilowattstunde", "1.000 Wh"],
            ["MWh", "Megawattstunde", "1.000 kWh"],
          ]}
        />
        <MethodikP>Es gilt:</MethodikP>
        <MethodikMath
          display
          math={String.raw`1\;\mathrm{kWh}=3{,}6\;\mathrm{MJ}`}
        />
        <MethodikP>
          In SPEICHERGRENZE werden elektrische Energie und nutzbare
          Speicherkapazität überwiegend in Kilowattstunden angegeben.
          <MethodikCite n={12} citeId="einheiten-nist-kwh" />
        </MethodikP>
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-energiebezogene-kennzahlen"
        title="Energiebezogene Kennzahlen"
      >
        <MethodikTable
          columns={[
            { key: "symbol", header: "Symbol" },
            { key: "meaning", header: "Bedeutung" },
          ]}
          rows={[
            ["kWh/a", "Jährliche Energiemenge"],
            ["kWh/Jahr", "Jährliche Energiemenge"],
            ["kWh/(kWp · a)", "Spezifischer PV-Jahresertrag"],
            ["kWh/100 km", "Spezifischer Fahrenergieverbrauch"],
            ["kWh/m²", "Energie bezogen auf eine Fläche"],
            ["W/m²", "Leistung bezogen auf eine Fläche"],
          ]}
        />
        <MethodikP>
          Die in Ergebnisdarstellungen verwendete Kurzschreibweise kWh/kWp
          bezeichnet beim spezifischen Jahresertrag die auf ein Jahr bezogene
          PV-Energie je installierter PV-Nennleistung.
        </MethodikP>
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-elektrische-grundgroessen"
        title="Elektrische Grundgrößen"
      >
        <MethodikTable
          columns={[
            { key: "symbol", header: "Symbol" },
            { key: "name", header: "Bezeichnung" },
            { key: "meaning", header: "Bedeutung" },
          ]}
          rows={[
            ["A", "Ampere", "Elektrische Stromstärke"],
            ["V", "Volt", "Elektrische Spannung"],
            ["Hz", "Hertz", "Frequenz"],
          ]}
        />
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-zeit-geometrie-temperatur"
        title="Zeit, Geometrie und Temperatur"
      >
        <MethodikTable
          columns={[
            { key: "symbol", header: "Symbol" },
            { key: "name", header: "Bezeichnung" },
          ]}
          rows={[
            ["s", "Sekunde"],
            ["min", "Minute"],
            ["h", "Stunde"],
            ["d", "Tag"],
            ["a", "Jahr"],
            ["m", "Meter"],
            ["km", "Kilometer"],
            ["m²", "Quadratmeter"],
            ["°", "Winkelgrad"],
            ["°C", "Grad Celsius"],
            ["K", "Kelvin"],
          ]}
        />
        <MethodikP>
          Ein Modelljahr entspricht in SPEICHERGRENZE 365 Tagen beziehungsweise
          8.760 Stunden.
        </MethodikP>
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-relative-statistische-groessen"
        title="Relative und statistische Größen"
      >
        <MethodikTable
          columns={[
            { key: "symbol", header: "Symbol" },
            { key: "meaning", header: "Bedeutung" },
          ]}
          rows={[
            ["%", "Prozent"],
            ["pp", "Prozentpunkte"],
            ["1/a", "Anzahl beziehungsweise Rate pro Jahr"],
            ["–", "Dimensionslose Größe"],
          ]}
        />
        <MethodikP>
          Wirkungsgrade und relative Ladezustände sind dimensionslose Größen.
          Sie können beispielsweise als Dezimalzahl oder Prozentwert dargestellt
          werden.
        </MethodikP>
        <MethodikMath display math={String.raw`0{,}98=98\,\%`} />
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-kw-kwp-kwh"
        title="Unterschied zwischen kW, kWp und kWh"
      >
        <MethodikP>Kilowatt (kW) beschreibt eine Leistung.</MethodikP>
        <MethodikP>
          Kilowatt peak (kWp) bezeichnet die Nennleistung einer
          Photovoltaikanlage unter definierten Prüfbedingungen.
        </MethodikP>
        <MethodikP>
          Kilowattstunde (kWh) beschreibt eine Energiemenge.
        </MethodikP>

        <MethodikExampleBox title="Leistung und Energie">
          <MethodikP>
            Ein Verbraucher mit einer konstanten Leistung von 2&nbsp;kW benötigt
            innerhalb von drei Stunden:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E=2\;\mathrm{kW}\cdot3\;\mathrm{h}=6\;\mathrm{kWh}`}
          />
        </MethodikExampleBox>

        <MethodikExampleBox title="PV-Nennleistung und Jahresertrag">
          <MethodikP>
            Eine Photovoltaikanlage mit 10&nbsp;kWp und einem spezifischen
            Jahresertrag von 980&nbsp;kWh/(kWp · a) erzeugt rechnerisch:
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`E_{\mathrm{PV},a}=10\cdot980=9\,800\;\mathrm{kWh/a}`}
          />
        </MethodikExampleBox>

        <MethodikExampleBox title="Speicherleistung und Speicherkapazität">
          <MethodikP>
            Ein Batteriespeicher mit einer nutzbaren Kapazität von 10&nbsp;kWh
            und einer konstanten Entladeleistung von 5&nbsp;kW könnte unter
            idealisierten verlustfreien Bedingungen rechnerisch zwei Stunden
            lang Energie abgeben.
          </MethodikP>
          <MethodikMath
            display
            math={String.raw`t=\frac{10\;\mathrm{kWh}}{5\;\mathrm{kW}}=2\;\mathrm{h}`}
          />
          <MethodikP>
            In der tatsächlichen Modellrechnung werden unter anderem die
            Wirkungsgrade und die konfigurierte Notstromreserve berücksichtigt.
          </MethodikP>
        </MethodikExampleBox>
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-prozent-prozentpunkte"
        title="Prozent und Prozentpunkte"
      >
        <MethodikP>Prozentwerte beschreiben relative Anteile.</MethodikP>
        <MethodikP>
          Prozentpunkte beschreiben die absolute Differenz zwischen zwei
          Prozentwerten.
        </MethodikP>
        <MethodikExampleBox>
          <MethodikP>Autarkiegrad ohne Speicher: 40&nbsp;%.</MethodikP>
          <MethodikP>Autarkiegrad mit Speicher: 60&nbsp;%.</MethodikP>
          <MethodikP>Absolute Veränderung:</MethodikP>
          <MethodikMath
            display
            math={String.raw`60\,\%-40\,\%=20\;\mathrm{pp}`}
          />
          <MethodikP>Relative Veränderung:</MethodikP>
          <MethodikMath
            display
            math={String.raw`\frac{60-40}{40}\cdot100=50\,\%`}
          />
          <MethodikP>
            Der Autarkiegrad steigt in diesem Beispiel um 20 Prozentpunkte
            beziehungsweise relativ um 50&nbsp;%.
          </MethodikP>
          <MethodikP>
            Diese beiden Aussagen sind mathematisch nicht gleichbedeutend.
          </MethodikP>
        </MethodikExampleBox>
      </MethodikSubSection>

      <MethodikSubSection
        id="einheiten-schreibweise-rundung"
        title="Schreibweise und Rundung"
      >
        <MethodikP>
          Für die deutschsprachige Ergebnisdarstellung wird ein Dezimalkomma
          verwendet.
        </MethodikP>
        <MethodikP>
          Zwischen Zahlenwert und physikalischer Einheit steht grundsätzlich ein
          Leerzeichen. Bei Winkelangaben wird das Gradzeichen unmittelbar an den
          Zahlenwert angeschlossen.
        </MethodikP>
        <MethodikP>Beispiele:</MethodikP>
        <MethodikList
          items={[
            "10 kWh",
            "5 kW",
            "97,02 %",
            "230 V",
            "35°",
            "25 °C",
          ]}
        />
        <MethodikP>
          Angezeigte Ergebniswerte können entsprechend den jeweiligen
          Darstellungsregeln gerundet sein.
        </MethodikP>
        <MethodikP>
          Die Rundung der Ergebnisdarstellung ist von der numerischen Berechnung
          zu unterscheiden.
        </MethodikP>
      </MethodikSubSection>
    </MethodikSection>
  );
}
