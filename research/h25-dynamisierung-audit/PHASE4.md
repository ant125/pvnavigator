# SPEICHERGRENZE — H25-Dynamisierung Phase 4

**Datum:** 2026-11-20  
**Scope:** Opt-in durch die Batteriesimulation, 15-Jahres-Vergleich mit echten PVGIS-Daten, vorbereitete Snapshot-Kennung. Der Produktionsdefault bleibt ohne Dynamisierung.

Rohwerte: `research/h25-dynamisierung-audit/phase4-comparison.json`  
Skript: `research/h25-dynamisierung-audit/runPhase4Comparison.mjs`

---

## Aktivierung

Nur `dynamisierungApplied: true` schaltet die Dynamisierung ein. Weglassen oder `false` bleibt der bisherige H25-Pfad.

Wirksam an zwei Eingängen, die beide `createUserLoadProfile15MinForYear` nur im Opt-in mit drei Argumenten aufrufen:

- `calculateSpeicherResult`
- `buildQuarterHourPhysicalInputsForYear`

`simulateMultiYearSpeicherGrenz`, `runPhysicalKernel` und `calculateBatterySimulation` haben keinen eigenen Schalter. Sie rechnen das Lastprofil, das der Aufrufer übergibt. Innerhalb eines Laufs von `calculateSpeicherResult` entstehen Haushaltsprofil, zusammengeführte Last, Jahreskennzahlen und Tagesdiagramm aus demselben `householdByYear` / `loadByYear`.

`runHouseholdCalculation` übergibt die Option nicht. PDF und Oberfläche bleiben auf dem bisherigen Pfad.

Die Wärmepumpe wird weiterhin einmal für `years[0]` gebaut und für alle Wetterjahre wiederverwendet. Das Elektroauto wird jahrweise gebaut. WPuQ ersetzt die H25-Form durch gemessene Profile und wird nicht dynamisiert.

## Geänderte Dateien in Phase 4

| Datei | Änderung |
|---|---|
| `apps/speicher-physik/src/lib/calculateSpeicherResult.ts` | Optionales `dynamisierungApplied`, Rückgabe `householdLoadPipeline` |
| `apps/speicher-physik/src/lib/buildQuarterHourPhysicalInputs.ts` | Dieselbe Option, nur bei `true` |
| `apps/speicher-physik/src/lib/householdLoadPipeline.ts` | Tokens und Leser, noch nicht persistiert |
| `apps/speicher-physik/src/lib/h25DynamizationSimulation.test.ts` | Konsistenz von Jahresrechnung und Tagesdiagramm |
| `apps/speicher-physik/src/lib/householdLoadPipeline.test.ts` | Leser: fehlend oder unbekannt = undynamisiert |
| `apps/speicher-physik/src/lib/persistCompletedCalculation.test.ts` | v2-Snapshot enthält das Feld nicht |
| `research/h25-dynamisierung-audit/runPhase4Comparison.mjs` | PVGIS-Vergleich 2006–2020 |

Nicht angefasst: PVGIS-Verarbeitung, Batteriephysik, Wärmepumpenmodell, Elektroautomodell, Feiertagskalender, PDF-Layout, Registry, Methodiktexte. Der Default bleibt aus.

## Vergleichsaufbau

Gleiche Eingaben, gleiche PVGIS-SARAH2-Reihen, Köln 50,9375° N / 6,9603° O, Neigung 30°, Wetterjahre 2006–2020, 15-Minuten-Gitter mit 35.040 Schritten.

| | |
|---|---|
| Fläche A–D | 10 kWp, UI-Azimut 180° (Süd, PVGIS-Aspekt 0°) |
| Fläche E | 6 kWp Süd + 4 kWp Ost (UI-Azimut 90°), stündlich addiert, dann geviertelt |
| Haushalt | 5.000 kWh/Jahr |
| Wärmepumpe B und D | Luft/Wasser, Raumheizung und Warmwasser, 3.000 kWh/Jahr |
| Elektroauto C und D | bestehende Testkonfiguration `commuterEvInput` |

EV-Annahmen, unverändert aus dem bestehenden Modell: 15.000 km, 18 kWh/100 km, 60 kWh nutzbar, 11 kW, Fenster Werktag 18:00–07:00, Samstag 10:00–16:00, Sonntag 10:00–20:00, Arbeitsplatz 80 kWh/Monat an 8 Tagen. In die Gebäudelast geht nur die Heimladung ein. Für 2006 sind das 1.833,8 kWh. Die Arbeitsplatzladung bleibt außerhalb des Gebäudes, wie im bisherigen Modell.

Technische Speichergrenze: `deriveRecommendedTechnicalSize`, Plateau 50 kWh, Sweep 5–30 kWh. Die Regel ist in beiden Varianten dieselbe. Backup-Reserve ist 0.

Kennzahlen an der Grenze stehen jeweils bei der eigenen technischen Speichergrenze. Wo sich diese um 1 kWh verschiebt, enthält die Differenz diesen Kapazitätsschritt.

Das repräsentative Wetterjahr folgt der bestehenden Regel: geringster Abstand des Jahresertrags zum 15-Jahres-Mittel, bei Gleichstand das kleinere Jahr. In allen fünf Szenarien und in beiden Varianten ist das 2006. Die PV-Reihen sind identisch, deshalb kann das Diagrammjahr nicht auseinanderlaufen. Tagesprofile: 20. Juni und 20. Dezember.

Die Wetterzahlen stammen aus `runPhysicalKernel` mit derselben Lastkonstruktion und derselben Grenzregel wie `calculateSpeicherResult`. WPuQ ist darin nicht enthalten. Ein Unit-Test mit synthetischer PV prüft nur die Aufrufkette. Synthetische PV ist keine Wetteraussage.

## Szenario A — Standardhaushalt

PV-Ertrag beider Varianten: 10.103,8 kWh/Jahr. Haushaltslast: 5.000 kWh.

| Kennzahl | Ohne Dynamisierung | Mit Dynamisierung | Differenz |
|---|---:|---:|---:|
| Eigenverbrauch ohne Speicher | 2.206,6 kWh | 2.106,4 kWh | −100,2 kWh |
| Autarkie ohne Speicher | 44,13 % | 42,13 % | −2,00 PP |
| Technische Speichergrenze | 9 kWh | 10 kWh | +1 kWh |
| Eigenverbrauch an der Grenze | 4.269,7 kWh | 4.067,1 kWh | −202,6 kWh |
| Autarkie an der Grenze | 85,39 % | 81,34 % | −4,05 PP |
| Netzbezug | 754,2 kWh | 958,6 kWh | +204,4 kWh |
| Einspeisung | 5.592,6 kWh | 5.803,6 kWh | +211,0 kWh |
| Batterieladung | 2.260,0 kWh | 2.149,2 kWh | −110,9 kWh |
| Batterieentladung | 2.126,1 kWh | 2.021,8 kWh | −104,3 kWh |
| Speicherverluste | 133,2 kWh | 126,8 kWh | −6,4 kWh |

Die Grenze steigt um 1 kWh. Eigenverbrauch und Autarkie an der Grenze sinken trotzdem, weil die zusätzliche Kilowattstunde den Winterverlust nicht ausgleicht.

## Szenario B — Wärmepumpe

PV-Ertrag: 10.103,8 kWh. Last: 8.000 kWh (5.000 + 3.000). Wärmepumpenenergie in beiden Varianten gleich.

| Kennzahl | Ohne Dynamisierung | Mit Dynamisierung | Differenz |
|---|---:|---:|---:|
| Eigenverbrauch ohne Speicher | 2.798,8 kWh | 2.690,4 kWh | −108,3 kWh |
| Autarkie ohne Speicher | 34,98 % | 33,63 % | −1,35 PP |
| Technische Speichergrenze | 15 kWh | 14 kWh | −1 kWh |
| Eigenverbrauch an der Grenze | 5.591,2 kWh | 5.255,8 kWh | −335,4 kWh |
| Autarkie an der Grenze | 69,89 % | 65,70 % | −4,19 PP |
| Netzbezug | 2.443,9 kWh | 2.781,5 kWh | +337,6 kWh |
| Einspeisung | 4.237,3 kWh | 4.589,7 kWh | +352,4 kWh |
| Batterieladung | 3.027,5 kWh | 2.783,1 kWh | −244,3 kWh |
| Batterieentladung | 2.848,5 kWh | 2.618,9 kWh | −229,6 kWh |
| Speicherverluste | 178,5 kWh | 164,1 kWh | −14,4 kWh |

## Szenario C — Elektroauto

PV-Ertrag: 10.103,8 kWh. Last: 6.835,5 kWh (5.000 + 1.833,8 Heimladung). EV-Jahresenergie und EV-Profil in beiden Varianten gleich.

| Kennzahl | Ohne Dynamisierung | Mit Dynamisierung | Differenz |
|---|---:|---:|---:|
| Eigenverbrauch ohne Speicher | 2.370,3 kWh | 2.278,2 kWh | −92,1 kWh |
| Autarkie ohne Speicher | 34,68 % | 33,33 % | −1,35 PP |
| Technische Speichergrenze | 12 kWh | 12 kWh | 0 kWh |
| Eigenverbrauch an der Grenze | 5.028,4 kWh | 4.791,3 kWh | −237,2 kWh |
| Autarkie an der Grenze | 73,56 % | 70,09 % | −3,47 PP |
| Netzbezug | 1.835,4 kWh | 2.075,1 kWh | +239,7 kWh |
| Einspeisung | 4.801,4 kWh | 5.050,7 kWh | +249,3 kWh |
| Batterieladung | 2.889,1 kWh | 2.731,8 kWh | −157,3 kWh |
| Batterieentladung | 2.718,0 kWh | 2.570,4 kWh | −147,7 kWh |
| Speicherverluste | 170,2 kWh | 161,0 kWh | −9,2 kWh |

## Szenario D — Wärmepumpe und Elektroauto

PV-Ertrag: 10.103,8 kWh. Last: 9.835,5 kWh. Wärmepumpe und Elektroauto in beiden Varianten gleich.

| Kennzahl | Ohne Dynamisierung | Mit Dynamisierung | Differenz |
|---|---:|---:|---:|
| Eigenverbrauch ohne Speicher | 2.944,4 kWh | 2.844,1 kWh | −100,3 kWh |
| Autarkie ohne Speicher | 29,94 % | 28,92 % | −1,02 PP |
| Technische Speichergrenze | 17 kWh | 17 kWh | 0 kWh |
| Eigenverbrauch an der Grenze | 6.252,3 kWh | 5.986,7 kWh | −265,6 kWh |
| Autarkie an der Grenze | 63,57 % | 60,87 % | −2,70 PP |
| Netzbezug | 3.623,4 kWh | 3.890,0 kWh | +266,5 kWh |
| Einspeisung | 3.549,7 kWh | 3.826,9 kWh | +277,1 kWh |
| Batterieladung | 3.570,8 kWh | 3.393,7 kWh | −177,1 kWh |
| Batterieentladung | 3.360,1 kWh | 3.193,6 kWh | −166,5 kWh |
| Speicherverluste | 210,4 kWh | 200,0 kWh | −10,4 kWh |

## Szenario E — zwei Dachflächen

PV-Ertrag beider Varianten: 9.376,0 kWh/Jahr. Haushaltslast: 5.000 kWh. Keine Wärmepumpe, kein Elektroauto.

| Kennzahl | Ohne Dynamisierung | Mit Dynamisierung | Differenz |
|---|---:|---:|---:|
| Eigenverbrauch ohne Speicher | 2.219,3 kWh | 2.113,2 kWh | −106,0 kWh |
| Autarkie ohne Speicher | 44,39 % | 42,26 % | −2,12 PP |
| Technische Speichergrenze | 9 kWh | 9 kWh | 0 kWh |
| Eigenverbrauch an der Grenze | 4.211,7 kWh | 3.945,8 kWh | −265,9 kWh |
| Autarkie an der Grenze | 84,23 % | 78,92 % | −5,32 PP |
| Netzbezug | 813,9 kWh | 1.083,3 kWh | +269,4 kWh |
| Einspeisung | 4.929,1 kWh | 5.209,2 kWh | +280,0 kWh |
| Batterieladung | 2.182,4 kWh | 2.008,4 kWh | −174,0 kWh |
| Batterieentladung | 2.053,1 kWh | 1.889,7 kWh | −163,4 kWh |
| Speicherverluste | 128,6 kWh | 118,4 kWh | −10,2 kWh |

Die Ost/Süd-Aufteilung ändert die Richtung nicht. Bei gleicher Speichergrenze von 9 kWh fällt die Autarkie an der Grenze hier am stärksten, um 5,32 Prozentpunkte.

## Tagesprofile

Repräsentatives Jahr überall 2006. Haushalts-Tagessummen sind in A–E gleich, weil nur die Haushaltsform von der Dynamisierung abhängt. PV-Tagessummen sind bitweise gleich.

| Tag im Jahr 2006 | Ohne Dynamisierung | Mit Dynamisierung | Differenz |
|---|---:|---:|---:|
| 20. Juni, Haushalt | 13,88 kWh | 11,30 kWh | −2,58 kWh (−18,6 %) |
| 20. Dezember, Haushalt | 12,70 kWh | 15,62 kWh | +2,92 kWh (+23,0 %) |
| 20. Juni, PV 10 kWp Süd | 35,51 kWh | 35,51 kWh | 0 |
| 20. Dezember, PV 10 kWp Süd | 2,53 kWh | 2,53 kWh | 0 |
| 20. Juni, PV 6+4 kWp | 35,87 kWh | 35,87 kWh | 0 |
| 20. Dezember, PV 6+4 kWp | 2,43 kWh | 2,43 kWh | 0 |

Die zusammengeführte Last von Wärmepumpe und Elektroauto verschiebt sich um genau diese Haushaltsdifferenz. Der Unit-Test prüft zusätzlich Slot für Slot: PV, Wärmepumpe und Elektroauto bleiben gleich, der Haushalt entspricht der jeweils gewählten `createUserLoadProfile15MinForYear`-Reihe, und die Summenlast ist Haushalt plus Wärmepumpe plus Elektroauto.

20. Juni 2006 ist Modellindex t = 171, Werktag, Faktor 0,8113. 20. Dezember ist t = 354, Werktag, Faktor 1,2260. Die Tagessummen folgen dieser Saisonverschiebung.

## Wetterjahre 2006–2020

Eigenverbrauch ohne Speicher sinkt in jedem der 15 Jahre. Kein Jahr wechselt das Vorzeichen.

| Szenario | kleinstes Δ | größtes Δ |
|---|---:|---:|
| A | −108,0 kWh (2006) | −91,5 kWh (2015) |
| B | −114,8 kWh (2018) | −99,5 kWh (2015) |
| C | −99,4 kWh (2006) | −83,3 kWh (2015) |
| D | −106,2 kWh (2018) | −91,5 kWh (2015) |
| E | −114,0 kWh (2006) | −97,3 kWh (2015) |

Die Spanne liegt bei etwa 16 bis 17 kWh. Der 15-Jahres-Mittelwert ist damit kein Ausreißer eines einzelnen Jahres.

## Schutz der Berechnung

1. PVGIS-Ertrag ist in beiden Varianten identisch, einschließlich der Tages-PV.
2. Haushaltsjahresenergie bleibt 5.000 kWh (Rest unter 10⁻¹⁰ kWh).
3. Wärmepumpe bleibt 3.000 kWh, ein Profil für alle Jahre.
4. Elektroauto-Heimladung bleibt 1.833,8 kWh, dasselbe 15-Minuten-Profil.
5. Nur die zeitliche Verteilung des Haushalts ändert sich.
6. Der Batterie-Kernel ist unverändert. Geringere Speicherverluste folgen aus geringerem Umschlag, nicht aus anderen Wirkungsgraden.
7. Leistungsgrenzen und Verlustparameter sind unverändert.
8. Die Grenzregel ist unverändert. Die ausgewählte Kilowattstunde darf sich ändern, weil sich die Eigenverbrauchskurve ändert.
9. Die maximale Energiebilanzabweichung über alle Jahre und Szenarien liegt bei 5,1·10⁻¹⁰ kWh.
10. Jedes Wetterjahr hat 35.040 Intervalle. Abweichungen bricht das Vergleichsskript ab.

## Snapshots

Schema bleibt `speicher-grenze-result/v2`. `mapCompletedCalculation` schreibt eine feste Feldliste und nimmt `householdLoadPipeline` nicht auf. `dynamisierungApplied` steht nicht im gespeicherten Input.

Vorbereitet, aber nicht geschrieben und nicht migriert:

| Token | Bedeutung |
|---|---|
| fehlend, `null` oder jeder andere Wert | `h25-undynamized` |
| exakt `h25-dynamized-v1` | dynamisierte Haushaltsreihe |

`readHouseholdLoadPipeline` rechnet nichts neu. Gespeicherte Berichte werden aus dem Snapshot gelesen. Der Parser ruft `calculateSpeicherResult` nicht auf. Ein alter Bericht kann dadurch nicht unbemerkt mit der neuen H25-Methode neu entstehen.

Vor einer produktiven Umschaltung muss das Token mitgeschrieben werden. Das ist in Phase 4 bewusst nicht geschehen.

## Tests und Build

```
packages/bdew-profile                         88/88
speicher-physik (Phase-4-relevante Dateien)   45/45
speicher-physik Production-Build              erfolgreich (Next.js 16.0.7)
```

Abgedeckt: Default identisch zu explizitem `false`; Opt-in nur bei `true`; zweiter Opt-in-Lauf reproduzierbar; 2006–2020 auf 35.040 Schritten; Tagesdiagramm und Jahreslast aus derselben Variante; Haushalts-, Wärmepumpen- und EV-Slots stimmen mit dem Simulationsinput überein; v2-Snapshots ohne das neue Feld; historischer Parser ohne Neuberechnung.

Der 15-Jahres-PVGIS-Vergleich ist ein Forschungsskript mit Netzabruf, kein CI-Test. Der Unit-Test der 15 Jahre verwendet synthetische PV und ist nur eine Gitter- und Regressionsprüfung.

## Bewertung

Die Opt-in-Rechnung ist methodisch konsistent. Dieselbe PV, dieselbe Jahresenergie, unveränderte Wärmepumpe und unverändertes Elektroauto, nur die Haushaltsform ändert sich, Kernel und Grenzregel bleiben, die Energiebilanz hält, und Jahreswerte und Tagesdiagramm stammen aus einem Lauf.

Sie ist nicht bereit, zum produktiven Standard zu werden.

Offen vor einer Aktivierung:

1. Snapshot-Token persistieren und beim Lesen auswerten, bevor der Default umschaltet. Heute ist nur der Leser vorbereitet.
2. Registry und Methodiktext erst mit der Aktivierung anpassen. `BDEW_H25_SOURCE.dynamisierungApplied` beschreibt weiter die generierten Templates und bleibt `false`.
3. Schaltjahr-Index 1…365 mit ausgelassenem 29. Februar bleibt die dokumentierte Modellentscheidung, keine bestätigte BDEW-Sonderregel.
4. Feiertags-Umbelegung bleibt außen vor. Sonntag ist Feiertagsklasse, ein Werktagsfeiertag bleibt Werktag.
5. WPuQ bleibt auf gemessenen Profilen und wird nicht dynamisiert.
6. Produktfreigabe für Phase 5 steht aus.

Die Richtung der Wirkung ist in allen fünf Fällen dieselbe: weniger direkter Eigenverbrauch im Sommer, mehr Haushaltslast im Winter, geringere Autarkie, mehr Netzbezug und mehr Einspeisung. Die technische Grenze bewegt sich höchstens um 1 kWh.

**Stopp nach Phase 4. Kein Commit, kein Push, kein Deployment. Freigabe für Phase 5 abwarten.**
