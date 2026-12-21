import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: {
      index: "./src/index.ts",
      watch: "./src/watch.ts",
      derive: "./src/derive.ts",
      family: "./src/family.ts",
    },
    dts: {
      generator: "tsgo",
    },
    sourcemap: true,
    exports: true,
  },
});
