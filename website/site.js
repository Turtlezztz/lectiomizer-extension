// Lectiomizer website: theme, top navigation, browser-aware download, install count,
// screenshot tabs and the teachers' opt-out mail. Shared by every page; each part
// only runs when its elements are on the page.
(() => {
  const REPO = 'Turtlezztz/lectiomizer-extension';
  const RELEASES = `https://github.com/${REPO}/releases/latest`;
  const CHROME_STORE = 'https://chromewebstore.google.com/detail/lectiomizer/bcjodfpidkofibnfmdobgdmgdelekhdc';
  const STATS = 'https://lectiomizer.turtlezz.dk/v1/stats';
  const CONTACT = 'ov@turtlezz.dk';
  const $ = (id) => document.getElementById(id);
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  /* ---------- Theme: System → Lyst → Mørkt, like the app ---------- */
  const root = document.documentElement;
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => root.dataset.theme === 'dark' || (!root.dataset.theme && mq.matches);
  const DARK_SHOTS = new Set(['overview', 'schedule']);
  const shotSrc = (name) => `/assets/${name}${isDark() && DARK_SHOTS.has(name) ? '-dark' : ''}.png`;
  const nameOf = (src) => /\/assets\/([a-z]+)(?:-dark)?\.png/.exec(src)?.[1];
  const refreshShots = () => document.querySelectorAll('img[data-shot-src]').forEach((img) => {
    const name = nameOf(img.getAttribute('src'));
    if (name) img.src = shotSrc(name);
  });

  const themeBtn = $('theme');
  let theme = store.get('theme') || 'system';
  function applyTheme() {
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    const label = { system: 'System', light: 'Lyst', dark: 'Mørkt' }[theme];
    const icon = { system: 'i-sunmoon', light: 'i-sun', dark: 'i-moon' }[theme];
    if (themeBtn) {
      themeBtn.title = `Tema: ${label}`;
      themeBtn.setAttribute('aria-label', `Tema: ${label}`);
      themeBtn.querySelector('use').setAttribute('href', `/assets/icons.svg#${icon}`);
    }
    refreshShots();
  }
  applyTheme();
  themeBtn?.addEventListener('click', () => {
    theme = { system: 'light', light: 'dark', dark: 'system' }[theme];
    store.set('theme', theme);
    applyTheme();
  });
  mq.addEventListener?.('change', () => theme === 'system' && applyTheme());

  /* ---------- Top navigation ---------- */
  const topnav = $('topnav');
  const onScroll = () => topnav?.classList.toggle('scrolled', window.scrollY > 4);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const menuBtn = $('menu-btn'), menu = $('mobile-menu');
  const setMenu = (open) => {
    if (!menu) return;
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.querySelector('use').setAttribute('href', `/assets/icons.svg#${open ? 'i-x' : 'i-menu'}`);
  };
  menuBtn?.addEventListener('click', () => setMenu(menu.hidden));
  menu?.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));
  matchMedia('(min-width: 721px)').addEventListener?.('change', (e) => e.matches && setMenu(false));

  /* ---------- Screenshot tabs (Features) ---------- */
  const tabs = [...document.querySelectorAll('.tab')];
  const shotImg = $('shot-img');
  const altText = { schedule: 'Skemaet', assignments: 'Opgaverne', homework: 'Lektierne', messages: 'Beskederne', grades: 'Karaktererne' };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      shotImg.src = shotSrc(tab.dataset.shot);
      shotImg.alt = `${altText[tab.dataset.shot]} i Lectiomizer`;
    });
    tab.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });
  });

  /* ---------- Which browser is this? ---------- */
  function detectBrowser() {
    const ua = navigator.userAgent;
    const brands = (navigator.userAgentData?.brands || []).map((b) => b.brand);
    const iPadOS = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    const mobile = navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/.test(ua) || iPadOS;
    let name;
    if (/Firefox|FxiOS/.test(ua)) name = 'firefox';
    else if (/Edg(A|iOS)?\//.test(ua) || brands.includes('Microsoft Edge')) name = 'edge';
    else if (/OPR\/|Opera/.test(ua) || brands.includes('Opera')) name = 'opera';
    else if (navigator.brave || brands.includes('Brave')) name = 'brave';
    else if (/SamsungBrowser/.test(ua)) name = 'samsung';
    else if (/Chrome|Chromium|CriOS/.test(ua)) name = 'chrome';
    else if (/Safari/.test(ua)) name = 'safari';
    else name = 'other';
    return { name, mobile };
  }

  const LABEL = { chrome: 'Chrome', edge: 'Edge', opera: 'Opera', brave: 'Brave', firefox: 'Firefox', safari: 'Safari', samsung: 'Samsung Internet', other: 'din browser' };
  const { name, mobile } = detectBrowser();
  const chromium = ['chrome', 'edge', 'opera', 'brave'].includes(name);
  const firefox = name === 'firefox' && !mobile;

  // Where "Download" goes. Firefox gets the signed XPI once the release is known.
  let target = { href: '/#alle-browsere', external: false };
  if (!mobile && chromium) target = { href: CHROME_STORE, external: true };
  else if (firefox) target = { href: RELEASES, external: false };
  const pointAt = (a) => {
    a.href = target.href;
    if (target.external) { a.target = '_blank'; a.rel = 'noreferrer'; } else { a.removeAttribute('target'); }
  };
  const downloadLinks = () => [...document.querySelectorAll('[data-download]'), $('dl-primary')].filter(Boolean);
  downloadLinks().forEach(pointAt);

  const primaryLabel = $('dl-primary-label'), note = $('dl-note');
  if (primaryLabel) {
    if (mobile) {
      primaryLabel.textContent = 'Se browsere til computer';
      note.textContent = 'Lectiomizer er en udvidelse til browseren på din computer. Åbn siden der for at hente den.';
    } else if (chromium) {
      primaryLabel.textContent = `Tilføj til ${LABEL[name]}`;
      note.textContent = {
        chrome: 'Gratis fra Chrome Web Store. Den opdaterer sig selv.',
        brave: 'Gratis fra Chrome Web Store. Den opdaterer sig selv.',
        edge: 'Fra Chrome Web Store. Edge spørger, om du vil tillade udvidelser fra andre butikker. Tryk Tillad og derefter Tilføj til Chrome.',
        opera: 'Fra Chrome Web Store. Installer først "Install Chrome Extensions" fra Operas egen butik.',
      }[name];
    } else if (firefox) {
      primaryLabel.textContent = 'Tilføj til Firefox';
      const v = /Firefox\/(\d+)/.exec(navigator.userAgent);
      note.textContent = v && Number(v[1]) < 142
        ? `Du har Firefox ${v[1]}. Opdater til version 142 eller nyere først (Hjælp → Om Firefox).`
        : 'Signeret af Mozilla og opdaterer sig selv. Firefox spørger, om github.com må installere tilføjelser: tryk Fortsæt til installation og derefter Tilføj.';
    } else if (name === 'safari') {
      primaryLabel.textContent = 'Se understøttede browsere';
      note.textContent = 'Safari er ikke understøttet endnu. Brug Chrome, Edge, Brave eller Firefox.';
    } else {
      primaryLabel.textContent = 'Vælg din browser';
    }
  }
  if (!mobile) document.querySelector(`.browser[data-browser="${firefox ? 'firefox' : name === 'chrome' ? 'chrome' : chromium ? 'edge' : ''}"]`)?.classList.add('current');

  /* ---------- Latest release: version and the signed Firefox file ---------- */
  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((rel) => {
      const version = rel.tag_name?.replace(/^v/, '');
      if (version && $('version-badge')) $('version-badge').textContent = `Version ${version} er ude`;
      const xpi = rel.assets?.find((a) => a.name.endsWith('-firefox.xpi'))?.browser_download_url;
      if (!xpi) return;
      if ($('firefox-card')) {
        $('firefox-card').href = xpi;
        $('firefox-card-sub').textContent = `Version ${version} · Firefox 142+`;
      }
      if (firefox) { target = { href: xpi, external: false }; downloadLinks().forEach(pointAt); }
    })
    .catch(() => { /* GitHub rate limit or offline: the links already go to the releases page */ });

  /* ---------- Install count (GET /v1/stats) ---------- */
  const installsPill = $('installs-pill');
  if (installsPill) {
    fetch(STATS)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(({ installs }) => {
        if (!Number.isInteger(installs) || installs < 1) return;
        installsPill.innerHTML = `<strong>${installs.toLocaleString('da-DK')}+</strong> installationer`;
        installsPill.hidden = false;
      })
      .catch(() => { /* the pill stays hidden */ });
  }

  /* ---------- Teachers: prefilled opt-out mail ---------- */
  const optout = $('optout-mail');
  if (optout) {
    const subject = 'Fravalg af lærerbedømmelser i Lectiomizer';
    const body = ['Hej,', '', 'Jeg vil gerne fravælge lærerbedømmelser i Lectiomizer.', '', 'Navn: ', 'Skole: ', 'Link til mit skema i Lectio (valgfrit): ', '', 'Venlig hilsen'].join('\n');
    optout.href = `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  const toast = $('toast');
  let toastTimer;
  const showToast = (text) => {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  };
  $('copy-mail')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(CONTACT); showToast(`${CONTACT} er kopieret`); } catch { showToast(CONTACT); }
  });
})();
