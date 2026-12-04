const slots=['photo','venue_photo'];
const words=text=>String(text??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/’/g,"'").trim();

export function christmasPhotoDecisions(value){
  return Array.isArray(value)?[...new Set(value.filter(slot=>slots.includes(slot)).slice(-8))]:[];
}

export function declinesChristmasPhoto(message){
  return /\b(?:sans (?:aucune |la |les )?(?:photos?|images?)|pas (?:de |d'|(?:envie de )?(?:(?:en )?(?:ajouter|mettre|prendre|envoyer|joindre|montrer|partager) )?(?:une? |de |d'|des? |la |les )?)(?:photos?|images?)|(?:je prefere|je garde|gardons|seulement|uniquement) (?:juste |uniquement )?(?:le|du) texte)\b/.test(words(message));
}

function childAtTree(text){
  const child='(?:enfants?|petits[- ]enfants?|petits|filles?|fils|garcons?)';
  return text.split(/[.!?;\n]|,\s*(?:puis|ensuite)\b/).some(line=>{
    if(!/\bsapin\b/.test(line)||/\b(?:sans|sauf) (?:mes |nos |les |ses |leurs )?(?:deux |trois )?(?:enfants?|petits|fils|filles?)\b|\b(?:absents?|ailleurs|seul[e]?)\b/.test(line))return false;
    return new RegExp(`\\b(?:avec|par|autour de) (?:mes |nos |les |leurs |ses |mon |notre |ma |son |sa )?(?:(?:deux|trois|quatre|cinq|petits?|petites?|[1-9]) )*${child}\\b`).test(line)
      || new RegExp(`\\b(?:mes |nos |les |mon |notre |ma |leurs |ses )${child}\\b.{0,90}\\b(?:decor\\w*|orne\\w*|accroch\\w*|fait|font|pos\\w*|install\\w*|sont autour|autour du)\\b.{0,70}\\bsapin\\b`).test(line);
  });
}

export function christmasSceneQuestion(scene,proposed,fallback){
  const text=words(scene);
  if(/\b(?:demain|bientot|prochainement|noel prochain)\b.{0,55}\b(?:decorer|decorerons|decorerai|ferons|ferai|mettre|mettrons|installerons)\b/.test(text))return '';
  if(childAtTree(text)){
    if(proposed&&/\bsapin\b/.test(words(proposed))&&/\b(?:enfants?|petits|filles?|fils|garcons?)\b/.test(words(proposed)))return proposed;
    const subject=/\b(?:enfants|petits|filles|garcons)\b/.test(text)?'des enfants autour du sapin':'de ce moment autour du sapin';
    return 'Si vous en avez une, voulez-vous glisser une photo '+subject+' à côté de ce souvenir ?';
  }
  return proposed||fallback||'';
}

export function requestedChristmasPhoto(data,sceneQuestion){
  const text=words(data.message);
  const offered=christmasPhotoDecisions(data.photoDecisions);
  const last=offered.at(-1);
  // A correction in an ongoing photo exchange describes the picture the client wants.
  const treeOnly=last&&/\bsapin\b/.test(text)&&/^(?:(?:non|finalement)[, ]+)*(?:plutot|seulement|juste|a la place|uniquement) (?:une (?:photo|image) (?:de |du )?|le |du |notre )?sapin\b|\b(?:photo|image) (?:du|de notre) sapin (?:seul|sans les enfants)\b/.test(text);
  const replace=/^(?:(?:oui|non|finalement)[, ]+)*(?:(?:je (?:veux|voudrais|souhaite|peux)|j'aimerais|puis-je|(?:est-ce que )?je peux)(?: vous)? )?(?:changer|remplacer|modifier|reprendre) (?:la |ma |cette |une |de |d')(?:(?:premiere|seconde|deuxieme) )?(?:photo|image)\b/.test(text);
  const request=/^(?:(?:oui|non|finalement|en fait)[, ]+)*(?:quelle (?:photo|image)|(?:(?:je (?:veux|voudrais|souhaite)|j'aimerais|(?:est-ce que )?je peux|puis-je)(?: quand meme| finalement)?(?: vous)? )?(?:ajouter|prendre|joindre|envoyer|mettre) (?:une|ma|la|cette|notre) (?:photo|image))\b/.test(text);
  if(!request&&!replace&&!treeOnly)return null;
  const used={photo:data.visuals.photo,venue_photo:data.visuals.secondPhoto};
  const named=/\b(?:deuxieme|seconde?)\b/.test(text)?'venue_photo':/\bpremiere?\b/.test(text)?'photo':'';
  const preferred=named||last||(data.step==='decor'?'venue_photo':'photo');
  const slot=replace||!used[preferred]?preferred:slots.find(candidate=>!used[candidate]);
  if(!slot)return {reply:'Les deux images sont déjà enregistrées. Vous pouvez me dire laquelle vous voulez remplacer.',patch:{},next:data.step};
  const scene=(slot==='venue_photo'?data.current.decorStory:data.current.familyStory)||data.current.message||'';
  const question=treeOnly?'Voulez-vous choisir une photo du sapin seul pour ce passage ?':sceneQuestion(scene)||'Quelle photo voulez-vous associer à ce passage ?';
  return {reply:'Vous pouvez la choisir dans votre galerie ou la prendre maintenant.',patch:{},next:data.step,
    photoOffer:{slot,question,explicit:true,...(replace?{replace:true}:{})}};
}
