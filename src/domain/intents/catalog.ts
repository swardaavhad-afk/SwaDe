/**
 * Intent and service-category catalog.
 *
 * "Intent" is what the user wants done (find & book, get quotations, arrange).
 * "Service category" is the domain (AC repair, painting, tutoring...).
 * Keeping them separate lets one workflow (e.g. quotations) serve many categories.
 */

export const INTENTS = [
  "find_and_book",
  "get_quotations",
  "arrange_task",
  "plan_event",
  "shopping_assistance",
  "travel_assistance",
  "document_assistance",
  "general_research",
  "unsupported",
] as const;
export type Intent = (typeof INTENTS)[number];

export const INTENT_LABELS: Record<Intent, string> = {
  find_and_book: "Find and book a service",
  get_quotations: "Get quotations",
  arrange_task: "Arrange a pickup or errand",
  plan_event: "Plan an event",
  shopping_assistance: "Shopping help",
  travel_assistance: "Travel help",
  document_assistance: "Document help",
  general_research: "Research",
  unsupported: "Not supported yet",
};

/** Fields a workflow needs before SwaDe can start looking. */
export type RequiredField = "location" | "timing" | "scope" | "pickup_address" | "drop_address" | "budget";

export const FIELD_LABELS: Record<RequiredField, string> = {
  location: "Where the service is needed",
  timing: "When you need it",
  scope: "What exactly needs doing (size, problem, photos)",
  pickup_address: "Pickup address",
  drop_address: "Delivery address",
  budget: "Your budget, if you have one",
};

export const INTENT_REQUIREMENTS: Record<Intent, RequiredField[]> = {
  find_and_book: ["location", "timing"],
  get_quotations: ["location", "scope"],
  arrange_task: ["pickup_address", "drop_address", "timing"],
  plan_event: ["location", "timing", "scope", "budget"],
  shopping_assistance: ["scope"],
  travel_assistance: ["timing", "scope"],
  document_assistance: ["scope"],
  general_research: [],
  unsupported: [],
};

export interface ServiceCategory {
  id: string;
  label: string;
  /** One of the pilot directory categories (active in service_categories). */
  directory: boolean;
  keywords: string[];
  /** Default intent when the user does not say "quote" / "arrange" etc. */
  defaultIntent: Intent;
}

/**
 * Classification config for the rule-based reader (runs in the browser) and
 * the AI prompt. The DATABASE (service_categories) is the source of truth for
 * the directory: labels, active flags, subcategories and request fields. A
 * parity test keeps ids and labels here identical to the migration seed.
 *
 * `directory: true` = the 12 pilot categories providers can list under.
 */
export const SERVICE_CATEGORIES: ServiceCategory[] = [
  { id: "plumbing", label: "Plumbing", directory: true, keywords: ["plumber", "plumbing", "leak", "tap", "pipe", "drain", "toilet", "flush", "water tank"], defaultIntent: "find_and_book" },
  { id: "electrical", label: "Electrical", directory: true, keywords: ["electrician", "electrical", "wiring", "switchboard", "fan install", "short circuit", "inverter", "mcb"], defaultIntent: "find_and_book" },
  { id: "ac_repair", label: "AC servicing and repair", directory: true, keywords: ["ac", "a/c", "air conditioner", "aircon", "ac repair", "ac service", "ac gas"], defaultIntent: "find_and_book" },
  { id: "appliance_repair", label: "Appliance repair", directory: true, keywords: ["fridge", "refrigerator", "washing machine", "microwave", "geyser", "water heater", "appliance", "tv repair", "chimney"], defaultIntent: "find_and_book" },
  { id: "carpentry", label: "Carpentry", directory: true, keywords: ["carpenter", "carpentry", "furniture repair", "wardrobe", "door repair", "modular kitchen"], defaultIntent: "find_and_book" },
  { id: "painting", label: "Painting", directory: true, keywords: ["paint", "painter", "painting", "waterproofing"], defaultIntent: "get_quotations" },
  { id: "cleaning", label: "Home cleaning", directory: true, keywords: ["clean", "cleaning", "deep clean", "sofa cleaning", "bathroom cleaning", "kitchen cleaning"], defaultIntent: "find_and_book" },
  { id: "pest_control", label: "Pest control", directory: true, keywords: ["pest", "termite", "cockroach", "bed bug", "rodent", "mosquito"], defaultIntent: "find_and_book" },
  { id: "ro_service", label: "RO and water purifier servicing", directory: true, keywords: ["ro", "water purifier", "purifier", "aquaguard", "ro service", "ro filter"], defaultIntent: "find_and_book" },
  { id: "cctv", label: "CCTV installation and maintenance", directory: true, keywords: ["cctv", "security camera", "camera installation", "dvr", "nvr"], defaultIntent: "find_and_book" },
  { id: "moving", label: "Movers and packers", directory: true, keywords: ["packers", "movers", "shifting", "relocat", "moving house"], defaultIntent: "get_quotations" },
  { id: "gardening", label: "Gardening and related home services", directory: true, keywords: ["garden", "gardener", "gardening", "lawn", "landscaping", "plant care"], defaultIntent: "find_and_book" },
  // Not in the pilot directory (inactive in the DB), kept so these requests are still understood and logged as demand.
  { id: "car_service", label: "Car service", directory: false, keywords: ["car service", "car wash", "car repair", "bike service", "two-wheeler", "garage", "mechanic"], defaultIntent: "find_and_book" },
  { id: "tutoring", label: "Tutoring", directory: false, keywords: ["tutor", "tuition", "coaching", "teacher", "classes for"], defaultIntent: "find_and_book" },
  { id: "pickup_delivery", label: "Pickup & delivery", directory: false, keywords: ["pickup", "pick up", "collect my", "deliver", "courier", "drop it", "parcel"], defaultIntent: "arrange_task" },
  { id: "event_services", label: "Events", directory: false, keywords: ["party", "birthday", "event", "anniversary", "caterer", "catering", "decorator", "get-together"], defaultIntent: "plan_event" },
];
