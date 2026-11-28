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
| AI (Anthropic/OpenAI) | Pay-as-you-go | Paid, usage | Depends on volume. Kept low with rules pre-classification, small models for extraction, token caps | Phase 4+ |
| Razorpay | Test mode | Sandbox, free | ₹0 | Phase 12 |
| Razorpay | Live | Paid, per transaction (~2% typical) | Per transaction | Production payments (needs KYC) |
| Email (Resend) | Free tier | Free | ₹0 | Phase 13 |
| SMS / WhatsApp (India) | — | Paid, plus DLT registration | Per message | Optional, later |
| Maps / geocoding | OSM Nominatim (strict usage policy) or Google/Mapbox | Free with limits / paid | ₹0 → usage | Optional, Phase 7 |
| Domain name | — | Paid | ~₹800–1,500/year | Before launch |

**Until validation:** everything runs at ₹0 except AI usage once Phase 4 starts. Set a hard monthly spend limit in the AI provider console.
