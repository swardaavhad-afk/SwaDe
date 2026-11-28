#!/usr/bin/env node
/**
 * End-to-end auth journey in headless Chrome against a running SwaDe server.
 *
 *   npm run build && npm start            (or npm run dev)
 *   npm run test:e2e-auth                 (BASE_URL defaults to http://localhost:3000)
 *
 * Sends NO email: confirmation and magic-link tokens are generated with the
 * Supabase admin API (service-role key, test user only) and opened through
 * /auth/confirm, exactly as a user clicking the email link would.
 * The throwaway test user is deleted at the end.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { launch } from "./lib/cdp.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS_DIR; // optional: save screenshots per step
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !service) {
  console.error("SKIPPED: needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(2);
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const admin = createClient(url, service, { auth: { persistSession: false } });
const email = `e2e-${randomUUID().slice(0, 8)}@example.com`;
const password = `E2e-${randomUUID()}`;
let userId = null;
let failures = 0;

async function step(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : e}`);
    if (SHOTS) await page.screenshot(`${SHOTS}/FAIL-${name.replace(/\W+/g, "_")}.png`).catch(() => {});
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const shot = async (n) => SHOTS && page.screenshot(`${SHOTS}/${n}.png`);
async function signOut() {
  // On phones, Sign out lives in the slide-in menu.
  await page.waitFor(
    `document.querySelector('[aria-label="Open menu"]')?.offsetParent || [...document.querySelectorAll('button')].some(b => b.offsetParent && b.innerText.includes('Sign out'))`,
    { label: "workspace loaded" },
  );
  const menu = await page.eval(`Boolean(document.querySelector('[aria-label="Open menu"]')?.offsetParent)`);
  if (menu) await page.eval(`document.querySelector('[aria-label="Open menu"]').click()`);
  await page.waitFor(`[...document.querySelectorAll('button')].some(b => b.offsetParent && b.innerText.includes('Sign out'))`, {
    label: "account menu (Sign out) to load",
  });
  await page.click("Sign out");
  await page.waitFor(`location.pathname === '/'`, { label: "home after sign out" });
}

const page = await launch({ width: 390, height: 844 });

try {
  await step("public site offers accounts (header Sign in, /start Create account)", async () => {
    await page.goto(`${BASE}/`);
    expect((await page.text()).includes("Get started"), "homepage didn't render");
    await page.eval(
      `sessionStorage.setItem('swade:request-draft', JSON.stringify({text:'Find a plumber to fix a leaking tap near me tomorrow', source:'hero', savedAt: Date.now()}))`,
    );
    await page.goto(`${BASE}/start`);
    await page.waitFor(`document.body.innerText.includes('Create account')`, { label: "Create account button" });
    await shot("01-start");
  });

  await step("signed-out /app redirects to /signin", async () => {
    await page.goto(`${BASE}/app`);
    await page.waitFor(`location.pathname === '/signin'`, { label: "redirect to /signin" });
  });

  await step("sign-up form validates on the server (no email sent)", async () => {
    await page.goto(`${BASE}/signup?next=/app`);
    await page.fill("fullName", "");
    await page.fill("email", "not-an-email");
    await page.fill("password", "short");
    await page.click("Create account");
    await page.waitFor(`document.body.innerText.includes('Enter a valid email address')`, { label: "email error" });
    const t = await page.text();
    expect(t.includes("Use at least 8 characters"), "missing password error");
    expect(t.includes("Tell us your name"), "missing name error");
    await shot("02-signup-errors");
  });

  await step("email confirmation link (token hash) signs the user in and lands on onboarding", async () => {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "signup",
      email,
      password,
      options: { data: { full_name: "Test Asha" } },
    });
    if (error) throw new Error(`generateLink: ${error.message}`);
    userId = data.user.id;
    const { hashed_token, verification_type } = data.properties;
    await page.goto(`${BASE}/auth/confirm?token_hash=${hashed_token}&type=${verification_type}&next=${encodeURIComponent("/onboarding?next=/app")}`);
    await page.waitFor(`location.pathname === '/onboarding' && document.querySelector('[name=fullName]')`, { label: "onboarding form" });
    const name = await page.eval(`document.querySelector('[name=fullName]').value`);
    expect(name === "Test Asha", `name not prefilled from sign-up (got "${name}")`);
    await shot("03-onboarding");
  });

  await step("a used confirmation link is rejected", async () => {
    // Tokens are single-use: reuse must fail safely.
    const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const t = data.properties.hashed_token;
    const res1 = await fetch(`${BASE}/auth/confirm?token_hash=${t}&type=magiclink`, { redirect: "manual" });
    const res2 = await fetch(`${BASE}/auth/confirm?token_hash=${t}&type=magiclink`, { redirect: "manual" });
    expect(res1.headers.get("location")?.endsWith("/app"), `first use should succeed (got ${res1.headers.get("location")})`);
    expect(res2.headers.get("location")?.includes("/signin?error=link"), `reuse should fail (got ${res2.headers.get("location")})`);
  });

  await step("onboarding validates phone and saves profile", async () => {
    await page.fill("phone", "123");
    await page.click("Continue");
    await page.waitFor(`document.body.innerText.includes('Enter a 10-digit Indian mobile number')`, { label: "phone error" });
    await page.fill("fullName", "Test Asha");
    await page.fill("phone", "98765 43210");
    await page.fill("locationLabel", "Kothrud");
    await page.fill("city", "Pune");
    await page.click("Continue");
    await page.waitFor(`location.pathname === '/app' && document.body.innerText.includes('What do you need done, Test')`, {
      label: "/app greeting",
    });
    const { data } = await admin.from("profiles").select("phone, onboarded_at").eq("id", userId).single();
    expect(data.phone === "+919876543210", `phone stored as ${data.phone}`);
    expect(data.onboarded_at, "onboarded_at not set");
  });

  await step("/app keeps the request typed before sign-up in the composer", async () => {
    await page.waitFor(`document.querySelector('#new-task-request')?.value.includes('Find a plumber to fix a leaking tap')`, {
      label: "draft prefilled in composer",
    });
    await shot("04-app");
  });

  await step("settings: edit and save", async () => {
    await page.goto(`${BASE}/app/settings`);
    await page.waitFor(`document.querySelector('[name=city]')`, { label: "settings form" });
    expect((await page.eval(`document.querySelector('[name=city]').value`)) === "Pune", "city not prefilled");
    await page.fill("city", "Mumbai");
    await page.click("Save changes");
    await page.waitFor(`document.body.innerText.includes('Saved.')`, { label: "saved notice" });
    const { data } = await admin.from("user_preferences").select("city").eq("user_id", userId).single();
    expect(data.city === "Mumbai", `city stored as ${data.city}`);
    const { data: p } = await admin.from("profiles").select("onboarded_at").eq("id", userId).single();
    expect(p.onboarded_at, "onboarded_at lost");
    await shot("05-settings");
  });

  await step("onboarded user visiting /onboarding is sent to /app", async () => {
    await page.goto(`${BASE}/onboarding`);
    await page.waitFor(`location.pathname === '/app'`, { label: "redirect to /app" });
  });

  await step("sign out", async () => {
    await signOut();
    await page.goto(`${BASE}/app`);
    await page.waitFor(`location.pathname === '/signin'`, { label: "/app blocked after sign out" });
  });

  await step("wrong password shows a generic error", async () => {
    await page.goto(`${BASE}/signin`);
    await page.fill("email", email);
    await page.fill("password", "definitely-wrong");
    await page.click("Sign in");
    await page.waitFor(`document.body.innerText.includes("That email and password don't match")`, { label: "generic error" });
    await shot("06-signin-error");
  });

  await step("password sign-in returns to the requested page", async () => {
    await page.goto(`${BASE}/signin?next=${encodeURIComponent("/app/settings")}`);
    await page.fill("email", email);
    await page.fill("password", password);
    await page.click("Sign in");
    await page.waitFor(`location.pathname === '/app/settings' && document.querySelector('[name=city]')`, {
      label: "/app/settings rendered after sign-in",
    });
  });

  await step("open redirect attempt is neutralised", async () => {
    await signOut();
    await page.goto(`${BASE}/signin?next=${encodeURIComponent("https://evil.example")}`);
    await page.fill("email", email);
    await page.fill("password", password);
    await page.click("Sign in");
    await page.waitFor(`location.pathname === '/app'`, { label: "safe fallback to /app" });
    expect((await page.eval("location.host")) === new URL(BASE).host, "left the site!");
  });

  await step("magic link sign-in (token hash) works", async () => {
    await signOut();
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (error) throw new Error(error.message);
    await page.goto(`${BASE}/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=/app`);
    await page.waitFor(`location.pathname === '/app' && document.querySelector('#new-task-request')`, { label: "/app via magic link" });
  });

  await step("magic-link request form validates input (no email sent)", async () => {
    // Only exercises validation client→server; uses an invalid email so no mail is sent.
    await signOut();
    await page.goto(`${BASE}/signin`);
    await page.click("Email me a sign-in link instead");
    await page.fill("email", "bad@");
    await page.click("Email me a sign-in link");
    await page.waitFor(`document.body.innerText.includes('Enter a valid email address')`, { label: "validation" });
  });
} finally {
  await page.close();
  if (userId) await admin.auth.admin.deleteUser(userId);
}

console.log(failures ? `\n${failures} step(s) failed` : "\nAll auth journey steps passed");
process.exit(failures ? 1 : 0);
