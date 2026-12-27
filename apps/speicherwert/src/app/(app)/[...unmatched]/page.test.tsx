import { describe, expect, it } from "vitest";

import UnmatchedPage from "./page";

describe("unmatched URLs", () => {
  it("answer 404 from inside the application layout", () => {
    expect(() => UnmatchedPage()).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/);
  });
});
