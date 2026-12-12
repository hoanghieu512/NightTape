const API_ROUTES: readonly { href: string; label: string }[] = [
  { href: "/api/health", label: "/api/health" },
  { href: "/api/market-session", label: "/api/market-session" },
  { href: "/api/universe", label: "/api/universe" },
  { href: "/api/tape/summary", label: "/api/tape/summary" },
  { href: "/api/exit", label: "/api/exit?mint=<mint>" },
];

export default function HomePage() {
  return (
    <main>
      <h1>Night Tape</h1>
      <p>Work in progress. This page is a placeholder; the interface comes later.</p>
      <p>
        Night Tape records the sell quotes that tokenized stocks on Solana get at different hours of the New York
        session. It reports observed quotes only and gives no trading advice.
      </p>
      <h2>API routes</h2>
      <ul>
        {API_ROUTES.map((route) => (
          <li key={route.href}>
            <a href={route.href}>{route.label}</a>
          </li>
        ))}
      </ul>
      <footer>
        <p>
          Data provided by <a href="https://www.coingecko.com">CoinGecko</a>
        </p>
      </footer>
    </main>
  );
}
