import type { Metadata } from "next";
import { ProsePage } from "@/components/marketing/prose-page";

export const metadata: Metadata = { title: "Trust & safety" };

export default function TrustPage() {
  return (
    <ProsePage
      eyebrow="Trust & safety"
      title="Our commitments."
      lead="SwaDe acts for you in the real world, so it has to be careful with your money, your home and your information. These are the rules we build by."
    >
      <section>
        <h2>Approval before anything consequential</h2>
        <p>
          SwaDe asks for your explicit approval before it makes a payment, confirms a paid booking, commits you to a
          purchase or contract, cancels or changes a booking, shares sensitive information or submits anything
          official. Each approval states what it covers, the cost and when it expires. Vague replies never count as
          approval.
        </p>
      </section>
      <section>
        <h2>Honest status</h2>
        <p>
          A booking is shown as confirmed only when the provider has confirmed it. A payment is shown as complete only
          when the payment provider says so. A task is marked done only when completion has been verified by you, the
          provider or our team.
        </p>
      </section>
      <section>
        <h2>Who is doing the work</h2>
        <p>
          Every task shows whether it is being handled through a direct connection, by a SwaDe team member, or by you
          with our guidance. We never present work done by people as automated.
        </p>
      </section>
      <section>
        <h2>Real information only</h2>
        <ul>
          <li>We don&apos;t invent providers, prices, ratings, reviews or availability.</li>
          <li>Every option shows where its information came from.</li>
          <li>A provider is marked &ldquo;verified&rdquo; only after a real verification check has been completed.</li>
          <li>Only people who took part in a task can review it.</li>
        </ul>
      </section>
      <section>
        <h2>Your information</h2>
        <p>
          We collect only what a task needs, share details with a provider only when you&apos;ve chosen them, and give
          our team access only to what they need to help. You&apos;ll be able to view, export and delete your data from
          your account.
        </p>
      </section>
      <section>
        <h2>Provider safety</h2>
        <p>
          Providers get clear task requirements, fair cancellation terms and protection against fake or abusive
          requests. Contact details are shared only for confirmed work.
        </p>
      </section>
      <section>
        <h2>Emergencies</h2>
        <p>SwaDe is not an emergency service. If anyone is in danger, call 112.</p>
      </section>
    </ProsePage>
  );
}
