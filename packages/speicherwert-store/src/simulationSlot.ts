/**
 * One heavy simulation per server instance (B11).
 *
 * A Speicherwert block keeps one CPU busy for ~30–50 s and needs ~0.6–0.9 GB
 * (Vercel benchmark, 2026-12-15). With Fluid compute one instance can receive
 * several requests at once; a second block on the same instance would share
 * the single vCPU and the 2 GB limit. The slot admits one block at a time;
 * other requests get a retryable `busy` answer instead of waiting.
 *
 * The process-wide slot lives on globalThis so that every copy of this module
 * in one process (separate route bundles) shares it.
 */

export type HeavySimulationSlot = {
  /** Returns a release function, or null when the slot is taken. */
  tryEnter(label: string): (() => void) | null;
  /** Label of the current holder, or null. */
  readonly active: string | null;
};

export function createHeavySimulationSlot(): HeavySimulationSlot {
  let holder: { label: string; ticket: symbol } | null = null;
  return {
    tryEnter(label) {
      if (holder) return null;
      const ticket = Symbol(label);
      holder = { label, ticket };
      return () => {
        // Idempotent; a stale release never frees a later holder.
        if (holder?.ticket === ticket) holder = null;
      };
    },
    get active() {
      return holder?.label ?? null;
    },
  };
}

const PROCESS_SLOT_KEY = Symbol.for("pvnavigator.speicherwert.heavySimulationSlot");

/** The slot shared by every request of this server process. */
export function processHeavySimulationSlot(): HeavySimulationSlot {
  const store = globalThis as unknown as Record<symbol, HeavySimulationSlot | undefined>;
  return (store[PROCESS_SLOT_KEY] ??= createHeavySimulationSlot());
}
