# Design system

**Personality:** intelligent, calm, trustworthy, human, minimal, action-oriented. Premium but accessible.
**Avoid:** purple AI gradients, glassmorphism, card overload, decorative animation, fake metrics.

## Colour tokens (`src/app/globals.css`)

| Token | Value | Use |
| --- | --- | --- |
| `paper` | `#f7f5f0` | Page background (warm off-white) |
| `surface` | `#ffffff` | Cards, inputs |
| `surface-muted` / `surface-sunken` | `#efece5` / `#e9e5dc` | Subtle fills |
| `ink` | `#1b1a17` | Primary text, primary buttons |
| `ink-muted` | `#55514a` | Body copy, secondary text (AA on paper) |
| `ink-subtle` | `#6f6a61` | Meta text, placeholders |
| `line` / `line-strong` | `#e2ded4` / `#cdc7ba` | Borders, dividers |
| `accent` | `#0f5e52` | Brand teal-green: links, icons, send button, focus ring |
| `accent-soft` / `accent-ink` | `#e1ede9` / `#0b4b42` | Accent backgrounds and text on them |
| `amber` / `amber-soft` | `#7a5200` / `#f6ebd2` | "Planned", "needs info" states |
| `danger` / `danger-soft` | `#9b2c2c` / `#f6e1de` | Errors, emergency notice |

Use them as Tailwind classes: `bg-paper`, `text-ink-muted`, `ring-line`, `bg-accent-soft`… Status colour always comes with a text label. Dark mode isn't implemented yet. To add it, redefine the `:root` variables under a media query or `data-theme`.

## Typography
- **Geist** (`font-sans`) for UI and body. **Instrument Serif** (`font-display`) for headlines and quoted requests. Italic accent words in the accent colour.
- Scale: hero `text-[2.9rem]` → `sm:text-7xl`. Section `text-[2.25rem]` → `sm:text-5xl`. Body `text-lg` lead, `text-[0.9375rem]` card copy. `text-balance` / `text-pretty` on headings and leads.

## Spacing and shape
- Container `max-w-6xl` with a `px-4 sm:px-6 lg:px-8` gutter. Sections `py-20 sm:py-28`.
- Radii: cards `--radius-card` (1.25rem), composer 1.5rem, buttons and badges full pill.
- Shadows: `--shadow-soft` (hover), `--shadow-lift` (composer only).

## Components (`src/components/ui`)
- `Button` / `buttonClasses(variant, size)`: variants `primary` (ink), `secondary` (outlined), `ghost`, `quiet`. Sizes `sm|md|lg`. Use `buttonClasses` for `<Link>`.
- `Badge` tones `neutral|accent|amber|danger`.
- `Container`, `Eyebrow`, `SectionHeading`.
- `Logo` / `LogoMark`: S-shaped route ending in a destination dot. Keep in sync with `src/app/icon.svg` and `public/icons/*` (regenerate PNGs with headless Chrome, see CHANGELOG Phase 1).
- `RequestComposer`: textarea + send. Enter submits, Shift+Enter adds a newline, IME-safe. zod validation, accessible error, optional example chips.

## Conventions
- Mobile first. Check at 390px and ≥1280px with `scripts/screenshot.mjs` (warns on horizontal overflow).
- Every interactive element has a visible focus ring (`:focus-visible`, accent). Skip link in the header.
- `prefers-reduced-motion` disables transitions and smooth scrolling.
- Every async UI has loading, empty, error, success and disabled states. Never show a control that does nothing. Hide it or label its status.
- Copy: plain, specific, honest. Say "SwaDe team member" for human-assisted work, never imply automation.
