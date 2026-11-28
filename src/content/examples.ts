import type { LucideIcon } from "lucide-react";
import { Car, Droplets, GraduationCap, PaintRoller, PartyPopper, Refrigerator, Truck } from "lucide-react";

/** Example tasks shown on the public site. Each one starts the real request flow. */
export interface ExampleTask {
  id: string;
  label: string;
  prompt: string;
  icon: LucideIcon;
}

export const EXAMPLE_TASKS: ExampleTask[] = [
  { id: "plumber", label: "Find a plumber", prompt: "Find a plumber to fix a leaking kitchen tap near me tomorrow morning.", icon: Droplets },
  { id: "painting", label: "Get three painting quotations", prompt: "Get me three quotations for painting my two-bedroom flat.", icon: PaintRoller },
  { id: "car", label: "Book a car service", prompt: "Book a general car service for my hatchback this weekend.", icon: Car },
  { id: "tutor", label: "Find a tutor", prompt: "Find a maths tutor for my Class 9 child, two evenings a week, near me.", icon: GraduationCap },
  { id: "pickup", label: "Arrange a pickup", prompt: "Collect my repaired laptop from the service centre and deliver it to my office.", icon: Truck },
  { id: "appliance", label: "Repair an appliance", prompt: "Find someone to repair my washing machine. It stopped draining. Budget under ₹1,500.", icon: Refrigerator },
  { id: "event", label: "Plan a small event", prompt: "Plan a small birthday party for 20 people at home next Saturday, budget ₹15,000.", icon: PartyPopper },
];

export const HERO_EXAMPLE = "Find a reliable AC repair service for tomorrow.";
