import { describe, expect, it } from "vitest";

import {
  REFERENZ_GLOSSARY_TERMS,
  getReferenzGlossaryLetterGroups,
  referenzGlossaryLetterAnchor,
  referenzGlossarySearchText,
} from "./referenzGlossary";

describe("referenzGlossary", () => {
  it("assigns unique permanent anchors and only activates present letters", () => {
    const ids = REFERENZ_GLOSSARY_TERMS.map((term) => term.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith("fb-"))).toBe(true);

    const groups = getReferenzGlossaryLetterGroups();
    const active = groups.filter((group) => group.active).map((g) => g.letter);
    expect(active).toEqual([
      "A",
      "B",
      "C",
      "D",
      "E",
      "H",
      "K",
      "L",
      "M",
      "N",
      "P",
      "R",
      "S",
      "T",
      "V",
      "W",
      "Z",
    ]);
    expect(referenzGlossaryLetterAnchor("A")).toBe("glossar-a");
  });

  it("supports case-insensitive German search text", () => {
    const term = REFERENZ_GLOSSARY_TERMS.find((item) => item.id === "fb-soc");
    expect(term).toBeTruthy();
    expect(referenzGlossarySearchText(term!)).toContain("state of charge");
    expect(referenzGlossarySearchText(term!)).toContain("ladezustand");
  });
});
