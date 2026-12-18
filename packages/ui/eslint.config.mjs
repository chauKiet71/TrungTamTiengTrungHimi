/**
 * [VI] ESLint cho design system: luật chung của repo cộng luật hook React (gói này có component dùng hook).
 * [EN] ESLint for the design system: the repo-wide rules plus the React hooks rules (this package has hook components).
 * @req 11
 */
import { defineConfig } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import root from "../../eslint.config.mjs";

export default defineConfig([
  ...root,
  reactHooks.configs.flat["recommended-latest"],
  {
    languageOptions: {
      parserOptions: { tsconfigRootDir: import.meta.dirname },
    },
  },
]);
