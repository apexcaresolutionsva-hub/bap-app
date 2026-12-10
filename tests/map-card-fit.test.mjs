// Run with: node --test tests/*.test.mjs
// Guards the map cards (lead pins, searched addresses, tapped spots):
// Dec 2026: on a short or zoomed-in window the page scrolled, the card opened above its pin and its top rows,
// with the address, sat under the top bar / off screen. Cards must fit the part of the map a person can see.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const fnBody = (name) => { const i = html.indexOf("function " + name + "("); assert.ok(i >= 0, name + " not found"); return html.slice(i, html.indexOf("\n}\n", i)); };

test("every map card goes through showMapCard, which keeps it in view", () => {
  const popups = html.match(/new maplibregl\.Popup\(/g) || [];
  const shown = html.match(/showMapCard\(new maplibregl\.Popup\(/g) || [];
  assert.equal(shown.length, popups.length, "a Popup opened without showMapCard can run off screen");
  assert.match(fnBody("showMapCard"), /keepCardInView\(popup\)/);
});

test("the card never scrolls the page when it opens", () => {
  assert.match(fnBody("showMapCard"), /popup\.options\.focusAfterOpen = false/, "MapLibre's own focus() scrolls the page");
  assert.match(fnBody("keepCardInView"), /focus\(\{ preventScroll: true \}\)/);
});

test("the fit uses the visible part of the map, not the whole map box", () => {
  const vis = fnBody("mapVisibleBox");
  assert.match(vis, /visualViewport/, "the window's edges count");
  assert.match(vis, /header\.bar/, "the sticky top bar covers the map's top");
  assert.match(vis, /\$\("views"\)/, "the phone tab bar covers the map's bottom");
  const keep = fnBody("keepCardInView");
  assert.match(keep, /mapVisibleBox\(\)/);
  assert.match(keep, /maxHeight/, "a card taller than the space scrolls inside");
  assert.match(keep, /once\("moveend", fit\)/, "checks again after the move, when MapLibre may flip the card");
});

test("the address is the card's first line", () => {
  const card = fnBody("mapCard");
  const first = card.indexOf('class: "addr"');
  assert.ok(first > 0 && first < card.indexOf('class: "sub"'), "address comes before the owner line");
});
