// Builds data/summary/tape-summary.json from data/tape/*.jsonl. Usage: node scripts/summarize-tape.ts
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseUniverse } from "../src/tape/registry.ts";
import { summarizeTape } from "../src/tape/summary.ts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main(): Promise<void> {
  const tapeDir = path.join(rootDir, "data", "tape");
  let names: string[];
  try {
    names = (await readdir(tapeDir)).filter((name) => name.endsWith(".jsonl")).sort();
  } catch {
    console.error("Missing data/tape. Run scripts/record-tape.ts first.");
    process.exit(1);
  }

  let universeText: string;
  try {
    universeText = await readFile(path.join(rootDir, "src", "registry", "universe.json"), "utf8");
  } catch {
    console.error("Missing src/registry/universe.json. Run scripts/build-registry.ts first.");
    process.exit(1);
  }
  const universe = parseUniverse(universeText);
  if (universe === null) {
    console.error("src/registry/universe.json is not a valid universe file.");
    process.exit(1);
  }

  const lines: string[] = [];
  for (const name of names) {
    const text = await readFile(path.join(tapeDir, name), "utf8");
    for (const line of text.split("\n")) {
      if (line.trim() !== "") lines.push(line);
    }
  }

  const summary = summarizeTape(lines, universe, { sourceFiles: names, generatedAt: new Date().toISOString() });

  const outDir = path.join(rootDir, "data", "summary");
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "tape-summary.json"), `${JSON.stringify(summary, null, 2)}\n`, "utf8");

  const tokenCount = Object.keys(summary.tokens).length;
  console.log(
    `passes ${summary.meta.passes}, lines ${summary.meta.lines}, skipped lines ${summary.meta.skippedLines}, tokens ${tokenCount}`,
  );
}

main().catch((error: unknown) => {
  console.error(`summarize-tape failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exit(1);
});
