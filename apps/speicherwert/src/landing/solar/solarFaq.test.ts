import { describe, expect, it } from "vitest";

import { faqItems } from "../faqContent";
import { APPROVED_FAQ } from "./approvedFaq.fixture";

const normalise = (text: string) => text.replace(/[  ]/g, " ").trim();

describe("landing FAQ copy", () => {
  it("renders exactly the eight approved questions and answers, with numbers taken from the model constants", () => {
    const rendered = faqItems().map((item) => [item.question, item.answer.map(normalise)]);
    const approved = APPROVED_FAQ.map(([question, answers]) => [question, answers.map(normalise)]);
    expect(rendered).toHaveLength(8);
    expect(rendered).toEqual(approved);
  });
});
