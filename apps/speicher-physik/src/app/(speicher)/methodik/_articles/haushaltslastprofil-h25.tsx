import { getMethodologySourceById } from "@pv-methodology/registry";

import { MethodikArticle } from "@/components/methodik/MethodikArticle";
import { MethodikInfoBox } from "@/components/methodik/MethodikCallouts";
import {
  MethodikList,
  MethodikP,
  MethodikSection,
} from "@/components/methodik/MethodikSection";
import type { MethodikArticleMeta } from "@/lib/methodik/catalog";

const SOURCE_ID = "bdew-h25-dynamized-v1";

export function HaushaltslastprofilH25Article({
  article,
}: {
  article: MethodikArticleMeta;
}) {
  const source = getMethodologySourceById(SOURCE_ID);

  return (
    <MethodikArticle article={article}>
      <MethodikSection title="Warum ich H25 verwende">
        <MethodikP>
          Für den Haushaltsstrom brauche ich einen zeitlichen Verlauf. Die
          Jahresabrechnung sagt nur, wie viele Kilowattstunden im Jahr
          anfallen. Sie sagt nicht, wann.
        </MethodikP>
        <MethodikP>
          Ich verwende dafür das BDEW-Standardlastprofil H25. Es ist ein
          standardisiertes Profil für Haushalte, abgeleitet aus
          Bilanzierungsdaten, und kein gemessener Lastgang der einzelnen
          Wohnung. Wärmepumpe und Elektroauto rechne ich getrennt. H25 deckt
          nur den übrigen Haushaltsstrom ab.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Warum die Simulation in 15-Minuten-Schritten rechnet">
        <MethodikP>
          Die H25-Profile liegen in 96 Viertelstundenwerten je Typtag vor. Ich
          übernehme diese Auflösung, statt sie zuerst auf Stunden zu mitteln.
        </MethodikP>
        <MethodikP>
          Die Batterie reagiert auf kurze Überschüsse und Defizite. Ein
          Stundenmittel kann einen Überschuss und einen Fehlbetrag innerhalb
          derselben Stunde gegeneinander verrechnen. In 15-Minuten-Schritten
          bleibt beides getrennt. PVGIS liefert die Erzeugung weiterhin
          stündlich. Ich verteile jede Stunde energieerhaltend auf vier gleiche
          Viertelstunden und erfinde dabei keine feineren Wetterdaten.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Was die saisonale Dynamisierung bewirkt">
        <MethodikP>
          Die BDEW-Anwendungshilfe vom 17.03.2025 enthält eine
          Dynamisierungsfunktion. Sie multipliziert die Typtagwerte mit einem
          Faktor, der vom Tag im Jahr abhängt. Im Sommer wird die Haushaltslast
          kleiner, im Winter größer.
        </MethodikP>
        <MethodikP>
          Ich wende diese Funktion auf die Haushaltsreihe an, bevor ich sie auf
          den Jahresverbrauch normiere. Wärmepumpe, Elektroauto, PV-Erzeugung
          und der Batterie-Kernel bleiben unverändert.
        </MethodikP>
        <MethodikInfoBox title="Keine vollständige Kalenderabbildung">
          <MethodikP>
            Ich lege Werktagsfeiertage nicht auf die Feiertagsklasse um. Der
            29. Februar entfällt. Jeder Modelltag hat 96 Intervalle, auch an
            Tagen mit Zeitumstellung. Das ist eine feste Modellentscheidung und
            keine vollständige Umsetzung der Anwendungshilfe.
          </MethodikP>
        </MethodikInfoBox>
      </MethodikSection>

      <MethodikSection title="Warum der Jahresverbrauch gleich bleibt">
        <MethodikP>
          Die Dynamisierung ändert die Gewichte der Tage. Danach teile ich
          jeden Viertelstundenwert durch die Summe der dynamisierten Reihe und
          multipliziere mit dem eingegebenen Jahresverbrauch.
        </MethodikP>
        <MethodikP>
          Bei 5.000 kWh Haushaltsstrom ergeben alle 35.040 Intervalle zusammen
          wieder 5.000 kWh. Geändert hat sich nur, wann diese Energie im Jahr
          liegt.
        </MethodikP>
      </MethodikSection>

      <MethodikSection title="Grenzen eines Standardprofils">
        <MethodikList
          items={[
            "H25 beschreibt keinen einzelnen Haushalt und keine gemessene Wohnung.",
            "Kochen, Waschen und Anwesenheit können vom Profil abweichen.",
            "Die Dynamisierung ist eine saisonale Umverteilung, keine Prognose des nächsten Winters.",
            "Ältere gespeicherte Berichte ohne Kennung bleiben bei H25 ohne Dynamisierung und werden nicht neu berechnet.",
          ]}
        />
        {source?.url ? (
          <MethodikP>
            Quelle: {source.organization}, {source.title}.{" "}
            <a
              href={source.url}
              className="font-semibold text-accent underline underline-offset-4"
            >
              {source.title}
            </a>
          </MethodikP>
        ) : null}
      </MethodikSection>
    </MethodikArticle>
  );
}
