/**
 * @vitest-environment jsdom
 */
import { act, createElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import EnergyDemo from "./EnergyDemo";

describe("EnergyDemo hydration", () => {
  it("links the slider label with the same id on the server and the client", async () => {
    const html = renderToString(createElement(EnergyDemo));
    expect(html).toContain('for="speicher-demo-interval"');
    const root = document.createElement("div");
    root.innerHTML = html;
    document.body.appendChild(root);
    const errors: string[] = [];
    const previous = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map(String).join(" "));
    };
    await act(async () => {
      hydrateRoot(root, createElement(EnergyDemo));
    });
    console.error = previous;
    const label = root.querySelector("label");
    const input = root.querySelector("input[type='range']");
    expect(label?.getAttribute("for")).toBe("speicher-demo-interval");
    expect(input?.id).toBe(label?.getAttribute("for"));
    expect(errors.join("\n")).not.toMatch(/did not match|hydrat/i);
    root.remove();
  });
});
