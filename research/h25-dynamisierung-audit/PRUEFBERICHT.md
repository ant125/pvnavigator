# Prüfbericht: BDEW-H25-Dynamisierung in SPEICHERGRENZE

**Datum:** 2026-11-20  
**Quellen:** BDEW-Anwendungshilfe „Hinweise zu den aktualisierten Standardlastprofilen Strom“ (17.03.2025), Abschnitt 2.1; XLSX `bdew_representative_profiles_2025.xlsx` Sheet H25; Code `packages/bdew-profile`  
**Scope:** Nur Analyse. Keine Änderung der produktiven Berechnungslogik.

---

## Kurzfazit

Die offizielle Dynamisierungsfunktion für H25 wird in SPEICHERGRENZE **nicht** angewendet. Das ist im Code und in der Physik-Doku bewusst so dokumentiert. Die Produktionswerte entsprechen den **entdynamisierten** Monats-Typtag-Templates (plus einer einheitlichen 1e6-Normierung), nicht dem dynamisierten Jahresverlauf.

Ein isolierter Physikvergleich (Köln, 10 kWp, 30°, Süd, 5000 kWh, Wetterjahre 2006/2012/2018/2019/2020) zeigt: Mit Dynamisierung sinkt der Eigenverbrauch ohne Speicher um ca. **102 kWh**, die Autarkie um ca. **2,0 Prozentpunkte**; die technische Speichergrenze steigt von **9 → 10 kWh**, Eigenverbrauch/Autarkie an der Grenze sinken um ca. **208 kWh / 4,2 Prozentpunkte**.

---

## 1. Wird die Dynamisierungsfunktion angewendet?

**Nein.**

| Ort | Befund |
|---|---|
| `BDEW_H25_SOURCE.dynamisierungApplied` | `false` |
| `buildBdewH25QuarterHourWeightsForYear` | nur Monats×Typtag-Templates, kein Tagesfaktor |
| `createUserLoadProfile15MinForYear` | Remap → Skalierung auf Jahresverbrauch |
| `generateH25QuarterHour.mjs` | „Dynamisierungsfunktion is NOT applied“ |
| `docs/physics-model.md` / intern | „Dynamisierung … werden nicht angewendet“ |
| Test `J: Dynamisierung was not applied` | zwei Januartage identisch (kein Day-of-year-Unroll) |

Produktionspfad SPEICHERGRENZE: `calculateSpeicherResult` → `createUserLoadProfile15MinForYear`.

Offizielle Formel (AWH §2.1):

\[
x = x_0 \times \bigl(-3{,}92\cdot10^{-10}\,t^4 + 3{,}20\cdot10^{-7}\,t^3 - 7{,}02\cdot10^{-5}\,t^2 + 2{,}10\cdot10^{-3}\,t + 1{,}24\bigr)
\]

Rundung laut BDEW: Dynamisierungsfaktor auf **4** Nachkommastellen; Ergebnis auf **3** Nachkommastellen.

---

## 2. Reihenfolge und Rundung (Ist vs. Soll)

### Ist (Produktion)

1. XLSX-Rohtemplates H25 (entdynamisiert)
2. Einheitliche Skalierung, damit Kalender **2025** exakt **1 000 000 kWh** summiert (`scale ≈ 1,00137487`)
3. Kalender-Remap für Zieljahr (WD→WT, SA→SA, SU→FT; **keine** Werktags-Feiertags-Umbelegung)
4. Nutzer-Normierung: `annualKWh / sum(remappedWeights)`

**Keine** Dynamisierung, **keine** BDEW-Ergebnisrundung auf 3 NK in der Jahresreihe.

### Soll (laut AWH, für H25)

1. Entdynamisierte Templates
2. Kalender-Remap
3. Dynamisierung je Kalendertag \(t\) (Faktor 4 NK, Wert 3 NK)
4. Normierung auf den eingegebenen Jahresverbrauch über die **Summe nach Dynamisierung**

---

## 3. Saisonale Wirkung einer Einführung

Faktor \(f(t)\) (4 NK): Minimum **0,7847** (t=201, ca. 20. Juli), Maximum **1,2572** (t=365). Am 20. Juni: **0,8113**.

Monatsanteile am Jahresverbrauch (Referenzkalender 2025, Roh-XLSX, danach Anteile):

| Monat | ohne Dyn | mit Dyn | Δ Anteil (PP) |
|---:|---:|---:|---:|
| Jan | 8,01 % | 10,06 % | **+2,06** |
| Jun | 8,70 % | 7,17 % | **−1,53** |
| Jul | 9,37 % | 7,41 % | **−1,96** |
| Aug | 9,15 % | 7,39 % | **−1,76** |
| Dez | 8,15 % | 9,90 % | **+1,76** |

- Winter (Nov–Jan): **24,2 % → 28,9 %**
- Sommer (Jun–Aug): **27,2 % → 22,0 %**

Last wandert aus dem PV-starken Sommer in den Winter → schlechtere zeitliche Überlappung mit PV.

---

## 4–5. Vergleich 20. Juni 2006 (Dienstag / WT)

- Kalendertag \(t = 171\)
- Faktor roh \(0,811275…\), gerundet **0,8113**
- Tagestyp: WD → Template **Juni WT**

Bezugsskala der XLSX-/Produktionswerte: **1 GWh** Jahresreferenz (nicht Haushalts-kWh).

### Stundensummen (4 × 15-min, kWh auf 1-GWh-Skala)

| Stunde | XLSX roh (entdyn.) | Produktion (ohne Dyn) | mit Dyn (XLSX×0,8113, 3 NK) | Prod vs XLSX | Dyn vs XLSX |
|---:|---:|---:|---:|---:|---:|
| 14:00 | 114,857 | 115,015 | 93,182 | +0,14 % | **−18,87 %** |
| 17:00 | 142,738 | 142,934 | 115,803 | +0,14 % | **−18,87 %** |
| 19:00 | 168,975 | 169,207 | 137,090 | +0,14 % | **−18,87 %** |
| 21:00 | 156,088 | 156,303 | 126,634 | +0,14 % | **−18,87 %** |

Der Produktionsversatz von **+0,137 %** ist exakt der Generator-Skalierungsfaktor `1,00137487` (Normierung auf 1e6 für 2025). Die Tagesform identisch zur XLSX; nur die Dynamisierung fehlt.

### Viertelstunden (Auszug, erste Slot der Stunde)

| Slot | XLSX | Produktion | Dynamisiert |
|---|---:|---:|---:|
| 14:00–14:15 | 28,938 | 28,978 | 23,477 |
| 17:00–17:15 | 33,719 | 33,765 | 27,356 |
| 19:00–19:15 | 42,156 | 42,214 | 34,201 |
| 21:00–21:15 | 39,921 | 39,976 | 32,388 |

Tagessumme 20.06.2006 (1-GWh-Skala): XLSX **2773,43** · Produktion **2777,24** · Dyn **2250,09**.

---

## 6. Normierung vs. Dynamisierung

- **Heute:** Normierung auf den eingegebenen Jahresverbrauch erfolgt **nach** dem Kalender-Remap, **ohne** Dynamisierung. Die Jahressumme ist exakt `annualKWh`.
- **Mit Dynamisierung:** Die Nutzer-Normierung muss **nach** der Dynamisierung liegen (`annualKWh / sum(dynamisierteWeights)`). Sonst driftet die Jahressumme mit dem Faktorverlauf.
- Isolierter Check Jahr 2006 vor Nutzer-Skalierung: Produktionssumme ≈ **1 000 317 kWh**; nach Dyn (Roh-XLSX + Rundung) ≈ **995 428 kWh** — danach erst auf z. B. 5000 kWh skalieren.

---

## 7. Isolierter Physik-Impact

**Szenario:** Köln (50,9375 / 6,9603), 10 kWp, 30°, Süd, Haushaltslast 5000 kWh, keine WP/EV, PVGIS-SARAH2, Jahre **2006, 2012, 2018, 2019, 2020**.  
Produktion = aktuelle H25-Pipeline; Variante = Roh-XLSX → Remap → Dyn (4/3 NK) → Skalierung auf 5000 kWh. Kernel und Speichergrenze unverändert.

| KPI | ohne Dyn (Ist) | mit Dyn | Δ |
|---|---:|---:|---:|
| PV-Ertrag (Mittel) | 10 492,6 kWh | 10 492,6 kWh | 0 |
| Eigenverbrauch ohne Speicher | 2 214,8 kWh | 2 112,8 kWh | **−102,0 kWh** |
| Autarkie ohne Speicher | 44,3 % | 42,3 % | **−2,0 PP** |
| Technische Speichergrenze | **9 kWh** | **10 kWh** | **+1 kWh** |
| Eigenverbrauch an Grenze | 4 293,9 kWh | 4 085,8 kWh | **−208,1 kWh** |
| Autarkie an Grenze | 85,9 % | 81,7 % | **−4,2 PP** |
| Eigenverbrauchsquote an Grenze | 40,9 % | 38,9 % | **−2,0 PP** |

Lastverschiebung 2019 (nach Normierung auf 5000 kWh): Winter **+231 kWh**, Sommer **−262 kWh**.

Eigenverbrauchskurve (Mittel der 5 Jahre), Auszug:

| Größe | ohne Dyn | mit Dyn |
|---:|---:|---:|
| 5 kWh | 3698 | 3564 |
| 10 kWh | 4340 | 4086 |
| 15 kWh | 4473 | 4229 |
| 30 kWh | 4638 | 4401 |

Rohdaten: `research/h25-dynamisierung-audit/h25-dynamisierung-audit.json`.

---

## Empfehlung

1. **Befund als Methodik-Lücke behandeln**, nicht als Bug der Skalierung: Templates und Remap sind korrekt; die vorgeschriebene H25-Dynamisierung fehlt bewusst.
2. **Einführung vorbereiten** (noch nicht produktiv schalten): Pipeline `Templates → Remap → Dynamisierung (4/3 NK) → Nutzer-Normierung`; Registry/`/methodik` und Physik-Doku anpassen; Feature-Flag oder Versionsbump der Lastprofil-Pipeline.
3. **Vor dem Rollout** volle 15-Jahres-Regression (Köln-Referenz + Robustheit) und Produktkommunikation: Eigenverbrauch/Autarkie sinken systematisch, Speichergrenze kann um 1 kWh wandern.
4. **Separat offen:** bundeslandspezifische Feiertags-Umbelegung (AWH) — ebenfalls nicht implementiert; nicht mit Dynamisierung vermengen.
5. **Kurzfristig:** Status quo belassen, bis Rollout geplant ist; Transparenz auf Methodik-Seite („H25 entdynamisiert, ohne BDEW-Dynamisierungsfunktion“) schärfen, falls Nutzer AWH-Konformität erwarten.

**Priorität:** mittel–hoch für Methodik-Treue; nicht blockierend für laufende Features, aber KPI-relevant.
