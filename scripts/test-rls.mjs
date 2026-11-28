#!/usr/bin/env node
/**
 * Row-Level Security integration test against the configured Supabase project.
 *
 *   npm run test:rls        (reads .env.local)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and
 * SUPABASE_SERVICE_ROLE_KEY. The service-role key is used ONLY to create and
 * delete two throwaway test users; every assertion runs as a normal signed-in
 * user through the anon key, so RLS applies.
 */
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anon || !service) {
  console.error("SKIPPED: set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(2);
}

const admin = createClient(url, service, { auth: { persistSession: false } });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

async function makeUser(label) {
  const email = `rls-test-${label}-${randomUUID().slice(0, 8)}@example.com`;
  const password = `T3st-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `RLS ${label}` },
  });
  if (error) throw new Error(`createUser ${label}: ${error.message}`);
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`signIn ${label}: ${signInError.message}`);
  return { id: data.user.id, client };
}

let a, b;
try {
  a = await makeUser("a");
  b = await makeUser("b");

  // Trigger created rows
  const { data: ownProfile } = await a.client.from("profiles").select("*").eq("id", a.id).maybeSingle();
  check("sign-up trigger creates profile with full_name from metadata", ownProfile?.full_name === "RLS a");
  const { data: ownPrefs } = await a.client.from("user_preferences").select("*").eq("user_id", a.id).maybeSingle();
  check("sign-up trigger creates preferences row", Boolean(ownPrefs));
  check("new users default to customer role", ownProfile?.role === "customer");

  // Cross-user reads
  const { data: otherProfile } = await a.client.from("profiles").select("*").eq("id", b.id);
  check("user A cannot read user B's profile", Array.isArray(otherProfile) && otherProfile.length === 0);
  const { data: allProfiles } = await a.client.from("profiles").select("id");
  check("user A sees only their own profile in a full scan", allProfiles?.length === 1 && allProfiles[0].id === a.id);
  const { data: otherPrefs } = await a.client.from("user_preferences").select("*").eq("user_id", b.id);
  check("user A cannot read user B's preferences", Array.isArray(otherPrefs) && otherPrefs.length === 0);

  // Cross-user writes
  await a.client.from("profiles").update({ full_name: "hacked" }).eq("id", b.id);
  const { data: bAfter } = await admin.from("profiles").select("full_name").eq("id", b.id).single();
  check("user A cannot update user B's profile", bAfter.full_name === "RLS b");

  // Own writes
  const { error: ownUpdateErr } = await a.client.from("profiles").update({ full_name: "Asha" }).eq("id", a.id);
  check("user can update own allowed fields", !ownUpdateErr, ownUpdateErr?.message);

  // Privilege escalation
  const { error: roleErr } = await a.client.from("profiles").update({ role: "admin" }).eq("id", a.id);
  const { data: aRole } = await admin.from("profiles").select("role").eq("id", a.id).single();
  check("user cannot change own role", Boolean(roleErr) && aRole.role === "customer", roleErr?.code);

  // Inserts / deletes
  const { error: insErr } = await a.client.from("profiles").insert({ id: randomUUID(), full_name: "x" });
  check("user cannot insert profiles", Boolean(insErr));
  await a.client.from("profiles").delete().eq("id", a.id);
  const { data: aStill } = await admin.from("profiles").select("id").eq("id", a.id).maybeSingle();
  check("user cannot delete their profile row directly", Boolean(aStill));

  // Coordinates require consent (DB constraint)
  const { error: coordErr } = await a.client
    .from("user_preferences")
    .update({ latitude: 18.52, longitude: 73.86, location_consented_at: null })
    .eq("user_id", a.id);
  check("coordinates without consent are rejected by the database", Boolean(coordErr), coordErr?.code);

  // Anonymous access
  const anonClient = createClient(url, anon, { auth: { persistSession: false } });
  const { data: anonRows } = await anonClient.from("profiles").select("id");
  check("anonymous users read no profiles", !anonRows || anonRows.length === 0);
} catch (e) {
  check("test setup", false, e instanceof Error ? e.message : String(e));
} finally {
  for (const u of [a, b]) if (u) await admin.auth.admin.deleteUser(u.id);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
