import type { Metadata } from "next";
import { ProsePage } from "@/components/marketing/prose-page";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage() {
  const email = publicEnv.NEXT_PUBLIC_CONTACT_EMAIL;
  return (
    <ProsePage
      eyebrow="Contact"
      title="Get in touch."
      lead="Questions, feedback or partnership ideas: we'd like to hear from you."
    >
      <section>
        <h2>Email</h2>
        {email ? (
          <p>
            Write to us at <a href={`mailto:${email}`}>{email}</a>. We read every message.
          </p>
        ) : (
          <p>Our contact inbox is being set up. It will be listed here before SwaDe opens to the public.</p>
        )}
      </section>
      <section>
        <h2>Service providers</h2>
        <p>
          SwaDe works anywhere in India for everyday home services. If you run a local service business, you can{" "}
          <a href="/providers/join">list your business</a> for free during the early phase. Customers see your business name,
          services and approximate distance, never your phone number.
        </p>
      </section>
    </ProsePage>
  );
}
