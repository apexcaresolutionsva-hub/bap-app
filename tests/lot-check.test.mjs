// Run with: node --test tests/*.test.mjs
// Lot check (Dec 11 2026): lot sides, street side, buildable area after setbacks, what fits, zoning type, contour layers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const cut = (t) => { const i = html.indexOf(t); assert.ok(i >= 0, t); const r = html.slice(i); return r.slice(0, r.slice(1).search(/\n(?=[a-zA-Z$/])/) + 1); };
const names = ["ringArea", "inRings", "segDist", "lineDist", "lotEdges", "edgeNormal", "alongEdge", "roadDists", "assignRoles", "setbackFor", "buildGrid", "largestRect", "fitFootprint", "classifyZone", "lotPlane", "lotHazards"];
const F = new Function(cut("const ZONE_DEFAULTS = {") + "\n" + cut("const ZONE_LOCAL = [") + "\n" + names.map((n) => cut("function " + n + "(")).join("\n") + "\nreturn { ZONE_DEFAULTS, " + names.join(", ") + " };")();
const M = 0.3048;
// a 100 ft wide by 150 ft deep lot, street along the bottom (y = 0), drawn counterclockwise
const W = 100 * M, D = 150 * M;
const lot = [[0, 0], [W, 0], [W, D], [0, D], [0, 0]];
const street = [[[-50, -8], [W + 50, -8]]];

test("a lot's sides are measured, and points along a straight side count as one side", () => {
  const e = F.lotEdges([[0, 0], [W / 2, 0], [W, 0], [W, D], [0, D], [0, 0]]);
  assert.equal(e.length, 4);
  assert.deepEqual(e.map((x) => Math.round(x.len / M)).sort((a, b) => a - b), [100, 100, 150, 150]);
  assert.ok(F.ringArea(lot) > 0);
});

test("the street side is the side facing the road, the rear is opposite", () => {
  const e = F.lotEdges(lot), d = F.roadDists(e, street, true), r = F.assignRoles(e, d, true, null);
  assert.equal(r.guessed, false);
  const front = e[r.front];
  assert.equal(Math.round(front.len / M), 100);
  assert.ok(front.pts.every((p) => Math.abs(p[1]) < 1e-9));
  const rear = r.roles.indexOf("rear");
  assert.ok(e[rear].pts.every((p) => Math.abs(p[1] - D) < 1e-9));
  assert.equal(r.roles.filter((x) => x === "side").length, 2);
});

test("a corner lot gets a side-street setback, and no road makes the street side a guess", () => {
  const e = F.lotEdges(lot), d = F.roadDists(e, [...street, [[W + 7, -50], [W + 7, D + 50]]], true), r = F.assignRoles(e, d, true, null);
  assert.equal(Math.round(e[r.front].len / M), 100);           // the shorter street side is the front
  assert.equal(r.roles.filter((x) => x === "street").length, 1);
  assert.equal(F.setbackFor("street", { front: 25, side: 7, rear: 20 }), 12.5 * M);
  const g = F.assignRoles(e, e.map(() => Infinity), true, null);
  assert.equal(g.guessed, true);
});

test("buildable area after setbacks matches the hand math, and the biggest building is found", () => {
  const e = F.lotEdges(lot), d = F.roadDists(e, street, true), r = F.assignRoles(e, d, true, null);
  const S = { front: 25, side: 7, rear: 20, height: 35, cover: 40 };
  const g = F.buildGrid([lot], e, r.roles, S, 0, 40000);
  const area = g.count * g.cell * g.cell / (M * M);              // (100 - 14) x (150 - 45) = 9,030 sq ft
  assert.ok(Math.abs(area - 9030) / 9030 < 0.03, String(area));
  const big = F.largestRect(g);
  assert.ok(Math.abs(big.w * g.cell / M - 86) < 1.5, String(big.w * g.cell / M));
  assert.ok(Math.abs(big.h * g.cell / M - 105) < 1.5, String(big.h * g.cell / M));
  assert.equal(F.fitFootprint(g, 48, 38).fits, true);            // the ad's 48 x 38 ft house
  assert.equal(F.fitFootprint(g, 100, 30).fits, true);          // fits turned: 30 wide, 100 deep
  assert.equal(F.fitFootprint(g, 100, 30).turned, true);
  assert.equal(F.fitFootprint(g, 90, 110).fits, false);
});

test("a rotated lot gives the same answer", () => {
  const a = 0.6, rot = (p) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
  const L = lot.map(rot), st = street.map((l) => l.map(rot));
  const e = F.lotEdges(L), d = F.roadDists(e, st, true), r = F.assignRoles(e, d, true, null), fe = e[r.front];
  const th = Math.atan2(fe.pts[fe.pts.length - 1][1] - fe.pts[0][1], fe.pts[fe.pts.length - 1][0] - fe.pts[0][0]);
  const g = F.buildGrid([L], e, r.roles, { front: 25, side: 7, rear: 20 }, th, 40000);
  const area = g.count * g.cell * g.cell / (M * M);
  assert.ok(Math.abs(area - 9030) / 9030 < 0.03, String(area));
  const big = F.largestRect(g);
  assert.ok(Math.abs(big.w * g.cell / M - 86) < 2 && Math.abs(big.h * g.cell / M - 105) < 2);
});

test("zoning codes from BAP's zoning maps get the right kind of typical figures", () => {
  const c = F.classifyZone;
  assert.equal(c("U-SU-C", "Urban - Single Unit C"), "sf");
  assert.equal(c("E-TU-C", "Urban Edge - Two Unit C"), "mf");
  assert.equal(c("G-MU-3", "General Urban - Multi Unit 3"), "mf");
  assert.equal(c("C-MX-5", "Urban Center - Mixed Use 5"), "mix");
  assert.equal(c("D-CV", "Downtown - Civic"), "mix");
  assert.equal(c("OS-A", "Open Space - Public Parks"), "open");
  assert.equal(c("I-A", "Light Industrial"), "ind");
  assert.equal(c("R7.5", "Residential"), "sf");
  assert.equal(c("A-12", "Apartment"), "mf");
  assert.equal(c("A-1", "Agricultural"), "ag");
  assert.equal(c("AG-1", ""), "ag");
  assert.equal(c("B-2", "Community Business"), "com");
  assert.equal(c("C-C", "Commercial"), "com");
  assert.equal(c("M-1", "Light Industrial"), "ind");
  assert.equal(c("PUD", ""), "sf");
  assert.equal(c("", ""), "sf");
  for (const k of ["sf", "mf", "com", "ind", "ag", "mix", "open"]) assert.ok(F.ZONE_DEFAULTS[k].cover > 0 && F.ZONE_DEFAULTS[k].height > 0);
});

test("hazards read plainly and skip what's far away", () => {
  const h = F.lotHazards({ lot: {}, flood: { zones: ["AE"], high: true }, terrain: { slope_max: 24, steep_share: 30 }, power: { ft: 120, kv: 115 },
    pipes: { ft: 0, kind: "gas" }, water: { ft: 3000 }, wetland: null });
  assert.equal(h.length, 4);
  assert.match(h[0], /high-risk flood zone \(AE\)/);
  assert.match(h[1], /slope up to 24%/);
  assert.match(h[2], /Power line 120 ft away \(115 kV\)/);
  assert.match(h[3], /Gas pipeline crosses the lot/);
  assert.deepEqual(F.lotHazards({ flood: { zones: ["X"], high: false, moderate: false }, terrain: { slope_max: 6 } }), []);
});

test("contour lines and steep ground are land layers from USGS elevation, with a relay", () => {
  assert.match(html, /contours: \{ label: "Contour lines"/);
  assert.match(html, /slope: \{ label: "Steep ground"/);
  assert.match(html, /Preset 5ft Contour Interval/);
  assert.match(html, /const order = \["sat", "slope", "flood", "water", "contours"\]/);
  assert.match(html, /lotCheckBtn\(a\.lat, a\.lng/);
  assert.match(html, /id="lotPanel"/);
});

test("zoning codes from the city and county maps added Dec 11 2026 get the right kind", () => {
  const c = F.classifyZone;
  const cases = [
    ["R-7.5(A)", "Single Family", "City of Dallas zoning", "sf"], ["MF-2(A)", "Multifamily", "City of Dallas zoning", "mf"],
    ["CR", "CR", "City of Dallas zoning", "com"], ["D(A)", "D(A)", "City of Dallas zoning", "mf"], ["IR", "IR", "City of Dallas zoning", "ind"], ["A-5", null, "City of Fort Worth zoning", "sf"],
    ["C", null, "City of Fort Worth zoning", "mf"], ["E", null, "City of Fort Worth zoning", "com"], ["K", null, "City of Fort Worth zoning", "ind"],
    ["SF-3-NP", "SF-3", "City of Austin zoning", "sf"], ["CS-MU-V-NP", "CS", "City of Austin zoning", "mix"], ["GR-CO", "GR", "City of Austin zoning", "com"],
    ["A", null, "City of St. Louis zoning", "sf"], ["C", null, "City of St. Louis zoning", "mf"], ["J", null, "City of St. Louis zoning", "ind"],
    ["D-3", null, "City of Indianapolis / Marion County zoning", "sf"], ["D-8", null, "City of Indianapolis / Marion County zoning", "mf"],
    ["C-4", null, "City of Indianapolis / Marion County zoning", "com"], ["R-8", null, "Baltimore City zoning", "mf"], ["R-3", null, "Baltimore City zoning", "sf"],
    ["R6A", null, "New York City zoning", "mf"], ["R3-2", null, "New York City zoning", "sf"], ["C4-4", null, "New York City zoning", "com"], ["M1-1", null, "New York City zoning", "ind"],
    ["RS-3", null, "City of Chicago zoning", "sf"], ["RT-4", null, "City of Chicago zoning", "mf"], ["B3-2", null, "City of Chicago zoning", "com"], ["DX-12", null, "City of Chicago zoning", "mix"],
    ["AR-1", "Apartment Residential", "City of Columbus zoning", "mf"], ["[Q]R3-1", "Multiple Family Residential", "City of Los Angeles zoning", "mf"],
    ["R1-1", null, "City of Los Angeles zoning", "sf"], ["RSA-5", "Residential", "City of Philadelphia zoning", "sf"], ["RSA-5", "Residential/Multi-Family/Residential Mixed-Use", "City of Philadelphia zoning", "sf"], ["RM-1", null, "City of Philadelphia zoning", "mf"], ["D5", null, "City of Indianapolis / Marion County zoning", "sf"], ["D8", null, "City of Indianapolis / Marion County zoning", "mf"], ["HU-RD2", "Historic Urban Two-Family Residential District", "City of New Orleans zoning", "mf"], ["RT-4", null, "City of Chicago zoning", "mf"], ["CMX-2", "Commercial/Mixed-Use", "City of Philadelphia zoning", "mix"],
    ["RTA-1", "Residential", "City of Philadelphia zoning", "mf"], ["R-100", null, "Gwinnett County zoning", "sf"], ["R-TH", null, "Gwinnett County zoning", "mf"],
    ["OI", null, "Gwinnett County zoning", "com"], ["RS-14 (Residential single-family)", null, "City of Conyers zoning", "sf"], ["TF-3", null, "City of Wichita zoning", "mf"],
    ["GC", null, "City of Wichita zoning", "com"], ["N1-A", "Neighborhood 1", "City of Charlotte zoning", "sf"], ["N2-B", "Neighborhood 2", "City of Charlotte zoning", "mf"],
    ["ML-2", "Manufacturing and Logistics 2", "City of Charlotte zoning", "ind"], ["RU-1", "Single-family residential", "Miami-Dade County zoning", "sf"],
    ["BU-2", "Special business district", "Miami-Dade County zoning", "com"], ["GR-1", "Rural Residential", "Pima County zoning", "sf"], ["CB-1", "Local Business", "Pima County zoning", "com"],
    ["R1D-L", "Residential Single-Unit Detached Low Density", "City of Pittsburgh zoning", "sf"], ["RM-M", "Residential Multi-Unit Moderate Density", "City of Pittsburgh zoning", "mf"],
    ["NR1", "Neighborhood Residential 1", "City of Seattle zoning", "sf"], ["LR2", "Lowrise 2", "City of Seattle zoning", "mf"],
  ];
  for (const [code, desc, src, want] of cases) assert.equal(c(code, desc, src), want, `${code} (${src})`);
});
