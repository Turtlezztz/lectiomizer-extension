package dk.lectiomizer.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.ColorUtils;

/**
 * The colours of everything the native shell draws: the app's design tokens (colors.xml, from
 * src/styles/app.css) for the theme the student chose in the app, plus their accent.
 *
 * The choice is remembered here as well as in the web app, so the next start is already light or
 * dark before the web app has loaded and told us.
 *
 * Everything is coloured in code rather than by switching the activity's night mode
 * (AppCompatDelegate): with uiMode handled by the activity itself, that rewrites shared resources
 * in place and "system" can then stay stuck on the last forced choice. Only what Android draws on
 * its own (a JavaScript alert, the text selection menu) therefore follows the system's theme.
 */
final class ShellPalette {

    static final String MODE_SYSTEM = "system";
    static final String MODE_LIGHT = "light";
    static final String MODE_DARK = "dark";

    /** The shell's own small notes. Excluded from backups (res/xml/data_extraction_rules.xml). */
    static final String PREFS = "lectiomizer_shell";
    private static final String KEY_MODE = "theme_mode";
    private static final String KEY_ACCENT = "theme_accent";

    final boolean dark;
    final int bg;
    final int border;
    final int fg;
    final int fgMuted;
    /** The selected tab and the bar buttons. */
    final int accent;
    /** Text on a filled accent (badges). */
    final int accentFg;
    /** The pill behind the selected tab, and pressed states. */
    final int accentWash;

    private ShellPalette(Context context, boolean dark, @Nullable Integer accent) {
        this.dark = dark;
        bg = ContextCompat.getColor(context, dark ? R.color.lm_dark_bg : R.color.lm_light_bg);
        border = ContextCompat.getColor(context, dark ? R.color.lm_dark_border : R.color.lm_light_border);
        fg = ContextCompat.getColor(context, dark ? R.color.lm_dark_fg : R.color.lm_light_fg);
        fgMuted = ContextCompat.getColor(context, dark ? R.color.lm_dark_fg_muted : R.color.lm_light_fg_muted);
        this.accent = accent != null ? accent : ContextCompat.getColor(context, dark ? R.color.lm_dark_accent : R.color.lm_light_accent);
        // The web app's accent-fg is near white on light and near black on dark for every preset.
        accentFg = ContextCompat.getColor(context, dark ? R.color.lm_dark_accent_fg : R.color.lm_light_accent_fg);
        // Derived instead of taken from the tokens: the web app only tells us the one accent colour.
        accentWash = ColorUtils.setAlphaComponent(this.accent, dark ? 0x40 : 0x26);
    }

    /** The palette for the remembered choice. */
    static ShellPalette current(Context context) {
        SharedPreferences prefs = prefs(context);
        Integer accent = prefs.contains(KEY_ACCENT) ? prefs.getInt(KEY_ACCENT, 0) : null;
        return new ShellPalette(context, isDark(context, mode(context)), accent);
    }

    static String mode(Context context) {
        return prefs(context).getString(KEY_MODE, MODE_SYSTEM);
    }

    /** Remember the web app's choice. A missing accent means the default coral. */
    static void remember(Context context, @NonNull String mode, @Nullable Integer accent) {
        SharedPreferences.Editor editor = prefs(context).edit().putString(KEY_MODE, mode);
        if (accent != null) {
            editor.putInt(KEY_ACCENT, accent);
        } else {
            editor.remove(KEY_ACCENT);
        }
        editor.apply();
    }

    /** #rrggbb from the web app, or null if it is anything else. */
    @Nullable
    static Integer parseAccent(@Nullable String hex) {
        if (hex == null || !hex.matches("#[0-9a-fA-F]{6}")) {
            return null;
        }
        return Color.parseColor(hex);
    }

    private static boolean isDark(Context context, String mode) {
        if (MODE_DARK.equals(mode)) {
            return true;
        }
        if (MODE_LIGHT.equals(mode)) {
            return false;
        }
        int night = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return night == Configuration.UI_MODE_NIGHT_YES;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
