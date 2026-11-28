# Infrastructure cost estimate

Figures are indicative. Check each vendor's current pricing before committing. Prices change.

| Item | Tier | Type | Est. monthly cost | Needed for |
| --- | --- | --- | --- | --- |
| Local development (Node, Chrome, Vitest) | — | Free | ₹0 | Now |
| GitHub repository | Free | Free | ₹0 | Now |
| Vercel hosting | Hobby | Free (non-commercial use only) | ₹0 | Previews and dev |
| Vercel hosting | Pro | Paid | ~US$20 per member | **Required for commercial production** |
| Supabase | Free (pauses after inactivity, limited DB/storage) | Free | ₹0 | Phases 2–17 dev |
| Supabase | Pro | Paid | ~US$25 + usage | **Required for production** (backups, no pausing) |
| AI (Gemini) | Free tier | Free (development, test data only) | ₹0 | Phase 4 dev (project must be eligible) |
| AI (Gemini) | Paid tier | Paid, usage | Small (Flash-Lite pricing). Set a budget alert on the Cloud Billing account | **Required before real users** if staying on Gemini |
| AI (Anthropic) | Pay-as-you-go | Paid, usage | Routine turns on Haiku 5.5 (~$0.10 in / $0.50 out per 1M tokens). A typical turn is ~2–3k input + ~300 output tokens, roughly $0.0004 per turn. Escalations to Opus 5.5 cost ~40× more and are rare. Capped by 30 calls/task and 100 calls/user/day. Actual spend per call is in `ai_usage` | Phase 4+ |
| Razorpay | Test mode | Sandbox, free | ₹0 | Phase 12 |
| Razorpay | Live | Paid, per transaction (~2% typical) | Per transaction | Production payments (needs KYC) |
| Email (Resend) | Free tier | Free | ₹0 | Phase 13 |
| SMS / WhatsApp (India) | — | Paid, plus DLT registration | Per message | Optional, later |
| Maps / geocoding | OSM Nominatim (strict usage policy) or Google/Mapbox | Free with limits / paid | ₹0 → usage | Optional, Phase 7 |
| Domain name | — | Paid | ~₹800–1,500/year | Before launch |

**Until validation:** everything runs at ₹0 except AI usage once Phase 4 starts. Set a hard monthly spend limit in the AI provider console.
