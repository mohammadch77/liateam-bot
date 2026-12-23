package ir.avina.support;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.HttpAuthHandler;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final int REQ_FILE_CHOOSER = 4001;
    private static final int REQ_PERMISSIONS = 4002;

    private WebView webView;
    private ValueCallback<Uri[]> fileUploadCallback;
    private PermissionRequest pendingWebPermission;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        requestRuntimePermissions();
        SupportPushService.ensureChannels(this);

        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(webView);

        setupWebView();
        loadTargetFromIntent(getIntent());
        SupportPushService.startIfLoggedIn(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        loadTargetFromIntent(intent);
    }

    private void loadTargetFromIntent(Intent intent) {
        String base = AppPrefs.getServerUrl(this);
        String convId = intent != null ? intent.getStringExtra("conv_id") : null;
        String target = (convId != null && !convId.isEmpty())
            ? (base + "/support-app?conv=" + Uri.encode(convId))
            : (base + "/support-app");
        webView.loadUrl(target);
    }

    private void requestRuntimePermissions() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{
                    Manifest.permission.POST_NOTIFICATIONS,
                    Manifest.permission.RECORD_AUDIO
                }, REQ_PERMISSIONS);
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_PERMISSIONS);
            }
        }
    }

    private void setupWebView() {
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setUserAgentString(s.getUserAgentString() + " LuminaSupportAPK/1.1");

        webView.addJavascriptInterface(new Bridge(), "AvinaAndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String url = uri.toString();
                String base = AppPrefs.getServerUrl(MainActivity.this);
                if (url.startsWith(base)) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                if (AppPrefs.isIpHost(AppPrefs.getServerUrl(MainActivity.this))) {
                    handler.proceed();
                } else {
                    handler.cancel();
                }
            }

            @Override
            public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String host, String realm) {
                String savedUser = AppPrefs.getBasicUser(MainActivity.this);
                String savedPass = AppPrefs.getBasicPass(MainActivity.this);
                if (!savedUser.isEmpty() && handler.useHttpAuthUsernamePassword()) {
                    handler.proceed(savedUser, savedPass);
                    return;
                }
                showHttpAuthDialog(handler);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileUploadCallback != null) {
                    fileUploadCallback.onReceiveValue(null);
                }
                fileUploadCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    fileUploadCallback = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                        && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        pendingWebPermission = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_PERMISSIONS);
                    } else {
                        request.grant(request.getResources());
                    }
                });
            }
        });
    }

    private void showHttpAuthDialog(HttpAuthHandler handler) {
        runOnUiThread(() -> {
            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setPadding(48, 24, 48, 8);

            EditText userEt = new EditText(this);
            userEt.setHint("نام کاربری سرور (Staging)");
            userEt.setText(AppPrefs.getBasicUser(this));
            box.addView(userEt);

            EditText passEt = new EditText(this);
            passEt.setHint("رمز عبور سرور");
            passEt.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            passEt.setText(AppPrefs.getBasicPass(this));
            box.addView(passEt);

            new AlertDialog.Builder(this)
                .setTitle("احراز هویت سرور استیجینگ")
                .setView(box)
                .setCancelable(false)
                .setPositiveButton("ورود", (d, w) -> {
                    String u = userEt.getText().toString().trim();
                    String p = passEt.getText().toString();
                    AppPrefs.setBasicAuth(this, u, p);
                    handler.proceed(u, p);
                })
                .setNegativeButton("تغییر آدرس سرور", (d, w) -> {
                    handler.cancel();
                    showServerSettingsDialog();
                })
                .show();
        });
    }

    private void showServerSettingsDialog() {
        runOnUiThread(() -> {
            EditText urlEt = new EditText(this);
            urlEt.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
            urlEt.setText(AppPrefs.getServerUrl(this));
            urlEt.setHint("https://www.luminacare.ir");

            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setPadding(48, 24, 48, 8);
            box.addView(urlEt);

            new AlertDialog.Builder(this)
                .setTitle("آدرس سرور پشتیبانی لومینا")
                .setMessage("پس از انتقال سایت به دامنه جدید، آدرس جدید را اینجا وارد کنید:")
                .setView(box)
                .setPositiveButton("ذخیره و اتصال", (d, w) -> {
                    String next = urlEt.getText().toString().trim();
                    if (!next.startsWith("http://") && !next.startsWith("https://")) {
                        next = "https://" + next;
                    }
                    AppPrefs.setServerUrl(this, next);
                    AppPrefs.setBasicAuth(this, "", "");
                    Toast.makeText(this, "آدرس سرور ذخیره شد", Toast.LENGTH_SHORT).show();
                    webView.loadUrl(AppPrefs.getServerUrl(this) + "/support-app");
                })
                .setNegativeButton("انصراف", null)
                .show();
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && fileUploadCallback != null) {
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileUploadCallback.onReceiveValue(result);
            fileUploadCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_PERMISSIONS && pendingWebPermission != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                pendingWebPermission.grant(pendingWebPermission.getResources());
            } else {
                pendingWebPermission.deny();
            }
            pendingWebPermission = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private final class Bridge {
        @JavascriptInterface
        public void onLoginSuccess(String token, String username, String displayName) {
            AppPrefs.setSession(MainActivity.this, token, username, displayName);
            CookieManager.getInstance().flush();
            runOnUiThread(() -> SupportPushService.startIfLoggedIn(MainActivity.this));
        }

        @JavascriptInterface
        public void onLogout() {
            AppPrefs.clearSession(MainActivity.this);
            CookieManager.getInstance().removeAllCookies(null);
            CookieManager.getInstance().flush();
            runOnUiThread(() -> SupportPushService.stopServiceNow(MainActivity.this));
        }

        @JavascriptInterface
        public void openServerSettings() {
            showServerSettingsDialog();
        }

        @JavascriptInterface
        public boolean isNativePushActive() {
            return !AppPrefs.getSessionToken(MainActivity.this).isEmpty();
        }

        @JavascriptInterface
        public void sendTestNativeNotification() {
            runOnUiThread(() -> SupportPushService.showTestNotification(MainActivity.this));
        }

        @JavascriptInterface
        public void playAlertSound() {
            runOnUiThread(() -> SupportPushService.playChimeNow(MainActivity.this));
        }
    }
}
