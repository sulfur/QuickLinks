function settings(){
  const theme=el('select',{'aria-label':'Tema',onchange:guard(async e=>{await mutate(next=>{next.settings.theme=e.target.value;});render();})},el('option',{value:'dark'},'Scuro'),el('option',{value:'light'},'Chiaro'),el('option',{value:'system'},'Sistema'));
  theme.value=state.settings.theme;
  const timer=el('select',{'aria-label':'Blocco automatico',onchange:guard(async e=>{await mutate(next=>{next.settings.timeout=Number(e.target.value);});message('Impostazione salvata.');})},[1,5,15,30].map(n=>el('option',{value:n},n+' min')));
  timer.value=state.settings.timeout;
  const row=(title,desc,action)=>el('div',{class:'setting-row'},el('div',{},el('strong',{},title),el('p',{},desc)),action);
  const importer=method=>async()=>{const result=await api[method]();if(result){if(!state)return;state=result.data;render();message(result.count+' note aggiunte.');}};
  return el('div',{class:'page settings'},
    el('section',{class:'setting-section'},el('h2',{},'Aspetto'),row('Tema','Scuro, chiaro o sincronizzato con Windows.',theme)),
    el('section',{class:'setting-section'},el('h2',{},'Sicurezza'),row('Blocco automatico','Dopo un periodo di inattività.',timer),
      row('Password principale','Se la dimentichi, l’archivio non può essere sbloccato.',button('Cambia password',changePassword)),
      row('Blocca ora','Chiude l’accesso alle tue note.',button('Blocca',()=>api.lock(),{glyph:'lock'}))),
    el('section',{class:'setting-section'},el('h2',{},'Dati'),row('Importa IndexedDB','Seleziona la sottocartella QuickLinks nel backup. Le note con lo stesso ID restano invariate.',button('Importa backup',importer('importLegacy'))),
      row('Importa JSON','Accetta note e gruppi di QuickLinks o un export Dexie di NotesAppDB.',button('Scegli file',importer('importJson'))),
      row('Backup cifrato','Conserva una copia su un supporto separato. Per aprirla serve la password attiva al momento del backup.',button('Esporta',async()=>{if(await api.exportVault())message('Backup cifrato salvato.');}))));
}
function changePassword(){
  modal('Cambia password',d=>{
    const current=el('input',{type:'password',autocomplete:'current-password',required:true,autofocus:true});
    const next=el('input',{type:'password',autocomplete:'new-password',minlength:6,maxlength:1024,required:true});
    const repeat=el('input',{type:'password',autocomplete:'new-password',minlength:6,maxlength:1024,required:true});
    return el('form',{onsubmit:guard(async e=>{e.preventDefault();if(next.value!==repeat.value)throw Error('Le password non coincidono.');await api.changePassword(current.value,next.value);d.close();message('Password aggiornata.');})},
      field('Password attuale',current),field('Nuovo PIN o password',next),el('p',{class:'field-hint'},'6 cifre per il PIN o almeno 12 caratteri per la password'),field('Conferma PIN o password',repeat),el('div',{class:'actions'},button('Annulla',()=>d.close()),el('button',{class:'primary'},'Aggiorna')));
  });
}