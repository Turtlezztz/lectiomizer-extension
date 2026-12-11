package dk.lectiomizer.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.webkit.CookieManager;
import androidx.annotation.Nullable;
import androidx.webkit.CookieManagerCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.Logger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * The one cookie store of the app. On Android the in-app browser (WebSessionDialog), the app's
 * own web view and CapacitorHttp all use android.webkit.CookieManager (CapacitorCookieManager
 * hands every HTTP request's cookies to it), so nothing is ever copied between stores.
 *
 * What this adds:
 *
 * Keeping the Lectio session. Lectio's session cookies carry no expiry, and Capacitor deletes
 * every such cookie each time the app starts and each time its activity is destroyed
 * (CapacitorCookies.load / handleOnDestroy call removeSessionCookies). Android closes apps
 * freely, so the student would have to sign in with UniLogin or MitID again and again. The
 * student has allowed the session to be stored on the phone: we give those cookies an expiry,
 * which is all it takes for the web view to keep them in its own store on this device. They
 * are sent only where they were already sent (same host, path and flags), and the web view's
 * store is excluded from backups and device transfers (res/xml/data_extraction_rules.xml).
 *
 * Logging out locally. Android cannot list a domain's cookies; it can only answer "which
 * cookies go to this URL". So we remember which hosts the browser has been on for the domains
 * the web app cares about, and ask for each of them.
 *
 * Every method may be called from any thread (CookieManager is thread-safe).
 */
final class SessionCookies {

    /** Domains whose session cookies are kept across restarts. */
    private static final String[] KEPT_DOMAINS = { "lectio.dk" };
    /** Half a year: past any school term, and Lectio ends the session on its side long before. */
    private static final long KEEP_SECONDS = 180L * 24 * 60 * 60;
    private static final String KEY_HOSTS = "cookie_hosts";
    private static final String KEY_URLS = "cookie_urls";
    private static final String TAG = "SessionCookies";

    private final SharedPreferences prefs;
    /** Where Capacitor mirrors cookies that name no domain (the app's own origin). */
    private final String localUrl;
    private final CookieManager store = CookieManager.getInstance();
    private final Object lock = new Object();
    /** Domains the web app has named (cookieDomains), besides the kept ones. */
    private final Set<String> watched = new HashSet<>();

    SessionCookies(Context context, String localUrl) {
        prefs = context.getSharedPreferences(ShellPalette.PREFS, Context.MODE_PRIVATE);
        this.localUrl = localUrl;
        for (String domain : KEPT_DOMAINS) {
            watched.add(domain);
        }
    }

    /** The browser is about to open for these domains: note the hosts it visits under them. */
    void watch(Collection<String> domains) {
        synchronized (lock) {
            for (String domain : domains) {
                String clean = cleanDomain(domain);
                if (!clean.isEmpty()) {
                    watched.add(clean);
                }
            }
        }
    }

    /** A page committed in the browser. Its host, and for kept domains its URL (for cookies scoped to a path). */
    void visited(@Nullable String url) {
        Uri uri = url == null ? null : Uri.parse(url);
        String host = uri == null || uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (host.isEmpty() || !"https".equals(uri.getScheme())) {
            return;
        }
        synchronized (lock) {
            String domain = domainOf(host, watched);
            if (domain == null) {
                return;
            }
            SharedPreferences.Editor editor = prefs.edit();
            Set<String> hosts = new HashSet<>(prefs.getStringSet(KEY_HOSTS, new HashSet<>()));
            if (hosts.add(host)) {
                editor.putStringSet(KEY_HOSTS, hosts);
            }
            if (domainOf(host, Arrays.asList(KEPT_DOMAINS)) != null) {
                // One URL per host is enough: the last page, without its query.
                Set<String> urls = new HashSet<>();
                for (String known : prefs.getStringSet(KEY_URLS, new HashSet<>())) {
                    if (!host.equals(Uri.parse(known).getHost())) {
                        urls.add(known);
                    }
                }
                urls.add("https://" + host + (uri.getPath() == null || uri.getPath().isEmpty() ? "/" : uri.getPath()));
                editor.putStringSet(KEY_URLS, urls);
            }
            editor.apply();
        }
    }

    /**
     * Give the kept domains' session cookies an expiry so they survive the app being closed.
     * Call whenever they may have changed: after the browser closes and when the app goes to the
     * background. Follow it with flush().
     */
    void keepSessionCookies() {
        // Needs each cookie's attributes to set it again unchanged. Web views too old to tell
        // (before 2023) keep nothing; there the student signs in again after a restart.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO)) {
            try {
                for (String url : urlsFor(Arrays.asList(KEPT_DOMAINS))) {
                    for (String line : CookieManagerCompat.getCookieInfo(store, url)) {
                        Cookie cookie = Cookie.parse(line, Uri.parse(url).getHost());
                        if (cookie != null && !cookie.persistent && !cookie.partitioned) {
                            store.setCookie(cookie.url(), cookie.header() + "; Max-Age=" + KEEP_SECONDS);
                        }
                    }
                }
            } catch (RuntimeException ex) {
                Logger.error(TAG, "Could not keep the session cookies", ex);
            }
        }
    }

    /** Write the store to disk now; the web view otherwise does it at its leisure. Blocks, so not for the main thread. */
    void flush() {
        store.flush();
    }

    /** Delete every cookie of the domains and their subdomains that we can find. */
    void clear(Collection<String> domains) {
        List<String> clean = new ArrayList<>();
        for (String domain : domains) {
            if (!cleanDomain(domain).isEmpty()) {
                clean.add(cleanDomain(domain));
            }
        }
        boolean detailed = WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO);
        for (String url : urlsFor(clean)) {
            String host = Uri.parse(url).getHost();
            try {
                if (detailed) {
                    for (String line : CookieManagerCompat.getCookieInfo(store, url)) {
                        Cookie cookie = Cookie.parse(line, host);
                        if (cookie != null) {
                            expire(cookie);
                        }
                    }
                } else {
                    // Only names are known: try the two places a cookie usually lives.
                    String header = store.getCookie(url);
                    for (String pair : header == null ? new String[0] : header.split(";")) {
                        String name = pair.split("=", 2)[0].trim();
                        if (!name.isEmpty()) {
                            expire(new Cookie(name, "", host, false, "/"));
                            expire(new Cookie(name, "", domainOf(host, clean), true, "/"));
                        }
                    }
                }
            } catch (RuntimeException ex) {
                Logger.error(TAG, "Could not clear cookies for " + host, ex);
            }
        }
        forget(clean);
        store.flush();
    }

    private void expire(Cookie cookie) {
        String gone = cookie.name + "=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=" + cookie.path;
        store.setCookie(cookie.url(), gone + (cookie.domainWide ? "; Domain=" + cookie.host : "") + "; Secure");
        // CapacitorCookieManager.put stores a second copy of every domain-less cookie from an
        // HTTP response on the app's own origin. A logout must not leave that one behind.
        if (localUrl != null && !localUrl.isEmpty()) {
            store.setCookie(localUrl, gone);
        }
    }

    /** "https://host/" for every host we know under the domains, plus the remembered pages. */
    private Set<String> urlsFor(Collection<String> domains) {
        Set<String> urls = new LinkedHashSet<>();
        synchronized (lock) {
            for (String domain : domains) {
                urls.add("https://" + domain + "/");
                urls.add("https://www." + domain + "/");
            }
            for (String host : prefs.getStringSet(KEY_HOSTS, new HashSet<>())) {
                if (domainOf(host, domains) != null) {
                    urls.add("https://" + host + "/");
                }
            }
            for (String url : prefs.getStringSet(KEY_URLS, new HashSet<>())) {
                if (domainOf(Uri.parse(url).getHost(), domains) != null) {
                    urls.add(url);
                }
            }
        }
        return urls;
    }

    private void forget(Collection<String> domains) {
        synchronized (lock) {
            Set<String> hosts = new HashSet<>();
            for (String host : prefs.getStringSet(KEY_HOSTS, new HashSet<>())) {
                if (domainOf(host, domains) == null) {
                    hosts.add(host);
                }
            }
            Set<String> urls = new HashSet<>();
            for (String url : prefs.getStringSet(KEY_URLS, new HashSet<>())) {
                if (domainOf(Uri.parse(url).getHost(), domains) == null) {
                    urls.add(url);
                }
            }
            prefs.edit().putStringSet(KEY_HOSTS, hosts).putStringSet(KEY_URLS, urls).apply();
        }
    }

    /** The domain the host is, or is a subdomain of; null if none. */
    @Nullable
    private static String domainOf(@Nullable String host, Collection<String> domains) {
        if (host == null) {
            return null;
        }
        for (String domain : domains) {
            if (host.equals(domain) || host.endsWith("." + domain)) {
                return domain;
            }
        }
        return null;
    }

    private static String cleanDomain(@Nullable String domain) {
        String clean = domain == null ? "" : domain.trim().toLowerCase(Locale.ROOT);
        while (clean.startsWith(".")) {
            clean = clean.substring(1);
        }
        return clean;
    }

    /** One cookie as the web view describes it: "name=value; domain=.lectio.dk; path=/; secure; httponly". */
    private static final class Cookie {

        final String name;
        final String value;
        /** Without a leading dot. */
        final String host;
        /** Sent to subdomains too (set with a Domain attribute), as opposed to this host only. */
        final boolean domainWide;
        final String path;
        boolean secure;
        boolean httpOnly;
        boolean persistent;
        boolean partitioned;
        String sameSite;

        Cookie(String name, String value, String host, boolean domainWide, String path) {
            this.name = name;
            this.value = value;
            this.host = host;
            this.domainWide = domainWide;
            this.path = path;
        }

        /** @param askedHost the host the web view was asked about */
        @Nullable
        static Cookie parse(String line, String askedHost) {
            String[] parts = line.split(";");
            int equals = parts[0].indexOf('=');
            if (equals <= 0) {
                return null;
            }
            String domain = null;
            String path = "/";
            Cookie flags = new Cookie("", "", "", false, "/");
            for (int i = 1; i < parts.length; i++) {
                String[] attribute = parts[i].trim().split("=", 2);
                String key = attribute[0].trim().toLowerCase(Locale.ROOT);
                String attributeValue = attribute.length > 1 ? attribute[1].trim() : "";
                switch (key) {
                    case "domain" -> domain = attributeValue.toLowerCase(Locale.ROOT);
                    case "path" -> path = attributeValue.isEmpty() ? "/" : attributeValue;
                    case "secure" -> flags.secure = true;
                    case "httponly" -> flags.httpOnly = true;
                    case "expires", "max-age" -> flags.persistent = true;
                    case "partitioned" -> flags.partitioned = true;
                    case "samesite" -> flags.sameSite = attributeValue;
                    default -> {}
                }
            }
            // A leading dot marks a cookie for the whole domain. So does a domain other than the
            // host we asked about: a cookie for one host only is never sent to another.
            boolean domainWide = domain != null && (domain.startsWith(".") || !domain.equals(askedHost));
            String host = domain == null ? askedHost : cleanDomain(domain);
            Cookie cookie = new Cookie(parts[0].substring(0, equals).trim(), parts[0].substring(equals + 1).trim(), host, domainWide, path);
            cookie.secure = flags.secure;
            cookie.httpOnly = flags.httpOnly;
            cookie.persistent = flags.persistent;
            cookie.partitioned = flags.partitioned;
            cookie.sameSite = flags.sameSite;
            return cookie;
        }

        /** A URL the cookie belongs to; setting it there keeps it the same cookie. */
        String url() {
            return "https://" + host + path;
        }

        /** As a Set-Cookie value, without an expiry. */
        String header() {
            StringBuilder header = new StringBuilder(name).append('=').append(value).append("; Path=").append(path);
            if (domainWide) {
                header.append("; Domain=").append(host);
            }
            if (secure) {
                header.append("; Secure");
            }
            if (httpOnly) {
                header.append("; HttpOnly");
            }
            if (sameSite != null && !sameSite.isEmpty()) {
                header.append("; SameSite=").append(sameSite);
            }
            return header.toString();
        }
    }
}
