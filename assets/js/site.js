// Site-wide behavior. Everything here is an enhancement: pages read fully without it.
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- mobile menu */
const nav = document.querySelector(".nav");
const toggle = document.querySelector(".nav__toggle");
if (nav && toggle) {
  toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && nav.classList.contains("is-open")) {
      nav.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.focus();
    }
  });
}

/* ---------- Tools menu: close on outside click / Escape */
for (const menu of document.querySelectorAll("details.menu")) {
  document.addEventListener("click", (e) => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  menu.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); }
  });
}

/* ---------- open the <details> that holds a linked target */
function revealHash() {
  if (!location.hash) return;
  let el;
  try { el = document.querySelector(decodeURIComponent(location.hash)); } catch { return; }
  if (!el) return;
  let d = el.closest("details");
  while (d) { d.open = true; d = d.parentElement && d.parentElement.closest("details"); }
  if (el.tagName === "DETAILS") el.open = true;
}
window.addEventListener("hashchange", revealHash);
revealHash();
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const target = document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
  if (target) { let d = target.closest("details"); while (d) { d.open = true; d = d.parentElement && d.parentElement.closest("details"); } }
});

/* ---------- print: expand every Go deeper, restore afterward */
let reopened = [];
window.addEventListener("beforeprint", () => {
  document.documentElement.classList.add("is-printing");
  reopened = [...document.querySelectorAll("details:not([open])")];
  reopened.forEach((d) => (d.open = true));
});
window.addEventListener("afterprint", () => {
  document.documentElement.classList.remove("is-printing"); reopened.forEach((d) => (d.open = false)); reopened = []; });
for (const b of document.querySelectorAll("[data-print]")) b.addEventListener("click", () => window.print());
if (new URLSearchParams(location.search).get("print") === "1") {
  window.addEventListener("load", () => setTimeout(() => window.print(), 400));
}

/* ---------- summary of the offering: count up once */
const counters = [...document.querySelectorAll("[data-count]")];
if (counters.length && !reduce) {
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const ease = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
  const run = (el) => {
    const to = Number(el.dataset.count);
    const pre = el.dataset.prefix || "", suf = el.dataset.suffix || "";
    const final = el.textContent;
    const dur = 1600;
    let start;
    el.style.minWidth = el.getBoundingClientRect().width + "px";
    el.style.display = "inline-block";
    const step = (now) => {
      start ??= now;
      const t = Math.min(1, (now - start) / dur);
      el.textContent = pre + fmt(to * ease(t)) + suf;
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = final;
    };
    requestAnimationFrame(step);
  };
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { io.unobserve(en.target); setTimeout(() => run(en.target), 380); }
  });
  counters.forEach((c) => io.observe(c));
}

/* ---------- sticky section numeral on the home statements */
const rail = document.querySelector(".stmt-rail");
const railNum = document.querySelector("[data-rail-num]");
const stmts = [...document.querySelectorAll("[data-stmt]")];
if (rail && railNum && stmts.length) {
  // The numeral sits at 42% of the viewport height. Track which statements currently cross
  // that line; the last one in document order is the current statement.
  let current = railNum.textContent.trim();
  const crossing = new Set();
  const show = () => {
    // Between statements (or above the first) fall back to the last one already passed.
    const line = innerHeight * 0.42;
    const el = stmts.filter((s) => crossing.has(s)).pop() || stmts.filter((s) => s.getBoundingClientRect().top < line).pop() || stmts[0];
    rail.classList.toggle("on-dark", el.classList.contains("stmt--band") || el.classList.contains("bleed"));
    const n = el.dataset.stmt;
    if (n === current) return;
    current = n;
    railNum.textContent = n;
    if (!reduce) { railNum.classList.remove("tick"); void railNum.offsetWidth; railNum.classList.add("tick"); }
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) en.isIntersecting ? crossing.add(en.target) : crossing.delete(en.target);
      show();
      live();
    },
    { rootMargin: "-42% 0px -57% 0px", threshold: 0 }
  );
  stmts.forEach((s) => io.observe(s));
  // Stay hidden over the cover and the un-numbered opening: appear once §1's heading is on screen.
  const first = document.querySelector("[data-stmt] .stmt__title");
  const live = () => rail.classList.toggle("is-live", !first || first.getBoundingClientRect().top < innerHeight);
  // Re-checked whenever the heading, the cover or any statement crosses an observed edge.
  const liveIo = new IntersectionObserver(live);
  [first, document.querySelector(".cover"), document.querySelector(".stmt-open")].forEach((el) => el && liveIo.observe(el));
}

/* ---------- on this page: highlight the section in view */
const tocLinks = [...document.querySelectorAll(".toc__list a")];
if (tocLinks.length) {
  const map = new Map(tocLinks.map((a) => [a.getAttribute("href").slice(1), a]));
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        tocLinks.forEach((a) => a.classList.remove("is-active"));
        map.get(en.target.id)?.classList.add("is-active");
      }
    },
    { rootMargin: "-20% 0px -70% 0px" }
  );
  for (const id of map.keys()) { const el = document.getElementById(id); if (el) io.observe(el); }
}

/* ---------- glossary filter */
const gTools = document.querySelector("[data-gloss-tools]");
if (gTools) {
  gTools.hidden = false;
  const input = gTools.querySelector("[data-gloss-filter]");
  const count = gTools.querySelector("[data-gloss-count]");
  const terms = [...document.querySelectorAll(".gloss-term")];
  const total = terms.length;
  const blocks = terms.map((h) => {
    const els = [h];
    let n = h.nextElementSibling;
    while (n && !n.classList.contains("gloss-term") && n.tagName !== "H2") { els.push(n); n = n.nextElementSibling; }
    return { h, els, text: els.map((e) => e.textContent).join(" ").toLowerCase() };
  });
  const sections = [...document.querySelectorAll(".page-glossary .part")];
  const apply = () => {
    const q = input.value.trim().toLowerCase();
    let shown = 0;
    for (const b of blocks) {
      const ok = !q || b.text.includes(q);
      b.els.forEach((e) => (ok ? e.removeAttribute("data-gloss-hidden") : e.setAttribute("data-gloss-hidden", "")));
      if (ok) shown++;
    }
    for (const s of sections) {
      const any = s.querySelector(".gloss-term:not([data-gloss-hidden])");
      any || !q ? s.removeAttribute("data-gloss-hidden") : s.setAttribute("data-gloss-hidden", "");
    }
    count.textContent = q ? `${shown} of ${total} terms` : `${total} terms`;
  };
  input.addEventListener("input", apply);
  apply();
}
