#!/usr/bin/env node
/**
 * Lists (and with --delete removes) leftovers from interrupted test runs:
 * providers named "... (test data)" and throwaway test accounts on @example.com
 * created by the test scripts (rls-test-*, e2e-*). Never touches anything else.
 *
 *   node --env-file=.env.local scripts/cleanup-test-data.mjs            # dry run
 *   node --env-file=.env.local scripts/cleanup-test-data.mjs --delete
 */
import { createClient } from "@supabase/supabase-js";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const doDelete = process.argv.includes("--delete");

const { data: providers, error: pErr } = await admin.from("providers").select("id, business_name").like("business_name", "%(test data)");
if (pErr) throw new Error(pErr.message);

const users = [];
for (let page = 1; page < 50; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw new Error(error.message);
  users.push(...data.users.filter((u) => /^(rls-test-|e2e-)[^@]*@example\.com$/.test(u.email ?? "")));
  if (data.users.length < 200) break;
}

console.log(`Test providers: ${providers.length}`);
for (const p of providers) console.log(`  ${p.id}  ${p.business_name}`);
console.log(`Test accounts: ${users.length}`);
for (const u of users) console.log(`  ${u.id}  ${u.email}`);

if (!doDelete) {
  console.log("\nDry run. Re-run with --delete to remove these.");
  process.exit(0);
}
let failed = 0;
if (providers.length) {
  const { error } = await admin.from("providers").delete().in("id", providers.map((p) => p.id));
  if (error) {
    failed++;
    console.log(`FAIL  delete providers: ${error.message}`);
  }
}
for (const u of users) {
  const { error } = await admin.auth.admin.deleteUser(u.id);
  if (error) {
    failed++;
    console.log(`FAIL  delete ${u.email}: ${error.message}`);
  }
}
console.log(failed ? `\n${failed} deletion(s) failed` : "\nCleaned up.");
process.exit(failed ? 1 : 0);
