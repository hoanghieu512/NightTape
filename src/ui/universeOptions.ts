export type UniverseOption = {
  mint: string;
  tokenSymbol: string;
  underlyingSymbol: string;
};

/** AAPLX in any letter case when that symbol is in the list, otherwise the first token, otherwise "". */
export function defaultMint(options: readonly UniverseOption[]): string {
  const aapl = options.find((option) => option.tokenSymbol.toUpperCase() === "AAPLX");
  if (aapl !== undefined) return aapl.mint;
  return options[0]?.mint ?? "";
}

/** The preferred mint when it is in the list, otherwise `defaultMint`. */
export function initialMint(options: readonly UniverseOption[], preferredMint: string | null): string {
  if (preferredMint !== null && options.some((option) => option.mint === preferredMint)) return preferredMint;
  return defaultMint(options);
}

/** Symbol order, then mint, so the select is stable when symbols repeat. */
export function sortUniverseOptions(options: readonly UniverseOption[]): UniverseOption[] {
  return [...options].sort(
    (a, b) => a.tokenSymbol.localeCompare(b.tokenSymbol) || a.mint.localeCompare(b.mint),
  );
}
