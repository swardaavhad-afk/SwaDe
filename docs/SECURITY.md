# Security

## Threat model (summary)

| Asset | Threats | Controls (✅ in place · ⏳ planned) |
| --- | --- | --- |
| User data (tasks, addresses, phone) | Cross-user access, operator over-access, leakage to providers | ✅ RLS owner-only on `profiles`/`user_preferences` (test written, not yet run live). ✅ column grants block role escalation. ⏳ least-privilege operator views. ⏳ share-on-selection only |
| Money and commitments | Unauthorised payment or booking, AI acting without consent, replayed approvals | ✅ risk classification + `approvalCovers()` (scope, expiry, amount). ✅ state machine blocks non-user approval. ⏳ single-use approvals, idempotency keys |
| Task integrity | False "completed" or "confirmed" states | ✅ completion requires evidence or user confirmation, and the AI can never complete. ⏳ `task_events` append-only audit |
| AI layer | Prompt injection via user text, files, provider data. Tool misuse. Runaway calls | ⏳ untrusted data delimited, never instructions. ⏳ tool registry with zod schemas. ⏳ per-task tool and retry limits. ⏳ AI has no DB access |
| Accounts | Session theft, credential stuffing, open redirect, enumeration | ✅ Supabase Auth (PKCE, cookie sessions refreshed in `proxy.ts`). ✅ server-verified user (`getUser`) in the DAL. ✅ `safeNextPath`. ✅ generic sign-in/sign-up errors. ✅ email links from configured site URL. Supabase built-in auth rate limits. ⏳ CAPTCHA if abuse appears |
| Uploads | Malware, oversized files, public exposure | ⏳ private buckets, signed URLs, MIME and size validation |
| Secrets | Leakage into client bundle or git | ✅ `.env*` gitignored. ✅ server env only via `serverEnv()` (throws in browser). ✅ only `NEXT_PUBLIC_*` reach the client |
| Web | Clickjacking, sniffing, XSS | ✅ `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, no `x-powered-by`. ✅ React escaping, no `dangerouslySetInnerHTML`. ⏳ nonce CSP |

## Practices
- Validate all input server-side with the same zod schemas used on the client (`requestTextSchema` strips control characters).
- Never expose internal errors. The root error boundary shows a generic message.
- Request drafts stay in sessionStorage (tab-scoped). They never go in URLs, so they don't land in logs.
- Emergency requests are detected and answered with 112 guidance. They're never queued as tasks.
- Location: approximate coordinates are rounded to ~1 km in the browser and on the server, and stored only with a consent timestamp (DB constraint).
- `proxy.ts` is an optimistic redirect only. Authorisation happens in the DAL and RLS.
- The service-role key is used only by `scripts/test-rls.mjs` to create and delete test users. It's never used in app code.

## Known limitations (Phase 1)
- No CSP header yet.
- No app-level rate limiting yet (Supabase Auth applies its own limits to auth endpoints).
- Privacy and terms are drafts and not legally reviewed.

## Checklist per phase
- [ ] RLS enabled and tested for every new table (positive and negative cases)
- [ ] Every server entry point: authn → authz → zod → service
- [ ] No service-role key on user paths
- [ ] Consequential actions gated by approval
- [ ] Audit log for operator/admin actions
- [ ] No secrets or PII in logs
