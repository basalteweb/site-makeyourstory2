'use strict';
const form=document.querySelector('[data-mys-draft-form]');
if(form){
  const revision=form.elements.revision;
  const status=form.querySelector('[data-mys-save-status]');
  let timer=0, inflight=null, dirty=false, submitting=false;
  async function autosave(){
    if(submitting||!dirty||!form.checkValidity()) return;
    if(inflight) return;
    const payload=new FormData(form);
    payload.delete('photo');
    payload.delete('retirer_photo');
    payload.delete('venue_photo');
    payload.delete('retirer_venue_photo');
    dirty=false;
    inflight=(async()=>{
      try{
        status.textContent='Enregistrement du texte…';
        const response=await fetch(form.action,{method:'POST',body:payload,headers:{'X-Studio':'1'},credentials:'same-origin'});
        const data=await response.json();
        if(!response.ok||!Number.isInteger(data.revision)) throw new Error('Brouillon non enregistré');
        revision.value=String(data.revision);
        const side=document.querySelector('[data-mys-studio-preview]');
        if(side&&typeof data.html==='string') side.innerHTML=data.html;
        status.textContent='Texte enregistré. Utilisez le bouton ci-dessous pour enregistrer la photo et revoir l’aperçu.';
      }catch{
        status.textContent='Enregistrement automatique non confirmé. Utilisez le bouton avant de quitter.';
      }finally{
        inflight=null;
        if(dirty&&!submitting) timer=setTimeout(autosave,1000);
      }
    })();
  }
  form.addEventListener('input',event=>{
    if(!['title','message','signature','date','location','story','program','address','details'].includes(event.target.name))return;
    dirty=true; clearTimeout(timer); timer=setTimeout(autosave,1100);
  });
  form.addEventListener('submit',async(event)=>{
    if(submitting) return;
    event.preventDefault();
    submitting=true;
    clearTimeout(timer);
    await inflight;
    if(form.checkValidity()) HTMLFormElement.prototype.submit.call(form);
    else submitting=false;
  });
}

// An optional, progressively enhanced entrance. Native anchor still works
// with reduced motion, disabled JavaScript, or a modifier-click.
const wedding=document.querySelector('.mys-eternite--story');
if(wedding&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const opener=wedding.querySelector('[data-eternite-open]');
  const journey=wedding.querySelector('#eternite-suite');
  if(opener&&journey) opener.addEventListener('click',event=>{
    if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0) return;
    event.preventDefault();
    if(wedding.classList.contains('mys-eternite--opening')) return;
    wedding.classList.add('mys-eternite--opening');
    history.replaceState(history.state,'','#eternite-suite');
    setTimeout(()=>{
      journey.focus({preventScroll:true});
      journey.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    },340);
    setTimeout(()=>wedding.classList.remove('mys-eternite--opening'),1080);
  });
  if('IntersectionObserver' in window) {
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries) if(entry.isIntersecting){
        entry.target.classList.add('mys-eternite--arrived');
        observer.unobserve(entry.target);
      }
    },{threshold:.18});
    wedding.querySelectorAll('[data-eternite-reveal]').forEach(chapter=>observer.observe(chapter));
  }
}

const shareCard=document.querySelector('[data-mys-share]');
if(shareCard){
  const link=shareCard.querySelector('[data-mys-public-link]');
  const copy=shareCard.querySelector('[data-mys-copy-share]');
  const share=shareCard.querySelector('[data-mys-native-share]');
  const hint=shareCard.querySelector('[data-mys-share-status]');
  copy.hidden=false;
  copy.addEventListener('click',async()=>{
    try {
      await navigator.clipboard.writeText(link.value);
      hint.textContent='Lien copié.';
    } catch {
      link.focus();
      link.select();
      hint.textContent='Le lien est sélectionné : vous pouvez le copier.';
    }
  });
  if(typeof navigator.share==='function'){
    share.hidden=false;
    share.addEventListener('click',async()=>{
      try {await navigator.share({title:'Mon invitation MakeYourStory',url:link.value});}
      catch(error){if(error.name!=='AbortError') hint.textContent='Vous pouvez copier le lien pour le partager.';}
    });
  }
}
const waiting=document.querySelector('[data-mys-payment-poll]');
if(waiting){
  let tries=0;
  async function checkPayment(){
    if(++tries>30){waiting.textContent='La confirmation prend plus de temps que prévu. Utilisez Actualiser sans repayer.';return;}
    try {
      const response=await fetch(waiting.dataset.mysPaymentPoll,{credentials:'same-origin',cache:'no-store'});
      if(response.ok){
        const {state}=await response.json();
        if(state==='paid'||state==='stopped'){location.replace(location.pathname);return;}
      }
    } catch {}
    setTimeout(checkPayment,2000);
  }
  setTimeout(checkPayment,1400);
}

const examples={
  elvesNote:'On devait simplement accrocher une étoile. On a fini avec des paillettes jusque dans les bottes ! Si vous en trouvez près du sapin, promis : on ne vous dira pas comment elles sont arrivées là.',
  santaNote:'Ce soir, dans mon atelier, j’ai pris un moment pour vous écrire. J’espère que vous trouverez sous les lumières du sapin le plus beau cadeau de tous : du temps pour rire, rêver et être ensemble. Je pense bien à vous.'
};
for(const button of document.querySelectorAll('[data-mys-letter-example]')){
  button.hidden=false;
  button.addEventListener('click',()=>{
    const field=button.form?.elements[button.dataset.mysLetterExample];
    if(!field)return;
    if(!field.value.trim()){
      field.value=examples[button.dataset.mysLetterExample];
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    field.focus();
  });
}
document.addEventListener('click',event=>{
  const opener=event.target.closest?.('[data-mys-fetes-open]');
  if(!opener||event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const card=opener.closest('.mf-story-card');
  const chapters=card?.querySelector('.mf-chapters');
  if(!chapters)return;
  event.preventDefault();
  if(card.classList.contains('mf-opening'))return;
  card.classList.add('mf-opening');
  setTimeout(()=>{
    chapters.focus({preventScroll:true});
    chapters.scrollIntoView({behavior:'smooth'});
    card.classList.remove('mf-opening');
  },240);
});
