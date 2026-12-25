import { InfoBackButton } from "@/components/info/InfoBackButton";
import { InfoPageHeader } from "@/components/info/InfoPageHeader";

export default function DatenschutzPage() {
  return (
    <div className="hub-workspace">
      <InfoPageHeader title="Datenschutz" />
      <article className="hub-panel">
        <div className="hub-document">
          <section>
            <h2>Einleitung</h2>
            <p>
              Bei PVNAVIGATOR_ verarbeiten wir personenbezogene Daten nur, soweit das für unsere Photovoltaik- und
              Energieanalyseleistungen nötig ist. Die folgenden Angaben beschreiben den wesentlichen Umgang mit Ihren
              Daten in einer für ein frühes SaaS-Angebot angemessen kompakten Form.
            </p>
          </section>

          <section>
            <h2>Verantwortlicher</h2>
            <address>
              Anton Rudenko
              <br />
              Branderstraße 44
              <br />
              86154 Augsburg
              <br />
              E-Mail: <a href="mailto:info@pvnavigator.de">info@pvnavigator.de</a>
            </address>
          </section>

          <section>
            <h2>Verarbeitete Daten</h2>
            <p>Je nach Nutzung der Plattform können insbesondere folgende Datenkategorien vorkommen:</p>
            <ul>
              <li>E-Mail-Adresse</li>
              <li>Adressdaten</li>
              <li>Verbrauchsdaten</li>
              <li>Angaben zu Photovoltaik und Wärmepumpe</li>
              <li>technische Nutzungsdaten (z.&nbsp;B. Log- und Geräteinformationen, soweit erforderlich)</li>
            </ul>
          </section>

          <section>
            <h2>Zweck der Verarbeitung</h2>
            <p>Die Daten verwenden wir insbesondere für:</p>
            <ul>
              <li>Berechnung technischer Analysen</li>
              <li>Wirtschaftlichkeitsberechnungen</li>
              <li>Betrieb und Sicherheit Ihres Nutzerkontos</li>
              <li>Verbesserung, Stabilität und Weiterentwicklung der Plattform</li>
            </ul>
          </section>

          <section>
            <h2>Eingesetzte Dienste</h2>
            <p>
              Für Hosting und Auslieferung setzen wir <strong>Vercel</strong> ein. Authentifizierung, Datenbank und
              verwandte Funktionen werden über <strong>Supabase</strong> bereitgestellt. Für solare Einstrahlungs- und
              PV-Standortdaten greifen wir auf <strong>PVGIS</strong> der Gemeinsamen Forschungsstelle der
              Europäischen Kommission zurück; dabei übermittelt unser Server nur die Koordinaten des Standorts. Für
              Karten und die Ermittlung von Koordinaten nutzen wir Dienste von <strong>Google</strong>, zum Schutz
              vor automatisierten Anfragen <strong>Vercel BotID</strong>. Die folgenden Abschnitte beschreiben diese
              Verarbeitungen im Einzelnen.
            </p>
          </section>

          <section>
            <h2>Hosting und Protokolldaten (Vercel)</h2>
            <p>
              Unsere Anwendungen werden bei der Vercel Inc. (USA) betrieben. Bei jedem Aufruf verarbeitet Vercel
              technisch notwendige Verbindungsdaten, insbesondere Ihre IP-Adresse, Datum und Uhrzeit, die
              aufgerufene Adresse und Angaben zu Ihrem Browser. Das ist erforderlich, um die Seiten auszuliefern und
              den Betrieb abzusichern. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO; unser berechtigtes Interesse
              liegt in einem sicheren und stabilen Betrieb. Für die Daten, die bei der Nutzung des Dienstes entstehen,
              ist Vercel nach eigenen Angaben selbst Verantwortlicher; Einzelheiten enthält die{" "}
              <a href="https://vercel.com/legal/privacy-notice" target="_blank" rel="noopener noreferrer">
                Datenschutzerklärung von Vercel
              </a>
              .
            </p>
          </section>

          <section>
            <h2>Schutz der Adresssuche vor automatisierten Anfragen (Vercel BotID)</h2>
            <p>
              Die Adresssuche der Gebäudeanalyse (pvshadow.pvnavigator.de) ist mit Vercel BotID in der
              Basis-Variante geschützt. Vor einer Adresssuche löst ein Skript in Ihrem Browser eine technische
              Prüfaufgabe; das Ergebnis wird mit der Anfrage an unseren Server gesendet und von Vercel geprüft.
              Anfragen, die als automatisiert erkannt werden, lehnen wir ab. In diesem Fall können Sie Ihr Gebäude
              direkt auf der Karte markieren. Nach unserer Prüfung im Browser setzt die Prüfung keine Cookies und
              legt keine Daten im lokalen Speicher Ihres Browsers ab.
            </p>
            <ul>
              <li>Zweck: Schutz vor Missbrauch und vor automatisierten Massenabfragen, Begrenzung der Kosten.</li>
              <li>Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO; berechtigtes Interesse ist der Schutz unseres Angebots.</li>
              <li>
                Zusätzlich begrenzt eine Regel unseres Hosting-Anbieters die Zahl der Adressabfragen je IP-Adresse
                und Minute. Wir selbst speichern dafür keine IP-Adressen; unsere Server-Protokolle zur Adresssuche
                enthalten nur technische Ergebniscodes, keine Adressen und keine IP-Adressen.
              </li>
            </ul>
          </section>

          <section>
            <h2>Kartendarstellung (Google Maps JavaScript API)</h2>
            <p>
              Die Gebäudeanalyse (pvshadow.pvnavigator.de) zeigt Karten und Satellitenbilder von Google Maps. Anbieter
              ist die Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland. Die Karte wird erst
              geladen, wenn Sie auf „Karte laden“ klicken; vorher stellt Ihr Browser keine Verbindung zu Google her.
              Nach dem Klick lädt Ihr Browser die Kartensoftware, Kartenkacheln und Schriftarten direkt von Servern
              von Google. Dabei erhält Google insbesondere Ihre IP-Adresse, Angaben zu Ihrem Browser, die aufrufende
              Seite sowie den angezeigten Kartenausschnitt. Darauf haben wir keinen Einfluss. Nach unserer Prüfung im
              Browser setzt die Kartendarstellung auf unseren Seiten keine Cookies.
            </p>
            <ul>
              <li>Zweck: Anzeige Ihres Gebäudes und Festlegen der genauen Position auf der Karte.</li>
              <li>
                Rechtsgrundlage: Ihre Einwilligung durch den Klick auf „Karte laden“ (Art. 6 Abs. 1 lit. a DSGVO,
                § 25 Abs. 1 TDDDG). Die Entscheidung gilt nur für den aktuellen Seitenbesuch und wird nicht
                gespeichert; nach einem Neuladen der Seite wird die Karte erst nach einem erneuten Klick geladen. Sie
                können die Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen, indem Sie die Seite schließen
                oder neu laden. Ohne Karte können Sie die Adresssuche weiterhin nutzen.
              </li>
              <li>
                Google verarbeitet diese Daten als eigener Verantwortlicher. Für die Nutzung von Google Maps gelten
                die{" "}
                <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer">
                  Zusätzlichen Nutzungsbedingungen für Google Maps
                </a>{" "}
                und die{" "}
                <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
                  Datenschutzerklärung von Google
                </a>
                .
              </li>
            </ul>
          </section>

          <section>
            <h2>Ermittlung der Koordinaten (Google Geocoding API)</h2>
            <p>
              Um aus der eingegebenen Adresse die Lage Ihres Gebäudes zu bestimmen, sendet unser Server die Adresse
              (Straße, Hausnummer, Postleitzahl, Ort) an die Geocoding API von Google (Google Ireland Limited). Das
              geschieht bei der Adresssuche in der Gebäudeanalyse und beim Start einer Berechnung in SPEICHERGRENZE.
              Die Anfrage stellt unser Server, nicht Ihr Browser; Ihre IP-Adresse wird dabei nicht an Google
              übermittelt. Google liefert die Koordinaten zurück.
            </p>
            <ul>
              <li>Zweck: Bestimmung des Standorts für die angeforderte Analyse oder Berechnung.</li>
              <li>Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Durchführung der von Ihnen angeforderten Leistung).</li>
              <li>
                Speicherung: Die Gebäudeanalyse speichert Adresse und Koordinaten nicht auf unseren Servern. Bei
                SPEICHERGRENZE werden sie zusammen mit Ihrer Berechnung in Ihrem Nutzerkonto gespeichert.
              </li>
              <li>Google verarbeitet die übermittelten Daten als eigener Verantwortlicher (siehe oben).</li>
            </ul>
          </section>

          <section>
            <h2>Übermittlung in Drittländer</h2>
            <p>
              Bei Vercel und Google kann es zu einer Übermittlung personenbezogener Daten in die USA kommen. Die
              Vercel Inc. und die Google LLC sind nach dem EU-US Data Privacy Framework zertifiziert; für diese
              Übermittlungen besteht damit ein Angemessenheitsbeschluss der EU-Kommission (Art. 45 DSGVO).
            </p>
          </section>

          <section>
            <h2>Speicherung</h2>
            <p>
              Wir speichern personenbezogene Daten nur so lange, wie es für die genannten Zwecke oder gesetzliche
              Aufbewahrungsfristen erforderlich ist. Sind Daten nicht mehr nötig, werden sie gelöscht oder anonymisiert,
              sobald dies technisch und organisatorisch möglich ist.
            </p>
          </section>

          <section>
            <h2>Rechte der Nutzer</h2>
            <p>
              Sie haben nach Maßgabe der DSGVO unter anderem Recht auf <strong>Auskunft</strong>,{" "}
              <strong>Berichtigung</strong> und <strong>Löschung</strong> über Sie betreffender Daten. Zur Ausübung
              Ihrer Rechte erreichen Sie uns unter der unten genannten E-Mail-Adresse.
            </p>
            <ul>
              <li>
                Soweit wir Daten auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO verarbeiten, können Sie aus Gründen, die
                sich aus Ihrer besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO).
              </li>
              <li>
                Sie können sich bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel beim Bayerischen
                Landesamt für Datenschutzaufsicht (BayLDA) in Ansbach.
              </li>
            </ul>
          </section>

          <section>
            <h2>Kontakt</h2>
            <p>
              Fragen zum Datenschutz richten Sie bitte an: <a href="mailto:info@pvnavigator.de">info@pvnavigator.de</a>
            </p>
            <p>Stand: 25. Dezember 2026</p>
          </section>
        </div>
      </article>
      <InfoBackButton />
    </div>
  );
}
