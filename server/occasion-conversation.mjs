// A small, typed memory of the conversation; this is never printed on the card.
const topics=['audience','date','time','place','signature','lastDetail','creative'];
const strings={audience:110,dateText:80,time:22,place:220,postal:5,lastQuestion:240};
const plain=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/’/g,"'").toLowerCase().trim();
const short=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const uniqueTopics=items=>Array.isArray(items)?topics.filter(k=>items.includes(k)):[];
const months=['janvier','fevrier','mars','avril','mai','juin','juillet','aout','septembre','octobre','novembre','decembre'];
const practical=['date','time','place'];
const simple={
  audience:'À qui voulez-vous envoyer votre invitation ?',date:'Quel jour voulez-vous indiquer sur l’invitation ?',
  time:'À quelle heure vos invités peuvent-ils arriver ?',place:'Où donnez-vous rendez-vous à vos invités ?',
  signature:'Quel nom voulez-vous mettre au bas de la carte ?',lastDetail:'Vous voulez ajouter quelque chose ou voir votre carte ?',
  creative:'Qu’aimeriez-vous raconter en une phrase ?'
};

const byteLimit=(text,n)=>{
  const raw=Buffer.from(short(text,n).replace(/[\x00-\x1f\x7f]/g,' '));
  return new TextDecoder().decode(raw.subarray(0,n),{stream:raw.length>n});
};
function decodeMemory(raw){
  if(typeof raw!=='string'||Buffer.byteLength(raw)>4000)return {};
  try{const parsed=JSON.parse(raw);return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};}catch{return {};}
}
function memoryOf(raw){
  const input=decodeMemory(raw);
  return {...Object.fromEntries(Object.entries(strings).map(([k,n])=>[k,byteLimit(input[k],n)])),
    notes:Array.isArray(input.notes)?input.notes.slice(0,5).map(s=>byteLimit(s,270)).filter(Boolean):[],
    photoDecisions:['photo','venue_photo'].filter(slot=>Array.isArray(input.photoDecisions)&&input.photoDecisions.includes(slot)),
    intent:['invitation','voeux'].includes(input.intent)?input.intent:'',asked:uniqueTopics(input.asked),declined:uniqueTopics(input.declined),
    pending:topics.includes(input.pending)?input.pending:'',closed:input.closed===true};
}
function pack(m){
  const values={...m,notes:[...m.notes]};
  let json=JSON.stringify(values);
  while(Buffer.byteLength(json)>3800&&values.notes.length){values.notes.pop();json=JSON.stringify(values);}
  return json;
}
export function cleanOccasionMemory(raw){return Object.keys(decodeMemory(raw)).length?pack(memoryOf(raw)):'';}

function questionTopics(question){
  const q=plain(question).split(/(?<=[.!])\s+/).at(-1);
  if(!q||!q.includes('?')) return [];
  const found=[];
  if(/\b(?:qui (?:sera|viendra|sera la|voulez|souhaitez|invitez|aimeriez|imaginez|verriez)|qui.{0,32}(?:inviter|autour de|destin|fete avec|partag)|a qui|avec qui|pour qui|quels? (?:proches|amis|invites)|quelles? personnes|(?:nom|prenom)s? (?:de vos|des) invites)\b/.test(q))found.push('audience');
  if(/\b(?:quel(?:le)? (?:sera la )?date|quel jour|a quelle date|quelle annee|jour precis|quand (?:souhaitez|aimeriez|voulez|aura|est prevu|est-ce|comptez|se tiendra|se deroulera))\b/.test(q)||/\bdate\b/.test(q))found.push('date');
  if(/\b(?:heure|horaire|horaires)\b/.test(q))found.push('time');
  if(/\b(?:adresse|code postal|quel (?:lieu|endroit)|quelle salle|rendez-vous ou|ou (?:se|aura|voulez-vous (?:reunir|retrouver)|souhaitez-vous (?:retrouver|reunir)|comptez|accueill|auriez|donnez|invitez|retrouvez|allez|aimeriez-vous (?:reunir|retrouver)))/.test(q))found.push('place');
  if(/\b(?:signature|signer|signerez|signez|au bas|en bas|nom (?:a la fin|a faire apparaitre)|de la part de qui)\b/.test(q))found.push('signature');
  if(/\b(?:dernier (?:petit )?(?:mot|point|detail)|derniere (?:petite )?(?:chose|precision|touche)|autre chose|quelque chose (?:a |d.autre)|ajouter (?:un (?:autre |dernier )?detail|quelque chose)|reste-t-il)\b/.test(q))found.push('lastDetail');
  return found.length?found:['creative'];
}
function clock(s){
  const match=plain(s).match(/\b([01]?\d|2[0-3])(?:\s*h(?:eures?)?\s*([0-5]\d)?|:([0-5]\d))\b/);
  if(match)return `${+match[1]} h${match[2]||match[3]?' '+(match[2]||match[3]):''}`;
  return /\bminuit\b/.test(plain(s))?'minuit':/\bmidi\b/.test(plain(s))?'midi':'';
}
function calendar(s){
  const words=plain(s);
  const iso=words.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  const numeric=words.match(/\b(\d{1,2})[./](\d{1,2})(?:[./](20\d\d))?\b/);
  const written=words.match(new RegExp(`\\b(\\d{1,2})(?:er)? (?:de )?(${months.join('|')})(?: (20\\d\\d))?\\b`));
  if(!iso&&!numeric&&!written){
    const named=words.match(/\b(?:le jour de noel|le soir du reveillon|(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(?: prochain| soir| midi| matin)?)\b/);
    if(!named)return null;
    return {text:(named[0].includes('noel')?'le jour de Noël':named[0].replace('reveillon','réveillon')),iso:''};
  }
  const [day,month,year]=iso?[+iso[3],+iso[2],+iso[1]]:numeric?[+numeric[1],+numeric[2],+(numeric[3]||0)]:[+written[1],months.indexOf(written[2])+1,+(written[3]||0)];
  const probe=new Date(Date.UTC(year||2000,month-1,day));
  if(probe.getUTCMonth()!==month-1||probe.getUTCDate()!==day)return null;
  const displayMonth=new Intl.DateTimeFormat('fr-FR',{month:'long',timeZone:'UTC'}).format(probe);
  return {text:`${day} ${displayMonth}${year?' '+year:''}`,iso:year?probe.toISOString().slice(0,10):''};
}
const rewriteRequest=s=>/\b(?:r[eé]ecri|reecri|reformul|modifi|remplac|retouch|raccourci|corrig|ajout(?:e|ez|er) (?:au |dans |un paragraphe|la phrase)|autre (?:formulation|version)|retir|enlev|supprim|allong|chang[eé](?:r|z)?|r[eé]dig|plus (?:court|long|touchant|personnel|festif|poetique|intime|drole|chaleureux)|moins (?:formel|long|familier))/.test(plain(s));
const refusesSignature=s=>/^(?:je (?:ne )?veux pas (?:de )?|sans |pas de )signature[.! ]*$/.test(plain(s));
const refusal=s=>refusesSignature(s)||/^(?:non(?: merci)?|rien(?: d.autre)?|aucun[e]?|pas (?:de|d.) (?:signature|detail)|pas besoin|pas pour l.instant|passer|je passe|sans signature|je (?:ne )?sais pas)[.! ]*$/.test(plain(s));
const explicitClose=s=>/^(?:non[, ]+)?(?:c[' ]?est (?:tout|bon|fini|parfait)|j.ai (?:tout dit|fini)|termin[ée]|on (?:a fini|peut terminer)|rien (?:de plus|d.autre))(?=[,. !]|$)/.test(plain(s))
  ||/^(?:(?:je (?:veux|souhaite|voudrais)|on (?:peut|va)|j.aimerais) )?(?:(?:voir|decouvrir|composer|composez?|terminer|terminez?|finaliser|finalisez?|afficher|montrez?-moi|fais-moi voir) (?:maintenant )?(?:ma |la |mon |cette |l.)?(?:carte|invitation|apercu)|(?:terminer|finaliser) maintenant)(?: maintenant)?[.! ]*$/.test(plain(s));
const confused=s=>/\b(?:je (?:ne )?comprend[s]? pas|je (?:ne )?comprends? (?:rien|plus)|j.ai pas compris|je n.ai pas compris|ca (?:veut dire quoi|signifie quoi)|qu.est.ce que (?:tu veux|vous voulez) dire|c.est quoi (?:la|ta|votre) question)\b/.test(plain(s));
const repeated=s=>/\b(?:deja (?:dit|fait|donne|repondu)|je (?:te |vous )?l.?ai dit|je (?:te |vous )?lai dit)\b/.test(plain(s));
const isolatedPostal=s=>/^\s*(?:(?:le )?(?:code postal|cp)\s*[:=]?\s*)?(\d{5})[.!\s]*$/i.exec(s)?.[1]||'';
const briefTheme=/^(?:(?:une?|ma|mon|notre) )?(?:(?:soiree|fete|journee|invitation)(?: (?:de |du |d'))?)?(?:noel|fin d'annee|nouvel an|anniversaire|reveillon|paques|cremaillere|retrouvailles)[ .!]*$/u;
const justAudience=/^(?:(?:pour|avec|j'invite|nous invitons|(?:je (?:veux|souhaite|voudrais)|nous (?:souhaitons|voulons|voudrions)|on (?:veut|souhaite)) inviter) )?(?:mes|nos|les|ma|notre|la) (?:amis|amies|copains|copines|collegues|proches|famille|parents)[.! ]*$/u;
function audienceOf(s,pending){
  let source=s.replace(/[, ]+(?:je (?:te |vous )?l[’']?ai|je (?:te |vous )?lai|c[’']?est (?:ce que|déjà)).*$/iu,'').trim();
  let value=source.match(/\b(?:inviter|invitons|j[’']invite|destin[ée]e? (?:à|aux)|ce sera pour)\s+([^.,!?;\n]+)/iu)?.[1];
  if(!value)value=source.match(/^(?:(?:pour|avec|surtout)\s+)?((?:nos|mes|ma|notre|la|les) (?:amis|amies|copains|copines|famille|proches|parents|enfants|coll[eè]gues|fr[eè]res|s[œo]urs)(?:\s+et\s+(?:(?:nos|mes|ma|notre|les)\s+)?(?:amis|amies|famille|proches|parents|enfants|coll[eè]gues))?)[.! ]*$/iu)?.[1];
  if(!value&&pending==='audience'&&source.length<=90&&source.trim().split(/\s+/).length<=6&&!/[?]/.test(source)&&!refusal(source)&&!confused(source)&&!repeated(source)&&!clock(source)&&!/\b(?:ont|avons|fait|faisait|a fait|etaient|sont|voulaient)\b/.test(plain(source)))value=source.replace(/^pour\s+/i,'');
  return short((value||'').split(/\s+(?:pour (?:une?|le|la)|(?:le |à |a )?\d|à (?:la|l’|l'|une?|chez)|chez )/iu)[0],110);
}
const add=(list,topic)=>{if(topic&&!list.includes(topic))list.push(topic);};
function rememberQuestion(m,q){
  const asked=questionTopics(q);if(!asked.length)return;
  asked.forEach(t=>add(m.asked,t));m.pending=asked[0];m.lastQuestion=short(q,240);
}
function addLine(existing,text){const value=short(existing,1400);return normalizedContains(value,text)?value:[value,text].filter(Boolean).join('\n');}
const normalizedContains=(a,b)=>plain(a).replace(/\s+/g,'').includes(plain(b).replace(/\s+/g,''));
function recordFacts(slug,m,text,pending,card,patch){
  const words=plain(text);
  if(slug==='eternite'||slug==='a-table'||/\b(?:invit(?:er|ation|ons|e)|organis\w* (?:ma|la|une) fete|mon anniversaire (?:avec|en)|faire mon anniversaire)\b/.test(words))m.intent='invitation';
  if(slug==='confettis'&&/\b(?:souhaiter (?:un |son )?(?:bon|joyeux) anniversaire|(?:carte de |mes )voeux)\b/.test(words))m.intent='voeux';
  const who=audienceOf(text,pending);if(who)m.audience=who;
  if(m.intent!=='invitation'||!['a-table','eternite','confettis'].includes(slug))return;
  if(recollection(text))return;
  const date=calendar(text),time=clock(text);
  if(date){
    if(date.iso)patch.date=date.iso;
    else if(!m.dateText||m.dateText!==date.text){
      if(card.date&&m.dateText!==date.text)patch.date='';
      patch.program=addLine(card.program,date.text);
    }
    m.dateText=date.text;
  }
  if(time){
    const program=patch.program||card.program||'';
    const old=m.time||clock(program);
    const updated=old&&time!==old?program.replace(/\b([01]?\d|2[0-3])(?:\s*h(?:eures?)?\s*([0-5]\d)?|:([0-5]\d))\b|\b(?:minuit|midi)\b/iu,match=>clock(match)===old?time:match):program;
    patch.program=addLine(updated,time);
    m.time=time;
  }
  const postal=isolatedPostal(text);
  if(postal){
    m.postal=postal;
    const existing=card.address||(/\d/.test(card.location||'')?card.location:'')||m.place;
    if(existing&&!existing.includes(postal)){
      const address=existing.replace(/\s*,?\s+à\s+([^,\d]+)$/iu,`, ${postal} $1`);
      patch.address=short(address.includes(postal)?address:existing+', '+postal,220);
      if(card.location===existing)patch.location='';m.place=patch.address;
    }return;
  }
  const street=text.match(/(?:^|\s)(\d{1,5}\s*(?:(?:bis|ter)[,\s]+)?(?:[,\s]+)?(?:rue|avenue|av\.|boulevard|bd\.?|all[ée]e|place|chemin|impasse|route|quai|cours|passage)\s+[^;!?\n]+)/iu)?.[1]?.replace(/\s+(?:[àa]|dès)\s+\d{1,2}\s*(?:h|:).*$/iu,'').replace(/[., ]+$/,'');
  if(street){m.place=patch.address=short(street,220);const cp=street.match(/\b\d{5}\b/);if(cp)m.postal=cp[0];return;}
  const venue=text.match(/(?:^|\b(?:finalement|plut[oô]t|rendez-vous|ce sera|non,? ce sera|non,? c.est)\s+)((?:chez|au|à la|à l[’'])\s*[^,;!?\n]{2,75})[.! ]*$/iu)?.[1];
  if(venue&&!time&&!date){m.place=patch.location=short(venue,110);if(card.address&&/\b(?:finalement|plutot|au lieu|non,|ce sera ailleurs)\b/.test(words))patch.address='';return;}
  if(pending==='place'&&!time&&!date&&text.length<=110&&!refusal(text)&&!confused(text)&&!repeated(text)&&!/[?]/.test(text))m.place=patch.location=short(text,110);
}

const recollection=s=>/\b(?:l.an(?:nee)? (?:dernier|derniere)|autrefois|quand (?:j.etais|on etait|nous etions)|(?:la |je |j.ai (?:un |le )?)souvenir|on (?:allait|etait|avait|s.est rencontre)|nous (?:etions|avions|sommes rencontres)|c.etait)\b/.test(plain(s))&&!/\b(?:cette fois|j.invite|on (?:se retrouve|fetera|ira)|rendez-vous|ce sera)\b/.test(plain(s));
const briefLogistics=(text,patch,pending)=>{
  if(isolatedPostal(text))return true;
  if(!Object.keys(patch).length||/[?]|[.!;]\s+\p{L}|\b(?:je (?:veux|souhaite|tiens)|j.aimerais|nous (?:voulons|souhaitons)|avec mes|avec nos|pour que)\b/iu.test(text))return false;
  const parts=text.trim().split(/\s+/);
  return pending==='place'&&Boolean(patch.address||patch.location)&&parts.length<=15||
    Object.keys(patch).some(k=>['date','program'].includes(k))&&parts.length<=6;
};
function keepNote(m,text){
  const note=byteLimit(text,270);
  if(!note||m.notes.some(s=>plain(s)===plain(note)))return;
  // Preserve the opening brief even when later turns exceed the chat window.
  if(m.notes.length===5)m.notes.splice(1,1);
  m.notes.push(note);
}

export function occasionConversation(slug,raw={},state={}){
  const passthrough={immediate:null,context:{},apply:result=>result};
  if(!['a-table','eternite','confettis','premiers-jours','billet-doux'].includes(slug)||raw.step==='finale')return passthrough;
  const m=memoryOf(state.occasionMemory),text=short(raw.message,2000),history=Array.isArray(raw.history)?raw.history.slice(-24):[];
  if(slug==='eternite'||slug==='a-table')m.intent='invitation';
  if(!state.occasionMemory){
    for(const item of history){
      if(item?.role==='assistant')rememberQuestion(m,short(item.text,300));
      else if(item?.role==='user'&&typeof item.text==='string'&&!refusal(item.text)&&!confused(item.text)&&!repeated(item.text)&&!explicitClose(item.text)&&!rewriteRequest(item.text)){
        const delta={};recordFacts(slug,m,item.text,m.pending,state,delta);
        if(!briefLogistics(item.text,delta,m.pending)&&m.pending!=='signature'&&!(m.pending==='audience'&&justAudience.test(plain(item.text))))keepNote(m,item.text);
      }
    }
  }
  const last=history.at(-1);if(last?.role==='assistant')rememberQuestion(m,short(last.text,300));
  m.dateText||=state.date||'';m.time||=clock(state.program||'');m.place||=state.address||state.location||'';
  const pending=m.pending,patch={},retouch=rewriteRequest(text),negative=refusal(text),confusion=confused(text),reminder=repeated(text),ending=explicitClose(text);
  if(!negative&&!confusion&&!ending&&!retouch){
    recordFacts(slug,m,text,pending,state,patch);
    if(!reminder&&!briefLogistics(text,patch,pending)&&pending!=='signature'&&!justAudience.test(plain(text)))keepNote(m,text);
  }
  const invite=m.intent==='invitation'&&['a-table','eternite','confettis'].includes(slug);
  const hasCopy=Boolean(state.message||state.story),hasWords=Boolean(text);
  const isKnown=t=>m.declined.includes(t)||({audience:m.audience,date:m.dateText,time:m.time,place:m.place,signature:state.signature||m.asked.includes('signature')&&pending!=='signature',lastDetail:m.asked.includes('lastDetail')}[t]);
  const missing=()=>invite?practical.find(t=>!isKnown(t)&&!m.asked.includes(t)):null;
  const absentRecipient=()=>invite&&!isKnown('audience')&&!m.asked.includes('audience');
  function nextUseful(){
    if(absentRecipient())return simple.audience;
    const next=missing();if(next)return simple[next];
    if(!m.asked.includes('lastDetail')&&!m.closed)return simple.lastDetail;
    return '';
  }
  function deliver(result,question,close=false,suppress=false){
    const merged={...result.patch,...patch};
    if(m.declined.includes('signature')){delete merged.signature; if(patch.signature==='')merged.signature='';}
    if(close){m.closed=true;m.pending='';m.lastQuestion='';}
    else{m.closed=false;rememberQuestion(m,question);}
    merged.occasionMemory=pack(m);
    const reply=close?'Votre carte est prête à être relue.':question;
    const out={...result,reply,next:close?'review':'detail',patch:merged};
    if(suppress||close){delete out.photoOffer;out.suppressPhoto=true;}
    return out;
  }
  const direct=(q,close=false)=>deliver({patch:{}},q,close,true);
  let immediate=null;
  if(hasWords&&!retouch){
    if(ending||negative&&(pending==='lastDetail'||m.closed)||reminder&&(m.closed||pending==='lastDetail'))immediate=direct('',true);
    else if(refusesSignature(text)||negative&&pending&&pending!=='creative'){
      const declined=/signature/.test(plain(text))?'signature':pending;
      add(m.declined,declined);if(declined==='signature')patch.signature='';
      const q=nextUseful();immediate=direct(q,!q);
    }else if(confusion){
      const q=pending&&pending!=='creative'&&!isKnown(pending)?simple[pending]:nextUseful()||(invite?simple.lastDetail:'Quel petit moment vous revient en tête ?');
      immediate=direct(q);
    }else if(reminder){
      const q=nextUseful();immediate=direct(q,!q);
    }else if(slug==='a-table'&&pending==='audience'&&!hasCopy&&m.notes.length===1&&briefTheme.test(plain(m.notes[0]))&&justAudience.test(plain(text))){
      const evening=/\b(?:soiree|reveillon)\b/u.test(plain(m.notes[0]));
      immediate=deliver({patch:{}},evening?'Qu’avez-vous prévu de faire ensemble ce soir-là ?':'Qu’aimeriez-vous faire ensemble pour l’occasion ?');
    }else if(hasCopy&&briefLogistics(text,patch,pending)){
      const q=nextUseful();immediate=direct(q,!q);
    }
  }
  const context={destinataires:m.audience,jour:m.dateText,heure:m.time,lieu:m.place,codePostal:m.postal,invitation:invite,
    notes:m.notes,questionsPosees:m.asked,refus:m.declined,derniereQuestion:m.lastQuestion};
  function apply(result){
    if(immediate)return {...result,...immediate,patch:immediate.patch};
    if(!result||!hasWords)return result;
    const responsePatch={...result.patch};
    if(invite){
      for(const field of ['date','address','location','program']){
        const value=responsePatch[field];
        if(!value||Object.hasOwn(patch,field)||value===state[field])continue;
        // A recollection belongs in the prose. The guide cannot promote its
        // details to the appointment, nor silently replace an existing slot.
        const unsupported=field==='date'?calendar(text)?.iso!==value:
          field==='program'?clock(value)&&clock(value)!==clock(text)&&clock(value)!==m.time:
          !normalizedContains(text,value);
        const lostTime=field==='program'&&m.time&&clock(value)!==m.time;
        if(recollection(text)||unsupported||lostTime||state[field]&&!normalizedContains(value,state[field]))delete responsePatch[field];
      }
      if(!m.place&&(responsePatch.address||responsePatch.location))m.place=short(responsePatch.address||responsePatch.location,220);
    }
    let q=result.reply||'',close=result.next==='review';
    const candidates=questionTopics(q);
    const repeatedQuestion=m.lastQuestion&&plain(q)===plain(m.lastQuestion);
    const blocked=repeatedQuestion||candidates.some(topic=>topic!=='creative'&&(isKnown(topic)||m.asked.includes(topic)||!invite&&practical.includes(topic)));
    if(retouch&&close)return deliver({...result,patch:responsePatch},'',true);
    if(blocked){
      if(retouch){q='Vous voulez garder cette version ou la retoucher encore ?';close=false;}
      else if(invite&&candidates.includes('audience')&&m.audience&&!m.asked.includes('creative')&&!practical.some(t=>m.asked.includes(t))){
        q='Quand vos invités arriveront, qu’aimeriez-vous qu’ils découvrent en premier ?';
      }else q=nextUseful();
      close=!q;
    }else if(candidates.length>1){q=simple[candidates.find(t=>!isKnown(t))]||nextUseful();close=!q;}
    else if((close||candidates.includes('signature')||candidates.includes('lastDetail'))&&invite&&missing()){
      q=simple[missing()];close=false;
    }
    return deliver({...result,patch:responsePatch},q,close);
  }
  return {context,immediate,apply};
}
