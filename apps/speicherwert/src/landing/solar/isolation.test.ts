import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(SRC, file), "utf8");
const solarFiles = readdirSync(__dirname).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.|fixture/.test(f));

describe("landing isolation from the calculation application", () => {
  it("loads the landing styles only in the landing layout and the application styles only in the application layout", () => {
    expect(read("app/(landing)/layout.tsx")).toContain('import "./landing.css"');
    expect(read("app/(landing)/layout.tsx")).not.toContain("globals.css");
    expect(read("app/(app)/layout.tsx")).toContain('import "./globals.css"');
    expect(read("app/(app)/layout.tsx")).not.toContain("landing.css");
  });

  it("compiles Tailwind for the landing sources only and defines no application tokens", () => {
    const css = read("app/(landing)/landing.css");
    expect(css).toContain('@import "tailwindcss" source(none)');
    expect(css).toContain('@source "../../landing/solar"');
    expect(css).not.toMatch(/--color-(canvas|surface|accent|line)/);
  });

  it("keeps the application Tailwind scan away from the landing sources", () => {
    expect(read("app/(app)/globals.css")).toContain('@source not "../../landing/solar"');
  });

  it("has no dependency of the landing components on the application chrome or report code", () => {
    for (const file of solarFiles) {
      const source = readFileSync(path.join(__dirname, file), "utf8");
      expect(source, file).not.toMatch(/from ["']@\/(components|report|server|calculation)\//);
    }
  });

  it("keeps the simulation packages out of every client component", () => {
    const clientFiles = solarFiles.filter((f) => /^\s*['"]use client['"]/.test(readFileSync(path.join(__dirname, f), "utf8")));
    expect(clientFiles.sort()).toEqual(
      ["PriceDevelopment.tsx", "ProcessStory.tsx", "SolarDemo.tsx", "SolarHeader.tsx"].sort(),
    );
    for (const file of clientFiles) {
      const source = readFileSync(path.join(__dirname, file), "utf8");
      expect(source, file).not.toMatch(/from ["'](\.\.\/modelFacts|\.\/solarFacts|@energy-simulation|@pv-core|@speicherwert)/);
    }
  });

  it("ships no 3D stack and no raster hero assets in the landing page", () => {
    for (const file of solarFiles) {
      expect(readFileSync(path.join(__dirname, file), "utf8"), file).not.toMatch(/from ["'](three|@react-three\/)|spwert-zahle|speichergrenze-ablauf/);
    }
  });

  it("never links the landing page's own product or account routes with a hard-coded host", () => {
    for (const file of solarFiles) {
      expect(readFileSync(path.join(__dirname, file), "utf8"), file).not.toMatch(/https?:\/\/(speicherwert|speichergrenze)?\.?pvnavigator\.de/);
    }
  });
});
