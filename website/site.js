// Lectiomizer website: browser-aware download, theme, navigation.
(() => {
  const REPO = 'Turtlezztz/lectiomizer-extension';
  const RELEASES = `https://github.com/${REPO}/releases/latest`;
  const CHROME_STORE = 'https://chromewebstore.google.com/detail/lectiomizer/bcjodfpidkofibnfmdobgdmgdelekhdc';
  const CONTACT = 'ov@turtlezz.dk';
  const $ = (id) => document.getElementById(id);
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  /* ---------- Theme: System → Lyst → Mørkt, like the app ---------- */
  const themeBtn = $('theme');
  const heroImg = $('hero-img');
  const heroDarkSrc = $('hero-dark-src');
  const shotImg = $('shot-img');
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && mq.matches);
  let currentShot = 'schedule';
  const shotSrc = (name) => `assets/${name}${isDark() && (name === 'schedule' || name === 'overview') ? '-dark' : ''}.png`;
  function applyTheme(t) {
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    const label = { system: 'System', light: 'Lyst', dark: 'Mørkt' }[t];
    const icon = { system: 'i-sunmoon', light: 'i-sun', dark: 'i-moon' }[t];
    themeBtn.title = themeBtn.ariaLabel = `Tema: ${label}`;
    themeBtn.querySelector('use').setAttribute('href', `#${icon}`);
    heroDarkSrc?.remove(); // the JS picks the image so a forced theme wins over the system one
    heroImg.src = shotSrc('overview');
    shotImg.src = shotSrc(currentShot);
  }
  let theme = store.get('theme') || 'system';
  applyTheme(theme);
  themeBtn.addEventListener('click', () => {
    theme = { system: 'light', light: 'dark', dark: 'system' }[theme];
    store.set('theme', theme);
    applyTheme(theme);
  });
  mq.addEventListener?.('change', () => theme === 'system' && applyTheme(theme));

  /* ---------- Mobile drawer ---------- */
  const sidebar = $('sidebar'), scrim = $('scrim'), openBtn = $('menu-open');
  const setDrawer = (open) => {
    sidebar.classList.toggle('open', open);
    scrim.hidden = !open;
    openBtn.setAttribute('aria-expanded', String(open));
  };
  openBtn.addEventListener('click', () => setDrawer(true));
  $('menu-close').addEventListener('click', () => setDrawer(false));
  scrim.addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && setDrawer(false));
  sidebar.querySelectorAll('.nav-item').forEach((a) => a.addEventListener('click', () => setDrawer(false)));

  /* ---------- Scroll-spy: the active menu item follows the page ---------- */
  const navItems = [...document.querySelectorAll('.nav-item')];
  const sections = navItems.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  const setActive = (id) => navItems.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === `#${id}`));
  const spy = () => {
    const y = window.scrollY + 120;
    let current = sections[0];
    for (const s of sections) if (s.getBoundingClientRect().top + window.scrollY <= y) current = s;
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) current = sections[sections.length - 1];
    setActive(current.id);
  };
  addEventListener('scroll', spy, { passive: true });
  spy();

  /* ---------- Screenshot tabs ---------- */
  const tabs = [...document.querySelectorAll('.tab')];
  const altText = { schedule: 'Skemaet', assignments: 'Opgaverne', homework: 'Lektierne', messages: 'Beskederne', grades: 'Karaktererne' };
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    currentShot = tab.dataset.shot;
    shotImg.src = shotSrc(currentShot);
    shotImg.alt = `${altText[currentShot]} i Lectiomizer`;
  }));
  tabs.forEach((tab, i) => tab.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const next = tabs[(i + d + tabs.length) % tabs.length];
    next.focus(); next.click();
  }));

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

  const LABEL = { chrome: 'Chrome', edge: 'Edge', opera: 'Opera', brave: 'Brave', firefox: 'Firefox', safari: 'Safari', samsung: 'Samsung Internet', other: 'Din browser' };
  const { name, mobile } = detectBrowser();
  const primary = $('dl-primary'), primaryLabel = $('dl-primary-label');
  const sub = $('dl-sub'), note = $('dl-note'), pill = $('dl-browser-pill');
  pill.textContent = mobile ? 'Mobil' : LABEL[name];

  const chromium = ['chrome', 'edge', 'opera', 'brave'].includes(name);
  if (mobile) {
    primary.href = '#alle-browsere';
    primaryLabel.textContent = 'Se browsere til computer';
    sub.textContent = 'Lectiomizer er en udvidelse til browseren på din computer. Åbn siden på din computer for at hente den.';
  } else if (chromium) {
    primary.href = CHROME_STORE;
    primary.target = '_blank';
    primary.rel = 'noreferrer';
    primaryLabel.textContent = `Tilføj til ${LABEL[name]}`;
    sub.textContent = 'Fra Chrome Web Store. Den opdaterer sig selv.';
    if (name === 'edge') note.textContent = 'Edge spørger, om du vil tillade udvidelser fra andre butikker. Tryk Tillad, og derefter Tilføj til Chrome.';
    if (name === 'opera') note.textContent = 'I Opera skal du først installere "Install Chrome Extensions" fra Operas egen butik.';
    document.querySelector(`.browser[data-browser="${name === 'chrome' ? 'chrome' : 'edge'}"]`)?.classList.add('current');
  } else if (name === 'firefox') {
    primaryLabel.textContent = 'Tilføj til Firefox';
    sub.textContent = 'Signeret af Mozilla. Den opdaterer sig selv. Kræver Firefox 142 eller nyere.';
    note.textContent = 'Firefox spørger, om github.com må installere tilføjelser. Tryk Fortsæt til installation og derefter Tilføj.';
    document.querySelector('.browser[data-browser="firefox"]')?.classList.add('current');
    const v = /Firefox\/(\d+)/.exec(navigator.userAgent);
    if (v && Number(v[1]) < 142) note.textContent = `Du har Firefox ${v[1]}. Opdater til version 142 eller nyere først (Hjælp → Om Firefox).`;
  } else if (name === 'safari') {
    primary.href = '#alle-browsere';
    primaryLabel.textContent = 'Se understøttede browsere';
    sub.textContent = 'Safari er ikke understøttet endnu. Brug Chrome, Edge, Brave eller Firefox.';
  } else {
    primary.href = '#alle-browsere';
    primaryLabel.textContent = 'Vælg din browser';
    sub.textContent = 'Lectiomizer virker i Chrome, Edge, Brave, Opera og Firefox.';
  }

  /* ---------- Latest release: version and the signed Firefox file ---------- */
  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((rel) => {
      const version = rel.tag_name?.replace(/^v/, '');
      if (version) $('version-badge').textContent = `Version ${version}`;
      const xpi = rel.assets?.find((a) => a.name.endsWith('-firefox.xpi'))?.browser_download_url;
      if (!xpi) return;
      $('firefox-card').href = xpi;
      $('firefox-card-sub').textContent = `Version ${version} · Firefox 142+`;
      if (name === 'firefox' && !mobile) primary.href = xpi;
    })
    .catch(() => {
      // GitHub rate limit or offline: the links already fall back to the releases page.
      if (name === 'firefox' && !mobile) primary.href = RELEASES;
    });

  /* ---------- Install count from Lectiomizer's server (GET /v1/stats) ---------- */
  fetch('https://lectiomizer.turtlezz.dk/v1/stats')
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(({ installs }) => {
      if (!Number.isInteger(installs) || installs < 1) return;
      const pillEl = $('installs-pill');
      pillEl.textContent = `${installs.toLocaleString('da-DK')}+ installationer`;
      pillEl.hidden = false;
    })
    .catch(() => { /* the pill just stays hidden */ });

  /* ---------- Teachers: prefilled opt-out mail ---------- */
  const subject = 'Fravalg af lærerbedømmelser i Lectiomizer';
  const body = [
    'Hej,',
    '',
    'Jeg vil gerne fravælge lærerbedømmelser i Lectiomizer.',
    '',
    'Navn: ',
    'Skole: ',
    'Link til mit skema i Lectio (valgfrit): ',
    '',
    'Venlig hilsen',
  ].join('\n');
  $('optout-mail').href = `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const toast = $('toast');
  let toastTimer;
  const showToast = (text) => {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  };
  $('copy-mail').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(CONTACT); showToast(`${CONTACT} er kopieret`); }
    catch { showToast(CONTACT); }
  });
})();
