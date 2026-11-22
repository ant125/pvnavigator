# SPEICHERGRENZE — H25-Dynamisierung Phase 5B

**Datum:** 2026-11-21  
**Scope:** Dynamisierung als Standard für neue Berechnungen, Schutz alter Snapshots, öffentliche Methodik und Quellen. Nur lokal. Kein Commit, kein Push, kein Deployment, keine Datenbankmigration, keine Änderung am Speicher-Kernel.

## Ergebnis

Neue SPEICHERGRENZE-Berechnungen verwenden `h25-dynamized-v1`.

Der Schalter sitzt in `householdLoadPipelineFromOption`. Weglassen oder `true` ergibt `h25-dynamized-v1`. Nur ein ausdrückliches `false` bleibt `h25-undynamized`. `calculateSpeicherResult` und `buildQuarterHourPhysicalInputsForYear` leiten die Haushaltsreihe aus diesem Token ab. `runHouseholdCalculation` setzt `dynamisierungApplied` weiterhin nicht. Der Produktstandard entsteht dadurch in der Token-Funktion, nicht durch ein zweites Argument an der Oberfläche.

Die Bibliothek `packages/bdew-profile` bleibt beim Weglassen der Option undynamisiert. Pakettests und das Vergleichsskript ändern sich dadurch nicht. `BDEW_H25_SOURCE.dynamisierungApplied` beschreibt die generierten Templates und bleibt `false`.

## Alter und neuer Pfad

| Aufruf | Token | Haushaltsreihe |
|---|---|---|
| Option fehlt oder `true` | `h25-dynamized-v1` | saisonal dynamisiert, dann auf den Jahresverbrauch normiert |
| `dynamisierungApplied: false` | `h25-undynamized` | bisherige Reihe, für Regression und Vergleich |
| Snapshot ohne Feld, `null` oder unbekanntes Token | `h25-undynamized` | gespeicherte Kennzahlen, keine Neuberechnung |

`readHouseholdLoadPipeline` schreibt ein gespeichertes `h25-undynamized` nicht auf `h25-dynamized-v1` um. `requireHouseholdLoadPipeline` lehnt beim Speichern ein fehlendes oder unbekanntes Token ab. `dynamisierungApplied` steht nicht zusätzlich im Input.

Jahreskennzahlen, zusammengeführte Last und `extractTechnicalDayProfiles` entstehen in `calculateSpeicherResult` aus derselben `householdByYear`-Reihe. Die Wärmepumpe wird einmal für `years[0]` gebaut. Das Elektroauto wird jahrweise gebaut. WPuQ ersetzt die H25-Form durch gemessene Profile und wird nicht dynamisiert.

## Ergebnisrouten

| Oberfläche | Verhalten |
|---|---|
| `/calculate` nach einem Lauf | übernimmt `completed.householdLoadPipeline` und gibt es an Bericht und Quellen weiter |
| `/result/[id]` | liest das Token aus dem Snapshot und gibt es an Bericht und PDF-Modell weiter |
| PDF über `buildSpeicherPdfModel` | Quellenzeile folgt `report.householdLoadPipeline` |
| Quellenblock in der Robustheitsprüfung | dieselbe Funktion, dasselbe Token |

Fehlt das Token an der Ansicht, bleibt die Quellenzeile bei `bdew-h25-undynamized`. Gespeicherte Jahreskennzahlen und Tagesprofile werden beim Öffnen nicht neu berechnet.

Neue Läufe dokumentieren `bdew-h25-dynamized-v1`. Alte Berichte und der PDF-Fixture ohne Token bleiben bei `bdew-h25-undynamized`. Der Linktext bleibt „BDEW Standardlastprofile Strom“. Die Detailzeile unterscheidet die Variante. Der Deckblattabsatz `ANALYSIS_INTRO` ist unverändert. Der PDF-Test bleibt bei 8 Seiten.

## Methodik und Registry

Öffentliche H25-Texte erklären, warum H25 verwendet wird, warum in 15 Minuten gerechnet wird, was die saisonale Dynamisierung verschiebt, warum die Jahressumme der eingegebene Verbrauch bleibt, und wo ein Standardprofil sowie das feste Modelljahr an Grenzen stoßen. Persönliche Methodenentscheidungen sind in der ersten Person geschrieben. Die URL steht nur in der Registry: `https://www.bdew.de/energie/standardlastprofile-strom/`.

| Ort | Stand nach 5B |
|---|---|
| `/methodik/haushaltslastprofil-h25` | neuer Artikel, Version 1.0, Quelle `bdew-h25-dynamized-v1` |
| `/methodik` | Karte „Haushaltslastprofil H25“ vor dem Elektroauto-Artikel |
| Startseite, Schritt „Den Verbrauch auf Viertelstunden verteilen“ | Dynamisierung, Normierung, Kalendergrenze |
| `METHODOLOGY_CHAPTERS`, Kapitel Haushaltsverbrauch | dieselben fünf Punkte |
| `public-bdew-h25` | verlinkt `bdew-h25-dynamized-v1`; `bdew-h25-undynamized` bleibt in `PUBLIC_HIDDEN_SOURCE_IDS` |
| Registry `bdew-h25-dynamized-v1` | produktive Methode neuer Berechnungen; Version „H25 2025, Dynamisierung v1“ |
| Validierungstabelle | ausdrücklich mit undynamisiertem H25 ermittelt und nicht umetikettiert |

Im Browser geprüft: Artikel und Übersicht unter `http://localhost:3001/methodik`, Quellenlink führt auf die BDEW-Seite der Standardlastprofile, Startseite zeigt den neuen H25-Absatz, der Wintertag im Diagramm lässt sich umschalten.

## Geänderte Dateien in Phase 5B

| Datei | Änderung |
|---|---|
| `apps/speicher-physik/src/lib/householdLoadPipeline.ts` | Produktstandard ist dynamisiert; Leser bleibt undynamisiert bei fehlendem Feld |
| `apps/speicher-physik/src/lib/buildQuarterHourPhysicalInputs.ts` | Default folgt demselben Token |
| `apps/speicher-physik/src/lib/reportMethodologySources.ts` | Quellen-Id und Detailzeile nach gespeichertem Token |
| `apps/speicher-physik/src/pdf/buildDisplayModel.ts` | reicht das Token an die Quellenliste |
| `apps/speicher-physik/src/app/(speicher)/calculate/page.tsx` | hält das Token des abgeschlossenen Laufs |
| `apps/speicher-physik/src/app/(speicher)/calculate/savedCalculationForm.ts` | optionales Token an der gespeicherten Ansicht |
| `apps/speicher-physik/src/app/(speicher)/result/[id]/page.tsx` | gibt das gelesene Token an den Bericht |
| `apps/speicher-physik/src/app/(speicher)/components/SpeicherReportView.tsx` | Quellen erhalten das Token; Default bleibt undynamisiert |
| `apps/speicher-physik/src/app/(speicher)/calculate/WpuqRobustnessSection.tsx` | derselbe Quellenaufruf |
| `apps/speicher-physik/src/lib/robustnessReportCopy.ts` | Hinweis nennt die dynamisierte Hauptrechnung |
| `apps/speicher-physik/src/app/(speicher)/result/components/MethodologyAccordion.tsx` | zwei Sätze zur dynamisierten H25-Reihe |
| `apps/speicher-physik/src/app/page.tsx` | H25-Schritt und Robustheitssatz |
| `apps/speicher-physik/src/app/(speicher)/constants/scenarios.ts` | ungenutzte Schrittzeile nachgezogen |
| `apps/speicher-physik/src/lib/methodik/catalog.ts` | Artikel `haushaltslastprofil-h25` |
| `apps/speicher-physik/src/app/(speicher)/methodik/_articles/haushaltslastprofil-h25.tsx` | neuer Artikel |
| `apps/speicher-physik/src/app/(speicher)/methodik/[slug]/page.tsx` | Artikelzweig |
| `packages/pv-methodology/src/registry.ts` | Rollen der vier H25-Einträge; dynamisierte Version ist produktiv |
| `packages/pv-methodology/src/publicPresentation.ts` | öffentlicher H25-Eintrag und sichtbare Quelle |
| `packages/pv-methodology/src/methodologyChapters.ts` | Kapitel Haushaltsverbrauch; Validierungshinweis |
| Tests zu Pipeline, Simulation, Quellen, Katalog und Tagesprofilen | Default und Legacy-Pfad |

`calculateSpeicherResult` musste nicht erneut umgebaut werden. Es verwendet bereits ein Token für Haushaltsreihe, Jahreskennzahlen und Tagesprofile.

## Tests und Build

```
speicher-physik                         67 Dateien, 500/500
packages/bdew-profile                   4 Dateien, 88/88
speicher-physik Production-Build        erfolgreich, Next.js 16.0.7
```

Abgedeckt: weggelassene Option speichert `h25-dynamized-v1` und erzeugt dieselben Tagesprofile wie `true`; `false` speichert `h25-undynamized` und andere Tagesprofile; PV-Ertrag beider Läufe ist gleich; Öffnen rechnet nicht neu; fehlendes Snapshot-Feld bleibt undynamisiert; Bericht ohne Token zitiert `bdew-h25-undynamized`, mit Token `bdew-h25-dynamized-v1`; PDF bleibt bei 8 Seiten; die öffentliche Berechnung setzt `dynamisierungApplied` nicht. Die Bibliotheksfunktion ohne Option bleibt die undynamisierte Reihe.

`energyDayChartModel.test.ts` prüft die bestehende Aggregation: 96 Intervalle werden zu 24 Stunden summiert, Haushalt, Wärmepumpe und Elektroauto bleiben in der Stundensumme getrennt. Dieser Aggregator wurde nicht geändert.

## 15 Wetterjahre, Köln

`runPhase4Comparison.mjs` wurde am 2026-11-21 erneut gegen PVGIS-SARAH2 ausgeführt, Standort Köln 50.9375 / 6.9603, Jahre 2006–2020. Das Skript setzt die beiden Varianten ausdrücklich und läuft nicht über den neuen Produktstandard. Der Inhalt von `phase4-comparison.json` ist bis auf den Zeitstempel identisch. Die Datei behält den Zeitstempel der Phase 4.

Der neue Standard entspricht der Spalte „mit Dynamisierung“. Haushaltsstrom 5.000 kWh, Wärmepumpe 3.000 kWh Luft/Wasser mit Raumheizung und Warmwasser, Elektroauto die bestehende Pendlerkonfiguration. Repräsentatives Wetterjahr in allen Szenarien: 2006.

| Szenario | Grenze ohne → mit | Autarkie an der Grenze | Eigenverbrauch ohne Speicher |
|---|---|---|---|
| A Standardhaushalt | 9 → 10 kWh | −4,05 Prozentpunkte | −100,2 kWh |
| B Wärmepumpe | 15 → 14 kWh | −4,19 Prozentpunkte | −108,3 kWh |
| C Elektroauto | 12 → 12 kWh | −3,47 Prozentpunkte | −92,1 kWh |
| D Wärmepumpe und Elektroauto | 17 → 17 kWh | −2,70 Prozentpunkte | −100,3 kWh |
| E 6 kWp Süd + 4 kWp Ost | 9 → 9 kWh | −5,32 Prozentpunkte | −106,0 kWh |

Kontrollen, beide Spalten:

1. PV-Jahresertrag und die PV-Energie von Sommer- und Wintertag sind je Szenario gleich. A–D: 10.103,8 kWh im Mittel. E: 9.376,0 kWh.
2. Haushaltsjahressumme bleibt der Eingabewert. Die Abweichung liegt in der Größenordnung 10⁻¹⁰ kWh.
3. Wärmepumpenjahressumme ist in B und D gleich, 3.000 kWh, und in A, C und E null.
4. Elektroauto-Heimladung ist in C und D gleich, 1.833,8 kWh. Die Arbeitsplatzladung liegt außerhalb der Gebäudebilanz.
5. Der Batterie-Kernel und seine Wirkungsgrade sind unverändert. Die Energiebilanz schließt in allen Szenarien; der größte Absolutrest liegt bei etwa 5×10⁻¹⁰ kWh. Die Speicherverluste in kWh unterscheiden sich, weil die verschobene Haushaltslast den Speicherdurchsatz ändert.
6. `deriveRecommendedTechnicalSize` ist unverändert: Plateau 50 kWh, Sweep 5–30 kWh.
7. Der Simulationstest bindet Jahreskennzahlen und Tagesdiagramm an dieselbe dynamisierte Reihe.
8. 15-Minuten- und Stundenansicht aggregieren Energie, nicht Leistung. Der Aggregator ist derselbe wie vor Phase 5B.
9. Die Slot-Summe aus Haushalt, Wärmepumpe und Elektroauto bleibt die Last des Intervalls.
10. Ein neuer Snapshot öffnet mit `h25-dynamized-v1` und den gespeicherten Kennzahlen. Ein Lauf mit `false` öffnet mit `h25-undynamized`. Ein Snapshot ohne Feld bleibt undynamisiert.

Sommertag 20. Juni, Haushaltsenergie: 13,88 kWh ohne Dynamisierung, 11,30 kWh mit Dynamisierung. Wintertag 20. Dezember: 12,70 kWh und 15,62 kWh. Die PV-Tagesenergie dieser beiden Tage ist in beiden Spalten gleich.

## Bayern

Offen. Im Repository liegt keine gespeicherte reale PVGIS-SARAH2-Anlage in Bayern. Die Tests mit Breite 48,14 verwenden eingesetzte PV-Reihen, keine abgerufene Anlage. Es wurde kein neuer Standort geholt.

## Kalender, unverändert

Diese drei Punkte sind Modellentscheidungen. Sie wurden nicht angefasst. Eine vollständige Übereinstimmung mit der BDEW-Anwendungshilfe vom 17.03.2025 wird nicht beansprucht.

- Werktagsfeiertage bleiben Werktag. Sonntag ist die Feiertagsklasse. Eine bundeslandspezifische Umbelegung ist nicht implementiert.
- Das Simulationsjahr hat 365 Tage. Der 29. Februar entfällt. Der Modellindex läuft 1…365. Die Anwendungshilfe lässt den Dynamisierungsindex bis 366 zu.
- Jeder Modelltag hat 96 Intervalle. Die VDEW-Sonderlängen von 92 bzw. 100 Viertelstunden an Tagen mit Zeitumstellung sind nicht implementiert. Das Gitter bleibt 35.040 Schritte.

## Offen vor einer Veröffentlichung

- Bayern mit einer realen PVGIS-Anlage ist nicht geprüft.
- Die Kalenderpunkte oben bleiben Abweichungen von der Anwendungshilfe.
- WPuQ bleibt auf gemessenen Haushaltsprofilen und wird nicht dynamisiert.
- Die veröffentlichten Validierungskennwerte gehören zur undynamisierten H25-Rechnung.
- Die Bibliothek ohne Option und `BDEW_H25_SOURCE.dynamisierungApplied` bleiben undynamisiert. Nur der SPEICHERGRENZE-Standardpfad ist umgestellt.
- Keine Datenmigration. Bestehende Berichte tragen die neue Kennung erst, wenn sie neu berechnet werden.

**Stopp nach Phase 5B. Kein Commit, kein Push, kein Deployment. Freigabe abwarten.**
