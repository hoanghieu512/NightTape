export function SiteFooter() {
  return (
    <footer className="site-footer wrap">
      <p>
        <a href="https://www.coingecko.com/">Data provided by CoinGecko</a>
      </p>
      <p>Quotes from Jupiter. Reference prices from Finnhub.</p>
      <p>Observed quotes only. Not trading advice.</p>
      <p>
        <a href="/api/tape/summary">Recorded tape summary (JSON)</a>
      </p>
    </footer>
  );
}
