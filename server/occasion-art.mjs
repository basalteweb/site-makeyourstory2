const occasions = new Set(['confettis','premiers-jours','billet-doux','a-table','eternite']);
const scenes = ['signature','lune','pivoine','table','roses','danse','feux'];
const lights = ['signature','intime','eclat','velours'];

// A direction is part of the structured creative response. The renderer only
// accepts known photographs and palettes; model output never becomes a URL or CSS.
export const occasionDirectionSchema = {
  type:'object', additionalProperties:false, required:['scene','light','inspiration'],
  properties:{
    scene:{type:['string','null'],enum:[...scenes,null]},
    light:{type:['string','null'],enum:[...lights,null]},
    inspiration:{type:['string','null']}
  }
};

export const occasionDirectionInstructions = `DIRECTION VISUELLE. Tu décides aussi de ce que le destinataire verra. Quand le client confie un lieu, un moment ou une émotion, choisis si un tableau et une lumière lui répondent. Ces images sont des illustrations artistiques, pas des faits à ajouter au texte. Ne te contente pas du type de carte. Un premier baiser en discothèque peut inspirer danse sur une déclaration d’amour, un déjeuner de famille peut inspirer table sur un anniversaire, une promenade au jardin peut inspirer roses sur une naissance.
Tableaux disponibles : lune = petite embarcation de papier sur une mer de papier sous la lune (rêve, tendresse, départ) ; pivoine = pivoine et ruban de soie sur fond prune (intimité, passion, geste délicat) ; table = dîner aux bougies sous des guirlandes (retrouvailles, plaisirs de la table) ; roses = roseraie claire à l'aube (plein air, cérémonie, jardin) ; danse = boule à facettes dans l'indigo et les reflets magenta (club, piste, nuit dansante) ; feux = feu d'artifice doré sur le fleuve (éclat, grande célébration). Pour la lumière, intime = tons chauds et ombres ambrées, eclat = lumière claire dorée, velours = clair-obscur prune et bleu nuit. Signature rétablit le choix du modèle. Choisis au service de cette personne, sans associer un âge ou un prénom à un style.
Dans direction.inspiration, cite exactement quelques mots réellement confiés ou déjà présents dans le brouillon. Une question du guide, un exemple fourni dans les instructions et les options que le client refuse ne justifient aucun changement. Si les deux choix existants conviennent, si la personne répond simplement à une question logistique, ou si le récit est encore trop vague, mets null dans les champs concernés. Ne mentionne pas cette nomenclature dans le dialogue.`;

export function occasionArtFields(slug,data={}) {
  if(!occasions.has(slug)) return {};
  return {
    artScene:scenes.includes(data.artScene)?data.artScene:'',
    artLight:lights.includes(data.artLight)?data.artLight:''
  };
}

const normalize = text => typeof text==='string' ? text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/’/g,"'").replace(/\s+/g,' ').trim() : '';

function hasAffirmedSource(text,quote){
  if(!text || quote.length<3 || quote.length>180) return false;
  return text.toLowerCase().split(/[.?!;\n]+|\bmais\b/iu).some(part=>{
    const clause=normalize(part);
    const index=clause.indexOf(quote);
    if(index<0) return false;
    // Reject a quoted motif when it comes directly from a refusal. A later
    // affirmative clause can establish a different direction in the same turn.
    const beforeAndQuote=clause.slice(Math.max(0,index-70),index+quote.length);
    return !/\b(?:pas|sans|aucun[e]?|ni|au lieu de|plutot que|eviter)\s+(?:(?:beaucoup|du tout|besoin|envie|aller|faire|sortir|dans|une?|de|d'|en|sur|la|le|des?|du|soiree)\s*){0,7}[^,;.!?\s]+(?:\s+[^,;.!?\s]+){0,3}$/.test(beforeAndQuote)
      && !/(?:ce |c')n'est pas (?:pour (?:moi|nous)|mon truc|prevu)|c'est non\b/.test(clause.slice(index+quote.length));
  });
}

export function occasionDirectionPatch(slug,direction,evidenceText=''){
  if(!occasions.has(slug)||!direction) return {};
  const {artScene,artLight}=occasionArtFields(slug,{artScene:direction.scene,artLight:direction.light});
  if(!artScene&&!artLight) return {};
  const inspiration=normalize(direction.inspiration);
  if(!hasAffirmedSource(evidenceText,inspiration)) return {};
  return {...(artScene?{artScene}:{}),...(artLight?{artLight}:{})};
}

export function occasionArtClasses(slug,contents={}){
  if(contents.birthdayBook===false) return '';
  const {artScene,artLight}=occasionArtFields(slug,contents);
  return [artScene&&artScene!=='signature'&&'art-scene-'+artScene,
    artLight&&artLight!=='signature'&&'art-light-'+artLight].filter(Boolean).join(' ');
}
