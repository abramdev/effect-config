import * as prettierPluginOxc from "@prettier/plugin-oxc";

/**
 * Prettier configuration file
 * Uses Oxc parser for faster parsing
 * @see https://prettier.io/docs/configuration
 * @type {import("prettier").Config}
 */
const config = {
  plugins: [prettierPluginOxc],
  overrides: [
    {
      files: ["**/*.{js,mjs,cjs,jsx}"],
      parser: "oxc",
      plugins: [prettierPluginOxc],
    },
    {
      files: ["**/*.{ts,mts,cts,tsx}"],
      parser: "oxc-ts",
      plugins: [prettierPluginOxc],
    },
  ],
  // Formatting options
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: false,
  singleQuote: true,
  quoteProps: "as-needed",
  jsxSingleQuote: false,
  trailingComma: "all",
  bracketSpacing: true,
  bracketSameLine: false,
  arrowParens: "always",
  endOfLine: "lf",
  singleAttributePerLine: false,
};

export default config;
