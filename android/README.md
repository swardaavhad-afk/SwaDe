# SwaDe for Android: "Hey SwaDe" voice assistant

A native Kotlin app (Jetpack Compose, Material 3). It talks to the existing
SwaDe backend through `/api/v1` and does not include a second task, booking,
quote or AI engine.

## Setup

1. Install Android Studio. It provides JDK 21 (`jbr`) and the SDK. This project
   compiles against **API 34** with AGP 8.7 and Gradle 8.9 (wrapper included).
2. Copy `local.properties.example` to `local.properties`, which is gitignored,
   and fill in these values:

   | Key | Value |
   | --- | --- |
   | `swade.apiBaseUrl` | The SwaDe web app. The emulator reaches the host's `localhost` at `http://10.0.2.2:<port>`. |
   | `swade.supabaseUrl`, `swade.supabaseAnonKey` | The **public** values the website already ships to browsers. **Never put the service-role key here.** |
   | `swade.picovoiceAccessKey` | Optional. See *Wake word* below. |

3. Build and test:

   ```
   ./gradlew assembleDebug        # app/build/outputs/apk/debug/app-debug.apk
   ./gradlew testDebugUnitTest    # JVM unit tests
   ./gradlew lintDebug            # Android lint
   ./gradlew connectedDebugAndroidTest   # Compose UI tests (emulator/device)
   ```

The backend needs the `20261129230000_api_idempotency.sql` migration. Without
it, voice turns and confirmations return `503 UNAVAILABLE`.

## Wake word ("Hey SwaDe")

The wake word is detected on the device by **Picovoice Porcupine**. It is
**off by default** and can only be turned on in Settings. Two things are
needed, and neither is in the repository:

1. **A Picovoice AccessKey.** Get it from console.picovoice.ai and set it as
   `swade.picovoiceAccessKey`.
2. **A custom keyword file.** In the Picovoice Console, train "Hey SwaDe" for
   Android. Save it as `app/src/main/assets/hey_swade_android.ppn`. Files
   matching `*.ppn` are gitignored.

If either is missing, the Settings switch is disabled and explains why.
Push-to-talk still works. The app never shows the wake word as active unless
the engine has actually started.

When the wake word is on:

- **It runs as a microphone foreground service** with a persistent
  notification and a **Stop** button. Android requires such a service to be
  started while the app is visible.
- **It does not restart on its own.** The service uses `START_NOT_STICKY` and
  there is no boot receiver.
- **The microphone is handed over cleanly.** Listening pauses while speech
  recognition uses the microphone, then resumes.
- **Behaviour depends on whether SwaDe is visible.** If SwaDe is on screen,
  hearing "Hey SwaDe" starts listening. Otherwise a **"Tap to talk"**
  notification appears, because Android does not let background apps open
  screens.

## Architecture

```
ui/          Compose screens: sign-in, consent, assistant, tasks, task detail, settings/privacy
voice/       AssistantMachine (pure state machine), Confirmation (strict yes/no + risk policy), AssistantViewModel
speech/      SpeechInput (Android SpeechRecognizer, partial results), SpeechOutput (TextToSpeech)
wake/        WakeWordEngine + PorcupineWakeWordEngine, WakeController, WakeWordService (microphone FGS)
auth/        SupabaseAuth (GoTrue REST, anon key), SessionManager (refresh, sign-out), SessionStore (Keystore AES-GCM)
net/         ApiClient (/api/v1, bearer token, refresh on 401), models, ApiFailure
settings/    SettingsStore (wake word, voice replies, rate, language, history)
```

The safety rules are enforced in the app (`ConfirmationPolicy`,
`AssistantMachine`) and **again on the server**:

- **A spoken "yes" only counts if it is exact.** Only a clear whole-utterance
  "yes" is accepted, and only for low or medium-risk approvals.
- **High-risk actions need the screen.** Paid bookings, cancelling a booking
  and accepting a new time all require the "I understand" box ticked plus a
  tap. A spoken yes is refused, by the server too, with `428`.
- **Each confirmation is tied to what was shown.** It carries a
  `confirmToken` bound to the approval or booking as it was displayed. If that
  approval or booking changed, or the token is replayed, the server answers
  `409`.
- **Every action has a request id.** A retry reuses the same id, so the server
  replays the earlier result instead of acting twice.

## Privacy

- **Audio stays on the phone.** Speech-to-text runs in the device's
  recognition service and SwaDe receives text only. No audio is recorded or
  stored.
- **Transcripts are kept off logs and disk.** They are not logged by the app
  or by the API. The on-screen conversation is kept in memory only, and can be
  hidden or cleared.
- **Tokens are protected.** Session tokens are encrypted with an Android
  Keystore key and excluded from backups.
- **Consent comes first.** Consent is asked before any voice feature runs, and
  can be withdrawn in Settings → Privacy.

## Languages

English (India) works now. Hindi and Marathi are already part of the
locale plumbing on both the app and the server, but they appear as
"coming later". They will be enabled once the server's intent patterns and
the spoken prompts are translated and tested.
