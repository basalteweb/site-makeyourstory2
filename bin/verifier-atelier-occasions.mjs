import assert from 'node:assert/strict';
import sharp from 'sharp';
const origin='http://127.0.0.1:3000';
const cookies=new Map();
async function request(path,body,studio=false){
  const headers={Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')};
  if(body)headers.Origin=origin;
  if(studio)headers['X-Studio']='1';
  if(typeof body==='string')headers['Content-Type']='application/json';
  const r=await fetch(origin+path,{method:body?'POST':'GET',headers,body,redirect:'manual'});
  for(const entry of r.headers.getSetCookie()){const [k,v]=entry.split(';')[0].split('=');cookies.set(k,v);}
  assert.ok(r.ok||r.status===303,path.split('/').at(-1)+' HTTP '+r.status);
  return r;
}
assert.equal(process.env.APP_MODE,'test');assert.equal(process.env.CHECKOUT_ENABLED,'false');
const home=await (await request('/')).text();
for(const slug of ['eternite','joyeuses-fetes','premiers-jours','confettis','billet-doux','a-table']){
  assert.ok(home.includes('/creer/modeles/'+slug));
  const html=await (await request('/creer/modeles/'+slug)).text();
  assert.ok(html.includes('Personnaliser gratuitement'));
  const r=await request('/creer/brouillons',new URLSearchParams({modele:slug}));
  const draft=r.headers.get('location');
  assert.match(draft,/^\/creer\/brouillons\/[\da-f-]+$/);
  const editor=await (await request(draft)).text();
  assert.ok(editor.includes('data-mys-guide-form'));
  if(slug==='confettis'){
    assert.ok(html.includes('data-birthday-book'));
    await request('/assets/mys-confettis-nuit.webp');
    const original=new URLSearchParams({title:'La fête de Zoé',message:'Vous avez envie d’une fête chaleureuse pour les quarante ans de Zoé.',story:'Zoé fête ses quarante ans à 18 h au jardin avec ses amis.',location:'Le jardin',date:'2027-05-22',revision:editor.match(/name="revision" value="(\d+)"/)[1]});
    const saved=await (await request(draft+'/enregistrer',original,true)).json();
    const proposal=await(await request(draft+'/reecrire',new URLSearchParams({revision:saved.revision}))).text();
    const params=new URLSearchParams();
    for(const field of ['revision','proposition','preuve']){
      const value=proposal.match(new RegExp('name="'+field+'" value="([^"]*)"'))?.[1];
      assert.ok(value);params.set(field,value.replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&amp;','&'));
    }
    const before=await(await request(draft+'/apercu')).text();
    assert.ok(before.includes('Vous avez envie'));
    const accepted=await request(draft+'/accepter-texte',params);
    assert.equal(accepted.status,303);
    const after=await(await request(accepted.headers.get('location'))).text();
    assert.ok(!after.includes('Vous avez envie'));
    assert.ok(after.includes('birthday-scene--rendezvous'));
    assert.ok(after.includes('2027-05-22'));
    console.log('ANNIVERSAIRE_PROPOSITION_ACCEPTEE');
  }
  if(slug==='joyeuses-fetes'){
    assert.ok(html.includes('class="mf-album"'));
    assert.ok(html.includes('id="noel-page-famille"'));
    assert.ok(html.includes('href="#noel-page-dernier-mot"'));
    const response=await(await request(draft+'/conversation',JSON.stringify({step:'family',message:'Nous avons décoré le sapin avec nos enfants Hugo et Lou. Hugo a six ans et Lou a un an.',history:[]}),true)).json();
    assert.ok(response.patch.familyStory);
    assert.doesNotMatch(response.patch.familyStory,/premier Noël/i);
    console.log('NOEL_RECIT_VERIFIE');
  }
  if(slug!=='billet-doux')continue;
  const post=async(path,body)=>(await request(draft+path,JSON.stringify(body),true)).json();
  const opening='Pour mon amour, notre banc bleu près du lac. Je veux lui dire que je choisirais encore de m’asseoir à côté de lui.';
  let turn=await post('/conversation',{step:'opening',message:opening,history:[]});
  if(!turn.patch.message&&!turn.patch.story){
    assert.equal(turn.next,'detail');
    assert.ok(turn.reply);
    turn=await post('/conversation',{step:turn.next,message:'Je veux que tu écrives maintenant ma déclaration à partir de ce banc bleu au bord du lac.',history:[{role:'user',text:opening},{role:'assistant',text:turn.reply}]});
  }
  assert.ok(turn.patch.message||turn.patch.story);
  const save=new FormData();
  save.set('revision',editor.match(/name="revision" value="(\d+)"/)[1]);
  save.set('title','Notre banc');for(const [k,v] of Object.entries(turn.patch))save.set(k,v);
  const artwork=await sharp({create:{width:256,height:256,channels:3,background:'#17479a'}}).png().toBuffer();
  save.set('photo',new Blob([artwork],{type:'image/png'}),'bleu.png');
  const saved=await (await request(draft+'/enregistrer',save,true)).json();
  assert.equal(saved.hasPhoto,true);
  const direction=await post('/direction-photo',{slot:'photo',revision:saved.revision,consent:true});
  assert.ok(direction.caption);assert.ok(['ouverture','chapitre'].includes(direction.placement));
  save.delete('photo');save.set('revision',saved.revision);save.set('photoCaption',direction.caption);save.set('photoPlacement',direction.placement);
  await request(draft+'/enregistrer',save,true);
  const preview=await (await request(draft+'/apercu')).text();
  assert.ok(preview.includes('mys-photo-caption'));assert.ok(preview.includes('oc-billet-doux'));
}
console.log('SIX_MODELES_DIALOGUE_IMAGE_APERCU_VALIDES');
