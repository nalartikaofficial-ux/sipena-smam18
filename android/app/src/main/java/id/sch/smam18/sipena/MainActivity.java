package id.sch.smam18.sipena;

import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends BridgeActivity {

    private static final String JS_BRIDGE_NAME = "ExambroNative";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean alarmRunning = new AtomicBoolean(false);

    private AudioManager audioManager;
    private Thread sirenThread;
    private volatile AudioTrack currentAudioTrack = null;

    private volatile boolean authorizedExit = false;
    private volatile boolean alarmActive = false;
    private volatile boolean lockTaskPromptGrace = false;
    private volatile boolean hasEverFocused = false;
    private volatile int violationCount = 0;
    private volatile String lastViolationTime = "";
    private volatile String lastViolationReason = "";

    private int previousMusicVolume = -1;
    private int previousAlarmVolume = -1;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        // 1. Prevent screenshots & screen recording + keep screen awake
        Window window = getWindow();
        if (window != null) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                window.setAttributes(lp);
            }
        }

        // 2. Apply Fullscreen Immersive Sticky
        applyImmersiveSticky();

        // 3. Register JavaScript Interface for Exambro Toolbar
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new ExambroBridge(), JS_BRIDGE_NAME);
        }

        // 4. Intercept physical/gesture Back button -> trigger Exit Token dialog
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                dispatchJs("if (typeof window.__exambroOnBackPressed === 'function') { window.__exambroOnBackPressed(); }");
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "Keluar aplikasi terkunci. Masukkan Token Pengawas.",
                        Toast.LENGTH_SHORT
                ).show());
            }
        });

        // 5. Request Lock Task / Screen Pinning shortly after activity opens
        mainHandler.postDelayed(this::tryStartLockTask, 600);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (authorizedExit) {
            return;
        }
        applyImmersiveSticky();

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new ExambroBridge(), JS_BRIDGE_NAME);
        }

        if (alarmActive) {
            ensureMaxVolume();
            startSirenLoop();
            notifyViolationToWeb();
        }
    }

    @Override
    public void onPause() {
        super.onPause();

        // Do not alarm if exiting with valid supervisor token or during initial OS pinning dialog
        if (authorizedExit || lockTaskPromptGrace || !hasEverFocused) {
            return;
        }

        triggerViolation("Meninggalkan aplikasi / menekan Home atau Recent");
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hasEverFocused = true;
            lockTaskPromptGrace = false;
            applyImmersiveSticky();
            if (alarmActive) {
                notifyViolationToWeb();
            }
        }
    }

    @Override
    public void onDestroy() {
        stopSirenLoop();
        mainHandler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private void applyImmersiveSticky() {
        Window window = getWindow();
        if (window == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            View decorView = window.getDecorView();
            //noinspection deprecation
            decorView.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }

    private void tryStartLockTask() {
        if (authorizedExit) return;
        try {
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            if (am != null && am.getLockTaskModeState() == ActivityManager.LOCK_TASK_MODE_NONE) {
                lockTaskPromptGrace = true;
                startLockTask();
                // Clear grace window after OS pinning dialog settles
                mainHandler.postDelayed(() -> lockTaskPromptGrace = false, 2500);
            }
        } catch (Exception ignored) {
            lockTaskPromptGrace = false;
        }
    }

    private void triggerViolation(String reason) {
        if (authorizedExit) return;
        violationCount += 1;
        lastViolationReason = reason;
        lastViolationTime = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date());
        alarmActive = true;

        ensureMaxVolume();
        startSirenLoop();
        notifyViolationToWeb();
    }

    private void ensureMaxVolume() {
        if (audioManager == null) return;
        try {
            if (previousMusicVolume < 0) {
                previousMusicVolume = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
            }
            if (previousAlarmVolume < 0) {
                previousAlarmVolume = audioManager.getStreamVolume(AudioManager.STREAM_ALARM);
            }
            int maxMusic = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int maxAlarm = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM);
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, maxMusic, 0);
            audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxAlarm, 0);
        } catch (SecurityException ignored) {
            // Device policy / DND may restrict modifying certain streams
        } catch (Exception ignored) {
        }
    }

    private void restoreVolumes() {
        if (audioManager == null) return;
        try {
            if (previousMusicVolume >= 0) {
                audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, previousMusicVolume, 0);
                previousMusicVolume = -1;
            }
            if (previousAlarmVolume >= 0) {
                audioManager.setStreamVolume(AudioManager.STREAM_ALARM, previousAlarmVolume, 0);
                previousAlarmVolume = -1;
            }
        } catch (Exception ignored) {
        }
    }

    private synchronized void startSirenLoop() {
        if (authorizedExit || alarmRunning.get()) return;
        alarmRunning.set(true);

        sirenThread = new Thread(() -> {
            final int sampleRate = 22050;
            final int chunkSamples = sampleRate / 10; // 100ms chunks
            final short[] buffer = new short[chunkSamples];
            AudioTrack track = null;

            try {
                int minBuf = AudioTrack.getMinBufferSize(
                        sampleRate,
                        AudioFormat.CHANNEL_OUT_MONO,
                        AudioFormat.ENCODING_PCM_16BIT
                );
                int bufferSize = Math.max(minBuf, chunkSamples * 2);

                AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();

                AudioFormat format = new AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(sampleRate)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build();

                track = new AudioTrack.Builder()
                        .setAudioAttributes(attrs)
                        .setAudioFormat(format)
                        .setBufferSizeInBytes(bufferSize)
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .build();

                currentAudioTrack = track;
                track.play();

                double phase = 0.0;
                long sampleCounter = 0;

                while (alarmRunning.get() && !authorizedExit && !Thread.currentThread().isInterrupted()) {
                    ensureMaxVolume();
                    for (int i = 0; i < chunkSamples; i++) {
                        // Alternating emergency siren sweep (850 Hz <-> 1350 Hz)
                        double cycle = (sampleCounter % (sampleRate * 0.8)) / (sampleRate * 0.8);
                        double freq = cycle < 0.5 ? 850.0 + (cycle * 1000.0) : 1350.0 - ((cycle - 0.5) * 1000.0);
                        phase += 2.0 * Math.PI * freq / sampleRate;
                        double val = Math.sin(phase);
                        // Hard-clip slightly for louder perceived alarm siren
                        val = Math.max(-1.0, Math.min(1.0, val * 1.4));
                        buffer[i] = (short) (val * Short.MAX_VALUE);
                        sampleCounter++;
                    }
                    if (!alarmRunning.get() || authorizedExit) break;
                    track.write(buffer, 0, chunkSamples);
                }
            } catch (Exception ignored) {
            } finally {
                if (track != null) {
                    try {
                        track.pause();
                    } catch (Exception ignored) {
                    }
                    try {
                        track.flush();
                    } catch (Exception ignored) {
                    }
                    try {
                        track.stop();
                    } catch (Exception ignored) {
                    }
                    try {
                        track.release();
                    } catch (Exception ignored) {
                    }
                }
                if (currentAudioTrack == track) {
                    currentAudioTrack = null;
                }
                alarmRunning.set(false);
            }
        }, "ExambroSirenThread");
        sirenThread.setDaemon(true);
        sirenThread.start();
    }

    private synchronized void stopSirenLoop() {
        alarmRunning.set(false);
        alarmActive = false;

        AudioTrack track = currentAudioTrack;
        currentAudioTrack = null;
        if (track != null) {
            try {
                track.pause();
            } catch (Exception ignored) {
            }
            try {
                track.flush();
            } catch (Exception ignored) {
            }
            try {
                track.stop();
            } catch (Exception ignored) {
            }
            try {
                track.release();
            } catch (Exception ignored) {
            }
        }

        if (sirenThread != null) {
            try {
                sirenThread.interrupt();
            } catch (Exception ignored) {
            }
            sirenThread = null;
        }
        restoreVolumes();
    }

    private void notifyViolationToWeb() {
        String safeReason = lastViolationReason.replace("'", "\\'");
        String safeTime = lastViolationTime.replace("'", "\\'");
        String js = "if (typeof window.__exambroOnViolation === 'function') { "
                + "window.__exambroOnViolation(" + violationCount + ", '" + safeTime + "', '" + safeReason + "'); }";
        dispatchJs(js);
    }

    private void dispatchJs(String script) {
        mainHandler.post(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(script, null);
                }
            } catch (Exception ignored) {
            }
        });
    }

    public class ExambroBridge {
        @JavascriptInterface
        public boolean isNative() {
            return true;
        }

        @JavascriptInterface
        public void startAlarm(String reason) {
            if (authorizedExit) return;
            runOnUiThread(() -> triggerViolation(
                    (reason == null || reason.trim().isEmpty())
                            ? "Pelanggaran terdeteksi"
                            : reason.trim()
            ));
        }

        @JavascriptInterface
        public void stopAlarm() {
            alarmActive = false;
            stopSirenLoop();
        }

        @JavascriptInterface
        public void resetViolations() {
            alarmActive = false;
            stopSirenLoop();
            lastViolationReason = "";
        }

        @JavascriptInterface
        public boolean isAlarmActive() {
            return alarmActive;
        }

        @JavascriptInterface
        public int getViolationCount() {
            return violationCount;
        }

        @JavascriptInterface
        public String getLastViolationTime() {
            return lastViolationTime;
        }

        @JavascriptInterface
        public String getLastViolationReason() {
            return lastViolationReason;
        }

        @JavascriptInterface
        public void startLockTaskMode() {
            runOnUiThread(MainActivity.this::tryStartLockTask);
        }

        @JavascriptInterface
        public void reloadPage() {
            runOnUiThread(() -> {
                try {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().reload();
                    }
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void exitApp() {
            authorizedExit = true;
            alarmActive = false;
            stopSirenLoop();
            runOnUiThread(() -> {
                try {
                    stopLockTask();
                } catch (Exception ignored) {
                }
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        finishAndRemoveTask();
                    } else {
                        finishAffinity();
                    }
                } catch (Exception ignored) {
                    finishAffinity();
                }
            });
        }
    }
}
