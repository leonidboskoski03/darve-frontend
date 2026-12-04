// This module is injected by the design server into both product HTML entries.
// Blurred dashboard backdrop iframes must not own the design-state menu/cookie.
if (new URLSearchParams(location.search).get('designEmbed') !== '1') {
  const panel = document.createElement('div');
  panel.className = 'darve-design-switcher';
  const placePanel = () => {
    const mobile = window.matchMedia('(max-width: 52rem)').matches;
    const bottom = mobile ? 'calc(4.75rem + env(safe-area-inset-bottom, 0px))' : '12px';
    panel.style.cssText =
      'position:fixed;bottom:' +
      bottom +
      ';right:12px;top:auto;z-index:99999;width:min(18rem,calc(100vw - 24px));font:500 0.875rem system-ui,sans-serif;color:#fff';
  };
  placePanel();
  window.addEventListener('resize', placePanel);

  const style = document.createElement('style');
  style.textContent = `
.darve-design-switcher { position: relative; }
.darve-design-switcher__control {
  display:flex;align-items:center;justify-content:space-between;gap:0.75rem;
  width:100%;min-height:2.75rem;padding:0.55rem 0.9rem;
  border:1px solid #2a2a2f;border-radius:0.85rem;background:#0f0f11;color:#fff;
  font:inherit;font-weight:500;text-align:left;cursor:pointer;
}
.darve-design-switcher__control::after {
  content:'';width:0.45rem;height:0.45rem;
  border-right:1.5px solid #b4b4be;border-bottom:1.5px solid #b4b4be;
  transform:translateY(-15%) rotate(45deg);transition:transform 120ms ease;
}
.darve-design-switcher.is-open .darve-design-switcher__control::after {
  transform:translateY(15%) rotate(225deg);
}
.darve-design-switcher__control:hover { border-color:#3f3f46; }
.darve-design-switcher__menu {
  position:absolute;left:0;right:0;bottom:calc(100% + 0.4rem);
  margin:0;padding:0.45rem;list-style:none;display:none;gap:0.2rem;
  border:1px solid #2a2a2f;border-radius:0.85rem;background:#0b0b0c;
  box-shadow:0 16px 40px rgb(0 0 0 / 45%);max-height:min(22rem,50vh);overflow:auto;
}
.darve-design-switcher.is-open .darve-design-switcher__menu { display:grid; }
.darve-design-switcher__menu button {
  display:flex;align-items:center;width:100%;min-height:2.55rem;
  padding:0.65rem 0.85rem;border:0;border-radius:0.6rem;background:transparent;
  color:#cfcfd4;font:inherit;font-weight:500;text-align:left;cursor:pointer;
}
.darve-design-switcher__menu button:hover,
.darve-design-switcher__menu button.is-active { background:#161618;color:#fff; }
.darve-design-switcher__menu button.is-active { background:rgb(160 0 112 / 18%); }
.darve-design-switcher__hint {
  margin:0 0 0.35rem;color:#b4b4be;font-size:0.75rem;font-weight:700;
  letter-spacing:0.06em;text-transform:uppercase;
}
.darve-design-switcher__palette {
  display:flex;align-items:center;justify-content:space-between;gap:0.75rem;
  width:100%;min-height:2.45rem;margin:0 0 0.45rem;padding:0.5rem 0.85rem;
  border:1px solid #2a2a2f;border-radius:0.85rem;background:#161618;color:#fff;
  font:inherit;font-weight:600;text-align:left;cursor:pointer;
}
.darve-design-switcher__palette:hover { border-color:#3f3f46;background:#1c1c1f; }
.darve-design-switcher__palette[hidden] { display:none !important; }
.darve-design-switcher__palette-meta {
  color:#b4b4be;font-size:0.75rem;font-weight:600;letter-spacing:0.02em;
}
`;
  document.head.append(style);

  const PALETTE_KEY = 'darve-design-palette';
  type Palette = 'graphite' | 'classic';

  function isLandingRoute() {
    const path = location.pathname;
    return path === '/' || path === '/welcome' || Boolean(document.querySelector('.landing'));
  }

  function readPalette(): Palette {
    const raw = sessionStorage.getItem(PALETTE_KEY);
    return raw === 'classic' ? 'classic' : 'graphite';
  }

  function applyPalette(next: Palette) {
    if (isLandingRoute()) {
      document.documentElement.removeAttribute('data-darve-palette');
      return;
    }
    document.documentElement.setAttribute('data-darve-palette', next);
    sessionStorage.setItem(PALETTE_KEY, next);
  }

  function syncPaletteControl() {
    const landing = isLandingRoute();
    paletteBtn.hidden = landing;
    if (landing) {
      document.documentElement.removeAttribute('data-darve-palette');
      return;
    }
    const mode = readPalette();
    applyPalette(mode);
    paletteBtn.setAttribute('aria-pressed', mode === 'classic' ? 'true' : 'false');
    paletteLabel.textContent = mode === 'classic' ? 'Classic (old)' : 'Graphite (new)';
    paletteMeta.textContent = 'Tap to compare';
  }

  const paletteBtn = document.createElement('button');
  paletteBtn.type = 'button';
  paletteBtn.className = 'darve-design-switcher__palette';
  paletteBtn.setAttribute('aria-label', 'Toggle app color palette');
  const paletteLabel = document.createElement('span');
  const paletteMeta = document.createElement('span');
  paletteMeta.className = 'darve-design-switcher__palette-meta';
  paletteBtn.append(paletteLabel, paletteMeta);
  paletteBtn.addEventListener('click', () => {
    const next: Palette = readPalette() === 'classic' ? 'graphite' : 'classic';
    applyPalette(next);
    syncPaletteControl();
  });

  const hint = document.createElement('p');
  hint.className = 'darve-design-switcher__hint';
  hint.textContent = 'Design states';

  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'darve-design-switcher__control';
  control.setAttribute('aria-haspopup', 'listbox');
  control.setAttribute('aria-expanded', 'false');
  control.setAttribute('aria-label', 'Design preview state');
  control.textContent = 'Choose a screen or state';

  const menu = document.createElement('ul');
  menu.className = 'darve-design-switcher__menu';
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', 'Design preview state');

  panel.append(paletteBtn, hint, control, menu);
  document.body.append(panel);
  syncPaletteControl();

  type Menu = { current: string; states: Record<string, [string, string]> };
  const designMenu = (await fetch('/__design/menu').then((response) => response.json())) as Menu;
  let currentValue = '';

  function setOpen(open: boolean) {
    panel.classList.toggle('is-open', open);
    control.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderOptions() {
    menu.replaceChildren();
    for (const [key, [name]] of Object.entries(designMenu.states)) {
      const item = document.createElement('li');
      item.setAttribute('role', 'presentation');
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', key === currentValue ? 'true' : 'false');
      if (key === currentValue) button.classList.add('is-active');
      button.textContent = name;
      button.addEventListener('click', () => {
        setOpen(false);
        void selectState(key);
      });
      item.append(button);
      menu.append(item);
    }
  }

  function setChoice(next: string) {
    currentValue = next;
    const entry = designMenu.states[next];
    control.textContent = entry?.[0] ?? 'Choose a screen or state';
    renderOptions();
  }

  function matchesLocation(url: string) {
    const target = new URL(url, location.origin);
    if (target.pathname !== location.pathname) return false;
    if (target.hash && target.hash !== location.hash) return false;
    if (!target.search) return true;
    const want = new URLSearchParams(target.search);
    const have = new URLSearchParams(location.search);
    for (const [key, value] of want) if (have.get(key) !== value) return false;
    return true;
  }

  function stateForLocation(preferred?: string) {
    const matches = Object.entries(designMenu.states)
      .filter(([, [, url]]) => matchesLocation(url))
      .map(([key]) => key);
    if (matches.length === 0) return null;
    if (preferred && matches.includes(preferred)) return preferred;
    if (designMenu.current && matches.includes(designMenu.current)) return designMenu.current;
    return matches[0] ?? null;
  }

  async function rememberState(next: string) {
    const response = await fetch('/__design/state/' + encodeURIComponent(next), { method: 'POST' });
    if (!response.ok) return false;
    designMenu.current = next;
    return true;
  }

  async function selectState(next: string) {
    const entry = designMenu.states[next];
    if (!entry) return;
    if (!(await rememberState(next))) return;
    setChoice(next);
    const target = new URL(entry[1], location.origin);
    if (target.href === location.href) location.reload();
    else location.assign(target.href);
  }

  async function syncFromLocation() {
    syncPaletteControl();
    const next = stateForLocation(currentValue || designMenu.current);
    if (!next) {
      setChoice('');
      return;
    }
    if (currentValue === next) return;
    setChoice(next);
    if (designMenu.current !== next) await rememberState(next);
  }

  control.addEventListener('click', () => {
    setOpen(!panel.classList.contains('is-open'));
  });
  document.addEventListener('mousedown', (event) => {
    if (!panel.contains(event.target as Node)) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });

  setChoice(stateForLocation(designMenu.current) ?? designMenu.current);
  void syncFromLocation();

  const historyMethods = ['pushState', 'replaceState'] as const;
  for (const method of historyMethods) {
    const original = history[method].bind(history);
    history[method] = ((...args: Parameters<History['pushState']>) => {
      const result = original(...args);
      void syncFromLocation();
      return result;
    }) as History['pushState'];
  }
  window.addEventListener('popstate', () => {
    void syncFromLocation();
  });

  window.addEventListener('darve-design-embedded-paid', () => {
    void fetch('/__design/embedded-paid', { method: 'POST' });
  });
}

export {};
