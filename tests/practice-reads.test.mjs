// Practice mode fakes every database call that isn't on its read list. A read left off the list answers { ok: true } instead of
// data, so in Dec 2026 a member in Practice mode saw every lead filter at 0 and locked (lead_facets_view), the lead types not
// match normal mode (lead_filters_supported), and no "Your counties" on Account (my_county_preview). Found recording Greg's video.
// Run: node --test tests/practice-reads.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const setSrc = html.slice(html.indexOf("const PRACTICE_READS"), html.indexOf("]);", html.indexOf("const PRACTICE_READS")) + 3);
const PRACTICE_READS = Function(setSrc + "return PRACTICE_READS;")();

// Calls practice mode deliberately simulates: they save, send, charge or change something, or (owner/admin, billing,
// calling and texting) are kept out of practice on purpose. A new sb.rpc call must go in one list or the other.
const SIMULATED = new Set(["set_my_goal", "accept_invite", "ai_call_consent_grant", "ai_call_consent_revoke", "ai_call_lead_status", "ai_call_list_plan", "ai_call_run_start", "ai_call_run_status", "ai_call_run_stop", "ai_calling_accept", "ai_calling_off",
  "my_ai_calling", "my_seller_form", "add_my_property", "add_to_pipeline", "admin_ambassador_mark_paid", "admin_ambassadors",
  "admin_employee_update", "admin_employees", "admin_join_word", "ambassador_offer", "approve_claim", "approve_deal", "attach_contract_file",
  "claim_listing", "code_entry", "connect_disconnect", "connect_my_connections", "connect_my_status", "connect_set_cap", "connect_spend_settings", "contact_point_set_wrong", "create_contract", "credit_check", "decide_mail_proposals", "dial_check", "dial_quote", "dial_session_state",
  "dial_terms_accept", "dial_wrapup", "employee_request_budget", "ensure_org", "esign_create", "esign_status", "import_list", "inbox_link",
  "inbox_rename", "inbox_reply", "inbox_set_mode", "invite_member", "is_bap_owner", "join_directory", "log_tab", "mail_autopilot_plan",
  "mail_letter_approve", "mail_queue", "mark_do_not_contact", "market_deal_summary", "market_list", "my_activations", "my_ambassador",
  "my_ambassador_payout", "my_billing", "my_employee", "my_outreach_status", "outreach_attest", "outreach_personal_ack", "outreach_revoke",
  "outreach_set_permissions", "pending_claims", "pending_deals", "post_deal", "publish_deal", "queue_text", "record_disclosure",
  "record_signup_source", "request_service_activation", "save_business", "save_buyer", "save_contact", "save_financial_model",
  "save_mail_autopilot", "save_my_a2p", "save_my_twilio", "save_offer", "save_rehab", "set_caller_id_use", "set_contract_status",
  "set_deal_status", "set_deal_targets", "set_land_buyer_alert", "set_my_reply_forwarding", "set_my_texting_live", "tap_call_log", "text_consent_grant",
  "text_consent_revoke", "lead_consent_set", "lead_consent_set_many", "lead_consent_revoke", "lead_consent_status", "update_lead", "use_contract_template", "watchdog_status"]);

test("the lead filters, address card and Your counties read real data in practice mode", () => {
  for (const fn of ["lead_facets", "lead_facets_view", "lead_kind_counts", "lead_filters_supported", "lead_at_address", "nearest_address",
    "my_county_preview", "my_mail_proposals"]) assert.ok(PRACTICE_READS.has(fn), fn + " must be a practice read");
});

test("nothing that saves, mails or changes a county watch is on the read list", () => {
  for (const fn of ["add_to_pipeline", "mail_queue", "save_mail_autopilot", "mail_autopilot_plan", "decide_mail_proposals", "queue_text", "dial_check"])
    assert.ok(!PRACTICE_READS.has(fn), fn + " must stay simulated");
  for (const fn of PRACTICE_READS) assert.ok(!SIMULATED.has(fn), fn + " is in both lists");
});

test("every database call in the app is sorted into the read list or the simulated list", () => {
  const used = new Set([...html.matchAll(/sb\.rpc\("([a-z_0-9]+)"/g)].map((m) => m[1]));
  const loose = [...used].filter((fn) => !PRACTICE_READS.has(fn) && !SIMULATED.has(fn));
  assert.deepEqual(loose, [], "new sb.rpc calls must be added to PRACTICE_READS (read-only, STABLE) or to SIMULATED in this test");
});

test("in practice mode the filter counts and counties come back as real data, writes are simulated", async () => {
  const i = html.indexOf("  sb.rpc = (fn, args, opts) => {");
  const wrapSrc = html.slice(i, html.indexOf("\n  };\n", i) + 5);
  const real = [];
  const realRpc = async (fn) => { real.push(fn);
    return fn === "lead_facets_view" ? { data: { kinds: { tax_sale: 12 }, flags: {}, total: 12 }, error: null }
      : fn === "my_county_preview" ? { data: [{ state: "VA", county: "Newport News", new_7d: 3, upcoming_sales: 1 }], error: null }
      : { data: null, error: null }; };
  const sb = {}; const toasts = [];
  Function("sb", "realRpc", "PRACTICE_READS", "practiceToast", wrapSrc)(sb, realRpc, PRACTICE_READS, (t) => toasts.push(t));
  const facets = await sb.rpc("lead_facets_view", {});
  assert.equal(facets.data.kinds.tax_sale, 12);               // before the fix: { ok: true }, so every box read 0 and locked
  const counties = await sb.rpc("my_county_preview");
  assert.ok(Array.isArray(counties.data));                   // before the fix: an object, so the Your counties panel threw
  const add = await sb.rpc("add_to_pipeline", { p_property: 1 });
  assert.equal(add.data.practice, true);
  assert.deepEqual(real, ["lead_facets_view", "my_county_preview"]);
  assert.equal(toasts.length, 1);
});
