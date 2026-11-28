import { z } from "zod";

export const REQUEST_MIN_LENGTH = 6;
export const REQUEST_MAX_LENGTH = 1000;

/**
 * The free-text request a user types into the composer.
 * Shared by the client form and every server entry point.
 */
export const requestTextSchema = z
  .string()
  .trim()
  .min(REQUEST_MIN_LENGTH, "Tell us a little more about what you need.")
  .max(REQUEST_MAX_LENGTH, `Please keep it under ${REQUEST_MAX_LENGTH} characters.`)
  // Strip control characters (keep newlines/tabs) — untrusted input.
  .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""));

export const composerSchema = z.object({ request: requestTextSchema });
export type ComposerValues = z.input<typeof composerSchema>;
export type ComposerOutput = z.output<typeof composerSchema>;
