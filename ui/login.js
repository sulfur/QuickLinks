function gate() {
  const isNew = mode === 'new';
  const title = isNew ? 'Configura QuickLinks' : 'Sblocca l’archivio';
  const importing = isNew && setupImport;
  const description = importing ? 'Scegli un PIN o una password per importare il backup nel tuo archivio cifrato.'
    : isNew ? 'Imposta il PIN o la password del tuo archivio.'
    : null;

  const password = el('input', {
    id: 'login-password', type: 'password', required: true,
    autocomplete: isNew ? 'new-password' : 'current-password', maxlength: '1024',
    ...(isNew ? {minlength: '6', 'aria-describedby': 'login-hint'} : {})
  });
  const repeat = isNew ? el('input', {
    id: 'login-repeat', type: 'password', required: true,
    autocomplete: 'new-password', minlength: '6', maxlength: '1024'
  }) : null;
  const toggle = button('', () => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(visible));
  }, {glyph: 'eye', style: 'ghost compact password-toggle', label: 'Mostra password'});
  toggle.setAttribute('aria-pressed', 'false');
  const passwordField = el('div', {class: 'field'},
    el('label', {for: password.id}, 'PIN o password'),
    el('div', {class: 'password-control'}, password, toggle));

  const errorMessage = el('p', {class: 'form-error', role: 'alert', hidden: true});
  const submitText = importing ? 'Crea archivio e importa' : isNew ? 'Crea archivio' : 'Sblocca';
  const submit = el('button', {class: 'primary gate-submit'}, submitText);

  const form = el('form', {class: 'gate-form', onsubmit: async event => {
    event.preventDefault();
    if (submit.disabled) return;
    errorMessage.hidden = true;
    repeat?.removeAttribute('aria-invalid');
    if (repeat && password.value !== repeat.value) {
      errorMessage.textContent = 'Le password non coincidono.';
      errorMessage.hidden = false;
      repeat.setAttribute('aria-invalid', 'true');
      repeat.focus();
      return;
    }

    submit.disabled = true;
    submit.textContent = importing ? 'Importazione in corso…' : isNew ? 'Creazione in corso…' : 'Sblocco in corso…';
    try {
      state = await (isNew ? api.create(password.value) : api.unlock(password.value));
      password.value = '';
      if (repeat) repeat.value = '';
      render();
      document.querySelector('.view-title')?.focus();
      if (importing) message(state.notes.length + ' note e ' + state.groups.length + ' raccolte importate.');
    } catch (error) {
      errorMessage.textContent = readableError(error);
      errorMessage.hidden = false;
      if (!isNew) {
        password.focus();
        password.select();
      }
    } finally {
      submit.disabled = false;
      submit.textContent = submitText;
    }
  }},
    passwordField,
    isNew ? el('p', {class: 'field-hint', id: 'login-hint'}, '6 cifre per il PIN o almeno 12 caratteri per la password') : null,
    repeat ? field('Conferma PIN o password', repeat) : null,
    errorMessage, submit);

  const restore = isNew ? button('Ripristina archivio cifrato', async () => {
    if (await api.restoreVault()) {
      setMode('locked');
      message('Archivio ripristinato. Inserisci la sua password.');
    }
  }, {style: 'text-button restore-link'}) : null;

  return el('section', {class: 'gate', 'aria-labelledby': 'gate-title'},
    el('div', {class: 'gate-card'},
      el('div', {class: 'gate-brand'}, brand()),
      el('div', {class: 'gate-content'},
        el('header', {class: 'gate-header'}, el('h1', {id: 'gate-title'}, title),
          description ? el('p', {}, description) : null),
        form, restore)));
}