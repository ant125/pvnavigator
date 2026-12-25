import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "**/.next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated or non-application files (not part of any app build):
    "apps/speicherwert/worker-dist/**", // esbuild bundle from scripts/build-block-worker.mjs
    "apps/speicher-physik/.pdf-sample/**", // local PDF sample renderer
    "apps/speicher-physik/design-handoff/**", // local design and QA pages
    "apps/speicher-physik/.tmp-hp-ui/**", // screenshots and a capture script
  ]),
  {
    // `Image` here is @react-pdf/renderer's PDF image, which has no `alt` prop.
    // Keep checking HTML <img>; do not treat that component as an HTML image.
    files: ["apps/speicher-physik/src/pdf/reportDocument.tsx"],
    rules: {
      "jsx-a11y/alt-text": ["warn", { elements: ["img"], img: [] }],
    },
  },
]);

export default eslintConfig;
