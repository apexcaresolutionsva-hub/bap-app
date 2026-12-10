// Run with: node --test tests/*.test.mjs
// Dec 2026: on an iPhone in dark mode the Today tour box was a white card with near-white text. The card used
// background:var(--card,#fff) but --card was never defined, so it was always white, while its text followed
// the dark theme. These tests read every style in every page and fail on any text below WCAG AA (4.5:1, 3:1
// for large text) in light or dark mode, and on any var(--x) whose --x is never defined. See contrast-audit.mjs.
//
// When this fails: give the surface and its text a matching pair of theme tokens (--card/--panel/--bg with
// --ink or --muted, --brand with --brand-ink, --sale with --sale-ink, --ok-bg with --ok). Don't fade text with
// opacity; use color: var(--muted).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { audit, ratio, parseColor } from "./contrast-audit.mjs";

const PAGES = ["index.html", "privacy/index.html", "terms/index.html", "refunds/index.html", "seller/index.html", "sign/index.html", "connect/index.html"];
// Keep this list tiny, with a reason for each.
const ALLOW = [
  "#getApp .arrow",   // a white arrow glyph drawn over the install sheet's dark backdrop, not over the page
];
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

for (const page of PAGES) {
  test(`${page}: every text color is readable in light and dark mode`, () => {
    const found = audit(read(page), page, { allow: ALLOW });
    assert.equal(found.length, 0, "Low-contrast or undefined colors:\n" + found.map((f) => `  ${f.where} ${f.selector || ""}: ${f.text}`).join("\n"));
  });
}

test("the audit catches the dark-mode tour card bug it was written for", () => {
  const page = `<style>:root{--bg:#fff;--ink:#1d1d1f}@media (prefers-color-scheme: dark){:root{--bg:#000;--ink:#f5f5f7}}</style>
<script>card.style.cssText = "position:fixed;background:var(--card,#fff);color:inherit;padding:16px";</script>`;
  const found = audit(page, "t.html");
  assert.ok(found.some((f) => f.rule === "undefined-token" && f.text.includes("--card")), "flags the undefined --card");
  assert.ok(found.some((f) => f.rule === "fixed-surface-inherited-text" && f.theme === "dark"), "flags light text on the white card in dark mode");
});

test("the audit catches white text on a light button in dark mode, and faded text", () => {
  const page = `<style>:root{--bg:#fff;--ink:#111;--brand:#0a66d9}@media (prefers-color-scheme: dark){:root{--bg:#000;--ink:#eee;--brand:#4da3ff}}
.go{background:var(--brand);color:#fff} .hint{opacity:.45}</style>`;
  const found = audit(page, "t.html");
  assert.ok(found.some((f) => f.selector === ".go" && f.theme === "dark"));
  assert.ok(found.some((f) => f.selector === ".hint" && f.rule === "faded-text"));
});

test("a good page passes", () => {
  const page = `<style>:root{--bg:#fff;--ink:#111;--card:#fff;--brand:#0a66d9;--brand-ink:#fff}
@media (prefers-color-scheme: dark){:root{--bg:#000;--ink:#eee;--card:#2c2c2e;--brand:#4da3ff;--brand-ink:#00152e}}
.go{background:var(--brand);color:var(--brand-ink)} .c{background:var(--card);color:var(--ink)}</style>`;
  assert.deepEqual(audit(page, "t.html"), []);
});

test("the theme tokens pair up: text tokens are readable on every surface token, both themes", () => {
  const html = read("index.html");
  const block = (re) => Object.fromEntries([...html.match(re)[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const light = block(/:root \{([\s\S]*?)\n\}/), dark = block(/:root\[data-theme="dark"\] \{([\s\S]*?)\n\}/);
  const pairs = [["--ink", "--bg"], ["--ink", "--panel"], ["--ink", "--card"], ["--muted", "--bg"], ["--muted", "--panel"], ["--muted", "--card"],
    ["--brand", "--bg"], ["--brand", "--panel"], ["--brand", "--card"], ["--brand", "--tint"], ["--brand-ink", "--brand"], ["--bar-ink", "--bar"],
    ["--sale", "--sale-bg"], ["--sale", "--bg"], ["--sale-ink", "--sale"], ["--tax", "--tax-bg"], ["--code", "--code-bg"], ["--ok", "--ok-bg"], ["--ok", "--bg"]];
  const bad = [];
  for (const [name, t] of [["light", light], ["dark", dark]]) for (const [fg, bg] of pairs) {
    assert.ok(t[fg] && t[bg], `${name} theme is missing ${!t[fg] ? fg : bg}`);
    const r = ratio(parseColor(t[fg]), parseColor(t[bg]));
    if (r < 4.5) bad.push(`${name}: ${fg} on ${bg} = ${r.toFixed(2)}:1`);
  }
  assert.deepEqual(bad, []);
});
