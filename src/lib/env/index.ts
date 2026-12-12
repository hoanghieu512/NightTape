import { existsSync } from "node:fs";
import path from "node:path";

export const REQUIRED_ENV_NAMES = ["CG_API_KEY", "JUPITER_API_KEY", "FINNHUB_API_KEY"] as const;

export type EnvStatus = { name: string; status: "set" | "missing" };

/** Loads `<NIGHTTAPE_ENV_DIR>/.env` when the variable is set and the file exists. Returns whether a file was loaded. */
export function loadEnvFromDir(env: Record<string, string | undefined> = process.env): boolean {
  const dir = env.NIGHTTAPE_ENV_DIR;
  if (dir === undefined || dir === "") return false;
  const file = path.join(dir, ".env");
  if (!existsSync(file)) return false;
  process.loadEnvFile(file);
  return true;
}

/** Reports "set" or "missing" per name. Values are never read into the report. */
export function checkRequiredEnv(
  env: Record<string, string | undefined>,
  names: readonly string[] = REQUIRED_ENV_NAMES,
): { report: EnvStatus[]; missing: string[] } {
  const report: EnvStatus[] = names.map((name) => {
    const value = env[name];
    return { name, status: value !== undefined && value.trim() !== "" ? "set" : "missing" };
  });
  return { report, missing: report.filter((r) => r.status === "missing").map((r) => r.name) };
}

/**
 * Loads the env file, prints "set" or "missing" per name and exits with code 1 when one is missing.
 * Returns the values of the required names.
 */
export function requireEnvOrExit(names: readonly string[] = REQUIRED_ENV_NAMES): Record<string, string> {
  loadEnvFromDir();
  const { report, missing } = checkRequiredEnv(process.env, names);
  for (const r of report) console.log(`${r.name}: ${r.status}`);
  if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(", ")}`);
    process.exit(1);
  }
  const values: Record<string, string> = {};
  for (const name of names) values[name] = (process.env[name] as string).trim();
  return values;
}
