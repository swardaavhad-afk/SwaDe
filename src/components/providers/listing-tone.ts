import type { BadgeTone } from "@/components/ui/badge";

export const LISTING_TONE: Record<string, BadgeTone> = {
  pending: "amber",
  listed: "accent",
  unlisted: "neutral",
  rejected: "danger",
};
