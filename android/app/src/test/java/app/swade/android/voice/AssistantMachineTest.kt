package app.swade.android.voice

import app.swade.android.net.ApiFailure
import app.swade.android.net.Handoff
import app.swade.android.net.PendingAction
import app.swade.android.net.TaskCard
import app.swade.android.net.VoiceReply
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AssistantMachineTest {
    private var ids = 0
    private var online = true
    private var voice = true
    private val m = AssistantMachine(newId = { "req-${++ids}" }, voiceReplies = { voice }, online = { online })

    private fun AssistantState.on(vararg events: Event): Pair<AssistantState, List<Effect>> {
        var s = this
        val effects = mutableListOf<Effect>()
        events.forEach { e -> m.reduce(s, e).also { s = it.state; effects += it.effects } }
        return s to effects
    }

    private val high = PendingAction(kind = "approval", id = "a1", action = "confirm_paid_booking", risk = "high", summary = "Book X for ₹1,500", confirmToken = "tok-high-123456789", spokenConfirmAllowed = false)
    private val medium = PendingAction(kind = "approval", id = "a2", action = "send_quotation_request", risk = "medium", summary = "Send to 2 providers", confirmToken = "tok-med-1234567890", spokenConfirmAllowed = true)
    private val cancel = PendingAction(kind = "cancel_booking", bookingId = "b1", summary = "Cancel the visit on Fri", confirmToken = "tok-cancel-12345678")

    private fun reply(text: String, pending: PendingAction? = null, field: String? = null) =
        VoiceReply(reply = text, command = "new_request", task = TaskCard("t1", "Fix tap", "NEEDS_INFORMATION", "Needs details"), expectingField = field, pendingAction = pending)

    private fun inConfirmation(p: PendingAction): AssistantState {
        val (s, _) = AssistantState().on(Event.MicPressed, Event.Final("show my request"), Event.TurnSucceeded(reply("Approve?", p)))
        assertEquals(Phase.CONFIRMATION, s.phase)
        return s
    }

    @Test fun `push to talk listens, shows partials, then sends the final transcript`() {
        val (s1, e1) = AssistantState().on(Event.MicPressed)
        assertEquals(Phase.LISTENING, s1.phase)
        assertTrue(Effect.StartListening in e1)
        val (s2, _) = s1.on(Event.Partial("I need a plum"))
        assertEquals("I need a plum", s2.partial)
        val (s3, e3) = s2.on(Event.Final("I need a plumber tomorrow"))
        assertEquals(Phase.PROCESSING, s3.phase)
        val send = e3.filterIsInstance<Effect.SendTurn>().single()
        assertEquals("I need a plumber tomorrow", send.request.text)
        assertEquals("req-1", send.request.requestId)
    }

    @Test fun `wake word starts listening and interrupts speech`() {
        val (s, e) = AssistantState().on(Event.WakeDetected)
        assertEquals(Phase.WAKE, s.phase)
        assertTrue(Effect.StopSpeaking in e && Effect.StartListening in e)
        assertEquals(Phase.LISTENING, s.on(Event.ListeningStarted).first.phase)
    }

    @Test fun `wake word is ignored while a request is in flight`() {
        val (busy, _) = AssistantState().on(Event.MicPressed, Event.Final("find a plumber"))
        val (s, e) = busy.on(Event.WakeDetected)
        assertEquals(Phase.PROCESSING, s.phase)
        assertTrue(e.isEmpty())
    }

    @Test fun `a clarifying question is spoken, then SwaDe listens for the answer with the task context`() {
        val (s1, e1) = AssistantState().on(Event.MicPressed, Event.Final("my AC isn't cooling"), Event.TurnSucceeded(reply("Where should the provider come?", field = "location")))
        assertEquals(Phase.SPEAKING, s1.phase)
        assertTrue(e1.any { it is Effect.Speak })
        val (s2, e2) = s1.on(Event.SpeakingDone)
        assertEquals(Phase.LISTENING, s2.phase)
        assertTrue(Effect.StartListening in e2)
        val (_, e3) = s2.on(Event.Final("Amrutdham, Nashik"))
        val req = e3.filterIsInstance<Effect.SendTurn>().single().request
        assertEquals("t1", req.taskId)
        assertEquals("location", req.expectingField)
    }

    @Test fun `without voice replies the answer is shown, not spoken`() {
        voice = false
        val (s, e) = AssistantState().on(Event.MicPressed, Event.Final("help"), Event.TurnSucceeded(reply("I can help with…")))
        assertEquals(Phase.COMPLETED, s.phase)
        assertTrue(e.none { it is Effect.Speak })
    }

    @Test fun `retry after a network failure reuses the same request id (no duplicate task)`() {
        val (s1, e1) = AssistantState().on(Event.MicPressed, Event.Final("find an electrician"))
        val first = e1.filterIsInstance<Effect.SendTurn>().single().request
        val (s2, _) = s1.on(Event.TurnFailed(ApiFailure.Network()))
        assertEquals(Phase.OFFLINE, s2.phase)
        assertTrue(s2.retryable)
        val (s3, e3) = s2.on(Event.Retry)
        assertEquals(Phase.PROCESSING, s3.phase)
        assertEquals(first.requestId, e3.filterIsInstance<Effect.SendTurn>().single().request.requestId)
    }

    @Test fun `offline - nothing is sent`() {
        online = false
        val (s, e) = AssistantState().on(Event.Typed("find a plumber"))
        assertEquals(Phase.OFFLINE, s.phase)
        assertTrue(e.none { it is Effect.SendTurn })
        val (s2, e2) = AssistantState().on(Event.MicPressed)
        assertEquals(Phase.OFFLINE, s2.phase)
        assertTrue(Effect.StartListening !in e2)
    }

    @Test fun `going offline while listening stops the microphone`() {
        val (listening, _) = AssistantState().on(Event.MicPressed)
        val (s, e) = listening.on(Event.Connectivity(false))
        assertEquals(Phase.OFFLINE, s.phase)
        assertTrue(Effect.StopListening in e)
    }

    @Test fun `typed text is the same path as speech`() {
        val (s, e) = AssistantState().on(Event.Typed("  show my quotes "))
        assertEquals(Phase.PROCESSING, s.phase)
        assertEquals("show my quotes", e.filterIsInstance<Effect.SendTurn>().single().request.text)
    }

    @Test fun `speech errors are explained, and no speech never sends anything`() {
        val (s, e) = AssistantState().on(Event.MicPressed, Event.SpeechError(SpeechFailure.NO_MATCH))
        assertEquals(Phase.ERROR, s.phase)
        assertTrue(s.message!!.contains("didn't hear"))
        assertTrue(e.none { it is Effect.SendTurn })
        assertEquals(Phase.PERMISSION, AssistantState().on(Event.MicPressed, Event.SpeechError(SpeechFailure.PERMISSION)).first.phase)
        assertEquals(Phase.OFFLINE, AssistantState().on(Event.MicPressed, Event.SpeechError(SpeechFailure.NETWORK)).first.phase)
        assertTrue(AssistantState().on(Event.MicPressed, Event.SpeechError(SpeechFailure.LANGUAGE)).first.message!!.contains("language"))
    }

    @Test fun `high risk - a spoken yes never confirms`() {
        val s = inConfirmation(high)
        val (listening, _) = s.on(Event.MicPressed)
        assertTrue(listening.listeningForConfirmation)
        val (after, e) = listening.on(Event.Final("yes"))
        assertEquals(Phase.CONFIRMATION, after.phase)
        assertTrue(e.none { it is Effect.Execute })
        assertTrue(after.hint!!.contains("on screen"))
    }

    @Test fun `high risk - a tap without the acknowledgement does nothing`() {
        val (s, e) = inConfirmation(high).on(Event.ConfirmTapped(acknowledged = false))
        assertEquals(Phase.CONFIRMATION, s.phase)
        assertTrue(e.none { it is Effect.Execute })
    }

    @Test fun `high risk - tap plus acknowledgement executes exactly that action`() {
        val (s, e) = inConfirmation(high).on(Event.ConfirmTapped(acknowledged = true))
        assertEquals(Phase.EXECUTING, s.phase)
        val exec = e.filterIsInstance<Effect.Execute>().single().request
        assertEquals(high, exec.action)
        assertTrue(exec.confirm && exec.acknowledged)
        assertEquals(ConfirmVia.TAP, exec.via)
    }

    @Test fun `medium risk - an explicit spoken yes confirms by voice`() {
        val (listening, _) = inConfirmation(medium).on(Event.MicPressed)
        val (s, e) = listening.on(Event.Final("yes go ahead"))
        assertEquals(Phase.EXECUTING, s.phase)
        assertEquals(ConfirmVia.VOICE, e.filterIsInstance<Effect.Execute>().single().request.via)
    }

    @Test fun `unclear speech is never taken as a yes`() {
        for (said in listOf("yes but wait", "maybe", "I think so", "yeah sure why not", "okay")) {
            val (listening, _) = inConfirmation(medium).on(Event.MicPressed)
            val (s, e) = listening.on(Event.Final(said))
            assertEquals(said, Phase.CONFIRMATION, s.phase)
            assertTrue(said, e.none { it is Effect.Execute })
        }
    }

    @Test fun `no by voice declines an approval on the server`() {
        val (listening, _) = inConfirmation(high).on(Event.MicPressed)
        val (s, e) = listening.on(Event.Final("no thanks"))
        assertEquals(Phase.EXECUTING, s.phase)
        val exec = e.filterIsInstance<Effect.Execute>().single().request
        assertFalse(exec.confirm)
    }

    @Test fun `declining a booking change just dismisses it (nothing sent)`() {
        val (s, e) = inConfirmation(cancel).on(Event.DeclineTapped)
        assertEquals(Phase.COMPLETED, s.phase)
        assertNull(s.pending)
        assertTrue(e.none { it is Effect.Execute })
    }

    @Test fun `booking cancel needs the acknowledgement`() {
        assertTrue(inConfirmation(cancel).on(Event.ConfirmTapped(false)).second.none { it is Effect.Execute })
        assertTrue(inConfirmation(cancel).on(Event.ConfirmTapped(true)).second.any { it is Effect.Execute })
    }

    @Test fun `double tap on confirm executes once`() {
        val (s, e) = inConfirmation(high).on(Event.ConfirmTapped(true), Event.ConfirmTapped(true))
        assertEquals(Phase.EXECUTING, s.phase)
        assertEquals(1, e.count { it is Effect.Execute })
    }

    @Test fun `a stale confirmation (conflict) drops the pending action and says nothing was done`() {
        val (executing, _) = inConfirmation(high).on(Event.ConfirmTapped(true))
        val (s, _) = executing.on(Event.ExecutionFailed(ApiFailure.Server(409, "CONFLICT", "This request changed.")))
        assertEquals(Phase.ERROR, s.phase)
        assertNull(s.pending)
        assertTrue(s.message!!.contains("Nothing was done"))
    }

    @Test fun `execution retry after a network failure reuses the request id`() {
        val (executing, e1) = inConfirmation(high).on(Event.ConfirmTapped(true))
        val id = e1.filterIsInstance<Effect.Execute>().single().request.requestId
        val (offline, _) = executing.on(Event.ExecutionFailed(ApiFailure.Network()))
        assertTrue(offline.retryable)
        val (_, e2) = offline.on(Event.Retry)
        assertEquals(id, e2.filterIsInstance<Effect.Execute>().single().request.requestId)
    }

    @Test fun `server asks for on-screen confirmation - stays in confirmation`() {
        val (executing, _) = inConfirmation(medium).on(Event.ConfirmTapped(false))
        val (s, _) = executing.on(Event.ExecutionFailed(ApiFailure.Server(428, "CONFIRMATION_REQUIRED", "This needs your confirmation on screen.")))
        assertEquals(Phase.CONFIRMATION, s.phase)
        assertEquals(medium, s.pending)
    }

    @Test fun `success clears the pending action`() {
        val (executing, _) = inConfirmation(medium).on(Event.ConfirmTapped(false))
        val (s, _) = executing.on(Event.ExecutionSucceeded("Done."))
        assertEquals(Phase.COMPLETED, s.phase)
        assertNull(s.pending)
    }

    @Test fun `stop keeps the conversation, cancel resets it without deciding anything`() {
        val s = inConfirmation(high)
        val (stopped, e1) = s.on(Event.Stop)
        assertEquals(Phase.CONFIRMATION, stopped.phase)
        assertTrue(Effect.StopSpeaking in e1)
        val (cancelled, e2) = s.on(Event.Cancel)
        assertEquals(Phase.IDLE, cancelled.phase)
        assertNull(cancelled.pending)
        assertNull(cancelled.taskId)
        assertTrue(e2.none { it is Effect.Execute })
    }

    @Test fun `stale results after cancel are ignored`() {
        val (processing, _) = AssistantState().on(Event.Typed("find a plumber"))
        val (cancelled, _) = processing.on(Event.Cancel)
        assertEquals(Phase.IDLE, cancelled.on(Event.TurnSucceeded(reply("late"))).first.phase)
    }

    @Test fun `expired session signs out`() {
        val (processing, _) = AssistantState().on(Event.Typed("find a plumber"))
        assertTrue(Effect.SignedOut in processing.on(Event.TurnFailed(ApiFailure.Unauthenticated())).second)
    }

    @Test fun `rate limits are explained and retryable`() {
        val (processing, _) = AssistantState().on(Event.Typed("find a plumber"))
        val (s, _) = processing.on(Event.TurnFailed(ApiFailure.Server(429, "RATE_LIMITED", "Too many requests.", 30)))
        assertEquals(Phase.ERROR, s.phase)
        assertTrue(s.retryable)
    }

    @Test fun `handoff is kept for steps that need the website`() {
        val r = reply("Pick providers on the website").copy(handoff = Handoff("Choose providers", "/app/tasks/t1"))
        val (s, _) = AssistantState().on(Event.Typed("status"), Event.TurnSucceeded(r))
        assertEquals("/app/tasks/t1", s.handoff?.path)
    }

    @Test fun `history is capped and can be cleared`() {
        var s = AssistantState()
        repeat(40) { s = m.reduce(m.reduce(s, Event.Typed("hello $it")).state, Event.TurnSucceeded(reply("hi"))).state.copy(phase = Phase.IDLE) }
        assertEquals(30, s.history.size)
        assertTrue(m.reduce(s, Event.ClearHistory).state.history.isEmpty())
    }
}
