import type { Metadata } from "next";
import { ProsePage } from "@/components/marketing/prose-page";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <ProsePage
      eyebrow="Privacy"
      title="Privacy policy."
      notice="Draft: not yet in effect, pending legal review"
      lead="This draft describes how SwaDe intends to handle personal data. It will be reviewed against India's Digital Personal Data Protection Act, 2023 before SwaDe collects any personal data."
    >
      <section>
        <h2>What this website collects today</h2>
        <p>
          At this stage the public website has no accounts. A request you type is kept in your own browser tab (session
          storage) to show you a preview, and is not sent to our servers.
        </p>
      </section>
      <section>
        <h2>What we intend to collect once accounts open</h2>
        <ul>
          <li>Account details: name, email and optionally phone number.</li>
          <li>Task details you give us: descriptions, locations, dates, budgets, photos and documents.</li>
          <li>Records of approvals, bookings, quotations and payments made through SwaDe.</li>
          <li>Location only with your permission. You can always type an address instead.</li>
        </ul>
      </section>
      <section>
        <h2>How we intend to use and share it</h2>
        <ul>
          <li>To understand, plan and carry out the tasks you ask for.</li>
          <li>Task details are shared with a provider only when you select or approve that provider.</li>
          <li>
            To find providers near a place you name, SwaDe looks up the area and city on OpenStreetMap&apos;s place search
            (Nominatim). Only the place description is sent, with phone numbers, emails and house or flat numbers removed.
          </li>
          <li>SwaDe team members see only what they need to help with a task. Their access is logged.</li>
          <li>We won&apos;t sell personal data.</li>
        </ul>
      </section>
      <section>
        <h2>Your controls</h2>
        <p>
          You will be able to view your data, manage saved preferences, delete files and tasks, and delete your account.
        </p>
      </section>
    </ProsePage>
  );
}
