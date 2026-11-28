import type { Metadata } from "next";
import { ProsePage } from "@/components/marketing/prose-page";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <ProsePage
      eyebrow="Terms"
      title="Terms of service."
      notice="Draft: not yet in effect, pending legal review"
      lead="SwaDe is in early development and is not yet offering services. Full terms will be published, and you'll need to accept them, before you create an account."
    >
      <section>
        <h2>Principles the terms will reflect</h2>
        <ul>
          <li>SwaDe coordinates tasks. Services are performed by independent providers unless stated otherwise.</li>
          <li>Payments, paid bookings and commitments are made only with your explicit approval.</li>
          <li>We&apos;ll be clear about fees, cancellation policies and refunds before you approve anything.</li>
          <li>Requests for illegal, unsafe or abusive tasks will be refused.</li>
        </ul>
      </section>
    </ProsePage>
  );
}
