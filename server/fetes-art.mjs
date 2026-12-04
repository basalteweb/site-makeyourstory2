export const artOptions=Object.freeze({
  artWorld:['reveillon','lumieres','atelier'],
  artLayout:['illustration','photo','album'],
  artPace:['intime','conte'],
  artOrder:['souvenirs','lumieres','courrier']
});
export const artFields=Object.keys(artOptions);
export function cleanArt(raw={}){
  return Object.fromEntries(artFields.filter(key=>artOptions[key].includes(raw?.[key])).map(key=>[key,raw[key]]));
}
export function artDirection(raw, current={}, media={}){
  const copy=[current.title,current.message,current.familyHeading,current.familyStory,current.decorHeading,current.decorStory].join(' ');
  const world=media.letter?'atelier':/\b(?:lumi[eè]res|place|ville|guirlandes|illuminations?|nuit|[eé]toiles|marche de no[eë]l)\b/i.test(copy)?'lumieres':'reveillon';
  const fallback={artWorld:world,artLayout:media.photo?'photo':'illustration',artPace:media.letter?'conte':'intime',artOrder:'souvenirs'};
  const art={...fallback,...cleanArt(raw)};
  if(!media.photo)art.artLayout='illustration';
  else if(art.artLayout==='illustration')art.artLayout='album';
  if(art.artOrder==='courrier'&&!media.letter||art.artOrder==='lumieres'&&!media.secondChapter)art.artOrder='souvenirs';
  return art;
}
