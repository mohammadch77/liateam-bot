package ir.avina.support;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

public class SupportPushService extends Service {
    public static final String CHANNEL_SERVICE = "lumina_support_service_v2";
    public static final String CHANNEL_ALERTS = "lumina_support_alerts_v2";
    private static final int FG_ID = 1001;
    private static final AtomicInteger NOTIF_SEQ = new AtomicInteger(2000);
    private final AtomicBoolean running = new AtomicBoolean(false);
    private Thread workerThread;
    private volatile HttpURLConnection activeConn;

    public static Uri getAlertSoundUri(Context ctx) {
        return Uri.parse("android.resource://" + ctx.getPackageName() + "/" + R.raw.lumina_notify);
    }

    public static void playChimeNow(Context ctx) {
        try {
            MediaPlayer mp = new MediaPlayer();
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            mp.setAudioAttributes(attrs);
            mp.setDataSource(ctx, getAlertSoundUri(ctx));
            mp.setOnCompletionListener(MediaPlayer::release);
            mp.setOnErrorListener((player, what, extra) -> {
                player.release();
                return true;
            });
            mp.prepare();
            mp.start();
        } catch (Exception e) {
            try {
                Uri fallback = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
                Ringtone r = RingtoneManager.getRingtone(ctx, fallback);
                if (r != null) r.play();
            } catch (Exception ignored) {
            }
        }
    }

    public static void ensureChannels(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        // Clean up legacy channel IDs from v1 so user sees clean LuminaCare channels
        try {
            nm.deleteNotificationChannel("avina_support_service");
            nm.deleteNotificationChannel("avina_support_alerts");
        } catch (Exception ignored) {
        }

        NotificationChannel serviceCh = new NotificationChannel(
            CHANNEL_SERVICE,
            "اتصال پس‌زمینه پشتیبانی لومینا",
            NotificationManager.IMPORTANCE_MIN
        );
        serviceCh.setShowBadge(false);
        nm.createNotificationChannel(serviceCh);

        NotificationChannel alertCh = new NotificationChannel(
            CHANNEL_ALERTS,
            "پیام‌های جدید مشتریان لومینا",
            NotificationManager.IMPORTANCE_HIGH
        );
        alertCh.enableVibration(true);
        alertCh.setVibrationPattern(new long[]{0, 260, 120, 260});
        alertCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        Uri sound = getAlertSoundUri(ctx);
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        alertCh.setSound(sound, attrs);
        nm.createNotificationChannel(alertCh);
    }

    public static void startIfLoggedIn(Context ctx) {
        String token = AppPrefs.getSessionToken(ctx);
        if (token == null || token.isEmpty()) return;
        ensureChannels(ctx);
        Intent intent = new Intent(ctx, SupportPushService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ctx.startForegroundService(intent);
        } else {
            ctx.startService(intent);
        }
    }

    public static void stopServiceNow(Context ctx) {
        ctx.stopService(new Intent(ctx, SupportPushService.class));
    }

    public static void showAlertNotification(Context ctx, String title, String body, String conversationId) {
        ensureChannels(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent openIntent = new Intent(ctx, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (conversationId != null && !conversationId.isEmpty()) {
            openIntent.putExtra("conv_id", conversationId);
        }
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(ctx, NOTIF_SEQ.incrementAndGet(), openIntent, piFlags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(ctx, CHANNEL_ALERTS)
            : new Notification.Builder(ctx);

        b.setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setColor(0xFF7A1242)
            .setVisibility(Notification.VISIBILITY_PUBLIC);

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            b.setPriority(Notification.PRIORITY_HIGH)
             .setSound(getAlertSoundUri(ctx))
             .setVibrate(new long[]{0, 260, 120, 260});
        }

        int notifId = (conversationId != null && !conversationId.isEmpty())
            ? Math.abs(conversationId.hashCode()) + 3000
            : NOTIF_SEQ.incrementAndGet();
        nm.notify(notifId, b.build());
    }

    public static void showTestNotification(Context ctx) {
        showAlertNotification(
            ctx,
            "پشتیبانی آنلاین لومینا",
            "پوش نوتیفیکیشن اندروید با صدای اختصاصی فعال است! پیام‌های جدید مشتریان حتی در پس‌زمینه فوری اعلام می‌شوند.",
            null
        );
        playChimeNow(ctx);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureChannels(this);
        String token = AppPrefs.getSessionToken(this);
        if (token == null || token.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(this, 1001, openIntent, piFlags);

        Notification.Builder nb = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_SERVICE)
            : new Notification.Builder(this);

        String op = AppPrefs.getOperatorName(this);
        nb.setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("پشتیبانی آنلاین لومینا فعال است")
            .setContentText(op.isEmpty() ? "آماده دریافت پیام‌های جدید مشتریان" : ("اپراتور: " + op))
            .setOngoing(true)
            .setContentIntent(pi)
            .setColor(0xFF7A1242);

        startForeground(FG_ID, nb.build());

        if (running.compareAndSet(false, true)) {
            workerThread = new Thread(this::sseLoop, "LuminaPushSSE");
            workerThread.start();
        }
        return START_STICKY;
    }

    private void sseLoop() {
        long backoffMs = 2000;
        while (running.get()) {
            String token = AppPrefs.getSessionToken(this);
            if (token == null || token.isEmpty()) {
                stopSelf();
                return;
            }
            String server = AppPrefs.getServerUrl(this);
            HttpURLConnection conn = null;
            try {
                URL url = new URL(server + "/api/support-app/push/stream");
                conn = (HttpURLConnection) url.openConnection();
                activeConn = conn;
                if (conn instanceof HttpsURLConnection && AppPrefs.isIpHost(server)) {
                    applyStagingTrust((HttpsURLConnection) conn);
                }
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(70000);
                conn.setRequestProperty("Accept", "text/event-stream");
                conn.setRequestProperty("Cache-Control", "no-cache");
                conn.setRequestProperty("Authorization", "Bearer " + token);

                // If staging Nginx uses Basic Auth, pass Cookie header or Basic Auth if needed.
                // Note: Authorization is used by Bearer; also pass session cookie `sid` / `__Host-sid` for compatibility!
                conn.setRequestProperty("Cookie", "sid=" + token + "; __Host-sid=" + token);
                String bUser = AppPrefs.getBasicUser(this);
                String bPass = AppPrefs.getBasicPass(this);
                if (!bUser.isEmpty()) {
                    String creds = Base64.encodeToString((bUser + ":" + bPass).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
                    conn.setRequestProperty("Authorization", "Basic " + creds);
                }

                int code = conn.getResponseCode();
                if (code == 401 || code == 403) {
                    // Session revoked or expired
                    Thread.sleep(15000);
                    continue;
                }
                if (code != 200) {
                    Thread.sleep(backoffMs);
                    backoffMs = Math.min(backoffMs * 2, 30000);
                    continue;
                }

                backoffMs = 2000;
                InputStream is = conn.getInputStream();
                BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
                String eventName = null;
                StringBuilder dataBuf = new StringBuilder();
                String line;
                while (running.get() && (line = reader.readLine()) != null) {
                    if (line.startsWith(":")) continue;
                    if (line.isEmpty()) {
                        if (eventName != null && dataBuf.length() > 0) {
                            handleSseEvent(eventName, dataBuf.toString());
                        }
                        eventName = null;
                        dataBuf.setLength(0);
                    } else if (line.startsWith("event:")) {
                        eventName = line.substring(6).trim();
                    } else if (line.startsWith("data:")) {
                        if (dataBuf.length() > 0) dataBuf.append('\n');
                        dataBuf.append(line.substring(5).trim());
                    }
                }
            } catch (Exception ignored) {
                try {
                    Thread.sleep(backoffMs);
                } catch (InterruptedException ie) {
                    break;
                }
                backoffMs = Math.min(backoffMs * 2, 30000);
            } finally {
                if (conn != null) conn.disconnect();
                activeConn = null;
            }
        }
    }

    private void handleSseEvent(String eventName, String rawJson) {
        try {
            JSONObject env = new JSONObject(rawJson);
            JSONObject payload = env.optJSONObject("payload");
            if (payload == null) return;
            String convId = env.optString("conversationId", "");

            if ("message.sent".equals(eventName)) {
                JSONObject msg = payload.optJSONObject("message");
                JSONObject conv = payload.optJSONObject("conversation");
                if (msg == null) return;
                String senderType = msg.optString("senderType", "");
                if (!"visitor".equals(senderType)) return;

                String visitorName = "بازدیدکننده جدید";
                if (conv != null) {
                    JSONObject v = conv.optJSONObject("visitor");
                    if (v != null) {
                        String n = v.optString("name", "").trim();
                        String m = v.optString("mobile", "").trim();
                        if (!n.isEmpty()) visitorName = n;
                        else if (!m.isEmpty()) visitorName = m;
                        else visitorName = "بازدیدکننده #" + v.optString("id", "");
                    }
                }
                String type = msg.optString("type", "text");
                String preview;
                if ("image".equals(type)) preview = "📷 تصویر جدید ارسال شد";
                else if ("audio".equals(type)) preview = "🎤 پیام صوتی جدید";
                else if ("file".equals(type)) preview = "📎 فایل: " + msg.optString("attachmentName", "پیوست");
                else preview = msg.optString("body", "پیام جدید");

                showAlertNotification(this, "پیام جدید از " + visitorName, preview, convId);
            } else if ("conversation.assigned".equals(eventName)) {
                JSONObject conv = payload.optJSONObject("conversation");
                String visitorName = "مشتری";
                if (conv != null && conv.optJSONObject("visitor") != null) {
                    String n = conv.optJSONObject("visitor").optString("name", "").trim();
                    if (!n.isEmpty()) visitorName = n;
                }
                showAlertNotification(this, "گفتگوی جدید ارجاع شد", "مشتری: " + visitorName, convId);
            }
        } catch (Exception ignored) {
        }
    }

    private static void applyStagingTrust(HttpsURLConnection conn) {
        try {
            TrustManager[] tm = new TrustManager[]{
                new X509TrustManager() {
                    public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                    public void checkClientTrusted(X509Certificate[] c, String a) {}
                    public void checkServerTrusted(X509Certificate[] c, String a) {}
                }
            };
            SSLContext sc = SSLContext.getInstance("TLS");
            sc.init(null, tm, new SecureRandom());
            conn.setSSLSocketFactory(sc.getSocketFactory());
            conn.setHostnameVerifier((h, s) -> true);
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onDestroy() {
        running.set(false);
        HttpURLConnection c = activeConn;
        if (c != null) c.disconnect();
        if (workerThread != null) workerThread.interrupt();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
