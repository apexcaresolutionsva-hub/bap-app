// Run with: node --test tests/*.test.mjs
// Dec 2026: people who signed up but never clicked the confirmation link got "Email not confirmed" with no way
// to get a new email. The sign-in screen now shows a Resend confirmation email button for that case and after sign-up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("the sign-in form has a hidden resend button", () => {
  assert.match(html, /<p class="note hidden" id="authResendRow"><button class="link" id="authResend" type="button">Resend confirmation email<\/button><\/p>/);
});

test("notConfirmed spots Supabase's unconfirmed-email error and nothing else", () => {
  const line = html.split("\n").find((l) => l.startsWith("const notConfirmed"));
  const notConfirmed = new Function(line.replace("const notConfirmed =", "return"))();
  assert.equal(notConfirmed({ code: "email_not_confirmed", message: "Email not confirmed" }), true);
  assert.equal(notConfirmed({ message: "Email not confirmed" }), true);
  assert.equal(notConfirmed({ code: "invalid_credentials", message: "Invalid login credentials" }), false);
  assert.equal(notConfirmed(null), false);
});

test("the resend button asks Supabase for a new sign-up email for the typed address", () => {
  const a = html.indexOf('$("authResend").onclick'); assert.ok(a > 0);
  const body = html.slice(a, html.indexOf("\n};", a));
  assert.match(body, /sb\.auth\.resend\(\{ type: "signup", email/);
  assert.match(html, /notConfirmed\(res\.error\)\) \{[^\n]*showResend\(true\)/);
});
