package app.swade.android.wake

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import app.swade.android.MainActivity
import app.swade.android.R
import app.swade.android.SwadeApp

/**
 * Opt-in "Hey SwaDe" listening as a visible microphone foreground service:
 *  - started only by the user from the app (never at boot, never by itself:
 *    START_NOT_STICKY, no boot receiver);
 *  - a persistent notification says it's listening, with a Stop button;
 *  - audio is analysed on the device by the wake-word engine and discarded;
 *    nothing is recorded or sent until the user talks to SwaDe.
 * Android doesn't let a background app open screens, so a detection while
 * SwaDe isn't visible shows a "Tap to talk" notification instead.
 */
class WakeWordService : Service() {
    private val controller get() = (application as SwadeApp).graph.wake
    private val main = Handler(Looper.getMainLooper())

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> begin()
            ACTION_PAUSE -> pause()
            ACTION_RESUME -> resume()
            ACTION_STOP -> finish(WakeStatus.Off)
            else -> finish(WakeStatus.Off) // restarted without an explicit request: don't listen
        }
        return START_NOT_STICKY
    }

    private fun begin() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            finish(WakeStatus.Failed("Microphone permission is off, so SwaDe can't listen for its name."))
            return
        }
        createChannels()
        try {
            ServiceCompat.startForeground(
                this,
                LISTENING_ID,
                listeningNotification(),
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0,
            )
        } catch (e: Exception) {
            // Android 14: microphone services can only start while the app is visible.
            finish(WakeStatus.Failed("Android only allows SwaDe to start listening while the app is open."))
            return
        }
        listen()
    }

    private fun listen() {
        try {
            controller.engine.start(onDetected = { main.post(::onDetected) }, onError = { reason -> main.post { finish(WakeStatus.Failed(reason)) } })
            controller.report(WakeStatus.Listening)
        } catch (e: WakeWordError) {
            finish(WakeStatus.Failed(e.message ?: "The wake word couldn't start."))
        }
    }

    private fun pause() {
        controller.engine.stop()
        controller.report(WakeStatus.Paused)
    }

    private fun resume() = listen()

    private fun onDetected() {
        if (controller.appVisible) {
            controller.detected()
        } else if (NotificationManagerCompat.from(this).areNotificationsEnabled()) {
            val open = PendingIntent.getActivity(
                this, 1,
                Intent(this, MainActivity::class.java).setAction(MainActivity.ACTION_TALK).putExtra(MainActivity.EXTRA_NONCE, controller.talkNonce).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val n = NotificationCompat.Builder(this, HEARD_CHANNEL)
                .setSmallIcon(R.drawable.ic_mic)
                .setContentTitle(getString(R.string.heard_notification_title))
                .setContentText(getString(R.string.heard_notification_text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setAutoCancel(true)
                .setTimeoutAfter(15_000)
                .setContentIntent(open)
                .build()
            runCatching { NotificationManagerCompat.from(this).notify(HEARD_ID, n) }
        }
    }

    private fun finish(status: WakeStatus) {
        controller.engine.stop()
        controller.report(status)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        controller.engine.stop()
        if (controller.status.value !is WakeStatus.Failed) controller.report(WakeStatus.Off)
        super.onDestroy()
    }

    private fun listeningNotification(): Notification {
        val stop = PendingIntent.getService(this, 2, Intent(this, WakeWordService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        val open = PendingIntent.getActivity(this, 3, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, LISTENING_CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setContentTitle(getString(R.string.wake_notification_title))
            .setContentText(getString(R.string.wake_notification_text))
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(open)
            .addAction(0, getString(R.string.wake_notification_stop), stop)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    private fun createChannels() {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(LISTENING_CHANNEL, getString(R.string.wake_channel_name), NotificationManager.IMPORTANCE_LOW).apply { description = getString(R.string.wake_channel_desc) },
        )
        nm.createNotificationChannel(
            NotificationChannel(HEARD_CHANNEL, getString(R.string.heard_channel_name), NotificationManager.IMPORTANCE_HIGH).apply { description = getString(R.string.heard_channel_desc) },
        )
    }

    companion object {
        const val ACTION_START = "app.swade.android.wake.START"
        const val ACTION_STOP = "app.swade.android.wake.STOP"
        const val ACTION_PAUSE = "app.swade.android.wake.PAUSE"
        const val ACTION_RESUME = "app.swade.android.wake.RESUME"
        private const val LISTENING_CHANNEL = "wake_listening"
        private const val HEARD_CHANNEL = "wake_heard"
        private const val LISTENING_ID = 41
        private const val HEARD_ID = 42
    }
}
