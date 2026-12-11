function groupDialog(group){
  modal(group?'Modifica raccolta':'Nuova raccolta',d=>{
    const input=el('input',{required:true,autofocus:true,value:group?.name,maxlength:100,placeholder:'Nome della raccolta'});
    return el('form',{onsubmit:guard(async e=>{
      e.preventDefault();const name=input.value.trim();if(!name)return;
      const item={...group,id:group?.id??crypto.randomUUID(),name};
      await mutate(next=>{next.groups=group?next.groups.map(g=>g.id===group.id?item:g):[...next.groups,item];});
      view.group=item.id;view.page='notes';view.selected=null;d.close();render();
    })},field('Nome',input),el('div',{class:'actions'},group?button('Elimina',()=>{
      d.close();confirmAction('Eliminare la raccolta?','Le note rimarranno in Tutte le note.',async()=>{
        await mutate(next=>{next.groups=next.groups.filter(g=>g.id!==group.id);next.notes.forEach(n=>{if(n.groupId===group.id)delete n.groupId;});});view.group=null;render();
      });
    },{style:'ghost danger-text'}):null,button('Annulla',()=>d.close()),el('button',{class:'primary'},'Salva')));
  });
}
function noteDialog(note){
  modal(note?'Modifica nota':'Nuova nota',d=>{
    const title=el('input',{required:true,autofocus:true,value:note?.title,placeholder:'Es. Accesso al server'});
    const content=el('textarea',{value:note?.content,rows:6,placeholder:'Testo, istruzioni o link'});
    const group=el('select',{},el('option',{value:''},'Nessuna raccolta'),state.groups.map(g=>el('option',{value:g.id},g.name)));
    group.value=note?.groupId??view.group??'';
    const list=el('div',{class:'param-list'});
    const push=value=>{const input=el('input',{type:'password',value:paramValue(value),autocomplete:'off',placeholder:'Valore del parametro'});const row=el('div',{class:'control-row'},input,button('',()=>{input.type=input.type==='password'?'text':'password';},{glyph:'eye',label:'Mostra o nascondi'}),button('',()=>row.remove(),{glyph:'trash',label:'Rimuovi parametro'}));list.append(row);};
    paramList(note??{}).forEach(push);
    return el('form',{onsubmit:guard(async e=>{
      e.preventDefault();if(!title.value.trim())return;
      const n={...note,id:note?.id??crypto.randomUUID(),title:title.value.trim(),content:content.value,groupId:group.value||undefined,createdAt:note?.createdAt??Date.now(),parameters:[...list.querySelectorAll('input')].map(i=>i.value).filter(x=>x.trim())};
      await mutate(next=>{next.notes=note?next.notes.map(x=>x.id===note.id?n:x):[n,...next.notes];});
      if (view.group && view.group !== n.groupId) view.group = null;
      d.close();
      const activeFilter = filters.find(entry => entry.id === noteFilters.get(view.group));
      if (activeFilter && !activeFilter.test(n)) noteFilters.set(view.group, 'all');
      render();
      selectNote(n.id, true);
      message('Nota salvata.');
    })},field('Titolo',title),field('Contenuto',content),field('Raccolta',group),el('div',{class:'field'},el('span',{},'Parametri'),list,button('Aggiungi parametro',()=>push(''),{glyph:'plus',style:'ghost'})),el('div',{class:'actions'},button('Annulla',()=>d.close()),el('button',{class:'primary'},'Salva nota')));
  });
}
const noteFilters = new Map();
const filters = [
  {id: 'all', label: 'Tutte', test: () => true},
  {id: 'links', label: 'Link', test: note => isLink(note.content)},
  {id: 'parameters', label: 'Con parametri', test: note => paramList(note).length > 0}
];

function updateWorkspace() {
  const existing = document.querySelector('.workspace');
  if (!existing || !state) return;
  const scrollTop = existing.querySelector('.note-list').scrollTop;
  const next = workspace();
  existing.replaceWith(next);
  next.querySelector('.note-list').scrollTop = scrollTop;
}

function workspace() {
  faviconObserver.disconnect();
  const folder = state.groups.find(group => group.id === view.group);
  const scope = state.notes.filter(note => !view.group || note.groupId === view.group);
  const filterId = noteFilters.get(view.group) ?? 'all';
  const filter = filters.find(entry => entry.id === filterId);
  const items = scope.filter(filter.test).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const selected = items.find(note => note.id === view.selected);
  if (!selected) view.selected = null;
  const tabs = filters.map(entry => {
    const tab = button(entry.label, () => {
      noteFilters.set(view.group, entry.id);
      if (!entry.test(selected ?? {content: '', parameters: []})) view.selected = null;
      updateWorkspace();
      document.getElementById('filter-' + entry.id)?.focus({preventScroll: true});
    }, {style: 'filter'});
    tab.id = 'filter-' + entry.id;
    tab.setAttribute('aria-pressed', String(entry.id === filterId));
    return tab;
  });

  const list = el('div', {class: 'note-list'},
    items.length ? noteSections(items, folder) : emptyList(filterId));
  const collection = el('section', {class: 'collection', 'aria-label': 'Libreria delle note'},
    el('div', {class: 'list-header'},
      el('div', {class: 'filters', role: 'group', 'aria-label': 'Filtra note'}, tabs),
      el('div', {class: 'list-meta'},
        el('span', {class: 'list-count', role: 'status'}, items.length + (items.length === 1 ? ' nota' : ' note')),
        folder ? button('', () => groupDialog(folder), {glyph: 'settings', style: 'ghost compact', label: 'Modifica raccolta'}) : null)),
    list);
  return el('div', {class: 'workspace' + (selected ? ' has-detail' : '')},
    collection, selected ? detail(selected) : null);
}

function noteSections(notes, activeFolder) {
  if (activeFolder) return noteGrid(notes);

  const groups = new Map(state.groups.map(group => [group.id, {name: group.name, notes: []}]));
  const unfiled = {name: 'Senza raccolta', notes: []};
  for (const note of notes) {
    (groups.get(note.groupId) ?? unfiled).notes.push(note);
  }

  return [...groups.values(), unfiled]
    .filter(group => group.notes.length)
    .map(group => el('section', {class: 'library-section', 'aria-label': group.name},
      el('header', {class: 'collection-heading'},
        icon(group === unfiled ? 'grid' : 'folder'),
        el('h2', {}, group.name),
        el('span', {class: 'collection-count', 'aria-label': group.notes.length + ' note'}, String(group.notes.length))),
      noteGrid(group.notes)));
}

function noteGrid(notes) {
  return el('div', {class: 'note-grid'}, notes.map(noteCard));
}

function noteInitials(title) {
  const words = title.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length > 1) return (Array.from(words[0])[0] + Array.from(words[1])[0]).toLocaleUpperCase();
  return Array.from(words[0] ?? '').slice(0, 2).join('').toLocaleUpperCase();
}

const faviconOrigins = new WeakMap();
const faviconObserver = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    faviconObserver.unobserve(target);
    if (!target.isConnected) continue;
    const origin = faviconOrigins.get(target);
    api.favicon(origin).then(source => {
      if (!source || !target.isConnected) return;
      const image = el('img', {class: 'site-favicon', alt: '', decoding: 'async'});
      image.addEventListener('load', () => {
        if (target.isConnected) target.replaceChildren(image);
      }, {once: true});
      image.src = source;
    }).catch(() => {});
  }
});

function noteEmblem(note, link) {
  const emblem = el('span', {class: 'card-emblem', 'aria-hidden': 'true'},
    link ? icon('external') : noteInitials(note.title) || icon('note'));
  if (link) {
    faviconOrigins.set(emblem, new URL(link).origin);
    faviconObserver.observe(emblem);
  }
  return emblem;
}

function noteCard(note) {
  const link = webLink(note.content);
  const count = paramList(note).length;
  const active = note.id === view.selected;
  const open = button('', event => {
    if (link) return api.openLink(link);
    selectNote(note.id, event.detail === 0);
  }, {style: 'note-card-open', label: note.title});
  open.id = 'row-' + note.id;
  open.setAttribute('aria-current', String(active));
  if (link) open.setAttribute('aria-description', 'Apre il sito nel browser');
  open.append(
    noteEmblem(note, link),
    el('span', {class: 'card-title'}, note.title),
    el('span', {class: 'card-meta'},
      el('span', {class: 'card-type'}, icon(link ? 'external' : 'note'), link ? 'Link' : 'Nota'),
      count ? el('span', {class: 'card-params'}, icon('lock'), count === 1 ? '1 parametro' : count + ' parametri') : null)
  );

  const edit = button('Modifica', () => noteDialog(note), {style: 'note-card-edit', label: 'Modifica ' + note.title});
  const card = el('article', {class: 'note-card', 'data-active': String(active), draggable: true}, open, edit);
  card.addEventListener('dragstart', event => event.dataTransfer.setData('text/plain', note.id));
  return card;
}

function emptyList(filterId) {
  const isDefault = filterId === 'all';
  return el('div', {class: 'empty'},
    isDefault ? brand(true) : icon(filterId === 'links' ? 'external' : 'lock'),
    el('h2', {}, isDefault ? 'Nessuna nota' : filterId === 'links' ? 'Nessun link' : 'Nessuna nota con parametri'),
    isDefault ? button('Crea una nota', () => noteDialog(), {glyph: 'plus'}) : null);
}

function detail(note) {
  const groupName = state.groups.find(group => group.id === note.groupId)?.name;
  const parameters = paramList(note);
  return el('article', {class: 'detail', 'aria-labelledby': 'detail-title'},
    el('div', {class: 'detail-toolbar'},
      el('span', {class: 'detail-location'}, icon(groupName ? 'folder' : 'note'), groupName ?? 'Nota'),
      el('div', {class: 'toolbar-actions'},
        button('Modifica', () => noteDialog(note), {style: 'ghost'}),
        button('', closeNote, {glyph: 'close', style: 'ghost compact', label: 'Chiudi dettaglio'}))),
    el('div', {class: 'detail-scroll'},
      el('h2', {id: 'detail-title', tabindex: '-1'}, note.title),
      detailContent(note),
      parameters.length ? el('section', {class: 'detail-section'},
        el('h3', {}, 'Parametri'), parameters.map(parameterRow)) : null),
    el('footer', {class: 'detail-actions'},
      button('Elimina', () => confirmAction('Eliminare la nota?', 'La nota verrà rimossa dall’archivio corrente.', async () => {
        await mutate(next => {
          next.notes = next.notes.filter(item => item.id !== note.id);
        });
        closeNote();
      }), {glyph: 'trash', style: 'ghost danger-text'})));
}

function copyValue(value) {
  return async () => {
    await api.copy(value);
    message('Copiato per 30 secondi.');
  };
}

function detailContent(note) {
  const link = webLink(note.content);
  const content = el('pre', {class: 'note-content', id: 'revealed-note', hidden: true}, note.content || 'Nessun contenuto');
  const label = el('span', {}, 'Mostra contenuto');
  const reveal = button('', () => {
    content.hidden = !content.hidden;
    reveal.setAttribute('aria-expanded', String(!content.hidden));
    redaction.hidden = !content.hidden;
    label.textContent = content.hidden ? 'Mostra contenuto' : 'Nascondi contenuto';
  }, {glyph: 'eye', style: 'ghost'});
  const redaction = el('span', {class: 'redaction', 'aria-label': 'Contenuto nascosto'}, '••••••••');
  reveal.append(label);
  reveal.setAttribute('aria-expanded', 'false');
  reveal.setAttribute('aria-controls', content.id);
  return el('section', {class: 'detail-section'},
    el('div', {class: 'section-heading'}, el('h3', {}, 'Contenuto'),
      button('', copyValue(note.content), {glyph: 'copy', style: 'ghost compact', label: 'Copia contenuto'})),
    el('div', {class: 'content-panel'},
      redaction, content,
      el('div', {class: 'content-actions'}, reveal,
        link ? button('Apri link', () => api.openLink(link), {glyph: 'external', style: 'ghost'}) : null)));
}

function parameterRow(parameter, i) {
  const value = paramValue(parameter);
  const label = el('code', {}, '••••••••');
  let shown = false;
  const reveal = button('', () => {
    shown = !shown;
    label.textContent = shown ? value : '••••••••';
    reveal.setAttribute('aria-pressed', String(shown));
  }, {glyph: 'eye', style: 'ghost compact', label: 'Mostra parametro ' + (i + 1)});
  reveal.setAttribute('aria-pressed', 'false');
  return el('div', {class: 'parameter'},
    el('div', {class: 'parameter-value'}, el('span', {}, 'Parametro ' + (i + 1)), label),
    reveal, button('', copyValue(value), {glyph: 'copy', style: 'ghost compact', label: 'Copia parametro ' + (i + 1)}));
}