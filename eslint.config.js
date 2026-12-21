import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig({
  files: ["**/*.ts"],
  extends: [tseslint.configs.recommendedTypeChecked],
  rules: { "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }] },
  languageOptions: {
    parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
  },
});
