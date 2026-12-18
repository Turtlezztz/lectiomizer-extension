package dk.lectiomizer.app;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.app.AppCompatDialog;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.progressindicator.LinearProgressIndicator;
import java.net.URISyntaxException;
import java.util.regex.Pattern;

/**
 * The in-app browser of WebSession (src/mobile/plugins.ts): one web page over the whole screen
 * with a native bar showing its title and address, a close button and load progress.
 *
 * It is a dialog on top of the app's activity rather than an activity of its own, so the web app
 * underneath keeps running and the result goes straight back to the waiting call. Its web view
 * uses the same cookie store as the rest of the app (SessionCookies).
 *
 * Main thread only.
 */
final class WebSessionDialog extends AppCompatDialog {

    interface Host {
        /** The browser is gone. Called exactly once. */
        void onClosed(boolean finished, String url);

        /** A page committed (after redirects). */
        void onVisited(String url);

        /** A page wants the student to pick files. False: not possible. */
        boolean onChooseFiles(ValueCallback<Uri[]> result, WebChromeClient.FileChooserParams params);
    }

    private final AppCompatActivity activity;
    private final Host host;
    private final String startUrl;
    private final String startTitle;
    @Nullable
    private final Pattern finishPattern;
    private final Handler main = new Handler(Looper.getMainLooper());

    private MaterialToolbar toolbar;
    private LinearProgressIndicator progress;
    private WebView webView;
    /** The last page that actually loaded; what a closed browser reports. */
    private String committedUrl;
    private boolean closed;

    WebSessionDialog(AppCompatActivity activity, String url, @Nullable String title, @Nullable Pattern finishPattern, Host host) {
        super(activity, R.style.AppTheme_WebSession);
        this.activity = activity;
        this.host = host;
        this.startUrl = url;
        this.startTitle = title == null ? "" : title;
        this.finishPattern = finishPattern;
        this.committedUrl = url;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.web_session);
        ShellPalette palette = ShellPalette.current(activity);

        View root = findViewById(R.id.web_session_root);
        toolbar = findViewById(R.id.web_session_toolbar);
        progress = findViewById(R.id.web_session_progress);
        FrameLayout webSlot = findViewById(R.id.web_session_web_slot);

        // Edge to edge like the app itself: the bar's colour runs up behind the status bar, and the
        // page ends above the navigation bar and the keyboard.
        Window window = getWindow();
        window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        WindowInsetsControllerCompat systemBars = WindowCompat.getInsetsController(window, window.getDecorView());
        systemBars.setAppearanceLightStatusBars(!palette.dark);
        systemBars.setAppearanceLightNavigationBars(!palette.dark);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets edges = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime()
            );
            v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        // The theme follows the system; the student's own choice of theme and accent is applied here.
        root.setBackgroundColor(palette.bg);
        findViewById(R.id.web_session_rule).setBackgroundColor(palette.border);
        toolbar.setTitleTextColor(palette.fg);
        toolbar.setSubtitleTextColor(palette.fgMuted);
        Drawable close = toolbar.getNavigationIcon();
        if (close != null) {
            close = close.mutate();
            close.setTint(palette.accent);
            toolbar.setNavigationIcon(close);
        }
        toolbar.setNavigationOnClickListener((v) -> close());
        progress.setIndicatorColor(palette.accent);
        progress.setTrackColor(Color.TRANSPARENT);
        showAddress(startUrl);
        toolbar.setTitle(startTitle.isEmpty() ? hostOf(startUrl) : startTitle);

        webView = new WebView(getContext());
        webView.setBackgroundColor(palette.bg);
        configure(webView);
        webSlot.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Back walks the browser's own history first, and closes it from the first page.
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            close();
                        }
                    }
                }
            );
        // Anything else that takes the dialog away (the activity going, for one) still answers the caller.
        setOnDismissListener((dialog) -> {
            report(false, committedUrl);
            destroyWebView();
        });

        webView.loadUrl(startUrl);
    }

    /** Close as the student would: the caller hears `finished: false` with the last page shown. */
    void close() {
        report(false, committedUrl);
        dismiss();
    }

    private void finish(String url) {
        report(true, url);
        dismiss();
    }

    private void report(boolean finished, String url) {
        if (closed) {
            return;
        }
        closed = true;
        host.onClosed(finished, url);
    }

    private void destroyWebView() {
        if (webView == null) {
            return;
        }
        WebView gone = webView;
        webView = null;
        gone.stopLoading();
        // Posted: we may be inside one of the web view's own callbacks, where destroying it is not allowed.
        main.post(() -> {
            if (gone.getParent() instanceof ViewGroup parent) {
                parent.removeView(gone);
            }
            gone.destroy();
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configure(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // Pages made for a desktop (most of Lectio) open zoomed out to their full width, as in
        // a browser, and can be pinched.
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        // Web pages only: nothing on the phone itself.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // UniLogin and MitID frame each other's pages during sign-in; they need their cookies there too.
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);

        view.setWebViewClient(
            new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                    if (!request.isForMainFrame()) {
                        return false;
                    }
                    Uri uri = request.getUrl();
                    String scheme = uri.getScheme() == null ? "" : uri.getScheme();
                    switch (scheme) {
                        case "http", "https" -> {
                            // Asked before the request is sent, redirects included: the caller's
                            // end page (a callback with a code, say) is never fetched from here.
                            if (finishes(uri.toString())) {
                                finish(uri.toString());
                                return true;
                            }
                            // Keep the waiting login page alive while MitID handles its HTTPS app link.
                            if ("https".equals(scheme) && "appswitch.mitid.dk".equalsIgnoreCase(uri.getHost())) {
                                Intent intent = new Intent(Intent.ACTION_VIEW, uri)
                                    .addCategory(Intent.CATEGORY_BROWSABLE)
                                    .setPackage("dk.mitid.app.android");
                                try {
                                    activity.startActivity(intent);
                                    return true;
                                } catch (ActivityNotFoundException | SecurityException ex) {
                                    // Let MitID show its help page if the app can't handle this link.
                                    return false;
                                }
                            }
                            return false;
                        }
                        case "about", "data", "blob", "javascript" -> {
                            return false;
                        }
                        default -> {
                            // mitid://, intent://, mailto:, tel: belong to another app.
                            openInAnotherApp(uri);
                            return true;
                        }
                    }
                }

                @Override
                public void onPageStarted(WebView v, String url, Bitmap favicon) {
                    // Form posts and the first page never pass shouldOverrideUrlLoading; catch them here.
                    if (finishes(url)) {
                        v.stopLoading();
                        finish(url);
                        return;
                    }
                    showAddress(url);
                    progress.setVisibility(View.VISIBLE);
                }

                @Override
                public void doUpdateVisitedHistory(WebView v, String url, boolean isReload) {
                    // Every committed page, also those a page reaches without a request (history.pushState).
                    if (closed) {
                        return;
                    }
                    if (finishes(url)) {
                        finish(url);
                        return;
                    }
                    committedUrl = url;
                    showAddress(url);
                    host.onVisited(url);
                }

                @Override
                public void onPageFinished(WebView v, String url) {
                    progress.setVisibility(View.INVISIBLE);
                }

                @Override
                public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                    // The page's process died (out of memory, usually). Left unhandled, Android
                    // closes the whole app; closing just the browser is enough.
                    close();
                    return true;
                }
            }
        );

        view.setWebChromeClient(
            new WebChromeClient() {
                @Override
                public void onProgressChanged(WebView v, int newProgress) {
                    progress.setProgressCompat(newProgress, true);
                }

                @Override
                public void onReceivedTitle(WebView v, String title) {
                    if (title != null && !title.isEmpty() && !title.startsWith("http")) {
                        toolbar.setTitle(title);
                    }
                }

                @Override
                public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> result, FileChooserParams params) {
                    return host.onChooseFiles(result, params);
                }
            }
        );

        // A link to a file. Fetching it needs the session's cookies, and the system's download
        // service would send those on to wherever the link redirects; say so instead of doing nothing.
        view.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) ->
            Toast.makeText(getContext(), R.string.web_session_no_download, Toast.LENGTH_SHORT).show()
        );
    }

    private boolean finishes(@Nullable String url) {
        return !closed && finishPattern != null && url != null && finishPattern.matcher(url).find();
    }

    /** The host under the title, so the student can see whose page asks for their password. */
    private void showAddress(@Nullable String url) {
        toolbar.setSubtitle(hostOf(url));
    }

    private static String hostOf(@Nullable String url) {
        String name = url == null ? null : Uri.parse(url).getHost();
        return name == null ? "" : name;
    }

    private void openInAnotherApp(@NonNull Uri uri) {
        Intent intent = null;
        try {
            if ("intent".equals(uri.getScheme())) {
                intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                // What a browser allows a page to start: apps that offer themselves to links, nothing named directly.
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.setComponent(null);
                intent.setSelector(null);
            } else {
                intent = new Intent(Intent.ACTION_VIEW, uri);
            }
            activity.startActivity(intent);
        } catch (ActivityNotFoundException | URISyntaxException | SecurityException ex) {
            // intent: links can name a web page to show when the app is not installed.
            String fallback = intent == null ? null : intent.getStringExtra("browser_fallback_url");
            if (fallback != null && (fallback.startsWith("https://") || fallback.startsWith("http://")) && webView != null) {
                webView.loadUrl(fallback);
            } else {
                Toast.makeText(getContext(), R.string.web_session_no_app, Toast.LENGTH_SHORT).show();
            }
        }
    }
}
