/**
 * [VI] ESLint cho app web: luật của Next (Core Web Vitals + TypeScript) cộng luật chung của dự án.
 * [EN] ESLint for the web app: Next rules (Core Web Vitals + TypeScript) plus project-wide rules.
 * @req 11
 */
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  {
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["error", { allow: ["warn", "error", "info"] }],
    },
  },
]);
