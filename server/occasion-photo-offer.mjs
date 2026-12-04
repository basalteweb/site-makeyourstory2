import {cleanOccasionMemory} from './occasion-conversation.mjs';

const models = new Set(['premiers-jours','confettis','billet-doux','a-table','eternite']);
const slots = new Set(['photo','venue_photo']);
const plain = text => typeof text==='string'
  ? text.slice(0,2000).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/’/g,"'").trim()
  : '';

const declines = /\b(?:sans (?:aucune? )?(?:photo|image)|(?:pas|plus|aucune?) (?:envie de (?:mettre|partager) |besoin de |du tout de |de |d[eu]s? |d')?(?:photos?|images?)|ne (?:pas |plus )?(?:montrer|partager|envoyer) (?:de |d'|mes |nos |ses |leur |son )?(?:photos?|images?|visage))\b/;
const refusesUpload = /\b(?:pas|plus|jamais) (?:envie de )?(?:vous )?(?:ajouter|mettre|partager|montrer|envoyer|choisir|prendre) (?:de |d[eua] |des |mes |nos |une? |la |mon |son |leur |les )?(?:photos?|images?|visage)\b/;
const pureRecipient = /^(?:(?:c'est |ce sera |une carte |un faire-part |une invitation )?pour |(?:je (?:souhaite|veux|voudrais) )?(?:faire|envoyer) une carte (?:a|pour) )?(?:ma|mon|mes|nos|une?|des|la|le|les) (?:mere|pere|parents|famille|frere|soeur|bebe|fils|fille|amis?|amies?|copains?|copines?|mari|femme)[. !]*$/;
const controls = /^(?:non(?: merci)?|merci|oui|passer|je passe|plus tard|c'est (?:bon|tout)|j'ai (?:fini|tout dit)|termine|terminer|composer(?: la carte)?|voir ma carte)[.!?\s]*$/;
const streetOnly=/^(?:(?:c'est|ce sera|l'adresse est|rendez-vous)\s*(?::|au|a)?\s*)?\d{1,4}\s*(?:bis|ter)?\s*[, ]*\b(?:rue|allee|avenue|boulevard|impasse|chemin|quai|place|route)\b[^!?;]{0,135}$/;
const gathering = /\b(?:noel|reveillon|anniversaire|invite\w*|retrouv\w*|reuni\w*|reuniss\w*|feter|fete|celebr\w*|dejeun\w*|din(?:er|ons)|soiree|partag\w*|ensemble|balad\w*|dans(?:er|ons)|voyag\w*|visite)\b/;
const friend = /\b(?:amis?|amies?|copains?|copines?|potes?)\b/;
const family = /\b(?:famille|fratrie|freres?|soeurs?|parents|cousins?|cousines?)\b/;
const afterBirth = /\b(?:ne[e]? (?:le|la nuit|hier|ce|cette|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi)|vient de naitre|est ne[e]?|est arrive[e]?|notre bebe (?:vient|est|dort)|accueilli|premiere rencontre)\b/;
const pendingBirth = /\b(?:pas encore ne|pas encore arrive|avant (?:son arrivee|la naissance)|(?:attendons|attends) (?:un|une|notre)|(?:va|doit) naitre)\b/;
const negatedSubject = /\b(?:sans|sauf|ni|aucun[e]?|pas (?:de|d'|avec|devant|dans|sur|au|aux))\s+(?:(?:les|le|la|l'|nos|mes|ses|mon|ma|ce|cet|cette|des|du|un|une|vieux|vieille|petit|petite)\s*){0,3}$/;

// Each question asks for an existing photograph. An invitation to a future event
// can use a picture of the friends or the place, without inventing a past party.
function present(text,re){
  const found=re.exec(text);
  return Boolean(found&&!negatedSubject.test(text.slice(0,found.index)));
}

const details = [
  [/\b(?:petite main|petits doigts|sa main|ses doigts)\b/,'Avez-vous une photo de ce petit geste, sa main ou ses doigts, pour accompagner vos mots ?','premiers-jours'],
  [/\b(?:carnet de recettes?|livre de (?:cuisine|recettes?))\b/,'Auriez-vous une photo du carnet ou de la recette dont vous parlez ?'],
  [/\b(?:banc)\b/,'Avez-vous une photo de ce banc pour accompagner ce passage ?'],
  [/\b(?:sapin)\b/,'Avez-vous une photo de votre sapin à glisser à côté de ce passage ?'],
  [/\b(?:dessin)\b/,'Auriez-vous une photo du dessin que vous évoquez ?'],
  [/\b(?:berceau|couffin)\b/,'Avez-vous une photo du berceau ou du couffin pour illustrer ce passage ?','premiers-jours'],
  [/\b(?:phare)\b/,'Avez-vous une photo de ce phare à glisser à côté de vos mots ?'],
  [/\b(?:plage)\b/,'Avez-vous une photo de cette plage pour nous y emmener en une image ?'],
  [/\b(?:jardin)\b/,'Auriez-vous une photo de ce jardin pour donner un premier aperçu du lieu ?'],
  [/\b(?:discotheque|boite de nuit|dancefloor|piste de danse|salle de concert)\b/,'Auriez-vous déjà une photo de ce lieu pour faire entrer les invités dans l’ambiance ?'],
  [/\b(?:vinyle|cassette)\b/,'Avez-vous une photo de cette musique sur son support, à glisser près de ce souvenir ?']
];

function localSubjects(slug,text,groupConfirmed=false){
  const options=[];
  const add=(slot,question)=>options.push({slot,question});
  if(groupConfirmed||gathering.test(text)){
    if(present(text,friend)){
      const ours=/\b(?:mes|nos) (?:amis?|amies?|copains?|copines?|potes?)\b/.test(text);
      add('photo',ours?'Avez-vous une photo de votre groupe d’amis à glisser dans la carte ?':'Avez-vous une photo du groupe d’amis à glisser dans la carte ?');
    }
    else if(present(text,family))add('photo','Avez-vous une photo de famille que vous aimeriez glisser à cet endroit ?');
  }
  if(slug==='premiers-jours'&&!pendingBirth.test(text)&&afterBirth.test(text))
    add('photo','Avez-vous une photo de ces premiers jours que vous aimeriez révéler dans le faire-part ?');
  if(['billet-doux','eternite'].includes(slug)&&/\b(?:premier rendez-vous|notre rencontre|nous (?:nous )?sommes rencontres|notre mariage|notre demande)\b/.test(text))
    add('photo','Avez-vous une photo de vous deux pour ouvrir cette histoire ?');
  const futureObject=/\b(?:va|vais|allons|vont) (?:fabriquer|dessiner|construire|planter|acheter|preparer)|\b(?:pas encore (?:fait|dessine|fabrique|plante|construit|achete)|dessinerons|fabriquerons|planterons)\b/.test(text);
  for(const [re,question,occasion] of details){
    if(!futureObject&&(!occasion||occasion===slug)&&present(text,re))add('venue_photo',question);
  }
  return options;
}

// A grounded quotation also works for a personal scene outside our named motifs.
function sceneExcerpt(message){
  const actions=/\b(?:repar|cueill|peign|grimp|cous|dans(?:ai|e|on|er)|chant|constru|peint|jou(?:ai|er|e|on)|tricot|cuisin|ramass|pli(?:ai|e|er|on)|recolt|deguis|partag|photograph|install|dejeun|visit|decor|embrass)\w*/;
  const line=message.split(/[!?;\n]|\.\s+/).map(s=>s.trim()).find(s=>s.split(/\s+/).length>=4&&actions.test(plain(s)));
  if(!line||/[<>]|https?:\/\//i.test(line)||/\b(?:j'hesite|peut-etre|imaginer|invente|pas encore|ne .{0,26} pas)\b/.test(plain(line)))return '';
  const trimmed=line.replace(/[ .,]+$/,'');
  return trimmed.length<=92?trimmed:trimmed.slice(0,89).replace(/\s+\S*$/,'')+'…';
}

const ordinary = new Set('avez auriez vous notre votre vos nous pour cette celui celle avec souhaite aimerais souhaiterais aimeriez aimerait glisser dans faire puis deja photo photos image images souvenir souvenirs passage histoire moment ajouter joindre montrer illustrer carte premier premiere propos parler dont avais avez sont etre quelle quelles aimerait ensemble occasion anniversaire naissance mariage invitation soiree racontez raconter endroit donner'.split(' '));
function words(text){
  return plain(text).match(/[a-z]{3,}/g)?.filter(w=>!ordinary.has(w)).map(w=>w.replace(/(?:es|s)$/,''))||[];
}

function proposedOffer(offer,source){
  if(!offer||!slots.has(offer.slot)||typeof offer.question!=='string')return null;
  const question=offer.question.trim();
  if(question.length<12 || question.length>220 || !question.endsWith('?') || /[<>]|https?:\/\//i.test(question))return null;
  const inScene=new Set(words(source));
  if(!words(question).some(w=>inScene.has(w)))return null;
  return {slot:offer.slot,question};
}

function refusedSlots(text){
  if(!declines.test(text)&&!refusesUpload.test(text))return [];
  const subject=text.match(/(?:photos?|images?) (?:de |du |des |d')([^.!?,;]+)/)?.[1]||'';
  if(friend.test(subject)||family.test(subject)||/\b(?:visage|bebe|couple)\b/.test(text))return ['photo'];
  if(details.some(([re])=>re.test(subject)))return ['venue_photo'];
  return [...slots];
}

/** Add a concrete, optional request to a dialogue turn; occupied or previously
 * offered slots remain closed even if an assistant suggests them again. */
export function applyOccasionPhotoOffer(slug,raw={},current={},photos={},result={}){
  const {photoOffer,...base}=result;
  if(!models.has(slug))return result;
  const text=plain(raw.message);
  const history=Array.isArray(raw.history)?raw.history:[];
  const saved=cleanOccasionMemory(base.patch?.occasionMemory||current.occasionMemory);
  const memory=saved?JSON.parse(saved):null;
  const previous=memory?.photoDecisions||[];
  const seen=new Set(previous);
  for(const slot of Array.isArray(raw.photoDecisions)?raw.photoDecisions:[])if(slots.has(slot))seen.add(slot);
  const denied=refusedSlots(text);
  for(const slot of denied)seen.add(slot);
  for(const item of history){
    if(item?.role==='user')for(const slot of refusedSlots(plain(item.text)))seen.add(slot);
  }
  function finish(offer){
    if(offer)seen.add(offer.slot);
    const out=offer?{...base,photoOffer:offer}:base;
    if(memory&&seen.size>previous.length){
      out.patch={...base.patch,occasionMemory:JSON.stringify({...memory,photoDecisions:[...seen]})};
    }
    return out;
  }
  if(!text||!['opening','detail'].includes(raw.step)||base.suppressPhoto||base.next==='review'||controls.test(text)||streetOnly.test(text)||denied.length)return finish();
  const blocked=new Set(seen);
  if(photos.photo)blocked.add('photo');
  if(photos.secondPhoto)blocked.add('venue_photo');
  if(blocked.size===2)return finish();
  // An answer to “à qui ?” often has no verb. Attach it only to an event
  // actually discussed; an address or a clock time cannot revive a photo offer.
  const audienceOnly=pureRecipient.test(text.replace(/^(?:avec|ce sera avec) /,''));
  let confirmsGroup=false;
  if(audienceOnly){
    const invitation=memory?.intent==='invitation';
    const recentEvent=history.some(h=>h?.role==='user'&&gathering.test(plain(h.text)));
    confirmsGroup=Boolean(invitation||recentEvent||gathering.test(plain(current.message))||gathering.test(plain(current.story)));
    if(!confirmsGroup)return finish();
  }
  const suggestions=localSubjects(slug,text,confirmsGroup);
  const model=proposedOffer(photoOffer,text);
  if(model&&!blocked.has(model.slot)){
    const subject=plain(model.question);
    const duplicateGroup=blocked.has('photo')&&(friend.test(subject)||family.test(subject)||/\b(?:vous deux|couple)\b/.test(subject));
    const duplicateDetail=blocked.has('venue_photo')&&details.some(([re])=>re.test(subject)&&present(text,re));
    if(!duplicateGroup&&!duplicateDetail)return finish(model);
  }
  const offer=suggestions.find(item=>!blocked.has(item.slot));
  if(offer)return finish(offer);
  if(!suggestions.length&&!blocked.has('venue_photo')){
    const excerpt=sceneExcerpt(raw.message);
    if(excerpt)return finish({slot:'venue_photo',question:`Pour illustrer « ${excerpt} », avez-vous une photo qui vous vient en tête ?`});
  }
  return finish();
}
