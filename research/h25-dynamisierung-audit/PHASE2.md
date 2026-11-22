# SPEICHERGRENZE — H25-Dynamisierung Phase 2

**Datum:** 2026-11-20  
**Scope:** Isolierte, getestete Implementierung der BDEW-H25-Dynamisierungsfunktion.  
**Nicht enthalten:** Integration in die Produktionspipeline, Default-Umschaltung, Feiertagslogik.

---

## Neu erstellt

| Datei | Inhalt |
|---|---|
| `packages/bdew-profile/src/h25Dynamization.ts` | Reine Hilfsfunktionen |
| `packages/bdew-profile/src/h25Dynamization.test.ts` | Phase-1-Referenztests |
| `research/h25-dynamisierung-audit/PHASE2.md` | Dieser Bericht |

### Funktionen

| Symbol | Rolle |
|---|---|
| `bdewH25DynamizationFactorRaw(t)` | Ungerundeter Faktor \(F(t)\) |
| `bdewH25DynamizationFactorRounded(t)` | Faktor auf **4** Nachkommastellen |
| `applyBdewH25DynamizationToDay(values96, modelDayIndex)` | 96 QH auf 1-GWh-Skala × Faktor, Ergebnis **3** NK |
| `h25ModelDayIndex(year, month, day)` | Modelltagindex **1…365** (29.02. entfällt) |
| `roundToDecimalPlaces` | Gemeinsame Rundungshilfe |
| `BDEW_H25_DYNAMIZATION_LEAP_YEAR_MODEL_NOTE` | Dokumentierte Modellentscheidung Schaltjahr |

Export über `packages/bdew-profile/src/index.ts` (nur API-Sichtbarkeit; keine Produktionsaufrufe).

---

## Testergebnisse

```
npm test --workspace=packages/bdew-profile
→ 3 files, 81 tests passed (davon 22 neu in h25Dynamization.test.ts)
```

Abgedeckt: Kontrollfaktoren Phase 1, ausgewählte 15-Min-Referenzen, 20.06.2006-Stunden, Rundung, Validität, relative Tagesform, Leap-Model-Index, `dynamisierungApplied === false`.

---

## Produktionspfad unverändert

- `buildBdewH25QuarterHourWeightsForYear` / `createUserLoadProfile15MinForYear` unberührt.
- `calculateSpeicherResult` importiert keine Dynamisierungs-API.
- `BDEW_H25_SOURCE.dynamisierungApplied` bleibt `false`.
- Keine Änderungen an PVGIS, Speicherphysik, WP, EV, Feiertagen, PDF, UI.

---

## Offene Punkte für Phase 3

1. Verdrahtung hinter Feature-Flag / explizitem Opt-in (Default weiter aus).
2. Reihenfolge: XLSX-Roh vs. bereits 1e6-skalierte Templates vor Dyn.
3. Nutzer-Normierung **nach** Dyn.: `annualKWh / sum(dynamisierteWeights)`.
4. Schaltjahr-\(t\): Modellindex 1…365 vs. Kalender-DOY bis 366 (AWH).
5. Registry-/Methodik-Eintrag und Physik-Doku.
6. Snapshot-/Versionsmetadaten für Reproduzierbarkeit alter Ergebnisse.
7. Feiertags-Umbelegung weiterhin **separat** (nicht Teil von Phase 3 Dyn.-Verdrahtung, sofern nicht freigegeben).

**Stopp nach Phase 2 — Freigabe für Phase 3 abwarten.**
