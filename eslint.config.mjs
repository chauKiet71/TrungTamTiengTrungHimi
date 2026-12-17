/**
 * [VI] Cấu hình ESLint chung cho mọi gói (trừ apps/web có cấu hình Next riêng).
 *      Bật luật có kiểm kiểu để bắt promise bị bỏ quên trong worker/realtime.
 * [EN] Shared ESLint config for every package (apps/web has its own Next config).
 *      Type-aware rules catch floating promises in worker/realtime.
 * @req 11
 */
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "**/dist/**",
    "**/.next/**",
    "**/.turbo/**",
    "**/coverage/**",
    "**/next-env.d.ts",
    "prototypes/**",
  ]),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // [VI] Bắt buộc `import type` để tách kiểu khỏi mã chạy. / [EN] Require `import type` so types never reach runtime.
      "@typescript-eslint/consistent-type-imports": "error",
      // [VI] Cho phép biến bắt đầu bằng _ không dùng tới. / [EN] Allow unused vars prefixed with _.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // [VI] Không dùng console.log, chỉ console.warn/error (nhật ký không được chứa dữ liệu cá nhân, mục 9.1).
      // [EN] No console.log; only warn/error (logs must not contain personal data, section 9.1).
      "no-console": ["error", { allow: ["warn", "error", "info"] }],
    },
  },
  {
    // [VI] File cấu hình .js/.mjs không thuộc dự án TS nào. / [EN] Plain JS config files are outside any TS project.
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
]);
