import path from "node:path";
import zlib from "node:zlib";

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
    label: "@staet/proxy",
    entry: path.join(root, "proxy/dist/index.mjs"),
    budgetGzipBytes: 1536,
  },
  {
    label: "@staet/tracked",
    entry: path.join(root, "tracked/dist/index.mjs"),
    external: ["react", "@staet/proxy"],
    budgetGzipBytes: 1024,
  },
  {
    label: "@staet/core",
    entry: path.join(root, "core/dist/index.mjs"),
    external: ["@staet/mutative", "@staet/proxy"],
    budgetGzipBytes: 3072,
  },
  {
    label: "staet (combined w/ core+mutative+proxy+tracked)",
    entry: path.join(root, "staet/dist/index.mjs"),
    external: ["react"],
    budgetGzipBytes: 5120,
  },
  {
    label: "staet/watch",
    entry: path.join(root, "staet/dist/watch.mjs"),
    external: ["@staet/proxy"],
    budgetGzipBytes: 1024,
  },
  {
    label: "staet/derive",
    entry: path.join(root, "staet/dist/derive.mjs"),
    external: ["react", "@staet/core", "@staet/proxy"],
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
    external: ["@staet/core"],
    budgetGzipBytes: 2560,
  },
  {
    label: "@staet/history",
    entry: path.join(root, "history/dist/index.mjs"),
    external: ["@staet/core"],
    budgetGzipBytes: 1536,
  },
  {
    label: "@staet/devtools",
    entry: path.join(root, "devtools/dist/index.mjs"),
    external: ["@staet/core"],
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

  const fmt = (b: number) => `${(b / 1024).toFixed(2)} KB`;
  console.log(
    `| ${spec.label} | ${fmt(minBytes)} | ${fmt(gzipBytes)} | ${budget ? fmt(budget) : "—"} | ${ok ? "PASS" : "FAIL"} |`,
  );
}

if (failed) {
  process.exit(1);
}
