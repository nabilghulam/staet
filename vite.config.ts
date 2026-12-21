import { defineConfig } from "vite-plus";

const ZERO_REACT_RESTRICTED_IMPORTS = {
  paths: [
    { name: "react", message: "Zero-React staet core/plugin packages must not import react." },
    {
      name: "react-dom",
      message: "Zero-React staet core/plugin packages must not import react-dom.",
    },
    {
      name: "react-is",
      message: "Zero-React staet core/plugin packages must not import react-is.",
    },
    {
      name: "scheduler",
      message: "Zero-React staet core/plugin packages must not import scheduler.",
    },
    { name: "staet", message: "Zero-React staet core/plugin packages must not import staet." },
    {
      name: "@staet/tracked",
      message: "Zero-React staet core/plugin packages must not import @staet/tracked.",
    },
  ],
  patterns: [
    {
      group: ["react/*", "react-dom/*", "staet/*", "@staet/tracked/*"],
      message:
        "Zero-React staet core/plugin packages must not import React or React-facing staet subpaths.",
    },
  ],
};

export default defineConfig({
  fmt: {
    ignorePatterns: ["**/dist/**", "bun.lock"],
  },
  lint: {
    plugins: ["typescript", "unicorn", "oxc", "react"],
    categories: {
      correctness: "error",
      suspicious: "warn",
    },
    options: {
      typeAware: true,
      typeCheck: true,
      reportUnusedDisableDirectives: "error",
    },
    ignorePatterns: ["**/dist/**", "packages/benchmarks/**"],
    overrides: [
      {
        files: [
          "packages/core/src/**",
          "packages/mutative/src/**",
          "packages/proxy/src/**",
          "packages/history/src/**",
          "packages/devtools/src/**",
          "packages/persist/src/**",
        ],
        rules: {
          "no-restricted-imports": ["error", ZERO_REACT_RESTRICTED_IMPORTS],
        },
      },
      {
        files: ["packages/staet/src/**", "packages/tracked/src/**"],
        rules: {
          "react/rules-of-hooks": "error",
          "react/exhaustive-deps": "warn",
        },
      },
    ],
  },
  test: {
    include: ["packages/*/tests/**/*.test.{ts,tsx}"],
  },
  run: {
    cache: {
      scripts: false,
      tasks: true,
    },
    tasks: {
      typecheck: {
        command: ["tsc --noEmit -p tsconfig.json", "vp run -r typecheck"],
        cache: false,
      },
    },
  },
});
