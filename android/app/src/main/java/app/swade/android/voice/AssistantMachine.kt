package app.swade.android.voice

import app.swade.android.net.ApiFailure
import app.swade.android.net.Handoff
import app.swade.android.net.PendingAction
import app.swade.android.net.TaskDetail
import app.swade.android.net.VoiceReply

/** What the assistant is doing right now (each has its own screen state). */
enum class Phase { IDLE, WAKE, LISTENING, PROCESSING, SPEAKING, CONFIRMATION, EXECUTING, COMPLETED, ERROR, OFFLINE, PERMISSION }

/** Speech recognition failures, mapped from SpeechRecognizer error codes. */
enum class SpeechFailure { NO_MATCH, NO_SPEECH, NETWORK, AUDIO, BUSY, PERMISSION, UNAVAILABLE, LANGUAGE, OTHER }

/** One user turn. A retry re-sends the SAME [requestId], so the server replays instead of acting twice. */
data class TurnRequest(val text: String, val requestId: String, val taskId: String?, val expectingField: String?)

/** A pending execution of a confirmed action. Retries reuse [requestId]. */
data class ExecutionRequest(val action: PendingAction, val confirm: Boolean, val via: ConfirmVia, val acknowledged: Boolean, val requestId: String)

data class HistoryEntry(val fromUser: Boolean, val text: String)

data class AssistantState(
    val phase: Phase = Phase.IDLE,
    val partial: String = "",
    /** What SwaDe said or the error explanation shown on screen. */
    val message: String? = null,
    /** Short note shown under a pending confirmation ("Please confirm on screen"). */
    val hint: String? = null,
    val taskId: String? = null,
    val taskTitle: String? = null,
    val taskState: String? = null,
    val expectingField: String? = null,
    val pending: PendingAction? = null,
    val handoff: Handoff? = null,
    val listeningForConfirmation: Boolean = false,
    val lastTurn: TurnRequest? = null,
    val lastExecution: ExecutionRequest? = null,
    val retryable: Boolean = false,
    val history: List<HistoryEntry> = emptyList(),
) {
    val busy: Boolean get() = phase == Phase.PROCESSING || phase == Phase.EXECUTING
}

sealed interface Event {
    data object WakeDetected : Event
    data object MicPressed : Event
    data object MicPermissionMissing : Event
    data object ListeningStarted : Event
    data class Partial(val text: String) : Event
    data class Final(val text: String) : Event
    data class Typed(val text: String) : Event
    data class SpeechError(val failure: SpeechFailure) : Event
    data class TurnSucceeded(val reply: VoiceReply) : Event
    data class TurnFailed(val failure: ApiFailure) : Event
    data object SpeakingDone : Event
    data class ConfirmTapped(val acknowledged: Boolean) : Event
    data object DeclineTapped : Event
    data class ExecutionSucceeded(val message: String) : Event
    data class ExecutionFailed(val failure: ApiFailure) : Event
    data object Retry : Event
    /** Stop listening/speaking but keep the conversation. */
    data object Stop : Event
    /** Abandon the conversation (nothing pending is decided). */
    data object Cancel : Event
    data class Connectivity(val online: Boolean) : Event
    data object ClearHistory : Event
    /** Continue the conversation about a task opened from the task list. */
    data class Focus(val detail: TaskDetail) : Event
}

sealed interface Effect {
    data object StartListening : Effect
    data object StopListening : Effect
    data class Speak(val text: String) : Effect
    data object StopSpeaking : Effect
    data class SendTurn(val request: TurnRequest) : Effect
    data class Execute(val request: ExecutionRequest) : Effect
    data object SignedOut : Effect
}

data class Transition(val state: AssistantState, val effects: List<Effect> = emptyList())

/**
 * The Hey SwaDe conversation as a pure state machine (unit-tested). The view
 * model feeds it events from speech, TTS, the network and the screen, and
 * performs the effects. Safety rules live here and in [ConfirmationPolicy],
 * and are enforced again by the server.
 */
class AssistantMachine(
    private val newId: () -> String,
    private val voiceReplies: () -> Boolean,
    private val online: () -> Boolean,
) {
    private val historyLimit = 30

    fun reduce(s: AssistantState, e: Event): Transition = when (e) {
        Event.WakeDetected ->
            if (s.busy || s.phase == Phase.LISTENING) Transition(s)
            else startListening(s.copy(phase = Phase.WAKE), extra = listOf(Effect.StopSpeaking))

        Event.MicPressed -> when {
            s.busy -> Transition(s)
            s.phase == Phase.LISTENING -> Transition(s.copy(phase = if (s.pending != null) Phase.CONFIRMATION else Phase.IDLE, partial = "", listeningForConfirmation = false), listOf(Effect.StopListening))
            !online() -> Transition(offline(s, retryable = false))
            else -> startListening(s, extra = listOf(Effect.StopSpeaking))
        }

        Event.MicPermissionMissing -> Transition(
            s.copy(phase = Phase.PERMISSION, partial = "", message = "SwaDe needs microphone access to hear you. You can also type below.", retryable = false),
            listOf(Effect.StopListening),
        )

        Event.ListeningStarted -> if (s.phase == Phase.WAKE) Transition(s.copy(phase = Phase.LISTENING)) else Transition(s)

        is Event.Partial -> if (s.phase == Phase.LISTENING || s.phase == Phase.WAKE) Transition(s.copy(phase = Phase.LISTENING, partial = e.text)) else Transition(s)

        is Event.Final -> if (s.phase == Phase.LISTENING || s.phase == Phase.WAKE) utterance(s, e.text) else Transition(s)

        is Event.Typed -> if (s.busy) Transition(s) else utterance(s.copy(listeningForConfirmation = false), e.text, typed = true)

        is Event.SpeechError -> speechError(s, e.failure)

        is Event.TurnSucceeded -> if (s.phase != Phase.PROCESSING) Transition(s) else turnSucceeded(s, e.reply)

        is Event.TurnFailed -> if (s.phase != Phase.PROCESSING) Transition(s) else apiFailure(s, e.failure)

        Event.SpeakingDone -> when {
            s.phase != Phase.SPEAKING -> Transition(s)
            // Conversational clarification: SwaDe asked a question, so listen for the answer.
            s.expectingField != null && online() -> startListening(s)
            else -> Transition(s.copy(phase = Phase.COMPLETED))
        }

        is Event.ConfirmTapped -> confirm(s, ConfirmVia.TAP, e.acknowledged)

        Event.DeclineTapped -> decline(s)

        is Event.ExecutionSucceeded -> if (s.phase != Phase.EXECUTING) Transition(s) else {
            val next = s.copy(phase = Phase.COMPLETED, pending = null, lastExecution = null, message = e.message, hint = null, retryable = false)
                .remember(false, e.message)
            Transition(next, speak(e.message))
        }

        is Event.ExecutionFailed -> if (s.phase != Phase.EXECUTING) Transition(s) else executionFailed(s, e.failure)

        Event.Retry -> when {
            s.busy -> Transition(s)
            !online() -> Transition(offline(s, retryable = true))
            s.lastExecution != null -> Transition(s.copy(phase = Phase.EXECUTING, message = null, retryable = false), listOf(Effect.Execute(s.lastExecution)))
            s.lastTurn != null -> Transition(s.copy(phase = Phase.PROCESSING, message = null, retryable = false), listOf(Effect.SendTurn(s.lastTurn)))
            else -> startListening(s)
        }

        Event.Stop -> Transition(
            s.copy(
                phase = when {
                    s.busy -> s.phase // the request is already on its way; the result still arrives
                    s.pending != null -> Phase.CONFIRMATION
                    else -> if (s.message != null) Phase.COMPLETED else Phase.IDLE
                },
                partial = "",
                listeningForConfirmation = false,
                expectingField = if (s.busy) s.expectingField else null,
            ),
            listOf(Effect.StopListening, Effect.StopSpeaking),
        )

        Event.Cancel -> Transition(
            AssistantState(history = s.history, phase = Phase.IDLE),
            listOf(Effect.StopListening, Effect.StopSpeaking),
        )

        is Event.Connectivity -> when {
            !e.online && (s.phase == Phase.LISTENING || s.phase == Phase.WAKE) ->
                Transition(offline(s, retryable = false), listOf(Effect.StopListening))
            e.online && s.phase == Phase.OFFLINE ->
                Transition(s.copy(phase = if (s.pending != null) Phase.CONFIRMATION else Phase.IDLE, message = if (s.retryable) "You're back online. Tap retry to send it again." else null))
            else -> Transition(s)
        }

        Event.ClearHistory -> Transition(s.copy(history = emptyList()))

        is Event.Focus -> if (s.busy) Transition(s) else Transition(
            s.copy(
                phase = if (e.detail.pendingAction != null) Phase.CONFIRMATION else Phase.IDLE,
                partial = "",
                message = e.detail.summary,
                hint = null,
                taskId = e.detail.task.id,
                taskTitle = e.detail.task.title,
                taskState = e.detail.task.stateLabel,
                expectingField = e.detail.expectingField,
                pending = e.detail.pendingAction,
                handoff = e.detail.handoff,
                listeningForConfirmation = false,
                lastTurn = null,
                lastExecution = null,
                retryable = false,
            ),
            listOf(Effect.StopListening, Effect.StopSpeaking),
        )
    }

    private fun startListening(s: AssistantState, extra: List<Effect> = emptyList()): Transition = Transition(
        s.copy(
            phase = if (s.phase == Phase.WAKE) Phase.WAKE else Phase.LISTENING,
            partial = "",
            hint = null,
            retryable = false,
            listeningForConfirmation = s.pending != null,
        ),
        extra + Effect.StartListening,
    )

    private fun utterance(s: AssistantState, raw: String, typed: Boolean = false): Transition {
        val text = raw.trim()
        if (text.isEmpty()) return speechError(s, SpeechFailure.NO_MATCH)
        val pending = s.pending
        if (pending != null && (s.listeningForConfirmation || typed)) {
            return when (SpokenConfirmation.parse(text)) {
                SpokenAnswer.YES -> if (ConfirmationPolicy.voiceAllowed(pending)) {
                    confirm(s.remember(true, text), ConfirmVia.VOICE, acknowledged = false)
                } else {
                    val hint = "This one needs your confirmation on screen. Check the details, tick the box and tap Confirm."
                    Transition(s.copy(phase = Phase.CONFIRMATION, partial = "", hint = hint, listeningForConfirmation = false).remember(true, text), speak(hint))
                }
                SpokenAnswer.NO -> decline(s.remember(true, text))
                SpokenAnswer.UNCLEAR -> {
                    val hint = "I didn't catch a clear yes or no, so I haven't done anything. Say yes or no, or use the buttons."
                    Transition(s.copy(phase = Phase.CONFIRMATION, partial = "", hint = hint, listeningForConfirmation = false).remember(true, text), speak(hint))
                }
            }
        }
        if (!online()) return Transition(offline(s.copy(partial = ""), retryable = false).copy(message = "You're offline, so SwaDe can't act on that yet. Nothing was sent."))
        val req = TurnRequest(text, newId(), s.taskId, s.expectingField)
        return Transition(
            s.copy(phase = Phase.PROCESSING, partial = text, message = null, hint = null, lastTurn = req, lastExecution = null, listeningForConfirmation = false, retryable = false)
                .remember(true, text),
            listOf(Effect.StopListening, Effect.SendTurn(req)),
        )
    }

    private fun turnSucceeded(s: AssistantState, r: VoiceReply): Transition {
        val next = s.copy(
            phase = if (r.pendingAction != null) Phase.CONFIRMATION else if (voiceReplies()) Phase.SPEAKING else Phase.COMPLETED,
            partial = "",
            message = r.reply,
            hint = null,
            taskId = r.task?.id ?: s.taskId,
            taskTitle = r.task?.title ?: s.taskTitle,
            taskState = r.task?.stateLabel ?: s.taskState,
            expectingField = r.expectingField,
            pending = r.pendingAction,
            handoff = r.handoff,
            lastTurn = null,
            retryable = false,
        ).remember(false, r.reply)
        return Transition(next, speak(r.reply))
    }

    private fun confirm(s: AssistantState, via: ConfirmVia, acknowledged: Boolean): Transition {
        val p = s.pending ?: return Transition(s)
        if (s.busy) return Transition(s)
        if (!ConfirmationPolicy.canConfirm(p, via, acknowledged)) {
            val hint = if (via == ConfirmVia.VOICE) "This one needs your confirmation on screen." else "Tick \"I understand\" to confirm."
            return Transition(s.copy(phase = Phase.CONFIRMATION, hint = hint))
        }
        if (!online()) return Transition(offline(s, retryable = false).copy(message = "You're offline. Nothing was confirmed."))
        val req = ExecutionRequest(p, confirm = true, via = via, acknowledged = acknowledged, requestId = newId())
        return Transition(s.copy(phase = Phase.EXECUTING, hint = null, partial = "", listeningForConfirmation = false, lastExecution = req), listOf(Effect.StopListening, Effect.StopSpeaking, Effect.Execute(req)))
    }

    private fun decline(s: AssistantState): Transition {
        val p = s.pending ?: return Transition(s)
        if (s.busy) return Transition(s)
        if (!ConfirmationPolicy.declineCallsServer(p)) {
            val msg = "Okay, I haven't changed anything."
            return Transition(
                s.copy(phase = Phase.COMPLETED, pending = null, message = msg, hint = null, listeningForConfirmation = false).remember(false, msg),
                listOf(Effect.StopListening) + speak(msg),
            )
        }
        if (!online()) return Transition(offline(s, retryable = false))
        val req = ExecutionRequest(p, confirm = false, via = if (s.listeningForConfirmation) ConfirmVia.VOICE else ConfirmVia.TAP, acknowledged = false, requestId = newId())
        return Transition(s.copy(phase = Phase.EXECUTING, hint = null, listeningForConfirmation = false, lastExecution = req), listOf(Effect.StopListening, Effect.StopSpeaking, Effect.Execute(req)))
    }

    private fun speechError(s: AssistantState, f: SpeechFailure): Transition {
        if (s.phase != Phase.LISTENING && s.phase != Phase.WAKE) return Transition(s)
        val backTo = if (s.pending != null) Phase.CONFIRMATION else Phase.ERROR
        return when (f) {
            SpeechFailure.PERMISSION -> reduce(s, Event.MicPermissionMissing)
            SpeechFailure.NETWORK -> Transition(offline(s, retryable = false).copy(message = "Speech recognition needs a connection on this device. You can type instead."))
            SpeechFailure.NO_MATCH, SpeechFailure.NO_SPEECH -> Transition(
                s.copy(phase = backTo, partial = "", listeningForConfirmation = false, message = if (backTo == Phase.ERROR) "I didn't hear anything. Tap the mic to try again, or type." else s.message, hint = if (backTo == Phase.CONFIRMATION) "I didn't hear a yes or no. Nothing was done." else s.hint, retryable = false),
            )
            SpeechFailure.UNAVAILABLE -> Transition(s.copy(phase = Phase.ERROR, partial = "", listeningForConfirmation = false, message = "Speech recognition isn't available on this device. You can type instead.", retryable = false))
            SpeechFailure.LANGUAGE -> Transition(s.copy(phase = Phase.ERROR, partial = "", listeningForConfirmation = false, message = "This device can't recognise the selected language yet. Switch to English (India) in Settings, or type.", retryable = false))
            SpeechFailure.BUSY, SpeechFailure.AUDIO, SpeechFailure.OTHER -> Transition(s.copy(phase = Phase.ERROR, partial = "", listeningForConfirmation = false, message = "The microphone isn't working right now. Try again, or type.", retryable = false))
        }
    }

    private fun apiFailure(s: AssistantState, f: ApiFailure): Transition = when (f) {
        is ApiFailure.Network -> Transition(offline(s, retryable = true).copy(message = "SwaDe couldn't be reached. Nothing was lost: tap retry when you're back online."))
        is ApiFailure.Unauthenticated -> Transition(AssistantState(phase = Phase.IDLE), listOf(Effect.SignedOut))
        else -> {
            val msg = f.message ?: "Something went wrong."
            // A conflict means our view of the task is stale: drop the pending action rather than act on it.
            Transition(s.copy(phase = Phase.ERROR, partial = "", message = msg, retryable = f.retryable).remember(false, msg), speak(msg))
        }
    }

    private fun executionFailed(s: AssistantState, f: ApiFailure): Transition = when (f) {
        is ApiFailure.Network -> Transition(offline(s, retryable = true).copy(message = "SwaDe couldn't be reached, so this may not have gone through. Tap retry: it won't be done twice."))
        is ApiFailure.Unauthenticated -> Transition(AssistantState(phase = Phase.IDLE), listOf(Effect.SignedOut))
        is ApiFailure.Server -> when (f.code) {
            "CONFIRMATION_REQUIRED" -> Transition(s.copy(phase = Phase.CONFIRMATION, lastExecution = null, hint = f.message))
            "CONFLICT", "NOT_FOUND" -> {
                val msg = "${f.message} Nothing was done."
                Transition(s.copy(phase = Phase.ERROR, pending = null, lastExecution = null, message = msg, retryable = false).remember(false, msg), speak(msg))
            }
            else -> Transition(s.copy(phase = Phase.ERROR, message = f.message, retryable = f.retryable, lastExecution = if (f.retryable) s.lastExecution else null))
        }
        else -> Transition(s.copy(phase = Phase.ERROR, message = f.message, retryable = false, lastExecution = null))
    }

    private fun offline(s: AssistantState, retryable: Boolean) = s.copy(
        phase = Phase.OFFLINE,
        partial = "",
        listeningForConfirmation = false,
        message = "You're offline. SwaDe needs a connection to understand and act on requests.",
        retryable = retryable,
    )

    private fun speak(text: String): List<Effect> = if (voiceReplies()) listOf(Effect.Speak(text)) else emptyList()

    private fun AssistantState.remember(fromUser: Boolean, text: String) = copy(history = (history + HistoryEntry(fromUser, text)).takeLast(historyLimit))
}
