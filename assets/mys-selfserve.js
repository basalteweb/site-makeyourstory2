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
    dirty=false;
    inflight=(async()=>{
      try{
        status.textContent='Enregistrement du texte…';
        const response=await fetch(form.action,{method:'POST',body:payload,headers:{'X-Studio':'1'},credentials:'same-origin'});
        const data=await response.json();
        if(!response.ok||!Number.isInteger(data.revision)) throw new Error('Brouillon non enregistré');
        revision.value=String(data.revision);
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
