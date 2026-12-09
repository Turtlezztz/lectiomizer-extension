package dk.lectiomizer.app;

import android.animation.ValueAnimator;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import android.os.Handler;
import android.os.Looper;
import android.view.LayoutInflater;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.DrawableRes;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.content.res.AppCompatResources;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.util.Consumer;
import androidx.core.view.DisplayCutoutCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter;
import androidx.window.layout.DisplayFeature;
import androidx.window.layout.FoldingFeature;
import androidx.window.layout.WindowInfoTracker;
import androidx.window.layout.WindowLayoutInfo;
import androidx.window.layout.WindowMetricsCalculator;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.badge.BadgeDrawable;
import com.google.android.material.bottomnavigation.BottomNavigationView;
import java.util.ArrayList;
import java.util.List;

/**
 * The native bars around the web view: a Material top bar and bottom navigation bar, and the
 * system's back gesture. NativeChromePlugin (the contract in src/mobile/plugins.ts) drives it.
 *
 * Layout rule: the web view sits between the bars, so the bars never cover a page, and the web
 * app only ever lays out with env(safe-area-inset-*). The system insets (status bar, navigation
 * bar, cutouts) therefore go to whichever is at that edge: a bar pads itself, and the web view
 * only gets an inset for an edge it actually reaches.
 *
 * Main thread only.
 */
final class ChromeController {

    interface Listener {
        void onTabSelected(String id, boolean reselected);
        void onBackTapped();
        void onActionTapped(String id);
        void onLayoutChanged(Layout layout);
    }

    static final class Tab {

        final String id;
        final String title;
        final String icon;
        /** "": no badge. */
        final String badge;

        Tab(String id, String title, String icon, String badge) {
            this.id = id;
            this.title = title;
            this.icon = icon;
            this.badge = badge;
        }
    }

    static final class BarAction {

        final String id;
        final String icon;
        final String label;

        BarAction(String id, String icon, String label) {
            this.id = id;
            this.icon = icon;
            this.label = label;
        }
    }

    /** NativeLayout in the contract. Sizes are CSS px. */
    static final class Layout {

        final int width;
        final int height;
        final boolean expanded;
        final boolean unfolded;

        Layout(int width, int height, boolean expanded, boolean unfolded) {
            this.width = width;
            this.height = height;
            this.expanded = expanded;
            this.unfolded = unfolded;
        }

        boolean sameAs(Layout other) {
            return (
                other != null && width == other.width && height == other.height && expanded == other.expanded && unfolded == other.unfolded
            );
        }
    }

    /** Material's bottom navigation bar takes no more than this. */
    static final int MAX_TABS = 5;
    private static final int MAX_ACTIONS = 2;
    private static final int EXPANDED_MIN_WIDTH = 600;
    private static final int BARS = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
    // Menu item ids are ints: a tab's is its position plus this, a bar action's is its position.
    private static final int TAB_ITEM_BASE = 1;

    private final AppCompatActivity activity;
    private final WebView webView;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());

    private final View root;
    private final View top;
    private final MaterialToolbar toolbar;
    private final View topRule;
    private final FrameLayout webSlot;
    private final View bottom;
    private final View bottomRule;
    private final BottomNavigationView tabBar;

    private ShellPalette palette;
    private List<Tab> tabs = new ArrayList<>();
    private List<BarAction> actions = new ArrayList<>();
    private boolean wantTabBar = true;
    private boolean wantTopBar = true;
    private boolean keyboardOpen;
    /** True while we change the selected tab ourselves: only the student's taps are reported. */
    private boolean selecting;
    private boolean unfolded;
    private Layout reported;
    private WindowInfoTrackerCallbackAdapter foldTracker;
    private final Consumer<WindowLayoutInfo> foldListener = this::onWindowLayoutInfo;
    private final Runnable reportLayout = this::reportLayoutIfChanged;

    /** On only while the web app has somewhere to go back to. Off, back is the system's: it leaves the app. */
    private final OnBackPressedCallback backCallback = new OnBackPressedCallback(false) {
        @Override
        public void handleOnBackPressed() {
            listener.onBackTapped();
        }
    };

    ChromeController(AppCompatActivity activity, WebView webView, Listener listener) {
        this.activity = activity;
        this.webView = webView;
        this.listener = listener;

        // Capacitor's layout holds just the web view. Put our layout in its place and the web view
        // into the slot between the bars. Nothing is attached to the window yet, so this is free.
        ViewGroup parent = (ViewGroup) webView.getParent();
        int position = parent.indexOfChild(webView);
        parent.removeView(webView);
        root = LayoutInflater.from(activity).inflate(R.layout.native_chrome, parent, false);
        top = root.findViewById(R.id.chrome_top);
        toolbar = root.findViewById(R.id.chrome_toolbar);
        topRule = root.findViewById(R.id.chrome_top_rule);
        webSlot = root.findViewById(R.id.chrome_web_slot);
        bottom = root.findViewById(R.id.chrome_bottom);
        bottomRule = root.findViewById(R.id.chrome_bottom_rule);
        tabBar = root.findViewById(R.id.chrome_tabs);
        webSlot.addView(webView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        parent.addView(root, position);

        toolbar.setNavigationOnClickListener((v) -> listener.onBackTapped());
        toolbar.setOnMenuItemClickListener((item) -> {
            int index = item.getItemId();
            if (index >= 0 && index < actions.size()) {
                listener.onActionTapped(actions.get(index).id);
            }
            return true;
        });
        tabBar.setOnItemSelectedListener((item) -> {
            Tab tab = tabOf(item);
            if (!selecting && tab != null) {
                listener.onTabSelected(tab.id, false);
            }
            return true;
        });
        tabBar.setOnItemReselectedListener((item) -> {
            Tab tab = tabOf(item);
            if (!selecting && tab != null) {
                listener.onTabSelected(tab.id, true);
            }
        });

        listenForInsets();
        webView.addOnLayoutChangeListener((v, left, topEdge, right, bottomEdge, oldLeft, oldTop, oldRight, oldBottom) -> {
            if (right - left != oldRight - oldLeft || bottomEdge - topEdge != oldBottom - oldTop) {
                scheduleLayoutReport();
            }
        });
        applyPalette(ShellPalette.current(activity));
    }

    // ------------------------------------------------------------------ insets

    private void listenForInsets() {
        // The keyboard: Capacitor's SystemBars plugin already lifts the whole window content above
        // it. A tab bar riding on top of the keyboard would only take room from what is being typed.
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            // The window's own insets say whether the keyboard shows on every Android version;
            // the ones handed down may have been rebuilt by a parent and lost it.
            WindowInsetsCompat window = ViewCompat.getRootWindowInsets(v);
            boolean open = (window != null ? window : insets).isVisible(WindowInsetsCompat.Type.ime());
            if (open != keyboardOpen) {
                keyboardOpen = open;
                applyVisibility(false);
            }
            return insets;
        });
        // Each bar reaches its screen edge and keeps its content clear of what is there. Material's
        // own inset handling inside the bars is cut off (CONSUMED) so nothing is padded twice.
        ViewCompat.setOnApplyWindowInsetsListener(top, (v, insets) -> {
            Insets bars = insets.getInsets(BARS);
            v.setPadding(bars.left, bars.top, bars.right, 0);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.setOnApplyWindowInsetsListener(bottom, (v, insets) -> {
            Insets bars = insets.getInsets(BARS);
            v.setPadding(bars.left, 0, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        // The web view turns the insets it is handed into env(safe-area-inset-*). An edge a bar
        // covers is 0 for it; with the bars hidden (login, a full-screen reader) it gets them all.
        ViewCompat.setOnApplyWindowInsetsListener(webSlot, (v, insets) -> {
            Insets bars = insets.getInsets(BARS);
            int topInset = top.getVisibility() == View.GONE ? bars.top : 0;
            int bottomInset = bottom.getVisibility() == View.GONE ? bars.bottom : 0;
            if (topInset == bars.top && bottomInset == bars.bottom) {
                return insets;
            }
            // Set to 0 rather than consumed: a web view that is told "consumed" keeps its old values.
            WindowInsetsCompat.Builder builder = new WindowInsetsCompat.Builder(insets).setInsets(
                BARS,
                Insets.of(bars.left, topInset, bars.right, bottomInset)
            );
            // Older web views read the cutout itself instead of the typed insets; keep the two in step.
            DisplayCutoutCompat cutout = insets.getDisplayCutout();
            if (cutout != null) {
                Rect safe = new Rect(
                    cutout.getSafeInsetLeft(),
                    Math.min(cutout.getSafeInsetTop(), topInset),
                    cutout.getSafeInsetRight(),
                    Math.min(cutout.getSafeInsetBottom(), bottomInset)
                );
                builder.setDisplayCutout(new DisplayCutoutCompat(safe, cutout.getBoundingRects()));
            }
            return builder.build();
        });
    }

    // ------------------------------------------------------------------ theme

    void setTheme(@NonNull String mode, Integer accent) {
        ShellPalette.remember(activity, mode, accent);
        applyPalette(ShellPalette.current(activity));
    }

    private void applyPalette(ShellPalette next) {
        palette = next;
        root.setBackgroundColor(next.bg);
        topRule.setBackgroundColor(next.border);
        bottomRule.setBackgroundColor(next.border);
        toolbar.setTitleTextColor(next.fg);
        tintToolbarIcons();

        ColorStateList item = new ColorStateList(
            new int[][] { { android.R.attr.state_checked }, { android.R.attr.state_selected }, {} },
            new int[] { next.accent, next.accent, next.fgMuted }
        );
        tabBar.setBackgroundColor(Color.TRANSPARENT);
        tabBar.setItemIconTintList(item);
        tabBar.setItemTextColor(item);
        tabBar.setItemActiveIndicatorColor(ColorStateList.valueOf(next.accentWash));
        tabBar.setItemRippleColor(ColorStateList.valueOf(next.accentWash));
        showBadges();

        // Behind the page until it has painted, and behind the system bars where no bar of ours is.
        webView.setBackgroundColor(next.bg);
        Window window = activity.getWindow();
        window.getDecorView().setBackgroundColor(next.bg);
        WindowInsetsControllerCompat systemBars = WindowCompat.getInsetsController(window, window.getDecorView());
        systemBars.setAppearanceLightStatusBars(!next.dark);
        systemBars.setAppearanceLightNavigationBars(!next.dark);
    }

    private Drawable icon(String name) {
        Drawable drawable = AppCompatResources.getDrawable(activity, iconResource(name));
        // mutate: the tint must not leak into the other places the same drawable is shown.
        drawable = drawable.mutate();
        drawable.setTint(palette.accent);
        return drawable;
    }

    private void tintToolbarIcons() {
        Drawable back = toolbar.getNavigationIcon();
        if (back != null) {
            back.setTint(palette.accent);
        }
        Menu menu = toolbar.getMenu();
        for (int i = 0; i < menu.size(); i++) {
            Drawable drawable = menu.getItem(i).getIcon();
            if (drawable != null) {
                drawable.setTint(palette.accent);
            }
        }
    }

    /** The fixed vocabulary of the contract (NativeIcon) as drawables: the lucide symbols the pages use. */
    @DrawableRes
    private static int iconResource(String name) {
        return switch (name == null ? "" : name) {
            case "schedule" -> R.drawable.ic_shell_schedule;
            case "homework" -> R.drawable.ic_shell_homework;
            case "assistant" -> R.drawable.ic_shell_assistant;
            case "search" -> R.drawable.ic_shell_search;
            case "bell" -> R.drawable.ic_shell_bell;
            case "settings" -> R.drawable.ic_shell_settings;
            case "share" -> R.drawable.ic_shell_share;
            case "refresh" -> R.drawable.ic_shell_refresh;
            case "add" -> R.drawable.ic_shell_add;
            case "close" -> R.drawable.ic_shell_close;
            case "back" -> R.drawable.ic_shell_back;
            default -> R.drawable.ic_shell_more;
        };
    }

    // ------------------------------------------------------------------ tabs

    void setTabs(List<Tab> next, String selected) {
        if (next.size() > MAX_TABS) {
            throw new IllegalArgumentException("The tab bar holds at most " + MAX_TABS + " tabs");
        }
        selecting = true;
        try {
            Menu menu = tabBar.getMenu();
            if (sameTabs(tabs, next)) {
                // Only titles or badges changed: keep the items, so nothing flickers.
                for (int i = 0; i < next.size(); i++) {
                    menu.getItem(i).setTitle(next.get(i).title);
                }
            } else {
                for (int i = 0; i < tabs.size(); i++) {
                    tabBar.removeBadge(TAB_ITEM_BASE + i);
                }
                menu.clear();
                for (int i = 0; i < next.size(); i++) {
                    Tab tab = next.get(i);
                    // The bar tints tab icons itself (selected or not), so these are left untinted.
                    menu.add(Menu.NONE, TAB_ITEM_BASE + i, i, tab.title).setIcon(iconResource(tab.icon));
                }
            }
            tabs = next;
            showBadges();
            select(selected);
        } finally {
            selecting = false;
        }
        applyVisibility(false);
    }

    void selectTab(String id) {
        selecting = true;
        try {
            select(id);
        } finally {
            selecting = false;
        }
    }

    /** A route outside every tab keeps the last one selected: the bar always shows one. */
    private void select(String id) {
        for (int i = 0; i < tabs.size(); i++) {
            if (tabs.get(i).id.equals(id)) {
                if (tabBar.getSelectedItemId() != TAB_ITEM_BASE + i) {
                    tabBar.setSelectedItemId(TAB_ITEM_BASE + i);
                }
                return;
            }
        }
    }

    private void showBadges() {
        for (int i = 0; i < tabs.size(); i++) {
            String text = tabs.get(i).badge;
            if (text.isEmpty()) {
                tabBar.removeBadge(TAB_ITEM_BASE + i);
                continue;
            }
            BadgeDrawable badge = tabBar.getOrCreateBadge(TAB_ITEM_BASE + i);
            badge.setBackgroundColor(palette.accent);
            badge.setBadgeTextColor(palette.accentFg);
            badge.setText(text);
        }
    }

    private Tab tabOf(MenuItem item) {
        int index = item.getItemId() - TAB_ITEM_BASE;
        return index >= 0 && index < tabs.size() ? tabs.get(index) : null;
    }

    private static boolean sameTabs(List<Tab> a, List<Tab> b) {
        if (a.size() != b.size()) {
            return false;
        }
        for (int i = 0; i < a.size(); i++) {
            if (!a.get(i).id.equals(b.get(i).id) || !a.get(i).icon.equals(b.get(i).icon)) {
                return false;
            }
        }
        return true;
    }

    // ------------------------------------------------------------------ top bar

    void setTopBar(String title, boolean canGoBack, List<BarAction> next) {
        toolbar.setTitle(title);
        if (canGoBack != (toolbar.getNavigationIcon() != null)) {
            toolbar.setNavigationIcon(canGoBack ? icon("back") : null);
            if (canGoBack) {
                toolbar.setNavigationContentDescription(R.string.shell_back);
            }
        }
        if (next.size() > MAX_ACTIONS) {
            next = new ArrayList<>(next.subList(0, MAX_ACTIONS));
        }
        if (!sameActions(actions, next)) {
            Menu menu = toolbar.getMenu();
            menu.clear();
            for (int i = 0; i < next.size(); i++) {
                BarAction action = next.get(i);
                MenuItem item = menu.add(Menu.NONE, i, i, action.label);
                item.setIcon(icon(action.icon));
                item.setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS);
                item.setContentDescription(action.label);
                item.setTooltipText(action.label);
            }
        }
        actions = next;
    }

    private static boolean sameActions(List<BarAction> a, List<BarAction> b) {
        if (a.size() != b.size()) {
            return false;
        }
        for (int i = 0; i < a.size(); i++) {
            BarAction x = a.get(i);
            BarAction y = b.get(i);
            if (!x.id.equals(y.id) || !x.icon.equals(y.icon) || !x.label.equals(y.label)) {
                return false;
            }
        }
        return true;
    }

    // ------------------------------------------------------------------ visibility

    void setVisibility(boolean tabBarVisible, boolean topBarVisible, boolean animated) {
        wantTabBar = tabBarVisible;
        wantTopBar = topBarVisible;
        applyVisibility(animated);
    }

    private void applyVisibility(boolean animated) {
        // Both stay hidden until the web app has set its tabs: before that there is nothing to show
        // around the login and onboarding pages.
        boolean ready = !tabs.isEmpty();
        slide(top, ready && wantTopBar, animated, -1);
        slide(bottom, ready && wantTabBar && !keyboardOpen, animated, 1);
        // The web view's share of the insets depends on which bars are there.
        ViewCompat.requestApplyInsets(root);
    }

    /** Show or hide a bar, sliding it off its own edge (direction -1: up, 1: down) when animated. */
    private void slide(View bar, boolean show, boolean animated, int direction) {
        bar.animate().cancel();
        boolean showing = bar.getVisibility() == View.VISIBLE;
        // Nothing to slide before the bar has been laid out once, or with animations turned off on the phone.
        if (!animated || bar.getHeight() == 0 || !ValueAnimator.areAnimatorsEnabled()) {
            bar.setTranslationY(0);
            bar.setVisibility(show ? View.VISIBLE : View.GONE);
            return;
        }
        if (show) {
            if (!showing) {
                bar.setTranslationY(direction * bar.getHeight());
                bar.setVisibility(View.VISIBLE);
            }
            bar.animate().translationY(0).setDuration(200);
        } else if (showing) {
            // The web view takes over the bar's room only when the bar is gone.
            bar
                .animate()
                .translationY(direction * bar.getHeight())
                .setDuration(160)
                .withEndAction(() -> {
                    bar.setVisibility(View.GONE);
                    bar.setTranslationY(0);
                    ViewCompat.requestApplyInsets(root);
                });
        }
    }

    // ------------------------------------------------------------------ back

    void setCanGoBack(boolean canGoBack) {
        backCallback.setEnabled(canGoBack);
    }

    /**
     * Take the system's back gesture and button. The dispatcher asks whoever registered last
     * first, so call this after every plugin has loaded.
     */
    void takeSystemBack() {
        activity.getOnBackPressedDispatcher().addCallback(activity, backCallback);
    }

    // ------------------------------------------------------------------ layout

    Layout layout() {
        float density = activity.getResources().getDisplayMetrics().density;
        int width = webView.getWidth();
        int height = webView.getHeight();
        if (width == 0 || height == 0) {
            // Asked before the first layout pass: the window is the best answer there is.
            Rect window = WindowMetricsCalculator.getOrCreate().computeCurrentWindowMetrics(activity).getBounds();
            width = window.width();
            height = window.height();
        }
        int cssWidth = Math.round(width / density);
        return new Layout(cssWidth, Math.round(height / density), cssWidth >= EXPANDED_MIN_WIDTH, unfolded);
    }

    /** Rotation, folding and resizing arrive as several layout passes; report once they have settled. */
    private void scheduleLayoutReport() {
        main.removeCallbacks(reportLayout);
        main.postDelayed(reportLayout, 60);
    }

    private void reportLayoutIfChanged() {
        Layout now = layout();
        if (!now.sameAs(reported)) {
            reported = now;
            listener.onLayoutChanged(now);
        }
    }

    private void onWindowLayoutInfo(WindowLayoutInfo info) {
        // A fold or hinge only crosses the window while the device is open (flat or half open).
        boolean open = false;
        for (DisplayFeature feature : info.getDisplayFeatures()) {
            if (feature instanceof FoldingFeature) {
                open = true;
            }
        }
        if (open != unfolded) {
            unfolded = open;
            scheduleLayoutReport();
        }
    }

    // ------------------------------------------------------------------ lifecycle

    void onStart() {
        // MainActivity's EdgeToEdge.enable runs after the plugins load and styles the system bars
        // for the system's theme; put the student's own choice back.
        applyPalette(ShellPalette.current(activity));
        if (foldTracker == null) {
            foldTracker = new WindowInfoTrackerCallbackAdapter(WindowInfoTracker.getOrCreate(activity));
        }
        foldTracker.addWindowLayoutInfoListener(activity, ContextCompat.getMainExecutor(activity), foldListener);
    }

    void onStop() {
        if (foldTracker != null) {
            foldTracker.removeWindowLayoutInfoListener(foldListener);
        }
    }

    /** The activity handles its own configuration changes (manifest), so the web view lives through them. */
    void onConfigurationChanged() {
        // Posted: Capacitor's SystemBars plugin restyles the system bars on the same event, in no fixed order.
        main.post(() -> applyPalette(ShellPalette.current(activity)));
        scheduleLayoutReport();
    }
}
