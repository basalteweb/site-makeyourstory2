import assert from 'node:assert/strict';
import {parse} from 'parse5';
import sharp from 'sharp';

function elements(node){
  return [node,...(node.childNodes||[]).flatMap(elements)];
}
const attr=(node,name)=>node?.attrs?.find(item=>item.name===name)?.value;
const text=node=>node?.nodeName==='#text'?node.value:(node?.childNodes||[]).map(text).join('');

async function imageDeRecette(){
  // An original, artificial bench, clear enough for both the vision model and the pixel check.
  const dessin='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="160" viewBox="0 0 256 160">'
    +'<rect width="256" height="160" fill="#ededdb"/><path fill="#50605c" d="M56 59h8v68h-8zm136 0h8v68h-8z"/>'
    +'<path fill="#17479a" d="M42 54h172v12H42zm0 17h172v12H42zm-7 19h186v13H35z"/></svg>';
  return sharp(Buffer.from(dessin)).png().toBuffer();
}

export async function verifyPhotoGesture({draft,editor,request,turn,opening}){
  assert.equal(process.env.APP_MODE,'test');
  assert.equal(process.env.CHECKOUT_ENABLED,'false');
  assert.equal(turn.mode,'openai');
  assert.notEqual(turn.next,'review','L’offre de photo doit rester accessible avant de clore le dialogue.');
  assert.notEqual(turn.complete,true);
  assert.ok(turn.photoOffer?.question?.trim(),'La demande de joindre une photo du banc doit ouvrir le choix de la photo dès cet échange.');
  const slot=turn.photoOffer.slot;
  assert.ok(['photo','venue_photo'].includes(slot));
  const second=slot==='venue_photo';
  const photoUrl=draft+(second?'/lieu.webp':'/photo.webp');
  const flag=second?'hasVenuePhoto':'hasPhoto';
  const prefix=second?'venue':'photo';
  const nodes=elements(parse(editor));
  const buttons=nodes.filter(n=>n.tagName==='button'&&attr(n,'data-mys-guide-photo')===slot&&attr(n,'disabled')===undefined);
  assert.ok(buttons.some(b=>attr(b,'data-mys-photo-camera')!==undefined&&text(b).trim()),'Appareil photo absent');
  assert.ok(buttons.some(b=>attr(b,'data-mys-photo-camera')===undefined&&text(b).trim()),'Galerie absente');
  assert.ok(nodes.some(n=>n.tagName==='input'&&attr(n,'type')==='file'&&attr(n,'name')===slot&&attr(n,'accept')?.includes('image/')));
  const status=items=>items.find(n=>attr(n,'data-mys-guide-photo-status')===slot);
  assert.ok(status(nodes));
  assert.equal(text(status(nodes)).trim(),'','Aucune confirmation avant l’enregistrement');
  const fields=new URLSearchParams({title:'Notre banc',revision:attr(nodes.find(n=>attr(n,'name')==='revision'),'value')});
  assert.match(fields.get('revision'),/^\d+$/);
  for(const [key,value] of Object.entries(turn.patch||{}))fields.set(key,value);
  assert.ok(fields.get('message')||fields.get('story'),'Le guide a enregistré une première scène.');
  const upload=new FormData();
  for(const [key,value] of fields)upload.set(key,value);
  upload.set(slot,new Blob([await imageDeRecette()],{type:'image/png'}),'banc-fictif.png');
  const saved=await (await request(draft+'/enregistrer',upload,true)).json();
  assert.equal(saved[flag],true,'Le serveur doit confirmer la réception après enregistrement.');
  assert.ok(saved.revision>Number(fields.get('revision')));
  assert.ok(saved.html.includes(photoUrl),'La photo enregistrée doit figurer dans l’aperçu renvoyé au studio.');
  const reloaded=elements(parse(await (await request(draft)).text()));
  assert.match(text(status(reloaded)),/photo.*(?:ajoutée|reçue|enregistrée)/iu,'La confirmation doit survivre au rechargement du studio.');
  const receipt=await request(photoUrl);
  assert.match(receipt.headers.get('content-type')||'',/^image\/webp/);
  const encoded=Buffer.from(await receipt.arrayBuffer());
  const {width,height,format}=await sharp(encoded).metadata();
  assert.deepEqual({width,height,format},{width:256,height:160,format:'webp'});
  const pixel=await sharp(encoded).extract({left:128,top:60,width:1,height:1}).removeAlpha().raw().toBuffer();
  assert.ok(pixel[2]>pixel[1]+35&&pixel[1]>pixel[0]+15,'Le banc bleu synthétique doit être présent dans le WebP du brouillon.');
  const post=async(path,data)=>(await request(draft+path,JSON.stringify(data),true)).json();
  const art=await post('/direction-photo',{slot,revision:saved.revision,consent:true});
  assert.ok(art.caption?.trim());
  assert.ok(['ouverture','chapitre'].includes(art.placement));
  fields.set('revision',String(saved.revision));
  fields.set(prefix+'Caption',art.caption);
  fields.set(prefix+'Placement',art.placement);
  const captioned=await (await request(draft+'/enregistrer',fields,true)).json();
  assert.equal(captioned[flag],true);
  const preview=elements(parse(await (await request(draft+'/apercu')).text()));
  const picture=preview.find(n=>n.tagName==='img'&&attr(n,'src')===photoUrl);
  assert.ok(picture,'Image absente de la carte relue');
  assert.equal(attr(picture,'alt'),art.caption);
  assert.ok(preview.some(n=>attr(n,'class')==='mys-photo-caption'&&text(n)===art.caption));
  let scene=picture.parentNode;
  while(scene&&attr(scene,'data-birthday-scene')===undefined)scene=scene.parentNode;
  assert.ok(scene,'La photo doit se trouver dans une page de l’album.');
  assert.equal(attr(scene,'class').split(' ').includes('birthday-scene--cover'),art.placement==='ouverture','La photo doit être au bon emplacement dans la carte relue.');
  const follow=await post('/conversation',{step:'detail',message:'Pour ce passage sur le banc, je garde la photo que je viens d’envoyer.',history:[
    {role:'user',text:opening},{role:'assistant',text:turn.photoOffer.question}
  ]});
  assert.equal(follow.mode,'openai');
  assert.notEqual(follow.photoOffer?.slot,slot,'Le guide ne doit pas redemander la photo déjà enregistrée.');
  console.log('PHOTO_PROPOSEE_GALERIE_CAMERA_ENREGISTREE_RELUE_ET_PLACEE');
}
