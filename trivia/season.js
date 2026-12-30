// Picks the decorations for the time of year, before the page paints (so colours don't flash).
// Dec 1–26: holly. Dec 27 – Jan 6: New Year's. Test any day with ?season=nye, ?season=holly or ?season=none.
(function () {
  const d = new Date(), m = d.getMonth(), day = d.getDate(), q = new URLSearchParams(location.search).get("season");
  const s = q || ((m === 11 && day >= 27) || (m === 0 && day <= 6) ? "nye" : m === 11 ? "holly" : "none");
  if (/^(nye|holly)$/.test(s)) document.documentElement.classList.add(s);
  window.NEW_YEAR = m >= 6 ? d.getFullYear() + 1 : d.getFullYear();
})();
