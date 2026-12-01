// Jurisdiction tracker: filters, search and the county tile map.
// The table is complete in the HTML; this only hides rows that don't match.
const form = document.querySelector("[data-filters]");
const rows = [...document.querySelectorAll("[data-row]")];
if (form && rows.length) {
  form.hidden = false;
  const count = form.querySelector("[data-count]");
  const empty = document.querySelector("[data-empty]");
  const tiles = [...document.querySelectorAll(".cmap a[data-county]")];
  const ctl = Object.fromEntries([...form.querySelectorAll("[data-filter]")].map((el) => [el.dataset.filter, el]));
  const text = new Map(rows.map((r) => [r, r.textContent.toLowerCase().replace(/\s+/g, " ")]));

  // Tiles become filter toggles.
  for (const t of tiles) {
    t.setAttribute("role", "button");
    t.setAttribute("aria-pressed", "false");
    t.addEventListener("click", (e) => {
      e.preventDefault();
      const c = t.dataset.county;
      ctl.county.value = ctl.county.value === c ? "" : c;
      apply(true);
    });
    t.addEventListener("keydown", (e) => { if (e.key === " ") { e.preventDefault(); t.click(); } });
  }

  function apply(fromTile = false) {
    const q = ctl.q.value.trim().toLowerCase();
    const f = { category: ctl.category.value, county: ctl.county.value, status: ctl.status.value, confidence: ctl.confidence.value };
    let shown = 0;
    for (const r of rows) {
      const ok =
        (!f.category || r.dataset.category === f.category) &&
        (!f.county || r.dataset.county === f.county) &&
        (!f.status || r.dataset.status === f.status) &&
        (!f.confidence || r.dataset.confidence === f.confidence) &&
        (!q || q.split(/\s+/).every((w) => text.get(r).includes(w)));
      r.hidden = !ok;
      if (ok) shown++;
    }
    tiles.forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.county === f.county)));
    const active = Object.values(f).filter(Boolean).length + (q ? 1 : 0);
    count.textContent = active ? `Showing ${shown} of ${rows.length} entries` : `Showing all ${rows.length} entries`;
    empty.hidden = shown !== 0;
    // keep state in the URL so filtered views can be shared
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, q: ctl.q.value.trim() })) if (v) params.set(k, v);
    const qs = params.toString();
    history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
    if (fromTile === true) document.getElementById("tracker-table")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  form.addEventListener("input", () => apply());
  form.addEventListener("change", () => apply());
  form.addEventListener("submit", (e) => e.preventDefault());
  for (const b of document.querySelectorAll("[data-reset]")) {
    b.addEventListener("click", (e) => {
      e.preventDefault();
      form.reset();
      apply();
      ctl.q.focus();
    });
  }

  // Restore from URL (?county=Alameda etc.)
  const params = new URLSearchParams(location.search);
  for (const [k, el] of Object.entries(ctl)) {
    const v = params.get(k);
    if (v && (el.tagName !== "SELECT" || [...el.options].some((o) => o.value === v))) el.value = v;
  }
  apply();
}
