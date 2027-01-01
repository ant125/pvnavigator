# SpeicherGrenze – Internes Physikmodell

> Interne technische Spezifikation.  
> Dieses Dokument beschreibt die implementierte Berechnungslogik,
> Modellparameter, Randbedingungen und bekannte Einschränkungen vollständig.
> Es ist nicht die öffentliche Methodikseite und nicht für eine automatische
> Veröffentlichung als eigene Website-Seite vorgesehen.

## Dokumentrollen

| Rolle | Dokument |
|---|---|
| Interne kanonische technische Spezifikation | dieses File (`docs/internal/speicher-physics-model.md`) |
| Lastprofil-Skalierung (Engineering-Prinzip) | [Load Profile Scaling Principle](#load-profile-scaling-principle) in diesem File |
| Öffentliche Methodik | `/methodik` |
| Offizielle Quellen (SSOT) | `packages/pv-methodology` (`@pv-methodology/registry`) |
| Architecture canon | `docs/ARCHITECTURE.md` |

- Implementiertes Verhalten ist letztlich durch den referenzierten Produktions-Quellcode definiert.
- Abweichungen zwischen Code und Dokumentation sind als Defekte zu behandeln und zu auditieren.

---

## Core modelling principles

The calculation engine of SpeicherGrenze is built on a small number of architectural principles.

Every new dataset, simulation model and calculation component should follow these principles unless there is an explicit engineering decision to change them.

### 1. Separate energy volume from temporal distribution

Annual energy consumption is always defined by the user.

Timing comes from the component’s measured or reference profile, or from explicit user-provided behavioural inputs.

These two concepts are intentionally independent.

### 2. Behaviour/timing has an explicit source

Behaviour and timing must come from either:

- measured or reference data appropriate to the component, or
- explicit user-provided behavioural inputs.

They must not come from hidden invented assumptions.

Measured datasets remain the timing source for template-based loads (BDEW, ThermBuild, WPuQ). They are used to reproduce realistic temporal behaviour, not because of their original annual energy.

### 3. Deterministic calculations

For identical inputs, SpeicherGrenze must always produce identical outputs.

No randomisation or hidden optimisation is allowed inside the calculation engine.

### 4. Single Source of Truth

Every physical model, dataset and methodology must have exactly one authoritative implementation.

Duplicated modelling logic should be avoided.

### 5. Architecture grows by extension

New datasets should extend the existing architecture.

They should not require redesigning the calculation engine or replacing existing modelling principles.

These principles form the foundation of the SpeicherGrenze calculation engine and should remain stable as the project evolves.

---

# Technische Details der Berechnung

Diese Seite beschreibt die technischen Grundlagen der Berechnung.

---

## 1. Überblick

Diese Berechnung basiert auf einem physikalischen Simulationsmodell

für Photovoltaik-Erzeugung und Batteriespeicher.

### Zeitauflösung und Kalender

Die **Produktionssimulation** erfolgt in 15-Minuten-Schritten. Jedes modellierte Jahr besteht aus genau 35.040 Intervallen mit einer Dauer von jeweils 15 Minuten (Δt = 0,25 h).

- BDEW-Quelle: natives H25-Viertelstundenprofil (96 Slots/Tag, 35040 Schritte/Nichtschaltjahr). Keine Dynamisierung, keine Feiertags-Umbelegung.
- PVGIS-Quelle: unverändert stündlich (seriescalc). Nach der bestehenden Berlin-8760-Ausrichtung wird jede Stundenenergie \(E\) gleichmäßig auf vier Viertelstunden \([E/4, E/4, E/4, E/4]\) verteilt. Keine 15-min-PVGIS-API, keine Einstrahlungsinterpolation.
- Wärmepumpe: Luft/Wasser über gemessene 15-Minuten-Referenzprofile (ThermBuild), Wasser/Wasser über das gemessene WPuQ-Referenzprofil, jeweils gleichmäßig auf die eingegebene Jahres-kWh skaliert. Gemeinsames Skalierungsprinzip: [Load Profile Scaling Principle](#load-profile-scaling-principle).
- Elektroauto (EV v1): generiertes zustandsbehaftetes Heimladeprofil, separat für jedes Wetterjahr (35.040 Schritte). Nur die Heimladung geht in die Haushaltslast. Arbeitsplatzladung erscheint nicht im Lastprofil. Keine gemessene Template-Skalierung. Siehe [2.4 Electric Vehicle](#24-electric-vehicle).
- Merge: indexweise, alle Komponenten müssen dieselbe Länge haben (kein Mix 8760 + 35040).
- Kernel: `timeStepHours = 0.25`, `BATTERY_MODEL_VERSION = 1.3.1`, `PHYSICAL_KERNEL_SCHEMA_VERSION = 1.3.0`.
- Stundenhelfer (BDEW hourly, `createHeatPumpComponent` 8760) bleiben für Regression/Rollback.

---

## 2. Eingangsdaten

### 2.1 PV-Erzeugung (PVGIS)

Die Berechnung der PV-Erzeugung basiert auf den Daten des PVGIS-Systems

der Europäischen Kommission (Joint Research Centre).

Berücksichtigte Effekte:

- Standort (Latitude / Longitude)

- Dachneigung (Tilt)

- Ausrichtung (Azimut)

- Solare Einstrahlung

- Systemverluste (Standardwert)

PVGIS berücksichtigt standardmäßig pauschale PV-Systemverluste von 14 %. Dazu gehören typischerweise Wechselrichterverluste, Kabelverluste, Modul-Mismatch, Verschmutzung (Soiling) und weitere typische Anlagenverluste. Nach JRC (Data sources & calculation methods, Abschnitt 5.2.5) deckt der empfohlene Wert auch die alterungsbedingten Verluste der Module ab (etwa 0,5 % pro Jahr; im Mittel über 20 Jahre etwa 95 % der Anfangsleistung). Quelle: Registry-Eintrag `pvgis-data-sources-calculation-methods`.

Diese Verluste betreffen ausschließlich die PV-Anlage. Speicherverluste sind darin nicht enthalten und werden separat im Batteriemodell berücksichtigt.

👉 PVGIS gilt als Industriestandard für die Ertragsabschätzung von PV-Anlagen in Europa.

---

### Details zur Datenbasis

- Datenquelle: PVGIS (EU JRC)

- Strahlungsdaten: SARAH2 Satellitendatenbank

- Zeitauflösung der Quelle: stündlich (8760 Werte pro Jahr nach Kalenderangleichung)
- Simulation: 15-Minuten-Schritte (35.040 Werte). Jede Stundenenergie \(E\) wird gleichmäßig auf \([E/4, E/4, E/4, E/4]\) verteilt.

- Mehrjährige Simulation (2006–2020)

### Schaltjahre

Im Zeitraum 2006–2020 sind die Wetterjahre 2008, 2012, 2016 und 2020 Schaltjahre. Nach der Umrechnung der PVGIS-Zeitstempel auf Europe/Berlin wird der lokale 29. Februar entfernt. Dadurch verwenden PV-Erzeugung, Lastprofil und Batteriesimulation für jedes Jahr dasselbe nicht-schaltjährige Raster (8760 Stundenquellenwerte, anschließend 35.040 Viertelstunden).

### Zeitzone und Sommerzeit

PVGIS-Zeitstempel werden als UTC interpretiert und auf Europe/Berlin umgerechnet. Anschließend werden sie einem festen Raster aus 365 Tagen mit jeweils 24 Zivilstunden zugeordnet.

Die Zeitumstellung wird dabei vereinfacht abgebildet: Die fehlende Stunde im Frühjahr bleibt leer, während die doppelte Stunde im Herbst in einem gemeinsamen Stundenintervall zusammengefasst wird. Tage mit 23 oder 25 Simulationsintervallen werden nicht verwendet.

👉 Die Berechnung erfolgt physikalisch basierend auf realen Klimadaten,

nicht auf vereinfachten Durchschnittswerten.

👉 Wichtige Einschränkungen:

- Wetterdaten sind historisch und nicht prognostisch

- Lokale Verschattung (z. B. Bäume, Gebäude) wird nicht berücksichtigt

- Individuelle Anlagenverluste können abweichen

👉 Die Ergebnisse stellen eine realistische Ertragsabschätzung dar,

aber keine exakte Vorhersage der tatsächlichen Produktion.

---

### Mehrere Dachflächen

Für jede eingegebene Dachfläche werden PV-Leistung, Neigung und Ausrichtung separat berücksichtigt. Die Geocodierung des Gebäudes erfolgt einmal.

PVGIS berechnet für jede Dachfläche und jedes Wetterjahr eine eigene stündliche Erzeugungsreihe. Der im Formular verwendete Azimut von 0° bis 359° wird dabei in die von PVGIS erwartete Ausrichtung umgerechnet.

Nach der zeitlichen Ausrichtung auf das gemeinsame Raster mit 8760 Stunden werden die Erzeugungsreihen aller Dachflächen stundenweise addiert. Erst die zusammengefasste PV-Erzeugung wird anschließend mit dem Lastprofil und dem Batteriespeicher simuliert.

Der gesamte PV-Jahresertrag und die installierte Gesamtleistung ergeben sich aus allen Dachflächen. Der spezifische Ertrag wird als gesamter PV-Jahresertrag geteilt durch die Summe der installierten kWp berechnet.

Weitere Annahmen:

- Die PVGIS-Systemverluste von 14 % werden für jede Dachfläche angewendet.
- Lokale Verschattung wird derzeit nicht modelliert.
- Alle Dachflächen verwenden die Wetterjahre 2006–2020.

Es wird **keine** mittlere Dachneigung und **kein** mittlerer Azimut über die Flächen gebildet. Jede Fläche behält ihre eigenen Eingaben für Neigung und Ausrichtung.

---

### 2.2 Lastprofil (Stromverbrauch)

- Quelle: BDEW Standardlastprofil H25

- Entwickelt vom Bundesverband der Energie- und Wasserwirtschaft (Deutschland)

- Repräsentiert ein typisches Haushaltsverbrauchsverhalten

### BDEW-Lastprofil H25

Als Haushaltslast dient das BDEW-Standardlastprofil H25 in nativer Viertelstundenauflösung mit 35.040 Werten (96 Slots/Tag). Die hinterlegte Referenzreihe entspricht dem Kalenderjahr 2025 und einer Bezugsmenge von 1 GWh. Dynamisierung und Feiertags-Umbelegung werden nicht angewendet.

Für jedes Wetterjahr von 2006 bis 2020 wird das Profil anhand von Monat und Tagestyp (Werktag, Samstag oder Sonntag) für die jeweilige Kalenderstruktur neu zusammengesetzt. Anschließend wird es so skaliert, dass seine Jahressumme exakt dem eingegebenen Haushaltsverbrauch entspricht.

Gemeinsames Skalierungsprinzip für BDEW, WPuQ und ThermBuild: [Load Profile Scaling Principle](#load-profile-scaling-principle).

👉 Wichtig:

Dieses Profil ist ein statistisches Durchschnittsprofil und kein individuelles Messprofil.

Das bedeutet:

- Tages- und Jahresverlauf sind realistisch modelliert

- BDEW selbst enthält keine Wärmepumpe und kein Elektroauto. Ist eine Wärmepumpe aktiviert, wird sie separat modelliert (Abschnitt 2.3). Ist EV v1 aktiviert, wird die Heimladung separat als explizite Lastkomponente modelliert (Abschnitt 2.4).

- Individuelle Abweichungen, die nicht als eigene Lastkomponente modelliert sind (z. B. Home Office), bleiben möglich

👉 Die Abweichung der Simulation hängt stark davon ab,

wie gut das Standardlastprofil dem tatsächlichen Verbrauchsverhalten entspricht.

---

### 2.3 Wärmepumpe

Falls eine Wärmepumpe aktiviert ist, wird der zusätzliche Stromverbrauch separat modelliert und dem Haushaltsverbrauch hinzugefügt.

Annahmen:

Der eingegebene Jahresstromverbrauch der Wärmepumpe wird als zusätzliche Lastreihe in 15-Minuten-Schritten modelliert. Für Luft/Wasser verwendet die Produktion gemessene elektrische Referenzprofile aus der ThermBuild-Messkampagne. Für Wasser/Wasser verwendet die Produktion ein gemessenes elektrisches Referenzprofil aus dem WPuQ-Projekt (bewohnte Einfamilienhäuser, eigener Wärmepumpenzähler). Das Profil wird gleichmäßig auf den angegebenen Jahresstromverbrauch skaliert. Es handelt sich nicht um den Lastgang der Wärmepumpe des Nutzers. Siehe [Load Profile Scaling Principle](#load-profile-scaling-principle).

Wasser/Wasser ist nur für Heizung und Warmwasser verfügbar.

👉 Wichtig:

Die Wärmepumpe verändert das Lastprofil deutlich, insbesondere durch:

höheren Verbrauch in Zeiten geringer PV-Erzeugung

Dadurch steigt der Bedarf an gespeicherter Energie.

👉 Einschränkungen:

Kein dynamisches Temperaturmodell

Keine Abbildung von realen Steuerstrategien

Das Referenzprofil bildet nicht die individuelle Wärmepumpe des Nutzers ab.

Offizielle Quellen und öffentliche Formulierung: Methodik & Quellen (`thermbuild-fordatis-486`, `wpuq-wasserwasser-heatpump`).

---

### 2.4 Electric Vehicle

SpeicherGrenze EV v1 models an electric vehicle as an additional household load component. When EV is enabled, the model generates one deterministic 35.040-step home-charging load profile for each target weather year. That profile is merged with the household load and the optional heat-pump load before the existing physical battery kernel runs.

`pv-core` continues to see only the final merged load profile. The physical kernel remains unchanged. The EV vehicle battery is not a second storage device inside `pv-core`.

This section is the frozen EV v1 methodology. EV physics implemented. Server integration implemented. Customer form implemented. Result-page EV presentation implemented. PDF still not implemented.

**Terminology.** In mathematical result formulas later in this document (`EV₀`, `EV(C)`, `EV_mean`, `ΔEV`), `EV` historically denotes Eigenverbrauch. In this section, EV denotes Electric Vehicle. Vehicle-energy ledger symbols use `Edrive`, `Ehome`, `Evehicle`, and related names — not `EV`.

#### Product philosophy

PVNavigator does not invent customer behaviour when physically relevant information can reasonably be provided by the user.

Physically relevant EV parameters are requested explicitly. No hidden behavioural default may materially influence the storage recommendation. The calculation must remain traceable from user input to derived EV demand to the final home-charging profile.

If essential EV information is unavailable, EV is excluded rather than modelled from unsupported assumptions.

SpeicherGrenze does not model an average EV owner. It models the specific customer from the information explicitly provided.

#### Required user inputs

The user enters only values. Units and time format are fixed by the UI.

**Vehicle**

- annual driving distance \(D_a\): km / year
- electricity consumption `consumptionKwhPer100Km`: kWh / 100 km
- usable EV battery capacity: kWh

**Typical driving pattern**

Separate typical driving distances:

- Monday–Friday \(d_{\mathrm{WD}}\): km / day
- Saturday \(d_{\mathrm{SA}}\): km / day
- Sunday \(d_{\mathrm{SU}}\): km / day

Approved principle:

- annual kilometres = energy volume / how much
- typical WD / SA / SU distances = temporal distribution / when

**Home charging**

- maximum effective home charging power `maxHomeChargePowerKw`
- home charging availability Monday–Friday
- home charging availability Saturday
- home charging availability Sunday

Charging times use the same 15-minute grid as the rest of SpeicherGrenze (96 slots/day, Δt = 0,25 h).

**Workplace charging**

Question:

Können Sie Ihr Elektroauto regelmäßig am Arbeitsplatz laden?

If no:

- no workplace parameters are required.

If yes, both of the following are required:

- average workplace charging energy: kWh / month
- typical workplace charging frequency: charging days / month

Both are required because they answer different physical questions:

- kWh/month defines the energy volume charged outside the home.
- charging days/month prevents the model from unrealistically smoothing that energy into a small equal charge on every weekday.

#### Driving-distance normalization

For each target weather year \(Y\), use the existing canonical Europe/Berlin calendar classification shared with the household model (`classifyBdewDayTypeEuropeBerlin`):

- WD = Monday–Friday
- SA = Saturday
- SU = Sunday
- 29 February omitted
- total modelled days = 365

Let \(N_{\mathrm{WD}}(Y)\), \(N_{\mathrm{SA}}(Y)\), \(N_{\mathrm{SU}}(Y)\) be those day counts.

\[
D_{\mathrm{imp}}(Y)=N_{\mathrm{WD}}(Y)\,d_{\mathrm{WD}}+N_{\mathrm{SA}}(Y)\,d_{\mathrm{SA}}+N_{\mathrm{SU}}(Y)\,d_{\mathrm{SU}}
\]

For \(D_a>0\), require \(D_{\mathrm{imp}}(Y)>0\).

Then

\[
s(Y)=\frac{D_a}{D_{\mathrm{imp}}(Y)}
\]

and

\[
d_{\mathrm{effective},\tau}(Y)=s(Y)\,d_{\tau},\qquad \tau\in\{\mathrm{WD},\mathrm{SA},\mathrm{SU}\}
\]

Apply the corresponding effective distance to every modelled day of that type.

Correct only the final floating-point residual on the last modelled day so that

\[
\sum \mathrm{dailyKm}[Y] = D_a
\]

within numerical tolerance.

Annual EV driving-energy demand is

\[
E_{\mathrm{drive}}=D_a\cdot\frac{\mathrm{consumptionKwhPer100Km}}{100}
\]

and must be identical for every weather year.

Do not reuse \(s(Y)\) of one weather year for another.

Driving distance must never be reduced because workplace charging exists. Workplace charging changes where electrical energy is replenished, not how much the vehicle is driven.

##### Mileage consistency metadata

Always preserve:

- `impliedAnnualKmFromTypicalDistances`
- `normalizationFactor`

For customer-facing comparison, use a fixed non-leap reference mix:

- 261 WD
- 52 SA
- 52 SU

\[
\mathrm{impliedAnnualKmFromTypicalDistances}
=261\,d_{\mathrm{WD}}+52\,d_{\mathrm{SA}}+52\,d_{\mathrm{SU}}
\]

\[
\mathrm{normalizationFactor}
=\frac{D_a}{\mathrm{impliedAnnualKmFromTypicalDistances}}
\]

(omit the factor when the implied mileage is 0).

Do **not** freeze a warning threshold (including 5 %) into the physics methodology. Whether the application visually warns about a large mismatch is UI / product policy, not a physical rule.

Hard validation:

- negative annual km → invalid
- negative typical km → invalid
- annual km \(>0\) while all WD / SA / SU typical km are zero → invalid
- annual km \(=0\) remains authoritative even if typical distances are non-zero; driving demand is zero and the mismatch may be exposed in metadata

#### Deterministic workplace charging events

Workplace charging must **not** be smoothed into a small equal credit on every weekday.

When workplace charging is enabled, for each calendar month of target year \(Y\):

Eligible dates are all Monday–Friday modelled civil dates in chronological order. Saturday, Sunday, and omitted 29 February are not eligible.

Let \(W\) be the number of eligible working days in that month and \(n=\) `chargingDaysPerMonth`.

Validation:

- \(n\) must be an integer
- if workplace kWh/month \(>0\), then \(n\) must be \(>0\)
- if \(n>W\) for any simulated month, return a validation error
- never silently clamp

For \(k=0,\ldots,n-1\), select workplace event index

\[
\mathrm{idx}(k)=\left\lfloor\frac{(2k+1)\,W}{2n}\right\rfloor
\]

The selected date is the eligible weekday at \(\mathrm{idx}(k)\).

This is the frozen neutral deterministic placement convention. It is:

- evenly distributed through the eligible working days
- without weekday preference
- without a Friday-specific assumption
- without randomness
- not a claim that these are the customer’s actual charging weekdays

Monthly workplace energy is divided equally between those \(n\) events. Only the final event absorbs the floating-point residual so that the monthly offered energy equals exactly the declared kWh/month.

Workplace energy:

- never enters the household load profile
- only affects the EV battery energy state
- may be rejected when the usable EV battery is full
- rejected workplace energy must be preserved explicitly in calculation metadata

Workplace charging is **not** a simple annual subtraction from EV driving energy.

#### Abstract daily event ordering

Do **not** introduce invented customer clock times such as driving at 08:00 or workplace charging at 12:00.

Driving and workplace charging are abstract EV-energy-state transitions. Only home charging exists on the physical 15-minute household grid.

For each civil day \(D\):

1. Determine that day’s user-defined home-availability mask.
2. Determine the first home-unavailable slot of that civil day.
3. Immediately before that unavailable period, apply:
   - the day’s driving-energy consumption;
   - then the workplace charging event, if that date is a selected workplace charging day.
4. After those abstract state transitions, vehicle energy is available to the subsequent real home-charging slots.

A full civil day is the explicit window 00:00–24:00. `start == end` is invalid and is never treated as 24 hours. Ordinary charging on that full day does not write a load in every connected slot. See “Assumed daytime window for all-day availability” below. A known return or other bounded window is unchanged: charging starts at plug-in and fills free capacity while the car stays connected.

If the first slot of the civil day is unavailable (typical same-day window such as 10:00–16:00):

- the abstract event boundary is civil midnight;
- this is a calendar boundary for driving / workplace state transitions, not an assumed commute time;
- it does not authorize home charging at midnight.

If there is no home availability that day:

- the same abstract daily energy transitions still occur;
- home charging remains zero.

The event epoch is derived from the user-provided home-availability boundary, not from an invented departure or arrival time. Home charging still occurs only inside the explicit window.

A home-charging slot at time \(t\) sees vehicle energy after every event epoch strictly before \(t\). An overnight morning segment therefore replenishes the previous civil day’s driving / workplace events, not the new day’s events.

#### Home charging windows

Materialize the user’s WD / SA / SU availability directly on the 15-minute grid.

For a day-type window:

- `start < end` → `[start, end)` on that civil day
- `start > end` → overnight wrap: `[start, 24:00)` plus `[00:00, end)`
- `start == end` is invalid and must **not** implicitly mean 24 hours

Customers who can charge during a known part of the day enter that window, for example 10:00–16:00 or a return at 18:00. The full-day choice is the window 00:00–24:00; its ordinary charging schedule is the assumed window below.

Continuity across midnight exists only when the next civil day’s own availability also contains the corresponding morning slots.

Example: a Friday WD window does not automatically make Saturday morning available unless Saturday’s own window includes those slots.

Home charging:

- occurs only in available 15-minute slots
- is unmanaged
- never exceeds `maxHomeChargePowerKw * 0.25` kWh per slot
- charges only into free usable EV battery capacity
- is the only EV energy written into the household load profile

There is no PV-aware or tariff-aware dispatch in the default unmanaged strategy.

#### Assumed daytime window for all-day availability

When a day type is home for the whole civil day (00:00–24:00), a new ordinary calculation does not ask for another clock time. The visible assumption is the charging window 11:00–16:00. The customer label is `Angenommene Ladezeit: 11:00–16:00 Uhr`.

That window is a scheduled home-charging load. It is not an inferred departure and it is not PV-surplus control. Home-charging energy is written only on the quarter-hours from 11:00 inclusive to 16:00 exclusive, up to `maxHomeChargePowerKw * 0.25` and free usable capacity.

The day's driving energy, from that day's mileage, is subtracted once from the continuous vehicle buffer immediately before 11:00. Workplace energy for that day, if one is due, is applied at the same step. This subtraction is an accounting boundary for the day's kilometres. It is not an observed departure, and it does not open a charging slot at 00:00. From 16:00 until the next day's 11:00, including midnight, vehicle energy is unchanged and the home-charging load is zero.

PV and grid for this load follow the normal stationary-battery balance. The EV load is part of household load, so the battery may discharge to cover it and is charged only after that load. This path does not use `evGridOnlyKwh` and does not take PV surplus ahead of the stationary battery.

A known return stays on the plug-in rule. Ordinary charging starts when the connection window starts and may continue past midnight only while that plug-in session is still connected and the vehicle still has free capacity. Midnight itself is not the trigger.

If the buffer cannot supply the day's driving energy, the unmet kilowatt-hours stay on `drivingUnservedKwh`. The year solver then refuses the profile, and the calculation shows that the demand cannot be covered.

Stored reports whose EV metadata does not cite `ev-v1-all-day-assumed-charge-window` keep the profile that was calculated. Opening them does not recompute.

#### Optional strategy: PV-Überschuss bevorzugen

When `chargingStrategy` is `pv-surplus`, home charging is no longer “fill immediately”. The vehicle energy state stays continuous across midnight. The departure is still the existing event boundary, including midnight on a full-day connection. This strategy does not use the ordinary 11:00–16:00 assumed window. The target at that boundary is the upcoming trip plus the configured `reserveKwh`, capped by usable capacity. An omitted reserve is 0 kWh.

Connected slots take PV surplus whenever the vehicle can accept it, including above the departure target. Surplus is what remains after household and heat-pump load and after the auxiliary power of the simulated battery specification (15 W in production). The case without storage is planned separately with 0 W (baseline v3, see “Direktverbrauch ohne Speicher”). If the target is already met, grid charging is skipped. A shortfall is only the missing kilowatt-hours, placed on the latest connected slots before departure that still have power headroom. Midnight is not a trigger.

Priority for PV surplus: household and heat pump, then auxiliary, then the EV, then the stationary battery with its existing charge losses, then export. The stationary battery does not discharge into the EV; the grid top-up is grid import. The plan uses the modelled weather-year PV and inflexible-load series with perfect foresight. There is no separate forecast uncertainty and no tariff signal. No extra EV loss factor is applied.

Saved reports keep the result that was stored. A missing strategy remains unmanaged.

#### Product strategy: PV-Überschussladen mit Bedarfsabsicherung

When `chargingStrategy` is `pv-surplus` and `phaseMode` is set, the form strategy is storage-first. The stationary battery is simulated on household and heat-pump load only. Its export series is the EV surplus offer. The car does not enter the load before the battery, so the battery does not discharge into the car. Grid top-up is added to grid import after the battery step. The same strategy runs with no battery: the offer is `max(0, PV − inflexible load)` and the 15 W auxiliary is not applied.

Phase bands: 1.38 kW single-phase and 4.14 kW three-phase. Automatic mode uses at most 3.68 kW on one phase and does not use 7.36 kW on a 22 kW wallbox. Single-phase choices are 2.3 and 3.7 kW. The departure target is the next trip only. A second walk places the grid top-up without leaving the vehicle capacity. These limits cite Wallbox-Inspektion 2025 (`wallbox-inspektion-2025`). Storage-first is a SPEICHERGRENZE assumption; the laboratory setup had no home battery. The Wallbox-Performance-Index is not used.

`pv-surplus` without `phaseMode` remains the older EV-first path above. Unmanaged charging is unchanged.

#### Vehicle battery energy buffer

The EV battery is represented internally by usable energy

\[
0\le E_{\mathrm{vehicle}}\le \mathrm{usableBatteryCapacityKwh}
\]

It is **not** the stationary Speicher battery, not a second `pv-core` storage device, and not V2H. It must not use home-battery SOC types.

For EV v1, the vehicle battery exists only to determine how charging outside the home can carry energy across multiple days and how much charging can physically be accepted.

Driving:

```text
served   = min(Evehicle, drivingDemand)
unserved = drivingDemand − served
Evehicle -= served
```

Workplace charging offer:

```text
accepted = min(usableBatteryCapacityKwh − Evehicle, workplaceOffer)
rejected = workplaceOffer − accepted
Evehicle += accepted
```

Home charging during an allowed slot:

```text
home = min(usableBatteryCapacityKwh − Evehicle, maxHomeChargePowerKw * 0.25)
Evehicle += home
```

and `home` is written to the EV household-load profile.

Driving distance must never be silently reduced. A driving-energy requirement that cannot be supplied by the vehicle buffer is physical infeasibility.

#### Cyclic year-boundary treatment

The reported EV year must not depend on an arbitrary 1 January SOC.

Physical requirement: the reported annual EV simulation must satisfy a cyclic vehicle-energy boundary

\[
E_{\mathrm{end}}\approx E_{\mathrm{start}}
\]

within numerical solver tolerance.

Each target weather year is solved independently. Do not carry vehicle energy from 2006 into 2007 or between any other weather years.

Production approach: repeated-year warm-up / fixed-point iteration.

- The numerical seed for the first discarded pass may be \(E_{\mathrm{vehicle}}=0\).
- Run the complete target year.
- Use the previous pass’s year-end vehicle energy as the next pass’s starting energy.
- Continue until the annual cycle converges.
- Only the converged pass becomes the reported EV profile.

The seed is a numerical solver seed only. It is not a claim that the customer starts January with an empty EV battery.

Do **not** freeze:

- a customer starting SOC
- a specific maximum iteration count as physical methodology
- a specific floating-point epsilon as physical behaviour

Numerical tolerance and iteration limits are implementation guards.

If convergence cannot be achieved within the implementation guard:

- fail the EV year
- do not publish a cold-start profile

#### Energy-conservation ledger

For one reported weather year preserve at least:

- `Edrive` — declared driving-energy demand
- `EdriveServed`
- `EdriveUnserved`
- `EworkplaceDeclared`
- `EworkplaceAccepted`
- `EworkplaceRejected`
- `Ehome`
- `Estart`
- `Eend`

Identities:

```text
EworkplaceDeclared = EworkplaceAccepted + EworkplaceRejected
Edrive             = EdriveServed + EdriveUnserved
```

Vehicle energy conservation:

```text
Eend − Estart = EworkplaceAccepted + Ehome − EdriveServed
```

For the converged cyclic reported year, `Eend ≈ Estart`, therefore

```text
Ehome + EworkplaceAccepted ≈ EdriveServed
```

within numerical tolerance.

Zero home EV charging is valid. Do **not** reject merely because `EworkplaceDeclared >= Edrive`, because workplace charging may cover all required EV energy.

Rejected workplace energy is not home-charging credit.

#### Physical infeasibility

Distinguish input validation, valid but notable results, and genuine physical infeasibility.

**Input validation** (EV excluded; no profile generated):

- missing required EV inputs
- invalid / non-finite numbers
- negative km
- invalid usable battery capacity
- invalid charging power
- annual km \(>0\) with no temporal driving shape
- workplace charging enabled but missing kWh/month or charging days/month
- charging days/month exceed eligible weekdays

**Valid but notable results** (not automatically errors):

- workplace declared energy exceeds annual EV demand
- some workplace energy is rejected because the battery is already full
- home EV charging becomes zero
- typical day distances imply a substantially different annual mileage from annual km

**Genuine physical infeasibility** (fail the EV year):

- `EdriveUnserved` greater than numerical tolerance
- vehicle battery energy outside \([0,\,\mathrm{capacity}]\)
- home charge outside declared windows
- home slot energy greater than the charging-power limit
- broken conservation identity
- cyclic solver failure

Do not silently:

- reduce driving distance
- spill home charging outside availability
- exceed charging power
- discard required driving energy

#### Calendar behaviour

EV must explicitly differ from the heat-pump profile.

Heat-pump production profiles use `calendarRemap: false` because they preserve measured weather/seasonal sequences. The measured campaign year is not weekday-remapped onto the weather calendar.

EV is behavioural and day-type dependent. Monday–Friday / Saturday / Sunday behaviour is part of the EV model itself.

Therefore EV must be generated separately for every target weather year using that year’s actual calendar. EV must never be built once for `years[0]` and reused across 2006–2020.

29 February is omitted consistently with the existing 35.040-step non-leap grid.

Household and EV must use the same canonical weekday / day-type classification (Werktag, Samstag, Sonntag) so that Saturdays and Sundays align.

The resulting EV output for every target year is:

- exactly 35.040 interval-energy values
- non-negative
- deterministic

#### Relationship to the Load Profile Scaling Principle

EV still follows the high-level principle in [Load Profile Scaling Principle](#load-profile-scaling-principle):

- annual driving distance and consumption define annual energy volume
- user driving and charging behaviour define temporal distribution

EV is an explicit generated-profile exception to measured-template uniform scaling.

EV does **not** use a measured template plus one uniform amplitude scaling factor such as `scaleUniformEnergy`.

Do not force EV into the heat-pump / household template-scaling implementation (BDEW remap-then-scale, ThermBuild / WPuQ unit-weight × annual kWh).

#### Resulting load architecture

```text
Household profile
+
optional Heat Pump profile
+
optional EV home-charging profile
↓
merge load components
↓
35.040 total household load
↓
existing physical battery kernel
```

The physical kernel remains unchanged.

EV is an additional positive household load component. Only home charging enters the merge. Workplace charging does not.

All merged components must have the same length (35.040). Merge remains index-wise, as for household and heat pump.

#### Report traceability

The calculation result / report must preserve the EV inputs used.

Section title intended for the report:

Ihre Angaben zum Elektroauto

Required displayed inputs:

- Jahresfahrleistung
- Stromverbrauch
- typical driving distance Monday–Friday
- typical driving distance Saturday
- typical driving distance Sunday
- usable battery capacity
- maximum home charging power
- home charging windows Monday–Friday / Saturday / Sunday
- workplace charging yes/no
- if yes:
  - kWh/month
  - charging days/month

Approved report text:

Die Berechnung basiert auf den oben angegebenen Eingabedaten.

And:

Ändern sich diese Eingabedaten, kann sich auch die empfohlene Speichergröße ändern.

The report should later also expose explainable derived values such as:

- annual EV driving / charging-energy demand
- energy supplied at the workplace
- remaining annual home-charging demand

Always preserve the mileage-consistency metadata (`impliedAnnualKmFromTypicalDistances`, `normalizationFactor`) and the workplace accepted / rejected split.

Unapproved report aggregation rules are not defined here.

#### Scope and limitations of EV v1

EV v1 includes:

- one electric vehicle
- user-defined annual driving distance
- user-defined consumption
- user-defined usable battery capacity
- day-type driving pattern
- user-defined home charging windows
- user-defined maximum home charging power
- workplace charging energy and charging frequency
- vehicle-energy buffer
- deterministic 15-minute home charging profile

EV v1 intentionally does not model:

- PV-optimised charging
- dynamic tariffs
- HEMS control
- bidirectional charging / V2H
- multiple vehicles
- battery degradation
- temperature-dependent EV consumption
- detailed charging-power taper / BMS behaviour

---

### Mehrjährige Mittelung

PV-Ertrag, Eigenverbrauch ohne Speicher und die Batteriesimulationen für Speichergrößen von 3 bis 30 kWh werden für dieselben Wetterjahre 2006 bis 2020 berechnet. Die ausgewiesenen Jahresenergiewerte sind arithmetische Mittelwerte dieser fünfzehn Jahre.

Autarkiegrad und Eigenverbrauchsquote sind Quotienten aus diesen Mittelwerten der Energiegrößen — **nicht** Mittelwerte von jährlichen Prozentwerten.

Ist eine Wärmepumpe aktiviert, ist ihr Verbrauch Bestandteil der modellierten Haushaltslast. Ist EV v1 aktiviert, ist die Heimladung ebenfalls Bestandteil der modellierten Haushaltslast; Arbeitsplatzladung nicht.

Neue Berechnungen (`speicher-grenze-result/v3`) lesen die physikalischen Kennzahlen an der
empfohlenen Anfangskapazität (mit gewählter Notstromreserve simuliert), sofern sie im Sweep
3–30 kWh liegt; sonst werden sie als nicht verfügbar ausgewiesen. Gespeicherte v2-Berichte
lesen sie an der eingefrorenen technischen Speichergrenze; die damalige Anfangskapazität
(75 %-Restkapazitäts-Anpassung) diente dort nur der Kaufempfehlung. (Korrektur 2026-12-26:
hier stand zuvor die v2-Regel als aktuelle Regel.)

---

## Load Profile Scaling Principle

This is an engineering design decision of SpeicherGrenze, not a dataset-specific accident.

BDEW H25, WPuQ household profiles, and ThermBuild heat-pump profiles are **not** used because of their absolute annual energy. They are used because of their **temporal shape**.

The user's annual energy consumption always determines the total annual energy. The selected profile determines only **when** this energy is consumed throughout the year.

> **Engineering principle:** Annual consumption determines the energy volume. The selected profile determines the temporal distribution.

### Common scaling rule

Template-based production and robustness load sources (BDEW, WPuQ households, ThermBuild / WPuQ heat-pump profiles) follow the same modelling philosophy:

1. Take the original 15-minute yearly profile.
2. Preserve its relative temporal shape.
3. Apply **one** uniform annual scaling factor to every interval.
4. Ensure the resulting 35,040-step profile sums exactly to the user's requested annual kWh (within floating-point error).

```text
scaleFactor = userAnnualKwh / sum(sourceProfile)
result[i]   = sourceProfile[i] × scaleFactor
```

Each `result[i]` is interval energy in kWh. Timing, cycling, zeros, and relative peaks are unchanged; only amplitude changes.

Generated stateful EV home-charging profiles are an explicit exception. They do not use a measured template or `scaleUniformEnergy`. See [2.4 Electric Vehicle](#24-electric-vehicle).

Runtime entry points:

- Household BDEW: `createUserLoadProfile15MinForYear` in `packages/bdew-profile`
- WPuQ robustness: `scaleProfileToAnnualKwh` in `apps/speicher-physik/src/lib/wpuqCohort.ts`
- Heat pump: `scaleUniformEnergy` via `createHeatPumpProfile15Min` in `packages/heatpump-profile`

### Profile-specific notes

**BDEW H25** is the production household reference profile. It is stored as yearly weights on a 1 GWh reference scale, remapped onto the requested weather-year calendar (weekday / Saturday / Sunday templates; no Dynamisierung; no weekday-holiday remap), then scaled so the 35,040 steps sum to the user's annual household consumption. The remapped-year sum is used as the divisor, not a second hard-coded 1 GWh factor.

**WPuQ** supplies 27 measured real household profiles (2019 COMPLETE NO_PV). They are used **only** for robustness validation, not as a user-selectable production load. Research preprocessing first normalizes each house to a packed 5000 kWh year so shape can be compared independently of measured volume. Production then scales those packed profiles to the customer's annual household consumption with the same uniform factor. Original measured annual kWh is research metadata; the production pack does not retain it.

**ThermBuild** supplies measured Luft/Wasser heat-pump electrical profiles. Production stores them as unit-weight yearly shapes (`sum(weights) = 1`). Runtime scales those weights directly to the user's annual electrical heat-pump consumption: `profile[i] = weight[i] × userHpKwh`. `measuredAnnualElectricalKwh` is provenance, not the runtime scale divisor. The measured campaign year is not weekday-remapped onto the weather calendar.

**WPuQ Wasser/Wasser** supplies the production heat-pump electrical profile for Wasser/Wasser heating + DHW. The same unit-weight scaling applies. Wasser/Wasser heating-only has no catalogue default.

### Heat-pump envelope and identifiers (contract)

Heat-pump production identifiers use one grammar:

`{tech}-{dhw}-{dataset}-{optionalYear}-{building}-v{n}`

Examples:

- `lw-heating-only-thermbuild-o5-v1`
- `lw-heating-dhw-thermbuild-n2-v1`
- `ww-heating-dhw-wpuq-2019-sfh38-v1` (production Wasser/Wasser default)

Shared production envelope fields (typed in `packages/heatpump-profile`): `schemaVersion`, `profileId`, `technology`, `dhwService`, `timeStepHours`, `steps`, `weights`, `measuredAnnualElectricalKwh`, `quality`, `methodologySourceId`, `license`, `generatorVersion`, `sourceWindow`, `calendarAlignment`, `seasonalShares`, `fillSummary`. Dataset-specific provenance (rotation, zip vs HDF5 locators, raw annual kWh) remains optional.

Methodology ids are separate:

- `thermbuild-fordatis-486` — production Luft/Wasser heat-pump profiles (`load_profiles`)
- `wpuq-wasserwasser-heatpump` — production Wasser/Wasser heat-pump profile (`load_profiles`)
- `wpuq-scientific-data` — WPuQ household robustness only (`research`)

Wasser/Wasser heating + DHW is the production default `ww-heating-dhw-wpuq-2019-sfh38-v1`. Wasser/Wasser heating-only is unsupported. Robustness houses stay under `research/wpuq/processed/robustness/` and are not catalogued.

### Accepted limitation

Uniform scaling preserves timing but also scales peak loads. A measured household of 2500 kWh scaled to 7500 kWh makes every 15-minute interval three times larger. The same applies to a measured heat pump.

This is an accepted modelling assumption in the current version of SpeicherGrenze.

The profiles are **temporal templates**. They are **not** equipment-sizing models. They do not represent a larger household, a larger heat-pump compressor, or a weather-adjusted COP. They redistribute the user-stated annual kWh in time.

### Future work

Possible future improvements include equipment-dependent scaling, weather-dependent heat-pump reshaping, and occupancy-dependent household reshaping. Those are future modelling improvements. They are intentionally outside the current architecture.

### Architectural rationale

This modelling principle intentionally separates two independent concepts.

The user specifies **how much** energy is consumed during a year.

The selected load profile specifies **when** that energy is consumed.

Those two dimensions are intentionally independent.

The separation allows SpeicherGrenze to:

- compare different households using the same annual energy;
- compare different heat-pump technologies using the same annual electrical consumption;
- perform robustness validation using measured real households without changing customer input;
- integrate future datasets without redesigning the calculation engine.

This separation is one of the fundamental design principles of SpeicherGrenze.

### Invariant

The higher-level invariant for every load component in SpeicherGrenze is:

1. Annual energy defines the energy volume (for EV: annual kilometres × consumption).
2. The model or profile defines the temporal distribution.
3. There is no silent arbitrary amplitude manipulation.

Template-based load components additionally satisfy:

1. The original measured or reference temporal shape must be preserved.
2. The profile must be scalable to any valid annual energy consumption using a single uniform scaling factor.
3. After scaling, the resulting 35,040-step profile must sum exactly (within floating-point tolerance) to the requested annual energy.

These template rules apply to:

- BDEW household profiles
- WPuQ reference households
- ThermBuild heat-pump profiles
- future domestic hot water profiles that are measured templates
- future industrial or commercial load datasets that are measured templates

They do **not** apply to SpeicherGrenze EV v1. EV is a generated stateful profile: annual kilometres and consumption define volume; user-declared driving and charging behaviour define timing. EV has no measured source profile and must not be forced through `scaleUniformEnergy`. See [2.4 Electric Vehicle](#24-electric-vehicle).

This higher-level volume / timing separation is considered part of the core architecture of SpeicherGrenze and should not be changed without an explicit modelling decision.

---

## 3. Simulationslogik

Für jede Stunde wird ein AC-Bus-Modell verwendet. Haushaltsflüsse und Systemverbrauch des Speichers werden getrennt bilanziert.

### PV-Überschuss-Stunde

1. PV deckt zuerst den Haushaltsverbrauch.
2. Verbleibende PV-Erzeugung deckt den Systemverbrauch (Auxiliary) des Speichersystems.
3. Weiterer PV-Überschuss lädt die Batterie über die modellierten Verluststufen.
4. Verbleibender Überschuss wird ins Netz eingespeist.

### Defizit-Stunde

1. Die Batterie deckt zuerst das Haushaltsdefizit.
2. Verbleibende verfügbare Batterieleistung kann den Systemverbrauch decken.
3. Das Netz deckt den restlichen Haushaltsbedarf.
4. Das Netz deckt den restlichen Systemverbrauch.

Der Systemverbrauch des Speichersystems wird separat erfasst. Er erhöht weder den ausgewiesenen Haushaltsverbrauch noch den Eigenverbrauch oder den Autarkiegrad.

---

## 4. Batteriemodell

Berücksichtigte Effekte:

- Modernes LiFePO4-Heimspeichersystem mit Hybridwechselrichter und DC-gekoppeltem Ladepfad (PV-Überschuss zuerst in den Speicher; Entladung über den Wechselrichter auf den AC-Haushaltsbus)

- Modellierte Verlustpfade mit getrennter Bilanz:
  - PV → Speicher
  - Zellverluste beim Laden
  - Zellverluste beim Entladen
  - Speicher → AC-Bus
  - Selbstentladung der Batterie
  - Systemverbrauch Standby

  Der effektive Gesamt-Roundtrip liegt weiterhin in der Größenordnung von etwa 94 %, wird aber aus mehreren modellierten Stufen abgeleitet.

- Speichergrößen entsprechen der herstellerseitig ausgewiesenen nutzbaren Kapazität (market usable kWh); interner BMS-/Chemie-Schutz ist darin bereits enthalten

- Im Standardmodell wird kein zusätzlicher Depth-of-Discharge-Abschlag angewendet (DEFAULT depthOfDischarge = 100 %)

- Realistische größenabhängige Lade- und Entladeleistungsbegrenzung moderner Hybrid-Heimspeichersysteme

Die Lade- und Entladeleistung wird über realistische, größenabhängige Leistungsgrenzen moderner Hybrid-Heimspeicher modelliert. Dadurch werden unrealistische Lade- und Entladeleistungen großer Speicher vermieden.

- Getrennte Bilanzierung von Haushaltsverbrauch und Systemverbrauch

Die Selbstentladung reduziert den Ladezustand der Batterie über die Zeit und wird als Batterieverlust berücksichtigt.

Der Systemverbrauch des Speichersystems (z. B. Elektronik, BMS, Kommunikation und Betriebsbereitschaft) wird separat bilanziert. Er kann durch PV, Batterie oder Netz gedeckt werden, erhöht aber nicht den ausgewiesenen Haushaltsverbrauch, Eigenverbrauch oder Autarkiegrad.

👉 Das Modell bildet das reale Verhalten eines Heimspeichers vereinfacht, aber praxisnah ab.

---

### 4.1 Notstromreserve

Optional kann eine Notstromreserve berücksichtigt werden.

Dabei wird ein Teil der Batteriekapazität für Notfälle reserviert

und im normalen Betrieb nicht genutzt.

👉 Modellierung:

Die Batterie entlädt nur bis zu einem definierten Mindestladestand

(State of Charge, SoC).

Beispiel:

Bei 2 kWh Notstromreserve startet die Jahres-Simulation mit 2 kWh gespeicherter
Energie. Diese Reserve ist vor aktiver Haushalts- und Auxiliary-Entladung geschützt.
Ab Batteriemodell 1.3.0 wird ein durch Selbstentladung entstehendes Defizit unter der
Reserve in jedem Zeitschritt automatisch wieder aufgefüllt (zuerst PV-Überschuss, dann
Netz; Abschnitt „Automatische Reservenerhaltung (Modell 1.3.0)“). Modelle bis 1.2.0 füllten
nicht nach (gespeicherte Berichte behalten diese Semantik).

👉 Auswirkungen:

Reduktion des für den regulären Betrieb nutzbaren Speicherbereichs bei gegebener Kapazität.
Die Größe der Wirkung auf Eigenverbrauch und Autarkie hängt vom Fall ab und wird nicht
pauschal beschrieben (frühere „leicht“-Aussagen wurden entfernt, 2026-12-26).

Für die Bemessung ist die Reserve ein zusätzlicher Kapazitätsbedarf
(Regel `dc-full-cycles-reserve-additive-v1`, Abschnitt 10 „Notstromreserve in der Bemessung“).

👉 Ziel:

Sicherstellung einer minimalen Energieverfügbarkeit bei Stromausfällen.

👉 Einschränkungen:

Keine Simulation realer Notstromsysteme

Keine Umschaltlogik bei Netzausfall

Keine Priorisierung einzelner Verbraucher

👉 Die Notstromreserve wird als geschützte Startenergie und Entladeboden modelliert
und ab Modell 1.3.0 automatisch gehalten (PV zuerst, dann Netz). Das Modell garantiert
keine Notstromversorgung und unterstellt nicht, dass jede reale Batterie diese
Betriebsart unterstützt.

---

### Details zur Simulation

Die Batteriesimulation basiert auf folgenden Annahmen:

- Ladung und Entladung erfolgen in 15-Minuten-Schritten (35.040 Zeitschritte pro Jahr, Δt = 0,25 h)

- Realistische größenabhängige Lade- und Entladeleistungsbegrenzung moderner Hybrid-Heimspeichersysteme (siehe Abschnitt 4)

- Wirkungsgrad wird berücksichtigt

- Die modellierte Speichergröße entspricht der ausgewiesenen nutzbaren Kapazität moderner Heimspeicher; ein zusätzlicher DoD-Abschlag wird im Standardmodell nicht angewendet (DEFAULT depthOfDischarge = 100 %)

- Optionale Notstromreserve bleibt eine separate, vom Anwender gewählte untere Kapazitätsgrenze (siehe Abschnitt 4.1)

- Für Legacy- oder Rohkapazitätsmodelle können benutzerdefinierte Spezifikationen weiterhin depthOfDischarge < 1.0 setzen

Der Eigenverbrauch und der Autarkiegrad beziehen sich auf den Haushaltsverbrauch. Der Systemverbrauch des Speichersystems wird separat bilanziert und erhöht diese Kennzahlen nicht künstlich.

👉 Wichtige Einschränkungen:

- Keine temperaturabhängigen Effekte

- Keine Alterung innerhalb eines Jahres

- Keine individuellen Steuerungsstrategien (z. B. Prognose oder dynamische Tarife)

- Keine Abbildung spezifischer Hersteller-Systeme

👉 Die Ergebnisse stellen eine realistische Näherung dar,

aber keine exakte Abbildung eines konkreten Speichersystems.

👉 Besonders bei großen PV-Anlagen kann die Leistungsbegrenzung

einen spürbaren Einfluss auf die Ergebnisse haben.

---

## 5. Vereinfachungen

Nicht explizit separat modelliert:

- temperaturabhängige Batterieeffekte

- Batteriealterung innerhalb eines Jahres

- dynamische Speichersteuerung (z. B. Prognosen oder variable Stromtarife)

- herstellerspezifische Systemlogik

- Netzrestriktionen

- detaillierte herstellerspezifische Wirkungsgradkennlinien von Batterie- und Hybridwechselrichtern

- Sub-Stunden-Inverterverhalten und dynamische Wirkungsgradkurven

---

## 6. Ergebnis

Die folgenden Kennzahlen beziehen sich auf die **technische Speichergrenze**, nicht auf die größere planerische Anfangskapazität. Jahresenergiewerte sind Mittelwerte der Wetterjahre 2006–2020.

### PV-Jahresertrag

Mittlere jährliche PV-Erzeugung aller Dachflächen nach den in PVGIS angesetzten Systemverlusten von 14 %. Mittelwert der Wetterjahre 2006–2020.

### Spezifischer Ertrag

PV-Jahresertrag geteilt durch die installierte Gesamtleistung aller Dachflächen.

`Spezifischer Ertrag = PV-Jahresertrag / PV-Gesamtleistung`

### Direktverbrauch ohne Speicher

PV-Energie, die im selben Stundenintervall unmittelbar den Haushaltsverbrauch einschließlich einer optionalen Wärmepumpe und einer optionalen EV-Heimladung deckt.

`EV₀ = Σ min(PV, Last)`

EV-first PV-surplus (`chargingStrategy: "pv-surplus"` without `phaseMode`, kernel input `getEvGridOnlyForYear`): the EV's grid-only top-up stays grid import in the 0 kWh baseline, exactly as in the battery runs (`battery.ts`). Implemented in `runPhysicalKernel` (`selfConsumptionExcludingGridOnly`, `packages/pv-core/src/physicalKernel.ts`):

`EV₀ = Σ min(PV, Last₀ − E_EV,Netz,₀)`

`Last₀` and `E_EV,Netz,₀` come from the EV plan of a house without a battery system (`getEvFirstWithoutStorageForYear`; `prepareScenario` → `evFirstPlan(0)`): no battery, no auxiliary demand, no PV reserved for it. Battery runs use the plan that reserves the auxiliary power of their own specification (`evFirstPlan(spec.auxiliaryPowerW)`). Household, heat pump, PV, driving demand and charging windows are identical; the charging schedule may differ.

Baseline grid import `Last₀ − EV₀` therefore contains all grid-only EV energy; baseline export is `PV − EV₀`. Before this correction (B2, 2026-12) the baseline used `Σ min(PV, Last)` on this path, so PV could serve grid-only EV energy; measured effect ≤ 0.86 kWh/a in representative setups and ≤ 8.15 kWh/a in stress setups (`research/ev-first-baseline-discrepancy/REPORT.md`). Stored reports keep their snapshot values. No-EV, unmanaged and storage-first paths are unchanged.

Version marker (as written for model 1.2.0; the current model is 1.3.1, which does not change this baseline): the kernel result carries `zeroStorageBaselineVersion = "zero-storage-baseline/v2"` (`ZERO_STORAGE_BASELINE_VERSION_EV_GRID_ONLY`) when only `getEvGridOnlyForYear` was supplied, and `"zero-storage-baseline/v3"` (`ZERO_STORAGE_BASELINE_VERSION_EV_NO_STANDBY`) when the plan without storage was supplied too, which production EV-first runs always do. v2 applied the formula to the plan of the battery runs, which reserves 15 W although no battery exists; effect: baseline grid import falls and direct consumption rises by the same amount, 2.1–3.1 kWh/a in the four reference cases (mean of 15 weather years; largest single weather year 6.5 kWh) and 9–10 kWh/a in the two golden-master cases with synthetic weather. New EV-first snapshots store the marker as `result_snapshot.zero_storage_baseline_version` and the load without storage as `speicherGrenz.averageLoadWithoutStorageKwhAnnual`; a v3 snapshot without that load, or with a value that is not a finite number above 0, is incompatible. Stored v2 reports are shown unchanged. Older snapshots omit it and stay readable; an unknown value makes the stored report incompatible (`packages/energy-simulation/src/zeroStorageBaseline.ts`, re-exported by `apps/speicher-physik/src/lib/zeroStorageBaseline.ts`).

In mathematical result formulas, `EV` historically denotes Eigenverbrauch. In section 2.4, EV denotes Electric Vehicle.

### Eigenverbrauch mit Speicher

Energie zur Deckung des Haushaltsverbrauchs aus direkter PV-Erzeugung und aus der Batterie. Maßgeblich ist die technische Speichergrenze, nicht die größere planerische Anfangskapazität.

`Eigenverbrauch mit Speicher = Direktverbrauch + Batterie → Haushalt (AC)`

Der Systemverbrauch des Speichersystems ist **nicht** Bestandteil dieses Eigenverbrauchs.

### PV-Energie zur Batterieladung

PV-Überschuss, der vor den modellierten Ladeverlusten für die Batterieladung vorgesehen wird.

### Batterie → Haushalt (AC)

Energie, die nach Zell- und Wechselrichterverlusten auf der AC-Seite an den Haushalt geliefert wird.

Batterieenergie, die den Systemverbrauch des Speichersystems deckt, ist hier **nicht** enthalten.

### Batterieverluste gesamt

Summe aus PV→Speicher-Verlust, Zellverlust beim Laden, Zellverlust beim Entladen, Speicher→AC-Verlust und Selbstentladung.

Der Systemverbrauch Standby ist **nicht** Bestandteil der Batterieverluste gesamt.

Die Summe wird aus den ungerundeten Komponenten gebildet und erst danach gerundet. Einzeln gerundete Komponenten können vom gerundeten Gesamtwert um 1 kWh abweichen.

### Systemverbrauch Standby

Konstanter modellierter Eigenbedarf des Speichersystems von 15 W. Dies entspricht bei 8760 Stunden rund 131 kWh pro Jahr. Der Bedarf kann durch PV, Batterie oder Netz gedeckt werden.

Der Systemverbrauch wird separat bilanziert und ist nicht Bestandteil des Haushaltsverbrauchs, Eigenverbrauchs oder Autarkiegrads.

### Netzbezug Haushalt mit Speicher

Netzenergie zur Deckung des verbleibenden Haushaltsverbrauchs einschließlich einer optionalen Wärmepumpe und einer optionalen EV-Heimladung.

`Netzbezug Haushalt = modellierter Haushaltsverbrauch − Eigenverbrauch mit Speicher`

Netzenergie für den Systemverbrauch des Speichersystems ist **nicht** enthalten.

### Modellierte Netzeinspeisung

Im Modell verbleibender PV-Überschuss nach direktem Haushaltsverbrauch, Systemverbrauch und Batterieladung.

Der Wert stammt aus dem expliziten Netzeinspeisungs-Ledger der Simulation (Mehrjahresmittel an der technischen Speichergrenze). Es handelt sich **nicht** um eine EEG-Abrechnungsgröße und **nicht** um eine exakte Vorhersage des physikalischen Stromzählers. Eine Rekonstruktion als „PV-Jahresertrag − Eigenverbrauch“ wird nicht verwendet.

### Autarkiegrad

`Autarkiegrad = Eigenverbrauch / modellierter Haushaltsverbrauch × 100 %`

- Der Haushaltsverbrauch enthält eine optionale Wärmepumpe und eine optionale EV-Heimladung.
- Der Systemverbrauch des Speichersystems ist ausgeschlossen.
- Autarkie wird getrennt ohne und mit Speicher berechnet.
- Das Ergebnis ist der Quotient der Mehrjahres-Mittelwerte (nicht das Mittel von jährlichen Prozentwerten).

### Eigenverbrauchsquote

`Eigenverbrauchsquote = Eigenverbrauch mit Speicher / PV-Jahresertrag × 100 %`

- Es wird nur der Haushalts-Eigenverbrauch verwendet.
- Der Systemverbrauch des Speichersystems ist ausgeschlossen.
- Das Ergebnis ist der Quotient der Mehrjahres-Mittelwerte.

### Veränderungen

`Δ Eigenverbrauch = Eigenverbrauch mit Speicher − Direktverbrauch ohne Speicher`

`Δ Autarkie = (Eigenverbrauch mit Speicher − Direktverbrauch ohne Speicher) ÷ modellierter Haushaltsverbrauch × 100`

Δ Autarkie wird in **Prozentpunkten** ausgewiesen (nicht als „%“ des Autarkiegrads). Die Einzelwerte Autarkie ohne/mit Speicher bleiben ganzzahlig gerundet; Δ Autarkie wird aus den ungerundeten Quotienten gebildet und erst danach gerundet.

---

## 7. Genauigkeit

Diese Berechnung ist eine Erstabschätzung.

Die Abweichung kann je nach Übereinstimmung des Standardlastprofils mit dem
tatsächlichen Verbrauch, lokaler Verschattung, Wetterabweichungen und den
Eigenschaften des konkreten Speichersystems deutlich variieren. Eine
Genauigkeitsgarantie besteht nicht.

Wichtige Einschränkungen:

- BDEW H0 ist ein Standardprofil, kein gemessenes Haushaltsprofil
- lokale Verschattung wird nicht modelliert
- PVGIS-Wetterjahre sind historische Eingangsdaten, keine Ertragsgarantie
- herstellerspezifische Steuerstrategien und Wirkungsgradkennlinien werden nicht modelliert

---

## 8. Ziel

Ermittlung der technisch sinnvollen Speichergrenze.

Eine wirtschaftlich optimale Speichergröße wird in dieser Analyse nicht berechnet. Dafür müssen zusätzlich unter anderem Anschaffungskosten, Strompreis, Einspeisevergütung und mögliche Förderungen berücksichtigt werden.

Für detaillierte Wirtschaftlichkeitsanalysen siehe Premium-Version.

---

## 9. Interpretation der Ergebnisse

Die berechneten Werte dienen zur Orientierung bei der Auswahl der Speichergröße.

Wichtige Hinweise:

- Ein höherer Eigenverbrauch bedeutet nicht automatisch eine bessere Wirtschaftlichkeit  

- Große Speicher erhöhen den Eigenverbrauch, sind aber oft wirtschaftlich nicht sinnvoll  

- Die technisch sinnvolle Speichergrenze liegt in dem Bereich, ab dem zusätzliche Speicherkapazität den Eigenverbrauch nur noch geringfügig erhöht

👉 Einfluss der Eingaben:

Die Ergebnisse der Simulation hängen direkt von den eingegebenen Parametern ab.

Wichtige Einflussfaktoren:

PV-Anlage (kWp)

Eine größere PV-Anlage erhöht die verfügbare Energie und damit den potenziellen Eigenverbrauch.

Haushaltsverbrauch

Ein höherer Verbrauch erhöht den Bedarf an gespeicherter Energie.

Dadurch kann ein größerer Speicher sinnvoll sein.

Wärmepumpe

Eine Wärmepumpe verschiebt den Verbrauch in Zeiten mit geringerer PV-Erzeugung.

Dadurch steigt die Bedeutung des Speichers.

Notstromreserve

Eine aktivierte Notstromreserve reduziert bei gegebener Kapazität den für den regulären
Betrieb nutzbaren Speicherbereich. Seit der Regel `dc-full-cycles-reserve-additive-v1`
wird die Reserve zur technischen Speichergrenze addiert; die Energiekennzahlen gelten für
die empfohlene Anfangskapazität mit Reserve (Abschnitt 10).

👉 Wichtig:

Die technisch sinnvolle Speichergrenze ergibt sich aus dem Zusammenspiel der technischen Eingaben und Simulationsannahmen.

Es gibt keine universell „richtige“ Speichergröße ohne Berücksichtigung des individuellen Systems.

---

## 10. Empfehlung

Die technisch sinnvolle Speichergrenze ist individuell und hängt unter anderem ab von:

- Ihrem Stromverbrauch  

- der Größe der PV-Anlage  

- Ihrem Lastprofil  

👉 Neue Berechnungen (`speicher-grenze-result/v3`) bestimmen die technische Speichergrenze
über die Auslastung: Sie ist die größte untersuchte nutzbare Kapazität mit im Mittel mindestens
250 äquivalenten DC-Vollzyklen pro Jahr, ermittelt ohne Notstromreserve (Abschnitt
„Ermittlung der technischen Speichergrenze“). Der abnehmende Zuwachs des Eigenverbrauchs mit
wachsender Kapazität wird weiterhin im Diagramm gezeigt, ist aber kein Auswahlkriterium mehr.
Die frühere 50-kWh-Regel gilt nur für gespeicherte Berichte der Schemaversionen v1 und v2
(Korrektur 2026-12-26: dieser Absatz beschrieb noch die frühere Regel).

---

### Technische Speichergrenze und Kaufplanung

Die Analyse unterscheidet drei Begriffe:

1. **Technische Speichergrenze (Simulationsergebnis)**  
   Die größte untersuchte nutzbare Kapazität mit mindestens 250 äquivalenten DC-Vollzyklen im Mittel der 15 Wetterjahre. DC-Entladung = `totalDischargedKwh + dischargeLossBatteryToAcKwh`. Nicht verwendet wird `totalDischargedFromSocKwh`. 250 Zyklen sind eine Orientierung, keine gesetzliche Grenze. Gespeicherte Berichte der Schemaversionen v1 und v2 behalten die frühere 50-kWh-Eigenverbrauchsregel.

2. **Empfohlene Anfangskapazität**
   Nutzbare Kaufkapazität:

   `Empfohlene Anfangskapazität = Math.ceil(technische Speichergrenze / PLANNING_REMAINING_CAPACITY_FRACTION)`

   mit `PLANNING_REMAINING_CAPACITY_FRACTION = 0.80` in
   `apps/speicher-physik/src/lib/speicherRecommendation.ts`.

   Mit Notstromreserve \(R > 0\) gilt die Regel `dc-full-cycles-reserve-additive-v1`
   (siehe „Notstromreserve in der Bemessung“ unten):
   `Empfohlene Anfangskapazität = Math.ceil((technische Speichergrenze + R) / 0.80)`.
   Für \(R = 0\) sind beide Formeln identisch.

   Aufrundung erfolgt mit `Math.ceil` in ganzen kWh. Bei technischer Größe 0 bleibt die empfohlene Anfangskapazität 0. 80 % von der Anfangskapazität ist die planerische Restkapazität nach 10 Jahren. Das ist keine simulierte Alterung. Die Energiekennzahlen eines neuen Berichts (`speicher-grenze-result/v3`) werden für die Anfangskapazität gelesen, wenn diese Kapazität im Sweep liegt. Liegt sie außerhalb, werden die Kennzahlen nicht durch eine andere Größe ersetzt. Gespeicherte v2-Berichte lesen die Kennzahlen weiter an der eingefrorenen technischen Speichergrenze.

3. **Wirtschaftlich optimale Speichergröße**
   Wird in SpeicherGrenze **nicht** berechnet. Dafür wären unter anderem
   Anschaffungskosten, Strompreis, Einspeisevergütung und mögliche Förderungen
   erforderlich.

**Beispiel:** Technische Speichergrenze 6 kWh → empfohlene Anfangskapazität
8 kWh, weil `Math.ceil(6 / 0.80) = 8`. Nach 10 Jahren verbleiben planerisch
6,4 kWh nutzbare Kapazität.

👉 **Wichtig:** Eigenverbrauch, Autarkie, Netzbezug und die Speicherflüsse eines neuen Berichts beziehen sich auf die empfohlene Anfangskapazität. Die technische Speichergrenze bleibt das Auslastungsergebnis. Die 15 Wetterjahre sind kein Alterungsverlauf. Die tatsächliche Alterung hängt unter anderem von Hersteller, Batteriechemie, Temperatur, Betriebsstrategie, Zyklenzahl, Entladetiefe und Garantiebedingungen ab.

#### Notstromreserve in der Bemessung (`dc-full-cycles-reserve-additive-v1`, ab 2026-12-26)

Vom Owner freigegebene Planungsmethodik C1 (Forschungsbericht
`research/battery-model-validation/RESERVE_REPORT.md`, lokal, nicht versioniert).
Registereintrag: `speichergrenze-backup-reserve-additive-v1` (`@pv-methodology/registry`).

Größen (Code: `apps/speicher-physik/src/lib/speicherRecommendation.ts`):

| Größe | Formel | Funktion |
|---|---|---|
| Technische Speichergrenze \(C_{tech}\) | \(\max\{C : \bar n_{DC}(C, R=0) \ge 250\}\) auf der ganzzahligen Achse 3–30 kWh | `deriveDcFullCycleTechnicalSize` auf dem Sweep ohne Reserve |
| Notstromreserve \(R\) | Eingabe, 0–5 kWh, nicht gerundet | `requireBackupReserveKwh` |
| Erforderliche Restkapazität \(C_{Ziel}\) | \(C_{tech} + R\) (0, wenn \(C_{tech} = 0\)) | `deriveRequiredRemainingCapacityKwh` |
| Empfohlene Anfangskapazität \(C_{Anfang}\) | \(\lceil (C_{tech} + R) / 0.80 \rceil\) | `deriveRecommendedInitialCapacityKwh` |
| Simulierte Kapazität | \(C_{Anfang}\) mit Entladeboden \(R\) | Haupt-Sweep mit `backupReserveKwh = R` |
| Betriebskapazität oberhalb der Reserve nach 10 Jahren | \(0.80 \cdot C_{Anfang} - R \ge C_{tech}\) | `remainingOperatingKwh` in `deriveSpeicherBusinessMetrics` |

Ablauf in `calculateSpeicherResult` bei \(R > 0\):

1. Haupt-Sweep 0 und 3–30 kWh mit Reserve \(R\) (unverändert; liefert alle physikalischen
   Ergebnisse, Tagesprofile und EV-Metadaten).
2. Zusätzlicher Sweep derselben vorbereiteten Szenariodaten (kein weiterer PVGIS-Abruf) mit
   `backupReserveKwh = 0`, `retainStorageFirst = false`. Er dient nur der Bestimmung von
   \(C_{tech}\) und wird als `speicherGrenz.technicalSizingSweep` (nur die R=0-Maps,
   `backupReserveKwh: 0`) gespeichert.
3. Die Energiekennzahlen werden aus dem Haupt-Sweep an \(C_{Anfang}\) gelesen. Werte ohne
   Reserve werden nicht für den Speicher mit Reserve verwendet.

Bei \(R = 0\) wird kein zweiter Sweep gerechnet und kein `technicalSizingSweep`
geschrieben; Payload und Kennzahlen sind identisch mit der vorherigen Regel (nur die
Kennung `presentation.sizingRule` ist neu).

DC-Vollzyklen bleiben \(n_{DC} = (E_{AC,Entl} + E_{Verl,BAT\to AC}) / C\) mit der
gesamten nutzbaren Kapazität \(C\) im Nenner. Sie werden nicht mit \(C - R\) umdefiniert.
Der Speicher \(C_{Anfang}\) mit Reserve erreicht deshalb in der Regel weniger als 250
DC-Vollzyklen; das ist erwartet.

Liegt \(C_{Anfang}\) außerhalb 3–30 kWh (z. B. \(C_{tech} \ge 23\) bei \(R = 2\)), wird
nicht auf 30 kWh begrenzt: Die Empfehlung bleibt stehen, die Energiekennzahlen und
Tagesprofile werden als nicht verfügbar ausgewiesen (wie bisher für R = 0 oberhalb
24 kWh). Erreicht keine Kapazität 250 Zyklen, bleibt es beim Ergebnis „keine technische
Speichergrenze“; es wird keine Kapazität erfunden.

Robustheit (WPuQ-Kohorte): `simulateRobustnessProfile`
(`apps/speicher-physik/src/lib/robustnessSimHelpers.ts`) bestimmt pro Profil
\(C_{tech}\) ohne Reserve und simuliert die Energiekennzahlen mit \(R\) an der
Energiekapazität. Die Fortsetzung (`robustnessContinuation.sizingRule`) trägt die
Regel; ältere Fortsetzungen ohne diese Kennung laufen mit der früheren Regel weiter
(`reserveTreatmentOfSizingRule`).

Quelle zur begrifflichen Trennung: Orth, Weniger, Meissner (2022), Sonnenenergie 2/2022,
S. 17 (Registereintrag `orth-2022-auslegung-solarstromspeicher`): Die Notstromreserve ist
nicht zur Eigenverbrauchsoptimierung vorgesehen und bei der Auslegung zusätzlich zu
berücksichtigen. Die Quelle stützt weder die Größe der Reserve noch C250 noch die
konkrete Formel; diese sind die Planungsmethodik von SPEICHERGRENZE.

Versionen und Kompatibilität:

- `presentation.sizingRule` (eingefroren) und `robustnessContinuation.sizingRule`:
  `dc-full-cycles-reserve-additive-v1` für alle neuen Berechnungen (auch R = 0).
  `dc-full-cycles-v1` bedeutet: Reserve im Sweep (frühere Regel, \(C_{tech}\) mit Reserve,
  \(\lceil C_{tech}/0.80 \rceil\)). Gespeicherte v3-Berichte mit dieser Kennung werden
  unverändert mit ihren eingefrorenen Werten geöffnet und weisen die frühere Regel aus.
- `result_schema_version` bleibt `speicher-grenze-result/v3`, `BATTERY_MODEL_VERSION`
  bleibt unverändert; keine DB-Migration. SPEICHERWERT (`SOURCE_REUSE_POLICY_V1` pinnt v3)
  kann neue Berichte weiter übernehmen.
- Code vor dieser Änderung kennt die neue Kennung nicht und öffnet neue Berichte als
  inkompatibel (Rollback-Risiko).
- v1/v2-Berichte haben keine `sizingRule` und behalten die frühere 50-kWh-Eigenverbrauchsregel.
  Ein v3-Bericht mit fehlender oder unbekannter Kennung wird als inkompatibel abgewiesen
  (`parsePresentation` in `historicalSpeicherReport.ts`).

**Beispiel:** \(C_{tech} = 10\) kWh, \(R = 2\) kWh → \(\lceil 12 / 0.80 \rceil = 15\) kWh;
nach 10 Jahren planerisch 12 kWh, davon 2 kWh Reserve und 10 kWh Betriebskapazität.

#### Herstellerkontext (Beispiele, keine Empfehlung)

Herstellergarantien zeigen, dass eine verbleibende Speicherkapazität häufig über
einen bestimmten Zeitraum, eine Zyklenzahl oder einen Energiedurchsatz definiert
wird. Die konkreten Bedingungen unterscheiden sich jedoch je nach Produkt.
Beispiele (sonnenBatterie 10 performance, Enphase IQ Battery 5P-Garantie,
Tesla Powerwall 2 European Warranty) sowie weitere Herstellerseiten
(Huawei LUNA, BYD Battery-Box, Tesla Powerwall) sind ausschließlich im zentralen
Register **Methodik & Quellen** (`packages/pv-methodology`,
`@pv-methodology/registry`) hinterlegt. Keine offiziellen Quell-URLs in dieser Datei duplizieren.

Die in SpeicherGrenze für neue Berechnungen verwendeten 80 %
(`PLANNING_REMAINING_CAPACITY_FRACTION = 0.8`) sind deshalb keine Übernahme einer
bestimmten Herstellergarantie, sondern eine einheitliche und vorsichtige
Planungsannahme. Gespeicherte Berichte der Schemaversionen v1 und v2 behalten die
frühere Annahme von 75 % (`LEGACY_PLANNING_REMAINING_CAPACITY_FRACTION = 0.75`);
v3-Berichte lesen den eingefrorenen Wert `presentation.planningRemainingFraction`
(Korrektur 2026-12-26: hier stand zuvor 75 % als aktueller Wert). Vor dem Kauf müssen die
Garantiebedingungen des konkret angebotenen Speichers geprüft werden. Diese Herstellerangaben stellen keine
Empfehlung oder Endorsement von PVNavigator dar.

Quellenstand: siehe Methodik & Quellen (`@pv-methodology/registry`)

### Ermittlung der technischen Speichergrenze

Als Vergleichspunkt wird zunächst der Betrieb ohne Batteriespeicher mit 0 kWh betrachtet. Anschließend werden nutzbare Speicherkapazitäten von 3 bis 30 kWh simuliert. Zwischen 3 und 30 kWh beträgt die Schrittweite 1 kWh. Neue Berechnungen tragen die Kennung usable-kwh-3-30-v1. Gespeicherte Berichte behalten die Kapazitäten ihrer Berechnung.

**Aktuelle Regel (neue Berechnungen, `speicher-grenze-result/v3`,
`dc-full-cycles-reserve-additive-v1`):** Für jede Kapazität \(C\) des Sweeps ohne
Notstromreserve werden die äquivalenten DC-Vollzyklen
`n_DC(C) = (totalDischargedKwh + dischargeLossBatteryToAcKwh) / C` im Mittel der
15 Wetterjahre bestimmt. Die technische Speichergrenze ist die größte Kapazität mit
`n_DC ≥ 250` (`DC_FULL_CYCLES_PER_YEAR_MINIMUM`, genau 250 zählt;
`deriveDcFullCycleTechnicalSize` in `speicherRecommendation.ts`). Erreicht keine Kapazität
250 Zyklen, gibt es keine technische Speichergrenze und keine Ersatzgröße. Die Grenze kann
nicht über 30 kWh liegen, weil nur bis 30 kWh simuliert wird; die empfohlene
Anfangskapazität kann darüber liegen (siehe „Notstromreserve in der Bemessung“).

**Frühere Regel (nur gespeicherte Berichte v1/v2, `marginal-eigenverbrauch-50`):** Für jede
Kapazitätsstufe wurde der zusätzliche jährliche Eigenverbrauch gegenüber der vorherigen
simulierten Stufe bestimmt, `ΔEV(Cᵢ) = EV(Cᵢ) − EV(Cᵢ₋₁)`. Lag er erstmals unter 50 kWh pro
Jahr, wurde die vorherige Stufe als technische Speichergrenze ausgewiesen (genau 50 kWh löste
die Grenze nicht aus; ohne Unterschreitung bis 30 kWh: 30 kWh). Solche Berichte werden mit
ihren eingefrorenen Werten geöffnet und nicht nach der aktuellen Regel neu bewertet.
(Korrektur 2026-12-26: dieser Abschnitt beschrieb die 50-kWh-Regel zuvor als aktuelle Regel.)

---

## 11. Nächster Schritt

Diese Analyse zeigt die technisch sinnvolle Speichergröße basierend auf physikalischen Daten.

Für eine fundierte Entscheidung empfehlen wir eine Wirtschaftlichkeitsanalyse, die zusätzlich berücksichtigt:

- Strompreise  

- Einspeisevergütung  

- Investitionskosten  

- Förderprogramme  

---

## 12. Gesamtsystem-Genauigkeit

Die Einschätzung der Gesamtsimulation ergibt sich aus dem Zusammenspiel mehrerer Modellkomponenten:

### PV-Erzeugung (PVGIS)

- Physikalische Modellierung auf Basis historischer Klimadaten
- Wetterjahre sind Eingangsdaten, keine Ertragsgarantie
- lokale Verschattung wird nicht modelliert

### Lastprofil (BDEW)

- Statistisches Standardprofil (BDEW H0), kein gemessenes Haushaltsprofil
- Individuelle Abweichungen möglich
- Größter Unsicherheitsfaktor im Modell

### Batteriesimulation

- Physikalisch basiertes Modell mit praxisnahen Annahmen
- Vereinfachungen bei Steuerung und realem Systemverhalten
- herstellerspezifische Steuerstrategien und Wirkungsgradkennlinien werden nicht modelliert

---

👉 Gesamteinschätzung:

Die Abweichung kann je nach Übereinstimmung des Standardlastprofils mit dem
tatsächlichen Verbrauch, lokaler Verschattung, Wetterabweichungen und den
Eigenschaften des konkreten Speichersystems deutlich variieren. Eine
Genauigkeitsgarantie besteht nicht.

---

👉 Wichtig:

Die tatsächliche Abweichung hängt stark davon ab,

wie gut das Lastprofil dem realen Verbrauch entspricht.

➡️ Diese erweiterte Analyse ist in der Premium-Version verfügbar.

---

## 🔍 Transparenz

Diese Berechnung basiert auf einem physikalischen Modell,

das nachvollziehbar und reproduzierbar ist.

Wir verwenden:

- PVGIS-Daten (EU JRC)

- BDEW Standardlastprofile

- ein deterministisches Batteriesimulationsmodell

Das Batteriemodell bilanziert separat:

- PV-Ladeverluste

- Zellverluste

- Wechselrichterverluste

- Selbstentladung

- Systemverbrauch Standby

👉 Die Berechnung basiert auf transparenten technischen Annahmen und nachvollziehbaren Modellen.

---

## Mehrjahressimulation und SoC-Randbedingungen

### Wetterjahre und Simulationsstruktur

Die Produktions-Mehrjahressimulation verwendet die Wetterjahre **2006 bis 2020** (15 historische Wetterjahre).

Implementiertes Verhalten:

- Jedes Wetterjahr wird **separat** simuliert.
- Jedes Jahr enthält genau **35040** Viertelstundenintervalle (Δt = 0,25 h).
- Für jedes Jahr werden alle Speicherkapazitäten von **3 bis 30 kWh** (Schrittweite 1 kWh) simuliert. Neue Berechnungen tragen die Kennung `usable-kwh-3-30-v1`.
- Die Jahre werden **nicht** zu einer durchgehenden Timeline von N × 35040 Schritten zusammengefügt.
- Jede Kombination aus Speicherkapazität und Wetterjahr startet eine **neue** Batteriesimulation.
- Es gibt **keinen** SoC-Übertrag vom 31. Dezember auf den 1. Januar.
- Es gibt **kein** Warm-up-Jahr.
- Es gibt **keine** zyklische SoC-Konvergenz (kein Schließen der Jahresgrenze auf den Anfangs-SoC).
- Scheitert die Berechnung eines Jahres (z. B. ungültiges PV-/Lastprofil), bricht die gesamte Berechnung ab; Jahre werden **nicht** stillschweigend übersprungen.

### Mehrjahresmittel und Speichergrenze

Für jede nutzbare Kapazität \(C\) gilt:

```
EV_mean(C) = (1/N) × Σ_y EV_y(C)
wobei N = Anzahl der Wetterjahre (hier N = 15 für 2006–2020).
```

Der marginale Eigenverbrauchszuwachs zwischen aufeinanderfolgenden simulierten Kapazitäten:

```
ΔEV(C_i) = EV_mean(C_i) − EV_mean(C_(i−1))
```

Auswahl der technischen Speichergrenze für neue Berechnungen:

- Für jede untersuchte nutzbare Kapazität wird die DC-Entladung über die 15 Wetterjahre gemittelt.
- Vollzyklen = mittlere DC-Entladung / nutzbare Kapazität.
- Die technische Speichergrenze ist die größte untersuchte Kapazität mit mindestens 250 Vollzyklen,
  ermittelt im Sweep ohne Notstromreserve (`dc-full-cycles-reserve-additive-v1`; bei R = 0 ist
  das der Haupt-Sweep).
- Exakt 250 zählt. Fehlt die DC-Entladung, gibt es keine Ersatzgrenze. Liegt keine Kapazität bei mindestens 250, wird keine Ersatzgröße empfohlen.
- Die frühere Regel `ΔEV < 50 kWh/Jahr` gilt nur noch für gespeicherte Berichte ohne die neue Schemaversion.
- Jahreswerte aus dem Ledger sind arithmetische Mittel der N Jahresergebnisse.
- Autarkiegrad und Eigenverbrauchsquote der ausgewiesenen Anfangskapazität sind Quotienten der gemittelten Energiewerte.

### Anfangs-SoC

Implementiertes Verhalten (Modellversion 1.0.0):

- Ohne Notstromreserve startet jeder Jahreslauf mit **0 kWh** (`soc = 0`).
- Der Anfangs-SoC ist **nicht** 50 %, nicht voll und nicht vom vorherigen Wetterjahr geerbt.
- Mit Notstromreserve \(R\) gilt
  `minSoc = clamp(R / C, 0, maxSoc)`, dann
  `initialSocKwh = minSoc × C` (nutzbare Kapazität) und `initialSoc = minSoc`.
  `socStartKwh` / `socStartPct` melden diesen Anfangswert.
  Weil `minSoc` bereits auf `[0, maxSoc]` begrenzt ist, kann der Start-SoC weder negativ
  noch oberhalb des modellierten Maximums liegen.
- Die Reserve ist vor aktiver Haushalts- und Auxiliary-Entladung geschützt
  (`soc > minSoc` sowie Entladekopfraum nur oberhalb der Reserve).
- Selbstentladung ist ein physikalischer Verlust, wirkt auf die gesamte gespeicherte Energie
  (Reserve eingeschlossen) und wird **nicht** durch eine aufwärts gerichtete `minSoc`-Klemme
  ausgeglichen.
- **Ab Modell 1.3.0** wird das Defizit unter der Reserve physikalisch nachgeladen (PV-Überschuss,
  dann Netz, mit Ladewirkungsgraden und gemeinsamem Ladeleistungsbudget; siehe
  „Automatische Reservenerhaltung (Modell 1.3.0)“). Bis 1.2.0 (nur noch in gespeicherten
  Berichten) fiel der SoC nach Selbstentladung unter die Reserve und wurde nur durch spätere
  PV-Ladung wieder angehoben; Netzladung gab es nicht.
- Es gibt **keine** unverbuchte Ladungsbuchung.
- Numerische Sicherheitsgrenzen bleiben `[0, maxSoc]`.
- **Anfangs-SoC-Konvention (unverändert):** Jahreslauf beginnt bei `minSoc` (Reserve voll). Das
  Jahr startet also nie mit Defizit; der Anfangszustand wird nicht aus dem Netz „gekauft“.

> **Behoben in Modellversion 1.0.0.**
> Die frühere Backup-Reserve-SoC-Klemme (`soc = max(soc, minSoc)` nach Selbstentladung und
> am Intervallende) erzeugte unverbuchte Energie und erhöhte `energyBalanceErrorKwh`.
> Mit korrekter Initialisierung und ohne Aufwärtsklemme schließt die Energiebilanz
> innerhalb der numerischen Toleranz.

### Automatische Reservenerhaltung (Modell 1.3.0)

Eingeführt mit `BATTERY_MODEL_VERSION = "1.3.0"` (2026-12-26); Sizing-Regel
`dc-full-cycles-reserve-additive-v1` bleibt unverändert. Gilt nur für \(R>0\); für \(R=0\) waren
in Modell 1.3.0 alle Simulationsergebnisse gegenüber 1.2.0 **bitgleich** (ab 1.3.1 nicht mehr,
weil die korrigierte Ladegrenze auch reservefreie Läufe betrifft) (geprüft: Szenarien A–E, alle
Kapazitäten, `research/battery-model-validation/s15_compare_m13.mjs`), es kommen nur Felder
mit dem Wert 0 hinzu.

**Verhalten.** Die gewählte Reserve ist geschützt: keine Entladung in Haushalt, Wärmepumpe,
EV, Auxiliary oder Netzeinspeisung. Selbstentladung wirkt auf die gesamte gespeicherte
Energie. Ein Defizit unter der effektiven Reserve wird je Zeitschritt zuerst aus PV-Überschuss,
dann aus dem Netz wiederhergestellt. Netzladung dient **ausschließlich** der Reservenerhaltung
(keine allgemeine Netzladung, kein Arbitrage-Betrieb, keine Ladung der Normalkapazität).

**Variablen** (je 15-min-Schritt \(\Delta t=0{,}25\) h): \(C\) nutzbare Kapazität, \(R\) gewählte
Reserve, \(R_\mathrm{eff}=\min(R,\,C\cdot\mathrm{DoD})\) effektive Reserve (bei Alterung
\(C=C_\mathrm{eff}\)), \(E\) gespeicherte Energie, \(r=(1-0{,}01)^{\Delta t/730}\) Selbstentladungsfaktor je Schritt,
\(\eta_\mathrm{in}=\eta_{\mathrm{PV\to Batt}}\cdot\eta_\mathrm{chem}=0{,}98\cdot0{,}99\),
\(P_\mathrm{chg}\Delta t\) Ladeleistungsbudget (AC-seitig, roh).

**Reihenfolge je Schritt** (`calculateBatterySimulation`, `packages/pv-core/src/battery.ts`):

1. Selbstentladung: \(E \leftarrow rE\) (Verlust wird verbucht).
2. Direkter PV-Verbrauch Haushalt, dann Auxiliary (unverändert).
3. Defizit \(D=\max(0,\,R_\mathrm{eff}-E)\); `D < 1e-12` kWh zählt als erfüllt.
4. PV-Nachfüllung: \(x_\mathrm{pv}=\min(\mathrm{PV}_\mathrm{rest},\,D/\eta_\mathrm{in},\,\text{Budget})\);
   \(E \mathrel{+}= \eta_\mathrm{in}x_\mathrm{pv}\); Budget \(-= x_\mathrm{pv}\).
5. Netz-Nachfüllung des Restdefizits: \(x_\mathrm{grid}=\min(D'/\eta_\mathrm{in},\,\text{Budget})\) mit demselben
   Wirkungsgrad (Annahme: Netzladung nutzt denselben Ladepfad wie PV-Ladung; nicht gemessen).
6. Normale PV-Ladung mit dem **verbleibenden** Budget (gemeinsames Budget; Ladegrenze
   \(\min(\mathrm{PV}_\mathrm{rest},\,E_\mathrm{frei}/\eta_\mathrm{in},\,\text{Budget})\) ab Modell 1.3.1,
   Abschnitt „Ladegrenze der Normalladung (Modell 1.3.1)“), dann Einspeisung des Rests.
7. Entladung nur oberhalb \(R_\mathrm{eff}\); Netz für Resthaushalt, Auxiliary und netz-only-EV.
8. Nicht erfüllbares Defizit bleibt als Zustand stehen und wird in späteren Schritten
   wiederhergestellt (`reserveDeficitSteps`, `reserveDeficitMaxKwh`, `reserveDeficitEndKwh`).
   Der SoC wird **nie** nach oben geklemmt.

Bei vollständiger Wiederherstellung wird exakt das Defizit addiert (kein Rundungsrest).

**Isolierte Reserve** (keine Last, kein PV, kein Standby): jährlich wiederhergestellte
gespeicherte Energie \(N\,R\,(1-r)\) mit \(N=35\,040\) (≈ 12,06 % von \(R\)); Netzbezug
= gespeichert / \(\eta_\mathrm{in}\): R=1,5 / 2 / 3 kWh → 0,186 / 0,249 / 0,373 kWh/a.
Produktion und unabhängige Referenz stimmen auf ~1e-9 kWh überein
(`research/battery-model-validation/s14_reserve_maintenance_unit.ts`, 242 Prüfungen).
Typisches Haushaltsjahr (C=10 kWh, 4 200 kWh/a): Netz 0,03–0,07 kWh/a, PV 0,001–0,005 kWh/a.

**Buchungsregeln** (jede Energiemenge genau einmal):

| Größe | Bedeutung |
|---|---|
| `pvToReserveKwh` | PV-Überschuss (AC-seitig), der das Defizit füllt; Teil von `totalChargedKwh` / `hourlyChargeKwh` |
| `gridToReserveKwh` | Netzbezug für die Reserve; **nicht** in `gridToHouseholdKwh` / `hourlyGridImportKwh` |
| `reserveRestoredStoredKwh` | wiederhergestellte gespeicherte Energie (Teil der SoC-Bilanz) |
| `reserveChargeLossKwh` | Wandlungsverlust der Nachfüllung (Teil von `chargeLossKwh`) |
| `reserveDeficitEndKwh`, `…MaxKwh`, `…Steps` | verbleibendes/maximales Defizit, Schritte mit Defizit |
| `reserveTargetKwh`, `reserveCapacityShortfallKwh` | \(R_\mathrm{eff}\); \(R-R_\mathrm{eff}\), falls \(R>C\cdot\mathrm{DoD}\) |

- Gesamter Zählerbezug (Kernel `gridImportKwh`, Meter-Ledger, SPEICHERWERT-Kosten) =
  Haushalt + Auxiliary + Reserve. Reservennetzbezug ist **kein** Haushaltsverbrauch und wird
  **nicht** dem PV-Eigenverbrauch zugerechnet; `selfConsumption`, Autarkie und Haushalts-Netzbezug
  bleiben Haushaltsgrößen.
- DC-Vollzyklen bleiben entladungsbasiert (`batteryDischarged`); die Nachfüllung erzeugt keine
  Zyklen.
- Floor-first-Konvention: Netzenergie füllt nur bis zum Boden; alles darüber Entladene gilt
  als PV-stammend.
- Energiebilanz je Schritt (AC-Bus): PV + Netz(Haushalt, Aux) + Entladung = Last + Aux +
  Ladepfad(inkl. PV→Reserve) + Einspeisung; Reservennetzbezug tritt über die gespeicherte
  Energie in die SoC-Bilanz ein.

**Reserve nicht erreichbar.** Bei gealterter Kapazität oder \(R\ge C\) ist
\(R_\mathrm{eff}=C\cdot\mathrm{DoD}\); dann gibt es keine reguläre Entladung, `reserveCapacityShortfallKwh`
dokumentiert die Lücke. Bei sehr kleiner Ladeleistung bleibt ein Defizit stehen (kein
heimliches Auffüllen).

**SPEICHERWERT.** Reservennetzbezug zählt als gekaufter Strom (`gridToReserveKwh` je Zeile
und Mittel im Ledger, Validator: Import = Haushalt + Auxiliary + Reserve für ≥ 1.3.0;
bei älteren Ledgern darf das Feld nicht vorhanden sein). Nutzen = vermiedener Netzbezug −
entgangene Einspeisevergütung; kein Geldwert für Notstrom; Reserve bleibt in kWh fest
(nicht mit der Alterung skaliert). Offline-Lauf B (Standard-EV) und E (Storage-first-EV), R=2 kWh:
Nutzen nach 10/15 Jahren Δ −0,05 / −0,10 € gegenüber 1.2.0 (B).

**Kompatibilität / Rollback.** Gespeicherte Berichte, Jahresreihen und Ledgers mit Modell
1.2.0 behalten ihre Semantik und werden nicht neu berechnet
(`StoredBatteryModelVersion`, `modelVersionHasReserveMaintenance`,
`powerLimitCurveForModelVersion`; Leistungsgrenze „legacy“ nur vor 1.2.0). Der Code kann
1.2.0 nicht mehr erzeugen (kein Schalter). SPEICHERWERT-Quellen-Policy v1 verlangt
`battery_model_version == aktuelle`: 1.2.0-Quellen sind damit nicht mehr wiederverwendbar
(DB-Funktion `private.speicherwert_assess_source`, Migration
`20261226120000_speicherwert_source_battery_model_1_3_1.sql`, **vor** dem App-Build
einspielen). Rollback = Vorgänger-Release plus Migration auf `'1.2.0'` zurücksetzen.
Freigabefolge und Zwischenzustände: `docs/deploy.md`, „Battery model 1.3.1“.

**Fortsetzungen und Anzeige (2026-12-27).**
- Robustheitsfortsetzung (`POST /api/calculate/robustness`): Ein gespeicherter Bericht wird
  nur mit seinem eigenen Batteriemodell fortgesetzt (`robustnessModelGuard.ts`), auch ohne
  Reserve (die frühere Ausnahme für reservefreie 1.2.0-Berichte entfällt mit 1.3.1, weil die
  korrigierte Ladegrenze auch reservefreie Ergebnisse ändert). Sonst 409 mit
  deutscher Meldung; der Bericht bleibt unverändert, Neuberechnung legt eine neue Zeile an
  (`record_completed_calculation` fügt nur ein).
- Jahresreihe, Sonnentage und PDF lesen nur gespeicherte Daten; PDF-Leistungsgrenze nach
  `powerLimitCurveForModelVersion`.
- Bericht/PDF (Modell ≥ 1.3.0, `deriveSpeicherBusinessMetrics`): „Netzbezug gesamt“ =
  Haushalt + Netzanteil Systemverbrauch + Reservenerhaltung (drei getrennte Modellflüsse, je
  einmal gezählt) erscheint in **jedem** Bericht ab 1.3.0, auch ohne Reserve (Reserveterm 0); fehlt
  der gespeicherte Reservefluss, entfällt die Zeile (kein Null-Auffüllen). Web: getrennte
  Zeilen „Netzbezug Haushalt mit Speicher“, „Netzbezug Reservenerhaltung“ (nur R > 0) und
  „Netzbezug gesamt“. PDF: eine kompakte Zeile „Netzbezug gesamt“ mit Hilfszeile
  „Haushalt, Systemverbrauch und Reservenerhaltung (x,xx kWh/Jahr).“ (ohne Reserve ohne
  Reserveanteil). „Netzbezug Haushalt mit Speicher“ bleibt Haushaltsgröße;
  „PV-Energie zur Batterieladung“ enthält PV→Reserve (Hilfstext „inkl. Reservenerhaltung“).
  Reservehinweis mit Owner-Wortlaut (`RESERVE_MAINTENANCE_EXPLANATION`,
  `dcReserveAvailabilityNote(true)`); ältere Berichte (< 1.3.0) behalten Text und Semantik und
  zeigen keine Gesamtzeile.
- Methodik-Demo (`batteryIntervalStep.ts`) bildet die Reservenerhaltung für einen Schritt nach.
- Golden Masters: 2026-12-27 neu erzeugt. Die sechs reservefreien Fälle nach Freigabe des
  Owners (numerisch bitgleich zu 1.2.0; geändert nur Versionen, Null-Reservefelder,
  Hashes). Der EV-first-Fall (R = 1,5 kWh) erst nach der geforderten Prüfung gegen 1.2.0 auf
  identischen Eingaben: jede geänderte Größe erklärt, nur Reservenerhaltung als Ursache,
  Bilanzen geschlossen (`research/battery-model-validation/golden_audit/`).
- PDF-Seitenzahl: Die kompakte Gesamtzeile hält die Referenzfälle bei 14 Seiten (B R = 2,
  B R = 0, D R = 1,5, 35 kWp R = 0; Berichte ohne simulierte Kapazität 9). Auf der Seite
  „Technische Kennzahlen“ bleibt rund eine Zeile Reserve, bevor „Batterieverluste gesamt“
  (nicht teilbar) auf eine Folgeseite fiele; neue Zeilen oder längere Hilfstexte dort
  brauchen eine erneute Seitenprüfung.

**Grenzen.** Annahme gleichen Ladewirkungsgrads für Netzladung; keine Wechselrichter-Standby-
oder Netzladeverluste außerhalb des Ladepfads; keine Aussage, dass jede reale Batterie
Reservenerhaltung aus dem Netz unterstützt; keine garantierte Notstromverfügbarkeit
(kein Netzausfallmodell); Jahreswerte ändern sich für R>0 nur im Bereich weniger
10–100 Wh/a. Die in 1.3.0 noch unveränderte Ladegrenze der Normalladung
(`chargeRoom = (maxSoc − soc)·C` als Grenze der Eingangsenergie) ist in 1.3.1 korrigiert
(nächster Abschnitt).

### Ladegrenze der Normalladung (Modell 1.3.1)

Eingeführt mit `BATTERY_MODEL_VERSION = "1.3.1"` (2026-12-27). Ausschließlich eine Korrektur der
Kapazitätsgrenze der normalen PV-Ladung (Schritt 6 der Reihenfolge oben). Unverändert: Reihenfolge,
Reservenerhaltung, Wirkungsgrade, Standby (15 W), Selbstentladung, Leistungsgrenzen, Entladung,
EV-Prioritäten, DC-Vollzyklen-Definition, C250 und C1 (`dc-full-cycles-reserve-additive-v1`),
80-%-Planungsannahme, Wetterjahr-Mittelung, Kapazitäts-Sweep. `PHYSICAL_KERNEL_SCHEMA_VERSION`
blieb dabei `1.2.0` (Struktur des Ergebnisobjekts unverändert); `1.3.0` kam erst mit den Feldern
der EV-first-Baseline v3 (2027-01-01). Das Berechnungsschema 1.3.0 ist nicht das Batteriemodell 1.3.0.

**Fehler bis 1.3.0.** Der freie Speicherplatz \(E_\mathrm{frei}=(s_\max-s)\,C\) ist gespeicherte
(interne) Energie, wurde aber mit der Energie am Eingang des Ladepfades verglichen:
\(E_\mathrm{raw}=\min(\mathrm{PV}_\mathrm{rest},\,E_\mathrm{frei},\,\text{Budget})\),
\(E_\mathrm{stored}=\eta_\mathrm{in}E_\mathrm{raw}\). Wenn \(E_\mathrm{frei}\) band, wurden nur
\(\eta_\mathrm{in}E_\mathrm{frei}\) gespeichert; der Rest \((1-\eta_\mathrm{in})E_\mathrm{frei}\) blieb frei
und wurde erst in Folgeschritten (wieder nur zum Anteil \(\eta_\mathrm{in}\)) gefüllt. Der Speicher
erreichte \(s_\max\) daher nie exakt, sondern näherte sich geometrisch an; PV, die ihn hätte füllen
können, wurde eingespeist. Keine Energie entstand oder verschwand (Bilanz geschlossen), die
Ladegrenze war nur zu eng.

**Korrigierte Formel** (je Schritt, nach Selbstentladung und Reservenerhaltung; \(\eta_\mathrm{in}\) ist
der aufgelöste Ladewirkungsgrad des jeweiligen Zweigs: hybrid
\(\eta_{\mathrm{PV\to Batt}}\cdot\eta_\mathrm{chem}=0{,}98\cdot0{,}99\), Legacy-Roundtrip
\(\sqrt{\eta_\mathrm{RT}}\)):

\[
E_\mathrm{raw}=\min\!\left(\mathrm{PV}_\mathrm{rest},\ \frac{E_\mathrm{frei}}{\eta_\mathrm{in}},\ \text{Budget}_\mathrm{rest}\right),\qquad
E_\mathrm{stored}=\begin{cases}E_\mathrm{frei}, & E_\mathrm{raw}=E_\mathrm{frei}/\eta_\mathrm{in}\ \text{(Füllung)}\\ \eta_\mathrm{in}E_\mathrm{raw}, & \text{sonst}\end{cases}
\]

\(\text{Budget}_\mathrm{rest}\) = Ladeleistungsbudget nach der Reservenerhaltung. Bei der Füllung wird
\(s=s_\max\) direkt gesetzt (kein Klemmen, kein Rundungsrest); der Verlust \(E_\mathrm{raw}-E_\mathrm{frei}\)
wird gebucht (hybrid aufgeteilt in PV→Speicher und chemisch, Summe = Gesamtverlust). Sonst ist die
Arithmetik zeichengleich mit 1.3.0 (hybrid zweistufig \((E_\mathrm{raw}\eta_{\mathrm{PV\to Batt}})\eta_\mathrm{chem}\)).
Code: `calculateBatterySimulation`, `packages/pv-core/src/battery.ts`; Methodik-Spiegel
`apps/speicher-physik/src/lib/methodik/batteryIntervalStep.ts` (gleiche Regel).

**Validierung** (`research/battery-model-validation/`, historische PVGIS-Fixtures, keine Netzabrufe):
- Einheitentests `packages/pv-core/src/batteryChargeBoundary.test.ts` (SoC 90/95/99/100 %, PV
  ausreichend/zu knapp, Leistungsgrenze, Folgeschritte, Reservenerhaltung + Normalladung, R = 0 und
  gebrochene Reserve, gealterte Kapazität, DoD < 1, Legacy-Zweig, Jahreslauf mit Bilanz).
- `s16_boundary_1_3_1.ts`, 450 Jahresläufe (A, B, C, D, E0 × 15 Wetterjahre × C 5/10/15 kWh ×
  R 0/2 kWh), Produktion 1.3.0 (Kopie des Commits, `golden_audit/m130/`) gegen 1.3.1 auf
  identischen Eingaben: alle Schrittreihen bitgleich bis zum ersten abweichenden Schritt; dieser ist
  in jedem Lauf ein Schritt, in dem die 1.3.0-Grenze \(E_\mathrm{raw}=E_\mathrm{frei}\) band. SoC nie über
  \(s_\max\). Unabhängige 1.3.1-Referenz: SoC je Schritt ≤ 2,1e-13 kWh, Jahressummen ≤ 1e-11 kWh
  (Netzbezug ≤ 8,5e-10 kWh). Bilanzrest je Jahr unverändert ~6e-10 kWh. Die Grenze bindet in
  4 206–9 260 der 35 040 Schritte je Jahr (bei vollem Speicher ersetzt jeder sonnige Schritt nur die
  Selbstentladung), die Energie je Schritt ist klein.
- Jahreswirkung je Wetterjahr (s16): geladene Energie +0,02 … +51 Wh, Netzbezug −0,01 … −48 Wh,
  Einspeisung −0,02 … −51 Wh, Eigenverbrauch +0,01 … +48 Wh (nie negativ), Ladeverlust
  +0,0006 … +1,6 Wh.
- Produktionskette C1 (`s08_c1_production.ts` + `s17_compare_m131.mjs`, A–E × R 0/1,5/2/3 kWh):
  \(C_\mathrm{tech}\), \(C_\mathrm{init}\), Status und benötigte Restkapazität in allen 20 Läufen
  identisch; DC-Vollzyklen je Kapazität Δ ≤ 0,011 (kleinster Abstand zu 250 im Sweep: 0,34);
  die Menge der Kapazitäten ≥ 250 Zyklen unverändert. Bei \(C_\mathrm{init}\): Netzbezug A–D
  −2 … −11 Wh/a, Autarkie Δ ≤ +0,0002 Prozentpunkte. E (Storage-first-EV) −63 … −119 Wh/a,
  Autarkie ≤ +0,0013 Prozentpunkte: Der EV-Allokator nutzt die Resteinspeisung nach dem
  Heimspeicher und startet Überschussladung nur oberhalb der Mindestleistung des Phasenbands
  (`packages/ev-profile/src/phaseLimits.ts`); die geänderte Resteinspeisung nahe vollem Speicher
  verschiebt dadurch einzelne Ladeintervalle zwischen PV-Überschuss und Netznachladung
  (EV-Heimladung unverändert ±0,002 kWh/a). Dieselbe Anlage ohne EV (E0): −11 Wh/a.
- SPEICHERWERT offline (`s12a`/`s12b`, R = 2 kWh, Standardpreisszenario): B K10/K15
  5 515,91 → 5 515,92 € / 8 593,11 → 8 593,13 €; D 7 396,47 → 7 396,49 € / 11 506,02 → 11 506,04 €;
  E 5 403,63 → 5 403,94 € / 8 393,40 → 8 393,96 €. Alle Ledger-, Bericht- und
  Bilanzprüfungen bestanden.
- Golden Masters: alle sieben Fälle ändern sich erwartungsgemäß (Version, Hashes, Zahlenwerte);
  technische Speichergrenzen und Empfehlungen unverändert; nicht neu erzeugt (Owner-Freigabe
  nötig). Details im Release-Bericht.

**Kompatibilität.** Gespeicherte Berichte, Jahresreihen und Ledgers (1.2.0; 1.3.0 nur lokale
Testdaten) behalten ihre Werte und werden nicht neu berechnet; der Code kann 1.3.0 und 1.2.0 nicht
mehr erzeugen. Reservefreie Läufe sind ab 1.3.1 nicht mehr bitgleich zu 1.2.0. Folgen:
Robustheitsfortsetzung nur mit gleicher Modellversion; SPEICHERWERT-Quellen-Policy verlangt 1.3.1
(Migration `20261226120000`, vor der Veröffentlichung auf 1.3.1 korrigiert, kein Zwischenschritt
1.3.0 in Produktion; `docs/deploy.md`).

### End-SoC

- `socEndKwh` und `socEndPct` werden pro Jahreslauf aufgezeichnet.
- Mehrjahresmittel dieser Diagnostikwerte sind verfügbar (`averageSocEndKwh`, `averageSocEndPct`).
- Der End-SoC muss dem Anfangs-SoC **nicht** entsprechen.
- Es gibt **keine** Korrektur der Form `final SoC − initial SoC` auf Eigenverbrauch, Netzflüsse, geladene/entladene Energie, Verluste oder die Speichergrenze.
- Verbleibende Dezember-Energie ist daher eine **Jahresgrenzen-Vereinfachung**.

### Konservative obere Schranke (nur Wandlungsverluste)

Nur die Entlade-Wandlungsstufen (ohne Selbstentladung, ohne Standby):

```
η_discharge = 0.99 × 0.98 = 0.9702
```

Theoretischer oberer Randeffekt der offenen Jahresgrenze:

```
maximaler EV-Randeffekt ≲
(C − Notstromreserve) × 0.9702
```

Beispiele **nur als theoretische Obergrenzen** (nicht als gemessene Fehler eines konkreten Ergebnisses):

| Nutzbare Kapazität C (ohne Reserve) | Obergrenze ≲ C × 0.9702 |
|---:|---:|
| 5 kWh | ca. 4,85 kWh/Jahr |
| 10 kWh | ca. 9,70 kWh/Jahr |
| 30 kWh | ca. 29,11 kWh/Jahr |

Diese Werte sind **theoretische Obergrenzen**, keine gemessenen Fehler eines bestimmten Simulationsergebnisses.

---

## Physical Kernel (Phase 3)

Phase 3 ändert **keine** physikalischen Formeln. Sie führt ein internes, serialisierbares Ergebnisobjekt ein, das SpeicherGrenze, SpeicherWirtschaft, PDF, künftigen Nutzer-/Firmenkabinetten und späteren Analysen (Zyklen, Degradation, dynamische Tarife) als gemeinsame Grundlage dient.

### Pipeline

```
Calculation Input
  → PhysicalKernelResult          (intern, serverseitig)
    → SpeicherGrenzPayload        (kompakte Mittelwerte → UI)
      → künftige Persistenz in einer Datenbank
```

`PhysicalKernelResult` hängt nicht von React, Server Actions oder UI ab. Es ist ein reines JSON-serialisierbares Objekt in `packages/pv-core`. Es wird **nicht** automatisch an den Browser gesendet.

Der kostenlose SpeicherGrenze-Pfad ruft das Kernel mit `includeHourly: false` auf und kopiert anschließend nur die Mittelwert-Felder in `SpeicherGrenzPayload`.

### Struktur

```
PhysicalKernelResult
  meta
    modelVersion              (= BATTERY_MODEL_VERSION, derzeit 1.3.1)
    kernelSchemaVersion       (Form des Ergebnisobjekts, derzeit 1.3.0)
    timeStepHours             (Produktion: 0.25)
    timeStepMinutes           (Produktion: 15)
    stepsPerYear              (Produktion: 35040)
    weatherDatabase           (Produktion: PVGIS-SARAH2)
    weatherPeriod             ({ startYear, endYear }, Produktion 2006–2020)
    createdAt                 (ISO-8601)
    includeHourly
    hourlyBatterySizes
  batterySizes
  years[]                     (ein Eintrag je Wetterjahr)
    year
    pvYieldKwh
    loadKwh
    selfConsumptionWithoutStorageKwh
    hourlyPvKwh?              (nur bei includeHourly; einmal pro Jahr)
    hourlyLoadKwh?            (nur bei includeHourly; einmal pro Jahr)
    batteries[]               (ein Eintrag je Speicherkapazität)
      Eigenverbrauch, Netzbezug, Einspeisung,
      geladen/entladen (AC und SoC-Durchsatz),
      Verluste, SoC-Start/Ende, Autarkie/Eigenverbrauchsquote (Jahresdiagnostik),
      hourly?                 (nur bei includeHourly für diese Größe)
  yearly                      (kompakter Index Jahr → Größe → Eigenverbrauch)
  average*                    (arithmetische Mittel über die Wetterjahre; identisch zu Phase 2)
```

Jahresergebnisse werden **nicht** verworfen. Für jedes Wetterjahr 2006–2020 und jede simulierte Kapazität bleibt der vollständige physikalische Jahresledger erhalten.

Mittelwerte werden weiterhin als arithmetisches Mittel der Jahresergebnisse gebildet. Die Speichergrenze wird auf der **mittleren Eigenverbrauchskurve** bestimmt — nicht als Mittel von 15 einzelnen Speichergrenzen. Jährliche Autarkie- und Eigenverbrauchsquote-Felder sind Diagnostik; die UI-Kennzahlen bleiben Quotienten der Mehrjahresmittel.

### Optionale Stundenreihen

`calculateBatterySimulation` berechnet intern je Simulationsschritt SoC, Ladung, Entladung, Netzbezug und Einspeisung. Die letzten vier Reihen sind **optional** rückgabefähig:

| Reihe | Inhalt | Immer berechnet | Im Kernel behalten |
|---|---|---|---|
| `socHourly` / `hourly.soc` | SoC-Anteil nach der Stunde | ja (bestehende API) | nur bei `includeHourly` |
| `hourly.batteryChargeKwh` | AC-Überschuss in den Ladepfad | nur bei `includeHourly` | nur bei `includeHourly` |
| `hourly.batteryDischargeKwh` | AC-Abgabe Haushalt+Aux | nur bei `includeHourly` | nur bei `includeHourly` |
| `hourly.gridImportKwh` | Netzbezug Haushalt+Aux | nur bei `includeHourly` | nur bei `includeHourly` |
| `hourly.gridExportKwh` | nicht gespeicherter PV-Überschuss | nur bei `includeHourly` | nur bei `includeHourly` |

PV- und Lastprofile sind für alle Kapazitäten eines Wetterjahres identisch. Wenn sie gespeichert werden, liegen sie **einmal pro Wetterjahr** in `years[].hourlyPvKwh` / `hourlyLoadKwh`, nicht 26-fach.

Produktion (SpeicherGrenze): `includeHourly = false`.

Für spätere Analysen: `includeHourly = true` und optional `hourlyBatterySizes` (z. B. nur die technische Speichergrenze), damit nicht 15 × 26 × 35040 Schritte gehalten werden.

### Speicherbedarf (Groabschätzung, Float64)

Eine 15-min-Reihe: 35040 × 8 Byte ≈ 280 kB.

| Variante | Größenordnung |
|---|---|
| PV + Last, 15 Jahre, einmal pro Jahr | ≈ 2 MB |
| 5 Batterie-Reihen × 15 Jahre × 26 Größen | ≈ 134 MB |
| 5 Batterie-Reihen × 15 Jahre × 1 gewählte Größe | ≈ 5 MB |
| plus PV+Last, eine Größe | ≈ 7 MB |

Deshalb ist `hourlyBatterySizes` vorgesehen. Es wird **keine** Float32-Kompression und kein Streaming in Phase 3 eingeführt.

### Vorbereitung Zyklen (nicht implementiert)

Rainflow, Teiltiefenanalyse und Degradation sind **nicht** implementiert.

Vorbereitete Daten:

- Jahres-SoC-Durchsatz: `batteryChargedStoredKwh`, `batteryDischargedFromSocKwh`
- bestehendes Modellmaß: `equivalentFullCyclesAc = totalDischargedKwh / C` (AC-Abgabe / nutzbare Kapazität) — unverändert
- optionale Stunden-SoC-Trajektorie für späteres Rainflow

**Nenner für künftige Equivalent Full Cycles:** In diesem Batteriemodell ist der zellnähere Durchsatz `batteryDischargedFromSocKwh / usableCapacityKwh`. Die aktuelle `cyclesPerYear`-Definition nutzt die **AC-Abgabe** nach η_dis und unterschätzt deshalb den Pack-Durchsatz (`fromSoc = AC / η_dis`). Phase 3 ändert diese Definition **nicht**.

### Vorbereitung dynamische Tarife (nicht implementiert)

Mit `includeHourly = true` stehen je Stunde Netzbezug, Einspeisung, Batterieladung, Batterieentladung und SoC zur Verfügung. Das reicht für einen späteren wirtschaftlichen Stundenmotor. Dynamische Tarife selbst sind nicht implementiert.

### Vorbereitung Speicherung von Berechnungen

Registrierung und Datenbank sind nicht Teil von Phase 3. `PhysicalKernelResult` ist so geschnitten, dass Input → Kernel → Compact-Payload → DB später ohne Umbau der Physikschicht möglich ist. `meta.modelVersion` und `meta.kernelSchemaVersion` sollen in einem Jahr erkennen lassen, mit welcher Modell- und Ergebnisform ein Lauf erzeugt wurde.

---

## Batterieparameter des Produktionsmodells

| Parameter | Produktionswert | Einheit | Bedeutung |
|---|---:|---|---|
| Zeitauflösung | 0,25 | Stunde | 35040 Intervalle pro modelliertem Jahr |
| Nutzbare Kapazität | 3–30 | kWh | Simulierter Bereich neuer Berechnungen, Schrittweite 1 kWh, Kennung usable-kwh-3-30-v1 |
| Nominale Rohkapazität | nicht modelliert | – | Eingabe ist die nutzbare Kapazität |
| Depth of Discharge | 1.0 | Anteil | 100 % der angegebenen nutzbaren Kapazität |
| PV → Speicher Wirkungsgrad | 0.98 | – | Erste Stufe des Ladepfads |
| Zellwirkungsgrad Laden | 0.99 | – | Chemische Ladeeffizienz |
| Zellwirkungsgrad Entladen | 0.99 | – | Chemische Entladeeffizienz |
| Speicher → AC Wirkungsgrad | 0.98 | – | Ausgangspfad zum AC-Bus |
| Kombinierter Ladewirkungsgrad | 0.9702 | – | 0.98 × 0.99 |
| Kombinierter Entladewirkungsgrad | 0.9702 | – | 0.99 × 0.98 |
| Nomineller Roundtrip-Wirkungsgrad | 0.94128804 | – | Produkt aller vier Wandlungsstufen |
| Selbstentladung | 0.01 | pro Monat | 1 % pro Monat, abhängig vom aktuellen SoC |
| Systemverbrauch Standby | 15 | W | Konstant in jedem Simulationsschritt |
| Standby-Jahresenergie | 131.4 | kWh/a | 15 W × 8760 h (unabhängig vom Zeitschritt) |
| Efficiency model | `hybrid` | – | Getrennte Lade- und Entladestufen |
| Anfangs-SoC ohne Reserve | 0 | kWh | Kaltstart jedes Wetterjahres |
| Anfangs-SoC mit Reserve \(R\) | \(\mathrm{minSoc} \times C\) | kWh | `minSoc = clamp(R/C, 0, maxSoc)`; geschützte Startenergie |
| Standard-Notstromreserve | 0 | kWh | Optional über das Formular veränderbar |
| Modellversion | `1.3.1` | – | `BATTERY_MODEL_VERSION` in `packages/pv-core/src/battery.ts` |

### Roundtrip-Produkt (nur Wandlung)

```
η_roundtrip =
0.98 × 0.99 × 0.99 × 0.98
= 0.94128804
= 94.128804 %
```

Klarstellungen:

- Dieses Roundtrip-Produkt enthält **nur** die vier Wandlungsstufen.
- Selbstentladung ist **nicht** Bestandteil dieses Produkts.
- Standby-/Systemverbrauch ist **nicht** Bestandteil dieses Produkts.
- Das Legacy-Feld `roundtripEfficiency = 0.94` wird von der Hybrid-Berechnung **nicht** verwendet.
- Die Produktion nutzt die vier expliziten Hybrid-Wirkungsgradstufen (`efficiencyModel: "hybrid"`).

### Selbstentladung (stündlich)

```
retention_per_hour =
(1 − 0.01)^(1 / 730)
```

Das Modell verwendet den Monatsmittelwert:

```
730 Stunden/Monat = 8760 / 12
```

(entspricht `(365 × 24) / 12` im Code). Die Selbstentladung wird auf die **aktuell gespeicherte** Energie angewendet (`soc *= retentionPerHour` vor Ladung/Entladung der Stunde).

---

## Lade- und Entladeleistungsgrenzen

| Nutzbare Speicherkapazität | Maximale Ladeleistung | Maximale Entladeleistung |
|---|---:|---:|
| ≤ 5 kWh | 2.5 kW | 2.5 kW |
| > 5 kWh | 5.0 kW | 5.0 kW |

Im Produktions-Sweep gilt ab Batteriemodell 1.2.0 für 3–5 kWh ein Limit von
2.5 kW und für 6–30 kWh ein Limit von 5.0 kW. Gespeicherte Berichte aus
älteren Modellen behalten ihre berechneten Werte und die damalige Angabe
zur Leistung im PDF.

Weitere Regeln:

- Lade- und Entladegrenze sind **identisch**.
- Die Notstromreserve ändert die Leistungsgrenze **nicht**.
- Bei Δt = 1 h begrenzt eine kW-Leistungsgrenze numerisch die in einem Intervall übertragene kWh-Menge.
- Die Ladegrenze wird **vor** den Ladewirkungsgraden auf die vorgesehene PV-Überschuss-Energie angewendet.
- Die Entladegrenze wird auf die **nach** Entladewirkungsgraden gelieferte AC-Energie angewendet.
- Unter der gemeinsamen Entladegrenze hat der Haushaltsbedarf Vorrang vor dem Auxiliary-Systembedarf.

---

## Produktions-Konfigurationspfad

Aufrufkette der Produktion:

```
calculateSpeicherResult
  → simulateMultiYearSpeicherGrenz   (PVGIS-I/O)
    → runPhysicalKernel             (packages/pv-core)
      → calculateBatterySimulation
  → toSpeicherGrenzPayload          (kompakte Mittelwerte, ohne years/hourly)
```

Implementierungsdetails:

- Die Produktion übergibt **keine** benutzerdefinierte Batteriespezifikation.
- Daher wird `DEFAULT_BATTERY_SPEC` verwendet.
- `backupReserveKwh` ist die einzige batterierelevante Produktions-Überschreibung.
- Die Produktion setzt `includeHourly: false`.
- Wärmepumpe, optionale EV-Heimladung und mehrere Dachflächen ändern Last-/PV-Profile, **nicht** Batteriewirkungsgrade oder Leistungsparameter.
- Die Wirkungsgrade sind für jede simulierte Kapazität **identisch**.
- Mit der Kapazität variieren nur Leistungsgrenzen und der relative Reserveanteil
  (`minSoc = clamp(reserveKwh / usableCapacityKwh, 0, maxSoc)`).

### Quellcode-Referenzen

- `packages/pv-core/src/battery.ts`
- `packages/pv-core/src/batteryPowerLimit.ts`
- `packages/pv-core/src/physicalKernel.ts`
- `packages/energy-simulation/src/scenario/prepareScenario.ts` (Szenario-Aufbereitung: PV, Lastprofile, EV-Strategien, Kernel-Aufruf)
- `packages/energy-simulation/src/scenario/multiYearSimulation.ts`
- `apps/speicher-physik/src/lib/multiYearSimulation.ts` (Re-Export; liest `PVGIS_ROOF_FETCH_CONCURRENCY`)
- `apps/speicher-physik/src/lib/calculateSpeicherResult.ts`
- `apps/speicher-physik/src/lib/speicherChartData.ts`
- `apps/speicher-physik/src/lib/speicherRecommendation.ts`
- `apps/speicher-physik/src/lib/deriveSpeicherBusinessMetrics.ts`

---

## Modellierter und nicht modellierter Umfang

### Im Modell berücksichtigt

- stündliche AC-Bus-Bilanz
- direkter PV→Haushalt-Verbrauch
- separater Auxiliary-Systembedarf
- vierstufige Batterie-Wandlungsverluste
- Selbstentladung
- konstanter Systemverbrauch 15 W
- größenabhängige Lade-/Entladegrenzen
- optionale statische Notstromreserve
- Netzbezug- und Netzeinspeisungs-Ledger
- mehrere PV-Dachflächen
- optionale Wärmepumpenlast
- optionale EV-Heimladelast (generiertes zustandsbehaftetes Profil; siehe Abschnitt 2.4)
- Wetterjahre 2006–2020
- einheitliche Jahresskalierung der Template-Lastprofile (BDEW, WPuQ-Robustheit, ThermBuild); EV v1 ist die generierte Ausnahme

### Nicht im Modell berücksichtigt

- Netzladung der Batterie
- dynamische Stromtarife (Stundenreihen vorbereitet, Tariflogik nicht implementiert)
- Batterie-Zyklenanalyse / Rainflow / Degradation (Daten vorbereitet, nicht implementiert)
- gleichzeitiges Laden und Entladen
- herstellerspezifische Wirkungsgradkennlinien
- temperaturabhängige Wirkungsgrade oder Kapazität
- Degradation innerhalb des simulierten Jahres
- Mindestleistung des Wechselrichters
- Standby-Ein-/Ausschaltzustände
- Einspeisebegrenzung
- EEG-Abrechnungsregeln
- exaktes physikalisches Stromzählerverhalten
- vollständiges Insel-/Notstrom-Umschaltverhalten
- zyklische jährliche SoC-Konvergenz
- SoC-Übertrag von Jahr zu Jahr
- geräte-, wetter- oder occupancy-abhängige Umformung gemessener Lastprofil-Templates (BDEW, WPuQ, ThermBuild: nur uniforme Jahresskalierung; siehe [Load Profile Scaling Principle](#load-profile-scaling-principle)). EV v1 ist davon ausgenommen und wird als generiertes zustandsbehaftetes Profil aus expliziten Nutzereingaben erzeugt (Abschnitt 2.4).

---

## Modellversion und Reproduzierbarkeit

Aktueller Stand:

- Kanonische Konstante: `BATTERY_MODEL_VERSION = "1.3.1"` (1.3.1: korrigierte Ladegrenze der Normalladung, 2026-12-27; 1.3.0: automatische Reservenerhaltung, 2026-12-26, nie veröffentlicht; 1.2.0: Leistungsgrenze 3–5 kWh) in
  `packages/pv-core/src/battery.ts` (einzige Produktions-Literalquelle).
- Die Version wird mit Simulationsergebnissen zurückgegeben:
  - `BatterySimulationResult.batteryModelVersion`
  - `PhysicalKernelResult.batteryModelVersion` / `PhysicalKernelResult.meta.modelVersion`
  - `PhysicalKernelResult.meta.kernelSchemaVersion` (Form des Kernel-Objekts)
  - `SpeicherGrenzPayload.batteryModelVersion`
  - `VerifiedResult.batteryModelVersion` / `CalculateSpeicherResultOutput.verifiedResult.batteryModelVersion`
- Mehrjahressimulation prüft, dass alle Einzelresultate dieselbe Version tragen.
- Die öffentliche Methodik (`/methodik`)
  exponiert **nicht** die vollständige Parametertabelle und nicht zwingend die Modellversion.

Version-Bump ist erforderlich bei Änderungen an:

- Wirkungsgrad-Defaults
- Leistungsgrenzen-Kurve
- Fluss-Prioritäten
- Behandlung von Anfangs-/End-SoC
- Behandlung der Jahresgrenze
- Selbstentladungs-Methode
- Verlustbilanz-Definitionen
- Degradations- oder Temperaturmodell

Reine Dokumentations-Formulierungsänderungen erfordern **keinen** Modellversions-Bump.

---

## Bekannte Punkte nach Modellversion 1.0.0

1. Das Legacy-Feld `roundtripEfficiency = 0.94` wird vom Hybrid-Modell nicht genutzt und kann mit dem exakten Produkt 0.94128804 verwechselt werden.
2. Jahresläufe starten kalt und schließen die jährliche SoC-Grenze nicht:
   - kein Warm-up;
   - keine zyklische Konvergenz;
   - kein Jahr-zu-Jahr-SoC-Übertrag;
   - keine Korrektur der Form `final SoC − initial SoC`.
3. Berechnungsergebnisse werden serverseitig nur im In-Memory-`verifiedResultStore` gehalten
   (kein dauerhaftes Persistieren der Modellversion in einer Datenbank).
   `PhysicalKernelResult` ist auf spätere Persistenz vorbereitet, speichert aber in Phase 3 nichts.
4. Dedizierte Regressionstests decken nun ab:
   - eingefrorene `DEFAULT_BATTERY_SPEC`
   - exaktes Roundtrip-Produkt
   - energieerhaltende Backup-Reserve-Initialisierung
   - vollständige Leistungs-Tabelle 3–30 kWh; 3 und 4 kWh bleiben bei der bestehenden Grenze von 2,5 kW
   - `BATTERY_MODEL_VERSION` in Einzel- und Mehrjahresresultaten
   - Beibehaltung der Jahresledger im Physical Kernel
   - optionale Stundenreihen (`includeHourly` / `hourlyBatterySizes`)
   - kompaktes `SpeicherGrenzPayload` ohne Kernel-Jahre/Stundenreihen
