'use strict';
const $=q=>document.querySelector(q), all=q=>document.querySelectorAll(q);
const form=$('#create'), file=$('#drawing'), first=form.elements.firstname, email=form.elements.email;
const order=$('#order'), player=$('#player'), video=$('video'), mode=$('#mode'), error=$('#error');
const menu=$('#menu'), nav=$('#navigation'), next=$('#next'), back=$('#back');
const preview=document.documentElement.dataset.studio==='preview';
let page=0, selected=null, trial=false, ready=false, busy=false, requestId, revision=0;
function toggle(val){nav.classList.toggle('show',val);menu.setAttribute('aria-expanded',String(val))}
menu.onclick=()=>toggle(!nav.classList.contains('show'));
document.addEventListener('click',e=>{if(!menu.contains(e.target))toggle(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)});
for(const el of all('[data-watch]')) el.onclick=()=>{player.showModal();video.play().catch(()=>{})};
player.addEventListener('close',()=>video.pause());
for(const el of all('[data-close]'))el.onclick=()=>el.closest('dialog').close();
for(const el of all('dialog'))el.addEventListener('click',e=>{const r=el.getBoundingClientRect();if(e.target===el&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))el.close()});
function note(){
 mode.hidden=ready&&!trial;
 mode.textContent=preview||trial?'Mode démo · Votre dessin reste sur cet appareil. Aucun paiement.':'Les commandes sont momentanément fermées. Vous pouvez essayer le parcours sans envoyer de données.';
}
async function status(){
 if(preview)return;
 $('[data-legacy]').hidden=false;
 try{const r=await fetch('/films/config',{cache:'no-store'});const c=await r.json();ready=r.ok&&c.enabled===true&&c.price===2990&&c.currency==='eur'}catch{ready=false}
 note()
}
const configured=status();
function show(i){
 page=i;error.textContent='';note();
 all('[data-stage]').forEach((el,j)=>el.hidden=j!==i);
 $('#progress').textContent=i===3?'MAKE YOUR STORY':'ÉTAPE '+(i+1)+' SUR 3';
 $('#titre').textContent=['Son dessin','Sa dédicace','Votre film','Fin de la démo'][i];
 back.hidden=i===0||i===3;
 next.textContent=i===3?'Terminer':i===2?(ready&&!trial?'Payer 29,90 €':'Simuler la commande'):'Continuer';
 if(i===2){$('#summaryName').textContent=first.value.trim();$('#summaryEmail').textContent=email.value.trim();$('#summaryPic').src=$('#thumb').src}
 order.scrollTop=0;$('#titre').focus({preventScroll:true})
}
for(const el of all('[data-order]'))el.onclick=async()=>{if(player.open)player.close();await configured;order.showModal();show(page)};
function clearDrawing(){
 revision++;trial=false;selected=null;requestId=null;file.value='';$('#thumb').src='/media/step0.webp';$('#summaryPic').removeAttribute('src');$('#uploadTitle').textContent='Ajouter un dessin';$('#example').hidden=false;error.textContent='';note()
}
async function pick(f){
 if(!f)return;
 clearDrawing();const id=revision;
 if(!['image/jpeg','image/webp','image/png'].includes(f.type)||f.size>10485760||!f.size){error.textContent='Choisissez un JPG, PNG ou WebP de 10 Mo maximum.';return}
 try{
 const src=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(f)});
 const img=new Image();img.src=src;await img.decode();
 if(id!==revision)return;
 if(Math.min(img.width,img.height)<100||img.width*img.height>50000000)throw Error();
 selected=f;$('#thumb').src=src;$('#uploadTitle').textContent='Changer le dessin';$('#example').hidden=true;error.textContent='';
 }catch{if(id===revision)error.textContent='Cette image ne peut pas être utilisée. Essayez une autre photo lisible.'}
}
file.onchange=()=>pick(file.files[0]);
$('#drop').ondragover=e=>e.preventDefault();
$('#drop').ondrop=e=>{e.preventDefault();pick(e.dataTransfer.files[0])};
$('#example').onclick=()=>{clearDrawing();trial=true;$('#uploadTitle').textContent='Remplacer le dessin de Bulle';$('#example').hidden=true;note();show(1)};
first.oninput=()=>{$('.greeting').textContent=first.value.trim()?'« '+first.value.trim()+', ton dessin prend vie ! »':'La voix du film prononcera son prénom dès le début.'};
first.oninput();form.addEventListener('input',()=>{requestId=null});
back.onclick=()=>show(page-1);
function reset(){form.reset();clearDrawing();first.oninput();page=0}
order.addEventListener('close',()=>{if(page===3)reset()});
form.addEventListener('submit',async e=>{
 e.preventDefault();if(busy)return;error.textContent='';
 if(page===0){if(!selected&&!trial){error.textContent='Ajoutez un dessin ou essayez celui de Bulle.';return}show(1);return}
 if(page===1){
  if(!/^[\p{L}][\p{L}\p{M}’' -]*$/u.test(first.value.trim())){error.textContent='Indiquez un prénom sans chiffre ni symbole.';first.focus();return}
  if(!email.reportValidity())return;
  show(2);return
 }
 if(page===3){order.close();return}
 if(!form.reportValidity())return;
 if(preview||trial||!ready){show(3);return}
 busy=true;next.disabled=back.disabled=true;next.textContent='Envoi en cours…';
 try{
  requestId??=crypto.randomUUID();
  const data=new FormData(form);data.set('drawing',selected,'dessin');data.set('requestId',requestId);
  const r=await fetch('/films/commande',{method:'POST',headers:{'X-Upload':'1'},body:data});
  const result=await r.json();
  if(!r.ok||!result.url){error.textContent=result.error||'La commande est indisponible. Réessayez.';return}
  const dest=new URL(result.url);if(dest.protocol!=='https:'||dest.hostname!=='checkout.stripe.com')throw Error();
  location.assign(dest.href);
 }catch{error.textContent='Impossible de joindre le paiement. Vérifiez votre connexion et réessayez.'}
 finally{busy=false;next.disabled=back.disabled=false;next.textContent='Payer 29,90 €'}
});
