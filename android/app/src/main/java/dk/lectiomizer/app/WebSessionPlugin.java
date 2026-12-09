package dk.lectiomizer.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.regex.PatternSyntaxException;

/**
 * WebSession of src/mobile/plugins.ts: the in-app browser (WebSessionDialog) and the cookies it
 * shares with the app's HTTP client (SessionCookies).
 *
 * The contract's "copy the cookies in before the first load, copy them back when it closes" needs
 * no work here: on Android both sides read and write the same store. What closing does do is
 * make sure the Lectio session it may just have created outlives the app being closed.
 */
@CapacitorPlugin(name = "WebSession")
public class WebSessionPlugin extends Plugin implements WebSessionDialog.Host {

    private SessionCookies cookies;
    private ActivityResultLauncher<Intent> filePicker;

    // Main thread only.
    private WebSessionDialog dialog;
    private PluginCall openCall;
    private ValueCallback<Uri[]> pickedFiles;

    @Override
    public void load() {
        cookies = new SessionCookies(getContext(), bridge.getLocalUrl());
        // Has to be registered while the activity is being created, long before a page asks for a file.
        filePicker = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), this::onFilesPicked);
    }

    // ------------------------------------------------------------------ calls from the web app

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://") && !url.startsWith("http://")) {
            call.reject("url must be an http(s) address");
            return;
        }
        String source = call.getString("finishPattern", "");
        Pattern finishPattern = null;
        if (!source.isEmpty()) {
            try {
                // A JavaScript regular expression source, matched as with the "i" flag. The two
                // syntaxes agree on everything a URL pattern normally uses.
                finishPattern = Pattern.compile(source, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
            } catch (PatternSyntaxException ex) {
                call.reject("finishPattern is not a regular expression Android understands: " + ex.getDescription());
                return;
            }
        }
        Pattern pattern = finishPattern;
        String title = call.getString("title", "");
        cookies.watch(strings(call.getArray("cookieDomains")));

        getActivity().runOnUiThread(() -> {
            if (dialog != null) {
                call.reject("A browser is already open");
                return;
            }
            if (getActivity().isFinishing() || getActivity().isDestroyed()) {
                call.reject("The app is closing");
                return;
            }
            // Already where the caller wants to end up: nothing to show or fetch.
            if (pattern != null && pattern.matcher(url).find()) {
                call.resolve(result(true, url));
                return;
            }
            openCall = call;
            dialog = new WebSessionDialog(getActivity(), url, title, pattern, this);
            dialog.show();
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (dialog != null) {
                dialog.close();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void clearCookies(PluginCall call) {
        // Stays on Capacitor's plugin thread: the store is thread-safe and this ends with a write to disk.
        cookies.clear(strings(call.getArray("domains")));
        call.resolve();
    }

    // ------------------------------------------------------------------ the browser

    @Override
    public void onClosed(boolean finished, String url) {
        dialog = null;
        PluginCall call = openCall;
        openCall = null;
        if (pickedFiles != null) {
            pickedFiles.onReceiveValue(null);
            pickedFiles = null;
        }
        // The sign-in has just set the session's cookies. Make them last before anyone is told,
        // so a crash or a kill right after cannot lose them; the write to disk follows.
        cookies.keepSessionCookies();
        bridge.execute(cookies::flush);
        if (call != null) {
            call.resolve(result(finished, url));
        }
    }

    @Override
    public void onVisited(String url) {
        cookies.visited(url);
    }

    @Override
    public boolean onChooseFiles(ValueCallback<Uri[]> result, WebChromeClient.FileChooserParams params) {
        if (pickedFiles != null) {
            pickedFiles.onReceiveValue(null);
        }
        pickedFiles = result;
        try {
            Intent picker = params.createIntent();
            if (params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) {
                picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            filePicker.launch(picker);
            return true;
        } catch (ActivityNotFoundException ex) {
            pickedFiles = null;
            return false;
        }
    }

    private void onFilesPicked(ActivityResult picked) {
        ValueCallback<Uri[]> result = pickedFiles;
        pickedFiles = null;
        if (result == null) {
            return;
        }
        Intent data = picked.getData();
        ClipData several = data == null ? null : data.getClipData();
        if (picked.getResultCode() == Activity.RESULT_OK && several != null && several.getItemCount() > 0) {
            Uri[] files = new Uri[several.getItemCount()];
            for (int i = 0; i < files.length; i++) {
                files[i] = several.getItemAt(i).getUri();
            }
            result.onReceiveValue(files);
        } else {
            // One file or none (null: the student backed out, and the page may ask again).
            result.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(picked.getResultCode(), data));
        }
    }

    // ------------------------------------------------------------------ activity

    @Override
    protected void handleOnPause() {
        // The app may be closed any time after this without another word. Lectio can have renewed
        // its cookies in any HTTP response since the last time, so keep what is there now.
        cookies.keepSessionCookies();
        bridge.execute(cookies::flush);
    }

    @Override
    protected void handleOnDestroy() {
        if (dialog != null) {
            dialog.close();
        }
    }

    // ------------------------------------------------------------------ helpers

    private static JSObject result(boolean finished, String url) {
        JSObject result = new JSObject();
        result.put("finished", finished);
        result.put("url", url);
        return result;
    }

    private static List<String> strings(JSArray array) {
        List<String> result = new ArrayList<>();
        for (int i = 0; array != null && i < array.length(); i++) {
            String value = array.optString(i, "");
            if (!value.isEmpty()) {
                result.add(value);
            }
        }
        return result;
    }
}
