#!/usr/bin/env node
/**
 * End-to-end provider discovery journey (Phase 7), three separate sessions:
 * a customer, a SwaDe staff member, and a provider registering themselves.
 *
 *   npm run build && npm start
 *   npm run test:e2e-providers          (BASE_URL defaults to http://localhost:3000)
 *
 * Test fixtures are clearly labelled "(test data)" and deleted afterwards.
 * No real providers are created or modified.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { launch } from "./lib/cdp.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS_DIR;
const WIDTH = Number(process.env.WIDTH ?? 390);
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("SKIPPED: needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(2);
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const users = [];
const providerIds = [];
const areaIds = [];
let failures = 0;
const pages = [];
const tag = randomUUID().slice(0, 6);
const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

async function makeUser(name, role) {
  const email = `e2e-prov-${randomUUID().slice(0, 8)}@example.com`;
  const password = `E2e-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  const update = { onboarded_at: new Date().toISOString(), ...(role ? { role } : {}) };
  const { error: upErr } = await admin.from("profiles").update(update).eq("id", data.user.id);
  if (upErr) throw new Error(upErr.message);
  return { id: data.user.id, email, password };
}

async function signIn(page, u) {
  await page.goto(`${BASE}/signin?next=/app`);
  await page.waitFor(`document.querySelector('form [name=email]')`);
  await page.fill("email", u.email);
  await page.fill("password", u.password);
  await page.eval(`document.querySelector('button[type=submit]').click()`);
  await page.waitFor(`location.pathname === '/app'`, { label: "signed in", timeout: 30000 });
}

async function step(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : e}`);
    if (SHOTS) for (const [i, p] of pages.entries()) await p.screenshot(`${SHOTS}/FAIL-${i}-${name.replace(/\W+/g, "_")}.png`).catch(() => {});
  }
}
const expect = (c, m) => {
  if (!c) throw new Error(m);
};

async function tick(page, name, value) {
  await page.eval(`(() => {
    const el = document.querySelector('input[name=${JSON.stringify(name)}][value=${JSON.stringify(value)}]');
    if (!el) throw new Error('no checkbox ${name}=${value}');
    if (!el.checked) el.click();
  })()`);
}

async function createTask(page, text) {
  await page.goto(`${BASE}/app`);
  await page.waitFor(`document.querySelector('#new-task-request')`);
  await page.eval(`(() => {
    const el = document.querySelector('#new-task-request');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, ${JSON.stringify(text)});
    el.closest('form').requestSubmit();
  })()`);
  await page.waitFor(`/\\/app\\/tasks\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "task page", timeout: 90000 /* creation + planning measured at ~37 s (backlog X.12) */ });
  return /\/app\/tasks\/([0-9a-f-]{36})/.exec(await page.path())[1];
}

// ------------------------------------------------------------- fixtures
const { data: area } = await admin.from("service_areas").select("id").eq("slug", "nashik-amrutdham").single();
const fixtureName = `E2E Test Plumbing ${tag} (test data)`;
const fixturePhone = phone();
const { data: fixture, error: fxErr } = await admin
  .from("providers")
  .insert({
    business_name: fixtureName,
    description: "Leak repairs (test data)",
    phone: fixturePhone,
    source: "operator_onboarding",
    source_note: "Automated test fixture, not a real provider",
    consent_at: new Date().toISOString(),
  })
  .select("id")
  .single();
if (fxErr) throw new Error(`fixture: ${fxErr.message}`);
providerIds.push(fixture.id);
await admin.from("provider_services").insert({ provider_id: fixture.id, category_id: "plumbing" });
await admin.from("provider_areas").insert({ provider_id: fixture.id, area_id: area.id });
await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", fixture.id);

const customer = await makeUser("Customer Test");
const staff = await makeUser("Staff Test", "admin");
const applicant = await makeUser("Applicant Test");
const cPage = await launch({ width: WIDTH, height: 844 });
pages.push(cPage);
let taskId;

try {
  await signIn(cPage, customer);

  await step("a plumbing request in Amrutdham is planned and searched automatically", async () => {
    taskId = await createTask(cPage, "Find a plumber to fix a leaking tap in Amrutdham tomorrow");
    await cPage.waitFor(`document.body.innerText.includes(${JSON.stringify(fixtureName)})`, { label: "listed provider in results", timeout: 30000 });
    const t = await cPage.text();
    expect(t.includes("Plan ready"), "task should be planned");
    expect(/Found \d+ Plumbing providers? within \d+ km/.test(t), "search note (by distance from the area center)");
    expect(t.includes("Serves Amrutdham"), "locality match label");
  });

  await step("comparison shows only provider-stated facts and honest unknowns", async () => {
    const t = await cPage.text();
    expect(t.includes("Not verified yet"), "verification must be honest");
    expect(t.includes("No ratings yet"), "no invented ratings");
    expect(t.includes("Not stated: ask for a quote"), "no invented prices");
    expect(t.includes("Added by the SwaDe team with the provider's consent"), "source attribution");
    if (SHOTS) await cPage.screenshot(`${SHOTS}/01-results.png`);
  });

  await step("provider contact details never reach the customer's page", async () => {
    const html = await cPage.eval("document.documentElement.outerHTML");
    expect(!html.includes(fixturePhone) && !html.includes(fixturePhone.slice(3)), "phone number leaked into the page");
    expect(!html.includes("Automated test fixture"), "source note leaked into the page");
  });

  await step("search and comparison ran through the audited execution engine", async () => {
    const { data: runs } = await admin.from("tool_runs").select("tool_id, outcome").eq("task_id", taskId).eq("outcome", "success");
    const ids = (runs ?? []).map((r) => r.tool_id);
    expect(ids.includes("search_providers") && ids.includes("compare_options"), JSON.stringify(ids));
  });

  await step("a place outside the listed areas is found on the map and searched by distance, honestly", async () => {
    // Kothrud is in Pune (OpenStreetMap). No test provider is listed there, so the result must say so.
    const kTask = await createTask(cPage, "Find a plumber in Kothrud, Pune tomorrow");
    await cPage.waitFor(`document.body.innerText.includes("No Plumbing providers listed with SwaDe within")`, { label: "honest nearby result", timeout: 60000 });
    const t = await cPage.text();
    expect(!/doesn't cover|pilot/i.test(t), "no pilot-area restriction in the reply");
    const { data } = await admin.from("tasks").select("service_lat, service_lng, location_source").eq("id", kTask).single();
    expect(data.location_source === "area" && Math.abs(data.service_lat - 18.5) < 0.1 && Math.abs(data.service_lng - 73.8) < 0.1, JSON.stringify(data));
  });

  await step("non-staff users can't open the team area", async () => {
    await cPage.goto(`${BASE}/ops/providers`);
    await cPage.waitFor(`document.body.innerText.includes("We couldn't find that page")`, { label: "404 for non-staff" });
    expect(!(await cPage.text()).includes(fixturePhone), "no data leaked");
  });

  // -------------------------------------------------------------- staff
  const sPage = await launch({ width: WIDTH, height: 844 });
  pages.push(sPage);
  await signIn(sPage, staff);
  const staffName = `E2E Staff Added ${tag} (test data)`;

  await step("staff must record the source of a provider record", async () => {
    await sPage.goto(`${BASE}/ops/providers/new`);
    await sPage.waitFor(`document.querySelector('form [name=businessName]')`, { label: "staff form" });
    await sPage.fill("businessName", staffName);
    await sPage.fill("phone", phone().slice(3));
    await tick(sPage, "categories", "plumbing");
    await sPage.fill("sourceNote", "");
    await sPage.eval(`document.querySelector('form [name=consent]').click()`);
    await sPage.click("Add provider for review");
    await sPage.waitFor(`document.body.innerText.includes('Describe how you got these details')`, { label: "source note required" });
  });

  await step("staff add a consented provider, who starts pending, then list them", async () => {
    await sPage.fill("businessName", staffName);
    await tick(sPage, "categories", "plumbing");
    await tick(sPage, "areaSlugs", "nashik-amrutdham");
    await sPage.fill("sourceNote", "E2E test: provider agreed in person to be listed (test data)");
    await sPage.click("Add provider for review");
    await sPage.waitFor(`/\\/ops\\/providers\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "provider page", timeout: 30000 });
    const id = /\/ops\/providers\/([0-9a-f-]{36})/.exec(await sPage.path())[1];
    providerIds.push(id);
    await sPage.waitFor(`document.body.innerText.includes("Source and consent")`, { label: "provider page content" });
    const t = await sPage.text();
    expect(t.includes("pending"), "starts pending");
    expect(/consent recorded/i.test(t), "consent recorded");
    if (SHOTS) await sPage.screenshot(`${SHOTS}/02-staff-review.png`);
    await sPage.click("List in searches");
    await sPage.waitFor(`document.body.innerText.includes('listing listed')`, { label: "listed event in history" });
    const { data } = await admin.from("providers").select("listing_status, created_by, source").eq("id", id).single();
    expect(data.listing_status === "listed" && data.created_by === staff.id && data.source === "operator_onboarding", JSON.stringify(data));
  });

  await step("'Search again' picks up newly listed providers", async () => {
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.body.innerText.includes('Search again')`);
    await cPage.click("Search again");
    // Re-runs the audited search + comparison (~17 s typical here): allow for latency spikes.
    await cPage.waitFor(`document.body.innerText.includes(${JSON.stringify(staffName)})`, { label: "new provider found", timeout: 60000 });
  });

  // --------------------------------------------------------- self-registration
  const aPage = await launch({ width: WIDTH, height: 844 });
  pages.push(aPage);
  await signIn(aPage, applicant);
  const selfName = `E2E Self Registered ${tag} (test data)`;

  await step("providers can register themselves and are reviewed before listing", async () => {
    await aPage.goto(`${BASE}/providers/join`);
    await aPage.waitFor(`document.querySelector('form [name=businessName]')`, { label: "join form" });
    await aPage.fill("businessName", selfName);
    await aPage.fill("phone", phone().slice(3));
    await tick(aPage, "categories", "plumbing");
    await tick(aPage, "areaSlugs", "nashik-amrutdham");
    await aPage.click("Register my business");
    await aPage.waitFor(`document.body.innerText.includes('agree to SwaDe listing') && document.body.innerText.includes('must agree')`, {
      label: "consent required",
    });
    await aPage.fill("businessName", selfName);
    await tick(aPage, "categories", "plumbing");
    await tick(aPage, "areaSlugs", "nashik-amrutdham");
    await aPage.eval(`document.querySelector('form [name=consent]').click()`);
    await aPage.click("Register my business");
    // Registration redirects to the provider dashboard, which shows the pending status.
    await aPage.waitFor(`location.pathname === '/providers' && document.body.innerText.includes('Under review')`, { label: "under review", timeout: 60000 });
    const { data } = await admin.from("providers").select("id, listing_status, source, owner_user_id").eq("owner_user_id", applicant.id).single();
    providerIds.push(data.id);
    expect(data.listing_status === "pending" && data.source === "self_registration", JSON.stringify(data));
  });

  await step("pending self-registrations don't appear in customer searches", async () => {
    await cPage.goto(`${BASE}/app/tasks/${taskId}`);
    await cPage.waitFor(`document.body.innerText.includes('Search again')`);
    await cPage.click("Search again");
    await cPage.waitFor(`document.body.innerText.includes(${JSON.stringify(staffName)})`, { timeout: 30000 });
    expect(!(await cPage.text()).includes(selfName), "pending provider must not be shown");
  });

  // ----------------------------------------------------- multi-category pilot
  const elecName = `E2E Electrician ${tag} (test data)`;
  let elecTask;

  await step("a service with no listed providers is reported honestly, with a request option", async () => {
    elecTask = await createTask(cPage, "Find an electrician to fix a short circuit in Amrutdham tomorrow");
    await cPage.waitFor(`document.body.innerText.includes('Ask SwaDe to find providers') || document.body.innerText.includes('Found ')`, {
      label: "electrical search result",
      timeout: 30000,
    });
    const t = await cPage.text();
    if (t.includes("Found ")) {
      // Real electricians may already be listed in this environment; then the gap flow can't be shown.
      console.log("      note: listed electricians exist; skipping the empty-directory assertions");
      return;
    }
    expect(/No Electrical providers listed with SwaDe within \d+ km/.test(t), "honest empty message");
    await cPage.click("Ask SwaDe to find providers");
    await cPage.waitFor(`document.body.innerText.includes("You've asked SwaDe to find providers")`, { label: "request recorded", timeout: 30000 });
    expect((await cPage.text()).includes("Nothing has been shared with anyone"), "honest note in the conversation");
    const { data } = await admin.from("service_demand").select("category_id, status, area_id").eq("task_id", elecTask).single();
    expect(data.category_id === "electrical" && data.status === "open" && data.area_id === area.id, JSON.stringify(data));
  });

  await step("staff see demand ranked by service and area", async () => {
    await sPage.goto(`${BASE}/ops/demand`);
    await sPage.waitFor(`document.body.innerText.includes('Electrical')`, { label: "electrical demand row" });
    expect((await sPage.text()).includes("Amrutdham, Nashik"), "area shown");
    expect(!(await sPage.text()).includes(customer.email), "no customer details on the demand page");
  });

  await step("staff onboard a consented electrician with a speciality and provider-stated hours", async () => {
    await sPage.goto(`${BASE}/ops/providers/new`);
    await sPage.waitFor(`document.querySelector('form [name=businessName]')`);
    await sPage.fill("businessName", elecName);
    await sPage.fill("phone", phone().slice(3));
    await tick(sPage, "categories", "electrical");
    await tick(sPage, "areaSlugs", "nashik-amrutdham");
    await sPage.waitFor(`document.body.innerText.includes('Electrical: specialities')`, { label: "electrical specialities shown" });
    await sPage.eval(`[...document.querySelectorAll('input[name=subcategoryIds]')].find(i => i.parentElement.innerText.includes('Wiring')).click()`);
    await sPage.fill("workingHours", "Mon-Sat 9am-7pm");
    await sPage.fill("yearsInBusiness", "8");
    await sPage.fill("languages", "Marathi, Hindi");
    await sPage.fill("sourceNote", "E2E test: agreed by phone to be listed (test data)");
    await sPage.eval(`document.querySelector('form [name=consent]').click()`);
    await sPage.click("Add provider for review");
    await sPage.waitFor(`/\\/ops\\/providers\\/[0-9a-f-]{36}/.test(location.pathname)`, { label: "saved", timeout: 30000 });
    providerIds.push(/\/ops\/providers\/([0-9a-f-]{36})/.exec(await sPage.path())[1]);
    await sPage.waitFor(`document.body.innerText.includes("Source and consent")`, { label: "provider page content" });
    expect((await sPage.text()).includes("Wiring"), "speciality recorded");
    await sPage.click("List in searches");
    await sPage.waitFor(`document.body.innerText.includes('listing listed')`);
  });

  await step("searching again finds the electrician, with provider-stated details labelled", async () => {
    await cPage.goto(`${BASE}/app/tasks/${elecTask}`);
    await cPage.waitFor(`document.body.innerText.includes('Search again')`);
    await cPage.click("Search again");
    await cPage.waitFor(`document.body.innerText.includes(${JSON.stringify(elecName)})`, { label: "electrician found", timeout: 30000 });
    const t = await cPage.text();
    expect(t.includes("Specialities: Wiring"), "speciality shown");
    expect(t.includes("Provider says: Mon-Sat 9am-7pm"), "hours labelled provider-stated");
    expect(t.includes("Provider says: 8 years"), "experience labelled provider-stated");
    expect(!t.includes(elecName) || !(await cPage.eval("document.documentElement.outerHTML")).includes("agreed by phone"), "source note leaked");
    if (SHOTS) await cPage.screenshot(`${SHOTS}/03-electrician.png`);
  });

  await step("category-specific fields come from the catalog and are validated on the server", async () => {
    const acTask = await createTask(cPage, "Get my AC serviced in Amrutdham tomorrow");
    await cPage.waitFor(`document.body.innerText.includes('Edit details')`, { label: "planned AC task", timeout: 30000 });
    await cPage.eval(`[...document.querySelectorAll('details')].find(d => d.innerText.includes('Edit details')).open = true`);
    await cPage.waitFor(`document.querySelector('select[name=detail_ac_type]')`, { label: "AC type field" });
    await cPage.fill("detail_ac_type", "Split");
    await cPage.fill("detail_units", "50");
    await cPage.click("Save changes");
    await cPage.waitFor(`document.body.innerText.includes('Enter a whole number from 1 to 20')`, { label: "units validation" });
    await cPage.eval(`[...document.querySelectorAll('details')].find(d => d.innerText.includes('Edit details')).open = true`);
    await cPage.fill("detail_ac_type", "Split");
    await cPage.fill("detail_units", "2");
    await cPage.click("Save changes");
    await cPage.waitFor(`document.body.innerText.includes('version 2')`, { label: "new plan version", timeout: 30000 });
    const { data } = await admin.from("tasks").select("category, category_details").eq("id", acTask).single();
    expect(data.category === "ac_repair" && data.category_details.ac_type === "Split" && data.category_details.units === 2, JSON.stringify(data));
  });

  await step("admins can add a new area without code", async () => {
    await sPage.goto(`${BASE}/ops/catalog`);
    await sPage.waitFor(`document.querySelector('input[name=locality]')`, { label: "add area form" });
    const locality = `E2E Area ${tag}`;
    await sPage.fill("locality", locality);
    await sPage.click("Add area");
    await sPage.waitFor(`document.body.innerText.includes(${JSON.stringify(locality)})`, { label: "area listed", timeout: 30000 });
    const { data } = await admin.from("service_areas").select("id, city, state").eq("locality", locality).single();
    areaIds.push(data.id);
    expect(data.city === "Nashik" && data.state === "Maharashtra", JSON.stringify(data));
  });

  // ------------------------------------------------- live nearby discovery
  const nearName = `E2E Nearby Plumbing ${tag} (test data)`;
  const { data: nearFx, error: nearErr } = await admin
    .from("providers")
    .insert({
      business_name: nearName,
      phone: phone(),
      source: "operator_onboarding",
      source_note: "Automated test fixture, not a real provider",
      consent_at: new Date().toISOString(),
      base_lat: 20.0339, // ~1.1 km NNE of the test location
      base_lng: 73.8229,
      service_radius_km: 10,
    })
    .select("id")
    .single();
  if (nearErr) throw new Error(`nearby fixture: ${nearErr.message}`);
  providerIds.push(nearFx.id);
  await admin.from("provider_services").insert({ provider_id: nearFx.id, category_id: "plumbing" });
  await admin.from("provider_areas").insert({ provider_id: nearFx.id, area_id: area.id });
  await admin.from("providers").update({ listing_status: "listed", listed_at: new Date().toISOString() }).eq("id", nearFx.id);

  const origin = new URL(BASE).origin;
  let nearTask;
  await step("device location (with permission) finds nearby providers with approximate distance", async () => {
    await cPage.send("Browser.grantPermissions", { origin, permissions: ["geolocation"] });
    await cPage.send("Emulation.setGeolocationOverride", { latitude: 20.024012, longitude: 73.820688, accuracy: 30 });
    nearTask = await createTask(cPage, "Find a plumber to fix a leaking pipe in Amrutdham tomorrow");
    await cPage.waitFor(`document.body.innerText.includes("Plan ready")`, { label: "planned", timeout: 30000 });
    // The written place already gave the task an approximate point; the device location replaces it.
    await cPage.click("Use my current location again");
    await cPage.waitFor(`document.querySelector('[data-testid=location-set]')?.innerText.includes('Your device location')`, { label: "location saved", timeout: 30000 });
    await cPage.waitFor(`document.body.innerText.includes(${JSON.stringify(nearName)}) && document.body.innerText.includes("km away")`, {
      label: "nearby result",
      timeout: 30000,
    });
    const t = await cPage.text();
    expect(/Found \d+ Plumbing providers? within \d+ km/.test(t), "nearby note with radius");
    expect(t.includes("About 1.1 km away"), "rounded distance");
    expect(t.includes("Serves this area: availability not confirmed"), "honest availability without confirmation");
    const { data } = await admin.from("tasks").select("service_lat, service_lng, location_source").eq("id", nearTask).single();
    expect(Number(data.service_lat) === 20.024 && Number(data.service_lng) === 73.821 && data.location_source === "device", JSON.stringify(data));
  });

  await step("the map shows the search area; provider positions are only approximate", async () => {
    await cPage.waitFor(`document.querySelector('.leaflet-container') && document.querySelectorAll('path.leaflet-interactive').length >= 2`, {
      label: "map with markers",
      timeout: 20000,
    });
    const html = await cPage.eval("document.documentElement.innerHTML");
    expect(!html.includes("20.0339") && !html.includes("73.8229"), "exact provider coordinates must not reach the page");
    if (SHOTS) await cPage.screenshot(`${SHOTS}/nearby-${WIDTH}.png`);
  });

  await step("'Available now' appears only with a live confirmation, and disappears when it expires", async () => {
    await admin
      .from("providers")
      .update({ available_until: new Date(Date.now() + 2 * 3600_000).toISOString(), availability_confirmed_by: "provider" })
      .eq("id", nearFx.id);
    await cPage.click("Search again");
    await cPage.waitFor(`document.body.innerText.includes("Available now until")`, { label: "available now badge", timeout: 30000 });
    expect((await cPage.text()).includes("confirmed by the provider"), "who confirmed");
    await admin
      .from("providers")
      .update({ available_until: new Date(Date.now() - 60_000).toISOString(), availability_confirmed_by: "provider" })
      .eq("id", nearFx.id);
    // Without searching again: the stored result must not keep claiming "now".
    await cPage.goto(`${BASE}/app/tasks/${nearTask}`);
    await cPage.waitFor(`document.body.innerText.includes(${JSON.stringify(nearName)})`, { label: "results after reload" });
    expect(!(await cPage.text()).includes("Available now until"), "expired confirmation shown as live");
  });

  await step("staff can record a phone-confirmed availability window", async () => {
    await sPage.goto(`${BASE}/ops/providers/${nearFx.id}`);
    await sPage.waitFor(`document.querySelector('[data-testid=availability-status]')`, { label: "availability controls" });
    await sPage.click("Confirmed: 1 h");
    await sPage.waitFor(`document.querySelector('[data-testid=availability-status]').innerText.includes("available now until")`, {
      label: "availability set",
      timeout: 30000,
    });
    const { data } = await admin.from("providers").select("available_until, availability_confirmed_by").eq("id", nearFx.id).single();
    expect(data.availability_confirmed_by === "staff" && new Date(data.available_until) > new Date(), JSON.stringify(data));
    const { data: ev } = await admin.from("provider_events").select("type").eq("provider_id", nearFx.id).eq("type", "availability_confirmed");
    expect(ev?.length === 1, "availability change is logged");
  });

  await step("no provider nearby: honest message, wider search, then a request option", async () => {
    const pestTask = await createTask(cPage, "Need pest control for cockroaches in my flat in Amrutdham this weekend");
    await cPage.waitFor(`document.body.innerText.includes("Plan ready")`, { label: "planned", timeout: 30000 });
    await cPage.click("Use my current location");
    await cPage.waitFor(`document.body.innerText.includes("Search wider (up to 50 km)") || document.body.innerText.includes("Found ")`, {
      label: "pest control nearby result",
      timeout: 30000,
    });
    if ((await cPage.text()).includes("Found ")) {
      console.log("      note: listed pest control providers exist nearby; skipping the empty-area assertions");
      return;
    }
    expect((await cPage.text()).includes("within 25 km of your location"), "radius stated");
    await cPage.click("Search wider (up to 50 km)");
    await cPage.waitFor(`document.body.innerText.includes("within 50 km")`, { label: "wider search", timeout: 30000 });
    const t = await cPage.text();
    expect(!t.includes("Search wider (up to 50 km)"), "no further widening offered");
    expect(t.includes("Ask SwaDe to find providers"), "acquisition request offered");
    const { data } = await admin.from("tasks").select("search_radius_km").eq("id", pestTask).single();
    expect(Number(data.search_radius_km) === 50, JSON.stringify(data));
  });

  await step("denied location permission falls back to an area, honestly", async () => {
    await cPage.send("Browser.setPermission", { origin, permission: { name: "geolocation" }, setting: "denied" });
    await cPage.goto(`${BASE}/app/tasks/${nearTask}`);
    await cPage.waitFor(`document.body.innerText.includes("Use my current location again")`, { label: "picker" });
    await cPage.click("Use my current location again");
    await cPage.waitFor(`document.body.innerText.includes("Location permission was not given")`, { label: "denied message", timeout: 20000 });
    await cPage.eval(
      `(() => { const s = document.querySelector('#loc-area'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'nashik-amrutdham'); })()`,
    );
    await cPage.click("Use area");
    await cPage.waitFor(`document.body.innerText.includes("The center of the area or place you chose")`, { label: "area fallback", timeout: 30000 });
    const { data } = await admin.from("tasks").select("location_source").eq("id", nearTask).single();
    expect(data.location_source === "area", JSON.stringify(data));
  });
} finally {
  for (const p of pages) await p.close().catch(() => {});
  if (providerIds.length) await admin.from("providers").delete().in("id", providerIds);
  // Also any business a test account created through the UI, even if its step failed before recording the id.
  if (users.length) await admin.from("providers").delete().in("owner_user_id", users);
  if (areaIds.length) await admin.from("service_areas").delete().in("id", areaIds);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) {
      failures++;
      console.log(`FAIL  cleanup: delete test user\n      ${error.message}`);
    }
  }
}

console.log(failures ? `\n${failures} step(s) failed` : "\nAll provider discovery steps passed");
process.exit(failures ? 1 : 0);
