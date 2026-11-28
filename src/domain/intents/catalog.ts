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
  keywords: string[];
  /** Default intent when the user does not say "quote" / "arrange" etc. */
  defaultIntent: Intent;
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  { id: "ac_repair", label: "AC repair & service", keywords: ["ac", "a/c", "air conditioner", "aircon", "ac repair", "ac service"], defaultIntent: "find_and_book" },
  { id: "appliance_repair", label: "Appliance repair", keywords: ["fridge", "refrigerator", "washing machine", "microwave", "geyser", "water heater", "ro", "water purifier", "appliance", "tv repair", "chimney"], defaultIntent: "find_and_book" },
  { id: "plumbing", label: "Plumbing", keywords: ["plumber", "plumbing", "leak", "tap", "pipe", "drain", "toilet", "flush"], defaultIntent: "find_and_book" },
  { id: "electrical", label: "Electrical", keywords: ["electrician", "wiring", "switchboard", "fan install", "short circuit", "inverter"], defaultIntent: "find_and_book" },
  { id: "painting", label: "Painting", keywords: ["paint", "painter", "painting", "waterproofing"], defaultIntent: "get_quotations" },
  { id: "cleaning", label: "Cleaning", keywords: ["clean", "cleaning", "deep clean", "sofa cleaning", "bathroom cleaning", "maid"], defaultIntent: "find_and_book" },
  { id: "pest_control", label: "Pest control", keywords: ["pest", "termite", "cockroach", "bed bug", "rodent"], defaultIntent: "find_and_book" },
  { id: "carpentry", label: "Carpentry", keywords: ["carpenter", "carpentry", "furniture repair", "wardrobe", "door repair"], defaultIntent: "find_and_book" },
  { id: "car_service", label: "Car service", keywords: ["car service", "car wash", "car repair", "bike service", "two-wheeler", "garage", "mechanic"], defaultIntent: "find_and_book" },
  { id: "tutoring", label: "Tutoring", keywords: ["tutor", "tuition", "coaching", "teacher", "classes for"], defaultIntent: "find_and_book" },
  { id: "pickup_delivery", label: "Pickup & delivery", keywords: ["pickup", "pick up", "collect my", "deliver", "courier", "drop it", "parcel"], defaultIntent: "arrange_task" },
  { id: "moving", label: "Packers & movers", keywords: ["packers", "movers", "shifting", "relocat", "moving house"], defaultIntent: "get_quotations" },
  { id: "event_services", label: "Events", keywords: ["party", "birthday", "event", "anniversary", "caterer", "catering", "decorator", "get-together"], defaultIntent: "plan_event" },
];
