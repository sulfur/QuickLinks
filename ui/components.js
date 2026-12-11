const el=(tag,attrs={},...children)=>{
  const e=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(k.startsWith('on')) e.addEventListener(k.slice(2),v);
    else if(k==='class')e.className=v;
    else if(k==='value')e.value=v??'';
    else if(v!==false) e.setAttribute(k,v===true?'':v);
  }
  e.append(...children.flat().filter(x=>x!=null));return e;
};
const icons={close:'M6 6l12 12M18 6L6 18',grid:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',folder:'M3 19V5h7l2 3h9v11z',lock:'M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4',search:'M20 20l-4-4 M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',plus:'M12 5v14 M5 12h14',arrow:'M6 12h12 M13 6l6 6-6 6',copy:'M8 8h12v12H8z M16 4H4v12',settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6',note:'M5 3h10l4 4v14H5z M8 12h8 M8 16h6',eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',external:'M13 4h7v7 M20 4l-9 9 M17 13v7H4V7h7',trash:'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13'};
function icon(name){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);p.setAttribute('d',icons[name]||'');svg.append(p);return svg;}
function button(text,action,{glyph='',style='',label=''}={}){return el('button',{type:'button',class:style,...(label?{'aria-label':label,title:label}:{}),onclick:guard(action)},glyph?icon(glyph):null,text);}
function field(label,control){return el('label',{class:'field'},el('span',{},label),control);}
function message(text){const t=document.querySelector('#toast');t.textContent=text;t.classList.add('visible');clearTimeout(message.timer);message.timer=setTimeout(()=>{t.classList.remove('visible');t.textContent='';},3500);}
function readableError(error) {
  return String(error.message).split('Error: ').at(-1);
}
function guard(fn) {
  return async event => {
    try {
      await fn(event);
    } catch (error) {
      message(readableError(error));
    }
  };
}
function modal(title,build){
  const id = 'dialog-title-' + crypto.randomUUID();
  const dialog = el('dialog', {'aria-labelledby': id}, el('h2', {id}, title));
  dialog.append(build(dialog));
  dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();return dialog;
}
function confirmAction(title,text,callback){modal(title,d=>el('div',{},el('p',{},text),el('div',{class:'actions'},button('Annulla',()=>d.close()),button('Elimina',async()=>{await callback();if(d.open)d.close();},{style:'danger'}))));}
function webLink(content) {
  if (typeof content !== 'string') return null;
  const text = content.trim();
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/giu)) {
    let candidate = match[0];
    if (candidate !== text) {
      // Remove prose punctuation and unmatched wrappers without breaking IPv6 or "(part)" paths.
      let previous;
      do {
        previous = candidate;
        candidate = candidate.replace(/[.,;!?:]+$/, '');
        for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']]) {
          while (candidate.endsWith(close) && candidate.split(close).length > candidate.split(open).length) {
            candidate = candidate.slice(0, -1);
          }
        }
      } while (candidate !== previous);
    }
    try {
      return new URL(candidate).href;
    } catch {
      continue;
    }
  }
  return null;
}
const isLink = content => webLink(content) !== null;
const paramList=n=>Array.isArray(n.parameters)?n.parameters:n.parameters?[n.parameters]:[];
const paramValue=v=>typeof v==='string'?v:String(v??'');