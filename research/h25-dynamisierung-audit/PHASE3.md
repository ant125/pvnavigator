# SPEICHERGRENZE — H25-Dynamisierung Phase 3

**Datum:** 2026-11-20  
**Scope:** Opt-in-Integration in die H25-Pipeline. Produktionsdefault bleibt ohne Dynamisierung.

---

## Geänderte Dateien

| Datei | Änderung |
|---|---|
| `packages/bdew-profile/src/bdewH25QuarterHour.ts` | Optionales `dynamisierungApplied`, getrennter Opt-in-Pfad |
| `packages/bdew-profile/src/index.ts` | Export der Option und der XLSX-Rückrechnung |
| `packages/bdew-profile/src/h25Dynamization.ts` | Kommentar: Opt-in statt „nicht verdrahtet“ |
| `packages/bdew-profile/src/h25DynamizationPipeline.test.ts` | Pipeline-Tests 1–8 plus Saisonvergleich |
| `apps/speicher-physik/src/load/h25DynamizationIsolation.test.ts` | WP/EV bleiben unverändert |

Nicht angefasst: `calculateSpeicherResult`, `buildQuarterHourPhysicalInputsForYear`, Generator, Templates, Registry, PDF, UI, Feiertage, Speicherphysik.

## Aktivierung

```ts
createUserLoadProfile15MinForYear(annualKWh, year, {
  dynamisierungApplied: true,
});
```

Dieselbe Option gilt für `buildBdewH25QuarterHourWeightsForYear`.  
Weglassen, `{}` oder `{ dynamisierungApplied: false }` = bisheriger Pfad.

## Referenzskala

Produktionstemplates sind bereits mit `scaleAppliedToMatchReferenceYear` (`1.0013748706740708`) auf die 1-GWh-Jahressumme 2025 skaliert.

Opt-in-Pfad:

1. Kalender WT/SA/FT wie bisher.
2. `h25XlsxReferenceKwhFromProductionTemplate`: Template / Skalierungsfaktor, dann 3 Nachkommastellen. Das trifft die XLSX-Zellen (Restfehler über alle Templates ~1e-14).
3. `applyBdewH25DynamizationToDay` (Faktor 4 NK, Wert 3 NK) auf dieser Referenzskala.
4. `createUserLoadProfile15MinForYear` normiert einmal mit `annualKWh / sum(dynamisierteGewichte)`. Keine zweite 1-GWh-Skalierung, keine 3-NK-Rundung der Kundenwerte.

Der Default-Pfad kopiert die skalierten Templates unverändert.

## Tests

```
packages/bdew-profile                         88/88
speicher-physik (Isolation, Merge, 4C-Inputs) 13/13
```

Default ist identisch zu den Produktionstemplates. Beide Varianten bei 5000 kWh summieren auf 5000 kWh. 20.06.2006 und 20.12.2006 treffen die Phase-1-XLSX-Referenzen auf der Referenzskala.

## Saisonanteile (Modelljahr 2006, 5000 kWh, 365-Tage-Gitter)

| Monat | ohne Dyn | mit Dyn | Δ PP |
|---:|---:|---:|---:|
| Jan | 8,05 % | 10,11 % | +2,07 |
| Feb | 7,22 % | 8,82 % | +1,59 |
| Mär | 7,79 % | 8,79 % | +1,00 |
| Apr | 8,12 % | 8,21 % | +0,09 |
| Mai | 8,51 % | 7,68 % | −0,83 |
| Jun | 8,65 % | 7,13 % | −1,52 |
| Jul | 9,45 % | 7,47 % | −1,98 |
| Aug | 9,07 % | 7,32 % | −1,74 |
| Sep | 8,38 % | 7,32 % | −1,06 |
| Okt | 8,56 % | 8,36 % | −0,19 |
| Nov | 8,00 % | 8,80 % | +0,80 |
| Dez | 8,21 % | 9,98 % | +1,77 |

Jahresenergie bleibt 5000 kWh. Last verschiebt sich vom Sommer in den Winter.

## Snapshot-Hinweis für Phase 4 (noch nicht umgesetzt)

Gespeicherte Ergebnisse enthalten heute kein Lastprofil-Flag. Vor dem produktiven Umschalten sollte ein Snapshot-Feld die Pipeline festhalten, z. B. `householdLoadPipeline: "h25-undynamized" | "h25-dynamized-v1"`, damit alte Ergebnisse reproduzierbar bleiben. Registry- und Methodiktexte erst nach der Aktivierung anpassen.

## Offen für Phase 4

1. Opt-in in `calculateSpeicherResult` / `buildQuarterHourPhysicalInputsForYear` — erst nach Freigabe, Default weiter aus.
2. 15-Jahres-Vergleich der Batterie-KPIs.
3. Snapshot-Versionierung wie oben.
4. Registry `/methodik` erst wenn der Default wirklich umschaltet.
5. Schaltjahr-Index bleibt die dokumentierte Modellentscheidung 1…365 (29.02. entfällt), keine BDEW-Sonderregel.
6. Feiertags-Umbelegung weiterhin separat.

**Stopp nach Phase 3 — Freigabe für Phase 4 abwarten.**
