import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import path from "node:path";

// Optional extra env folder for local development. Unset on Vercel and CI.
// process.loadEnvFile does not override variables that are already set,
// so platform variables win over the file.
const externalEnvDir = process.env.NIGHTTAPE_ENV_DIR;
if (typeof externalEnvDir === "string" && externalEnvDir.trim() !== "") {
  const envFile = path.join(externalEnvDir.trim(), ".env");
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  } else {
    console.warn("NIGHTTAPE_ENV_DIR is set but its folder has no .env file.");
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // The API routes read these files at runtime, so they must ship with the deployed routes.
  outputFileTracingIncludes: { "/api/**": ["./data/summary/**/*", "./src/registry/universe.json"] },
};

export default nextConfig;
