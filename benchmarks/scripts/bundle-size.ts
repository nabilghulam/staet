import path from "node:path";
import zlib from "node:zlib";

declare const Bun: {
  build(options: {
    entrypoints: Array<string>;
    minify?: boolean;
    format?: string;
    target?: string;
    external?: Array<string>;
  }): Promise<{
    success: boolean;
    logs: Array<unknown>;
    outputs: Array<{ text(): Promise<string> }>;
  }>;
};

const STAET_PROXY = "@staet/proxy";
const STAET_CORE = "@staet/core";
const fmt = (b: number) => `${(b / 1024).toFixed(2)} KB`;

interface EntrySpec {
  label: string;
  entry: string;
  external?: Array<string>;
  budgetGzipBytes?: number;
}

const root = path.resolve(import.meta.dirname, "../..");

const entries: Array<EntrySpec> = [
  {
    label: "@staet/mutative",
    entry: path.join(root, "mutative/dist/index.mjs"),
    budgetGzipBytes: 2560,
  },
  {
    label: STAET_PROXY,
    entry: path.join(root, "proxy/dist/index.mjs"),
    budgetGzipBytes: 1536,
  },
  {
    label: "@staet/tracked",
    entry: path.join(root, "tracked/dist/index.mjs"),
    external: ["react", STAET_PROXY],
    budgetGzipBytes: 1024,
  },
  {
    label: STAET_CORE,
    entry: path.join(root, "core/dist/index.mjs"),
    external: ["@staet/mutative", STAET_PROXY],
    budgetGzipBytes: 3072,
  },
  {
    label: "staet (combined w/ core+mutative+proxy+tracked)",
    entry: path.join(root, "staet/dist/index.mjs"),
    external: ["react"],
    // ADR 0004 targets ~5 KB min+gzip; ADR 0005 scoped Provider + lifecycle sits at ~5.25 KB.
    budgetGzipBytes: 5632,
  },
  {
    label: "staet/watch",
    entry: path.join(root, "staet/dist/watch.mjs"),
    external: [STAET_PROXY],
    budgetGzipBytes: 1024,
  },
  {
    label: "staet/derive",
    entry: path.join(root, "staet/dist/derive.mjs"),
    external: ["react", STAET_CORE, STAET_PROXY],
    budgetGzipBytes: 1536,
  },
  {
    label: "staet/family",
    entry: path.join(root, "staet/dist/family.mjs"),
    budgetGzipBytes: 1024,
  },
  {
    label: "@staet/persist",
    entry: path.join(root, "persist/dist/index.mjs"),
    external: [STAET_CORE],
    budgetGzipBytes: 2560,
  },
  {
    label: "@staet/history",
    entry: path.join(root, "history/dist/index.mjs"),
    external: [STAET_CORE],
    budgetGzipBytes: 1536,
  },
  {
    label: "@staet/devtools",
    entry: path.join(root, "devtools/dist/index.mjs"),
    external: [STAET_CORE],
    budgetGzipBytes: 1536,
  },
];

let failed = false;
console.log("| Package | Minified | Min + Gzip | Budget | Status |");
console.log("| :--- | ---: | ---: | ---: | :---: |");

for (const spec of entries) {
  const result = await Bun.build({
    entrypoints: [spec.entry],
    minify: true,
    format: "esm",
    target: "browser",
    external: spec.external ?? [],
  });

  if (!result.success) {
    console.error(`Failed to build ${spec.label}:`, result.logs);
    failed = true;
    continue;
  }

  const text = await result.outputs[0]!.text();
  const minBytes = Buffer.byteLength(text, "utf8");
  const gzipBytes = zlib.gzipSync(text).length;
  const budget = spec.budgetGzipBytes;
  const ok = budget === undefined || gzipBytes <= budget;
  if (!ok) {
    failed = true;
  }

  console.log(
    `| ${spec.label} | ${fmt(minBytes)} | ${fmt(gzipBytes)} | ${budget ? fmt(budget) : "—"} | ${ok ? "PASS" : "FAIL"} |`,
  );
}

if (failed) {
  process.exit(1);
}
