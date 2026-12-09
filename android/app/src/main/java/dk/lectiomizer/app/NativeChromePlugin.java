package dk.lectiomizer.app;

import android.content.res.Configuration;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * NativeChrome of src/mobile/plugins.ts: the bottom tab bar, the top bar and system back.
 *
 * This class only translates between the web app's calls and ChromeController. Capacitor runs
 * plugin methods on its own thread, so every call hops to the main thread before it touches a view.
 */
@CapacitorPlugin(name = "NativeChrome")
public class NativeChromePlugin extends Plugin implements ChromeController.Listener {

    private ChromeController chrome;
    private boolean started;

    @Override
    public void load() {
        // Called while the activity is being created, on the main thread, before the web app loads.
        chrome = new ChromeController(getActivity(), bridge.getWebView(), this);
    }

    // ------------------------------------------------------------------ calls from the web app

    @PluginMethod
    public void setTabs(PluginCall call) {
        JSArray array = call.getArray("tabs");
        if (array == null) {
            call.reject("tabs is required");
            return;
        }
        if (array.length() > ChromeController.MAX_TABS) {
            call.reject("The tab bar holds at most " + ChromeController.MAX_TABS + " tabs");
            return;
        }
        List<ChromeController.Tab> tabs = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject tab = array.optJSONObject(i);
            if (tab == null || text(tab, "id").isEmpty()) {
                call.reject("Every tab needs an id");
                return;
            }
            tabs.add(new ChromeController.Tab(text(tab, "id"), text(tab, "title"), text(tab, "icon"), text(tab, "badge")));
        }
        String selected = call.getString("selected", "");
        onMain(call, () -> chrome.setTabs(tabs, selected));
    }

    @PluginMethod
    public void selectTab(PluginCall call) {
        String id = call.getString("id", "");
        onMain(call, () -> chrome.selectTab(id));
    }

    @PluginMethod
    public void setTopBar(PluginCall call) {
        String title = call.getString("title", "");
        boolean canGoBack = call.getBoolean("canGoBack", false);
        List<ChromeController.BarAction> actions = new ArrayList<>();
        JSArray array = call.getArray("actions");
        for (int i = 0; array != null && i < array.length(); i++) {
            JSONObject action = array.optJSONObject(i);
            if (action != null && !text(action, "id").isEmpty()) {
                actions.add(new ChromeController.BarAction(text(action, "id"), text(action, "icon"), text(action, "label")));
            }
        }
        onMain(call, () -> chrome.setTopBar(title, canGoBack, actions));
    }

    @PluginMethod
    public void setVisibility(PluginCall call) {
        boolean tabBar = call.getBoolean("tabBar", true);
        boolean topBar = call.getBoolean("topBar", true);
        boolean animated = call.getBoolean("animated", false);
        onMain(call, () -> chrome.setVisibility(tabBar, topBar, animated));
    }

    @PluginMethod
    public void setTheme(PluginCall call) {
        String mode = call.getString("mode", ShellPalette.MODE_SYSTEM);
        if (!ShellPalette.MODE_LIGHT.equals(mode) && !ShellPalette.MODE_DARK.equals(mode)) {
            mode = ShellPalette.MODE_SYSTEM;
        }
        String theme = mode;
        Integer accent = ShellPalette.parseAccent(call.getString("accent"));
        onMain(call, () -> chrome.setTheme(theme, accent));
    }

    @PluginMethod
    public void setCanGoBack(PluginCall call) {
        boolean canGoBack = call.getBoolean("canGoBack", false);
        onMain(call, () -> chrome.setCanGoBack(canGoBack));
    }

    @PluginMethod
    public void getLayout(PluginCall call) {
        getActivity().runOnUiThread(() -> call.resolve(json(chrome.layout())));
    }

    // ------------------------------------------------------------------ events to the web app

    @Override
    public void onTabSelected(String id, boolean reselected) {
        JSObject event = new JSObject();
        event.put("id", id);
        event.put("reselected", reselected);
        notifyListeners("tabSelected", event);
    }

    @Override
    public void onBackTapped() {
        notifyListeners("backTapped", new JSObject());
    }

    @Override
    public void onActionTapped(String id) {
        JSObject event = new JSObject();
        event.put("id", id);
        notifyListeners("actionTapped", event);
    }

    @Override
    public void onLayoutChanged(ChromeController.Layout layout) {
        notifyListeners("layoutChanged", json(layout));
    }

    // ------------------------------------------------------------------ activity

    @Override
    protected void handleOnStart() {
        chrome.onStart();
        if (!started) {
            started = true;
            // Only now has every plugin loaded, so our back callback is registered after theirs
            // and is asked first.
            standDownAppPluginBack();
            chrome.takeSystemBack();
        }
    }

    @Override
    protected void handleOnStop() {
        chrome.onStop();
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        chrome.onConfigurationChanged();
    }

    /**
     * @capacitor/app registers a back callback that is always on: it goes back in the web view's
     * history, or swallows the press. With it in place the system could never take the student
     * out of the app when the web app says there is nowhere to go back to, and predictive back
     * would not animate. This is the plugin's own toggleBackButtonHandler({ enabled: false }),
     * called from here so the shell keeps its promise whatever capacitor.config.ts says
     * (plugins.App.disableBackButtonHandler = true does the same).
     */
    private void standDownAppPluginBack() {
        PluginHandle app = bridge.getPlugin("App");
        if (app == null) {
            return;
        }
        JSObject options = new JSObject();
        options.put("enabled", false);
        // No web caller is waiting for this call, so its answer goes nowhere.
        PluginCall call = new PluginCall(null, "App", PluginCall.CALLBACK_ID_DANGLING, "toggleBackButtonHandler", options) {
            @Override
            public void resolve() {}

            @Override
            public void reject(String msg, String code, Exception ex, JSObject data) {
                Logger.warn("NativeChrome", "App plugin kept its back handler: " + msg);
            }
        };
        try {
            app.invoke("toggleBackButtonHandler", call);
        } catch (Exception ex) {
            Logger.warn("NativeChrome", "App plugin kept its back handler: " + ex);
        }
    }

    // ------------------------------------------------------------------ helpers

    /** Run on the main thread and settle the call with what happened. */
    private void onMain(PluginCall call, Runnable work) {
        getActivity().runOnUiThread(() -> {
            try {
                work.run();
                call.resolve();
            } catch (RuntimeException ex) {
                call.reject(ex.getMessage(), ex);
            }
        });
    }

    /** A string field; "" when it is missing or null (JSONObject would say "null"). */
    private static String text(JSONObject object, String key) {
        return object.isNull(key) ? "" : object.optString(key, "");
    }

    private static JSObject json(ChromeController.Layout layout) {
        JSObject result = new JSObject();
        result.put("width", layout.width);
        result.put("height", layout.height);
        result.put("widthClass", layout.expanded ? "expanded" : "compact");
        result.put("unfolded", layout.unfolded);
        return result;
    }
}
