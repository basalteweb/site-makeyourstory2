import test from 'node:test';
import assert from 'node:assert/strict';
import {occasionTurn} from '../server/occasion-guide.mjs';

const env={MYS_DIALOGUE_TRANSCRIPTION:'openai',MYS_DIALOGUE_OPENAI_KEY:'fixture',MYS_DIALOGUE_MODEL:'fixture'};
const slug='a-table';
const invitation='Les amis, on vous garde une place à notre table de Noël.';
const wrongAudience='Et autour de cette table de Noël, qui souhaitez-vous réunir avec vous ?';
const previous=(text)=>[{role:'assistant',text}];

function model(result) {
  return async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]})});
}
async function turn(message,state,history,result={},step='detail') {
  const answer=await occasionTurn(slug,{step,message,history},state,{},{env,fetchImpl:model(result)});
  assert.equal(typeof answer.reply,'string');
  return {answer,state:JSON.parse(JSON.stringify({...state,...answer.patch}))};
}
const knownAudienceQuestion=/\bqui\b[^?]*(?:invit|réun|autour|tabl)|(?:pour qui|à qui|quels? (?:proches|invités|amis))[^?]*\?/iu;
const supportInCard=/vous avez raison|bien noté|déjà dit|je comprends|c.est déjà fait/iu;
const printable=state=>['title','message','story','signature','details','location','address','program'].map(k=>state[k]||'').join('\n');

test('un thème seul appelle une question sans inventer un repas ni montrer du texte prématuré',async()=>{
  const answer=await occasionTurn(slug,{step:'opening',message:'Soirée de noel'},{title:'À la même table'},{},{env,fetchImpl:()=>{throw new Error('Un thème seul ne nécessite pas de rédaction.');}});
  assert.equal(answer.next,'detail');
  assert.match(answer.reply,/qui.*Noël/iu);
  assert.ok(!answer.patch.message&&!answer.patch.story&&!answer.patch.title);
  assert.doesNotMatch(answer.reply,/table|repas|d[îi]ner/iu);
});

test('invitation de Noël entre amis : une relance incohérente et un message de service restent hors de la carte',async()=>{
  const opening=await turn('Soirée de Noël',{},[],{reply:'Avec qui passerez-vous cette soirée ?',ready:false},'opening');
  const audience=await occasionTurn(slug,{step:'detail',message:'Nous souhaitons inviter nos amis',history:previous(opening.answer.reply)},opening.state,{},{env,fetchImpl:()=>{throw new Error('Un destinataire seul ne nécessite pas de rédaction.');}});
  assert.equal(audience.reply,'Qu’avez-vous prévu de faire ensemble ce soir-là ?');
  assert.match(JSON.parse(audience.patch.occasionMemory).audience,/nos amis/i);
  assert.ok(!audience.patch.message&&!audience.patch.story);
  assert.ok(audience.photoOffer);
  const correction=await turn('Nos amis je te lai dit',{...opening.state,...audience.patch,message:invitation},previous(wrongAudience),{
    reply:wrongAudience,ready:false,patch:{message:'Vous avez raison, c’est bien noté : vos amis.'}
  });
  assert.doesNotMatch(printable(correction.state),supportInCard);
  assert.equal(correction.state.message,invitation);
  assert.doesNotMatch(correction.answer.reply,knownAudienceQuestion);
  const confused=await turn('Je ne comprend pas',correction.state,previous(correction.answer.reply),{
    reply:'Quelle heure et quel lieu faut-il retenir ? Comment signerez-vous la carte ?',patch:{story:'Je ne comprend pas.'}
  });
  assert.ok(confused.answer.reply.trim());
  assert.ok((confused.answer.reply.match(/\?/g)||[]).length<=1,'Une seule question à la fois.');
  assert.doesNotMatch(printable(confused.state),/je ne comprend|vous avez raison|bien noté/iu);
});

test('un acquittement du guide proposé comme texte ne remplace jamais l’invitation déjà écrite',async()=>{
  const existing={message:invitation};
  const result=await turn('On garde les bougies bleues pour nos amis.',existing,[],{
    reply:'Quelle musique souhaitez-vous mettre ?',ready:false,patch:{message:'Vous avez raison, c’est bien noté : vos amis.'}
  });
  assert.doesNotMatch(printable(result.state),supportInCard);
  assert.match(result.state.message,/amis/i);
});

test('heure, adresse et code postal isolés survivent aux tours suivants et la fête de Noël ne fixe pas une date',async()=>{
  const incoherent={reply:'À quelle heure a lieu le dîner ?',ready:false,patch:{program:'20 h',address:'Lieu inconnu',date:'2027-12-25'}};
  const timed=await turn('17h',{message:invitation},previous('À quelle heure souhaitez-vous inviter vos amis ?'),incoherent);
  assert.match(timed.state.program,/\b17\s*(?:h|:00)/iu);
  assert.doesNotMatch(timed.answer.reply,/quelle heure|quel horaire|préciser l.heure/i);
  const atStreet=await turn('8 rue des Lucioles à Ville-Exemple',timed.state,previous('À quelle adresse ?'),incoherent);
  assert.match(atStreet.state.address,/8\s+rue des Lucioles/i);
  assert.match(atStreet.state.address,/Ville.Exemple/i);
  const withZip=await turn('63123',atStreet.state,previous('Quel est le code postal ?'),incoherent);
  assert.match(withZip.state.address,/8\s+rue des Lucioles/i);
  assert.match(withZip.state.address,/Ville.Exemple/i);
  assert.match(withZip.state.address,/\b63123\b/);
  assert.match(withZip.state.program,/\b17\s*(?:h|:00)/iu);
  assert.ok(!withZip.state.date,'Le jour du rendez-vous reste inconnu.');
  assert.doesNotMatch(withZip.answer.reply,/quel(?:le)? (?:est )?(?:le |votre |l.)?(?:code postal|adresse|heure)/iu);
  const next=await turn('Le dîner sera le 19 décembre 2027',withZip.state,[],{
    reply:'À quelle heure et à quelle adresse aura-t-il lieu ?',ready:false,patch:{date:'2027-12-19'}
  });
  assert.equal(next.state.date,'2027-12-19');
  assert.match(next.state.address,/63123/);
  assert.match(next.state.program,/\b17\s*(?:h|:00)/iu);
  assert.doesNotMatch(next.answer.reply,/quelle heure|quelle adresse|quel horaire|quel code postal/i);
});

test('une nouvelle idée de décor ne change pas les coordonnées et une demande de découverte clôt même sans date',async()=>{
  const existing={message:invitation,program:'17 h',address:'8 rue des Lucioles, 63123 Ville-Exemple'};
  const decorated=await turn('Je tiens aux bougies bleues',existing,[],{
    reply:'Quelle couleur choisiriez-vous pour les bougies ?',ready:false,patch:{story:'Les bougies bleues seront allumées.',program:'20 h',address:'Lieu inconnu'}
  });
  assert.equal(decorated.state.address,existing.address);
  assert.match(decorated.state.program,/17\s*h/u);
  assert.doesNotMatch(decorated.state.program,/20\s*h/u);
  const closed=await turn('C’est tout, je veux découvrir ma carte.',decorated.state,[],{
    reply:'Quelle est la date de cette soirée ?',ready:true,patch:{}
  });
  assert.equal(closed.answer.next,'review');
  assert.doesNotMatch(closed.answer.reply,/\?/);
  assert.ok(!closed.answer.photoOffer);
});

test('refuser la signature puis le dernier détail termine le dialogue sans modifier le texte publié',async()=>{
  const state={message:invitation,date:'2027-12-19',program:'17 h',address:'8 rue des Lucioles, 63123 Ville-Exemple'};
  const wrong={reply:'À quelle heure aura lieu l’invitation ?',ready:false,photoQuestion:'Avez-vous une photo ?',photoSlot:'photo',
    patch:{story:'C’est déjà fait.',signature:'La famille de Noël',program:'20 h'}};
  const refused=await turn('Non',state,previous('Souhaitez-vous signer l’invitation ?'),wrong);
  assert.ok(!refused.state.signature);
  assert.equal(refused.state.message,invitation);
  assert.doesNotMatch(refused.answer.reply,/quelle heure|quelle adresse|sign(?:er|ature)/i);
  const last=await turn('Non',refused.state,previous('Souhaitez-vous changer un mot ou ajouter un dernier détail ?'),wrong);
  assert.equal(last.answer.next,'review');
  assert.doesNotMatch(last.answer.reply,/\?/);
  assert.ok(!last.answer.photoOffer);
  const done=await turn('Cest déjà fait',last.state,previous(last.answer.reply),wrong);
  assert.equal(done.answer.next,'review');
  assert.doesNotMatch(done.answer.reply,/\?/);
  assert.equal(done.state.message,invitation);
  assert.equal(done.state.program,'17 h');
  assert.ok(!done.state.signature);
  assert.doesNotMatch(printable(done.state),supportInCard);
});
