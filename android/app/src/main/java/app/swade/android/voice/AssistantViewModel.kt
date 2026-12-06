package app.swade.android.voice

import app.swade.android.net.turn
import app.swade.android.net.decide
import app.swade.android.net.cancelBooking
import app.swade.android.net.respondToProposal
import android.Manifest
import android.app.Application
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.swade.android.SwadeApp
import app.swade.android.net.ApiFailure
import app.swade.android.net.CancelBookingBody
import app.swade.android.net.DecideBody
import app.swade.android.net.ProposalBody
import app.swade.android.net.TurnBody
import app.swade.android.speech.SpeechCallbacks
import app.swade.android.speech.SpeechInput
import app.swade.android.speech.SpeechOutput
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.util.UUID

/** Runs the [AssistantMachine]: feeds it events and performs its effects. */
class AssistantViewModel(app: Application) : AndroidViewModel(app) {
    private val graph = (app as SwadeApp).graph
    private val speechIn = SpeechInput(app)
    private val speechOut = SpeechOutput(app)
    private val machine = AssistantMachine(
        newId = { UUID.randomUUID().toString() },
        voiceReplies = { graph.settings.settings.value.voiceReplies },
        online = { graph.connectivity.online.value },
    )

    private val _state = MutableStateFlow(AssistantState())
    val state: StateFlow<AssistantState> = _state.asStateFlow()

    private val _level = MutableStateFlow(0f)
    /** Microphone input level for the listening animation (not stored). */
    val level: StateFlow<Float> = _level.asStateFlow()

    val speechAvailable: Boolean get() = speechIn.available

    init {
        viewModelScope.launch { graph.wake.detections.collect { dispatch(Event.WakeDetected) } }
        viewModelScope.launch { graph.connectivity.online.collect { dispatch(Event.Connectivity(it)) } }
        viewModelScope.launch {
            graph.settings.settings.collect {
                speechOut.setRate(it.speechRate)
                speechOut.setLocale(it.language)
            }
        }
    }

    fun dispatch(event: Event) {
        val t = machine.reduce(_state.value, event)
        _state.value = t.state
        t.effects.forEach(::perform)
    }

    private fun hasMic() = ContextCompat.checkSelfPermission(getApplication(), Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    private fun perform(effect: Effect) {
        when (effect) {
            Effect.StartListening -> startListening()
            Effect.StopListening -> {
                speechIn.stop()
                _level.value = 0f
                graph.wake.resumeAfterSpeech()
            }
            is Effect.Speak -> speechOut.speak(effect.text) { dispatch(Event.SpeakingDone) }
            Effect.StopSpeaking -> speechOut.stop()
            is Effect.SendTurn -> sendTurn(effect.request)
            is Effect.Execute -> execute(effect.request)
            Effect.SignedOut -> viewModelScope.launch { graph.sessions.drop() }
        }
    }

    private fun startListening() {
        if (!hasMic()) {
            dispatch(Event.MicPermissionMissing)
            return
        }
        graph.wake.pauseForSpeech() // one microphone user at a time
        speechIn.start(graph.settings.settings.value.language, object : SpeechCallbacks {
            override fun onReady() = dispatch(Event.ListeningStarted)
            override fun onPartial(text: String) = dispatch(Event.Partial(text))
            override fun onFinal(text: String) {
                _level.value = 0f
                graph.wake.resumeAfterSpeech()
                dispatch(Event.Final(text))
            }
            override fun onError(failure: SpeechFailure) {
                _level.value = 0f
                graph.wake.resumeAfterSpeech()
                dispatch(Event.SpeechError(failure))
            }
            override fun onLevel(rmsDb: Float) {
                _level.value = ((rmsDb + 2f) / 12f).coerceIn(0f, 1f)
            }
        })
    }

    private fun sendTurn(r: TurnRequest) = viewModelScope.launch {
        try {
            val reply = graph.api.turn(TurnBody(r.text, r.taskId, r.expectingField, graph.settings.settings.value.language, r.requestId))
            dispatch(Event.TurnSucceeded(reply))
        } catch (f: ApiFailure) {
            dispatch(Event.TurnFailed(f))
        }
    }

    private fun execute(r: ExecutionRequest) = viewModelScope.launch {
        val p = r.action
        try {
            val message = when (p.kind) {
                "approval" -> {
                    graph.api.decide(
                        p.id ?: error("approval id"),
                        DecideBody(
                            decision = if (r.confirm) "approve" else "decline",
                            confirmToken = p.confirmToken,
                            via = if (r.via == ConfirmVia.TAP) "tap" else "voice",
                            acknowledgeHighRisk = if (r.acknowledged) true else null,
                            requestId = r.requestId,
                        ),
                    )
                    if (r.confirm) "Done, you approved it. The task shows what happens next." else "Okay, I declined it. Nothing was done."
                }
                "cancel_booking" -> {
                    graph.api.cancelBooking(p.bookingId ?: error("booking id"), CancelBookingBody(p.confirmToken, acknowledge = r.acknowledged, requestId = r.requestId))
                    "Your booking is cancelled, and the provider has been told."
                }
                "accept_time" -> {
                    graph.api.respondToProposal(p.bookingId ?: error("booking id"), ProposalBody(accept = true, confirmToken = p.confirmToken, acknowledge = r.acknowledged, requestId = r.requestId))
                    "Done. The visit is now at the new time."
                }
                else -> throw ApiFailure.Server(400, "VALIDATION", "This app version can't do that yet. Open SwaDe on the web.")
            }
            dispatch(Event.ExecutionSucceeded(message))
        } catch (f: ApiFailure) {
            dispatch(Event.ExecutionFailed(f))
        }
    }

    override fun onCleared() {
        speechIn.stop()
        speechOut.shutdown()
        graph.wake.resumeAfterSpeech()
    }
}
