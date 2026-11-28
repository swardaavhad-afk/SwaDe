/**
 * Carries a visitor's request from the public composer into the start flow.
 *
 * Stored in sessionStorage (this tab only) rather than the URL so the request
 * text never lands in server logs, analytics or browser history. After
 * sign-in (Phase 2) it is moved into the user's first task and cleared.
 */
const KEY = "swade:request-draft";
const EVENT = "swade:request-draft-change";
const MAX_AGE_MS = 1000 * 60 * 60 * 6;

export interface RequestDraft {
  text: string;
  source: "hero" | "example" | "cta" | "start";
  savedAt: number;
}

function notify() {
  try {
    window.dispatchEvent(new Event(EVENT));
  } catch {
    /* non-browser */
  }
}

export function saveDraft(text: string, source: RequestDraft["source"]): boolean {
  try {
    const draft: RequestDraft = { text, source, savedAt: Date.now() };
    sessionStorage.setItem(KEY, JSON.stringify(draft));
    notify();
    return true;
  } catch {
    return false; // Private mode / storage disabled: caller falls back gracefully.
  }
}

export function clearDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  notify();
}

/** Raw stored string — a stable snapshot for useSyncExternalStore. */
export function readDraftRaw(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function parseDraft(raw: string | null, now: number = Date.now()): RequestDraft | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "text" in parsed &&
      typeof parsed.text === "string" &&
      "savedAt" in parsed &&
      typeof parsed.savedAt === "number" &&
      now - parsed.savedAt < MAX_AGE_MS
    ) {
      return parsed as RequestDraft;
    }
  } catch {
    /* malformed */
  }
  return null;
}

export function subscribeDraft(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
