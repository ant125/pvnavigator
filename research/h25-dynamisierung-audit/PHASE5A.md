# SPEICHERGRENZE — H25-Dynamisierung Phase 5A

**Datum:** 2026-11-20  
**Scope:** Methodik-Kennung im Snapshot und vorbereitete Registry-Einträge. Der Produktionsdefault bleibt ohne Dynamisierung.

## Ergebnis

Neue Berechnungen speichern die tatsächlich verwendete H25-Variante in `result_snapshot.householdLoadPipeline`. Das Schema bleibt `speicher-grenze-result/v2`. Eine Datenbankmigration ist nicht nötig.

| Snapshot | Gelesene Methodik |
|---|---|
| Feld fehlt, `null` oder jeder andere Wert | `h25-undynamized` |
| exakt `h25-dynamized-v1` | BDEW H25 2025 mit Dynamisierung |

Der öffentliche Berechnungspfad übergibt `dynamisierungApplied` nicht. Neue Standardberechnungen speichern deshalb `h25-undynamized`. Ein expliziter Opt-in speichert `h25-dynamized-v1`.

## Datenfluss

1. `calculateSpeicherResult` bildet aus der Laufoption genau ein Token.
2. Nur dieses Token entscheidet, ob `createUserLoadProfile15MinForYear` dynamisiert wird.
3. Jahreskennzahlen und `dayProfiles` entstehen aus derselben Haushaltsreihe.
4. `runHouseholdCalculation` reicht das Token weiter und schaltet die Dynamisierung nicht ein.
5. `mapCompletedCalculation` schreibt das Token in den v2-Snapshot. Ein fehlendes oder unbekanntes Token wird beim Speichern abgelehnt. `dynamisierungApplied` steht nicht zusätzlich im Input, damit zwei Kennungen nicht auseinanderlaufen können.
6. `parseHistoricalSpeicherReport` liest das Feld. Gespeicherte Jahreskennzahlen und Tagesprofile werden dabei nicht neu berechnet.

Wärmepumpe, Elektroauto, PVGIS und Batteriephysik sind unverändert.

## Registry

Beide Varianten liegen in `packages/pv-methodology/src/registry.ts` und verweisen auf die BDEW-Seite der Standardlastprofile, Quelle der Anwendungshilfe „Hinweise zu den aktualisierten Standardlastprofilen Strom“ (17.03.2025), Abschnitt 2.1.

| Id | Rolle |
|---|---|
| `bdew-h25` | bisherige öffentliche Quellenangabe; Text sagt jetzt, dass der Standardpfad ohne Dynamisierung skaliert |
| `bdew-h25-quarter-hour` | 15-Minuten-Auflösung; Standardpfad ohne Dynamisierungsfunktion |
| `bdew-h25-undynamized` | produktive Variante, Snapshot `h25-undynamized` |
| `bdew-h25-dynamized-v1` | vorbereitet, nur Opt-in, ausdrücklich nicht der Standardpfad |

`bdew-h25-undynamized` und `bdew-h25-dynamized-v1` stehen in `PUBLIC_HIDDEN_SOURCE_IDS`. Die öffentliche Methodik-Seite, die Methodik-Kapitel und das PDF zitieren weiter `bdew-h25`. Der sichtbare H25-Satz auf der öffentlichen Seite ist unverändert und erwähnt Dynamisierung nicht.

`BDEW_H25_SOURCE.dynamisierungApplied` beschreibt die generierten Templates und bleibt `false`.

## Tests und Build

```
speicher-physik (Snapshot, Historie, PDF, Registry, Simulation)  70/70
speicher-physik Production-Build                                 erfolgreich
```

Abgedeckt: alte Snapshots ohne Feld bleiben lesbar und undynamisiert; Kennzahlen und Tagesprofile bleiben die gespeicherten Werte; unbekannte Tokens werden nicht zur neuen Methode; neue Läufe ohne Opt-in speichern `h25-undynamized`; Opt-in speichert `h25-dynamized-v1` zusammen mit denselben `dayProfiles` und Jahreskennzahlen; Öffnen importiert keine Neuberechnung; PDF-Quellenliste bleibt bei `bdew-h25`; der öffentliche Pfad setzt `dynamisierungApplied` nicht.

## Phase 5B — noch nicht umgesetzt

### Nötig für den neuen Default

1. `runHouseholdCalculation` muss die Dynamisierung ausdrücklich einschalten. Heute fehlt das Argument, und genau das hält den Standardpfad undynamisiert.
2. Dieselbe Option muss für Haushaltsreihe, Jahreskennzahlen und Tagesdiagramm gelten. Der Token kommt weiter aus dieser Option, nicht aus einem zweiten Schalter.
3. Öffentliche Methodiktexte anpassen, erst dann:
   - `getPublicMethodologySections`, Eintrag `public-bdew-h25`
   - `METHODOLOGY_CHAPTERS`, Kapitel Haushaltsverbrauch
   - PDF-Quellenzeile, heute fest `bdew-h25`
4. Die PDF- und Berichtstexte müssen der gespeicherten Kennung folgen. Ein alter Bericht darf nicht den Wortlaut der neuen Methode bekommen.
5. `bdew-h25-dynamized-v1` erst mit der Aktivierung aus der versteckten Quellenliste nehmen.
6. `BDEW_H25_SOURCE.dynamisierungApplied` nicht als Laufzeitschalter umdeuten. Die Templates bleiben die undynamisierte Referenzskala; die Dynamisierung läuft im Opt-in-Pfad davor.
7. WPuQ bleibt auf gemessenen Profilen.

### Gespeicherte Berichte

Geschützt. Der Leser rechnet nicht neu. Fehlende oder unbekannte Kennung bleibt `h25-undynamized`. Neue Zeilen tragen immer eines der beiden exakten Tokens. Es gibt keine Migration und keine Umschreibung alter Zeilen.

### Methodik-Texte für die Aktivierung

Öffentliche Seite und Kapitel „Haushaltsverbrauch“ sagen weiterhin nur „offizielles BDEW-Profil H25“, ohne die Dynamisierung zu nennen. Registry-Einträge `bdew-h25` und `bdew-h25-quarter-hour` sagen bereits, dass der Standardpfad ohne Dynamisierung arbeitet. Diese öffentlichen Sätze sind in Phase 5B nachzuziehen, nicht vorher.

### Bayerische PV-Anlage

Für die Snapshot-Sicherheit nicht erforderlich. Vor der Default-Umschaltung ist ein zusätzlicher Vergleich mit einer realen bayerischen Anlage sinnvoll, weil Phase 4 nur Köln und eine zweite Dachaufteilung geprüft hat. Die Lastform ist ortsunabhängig; ein bayerisches PVGIS-Jahr würde nur die Größe der Kennzahländerung an einem anderen Strahlungsstandort zeigen. Im Repository liegt dafür kein eigener realer Anlagenfall.

### Kalender, unabhängig von der Dynamisierung

Unverändert und in Phase 5A nicht angefasst:

- Werktagsfeiertage bleiben Werktag. Sonntag ist die Feiertagsklasse. Eine bundeslandspezifische Umbelegung ist nicht implementiert.
- Schaltjahre lassen den 29. Februar aus. Der Modellindex läuft 1…365. Das ist eine Modellentscheidung, keine bestätigte BDEW-Sonderregel. Die Anwendungshilfe lässt t bis 366 zu.
- Die VDEW-Sonderlängen von 92 bzw. 100 Viertelstunden an Tagen mit Zeitumstellung sind nicht implementiert. Das Gitter bleibt 96 × 365 = 35.040.

**Stopp nach Phase 5A. Kein Commit, kein Push, kein Deployment. Freigabe für Phase 5B abwarten.**
