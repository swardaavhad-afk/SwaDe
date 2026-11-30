import {
  ArrowRight,
  BadgeCheck,
  Check,
  Compass,
  Eye,
  Hand,
  ListChecks,
  Lock,
  MapPin,
  MessageSquareText,
  Route,
  Scale,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { RequestComposer } from "@/components/request/request-composer";
import { StartWithPrompt } from "@/components/request/start-with-prompt";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Container, Eyebrow, SectionHeading } from "@/components/ui/container";
import { EXAMPLE_TASKS, HERO_EXAMPLE } from "@/content/examples";
import { SERVICE_CATEGORIES } from "@/domain/intents/catalog";
import { FAQ } from "@/content/faq";

export default function HomePage() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <Examples />
      <UseCases />
      <Trust />
      <ExecutionModes />
      <Supported />
      <Faq />
      <FinalCta />
    </>
  );
}

/* ------------------------------------------------------------------ Hero */

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      {/* Single soft wash — restrained, no purple, no glass. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-40 h-[38rem] bg-[radial-gradient(60%_50%_at_50%_0%,rgb(15_94_82/0.10),transparent_70%)]"
      />
      <Container className="relative pt-16 pb-20 sm:pt-24 sm:pb-28">
        <div className="mx-auto max-w-3xl text-center">
          <Badge tone="accent" className="mb-6">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            Early access · India
          </Badge>
          <p className="text-sm font-semibold tracking-[0.18em] text-ink-subtle uppercase">SwaDe</p>
          <h1
            id="hero-title"
            className="mt-4 font-display text-[2.9rem] leading-[0.98] tracking-[-0.015em] text-balance text-ink sm:text-7xl"
          >
            Tell us what you need. <em className="text-accent">We&apos;ll make it happen.</em>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-pretty text-ink-muted sm:text-xl">
            From finding the right service to coordinating the entire task, SwaDe helps turn everyday requests into
            real outcomes.
          </p>
        </div>

        <div className="mx-auto mt-10 max-w-2xl">
          <RequestComposer placeholder={HERO_EXAMPLE} defaultValue={HERO_EXAMPLE} showExamples source="hero" />
        </div>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/start" className={buttonClasses("primary", "lg")}>
            Get started
            <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Link href="#how-it-works" className={buttonClasses("secondary", "lg")}>
            See how it works
          </Link>
        </div>
      </Container>
    </section>
  );
}

/* ---------------------------------------------------------- How it works */

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: MessageSquareText,
    title: "Describe the outcome",
    body: "Say what you need in your own words. SwaDe asks only for the details that are missing.",
  },
  {
    icon: Route,
    title: "SwaDe plans the work",
    body: "Your request becomes a clear plan: what needs to happen, in what order, and who can do it.",
  },
  {
    icon: Scale,
    title: "You compare and approve",
    body: "See your options side by side, with sources. Nothing that costs money or commits you happens until you approve.",
  },
  {
    icon: ListChecks,
    title: "We coordinate and track",
    body: "SwaDe follows up, keeps you updated and confirms when the task is actually done.",
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 border-t border-line bg-surface">
      <Container className="py-20 sm:py-28">
        <SectionHeading
          id="how-title"
          eyebrow="How SwaDe works"
          title="One request. Every step handled."
          lead="No searching dozens of websites, repeating yourself to five providers, or chasing replies."
        />
        <ol className="mt-14 grid gap-px overflow-hidden rounded-[var(--radius-card)] bg-line ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col bg-surface p-7">
              <div className="flex items-center justify-between">
                <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <s.icon className="size-5" aria-hidden />
                </span>
                <span className="font-mono text-xs text-ink-subtle">0{i + 1}</span>
              </div>
              <h3 className="mt-6 text-lg font-semibold tracking-[-0.01em] text-ink">{s.title}</h3>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}

/* -------------------------------------------------------------- Examples */

function Examples() {
  return (
    <section id="examples" aria-labelledby="examples-title" className="scroll-mt-20">
      <Container className="py-20 sm:py-28">
        <SectionHeading
          id="examples-title"
          eyebrow="Example tasks"
          title="Start with something real."
          lead="Pick an example to see how SwaDe would approach it. You can change every detail."
        />
        <ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EXAMPLE_TASKS.map((ex) => (
            <li key={ex.id}>
              <StartWithPrompt
                prompt={ex.prompt}
                ariaLabel={`Start: ${ex.label}`}
                className="group flex h-full w-full flex-col rounded-[var(--radius-card)] bg-surface p-6 text-left ring-1 ring-line transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] hover:ring-line-strong"
              >
                <span className="flex items-center justify-between">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-surface-muted text-ink group-hover:bg-accent-soft group-hover:text-accent">
                    <ex.icon className="size-5" aria-hidden />
                  </span>
                  <ArrowRight
                    className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
                    aria-hidden
                  />
                </span>
                <span className="mt-5 text-base font-semibold text-ink">{ex.label}</span>
                <span className="mt-1.5 text-sm leading-relaxed text-ink-muted">&ldquo;{ex.prompt}&rdquo;</span>
              </StartWithPrompt>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/* ------------------------------------------------------------- Use cases */

const USE_CASES = [
  {
    id: "find-and-book",
    eyebrow: "Find and book",
    title: "The right person, at the right time.",
    body: "Tell SwaDe what's wrong and when you need help. It narrows down suitable providers, shows you what's known about each one, and books only after you choose and approve.",
    steps: [
      "Understands the problem, your area and your timing",
      "Shortlists providers and shows where each detail comes from",
      "Asks for your approval before any booking",
      "Tracks confirmation and follows up after the visit",
    ],
    prompt: "Find a reliable AC repair service near me for tomorrow.",
  },
  {
    id: "quotations",
    eyebrow: "Get quotations",
    title: "Comparable quotes, without the calls.",
    body: "SwaDe writes one clear brief and sends it, with your consent, to suitable providers. Replies are lined up the same way so you can compare cost, scope, timing and exclusions.",
    steps: [
      "Builds one standard brief from your details and photos",
      "Sends it only to providers you've agreed to contact",
      "Lines up every reply by cost, scope, materials and warranty",
      "Points out what a quote leaves out before you decide",
    ],
    prompt: "Get me three quotations for painting my two-bedroom flat.",
  },
  {
    id: "arrange",
    eyebrow: "Arrange tasks",
    title: "Errands, coordinated end to end.",
    body: "Pickups, drops and other errands that involve several steps. SwaDe checks whether the task is supported, adds safeguards for valuable items, and keeps a record from start to finish.",
    steps: [
      "Confirms pickup, drop and handover details",
      "Flags items that need extra care or proof of handover",
      "Shows costs from real quotes, never guesses",
      "Confirms delivery and keeps a task record",
    ],
    prompt: "Collect my repaired laptop from the service centre and deliver it to my office.",
  },
];

function UseCases() {
  return (
    <section aria-label="What SwaDe does" className="border-t border-line bg-surface">
      <Container className="divide-y divide-line">
        {USE_CASES.map((u, i) => (
          <article
            key={u.id}
            id={u.id}
            className="grid scroll-mt-20 items-start gap-10 py-20 sm:py-24 lg:grid-cols-2 lg:gap-16"
          >
            <div className={i % 2 === 1 ? "lg:order-2" : undefined}>
              <Eyebrow>{u.eyebrow}</Eyebrow>
              <h2 className="mt-3 font-display text-4xl leading-[1.05] text-ink sm:text-5xl">{u.title}</h2>
              <p className="mt-5 text-lg leading-relaxed text-ink-muted">{u.body}</p>
              <StartWithPrompt prompt={u.prompt} className={buttonClasses("secondary", "md", "mt-8")}>
                Try this example <ArrowRight className="size-4" aria-hidden />
              </StartWithPrompt>
            </div>
            <ol className="rounded-[var(--radius-card)] bg-paper p-6 ring-1 ring-line sm:p-8">
              {u.steps.map((step, idx) => (
                <li key={step} className="relative flex gap-4 pb-6 last:pb-0">
                  {idx < u.steps.length - 1 ? (
                    <span aria-hidden className="absolute top-8 bottom-0 left-[0.9375rem] w-px bg-line-strong" />
                  ) : null}
                  <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-semibold text-accent ring-1 ring-line">
                    {idx + 1}
                  </span>
                  <span className="pt-1 text-[0.9375rem] leading-relaxed text-ink">{step}</span>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </Container>
    </section>
  );
}

/* ----------------------------------------------------------------- Trust */

const TRUST: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Hand,
    title: "Your approval comes first",
    body: "Payments, paid bookings, cancellations and sharing sensitive details always wait for your explicit yes.",
  },
  {
    icon: Eye,
    title: "Honest status, always",
    body: "We never mark a booking confirmed, a provider verified or a task done until it really is.",
  },
  {
    icon: BadgeCheck,
    title: "Sources you can see",
    body: "Every option shows where its information came from. Verified and unverified details are labelled clearly.",
  },
  {
    icon: Lock,
    title: "Only what's needed",
    body: "We collect the minimum a task needs and share details only with providers you've chosen.",
  },
];

function Trust() {
  return (
    <section id="trust" aria-labelledby="trust-title" className="scroll-mt-20">
      <Container className="py-20 sm:py-28">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <SectionHeading
            id="trust-title"
            eyebrow="Trust and safety"
            title="Built to be trusted with real tasks."
            lead="Getting things done for you means being careful with your money, your home and your information."
          />
          <Link href="/trust" className={buttonClasses("ghost", "md", "self-start lg:self-auto")}>
            Read our approach <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2">
          {TRUST.map((t) => (
            <li key={t.title} className="flex gap-5 rounded-[var(--radius-card)] bg-surface p-6 ring-1 ring-line sm:p-7">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                <t.icon className="size-5" aria-hidden />
              </span>
              <div>
                <h3 className="text-base font-semibold text-ink">{t.title}</h3>
                <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-muted">{t.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/* ------------------------------------------------------- Execution modes */

const MODES: { icon: LucideIcon; name: string; tag: string; body: string }[] = [
  {
    icon: Check,
    name: "Direct",
    tag: "Connected provider",
    body: "When SwaDe has a working connection with a provider, it can act directly once you've approved.",
  },
  {
    icon: Users,
    name: "Assisted",
    tag: "SwaDe team",
    body: "Where no connection exists, a SwaDe team member coordinates with the provider and records every step.",
  },
  {
    icon: Compass,
    name: "Guided",
    tag: "You, with our help",
    body: "Some tasks are best done by you. SwaDe prepares everything and gives you clear, specific next steps.",
  },
  {
    icon: ShieldCheck,
    name: "Not yet",
    tag: "Honest limits",
    body: "If we can't help with something yet, we'll say so plainly and suggest what you could do instead.",
  },
];

function ExecutionModes() {
  return (
    <section id="execution" aria-labelledby="exec-title" className="scroll-mt-20 border-t border-line bg-ink text-paper">
      <Container className="py-20 sm:py-28">
        <div className="max-w-2xl">
          <p className="text-sm font-medium tracking-wide text-[#8fd3c4]">How execution works</p>
          <h2 id="exec-title" className="mt-3 font-display text-4xl leading-[1.05] sm:text-5xl">
            You always know who is doing the work.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-paper/70">
            Every task shows how it is being carried out. We never present work done by people as automatic.
          </p>
        </div>
        <ul className="mt-12 grid gap-px overflow-hidden rounded-[var(--radius-card)] bg-paper/10 ring-1 ring-paper/10 sm:grid-cols-2 lg:grid-cols-4">
          {MODES.map((m) => (
            <li key={m.name} className="bg-ink p-7">
              <m.icon className="size-5 text-[#8fd3c4]" aria-hidden />
              <h3 className="mt-6 text-lg font-semibold">{m.name}</h3>
              <p className="text-xs font-medium tracking-wide text-paper/50 uppercase">{m.tag}</p>
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-paper/70">{m.body}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/* ------------------------------------------------------------- Supported */

// The pilot catalog (same ids/labels as the database seed; parity-tested).
const PILOT_SERVICES = SERVICE_CATEGORIES.filter((c) => c.directory);

function Supported() {
  return (
    <section id="supported" aria-labelledby="supported-title" className="scroll-mt-20">
      <Container className="py-20 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.3fr]">
          <div>
            <SectionHeading
              id="supported-title"
              eyebrow="Supported tasks"
              title="Everyday home services, anywhere in India."
              lead="Tell SwaDe your area or share your location, and it searches providers near you. Local providers are still joining, so availability varies by place and service. If none are listed near you yet, SwaDe tells you plainly and you can ask it to find one."
            />
            <Badge tone="accent" className="mt-6">
              <MapPin className="size-3" aria-hidden /> Available across India · providers joining
            </Badge>
          </div>
          <div className="rounded-[var(--radius-card)] bg-surface p-5 ring-1 ring-line sm:p-6">
            <ul className="grid gap-2 sm:grid-cols-2" aria-label="Pilot services">
              {PILOT_SERVICES.map((c) => (
                <li key={c.id} className="flex items-center gap-2 rounded-xl bg-paper px-3 py-2.5 text-sm text-ink ring-1 ring-line">
                  <Check className="size-3.5 shrink-0 text-accent" aria-hidden />
                  {c.label}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-ink-subtle">
              Today SwaDe can find and compare providers listed with it. Quotes and bookings arrive next. Run a service business here?{" "}
              <Link href="/providers/join" className="text-accent underline underline-offset-2">
                List it for free
              </Link>
              .
            </p>
          </div>
        </div>
      </Container>
    </section>
  );
}

/* ------------------------------------------------------------------- FAQ */

function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t border-line bg-surface">
      <Container className="grid gap-12 py-20 sm:py-28 lg:grid-cols-[1fr_1.6fr]">
        <SectionHeading id="faq-title" eyebrow="Questions" title="Frequently asked." />
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-1">
              <summary className="flex cursor-pointer items-center justify-between gap-6 py-4 text-left text-base font-medium text-ink">
                {f.q}
                <span
                  aria-hidden
                  className="relative size-4 shrink-0 before:absolute before:top-1/2 before:left-0 before:h-px before:w-4 before:bg-ink-muted after:absolute after:top-0 after:left-1/2 after:h-4 after:w-px after:bg-ink-muted after:transition-transform group-open:after:scale-y-0"
                />
              </summary>
              <p className="pb-5 text-[0.9375rem] leading-relaxed text-ink-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}

/* ------------------------------------------------------------- Final CTA */

function FinalCta() {
  return (
    <section aria-labelledby="cta-title">
      <Container className="py-20 sm:py-28">
        <div className="rounded-[2rem] bg-accent-soft px-6 py-14 text-center ring-1 ring-accent/10 sm:px-12 sm:py-20">
          <h2 id="cta-title" className="font-display text-4xl leading-[1.05] text-ink sm:text-6xl">
            What do you need done?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-ink-muted">
            Describe it in a sentence and see how SwaDe would approach it.
          </p>
          <div className="mx-auto mt-10 max-w-2xl text-left">
            <RequestComposer source="cta" placeholder="Book a deep clean for my 2BHK this Sunday…" />
          </div>
        </div>
      </Container>
    </section>
  );
}
