import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** Topological publish order for all publishable workspace packages. */
const PUBLISH_ORDER = [
  "mutative",
  "proxy",
  "core",
  "tracked",
  "history",
  "persist",
  "devtools",
  "staet",
] as const;

const FORBIDDEN_PATTERNS = [
  /^package\/docs\//,
  /^package\/GLOSSARY\.md$/,
  /^package\/benchmarks\//,
  /^package\/tests\//,
  /^package\/skills\//,
  /^package\/\.github\//,
];

const REQUIRED_FILES = ["package/package.json", "package/LICENSE", "package/README.md"];

const root = resolve(import.meta.dirname, "..");
const tmp = mkdtempSync(join(tmpdir(), "staet-pack-"));

function run(cmd: string[], cwd: string): { exitCode: number; stdout: string; stderr: string } {
  const proc = Bun.spawnSync(cmd, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: proc.exitCode ?? 1,
    stdout: new TextDecoder().decode(proc.stdout).trim(),
    stderr: new TextDecoder().decode(proc.stderr).trim(),
  };
}

let failed = false;

try {
  for (const pkg of PUBLISH_ORDER) {
    const pkgDir = join(root, "packages", pkg);
    const outDir = join(tmp, pkg);
    const pack = run(["bun", "pm", "pack", "--destination", outDir, "--quiet"], pkgDir);
    if (pack.exitCode !== 0) {
      console.error(`[FAIL] ${pkg}: bun pm pack failed\n${pack.stderr || pack.stdout}`);
      failed = true;
      continue;
    }

    const tgzName = readdirSync(outDir).find((f) => f.endsWith(".tgz"));
    if (!tgzName) {
      console.error(`[FAIL] ${pkg}: no .tgz produced in ${outDir}`);
      failed = true;
      continue;
    }
    const tgzPath = join(outDir, tgzName);

    // 1. Inspect tarball contents
    const tarList = run(["tar", "-tzf", tgzPath], root);
    if (tarList.exitCode !== 0) {
      console.error(`[FAIL] ${pkg}: tar -tzf failed\n${tarList.stderr}`);
      failed = true;
      continue;
    }
    const entries = tarList.stdout.split("\n").filter(Boolean);
    const missing = REQUIRED_FILES.filter((req) => !entries.includes(req));
    const leaked = entries.filter((e) => FORBIDDEN_PATTERNS.some((re) => re.test(e)));
    if (missing.length > 0 || leaked.length > 0) {
      console.error(`[FAIL] ${pkg}: tarball content check failed`);
      if (missing.length > 0) console.error(`  missing: ${missing.join(", ")}`);
      if (leaked.length > 0) console.error(`  leaked: ${leaked.join(", ")}`);
      failed = true;
      continue;
    }

    // 2. publint --strict
    const publint = run([join(root, "node_modules/.bin/publint"), tgzPath, "--strict"], root);
    if (publint.exitCode !== 0) {
      console.error(`[FAIL] ${pkg}: publint --strict failed\n${publint.stdout}\n${publint.stderr}`);
      failed = true;
      continue;
    }

    // 3. attw --profile esm-only
    const attw = run(
      [join(root, "node_modules/.bin/attw"), tgzPath, "--profile", "esm-only"],
      root,
    );
    if (attw.exitCode !== 0) {
      console.error(
        `[FAIL] ${pkg}: attw --profile esm-only failed\n${attw.stdout}\n${attw.stderr}`,
      );
      failed = true;
      continue;
    }

    console.log(`[PASS] ${pkg} (${tgzName}, ${entries.length} files)`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (failed) {
  process.exit(1);
}
