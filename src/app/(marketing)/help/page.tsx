import type { Metadata } from "next";
import Link from "next/link";
import { ProsePage } from "@/components/marketing/prose-page";
import { FAQ } from "@/content/faq";

export const metadata: Metadata = { title: "Help" };

export default function HelpPage() {
  return (
    <ProsePage eyebrow="Help" title="How can we help?" lead="Answers to common questions about how SwaDe works.">
      {FAQ.map((f) => (
        <section key={f.q}>
          <h2>{f.q}</h2>
          <p>{f.a}</p>
        </section>
      ))}
      <section>
        <h2>Still stuck?</h2>
        <p>
          <Link href="/contact">Contact us</Link> and we&apos;ll get back to you.
        </p>
      </section>
    </ProsePage>
  );
}
