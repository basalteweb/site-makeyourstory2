'use strict';
const weddingRevealObservers=new WeakMap();
const form=document.querySelector('[data-mys-draft-form]');
const chapterPhotoFiles=new WeakSet();
const winterOriginalFields=['message','familyStory','decorStory'];
function editWinterOriginal(field,text){
  const control=form?.elements.namedItem('winterOriginalEdit');
  if(!control||!winterOriginalFields.includes(field))return;
  const edit=JSON.parse(control.value||'{}');
  if(text)edit.add={field,text:Array.from(text.trim()).slice(0,2000).join('')};
  else{
    edit.clear=[...new Set([...(edit.clear||[]),field])];
    if(edit.add?.field===field)delete edit.add;
  }
  const value=JSON.stringify(edit);
  if(control.value===value)return;
  control.value=value;
  control.dispatchEvent(new Event('input',{bubbles:true}));
}
let flushDraftChanges=async()=>true;
if(form){
  const revision=form.elements.revision;
  const status=form.querySelector('[data-mys-save-status]');
  const side=document.querySelector('[data-mys-studio-preview]');
  const action=new URL(form.action);
  const draftPath=action.pathname.replace(/\/enregistrer\/?$/,'');
  const slots=[
    {name:'photo',remove:'retirer_photo',assets:['photo.webp'],flag:'hasPhoto'},
    {name:'venue_photo',remove:'retirer_venue_photo',assets:['lieu.webp','decor.webp'],flag:'hasVenuePhoto'}
  ].map(slot=>({...slot,file:form.elements.namedItem(slot.name),epoch:0,version:revision.value}));
  let timer=0, inflight=null, change=0, synced=0, submitting=false;
  const say=text=>{if(status)status.textContent=text;};
  say('Le texte et les photos s’enregistrent automatiquement.');

  function removal(slot){return form.elements.namedItem(slot.remove);}
  function setRemovalAvailable(slot,available){
    const remove=removal(slot);
    if(!remove||typeof available!=='boolean')return;
    remove.disabled=!available;
    const label=remove.closest('[data-mys-media-remove]')||remove.closest('label');
    if(label) label.hidden=!available;
    const photoStatus=document.querySelector(`[data-mys-guide-photo-status="${slot.name}"]`);
    if(photoStatus)photoStatus.textContent=available?'Photo ajoutée':'';
  }
  function refreshPreview(html){
    if(!side||typeof html!=='string')return;
    const content=document.createElement('template');
    content.innerHTML=html; // Server-rendered, escaped HTML from our draft endpoint.
    for(const image of content.content.querySelectorAll('img[src]')){
      let url;
      try{ url=new URL(image.getAttribute('src'),location.href); }catch{ continue; }
      if(url.origin!==location.origin)continue;
      const slot=slots.find(item=>item.assets.some(file=>url.pathname===draftPath+'/'+file));
      if(slot){
        url.searchParams.set('v',slot.version);
        image.setAttribute('src',url.pathname+url.search);
      }
    }
    const previous=side.scrollTop;
    for(const wedding of side.querySelectorAll('.mys-eternite--story'))weddingRevealObservers.get(wedding)?.disconnect();
    side.replaceChildren(content.content);
    side.scrollTop=previous;
    enhanceWeddings(side);
    side.querySelectorAll("[data-birthday-book]").forEach(openBirthdayBook);
  }
  function queue(ms=900){
    clearTimeout(timer);
    timer=setTimeout(()=>startSave(),ms);
  }
  function startSave(manual=false){
    if(inflight)return inflight;
    if((submitting&&!manual)||(!manual&&change===synced))return;
    if(!form.checkValidity()){
      for(const slot of slots)if(slot.file?.files?.length)form.dispatchEvent(new CustomEvent('mys-photo-failed',{detail:slot.name}));
      if(manual)form.reportValidity();
      else say('Complétez les champs requis pour enregistrer vos changements.');
      return;
    }
    const captured=change;
    const payload=new FormData(form);
    const media=slots.map(slot=>{
      const file=slot.file?.files?.[0];
      if(file&&chapterPhotoFiles.has(file))payload.append('christmasPhotoChapter',slot.name);
      const remove=removal(slot);
      const removed=Boolean(remove?.checked&&!remove.disabled&&!file);
      if(!file)payload.delete(slot.name);
      if(!removed)payload.delete(slot.remove);
      else remove.disabled=true;
      return {slot,file,removed,epoch:slot.epoch};
    });
    let failed=false;
    inflight=(async()=>{
      try{
        say(media.some(state=>state.file||state.removed)?'Enregistrement des photos…':'Enregistrement du brouillon…');
        const response=await fetch(action.href,{method:'POST',body:payload,headers:{'X-Studio':'1'},credentials:'same-origin'});
        const data=await response.json();
        if(!response.ok||!Number.isInteger(data.revision)||media.some(({slot,file})=>file&&data[slot.flag]!==true))throw new Error(data.error||'Brouillon non enregistré.');
        revision.value=String(data.revision);
        synced=captured;
        const originals=form.elements.namedItem('winterOriginalEdit');
        if(originals&&originals.value===payload.get('winterOriginalEdit'))originals.value='{}';
        for(const {slot,file,removed,epoch} of media){
          if(file||removed)slot.version=revision.value;
          // A later selection or removal must survive this older response.
          if(slot.epoch===epoch){
            if(file&&slot.file?.files?.[0]===file&&data[slot.flag]===true){
              if(chapterPhotoFiles.has(file)){
                const placement=form.elements.namedItem(slot.name==='photo'?'photoPlacement':'venuePlacement');
                if(placement)placement.value='chapitre';
              }
              slot.file.value='';
              form.dispatchEvent(new CustomEvent('mys-photo-saved',{detail:slot.name}));
            }
            const remove=removal(slot);
            if(remove&&(file||removed))remove.checked=false;
            setRemovalAvailable(slot,data[slot.flag]);
          }
        }
        // Do not show earlier text/photos when a later edit is already queued.
        if(change===captured)refreshPreview(data.html);
        say(change===captured?(side?'Brouillon et aperçu à jour.':'Brouillon enregistré.'):'Enregistrement des modifications suivantes…');
        return true;
      }catch(error){
        failed=true;
        for(const {slot,file,removed,epoch} of media){
          if(file&&slot.epoch===epoch)form.dispatchEvent(new CustomEvent('mys-photo-failed',{detail:slot.name}));
          if(removed&&slot.epoch===epoch)setRemovalAvailable(slot,true);
        }
        say(error instanceof SyntaxError
          ? 'Enregistrement non confirmé. Réessayez avant de quitter.'
          : (error?.message==='Failed to fetch'?'Connexion interrompue. Réessayez avant de quitter.':error.message));
        return false;
      }finally{
        inflight=null;
        if(!submitting&&change>captured)queue(200);
        // Never retry the same rejected request in a loop.
        if(failed&&change===captured)clearTimeout(timer);
      }
    })();
    return inflight;
  }
  flushDraftChanges=async()=>{
    clearTimeout(timer);
    if(inflight&&!(await inflight))return false;
    return change===synced || Boolean(await startSave(true));
  };

  form.addEventListener('input',event=>{
    const element=event.target;
    if(!element.name||element.name==='revision'||slots.some(slot=>[slot.name,slot.remove].includes(element.name)))return;
    if(event.isTrusted&&winterOriginalFields.includes(element.name))editWinterOriginal(element.name);
    change++;
    queue();
  });
  form.addEventListener('change',event=>{
    const slot=slots.find(item=>event.target===item.file||event.target.name===item.remove);
    if(!slot)return;
    const remove=removal(slot);
    if(event.target===slot.file){
      if(slot.file?.files?.[0]&&remove)remove.checked=false;
    }else if(remove?.checked&&slot.file){
      slot.file.value='';
    }
    if(slot.file?.files?.length||remove?.checked){
      const prefix=slot.name==='photo'?'photo':'venue';
      for(const suffix of ['Caption','Placement']){
        const field=form.elements.namedItem(prefix+suffix);
        if(field)field.value='';
      }
      const analyse=document.querySelector(`[data-mys-analyse="${slot.name}"]`);
      if(analyse)analyse.hidden=true;
    }
    slot.epoch++;
    change++;
    queue(180);
  });
  form.addEventListener('reset',event=>{
    // Native reset would also reset the optimistic revision to its initial value.
    // Reopen the last saved state rather than treating initial fields as new edits.
    event.preventDefault();
    if(submitting)return;
    submitting=true;
    clearTimeout(timer);
    Promise.resolve(inflight).then(()=>location.reload());
  });
  form.addEventListener('submit',async(event)=>{
    event.preventDefault();
    if(submitting)return;
    submitting=true;
    clearTimeout(timer);
    await inflight;
    const saved=await startSave(true);
    if(saved&&synced===change){
      location.assign(draftPath+'/apercu');
      return;
    }
    submitting=false;
    if(saved&&synced!==change)queue(180);
  });
}

// An optional, progressively enhanced entrance. Native anchor still works
// with reduced motion, disabled JavaScript, or a modifier-click.
function enhanceWeddings(scope){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  for(const wedding of scope.querySelectorAll('.mys-eternite--story')){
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
      weddingRevealObservers.set(wedding,observer);
      wedding.querySelectorAll('[data-eternite-reveal]').forEach(chapter=>observer.observe(chapter));
    }
  }
}
enhanceWeddings(document);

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
  if(card?.classList.contains('mf-edition'))return;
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
const recoveryCopy=document.querySelector('[data-mys-copy-recovery]');
if(recoveryCopy){
  const recoveryCode=document.querySelector('[data-mys-recovery-code]');
  const recoveryStatus=document.querySelector('[data-mys-recovery-status]');
  recoveryCopy.hidden=false;
  recoveryCopy.addEventListener('click',async()=>{
    try {
      await navigator.clipboard.writeText(recoveryCode.value);
      recoveryStatus.textContent='Votre code personnel a été copié.';
    } catch {
      recoveryCode.focus();
      recoveryCode.select();
      recoveryStatus.textContent='Le code est sélectionné : vous pouvez le copier.';
    }
  });
}

const storyGuide=document.querySelector('[data-mys-guide]');
if(storyGuide&&form){
  const storyForm=storyGuide.querySelector('[data-mys-guide-form]');
  const thread=storyGuide.querySelector('[role=log]');
  const step=storyGuide.querySelector('[data-mys-guide-step]');
  const guideStatus=storyGuide.querySelector('[data-mys-guide-status]');
  const promptBox=storyForm.elements.storyMessage;
  const finish=storyGuide.querySelector('[data-mys-guide-finish]');
  const reveal=storyGuide.querySelector('[data-mys-guide-reveal]');
  const photoTools=storyGuide.querySelector('[data-mys-guide-photo-tools]');
  const choices=storyGuide.querySelector('[data-mys-guide-choices]');
  const past=storyGuide.querySelector('[data-mys-guide-past]');
  const pastLines=past.querySelector('.mys-guide-thread');
  const composeLink=reveal.querySelector('[data-mys-guide-compose]');
  const continueButton=reveal.querySelector('[data-mys-guide-continue]');
  const savedLink=reveal.querySelector('[data-mys-guide-saved]');
  const composeLabel=composeLink.textContent;
  let resumePrompt='',restoreReview=false,restoredPhoto=null,pendingPhoto=null,composedRevision='';
  const history=[];
  const guidedWrites=new Map();
  const offeredPhotos=new Set();
  const manualEdits=new Set();
  const savedLines=[];
  const storageKey='mys:guide:v2:'+storyGuide.dataset.turnEndpoint;
  const noel=storyGuide.dataset.occasion==='joyeuses-fetes';
  const compositionVersion=()=>noel?'recit-noel-3:'+form.elements.revision.value:form.elements.revision.value;
  const narrativeKeys=['title','message','story','familyHeading','familyStory','decorHeading','decorStory','elvesNote','santaNote','ending'];
  let busy=false,closed=false,needsDetail=false,pendingTurn=null;
  const fieldValue=key=>form.elements.namedItem(key)?.value.trim()||'';
  const hasText=()=>narrativeKeys.some(key=>key!=='title'&&fieldValue(key));
  const winterChapters=['familyStory','decorStory'];
  function winterSources(){
    if(!noel)return {};
    let value;
    try{value=JSON.parse(fieldValue('winterNotes'));}catch{return {};}
    return Object.fromEntries(winterChapters.filter(key=>typeof value?.[key]==='string'&&value[key].trim())
      .map(key=>[key,value[key].trim()]));
  }
  function setWinterSource(key,source){
    const control=noel&&form.elements.namedItem('winterNotes');
    if(!control||!winterChapters.includes(key))return;
    const notes=winterSources();
    if((notes[key]||'')===source)return;
    if(source)notes[key]=source;
    else delete notes[key];
    control.value=JSON.stringify(notes);
    control.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function occasionSources(){
    if(noel)return null;
    let memory;
    try{memory=JSON.parse(fieldValue('occasionMemory'));}catch{return null;}
    return memory&&(memory.notes?.some?.(value=>typeof value==='string'&&value.trim())||
      ['audience','dateText','time','place'].some(key=>typeof memory[key]==='string'&&memory[key].trim()))?memory:null;
  }
  const canCompose=()=>hasText()||Object.keys(winterSources()).length>0||Boolean(occasionSources());
  const selectStep=key=>{if(Array.from(step.options).some(option=>option.value===key))step.value=key;};
  function remember(){
    // Only this browser tab can resume its private dialogue. The card itself is saved on the server.
    try{sessionStorage.setItem(storageKey,JSON.stringify({
      revision:form.elements.revision.value, step:step.value, needsDetail, closed,resumePrompt,composedRevision,
      photo:pendingPhoto?{slot:pendingPhoto.slot,question:pendingPhoto.question,explicit:pendingPhoto.explicit,replace:pendingPhoto.replace}:null,
      lines:savedLines.slice(-36),history:history.slice(-6),writes:[...guidedWrites],offers:[...offeredPhotos],manual:[...manualEdits]
    }));}catch{/* The card remains usable with browser storage disabled. */}
  }
  function message(role,text){
    if(!text)return;
    if(role==='user'&&thread.childElementCount){
      pastLines.append(...thread.children);
      past.hidden=false;
      past.open=false;
    }
    const line=document.createElement('p');
    line.dataset.role=role;line.textContent=text;
    thread.append(line);
    savedLines.push([role,text]);
    return line;
  }
  function restore(){
    let stored;
    try{stored=JSON.parse(sessionStorage.getItem(storageKey));}catch{}
    if(stored?.manual)for(const key of stored.manual)manualEdits.add(key);
    if(stored&&Array.isArray(stored.writes)){
      for(const [key,value] of stored.writes)if(fieldValue(key)===value)guidedWrites.set(key,value);
    }
    if(stored?.revision===form.elements.revision.value&&stored.lines?.length){
      thread.replaceChildren();
      for(const [role,text] of stored.lines)message(role,text);
      history.push(...stored.history);
      selectStep(stored.step);
      needsDetail=stored.needsDetail===true;
      restoreReview=stored.closed===true;
      resumePrompt=stored.resumePrompt||'';
      composedRevision=stored.composedRevision||'';
      restoredPhoto=stored.photo;
      for(const slot of stored.offers)offeredPhotos.add(slot);
    }else if(canCompose()){
      // A reopened link, another tab, or a more recent manual edit uses the actual saved copy.
      const line=thread.querySelector('[data-role=assistant]')?.textContent;
      thread.replaceChildren();
      const sources=occasionSources();
      restoreReview=!sources||sources.closed||!sources.lastQuestion;
      resumePrompt=sources?.lastQuestion||line||'Quel passage aimeriez-vous retoucher ?';
      if(!restoreReview)message('assistant',resumePrompt);
      selectStep(noel?'review':'detail');
    }
    finish.hidden=!canCompose();
  }
  restore();
  form.addEventListener('input',event=>{
    if(event.isTrusted&&narrativeKeys.includes(event.target.name)){
      manualEdits.add(event.target.name);guidedWrites.delete(event.target.name);
      setWinterSource(event.target.name,'');
      remember();
    }
  });
  if(!savedLines.length){
    const opening=thread.querySelector('[data-role=assistant]')?.textContent;
    if(opening)savedLines.push(['assistant',opening]);
  }
  const photoActions=document.createElement('div');
  photoActions.className='mys-guide-actions mys-guide-photo-offer';
  photoActions.hidden=true;
  reveal.before(photoActions);
  function dismissPhoto(){
    pendingPhoto=null;
    photoActions.replaceChildren();
    photoActions.hidden=true;
  }
  function discardFailedPhoto(){
    if(!pendingPhoto?.failed)return;
    const input=form.elements.namedItem(pendingPhoto.slot);
    if(input?.files.length){
      input.value='';
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
  }
  function offerPhoto(offer){
    if(!offer||!['photo','venue_photo'].includes(offer.slot)||offeredPhotos.has(offer.slot)&&!offer.explicit)return;
    if(pendingPhoto&&(pendingPhoto.failed||form.elements.namedItem(pendingPhoto.slot)?.files.length))return;
    const input=form.elements.namedItem(offer.slot);
    if(!input||input.files.length||!offer.replace&&storyGuide.querySelector(`[data-mys-guide-photo-status="${offer.slot}"]`)?.textContent.trim())return;
    if(!offer.question?.trim())return;
    dismissPhoto();
    offeredPhotos.delete(offer.slot);
    offeredPhotos.add(offer.slot);
    pendingPhoto={slot:offer.slot,question:offer.question,explicit:offer.explicit===true,replace:offer.replace===true,failed:false};
    photoActions.hidden=false;
    const hint=document.createElement('p');
    hint.textContent=offer.question;
    photoActions.append(hint);
    for(const original of photoTools.querySelectorAll(`[data-mys-guide-photo="${offer.slot}"]`)){
      const button=document.createElement('button');
      button.type='button';button.className=original.className;button.textContent=original.textContent;
      button.addEventListener('click',()=>pickPhoto(original,noel));
      photoActions.append(button);
    }
    const skip=document.createElement('button');
    skip.type='button';skip.className='button button--ghost';skip.textContent='Continuer sans photo';
    skip.addEventListener('click',()=>{
      if(input.files.length){
        if(!pendingPhoto.failed){guideStatus.textContent='Enregistrement de la photo en cours.';return;}
        discardFailedPhoto();
      }
      dismissPhoto();
      const savedPhoto=storyGuide.querySelector(`[data-mys-guide-photo-status="${offer.slot}"]`)?.textContent.trim();
      message('assistant',savedPhoto?'Votre photo actuelle reste en place.':'On garde ce passage en mots.');
      guideStatus.textContent='';
      remember();
    });
    photoActions.append(skip);
    return true;
  }
  form.addEventListener('change',event=>{
    if(pendingPhoto?.slot===event.target.name && event.target.files?.length){
      pendingPhoto.failed=false;
      guideStatus.textContent='Votre photo est en cours d’enregistrement…';
    }
  });
  form.addEventListener('mys-photo-saved',event=>{
    const second=event.detail==='venue_photo';
    guideStatus.textContent='';
    if(pendingPhoto?.slot===event.detail)pendingPhoto.replace=false;
    message('assistant',second?'J’ai bien reçu la photo du deuxième chapitre. Elle est enregistrée dans votre carte.':'J’ai bien reçu votre photo. Elle est enregistrée dans votre carte.');
    remember();
    const analysis=storyGuide.querySelector(`[data-mys-analyse="${event.detail}"]`);
    if(analysis)analysis.hidden=false;
    if(pendingPhoto?.slot!==event.detail)return;
    if(!analysis){dismissPhoto();remember();return;}
    photoActions.replaceChildren();
    photoActions.append(document.createTextNode('Envoyer une copie réduite à OpenAI pour choisir sa place et écrire sa légende ? '));
    for(const [label,action] of [['Confier la photo à l’IA',()=>analysis.click()],['Garder ma photo telle quelle',()=>{dismissPhoto();remember();}]]){
      const button=document.createElement('button');button.type='button';button.className='button button--ghost';button.textContent=label;
      button.addEventListener('click',action);photoActions.append(button);
    }
  });
  for(const button of storyGuide.querySelectorAll('[data-mys-analyse]')){
    button.addEventListener('click',async()=>{
      if(button.disabled||busy)return;
      button.disabled=true;
      const slot=button.dataset.mysAnalyse;
      const prefix=slot==='photo'?'photo':'venue';
      const caption=form.elements.namedItem(prefix+'Caption');
      const placement=form.elements.namedItem(prefix+'Placement');
      try{
        if(!(await flushDraftChanges()))throw new Error();
        const revision=form.elements.revision.value;
        const previous=caption.value;
        guideStatus.textContent='Je cherche le détail de la photo qui accompagne votre histoire…';
        const response=await fetch(storyGuide.dataset.turnEndpoint.replace(/conversation$/,'direction-photo'),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Studio':'1'},
          body:JSON.stringify({slot,revision:Number(revision),consent:true,...(noel&&placement.value==='chapitre'?{placement:'chapitre'}:{})})});
        if(!response.ok)throw new Error();
        const art=await response.json();
        if(form.elements.revision.value!==revision||caption.value!==previous||form.elements.namedItem(slot).files.length||form.elements.namedItem(slot==='photo'?'retirer_photo':'retirer_venue_photo')?.checked)throw new Error();
        caption.value=art.caption;placement.value=art.placement;caption.dispatchEvent(new Event('input',{bubbles:true}));
        if(!(await flushDraftChanges()))throw new Error();
        message('assistant','Pour cette photo, j’ai écrit « '+art.caption+' ». Vous pourrez retoucher la légende.');
        guideStatus.textContent='';
        remember();
        if(pendingPhoto?.slot===slot)dismissPhoto();
      }catch{guideStatus.textContent='La direction artistique de cette photo n’a pas pu être confirmée. Vous pouvez réessayer ou conserver la photo telle quelle.';}
      finally{button.disabled=false;}
    });
  }
  form.addEventListener('mys-photo-failed',event=>{
    if(pendingPhoto?.slot!==event.detail)return;
    pendingPhoto.failed=true;
    guideStatus.textContent='La réception de la photo n’a pas été confirmée. Vous pouvez réessayer ou choisir une autre image.';
    if(photoActions.querySelector('[data-retry]'))return;
    const retry=document.createElement('button');
    retry.type='button';retry.className='button button--ghost';retry.dataset.retry='';
    retry.textContent='Réessayer l’enregistrement';
    retry.addEventListener('click',async()=>{
      if(!pendingPhoto||!pendingPhoto.failed)return;
      pendingPhoto.failed=false;
      const saved=await flushDraftChanges();
      if(!saved&&pendingPhoto)pendingPhoto.failed=true;
    });
    photoActions.append(retry);
  });
  function complete(move=true){
    closed=true;
    finish.hidden=true;
    storyForm.hidden=true;
    reveal.hidden=false;
    if(move){
      composeLink.focus({preventScroll:true});
      const target=photoActions.hidden?reveal:photoActions;
      target.scrollIntoView({block:'nearest'});
    }
    remember();
  }
  continueButton.addEventListener('click',()=>{
    if(busy)return;
    closed=false;reveal.hidden=true;savedLink.hidden=true;
    composeLink.textContent=composeLabel;guideStatus.textContent='';
    finish.hidden=!canCompose();storyForm.hidden=false;
    const question=message('assistant',resumePrompt||'Quel passage aimeriez-vous retoucher ?');
    resumePrompt='';showChoices(true);
    question.scrollIntoView({block:'start'});
    remember();
  });
  savedLink.addEventListener('click',async event=>{
    event.preventDefault();
    if(busy)return;
    if(await flushDraftChanges())window.location.assign(savedLink.href);
    else guideStatus.textContent='L’enregistrement a échoué. Réessayez avant d’ouvrir votre brouillon.';
  });
  async function composeCard(){
    if(busy)return;
    busy=true;
    savedLink.hidden=true;guideStatus.textContent='';
    composeLink.textContent='Je compose votre carte…';
    composeLink.setAttribute('aria-busy','true');
    try{
      if(!(await flushDraftChanges()))throw new Error('Brouillon non enregistré');
      const deferredStories=winterSources();
      const waiting=Object.keys(deferredStories).filter(key=>!manualEdits.has(key));
      if(!waiting.length&&composedRevision===compositionVersion()){
        window.location.assign(composeLink.href);return;
      }
      const eligible=[...guidedWrites.entries()].filter(([key,value])=>fieldValue(key)===value)
        .map(([key])=>key).filter(key=>narrativeKeys.includes(key));
      const allowEmpty=key=>{
        if(form.elements.namedItem(key)&&!fieldValue(key)&&!manualEdits.has(key)&&!eligible.includes(key))eligible.push(key);
      };
      if(noel&&(waiting.length||fieldValue('familyStory')||fieldValue('decorStory'))){
        // A stored source on an occupied chapter was accepted only for guide-written prose.
        // A direct edit removes it in the same draft save, including in another tab.
        for(const key of waiting)if(!eligible.includes(key))eligible.push(key);
        if(fieldValue('title')==='Joyeuses fêtes'&&!manualEdits.has('title')&&!eligible.includes('title'))eligible.push('title');
        for(const key of ['message','ending'])allowEmpty(key);
        if(fieldValue('familyStory')||waiting.includes('familyStory'))allowEmpty('familyHeading');
        if(fieldValue('decorStory')||waiting.includes('decorStory'))allowEmpty('decorHeading');
      }else if(!noel&&canCompose()){
        allowEmpty('message');
        if(occasionSources()||history.some(item=>item.role==='user'&&item.step!=='opening'))allowEmpty('story');
        if(fieldValue('title')===storyGuide.dataset.initialTitle&&!manualEdits.has('title')&&!eligible.includes('title'))eligible.push('title');
      }
      let pending=false;
      if(canCompose()){
        const artFields=['artWorld','artLayout','artPace','artOrder','artScene','artLight'];
        const before=new Map([...eligible,...artFields].map(key=>[key,form.elements.namedItem(key)?.value]));
        try{
          const answer=await fetch(storyGuide.dataset.turnEndpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Studio':'1'},
            body:JSON.stringify({step:'finale',message:'Composer la carte',eligible,...(noel?{deferredStories}:{}),photoDecisions:[...offeredPhotos],history:history.filter(item=>item.role==='user'&&item.step!=='letters').slice(-6)})});
          if(!answer.ok)throw new Error('Finale indisponible');
          const result=await answer.json();
          if(!result?.patch||typeof result.patch!=='object')throw new Error('Finale indisponible');
          for(const [key,value] of Object.entries(result?.patch||{})){
            const field=form.elements.namedItem(key);
            if(!before.has(key)||!field||field.value!==before.get(key)||typeof value!=='string')continue;
            if(waiting.includes(key)){
              if(manualEdits.has(key)||!value.trim()||winterSources()[key]!==deferredStories[key])continue;
              setWinterSource(key,'');
            }
            if(field.value===value)continue;
            field.value=value;
            field.dispatchEvent(new Event('input',{bubbles:true}));
            if(eligible.includes(key))guidedWrites.set(key,value);
          }
          pending=noel&&(result.compositionPending===true||waiting.some(key=>winterSources()[key]));
        }catch{
          savedLink.hidden=false;
          guideStatus.textContent='Vos mots sont enregistrés. La composition n’a pas abouti cette fois.';
          return;
        }
      }
      if(!(await flushDraftChanges()))throw new Error('Brouillon non enregistré');
      if(pending){
        composedRevision='';
        savedLink.hidden=false;
        guideStatus.textContent='Les passages prêts sont enregistrés. Vous pouvez relancer la rédaction du chapitre restant.';
        remember();
        return;
      }
      composedRevision=compositionVersion();
      remember();
      window.location.assign(composeLink.href);
    }catch{
      guideStatus.textContent='Le brouillon n’a pas pu être enregistré. Réessayez sans quitter la page.';
    }finally{
      busy=false;
      composeLink.textContent=savedLink.hidden?composeLabel:'Réessayer la composition';
      composeLink.removeAttribute('aria-busy');
    }
  }
  composeLink.addEventListener('click',event=>{event.preventDefault();void composeCard();});
  finish.addEventListener('click',()=>{
    if(busy)return;
    if(promptBox.value.trim()){guideStatus.textContent='Envoyez votre dernier message, ou effacez-le, avant de terminer.';promptBox.focus();return;}
    complete();
    void composeCard();
  });
  function showChoices(needsDetail=false){
    const list=JSON.parse(step.selectedOptions[0]?.dataset.choices||'[]');
    choices.replaceChildren();
    choices.hidden=needsDetail||!list.length;
    if(needsDetail)return;
    for(const [label,value] of list){
      const option=document.createElement('button');
      option.type='button';option.className='mys-guide-choice';option.textContent=label;
      option.addEventListener('click',()=>{
        if(promptBox.value.trim()){guideStatus.textContent='Envoyez ou effacez votre réponse avant de choisir une proposition.';promptBox.focus();return;}
        void sendTurn(value,{skip:/^(?:Passer|Pas de courrier)$/.test(value),label});
      });
      choices.append(option);
    }
  }
  if(restoredPhoto&&!form.elements.namedItem(restoredPhoto.slot)?.files?.length){
    offeredPhotos.delete(restoredPhoto.slot);
    offerPhoto(restoredPhoto);
  }
  if(restoreReview&&canCompose()){
    complete(false);
    if(Object.keys(winterSources()).length){
      savedLink.hidden=false;
      composeLink.textContent='Réessayer la composition';
    }
  }
  showChoices(needsDetail);
  const normalizedLine=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function showExcerpt(written,text){
    if(!written.length)return;
    const requested=/\b(?:reformul(?:e|ez|er)|reecri(?:s|vez|re)|retravaill(?:e|ez|er)|remani(?:e|ez|er)|corrig(?:e|ez|er)|retouch(?:e|ez|er))\b/.test(normalizedLine(text));
    if(!requested&&savedLines.some(([role])=>role==='composition'))return;
    const sources=new Set(savedLines.filter(([role])=>role==='user').map(([,value])=>normalizedLine(value)));
    sources.add(normalizedLine(text));
    const key=written.find(key=>['message','story','familyStory','decorStory','elvesNote','santaNote'].includes(key)&&fieldValue(key)&&fieldValue(key)===guidedWrites.get(key)&&!sources.has(normalizedLine(fieldValue(key))));
    if(!key)return;
    const firstParagraph=fieldValue(key).split(/\n\s*\n/)[0];
    const excerpt=firstParagraph.length<=230?firstParagraph:firstParagraph.match(/^.{1,225}?[.!?](?=\s|$)/u)?.[0];
    if(excerpt&&!sources.has(normalizedLine(excerpt)))message('composition',excerpt);
  }
  async function sendTurn(text,{skip=false,label=''}={}){
    if(busy||closed||!text.trim())return;
    if(skip&&promptBox.value.trim()){guideStatus.textContent='Vos mots sont encore dans le champ. Envoyez-les ou effacez-les avant de passer.';promptBox.focus();return;}
    if(noel&&pendingPhoto?.failed&&/\b(?:sans (?:photo|image)|pas (?:de |d[’'])(?:photo|image)|pas (?:ajouter|mettre|envoyer) (?:de |d[’']|la |cette )(?:photo|image))s?\b/i.test(text))discardFailedPhoto();
    if(!skip&&!finish.hidden&&/^(?:c[’']est tout|c[’']est bon|j[’']ai fini|termin[ée]|voir ma carte)[.!\s]*$/i.test(text.trim())){
      message('user',text);promptBox.value='';complete();return;
    }
    busy=true;
    guideStatus.textContent='';
    const before = new Map(Array.from(form.elements).filter(x=>x.name).map(x=>[x.name,x.value]));
    const selected=step.value;
    const controls=[...storyForm.querySelectorAll('button'),step,finish];
    controls.forEach(x=>x.disabled=true);
    const loading=document.createElement('p');
    loading.dataset.role='assistant';
    loading.textContent='Le guide prépare sa réponse…';
    thread.append(loading);
    try{
      if(!(await flushDraftChanges()))throw new Error('Brouillon non enregistré');
      let data;
      if(pendingTurn?.text===text&&pendingTurn.selected===selected){
        data=pendingTurn.data;
      }else{
        const answer=await fetch(storyGuide.dataset.turnEndpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Studio':'1'},body:JSON.stringify({step:selected,message:text,...(noel?{deferredStories:winterSources()}:{}),photoDecisions:[...offeredPhotos],history:history.slice(-6)})});
        if(!answer.ok){
          const reason={429:'Le guide a atteint sa limite de demandes. Réessayez plus tard.',409:'Le brouillon a changé. Rechargez la page pour le reprendre.',404:'Le guide ou ce brouillon est indisponible.',503:'Le service de rédaction est momentanément indisponible.'};
          throw new Error(reason[answer.status]||'Le serveur ne peut pas répondre pour le moment.');
        }
        data=await answer.json();
        if(!data||typeof data.reply!=='string')throw new Error('Réponse invalide');
        const sourceField=noel&&!skip&&!label&&winterOriginalFields.includes(data.originalField)?data.originalField:'';
        const sourceUnchanged=sourceField&&form.elements.namedItem(sourceField)?.value===before.get(sourceField);
        let protectedEdits=0;
        const written=[];
        for(const [key,value] of Object.entries(data.patch||{})){
          const control=form.elements.namedItem(key);
          if(!control||(!['text','textarea','date'].includes(control.type)&&!(['audience','artScene','artLight','occasionMemory'].includes(key)&&control.type==='hidden'))||typeof value!=='string')continue;
          if(control.value!==before.get(key)){protectedEdits++;continue;}
          if(value.trim()&&winterChapters.includes(key))setWinterSource(key,'');
          if(control.value===value)continue;
          control.value=value;
          control.dispatchEvent(new Event('input',{bubbles:true}));
          if(narrativeKeys.includes(key)){manualEdits.delete(key);guidedWrites.set(key,value);written.push(key);}
        }
        const note=data.deferredStory;
        if(noel&&winterChapters.includes(note?.field)&&typeof note.source==='string'&&note.source.trim()){
          const key=note.field;
          const value=fieldValue(key);
          if(value===before.get(key)?.trim()&&!manualEdits.has(key)&&(!value||guidedWrites.get(key)===value||winterSources()[key]))
            setWinterSource(key,note.source.trim());
        }
        if(sourceUnchanged)editWinterOriginal(sourceField,text);
        pendingTurn={text,selected,data,written,protectedEdits};
      }
      // A turn is announced only once its proposed text is actually saved.
      if(!(await flushDraftChanges()))throw new Error('Enregistrement du texte non confirmé. Réessayez.');
      loading.remove();
      message('user',label||(skip?'Je passe cette étape.':text));
      const ordered=selected==='family'?['familyStory','message']:selected==='decor'?['decorStory','message']:narrativeKeys;
      composedRevision='';
      const ready=(data.next==='review'||data.complete===true)&&canCompose();
      if(!skip&&!ready)showExcerpt(ordered.filter(key=>pendingTurn.written.includes(key)),text);
      if(pendingTurn.protectedEdits)guideStatus.textContent='Vos retouches en cours ont été conservées.';
      pendingTurn=null;
      finish.hidden=!canCompose();
      needsDetail=data.needsDetail===true;
      history.push({role:'user',text,step:selected},{role:'assistant',text:data.reply,step:selected,needsDetail});
      selectStep(data.next==='review'&&!noel?'detail':data.next);
      if(!skip&&promptBox.value.trim()===text.trim())promptBox.value='';
      if(data.photoAction==='dismiss')dismissPhoto();
      offerPhoto(data.photoOffer);
      if(ready&&!promptBox.value.trim()){
        resumePrompt=data.reply.endsWith('?')?data.reply:'';
        complete();
      }else{
        const reply=message('assistant',data.next==='review'&&!canCompose()
          ? 'À qui aimeriez-vous adresser votre carte ?'
          :ready?'Vous pouvez envoyer les mots que vous venez d’ajouter.':data.reply);
        showChoices(needsDetail);
        reply?.scrollIntoView({block:'start'});
      }
      remember();
    }catch(error){
      loading.remove();
      if(!promptBox.value.trim())promptBox.value=text;
      const reason=error instanceof TypeError?'La connexion a été interrompue.':error.message;
      guideStatus.textContent=reason+' Votre réponse est conservée ici.';

    }finally{
      controls.forEach(x=>x.disabled=false);busy=false;
    }
  }
  storyForm.addEventListener('submit',event=>{event.preventDefault();void sendTurn(promptBox.value.trim());});
  promptBox.addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.shiftKey||event.isComposing||event.keyCode===229)return;
    event.preventDefault();
    if(!busy&&!closed&&promptBox.value.trim())storyForm.requestSubmit();
  });
  storyGuide.querySelector('[data-mys-guide-skip]').addEventListener('click',()=>void sendTurn('Passer',{skip:true}));
  const mediaAccept=new Map();
  for(const picker of photoTools.querySelectorAll('[data-mys-guide-photo]'))picker.addEventListener('click',()=>pickPhoto(picker,false));
  function pickPhoto(button,chapter){
    const input=form.elements.namedItem(button.dataset.mysGuidePhoto);
    if(!input)return;
    if(!mediaAccept.has(input))mediaAccept.set(input,input.accept);
    input.dataset.mysChapterPicker=chapter?'1':'';
    if(button.hasAttribute('data-mys-photo-camera')){
      input.accept='image/*';
      input.setAttribute('capture','environment');
    }else{
      input.accept=mediaAccept.get(input);
      input.removeAttribute('capture');
    }
    input.click();
  }
  for(const name of ['photo','venue_photo']){
    const input=form.elements.namedItem(name);
    if(!input)continue;
    input.addEventListener('click',event=>{if(event.isTrusted)delete input.dataset.mysChapterPicker;});
    input.addEventListener('cancel',()=>{delete input.dataset.mysChapterPicker;});
    input.addEventListener('change',()=>{
      if(input.dataset.mysChapterPicker==='1'&&input.files[0])chapterPhotoFiles.add(input.files[0]);
      delete input.dataset.mysChapterPicker;
    });
  }
}
if(form)for(const link of document.querySelectorAll('[data-mys-full-preview] a,[data-mys-open-full]')){
  link.addEventListener('click',event=>{
    if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;
    event.preventDefault();
    const details=form.closest('details');if(details)details.open=true;
    form.requestSubmit();
  });
}

function openBirthdayBook(book) {
  const scenes=Array.from(book.querySelectorAll('[data-birthday-scene]'));
  if(!scenes.length||book.hasAttribute('data-book-ready'))return;
  function show(index,focus){
    if(index<0||index>=scenes.length)return;
    for(const [i,scene] of scenes.entries())scene.setAttribute('aria-hidden',String(i!==index));
    book.setAttribute('data-book-ready','');
    if(focus){
      const scene=scenes[index];
      scene.querySelector('h1,h2')?.focus({preventScroll:true});
      if(book.getBoundingClientRect().top<0)book.scrollIntoView({block:'start'});
    }
  }
  show(Math.max(0,scenes.findIndex(s=>'#'+s.id===location.hash)),false);
  book.addEventListener('click',event=>{
    const action=event.target.closest('a[data-birthday-page]');
    if(!action||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    show(Number(action.dataset.birthdayPage)-1,true);
  });
}
document.querySelectorAll('[data-birthday-book]').forEach(openBirthdayBook);
for(const rewrite of document.querySelectorAll('[data-mys-rewrite]')){
  rewrite.addEventListener('submit',()=>{
    const button=rewrite.querySelector('button');
    button.disabled=true;button.textContent='Votre nouveau texte prend forme…';
  });
}
