package ir.avina.support;

import android.content.Context;
import android.content.SharedPreferences;

public final class AppPrefs {
    private static final String PREF = "avina_support_prefs";
    public static final String DEFAULT_SERVER_URL = "https://www.luminacare.ir";

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREF, Context.MODE_PRIVATE);
    }

    public static String getServerUrl(Context ctx) {
        String raw = prefs(ctx).getString("server_url", DEFAULT_SERVER_URL);
        if (raw == null || raw.trim().isEmpty()) return DEFAULT_SERVER_URL;
        raw = raw.trim();
        while (raw.endsWith("/")) raw = raw.substring(0, raw.length() - 1);
        // Auto-migrate phones upgrading from the old staging IP to the production domain
        if (raw.contains("://193.242.208.208")) {
            setServerUrl(ctx, DEFAULT_SERVER_URL);
            return DEFAULT_SERVER_URL;
        }
        return raw;
    }

    public static void setServerUrl(Context ctx, String url) {
        String clean = url == null ? DEFAULT_SERVER_URL : url.trim();
        while (clean.endsWith("/")) clean = clean.substring(0, clean.length() - 1);
        if (clean.isEmpty()) clean = DEFAULT_SERVER_URL;
        prefs(ctx).edit().putString("server_url", clean).apply();
    }

    public static String getSessionToken(Context ctx) {
        return prefs(ctx).getString("session_token", "");
    }

    public static void setSession(Context ctx, String token, String username, String displayName) {
        prefs(ctx).edit()
            .putString("session_token", token == null ? "" : token.trim())
            .putString("operator_username", username == null ? "" : username.trim())
            .putString("operator_name", displayName == null ? "" : displayName.trim())
            .apply();
    }

    public static void clearSession(Context ctx) {
        prefs(ctx).edit()
            .remove("session_token")
            .remove("operator_username")
            .remove("operator_name")
            .apply();
    }

    public static String getOperatorName(Context ctx) {
        return prefs(ctx).getString("operator_name", "");
    }

    public static String getBasicUser(Context ctx) {
        return prefs(ctx).getString("basic_user", "");
    }

    public static String getBasicPass(Context ctx) {
        return prefs(ctx).getString("basic_pass", "");
    }

    public static void setBasicAuth(Context ctx, String user, String pass) {
        prefs(ctx).edit()
            .putString("basic_user", user == null ? "" : user)
            .putString("basic_pass", pass == null ? "" : pass)
            .apply();
    }

    public static boolean isIpHost(String url) {
        if (url == null) return false;
        return url.contains("://193.242.208.208") || url.contains("://127.0.0.1") || url.contains("://10.") || url.contains("://192.168.");
    }
}
