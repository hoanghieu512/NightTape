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

/** Symbol order, then mint, so the select is stable when symbols repeat. */
export function sortUniverseOptions(options: readonly UniverseOption[]): UniverseOption[] {
  return [...options].sort(
    (a, b) => a.tokenSymbol.localeCompare(b.tokenSymbol) || a.mint.localeCompare(b.mint),
  );
}
