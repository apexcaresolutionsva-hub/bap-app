// Run with: node --test tests/*.test.mjs
// Guards three bugs in adding a home to the pipeline:
//  - the map's "Add to my pipeline" threw away the map point, so the home never got a pin;
//  - a missing state silently became Texas (and a Texas contract);
//  - the add form had no State field at all, so every home typed in by hand was saved as Texas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function grab(name) {
  const start = html.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + "() not found");
  const end = html.indexOf("\n}\n", start) + 2;
  return html.slice(start, end);
}

test("the map add sends the pin only when the house number matched", () => {
  const addPayload = new Function(grab("addPayload") + "\nreturn addPayload;")();
  const a = { street: "204 McClendon St", city: "Oglethorpe", zip: "31068", county: "Macon", lat: 32.29, lng: -84.06 };
  assert.deepEqual(addPayload({ ...a, exact: true }, "GA"),
    { address: "204 McClendon St", city: "Oglethorpe", zip: "31068", state: "GA", county: "Macon", note: "Driving for dollars", lat: 32.29, lng: -84.06 });
  const near = addPayload({ ...a, exact: false }, "GA");
  assert.equal(near.lat, undefined, "a closest-match point must not become the home's pin");
  assert.equal(near.state, "GA");
});

test("stateCode never guesses", () => {
  const src = html.slice(html.indexOf("const US_STATES"), html.indexOf("function parsePhoton("));
  const stateCode = new Function(src + "\nreturn stateCode;")();
  assert.equal(stateCode("ga"), "GA");
  assert.equal(stateCode("Georgia"), "GA");
  assert.equal(stateCode(""), "");
  assert.equal(stateCode(undefined), "");
});

test("no add, address line or contract falls back to Texas", () => {
  assert.doesNotMatch(html, /state:\s*a\.state\s*\|\|\s*"TX"/);
  assert.doesNotMatch(html, /p\.state\s*\|\|\s*"TX"/);
  assert.doesNotMatch(html, /v\.state\s*\|\|\s*p\.state\s*\|\|\s*"TX"/);
  assert.doesNotMatch(html, /\(data\.state\s*\|\|\s*"TX"\)/);
  assert.match(grab("generateDocs"), /no state on file/);
});

test("the add form asks for the state and checks it before saving", () => {
  const form = grab("addPropertyForm");
  assert.match(form, /\["state", "State \*"\]/);
  assert.match(form, /if \(!p\.state\)/);
});

test("the add message doesn't name buttons that don't exist", () => {
  assert.doesNotMatch(html, /use Get value estimate, Skip trace or AI analysis there/);
});
