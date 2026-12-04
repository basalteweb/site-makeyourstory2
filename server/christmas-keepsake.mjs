const numbers='zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept'.split(' ');
const ages='(?:[0-9]{1,2}|'+numbers.slice(1).join('|')+')';
const when='(?:cette année|cette semaine|ce matin|ce soir|hier(?: matin| soir)?|à Noël|au réveillon|pendant les vacances|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?: matin| soir)?)';
const timeAtStart='(?:('+when+')(?:,\\s*|\\s+))?';
const kin='(?:frère|sœur|soeur|mère|père|tante|oncle|cousine?|fille|fils|neveu|nièce|grand-mère|grand-père|épouse|époux|femme|mari|compagnon|compagne)';
const owner='(?:(?:mon|ma|notre) '+kin+'|(?:mes|nos) (?:parents|grands-parents|tantes|oncles|frères|sœurs|soeurs|filles|fils))';
const qualifier='(?:le premier|la première|l’aîné|l’aînée|l’un|l’une)';
const younger='(?:le dernier|la dernière|le second|la seconde|le deuxième|la deuxième|le benjamin|la benjamine|le plus jeune|la plus jeune|l’autre)';
const familyScene=new RegExp('^'+timeAtStart+'nous avons (.+?) avec nos deux (fils|filles|enfants)\\s*[:,]\\s*('+qualifier+') (?:a |de )?('+ages+') ans?\\s*(?:,\\s*(?:et )?| et )('+younger+') (?:a |de )?('+ages+') ans?$','iu');
const objectScene=new RegExp('^'+timeAtStart+'((?:mon|ma) '+kin+') et moi (?:nous )?avons (retrouvé|ressorti|sorti|utilisé|repris|réutilisé) (.+?) de ('+owner+')$','iu');
const activity=/^(?:fait|préparé|décoré|bricolé|fabriqué|construit|dessiné|peint|joué|chanté|appris|assemblé|planté|cueilli|cousu|tricoté|lu|écrit|cuisiné|modelé|réparé|écouté) (.+)$/iu;
const determined=/^(?:(?:le|la|les|un|une|des|du|de la|nos|notre|mes|mon|ma) |l’|de l’)[\p{L}]/u;
const initialUpper=s=>s[0].toLocaleUpperCase('fr')+s.slice(1);
const inline=s=>s?s[0].toLocaleLowerCase('fr')+s.slice(1):'';
const ageValue=s=>/^\d+$/.test(s)?Number(s):numbers.indexOf(s.toLowerCase());

// Keep a single noun phrase verbatim, including its material, shape or other
// complements. Refuse dialogue, a second action or a clause with another actor.
function nounPhrase(text){
  return text.length<=150&&determined.test(text)&&/^[\p{L}\p{M}’ -]+$/u.test(text)&&
    !/\b(?:et|mais|puis|car|donc|avec|qui|que|nous|vous|ils?|elles?|avais|avons|étais|étaient|était|sont|sans|ensuite|hier|demain)\b/iu.test(text);
}

function childrenPassage(match){
  const [,moment,raw,relation,olderRole,older,youngerRole,younger]=match;
  const action=raw.replace(/ (?:en famille|ensemble)$/iu,'');
  const obj=activity.exec(action)?.[1];
  if(!obj||!nounPhrase(obj))return;
  const first=ageValue(older),last=ageValue(younger);
  if(last<1||first<=last||first>=numbers.length)return;
  const age=n=>numbers[n]+' '+(n===1?'an':'ans');
  const roles=relation.toLowerCase();
  const mismatch=roles==='fils'?/^(?:la |l’une$|l’aînée$)/iu:roles==='filles'?/^(?:le |l’un$|l’aîné$)/iu:null;
  if(mismatch&&[olderRole,youngerRole].some(role=>mismatch.test(role)))return;
  const opening=roles==='enfants'
    ? initialUpper(age(first))+' et '+age(last)+' : les deux âges de nos enfants.'
    : initialUpper(age(first))+' pour notre '+(roles==='filles'?'grande':'grand')+', '+age(last)+' pour '+(roles==='filles'?'sa petite sœur':'son petit frère')+'.';
  const date=moment?' '+inline(moment):'';
  return opening+' Si l’on pouvait glisser un morceau de leur enfance entre ces pages, ce serait le moment où nous avons '+action+' ensemble'+date+'.';
}

function objectPassage(match){
  const [,moment,companion,verb,object,relation]=match;
  if(!nounPhrase(object)||/\bde (?:ma|mon|nos|mes|notre) /iu.test(object)||inline(companion).split(' ').at(-1)===inline(relation).split(' ').at(-1))return;
  const date=moment?' '+inline(moment):'';
  // This independent question has the neuter antecedent « ce ». No gender is
  // guessed for an elided or plural noun, and the original article is retained.
  const question='Ce que '+inline(companion)+' et moi avons '+verb.toLowerCase()+date+' ?';
  const name=/^(?:mes|nos) /iu.test(relation)?'leurs noms':'son nom';
  return question+' '+initialUpper(object)+' de '+relation+'. Si ce souvenir portait des signatures, j’aimerais y voir '+name+' à côté des nôtres.';
}

/** A narrow editorial fallback. Only a single, fully accounted-for source is accepted. */
export function composeKeepsake(source){
  if(typeof source!=='string'||source.length>600||/[\r\n?!;"«»]/u.test(source))return;
  const text=source.trim().normalize('NFC').replace(/['‘]/gu,'’').replace(/[\u00a0\u202f\t ]+/gu,' ').replace(/\.$/u,'').trim();
  if(!text||/\b(?:ne|pas|jamais|sans|aucun|aucune|mot pour mot|exactement|littéralement|corrige|correction|pardon|plutôt)\b|(?:^| )n’/iu.test(text))return;
  const family=familyScene.exec(text);
  if(family)return childrenPassage(family);
  const object=objectScene.exec(text);
  if(object)return objectPassage(object);
}
