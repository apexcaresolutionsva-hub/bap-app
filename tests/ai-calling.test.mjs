// Run with: node --test tests/*.test.mjs
// Guards AI seller calls (needs bap-scraper migration 091): the member's opt-in always sends the attestation, the AI call
// button stays off when the server's check says no, and the public seller form never pre-ticks the consent boxes and
// shows the server's exact consent words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const seller = readFileSync(new URL("../seller/index.html", import.meta.url), "utf8");
const slice = (src, from, to) => {
  const a = src.indexOf(from); assert.ok(a >= 0, from + " not found");
  const b = src.indexOf(to, a); assert.ok(b > a, to + " not found");
  return src.slice(a, b);
};

test("opt-in saves only with the attestation box ticked, and sends it", () => {
  const f = slice(html, "function aiOptInForm(", "/* ---------- Record permission for many owners");
  assert.match(f, /if \(!attest\.checked\) \{ msg\.textContent = "Check the box to confirm\."; return; \}/);
  assert.match(f, /sb\.rpc\("ai_call_consent_grant", \{[^}]*p_attest: true/);
  assert.match(f, /agreed to AI voice calls from me at/);
  assert.match(f, /p_source: null, p_note: null, p_proof_path: null/);
  assert.doesNotMatch(f, /consent-proof|type: "file"|el\("select"|type: "date"/);   // BAP doesn't ask members for proof
});

test("the AI call button is disabled when the server's check fails, and asks before calling", () => {
  const f = slice(html, "function aiCallRow(", "function aiOptInForm(");
  assert.match(f, /if \(!ck\.ok\) \{ go\.disabled = true;/);
  assert.match(f, /if \(!confirm\("Have the AI assistant call /);
  assert.match(f, /functions\.invoke\("ai-call"/);
});

test("the lead screen only shows AI rows once migration 091 answers", () => {
  const f = slice(html, "async function aiLeadStatus(", "function aiCallRow(");
  assert.match(f, /if \(r\.error \|\| !Array\.isArray\(r\.data\)\) return null;/);
  assert.match(html, /if \(aiRow\) row\.append\(aiCallRow\(ph, aiRow,/);
});

test("seller form: consent boxes start unticked, use the server's words and are separate", () => {
  assert.match(seller, /el\("input", \{ type: "checkbox", id: "call_consent" \}\)/);
  assert.match(seller, /el\("input", \{ type: "checkbox", id: "sms_consent" \}\)/);
  assert.doesNotMatch(seller, /checked: ""|checked = true|\.checked=true/);
  assert.match(seller, /text: f\.call_text/);
  assert.match(seller, /text: f\.sms_text/);
  assert.match(seller, /consent_version: f\.consent_version/);
  assert.match(seller, /not required to get an offer/);
});
