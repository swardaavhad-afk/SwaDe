import type { Metadata } from "next";
import Link from "next/link";
import { ProsePage } from "@/components/marketing/prose-page";

export const metadata: Metadata = { title: "Careers" };

export default function CareersPage() {
  return (
    <ProsePage
      eyebrow="Careers"
      title="Not hiring just yet."
      lead="SwaDe is at a very early stage. We'll post open roles here when we start hiring."
    >
      <section>
        <p>
          In the meantime, if you care about making everyday services in India more reliable and honest, we&apos;d be
          glad to hear from you through our <Link href="/contact">contact page</Link>.
        </p>
      </section>
    </ProsePage>
  );
}
