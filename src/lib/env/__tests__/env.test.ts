import { describe, expect, it } from "vitest";
import { checkRequiredEnv, loadEnvFromDir } from "../index";

describe("checkRequiredEnv", () => {
  it("reports set and missing without values", () => {
    const { report, missing } = checkRequiredEnv({ CG_API_KEY: "a", JUPITER_API_KEY: "  ", FINNHUB_API_KEY: undefined });
    expect(report).toEqual([
      { name: "CG_API_KEY", status: "set" },
      { name: "JUPITER_API_KEY", status: "missing" },
      { name: "FINNHUB_API_KEY", status: "missing" },
    ]);
    expect(missing).toEqual(["JUPITER_API_KEY", "FINNHUB_API_KEY"]);
    expect(JSON.stringify(report)).not.toContain("\"a\"");
  });

  it("accepts a custom name list", () => {
    expect(checkRequiredEnv({ X: "1" }, ["X"]).missing).toEqual([]);
  });
});

describe("loadEnvFromDir", () => {
  it("does nothing when NIGHTTAPE_ENV_DIR is not set", () => {
    expect(loadEnvFromDir({})).toBe(false);
  });
});
