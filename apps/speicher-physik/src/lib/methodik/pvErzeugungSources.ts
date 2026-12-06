/**
 * Numbered bibliography for `/methodik/pv-erzeugung`.
 * Official URLs resolve from `@pv-methodology/registry`.
 */

import type { MethodikBacklink } from "@/components/methodik/MethodikBibliography";
import type { ReferenzSource } from "@/lib/methodik/referenzSources";

export const PV_ERZEUGUNG_SOURCES: readonly ReferenzSource[] = [
  {
    number: 1,
    registryId: "pvgis-52-release",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre (JRC). PVGIS 5.2. Beschreibung der Veröffentlichung und der verfügbaren Strahlungsdatenbanken.",
      lines: [],
      usage:
        "Datengrundlage und verfügbare Strahlungsdatenbanken von PVGIS 5.2.",
    },
  },
  {
    number: 2,
    registryId: "pvgis-jrc",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre (JRC). PVGIS 5 User Manual.",
      lines: [
        "Relevante Abschnitte: 4.1 – Mounting position; 9 – Hourly radiation and PV power data; 9.3 – Note on PVGIS Data Timestamps.",
      ],
      usage:
        "Montageart, stündliche PV-Leistung, Zeitstempel und SARAH-Näherung der Stundenmittelwerte.",
    },
  },
  {
    number: 3,
    registryId: "pvgis-api-non-interactive",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre (JRC). API non-interactive service.",
      lines: ["Relevanter Abschnitt: 2.5 – Hourly radiation."],
      usage: "Azimutkonvention und seriescalc-API.",
    },
  },
  {
    number: 4,
    registryId: "pvgis-data-sources-calculation-methods",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre (JRC). Data sources & calculation methods.",
      lines: [
        "Relevante Abschnitte: 5.2 – PV performance; 5.2.5 – System losses and degradation with age; 5.2.6 – Other effects not considered in PVGIS.",
      ],
      usage: "Empfohlene pauschale Systemverluste von 14 % und Modellgrenzen.",
    },
  },
  {
    number: 5,
    registryId: "pvgis-sarah2",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre (JRC). SARAH-2 Solar Radiation Data.",
      lines: [],
      usage: "Beschreibung der Datengrundlage PVGIS-SARAH2.",
    },
  },
  {
    number: 6,
    registryId: "cmsaf-sarah-2-1",
    bibliographic: {
      heading:
        "Pfeifroth, U.; Kothe, S.; Trentmann, J.; Hollmann, R.; Fuchs, P.; Kaiser, J.; Werscheck, M. (2019). Surface Radiation Data Set – Heliosat (SARAH) – Edition 2.1. Satellite Application Facility on Climate Monitoring.",
      lines: ["DOI: 10.5676/EUM_SAF_CM/SARAH/V002_01"],
      usage: "Originaldatensatz hinter PVGIS-SARAH2.",
    },
  },
  {
    number: 7,
    registryId: "era5-cds",
    bibliographic: {
      heading:
        "Copernicus Climate Change Service / ECMWF. ERA5 hourly data on single levels from 1940 to present. Climate Data Store.",
      lines: ["DOI: 10.24381/cds.adbb2d47"],
      usage:
        "Meteorologische Reanalysedaten (meteo_db) in der überprüften PVGIS-Antwort.",
    },
  },
  {
    number: 8,
    registryId: "pvgis-hourly-radiation",
    bibliographic: {
      heading:
        "European Commission, Joint Research Centre (JRC). Hourly radiation.",
      lines: [
        "Relevanter Abschnitt: Output format. Definition der UTC-Zeitstempel und der PV-Ausgangsleistung P in W.",
      ],
      usage: "Bedeutung des Feldes P und der UTC-Zeitstempel.",
    },
  },
  {
    number: 9,
    registryId: "beck-2016-temporal-resolution-pv-battery",
    bibliographic: {
      heading:
        "Beck, T.; Kondziella, H.; Huard, G.; Bruckner, T. (2016). Assessing the influence of the temporal resolution of electrical load and PV generation profiles on self-consumption and sizing of PV-battery systems. Applied Energy, Volume 173, pp. 331–342.",
      lines: ["DOI: 10.1016/j.apenergy.2016.04.050"],
      usage:
        "Wissenschaftliche Einordnung der Bedeutung zeitlicher Auflösung; keine direkte Validierung von SPEICHERGRENZE.",
    },
  },
] as const;

export const PV_ERZEUGUNG_BACKLINKS: readonly MethodikBacklink[] = [
  { sourceNumber: 1, citeId: "pv-pvgis-grundlage", label: "PVGIS-Datengrundlage" },
  { sourceNumber: 1, citeId: "pv-sarah2", label: "PVGIS-SARAH2" },
  { sourceNumber: 2, citeId: "pv-mounting", label: "Montageart" },
  { sourceNumber: 2, citeId: "pv-leistung-p", label: "Feld P" },
  { sourceNumber: 2, citeId: "pv-sarah-naeherung", label: "Stundenmittel" },
  { sourceNumber: 3, citeId: "pv-azimut", label: "Azimutkonvention" },
  { sourceNumber: 4, citeId: "pv-systemverlust", label: "Systemverluste 14 %" },
  { sourceNumber: 5, citeId: "pv-sarah2", label: "PVGIS-SARAH2" },
  { sourceNumber: 6, citeId: "pv-sarah2", label: "PVGIS-SARAH2" },
  { sourceNumber: 7, citeId: "pv-era5", label: "ERA5" },
  { sourceNumber: 8, citeId: "pv-leistung-p", label: "Feld P" },
  {
    sourceNumber: 9,
    citeId: "pv-zeitliche-aufloesung",
    label: "Zeitliche Auflösung",
  },
];
