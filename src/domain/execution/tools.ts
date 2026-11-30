import type { ActionKind } from "@/domain/approvals/risk";
import { buildQuotationBrief } from "@/domain/plans/brief";
import { CAPABILITIES, type StepKind } from "@/domain/plans/capabilities";
import type { ExtractedRequirements } from "@/domain/ai/turn-schema";
import { buildComparison, coverageFor, rankProviders, type AreaRef, type DirectoryEntry, type ProviderMatch } from "@/domain/providers/matching";
import { SOURCE_LABELS } from "@/domain/providers/schemas";
import {
  availabilityLabel,
  chooseRadius,
  DEFAULT_MAX_RADIUS_KM,
  distanceLabel,
  rankNearby,
  type LatLng,
  type NearbyEntry,
} from "@/domain/geo/nearby";

/**
 * Tool registry (spec § 14). One tool per step kind that can run.
 *
 * `implemented: true` only for tools that genuinely work. External tools are
 * declared (so plans and audits can name them) but refuse to run until their
 * integration exists. A unit test enforces: capability "available" ⇔ tool implemented.
 *
 * Tools here are pure functions of the task's confirmed data, with no I/O.
 * External tools will get an async I/O adapter when they're built.
 */

export interface ToolContext {
  category: string | null;
  requirements: ExtractedRequirements;
  /** Listed providers for the task's category (provided by the executor for directory tools). */
  directory?: DirectoryEntry[];
  /** Active service areas (coverage messaging). */
  areas?: AreaRef[];
  /** Results of completed steps in the same plan, by step kind. */
  previous?: Partial<Record<StepKind, Record<string, unknown>>>;
  /** From the database catalog (service_categories). */
  categoryLabel?: string | null;
  /** Whether SwaDe is listing providers for this category. */
  categoryActive?: boolean;
  /** "Label: value" lines for the task's category-specific details. */
  detailLines?: string[];
  /** Proximity mode: the task's (rounded) service location and nearby results up to maxRadiusKm. */
  point?: LatLng | null;
  nearby?: NearbyEntry[];
  maxRadiusKm?: number;
  /** The approval's immutable scope (for tools gated by an approval). */
  approvalDetails?: Record<string, unknown> | null;
}

/**
 * The approved dispatch: exactly the providers and brief the user approved.
 * The executor persists the requests (src/server/quotes/dispatch.ts); the
 * database refuses any request not covered by the approval.
 */
function dispatchFromApproval(ctx: ToolContext): Record<string, unknown> {
  const d = ctx.approvalDetails ?? {};
  const providers = Array.isArray(d.providers) ? d.providers : [];
  if (providers.length === 0 || typeof d.brief !== "string") throw new Error("approval has no providers or brief");
  return { providers, brief: d.brief };
}

/**
 * The approved booking: exactly the quote, price and contact details the user
 * approved. The executor persists it (src/server/bookings/dispatch.ts); the
 * database refuses a booking that doesn't match the approval or the quote.
 */
function bookingFromApproval(ctx: ToolContext): Record<string, unknown> {
  const d = ctx.approvalDetails ?? {};
  const share = d.share && typeof d.share === "object" ? (d.share as Record<string, unknown>) : null;
  const provider = d.provider && typeof d.provider === "object" ? (d.provider as Record<string, unknown>) : null;
  if (typeof d.quotation_id !== "string" || !provider || typeof provider.id !== "string" || !share || typeof share.phone !== "string" || typeof share.address !== "string") {
    throw new Error("approval has no booking scope");
  }
  // The result is stored on the step: never copy contact details into it.
  return { quotationId: d.quotation_id, provider: { id: provider.id, name: String(provider.name ?? "") } };
}

/** Proximity search: widen until enough options, rank on several signals, report honest gaps. */
function searchNearby(ctx: ToolContext, label: string): Record<string, unknown> {
  const max = ctx.maxRadiusKm ?? DEFAULT_MAX_RADIUS_KM;
  const all = ctx.nearby ?? [];
  const radiusKm = chooseRadius(all, max);
  const matches = rankNearby(all, radiusKm);
  const now = matches.filter((m) => m.availability === "available_now").length;
  let note: string;
  let gap: "none" | "not_offered" | "none_nearby" = "none";
  if (matches.length === 0 && ctx.categoryActive === false) {
    gap = "not_offered";
    note = `SwaDe isn't listing providers for ${label} yet. You can ask SwaDe to look into it.`;
  } else if (matches.length === 0) {
    gap = "none_nearby";
    note =
      max < 50
        ? `No ${label} providers listed with SwaDe within ${radiusKm} km of your location. You can search wider or ask SwaDe to find providers.`
        : `No ${label} providers listed with SwaDe within ${radiusKm} km. You can ask SwaDe to find providers near you.`;
  } else {
    note = `Found ${matches.length} ${label} provider${matches.length === 1 ? "" : "s"} within ${radiusKm} km${now ? `, ${now} confirmed available now` : ""}. Ranked by availability, verification and distance.`;
  }
  return {
    mode: "nearby",
    searched: { category: ctx.category, radiusKm, maxRadiusKm: max },
    point: ctx.point,
    gap,
    note,
    canWiden: max < 50,
    matches,
  };
}

/** Search SwaDe's own provider directory (listed providers only). Never invents results. */
function searchProviders(ctx: ToolContext): Record<string, unknown> {
  const location = ctx.requirements.location ?? "";
  const areas = ctx.areas ?? [];
  const label = ctx.categoryLabel ?? "this service";
  if (!ctx.category) {
    return { matches: [], gap: "no_category", note: "SwaDe couldn't tell which service this is. Choose a service in the task details to search." };
  }
  if (ctx.point) return searchNearby(ctx, label);
  const matches = rankProviders(location, ctx.directory ?? []);
  const coverage = coverageFor(location, areas);
  let note: string;
  let gap: "none" | "not_offered" | "no_providers" | "location_unplaced" = "none";
  if (matches.length === 0 && ctx.categoryActive === false) {
    gap = "not_offered";
    note = `SwaDe isn't listing providers for ${label} yet. You can ask SwaDe to look into it.`;
  } else if (matches.length > 0) {
    note = `Found ${matches.length} provider${matches.length === 1 ? "" : "s"} listed with SwaDe for ${label} that serve${matches.length === 1 ? "s" : ""} your area.`;
  } else if (coverage) {
    gap = "no_providers";
    note = `No providers are listed with SwaDe for ${label} in ${location} yet. The directory is just starting. You can ask SwaDe to find providers, or search again later.`;
  } else {
    // Reached only when the place couldn't be found on the map (or the map lookup was unavailable).
    gap = "location_unplaced";
    note = `SwaDe couldn't find ${location ? `"${location}"` : "your location"} on the map. Add the area and city, pin it on the map, or share your location so SwaDe can search nearby.`;
  }
  return {
    searched: { category: ctx.category, location },
    coverage,
    gap,
    note,
    // Snapshot of listed, non-contact directory data at search time.
    matches: matches.map((m) => ({
      level: m.level,
      matchedArea: m.matchedArea,
      provider: m.provider,
    })),
  };
}

/** Line up the search results side by side. Only provider-stated facts; unknowns stay unknown. */
function compareOptions(ctx: ToolContext): Record<string, unknown> {
  const search = ctx.previous?.find_providers;
  if (search?.mode === "nearby") {
    const found = (search.matches ?? []) as NearbyEntry[];
    if (found.length === 0) return { rows: [], note: "There are no options to compare yet." };
    return {
      rows: found.map((p) => ({
        providerId: p.id,
        name: p.businessName,
        serves: distanceLabel(p),
        match: distanceLabel(p),
        offer: p.description ?? "Not stated",
        price: p.serviceDetails ? `Provider says: ${p.serviceDetails}` : "Not stated: ask for a quote",
        verification: p.verificationStatus === "submitted" ? "Verification submitted, not checked yet" : "Not verified yet",
        ratings: "No ratings yet",
        source: SOURCE_LABELS[p.source as keyof typeof SOURCE_LABELS] ?? "Source recorded by SwaDe",
        specialities: p.subcategories.length ? p.subcategories.join(", ") : "Not stated",
        hours: p.workingHours ? `Provider says: ${p.workingHours}` : "Not stated",
        experience: p.yearsInBusiness === null ? "Not stated" : `Provider says: ${p.yearsInBusiness} year${p.yearsInBusiness === 1 ? "" : "s"}`,
        languages: p.languages.length ? p.languages.join(", ") : "Not stated",
        availability: availabilityLabel(p),
        availabilityRaw: { availability: p.availability, availableUntil: p.availableUntil, availabilityConfirmedBy: p.availabilityConfirmedBy },
        approx: p.approxLat !== null && p.approxLng !== null ? { lat: p.approxLat, lng: p.approxLng } : null,
      })),
      note: "Distances are approximate. Availability is shown only when the provider confirmed it. SwaDe hasn't verified these providers yet.",
    };
  }
  const found = (search?.matches ?? []) as ProviderMatch[];
  if (found.length === 0) return { rows: [], note: "There are no options to compare yet." };
  return {
    rows: buildComparison(found, SOURCE_LABELS),
    note: "Ratings, verification and prices are shown only when known. SwaDe hasn't verified these providers yet.",
  };
}

export interface ToolDefinition {
  id: string;
  name: string;
  stepKind: StepKind;
  action: ActionKind | null;
  implemented: boolean;
  /** "internal": SwaDe's own data only; "external": contacts a third party. */
  scope: "internal" | "external";
  /** The executor must load the listed directory for the task's category. */
  needsDirectory?: boolean;
  /** A side effect the executor performs with the tool's output (server-side). */
  effect?: "dispatch_quote_requests" | "dispatch_booking";
  run?: (ctx: ToolContext) => Record<string, unknown>;
}

export const TOOLS: readonly ToolDefinition[] = [
  {
    id: "record_requirements",
    name: "Record confirmed requirements",
    stepKind: "confirm_requirements",
    action: "organize_information",
    implemented: true,
    scope: "internal",
    run: (ctx) => ({ requirements: ctx.requirements }),
  },
  {
    id: "prepare_brief",
    name: "Prepare quotation brief",
    stepKind: "prepare_brief",
    action: "prepare_quotation_request",
    implemented: true,
    scope: "internal",
    run: (ctx) => ({ brief: buildQuotationBrief(ctx.categoryLabel ?? null, ctx.requirements, ctx.detailLines ?? []) }),
  },
  {
    id: "safeguard_check",
    name: "Check safeguards for errands",
    stepKind: "check_support",
    action: "organize_information",
    implemented: true,
    scope: "internal",
    run: () => ({ note: "Valuable items need a named handover and photo confirmation at pickup and drop." }),
  },
  // Phase 7: search SwaDe's own directory (no one is contacted).
  {
    id: "search_providers",
    name: "Search SwaDe's provider directory",
    stepKind: "find_providers",
    action: "search",
    implemented: true,
    scope: "internal",
    needsDirectory: true,
    run: searchProviders,
  },
  {
    id: "compare_options",
    name: "Compare options",
    stepKind: "compare_options",
    action: "compare",
    implemented: true,
    scope: "internal",
    run: compareOptions,
  },
  // External tools: declared, not implemented. They refuse to run.
  // Phase 8: contacts providers, so it needs the user's approval (never auto-run).
  {
    id: "send_quotation_requests",
    name: "Send quotation requests",
    stepKind: "send_requests",
    action: "send_quotation_request",
    implemented: true,
    scope: "external",
    effect: "dispatch_quote_requests",
    run: dispatchFromApproval,
  },
  // Not run by the engine: replies come from providers (or are recorded by staff).
  { id: "collect_quotes", name: "Collect quotes", stepKind: "collect_quotes", action: null, implemented: false, scope: "external" },
  // Phase 9: asks the chosen provider to confirm a booking. High risk: always the user's approval first.
  {
    id: "book_provider",
    name: "Request a booking",
    stepKind: "book",
    action: "confirm_paid_booking",
    implemented: true,
    scope: "external",
    effect: "dispatch_booking",
    run: bookingFromApproval,
  },
  { id: "arrange_errand", name: "Arrange pickup", stepKind: "arrange", action: "purchase_commitment", implemented: false, scope: "external" },
  // Not run by the engine: they follow the booking (provider confirms / starts) and the customer's confirmation.
  { id: "track_job", name: "Track job", stepKind: "track", action: null, implemented: false, scope: "external" },
  { id: "confirm_completion", name: "Confirm completion", stepKind: "confirm_completion", action: null, implemented: false, scope: "internal" },
  { id: "collect_feedback", name: "Collect feedback", stepKind: "feedback", action: null, implemented: false, scope: "internal" },
  // Approval steps are not tools: they are resolved by the user's decision.
];

export function toolFor(kind: StepKind): ToolDefinition | null {
  return TOOLS.find((t) => t.stepKind === kind) ?? null;
}

/** Steps SwaDe runs automatically: available, implemented, internal, no approval needed. */
export function isAutoRunnable(kind: StepKind, requiresApproval: boolean): boolean {
  const tool = toolFor(kind);
  return Boolean(tool?.implemented && tool.scope === "internal" && !requiresApproval && CAPABILITIES[kind].availability === "available");
}
