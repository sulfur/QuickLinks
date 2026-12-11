const api = window.quicklinks;
const root = document.querySelector('#app');
let state = null;
let mode = 'locked';
let setupImport = false;
const view = {page: 'notes', group: null, selected: null};
let recentNotes = [];
let mutations = Promise.resolve();

function mutate(change) {
  const operation = mutations.then(async () => {
    if (!state) throw Error('Archivio bloccato.');
    const next = structuredClone(state);
    change(next);
    await api.save(next);
    if (state) state = next;
  });
  mutations = operation.catch(() => {});
  return operation;
}

function setMode(nextMode) {
  mode = nextMode;
  render();
}

function navigate(page, group = null) {
  Object.assign(view, {page, group, selected: null});
  render();
  document.querySelector('.view-title')?.focus();
}

function selectNote(id, focusDetail = false) {
  view.selected = id;
  recentNotes = [id, ...recentNotes.filter(recent => recent !== id)].slice(0, 6);
  updateWorkspace();
  const card = document.getElementById('row-' + id);
  const narrow = matchMedia('(max-width: 860px)').matches;
  if (!narrow) card?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  if (focusDetail || narrow) {
    document.querySelector('.detail h2')?.focus({preventScroll: true});
  } else {
    card?.focus({preventScroll: true});
  }
}

function closeNote() {
  const id = view.selected;
  view.selected = null;
  updateWorkspace();
  const card = document.getElementById('row-' + id);
  card?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  (card ?? document.querySelector('.view-title'))?.focus({preventScroll: true});
}

function sidebar() {
  const nav = (label, glyph, page, group = null) => {
    const active = view.page === page && view.group === group;
    const item = button('', () => navigate(page, group), {glyph, style: 'nav', label});
    if (active) item.setAttribute('aria-current', 'page');
    item.append(el('span', {class: 'nav-label'}, label));
    return item;
  };

  const folders = state.groups.map(group => {
    const item = nav(group.name, 'folder', 'notes', group.id);
    item.addEventListener('dragover', event => {
      event.preventDefault();
      item.classList.add('drop');
    });
    item.addEventListener('dragleave', () => item.classList.remove('drop'));
    item.addEventListener('drop', guard(async event => {
      event.preventDefault();
      item.classList.remove('drop');
      const id = event.dataTransfer.getData('text/plain');
      if (!state.notes.some(note => note.id === id)) return;
      await mutate(next => {
        next.notes.find(note => note.id === id).groupId = group.id;
      });
      updateWorkspace();
      message('Nota spostata.');
    }));
    return item;
  });

  return el('aside', {class: 'sidebar', 'aria-label': 'Navigazione'},
    el('div', {class: 'wordmark'}, brand()),
    nav('Tutte le note', 'grid', 'notes'),
    el('div', {class: 'side-heading'}, el('span', {}, 'Raccolte'),
      button('', () => groupDialog(), {glyph: 'plus', style: 'ghost compact', label: 'Nuova raccolta'})),
    el('nav', {class: 'group-list', 'aria-label': 'Raccolte'}, folders),
    el('div', {class: 'side-bottom'},
      nav('Impostazioni', 'settings', 'settings'),
      button('Blocca archivio', () => api.lock(), {glyph: 'lock', style: 'nav'})));
}

const systemPalette = matchMedia('(prefers-color-scheme: light)');
let lightWindowControls = false;
function updateWindowControls() {
  const theme = state?.settings.theme ?? 'dark';
  const light = theme === 'light' || (theme === 'system' && systemPalette.matches);
  if (light === lightWindowControls) return;
  lightWindowControls = light;
  api.windowTheme(light).catch(() => {});
}
systemPalette.addEventListener('change', () => {
  if (state?.settings.theme !== 'system') return;
  updateWindowControls();
  document.querySelector('.wordmark')?.replaceChildren(brand());
});

function render() {
  document.documentElement.dataset.theme = state?.settings.theme ?? 'dark';
  updateWindowControls();
  if (!state || view.page !== 'notes') faviconObserver.disconnect();
  if (!state) {
    root.replaceChildren(gate());
    return;
  }

  const folder = state.groups.find(group => group.id === view.group);
  const title = view.page === 'settings' ? 'Impostazioni' : folder?.name ?? 'Tutte le note';
  const search = button('', palette, {glyph: 'search', style: 'search', label: 'Comandi rapidi, Ctrl+K'});
  search.append(el('span', {}, 'Cerca'), el('kbd', {}, 'Ctrl K'));
  const actions = el('div', {class: 'toolbar-actions'}, search);
  if (view.page === 'notes') {
    actions.append(button('Nuova nota', () => noteDialog(), {glyph: 'plus', style: 'primary'}));
  }
  root.replaceChildren(el('div', {class: 'shell'}, sidebar(), el('div', {class: 'body'},
    el('header', {class: 'topbar'},
      el('div', {class: 'view-heading'},
        icon(view.page === 'settings' ? 'settings' : folder ? 'folder' : 'grid'),
        el('h1', {class: 'view-title', tabindex: '-1'}, title)),
      actions),
    view.page === 'settings' ? settings() : workspace())));
}

api.onLock(() => {
  document.querySelectorAll('dialog').forEach(dialog => dialog.close());
  state = null;
  view.selected = null;
  recentNotes = [];
  noteFilters.clear();
  const toast = document.querySelector('#toast');
  toast.textContent = '';
  toast.classList.remove('visible');
  setMode('locked');
});

let lastActivity = 0;
function ping() {
  if (state && Date.now() - lastActivity > 1000) {
    lastActivity = Date.now();
    api.activity().catch(() => {});
  }
}
document.addEventListener('pointermove', ping);
document.addEventListener('keydown', event => {
  ping();
  if (!state) return;
  const target = event.target;
  const editing = target instanceof HTMLElement && (target.matches('input,textarea,select') || target.isContentEditable);
  const quickSearch = event.ctrlKey && event.key.toLowerCase() === 'k';
  if (quickSearch || (event.key === '/' && !editing && !event.ctrlKey && !event.altKey)) {
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    palette();
  }
  if (event.key === 'Escape' && view.selected && !document.querySelector('dialog[open]') && !event.defaultPrevented) closeNote();
});
Promise.all([api.status(), api.setupImport()]).then(([status, importOnSetup]) => {
  setupImport = importOnSetup;
  setMode(status);
}).catch(error => message(error.message));