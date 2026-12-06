"use client";

import { useId, useState } from "react";

import {
  METHODIK_COMPUTE_VOLUME_OPTIONS,
  type MethodikComputeVolumeOptionId,
  formatMethodikCountDe,
} from "@/lib/methodik/computeVolume";

export function MethodikComputeVolumeDemo() {
  const groupId = useId();
  const [selectedId, setSelectedId] =
    useState<MethodikComputeVolumeOptionId>("hauptberechnung");
  const selected =
    METHODIK_COMPUTE_VOLUME_OPTIONS.find((option) => option.id === selectedId) ??
    METHODIK_COMPUTE_VOLUME_OPTIONS[0];

  return (
    <div className="max-w-reading rounded-sm border border-line-soft bg-surface-muted p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Rechenumfang
      </p>
      <div
        role="radiogroup"
        aria-labelledby={`${groupId}-label`}
        className="mt-3 flex flex-col gap-1 rounded-sm border border-line bg-surface p-1 sm:flex-row sm:flex-wrap"
      >
        <span id={`${groupId}-label`} className="sr-only">
          Lastprofilvarianten
        </span>
        {METHODIK_COMPUTE_VOLUME_OPTIONS.map((option) => {
          const active = option.id === selected.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setSelectedId(option.id)}
              className={
                active
                  ? "rounded-sm border border-line-strong bg-surface px-3 py-2 text-left text-sm font-semibold text-ink shadow-sm sm:flex-1"
                  : "rounded-sm border border-transparent px-3 py-2 text-left text-sm text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink sm:flex-1"
              }
            >
              <span className="block leading-snug">{option.label}</span>
              <span className="mt-0.5 block text-xs font-normal text-ink-muted">
                {option.loadProfilesLabel}
              </span>
            </button>
          );
        })}
      </div>

      <dl className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs leading-snug text-ink-muted">Jahresvarianten</dt>
          <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
            {formatMethodikCountDe(selected.jahresvarianten)}
          </dd>
        </div>
        <div>
          <dt className="text-xs leading-snug text-ink-muted">Zeitintervalle</dt>
          <dd className="mt-1 font-mono text-xl font-semibold tabular-nums text-ink">
            {formatMethodikCountDe(selected.zeitintervalle)}
          </dd>
        </div>
      </dl>

      <p className="mt-3 font-mono text-xs leading-relaxed tabular-nums text-ink-secondary">
        29 × 15 × {selected.loadProfiles} ={" "}
        {formatMethodikCountDe(selected.jahresvarianten)} · × 35.040 ={" "}
        {formatMethodikCountDe(selected.zeitintervalle)}
      </p>
    </div>
  );
}
