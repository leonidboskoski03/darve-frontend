// This module is injected by the design server into both product HTML entries.
// Blurred dashboard backdrop iframes must not own the design-state menu/cookie.
if (new URLSearchParams(location.search).get('designEmbed') !== '1') {
  const panel = document.createElement('details');
  const placePanel = () => {
    const mobile = window.matchMedia('(max-width: 52rem)').matches;
    const bottom = mobile ? 'calc(4.75rem + env(safe-area-inset-bottom, 0px))' : '12px';
    panel.style.cssText =
      'position:fixed;bottom:' +
      bottom +
      ';right:12px;top:auto;z-index:99999;padding:8px 12px;background:#181522;color:white;border:1px solid #8879a1;border-radius:8px;font:13px system-ui;max-width:min(280px,calc(100vw - 24px));box-shadow:0 10px 28px rgb(0 0 0 / 35%)';
  };
  placePanel();
  window.addEventListener('resize', placePanel);
  const label = document.createElement('summary');
  label.textContent = 'Design states';
  label.style.cursor = 'pointer';
  const choices = document.createElement('select');
  choices.setAttribute('aria-label', 'Design preview state');
  choices.style.cssText =
    'display:block;margin-top:8px;max-width:100%;padding:6px;color:#181522;background:white';
  const placeholder = new Option('Choose a screen or state', '');
  placeholder.disabled = true;
  choices.add(placeholder);
  panel.append(label, choices);
  document.body.append(panel);

  type Menu = { current: string; states: Record<string, [string, string]> };
  const menu = (await fetch('/__design/menu').then((response) => response.json())) as Menu;
  for (const [key, [name]] of Object.entries(menu.states)) choices.add(new Option(name, key));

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
    const matches = Object.entries(menu.states)
      .filter(([, [, url]]) => matchesLocation(url))
      .map(([key]) => key);
    if (matches.length === 0) return null;
    if (preferred && matches.includes(preferred)) return preferred;
    if (menu.current && matches.includes(menu.current)) return menu.current;
    return matches[0] ?? null;
  }

  async function rememberState(next: string) {
    const response = await fetch('/__design/state/' + encodeURIComponent(next), { method: 'POST' });
    if (!response.ok) return false;
    menu.current = next;
    return true;
  }

  async function selectState(next: string) {
    const entry = menu.states[next];
    if (!entry) return;
    if (!(await rememberState(next))) return;
    const target = new URL(entry[1], location.origin);
    if (target.href === location.href) location.reload();
    else location.assign(target.href);
  }

  async function syncFromLocation() {
    const next = stateForLocation(choices.value || menu.current);
    if (!next) {
      choices.value = '';
      return;
    }
    if (choices.value === next) return;
    choices.value = next;
    if (menu.current !== next) await rememberState(next);
  }

  choices.value = stateForLocation(menu.current) ?? menu.current;
  void syncFromLocation();

  choices.addEventListener('change', () => {
    void selectState(choices.value);
  });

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
