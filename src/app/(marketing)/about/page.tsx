import type { Metadata } from "next";
import { ProsePage } from "@/components/marketing/prose-page";

export const metadata: Metadata = { title: "About" };

export default function AboutPage() {
  return (
    <ProsePage
      eyebrow="About"
      title="Getting everyday things done, properly."
      lead="SwaDe turns a request in your own words into a coordinated task: understood, planned, compared, approved by you, and seen through to the end."
    >
      <section>
        <h2>Why SwaDe</h2>
        <p>
          Getting a simple thing done, like a repair, a set of quotes or a pickup, often means searching many websites,
          explaining yourself again and again, comparing messages by hand and chasing replies. SwaDe takes on that
          coordination so you can focus on the decision that matters.
        </p>
      </section>
      <section>
        <h2>How we work</h2>
        <ul>
          <li>We say clearly what is automated, what is done by our team and what we can&apos;t do yet.</li>
          <li>Nothing that costs money or commits you happens without your explicit approval.</li>
          <li>We never invent providers, ratings, availability or prices.</li>
          <li>We start with a few everyday tasks in India and grow only as each one works reliably.</li>
        </ul>
      </section>
      <section>
        <h2>Where we are</h2>
        <p>
          SwaDe is in early development. We&apos;ll share more about the team and our launch areas as we get closer to
          opening.
        </p>
      </section>
    </ProsePage>
  );
}
