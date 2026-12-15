export type FilterableToken = {
  tokenSymbol: string;
  underlyingSymbol: string;
};

/** Shown when a filter matches nothing. */
export const NO_TOKEN_MATCH = "No token matches.";

/** True when the query is empty, or appears in the token symbol or the underlying symbol, ignoring case. */
export function matchesToken(token: FilterableToken, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  return token.tokenSymbol.toLowerCase().includes(needle) || token.underlyingSymbol.toLowerCase().includes(needle);
}

/** True when the query has something to match on. */
export function isFiltering(query: string): boolean {
  return query.trim() !== "";
}

/** Tokens that match the query, in their original order. */
export function filterTokens<T extends FilterableToken>(tokens: readonly T[], query: string): T[] {
  return tokens.filter((token) => matchesToken(token, query));
}

/**
 * The mint to select after the filter text changes. Keeps the current mint when it matches or nothing matches,
 * otherwise picks the first matching option in the original order.
 */
export function selectionAfterFilter<T extends FilterableToken & { mint: string }>(
  options: readonly T[],
  query: string,
  currentMint: string,
): string {
  if (!isFiltering(query)) return currentMint;
  const current = options.find((option) => option.mint === currentMint);
  if (current !== undefined && matchesToken(current, query)) return currentMint;
  const first = options.find((option) => matchesToken(option, query));
  return first === undefined ? currentMint : first.mint;
}

/**
 * Options for the live check select. The selected mint stays listed even when the query filters it out.
 * `matchCount` counts real matches only, so a count of 0 with a query means "No token matches."
 */
export function filterOptionsKeepSelected<T extends FilterableToken & { mint: string }>(
  options: readonly T[],
  query: string,
  selectedMint: string,
): { options: T[]; matchCount: number } {
  const matches = options.filter((option) => matchesToken(option, query));
  const matchedMints = new Set(matches.map((option) => option.mint));
  return {
    options: options.filter((option) => matchedMints.has(option.mint) || option.mint === selectedMint),
    matchCount: matches.length,
  };
}
