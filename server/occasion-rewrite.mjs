import {assert} from './common.mjs';
import {occasionTurn,proposeBirthdayRewrite} from './occasion-guide.mjs';
import {storyMode,storyTurn,storyTurnInput} from './story-dialogue.mjs';

const templates=new Set(['confettis','joyeuses-fetes','eternite','a-table','premiers-jours','billet-doux']);
const christmasKeys=['title','message','familyHeading','familyStory','decorHeading','decorStory','ending'];
const ordinaryKeys=['title','message','story'];
const cardKeys=[...new Set([...christmasKeys,...ordinaryKeys,'signature','date','location','address','program','details'])];
const monthNames='janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre'.split(' ');
const days='lundi mardi mercredi jeudi vendredi samedi dimanche'.split(' ');
const normalized=text=>String(text??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/’/g,"'").replace(/\s+/gu,' ').trim();
const cardText=card=>cardKeys.map(key=>typeof card[key]==='string'?card[key]:'').join('\n');

export function hasDraftRewriteText(slug,state={}){
  const fields=slug==='joyeuses-fetes'?['message','familyStory','decorStory']:['message','story'];
  return templates.has(slug)&&fields.some(k=>typeof state[k]==='string'&&state[k].trim());
}

// Dates and hours often live in the story of a pre-studio draft. Compare their
// values across the whole card so the same information may move between fields.
function schedule(text){
  const result=new Set();
  const words=normalized(text);
  for(const [_,hour,minute,colonMinute] of words.matchAll(/\b([01]?\d|2[0-3])(?:\s*h(?:eures?)?\s*([0-5]\d)?|:([0-5]\d))\b/g)){
    result.add('heure '+Number(hour)+':'+(minute||colonMinute||'00'));
  }
  const date=(day,month,year)=>{
    result.add(`date ${Number(day)}/${Number(month)}`);
    if(year){
      result.add(`date ${Number(day)}/${Number(month)}/${year}`);
      const weekday=new Date(Date.UTC(Number(year),Number(month)-1,Number(day))).getUTCDay();
      result.add(days[(weekday+6)%7]);
    }
  };
  for(const [_,year,month,day] of words.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) date(day,month,year);
  for(const [_,day,month,year] of words.matchAll(/(?<![\d-])\b(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}))?\b(?![-\d])/g)) date(day,month,year);
  const written=new RegExp(`\\b(\\d{1,2})(?:er)? (${monthNames.join('|')})(?: (\\d{4}))?\\b`,'g');
  for(const [_,day,month,year] of words.matchAll(written)) date(day,monthNames.indexOf(month)+1,year);
  for(const name of days) if(new RegExp(`\\b${name}\\b`).test(words)) result.add(name);
  for(const word of ['midi','minuit']) if(new RegExp(`\\b${word}\\b`).test(words)) result.add('heure '+(word==='midi'?'12':'0')+':00');
  return result;
}

function placeAnchors(text){
  const places=new Set();
  // Venue or town written only in prose, including lower-case input ('chez zoé').
  for(const match of text.matchAll(/\bchez\s+([\p{L}][\p{L}'’-]*)/giu)) places.add(normalized(match[1]));
  for(const match of text.matchAll(/(?:^|\s)(?:[Àà]|[Aa]u|[Dd]evant|[Dd]epuis|[Ss]ur|[Vv]ers)\s+(?:(?:le|la|les|l[’'])\s*)?([\p{Lu}][\p{L}'’-]+)/gu)) places.add(normalized(match[1]));
  for(const match of text.matchAll(/(?:^|\s)(?:[àa]|au|aux|en|dans|devant)\s+(?:(?:le|la|les)\s+|l[’'])?(salle des f[êe]tes|domaine|ch[âa]teau|mairie|[ée]glise|restaurant|maternit[ée]|jardin|h[ôo]tel|parc|th[ée][âa]tre|bo[îi]te de nuit|discoth[èe]que)\b/giu)) places.add(normalized(match[1]));
  for(const match of text.matchAll(/\b(?:salle des f[êe]tes|domaine|ch[âa]teau|mairie|[ée]glise|restaurant|maternit[ée]|jardin|h[ôo]tel|parc|th[ée][âa]tre|place|avenue|boulevard|rue)\s+(?:de la |du |des |de |d[’']|aux |au |les |le |la |l[’'])?([\p{L}][\p{L}'’-]*)/giu)){
    // Only the name of the venue is an anchor, not a clause that follows it.
    if(!/^(?:et|avec|pour|qui|que|ou|vers|sur|dans|a|est|sera|nous|vous|je|en|de|du|le|la|les|des|aux|au|sans|dimanche|lundi|mardi|mercredi|jeudi|vendredi|samedi|matin|soir)$/.test(normalized(match[1]))) places.add(normalized(match[1]));
  }
  return places;
}

function preservesPracticalDetails(state,patch){
  const before=cardText(state), after=cardText({...state,...patch});
  const beforeSchedule=schedule(before), afterSchedule=schedule(after);
  const wordForm=text=>normalized(text).replace(/[^\p{L}\p{N}]+/gu,' ');
  const afterWords=' '+wordForm(after)+' ';
  return [...beforeSchedule].every(token=>afterSchedule.has(token))&&[...afterSchedule].every(token=>beforeSchedule.has(token))
    && [...placeAnchors(before)].every(place=>afterWords.includes(' '+wordForm(place)+' '));
}

export async function proposeDraftRewrite(slug,state={},options={}){
  assert(templates.has(slug),404,'Modèle inconnu.');
  assert(hasDraftRewriteText(slug,state),400,'Ajoutez un message ou un souvenir avant de le retravailler.');
  assert(storyMode(options.env??process.env)==='openai',503,'Le studio ne peut pas proposer de nouveau texte pour le moment.');
  const christmas=slug==='joyeuses-fetes';
  // The Christmas composer knows which sections have a story. Include their
  // headings even on older drafts that saved only the body of the memory.
  let eligible=christmas?christmasKeys:ordinaryKeys;
  const raw={step:'finale',eligible,history:[],message:'Proposez une nouvelle rédaction complète à lire aux destinataires, en conservant exactement les faits, les prénoms, les lieux, les dates et les horaires du brouillon, même si ces informations apparaissent uniquement dans le récit.'};
  let result;
  if(slug==='confettis'){
    result=await proposeBirthdayRewrite(state,options);
    // The existing birthday editor can move an embedded time or dress code to
    // a previously empty practical field, while keeping populated fields fixed.
    eligible=[...ordinaryKeys,...['program','details'].filter(k=>!state[k])];
  }else if(christmas){
    const revision=await storyTurn(storyTurnInput(raw,state),options);
    assert(!revision.compositionPending,503,'Un souvenir reste à rédiger. Votre brouillon est conservé.');
    result=revision.patch;
  }else{
    result=(await occasionTurn(slug,raw,state,{},options)).patch;
  }
  const patch=Object.fromEntries(Object.entries(result??{}).filter(([k,v])=>eligible.includes(k)&&typeof v==='string'&&v!==String(state[k]??'')));
  assert(Object.keys(patch).length&&preservesPracticalDetails(state,patch),503,'Le studio n’a pas pu proposer un nouveau texte qui conserve vos détails. Votre brouillon est intact.');
  return patch;
}
