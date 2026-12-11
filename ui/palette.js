function palette() {
  if (!state || document.querySelector('dialog[open]')) return;
  modal('Comandi rapidi', dialog => {
    dialog.classList.add('command-dialog');
    const results = el('div', {class: 'palette-results', id: 'palette-results', role: 'listbox', 'aria-label': 'Risultati'});
    const input = el('input', {
      type: 'text', role: 'combobox', 'aria-label': 'Cerca una nota o un comando', 'aria-expanded': 'true',
      'aria-autocomplete': 'list', 'aria-controls': results.id, autofocus: true, autocomplete: 'off',
      placeholder: 'Cerca una nota o un comando', oninput: refresh
    });

    const actions = [
      {label: 'Nuova nota', glyph: 'plus', run: () => noteDialog()},
      {label: 'Tutte le note', glyph: 'grid', run: () => navigate('notes')},
      {label: 'Impostazioni', glyph: 'settings', run: () => navigate('settings')},
      {label: 'Blocca archivio', glyph: 'lock', run: () => api.lock()}
    ];
    const noteEntry = note => ({
      label: note.title, glyph: isLink(note.content) ? 'external' : 'note',
      run() {
        Object.assign(view, {page: 'notes', group: null, selected: null});
        noteFilters.set(null, 'all');
        render();
        selectNote(note.id, true);
        document.getElementById('row-' + note.id)?.scrollIntoView({block: 'nearest'});
      }
    });
    const folders = state.groups.map(group => ({label: group.name, glyph: 'folder', run: () => navigate('notes', group.id)}));
    const notes = state.notes.map(noteEntry);
    const recents = recentNotes.map(id => state.notes.find(note => note.id === id)).filter(Boolean).map(noteEntry);
    let matches = [];
    let options = [];
    let cursor = 0;

    function run(action) {
      dialog.close();
      return action();
    }

    function highlight(index, scroll = false) {
      if (!options.length) {
        input.removeAttribute('aria-activedescendant');
        return;
      }
      cursor = index;
      options.forEach((option, i) => option.setAttribute('aria-selected', String(i === cursor)));
      const active = options[cursor];
      input.setAttribute('aria-activedescendant', active.id);
      if (scroll) active.scrollIntoView({block: 'nearest'});
    }

    function refresh() {
      const query = input.value.trim().toLocaleLowerCase();
      const groups = query ? [['Note', notes], ['Raccolte', folders], ['Comandi', actions]]
        : [['Recenti', recents], ['Comandi', actions], ['Note', recents.length ? [] : notes.slice(0, 5)]];
      matches = [];
      options = [];

      const sections = [];
      for (const [label, entries] of groups) {
        const filtered = entries.filter(entry => entry.label.toLocaleLowerCase().includes(query));
        if (!filtered.length) continue;
        const section = el('div', {role: 'group', 'aria-label': label},
          el('div', {class: 'command-group', 'aria-hidden': 'true'}, label));
        for (const entry of filtered) {
          const index = matches.push(entry) - 1;
          const option = el('div', {
            id: 'command-' + index, class: 'command-option', role: 'option',
            onpointermove: () => highlight(index),
            onmousedown: event => event.preventDefault(),
            onclick: guard(() => run(entry.run))
          }, icon(entry.glyph), el('span', {}, entry.label), el('span', {class: 'command-enter', 'aria-hidden': 'true'}, '↵'));
          options.push(option);
          section.append(option);
        }
        sections.push(section);
      }
      results.replaceChildren(...sections);
      if (!sections.length) results.append(el('p', {class: 'command-empty', role: 'status'}, 'Nessun risultato'));
      results.scrollTop = 0;
      highlight(0);
    }

    input.addEventListener('keydown', guard(event => {
      if (!matches.length) return;
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        return run(matches[cursor].run);
      }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        highlight((cursor + step + options.length) % options.length, true);
      }
    }));
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    });
    refresh();
    return el('div', {class: 'palette'},
      el('div', {class: 'command-input'}, icon('search'), input),
      results,
      el('footer', {class: 'command-footer'},
        el('span', {}, el('kbd', {}, '↑'), el('kbd', {}, '↓'), ' Naviga'),
        el('span', {}, el('kbd', {}, 'Invio'), ' Apri'),
        el('span', {}, el('kbd', {}, 'Esc'), ' Chiudi')));
  });
}