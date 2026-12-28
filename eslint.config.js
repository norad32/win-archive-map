import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

const typed = [
  "src/**/*.ts",
  "tests/**/*.ts",
  "scripts/*.ts",
  "playwright.config.ts",
];

export default [
  {
    ignores: ["**/vendor/**", "dist/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: typed,
  })),
  {
    files: ["tests/*.test.ts"],
    rules: {
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            {
              from: "package",
              package: "@types/node",
              name: ["it", "describe", "test", "suite"],
            },
          ],
        },
      ],
    },
  },
  {
    files: typed,
    languageOptions: {
      parserOptions: {
        project: [
          "./tsconfig.json",
          "./tsconfig.worker.json",
          "./tsconfig.tests.json",
        ],
      },
    },
  },
  {
    files: [...typed, "scripts/*.js"],
    rules: {
      curly: "error",
      "padding-line-between-statements": [
        "error",
        { blankLine: "always", prev: "block-like", next: "*" },
        { blankLine: "always", prev: "*", next: "block-like" },
      ],
    },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-console": "off",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "error",
    },
  },
  {
    files: ["scripts/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
  },
];
