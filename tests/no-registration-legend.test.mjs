import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("the '* needs registration' legend only shows when some state is flagged for registration", () => {
  const i = html.indexOf('"* needs registration"');
  assert.ok(i > 0);
  const line = html.slice(html.lastIndexOf("\n", i), html.indexOf("\n", i));
  assert.match(line, /rows\.some\(\(x\) => x\.registration\) \? el\("span", \{ class: "sub", text: "\* needs registration" \}\) : null/);
  assert.equal(html.split('"* needs registration"').length, 2);   // no other unconditional copy
});
