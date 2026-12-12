// @vitest-environment jsdom
import {
  StrictMode,
  createRef,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import type { PvSurfaceInput, SpeicherInput } from "../types/speicher";
import { DEFAULT_SURFACE, INITIAL_FORM_DATA } from "./calculateFormModel";
import {
  SpeicherCalculateForm,
  type CalculateFormFieldRefs,
} from "./SpeicherCalculateForm";

/*
  Real SpeicherCalculateForm inside a harness that mirrors the /calculate page
  state (formData + the three input-string arrays). The harness exposes the
  parent-side operations the page performs on its own: handleReset, loading a
  draft, locking/unlocking. These are the ways the surfaces array can change
  without going through the form's own add/remove buttons.
*/

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

type ParentApi = {
  /** Same state writes as handleReset in page.tsx. */
  reset: () => void;
  /** Same state writes as the draft restore in page.tsx. */
  load: (surfaces: PvSurfaceInput[]) => void;
  setLocked: (locked: boolean) => void;
  /** Re-renders the parent without changing any form data. */
  bump: () => void;
  refs: CalculateFormFieldRefs;
  snapshot: () => {
    formData: Partial<SpeicherInput>;
    kwp: string[];
    azimuth: string[];
    tilt: string[];
  };
};

function makeRefs(): CalculateFormFieldRefs {
  return {
    postalCode: createRef<HTMLInputElement>(),
    city: createRef<HTMLInputElement>(),
    street: createRef<HTMLInputElement>(),
    houseNumber: createRef<HTMLInputElement>(),
    clientGivenName: createRef<HTMLInputElement>(),
    clientFamilyName: createRef<HTMLInputElement>(),
    annualConsumptionKwh: createRef<HTMLInputElement>(),
  };
}

const stringsOf = (surfaces: PvSurfaceInput[]) => ({
  kwp: surfaces.map((s) => (Number.isFinite(s.systemSizeKwP) ? String(s.systemSizeKwP) : "")),
  azimuth: surfaces.map((s) => String(s.azimuthDeg)),
  tilt: surfaces.map((s) => String(s.tiltDeg)),
});

function Harness({
  initialSurfaces,
  initialLocked,
  stableRefs,
  onReady,
}: {
  initialSurfaces: PvSurfaceInput[];
  initialLocked: boolean;
  /** true: refs live in useRef (stable); false: a fresh object per render. */
  stableRefs: boolean;
  onReady: (api: ParentApi) => void;
}) {
  const [formData, setFormData] = useState<Partial<SpeicherInput>>({
    ...INITIAL_FORM_DATA,
    pvSurfaces: initialSurfaces.map((s) => ({ ...s })),
    postalCode: "86154",
    city: "Augsburg",
    street: "Branderstraße",
    houseNumber: "44",
    annualConsumptionKwh: 4500,
  });
  const init = stringsOf(initialSurfaces);
  const [kwp, setKwp] = useState(init.kwp);
  const [azimuth, setAzimuth] = useState(init.azimuth);
  const [tilt, setTilt] = useState(init.tilt);
  const [locked, setLocked] = useState(initialLocked);
  const [, setTick] = useState(0);
  const [baseRefs] = useState(makeRefs);
  // The page passes the same ref objects each render; a fresh aggregate per
  // render (stableRefs=false) is how the page looked before Batch F.
  const refs = stableRefs ? baseRefs : { ...baseRefs };

  const latest = useRef({ formData, kwp, azimuth, tilt });
  useEffect(() => {
    latest.current = { formData, kwp, azimuth, tilt };
  });

  useEffect(() => {
    onReady({
      reset: () => {
        setFormData({
          ...INITIAL_FORM_DATA,
          pvSurfaces: [{ ...DEFAULT_SURFACE }],
        });
        setKwp([""]);
        setAzimuth([String(DEFAULT_SURFACE.azimuthDeg)]);
        setTilt([String(DEFAULT_SURFACE.tiltDeg)]);
      },
      load: (surfaces) => {
        const next = stringsOf(surfaces);
        setFormData((prev) => ({
          ...prev,
          pvSurfaces: surfaces.map((s) => ({ ...s })),
        }));
        setKwp(next.kwp);
        setAzimuth(next.azimuth);
        setTilt(next.tilt);
      },
      setLocked,
      bump: () => setTick((n) => n + 1),
      refs: baseRefs,
      snapshot: () => ({
        formData: latest.current.formData,
        kwp: latest.current.kwp,
        azimuth: latest.current.azimuth,
        tilt: latest.current.tilt,
      }),
    });
  }, [onReady, baseRefs]);

  return (
    <SpeicherCalculateForm
      formData={formData}
      setFormData={setFormData}
      kwpInputStrings={kwp}
      setKwpInputStrings={setKwp}
      azimuthInputStrings={azimuth}
      setAzimuthInputStrings={setAzimuth}
      tiltInputStrings={tilt}
      setTiltInputStrings={setTilt}
      errors={[]}
      fieldErrors={{}}
      clearFieldError={() => {}}
      locked={locked}
      submitLabel="Berechnung starten"
      showSubmit={!locked}
      onEditInputs={locked ? () => setLocked(false) : undefined}
      onSubmit={(event) => event.preventDefault()}
      errorBoxRef={createRef<HTMLDivElement>() as RefObject<HTMLDivElement | null>}
      fieldInputRefs={refs}
    />
  );
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  flushSync(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function mount(
  options: {
    surfaces?: PvSurfaceInput[];
    locked?: boolean;
    strict?: boolean;
    stableRefs?: boolean;
  } = {}
) {
  const {
    surfaces = [{ ...DEFAULT_SURFACE, systemSizeKwP: 10 }],
    locked = false,
    strict = false,
    stableRefs = true,
  } = options;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  let api: ParentApi | null = null;
  const tree = (
    <Harness
      initialSurfaces={surfaces}
      initialLocked={locked}
      stableRefs={stableRefs}
      onReady={(next) => {
        api = next;
      }}
    />
  );
  flushSync(() => {
    root?.render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  });
  const getApi = () => {
    if (!api) throw new Error("harness not ready");
    return api;
  };
  return { scope: container, api: getApi };
}

const surface = (kwp: number, tilt = 30, azimuth = 180): PvSurfaceInput => ({
  systemSizeKwP: kwp,
  tiltDeg: tilt,
  azimuthDeg: azimuth,
});

function buttonByText(scope: HTMLElement, text: string): HTMLButtonElement {
  const button = [...scope.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === text
  );
  if (!button) throw new Error(`Button "${text}" not found`);
  return button;
}

/** One entry per rendered Dachfläche: is its exact-angle panel visible? */
function openStates(scope: HTMLElement): boolean[] {
  return [...scope.querySelectorAll<HTMLElement>("[id^='exact-angles-']")].map(
    (panel) => !panel.hidden
  );
}

function toggleButtons(scope: HTMLElement): HTMLButtonElement[] {
  return [...scope.querySelectorAll<HTMLButtonElement>("button[aria-controls^='exact-angles-']")];
}

async function click(button: HTMLButtonElement) {
  button.click();
  await nextFrame();
}

const removeButtons = (scope: HTMLElement) =>
  [...scope.querySelectorAll("button")].filter(
    (b) => b.textContent?.trim() === "Entfernen"
  );

async function act(fn: () => void) {
  flushSync(fn);
  await nextFrame();
}

describe.each([
  { label: "plain render", strict: false },
  { label: "React Strict Mode", strict: true },
])("exact-angle state ($label)", ({ strict }) => {
  it("opens and closes the exact-angle controls of one surface", async () => {
    const { scope } = mount({ strict, surfaces: [surface(10), surface(5)] });
    expect(openStates(scope)).toEqual([false, false]);

    await click(toggleButtons(scope)[1]);
    expect(openStates(scope)).toEqual([false, true]);
    expect(toggleButtons(scope)[1].getAttribute("aria-expanded")).toBe("true");
    expect(toggleButtons(scope)[1].textContent).toBe("Exakte Winkel ausblenden");

    await click(toggleButtons(scope)[1]);
    expect(openStates(scope)).toEqual([false, false]);
    expect(toggleButtons(scope)[1].textContent).toBe("Exakte Winkel anzeigen");
  });

  it("adds a surface collapsed and keeps the open state of the others", async () => {
    const { scope, api } = mount({ strict });
    await click(toggleButtons(scope)[0]);
    expect(openStates(scope)).toEqual([true]);

    await click(buttonByText(scope, "+ Dachfläche"));
    expect(openStates(scope)).toEqual([true, false]);
    expect(api().snapshot().formData.pvSurfaces).toHaveLength(2);
    expect(api().snapshot().azimuth).toEqual(["180", "180"]);
  });

  it("removes a middle surface and keeps the open flags with their surfaces", async () => {
    const { scope, api } = mount({
      strict,
      surfaces: [surface(10), surface(5, 20, 90), surface(3, 40, 270)],
    });
    await click(toggleButtons(scope)[0]);
    await click(toggleButtons(scope)[2]);
    expect(openStates(scope)).toEqual([true, false, true]);

    await click(removeButtons(scope)[0]); // Dachfläche 2
    expect(openStates(scope)).toEqual([true, true]);
    expect(api().snapshot().formData.pvSurfaces).toEqual([
      surface(10),
      surface(3, 40, 270),
    ]);
    expect(api().snapshot().kwp).toEqual(["10", "3"]);
  });

  it("removes the final surface without leaving a stale flag behind", async () => {
    const { scope } = mount({ strict, surfaces: [surface(10), surface(5)] });
    await click(toggleButtons(scope)[1]);
    expect(openStates(scope)).toEqual([false, true]);

    await click(removeButtons(scope)[0]);
    expect(openStates(scope)).toEqual([false]);

    // Shrink -> grow through the form's own buttons: the new plane is collapsed.
    await click(buttonByText(scope, "+ Dachfläche"));
    expect(openStates(scope)).toEqual([false, false]);
  });

  it("does not resurrect an open flag after a parent-driven shrink -> grow", async () => {
    const { scope, api } = mount({ strict, surfaces: [surface(10), surface(5)] });
    await click(toggleButtons(scope)[1]);
    expect(openStates(scope)).toEqual([false, true]);

    await act(() => api().reset());
    expect(openStates(scope)).toEqual([false]);

    await act(() => api().load([surface(10), surface(5)]));
    expect(openStates(scope)).toEqual([false, false]);
  });

  it("does not resurrect an open flag after removing a plane and growing via the parent", async () => {
    const { scope, api } = mount({
      strict,
      surfaces: [surface(10), surface(5), surface(3)],
    });
    await click(toggleButtons(scope)[2]);
    await click(removeButtons(scope)[1]); // remove Dachfläche 3 (open)
    expect(openStates(scope)).toEqual([false, false]);

    await act(() => api().load([surface(10), surface(5), surface(3)]));
    expect(openStates(scope)).toEqual([false, false, false]);
  });

  it("opens no panel when the parent loads several surfaces at once", async () => {
    const { scope, api } = mount({ strict });
    await act(() => api().load([surface(10), surface(5), surface(3), surface(2)]));
    expect(openStates(scope)).toEqual([false, false, false, false]);
    expect(toggleButtons(scope)).toHaveLength(4);
  });

  it("keeps the flags when a surface is edited without changing the count", async () => {
    const { scope, api } = mount({ strict, surfaces: [surface(10), surface(5)] });
    await click(toggleButtons(scope)[1]);

    const kwp = scope.querySelector<HTMLInputElement>("#pvLeistung-1");
    if (!kwp) throw new Error("kWp field not found");
    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    )?.set;
    setValue?.call(kwp, "7,5");
    kwp.dispatchEvent(new Event("input", { bubbles: true }));
    await nextFrame();

    expect(openStates(scope)).toEqual([false, true]);
    expect(api().snapshot().formData.pvSurfaces?.[1].systemSizeKwP).toBe(7.5);
  });

  it("characterisation: flags follow the index, not the surface, when the parent swaps equal-length lists", async () => {
    /*
      Surfaces carry no identity, so a parent that replaces two planes by two
      different planes keeps the per-index flags. Saved calculations are
      separate page instances (/result/[id]) and remount the form; this only
      applies to in-page replacement (reset with one plane left open, draft).
    */
    const { scope, api } = mount({ strict, surfaces: [surface(10), surface(5)] });
    await click(toggleButtons(scope)[1]);
    await act(() => api().load([surface(8, 25, 90), surface(4, 35, 270)]));
    expect(openStates(scope)).toEqual([false, true]);
  });

  it("characterisation: a reset that keeps one plane keeps that plane's panel open", async () => {
    const { scope, api } = mount({ strict });
    await click(toggleButtons(scope)[0]);
    expect(openStates(scope)).toEqual([true]);
    await act(() => api().reset());
    expect(openStates(scope)).toEqual([true]);
  });

  it("round-trips input values identically to the parent state after add/remove/edit", async () => {
    const { scope, api } = mount({ strict });
    await click(buttonByText(scope, "+ Dachfläche"));
    await click(buttonByText(scope, "+ Dachfläche"));
    await click(removeButtons(scope)[0]);

    const snapshot = api().snapshot();
    expect(snapshot.formData.pvSurfaces).toEqual([
      { systemSizeKwP: 10, tiltDeg: 30, azimuthDeg: 180 },
      { systemSizeKwP: NaN, tiltDeg: 30, azimuthDeg: 180 },
    ]);
    expect(snapshot.kwp).toEqual(["10", ""]);
    expect(snapshot.azimuth).toEqual(["180", "180"]);
    expect(snapshot.tilt).toEqual(["30", "30"]);
  });
});

describe.each([
  { label: "plain render", strict: false },
  { label: "React Strict Mode", strict: true },
])("field focus ($label)", ({ strict }) => {
  it("moves the caret into the postal code after unlocking via Eingaben bearbeiten", async () => {
    const { scope } = mount({ strict, locked: true });
    expect(document.activeElement?.id).not.toBe("postalCode");

    await click(buttonByText(scope, "Eingaben bearbeiten"));
    await nextFrame();

    expect(document.activeElement?.id).toBe("postalCode");
    expect(document.activeElement).toBe(scope.querySelector("#postalCode"));
  });

  it("does not steal focus when the form is unlocked by the parent without the edit button", async () => {
    const { scope, api } = mount({ strict, locked: true });
    await act(() => api().setLocked(false));
    expect(document.activeElement?.id).not.toBe("postalCode");
    expect(scope.querySelector("fieldset")?.disabled).toBe(false);
  });

  it("focuses the postal code only once per unlock", async () => {
    const { scope, api } = mount({ strict, locked: true });
    await click(buttonByText(scope, "Eingaben bearbeiten"));
    await nextFrame();
    expect(document.activeElement?.id).toBe("postalCode");

    scope.querySelector<HTMLInputElement>("#city")?.focus();
    await act(() => api().bump());
    await act(() => api().bump());
    expect(document.activeElement?.id).toBe("city");
  });

  it.each([true, false])(
    "keeps unrelated parent re-renders from moving focus (stable refs: %s)",
    async (stableRefs) => {
      const { scope, api } = mount({ strict, stableRefs });
      scope.querySelector<HTMLInputElement>("#street")?.focus();
      await act(() => api().bump());
      await act(() => api().bump());
      expect(document.activeElement?.id).toBe("street");
    }
  );

  it("attaches the very ref objects the parent passed to the input elements", async () => {
    const { scope, api } = mount({ strict });
    const { refs } = api();
    const expected: Array<[keyof CalculateFormFieldRefs, string]> = [
      ["postalCode", "#postalCode"],
      ["city", "#city"],
      ["street", "#street"],
      ["houseNumber", "#houseNumber"],
      ["annualConsumptionKwh", "#annualConsumptionKwh"],
    ];
    for (const [key, selector] of expected) {
      expect(refs[key].current).toBe(scope.querySelector(selector));
    }
  });

  it("detaches the refs on unmount", async () => {
    const { api } = mount({ strict });
    const { refs } = api();
    expect(refs.postalCode.current).not.toBeNull();
    flushSync(() => root?.unmount());
    expect(refs.postalCode.current).toBeNull();
    expect(refs.annualConsumptionKwh.current).toBeNull();
    root = createRoot(container as HTMLDivElement);
  });
});
