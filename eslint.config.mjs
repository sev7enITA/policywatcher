import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["shared/**/*.{ts,tsx}", "src/lib/**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          group: ["@/app", "@/app/**", "@/components", "@/components/**", "**/app/**", "**/components/**"],
          message: "Keep presentation and route handlers outside shared and service modules.",
        }],
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "test-results/**",
    "_archivio-locale/**",
    ".codex/**",
    // Local assessment worktrees contain their own generated output/config.
    ".claude/worktrees/**",
    "artifacts/**",
    "deliverables/**",
    "output/**",
    "tmp/**",
    // The Expo companion has an independent flat config and lint command.
    "mobile/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
