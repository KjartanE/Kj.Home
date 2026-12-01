import { fileURLToPath } from "node:url";
import { includeIgnoreFile } from "@eslint/compat";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

// What git ignores, here and at the repo root, lint skips too (as the format check does).
const gitignore = (path) => includeIgnoreFile(fileURLToPath(new URL(path, import.meta.url)));

const eslintConfig = defineConfig([
  gitignore("../.gitignore"),
  gitignore(".gitignore"),
  globalIgnores([".next/**"]),
  ...nextVitals,
  ...nextTypescript,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      // react-hooks v6 compiler-alignment rules: the canvas/Three.js components
      // rely on mount-guard and render-time ref patterns these flag.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/use-memo": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/immutability": "warn"
    }
  }
]);

export default eslintConfig;
