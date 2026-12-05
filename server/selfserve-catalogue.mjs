import {occasionTemplates} from './occasion-designs.mjs';
export const collectionCover=slug=>`/assets/mys-edition-mini-${slug}.webp${slug==='joyeuses-fetes'?'?v=recit-2':''}`;
export const templates = Object.freeze({
  ...occasionTemplates,
  eternite: { name:'Éternité', product:'mariage', amount:990, category:'mariage', image:'/assets/mys-mariage-decor.webp',css:'/assets/mys-eternite.css?v=albums-illustrations-5',
    sample:{ editionSample:'mariage-cafe', title:'Camille & Julien', message:'On s’était donné dix minutes pour un café. Nous voilà, neuf ans plus tard, à vous écrire pour notre mariage.', momentTitles:['Deux cafés serrés','Un ticket de caisse','La suite, avec vous'],
      signature:'Camille et Julien', date:'2027-06-26', location:'Domaine des Tilleuls', photoUrl:'/images/demo-mariage-01.webp', venuePhotoUrl:'/images/demo-mariage-02.webp',
      story:'Camille devait repartir travailler. Julien avait oublié son parapluie. Dehors, il a plu deux heures. On a repris un café, puis un autre. À la fin, le serveur a posé la cafetière entre nous.\nEn faisant les cartons de notre premier appartement, on a retrouvé le ticket de caisse. Six cafés serrés. On l’a encadré dans la cuisine. Si vous êtes déjà venus chez nous, vous l’avez sans doute pris pour une drôle de liste de courses.\nLe jour où nous dirons oui, on aimerait lever les yeux et vous voir. Et promis, cette fois, personne ne regardera l’heure.',
      program:'15 h 30 · La cérémonie — Un premier oui sous les tilleuls.\n17 h 00 · Le cocktail — Un verre dans le jardin, le temps de se retrouver.\n20 h 00 · Le dîner — À table, à la lumière des bougies.\n22 h 30 · La fête — On compte sur vous pour ouvrir la piste.',
      address:'Durtol, Puy-de-Dôme, France', details:'Prévoyez une petite veste pour la soirée dans le jardin. Un parking est prévu à l’entrée du domaine.' } },
  'joyeuses-fetes': { name:'Joyeuses fêtes', product:'anniversaire', amount:990, category:'voeux', image:'/assets/mys-fetes-decor-mobile.webp', css:'/assets/mys-fetes.css?v=20261204-album-noel',
    sample:{
      immersiveEdition:true, festiveMoments:true, artWorld:'reveillon', artLayout:'album', artPace:'conte', artOrder:'souvenirs',
      title:'La sixième branche',
      message:'Cette année, notre étoile a six branches. Sur la dernière, on a écrit vos prénoms. Joyeux Noël, les amis.',
      signature:'Nora et Malo',
      photoUrl:'/assets/mys-fetes-demo-famille.webp', venuePhotoUrl:'/assets/mys-fetes-demo-decor.webp',
      familyHeading:'À une branche près',
      familyStory:'Samedi, Malo a découpé une étoile dans le carton d’une boîte à biscuits. « Tu en as fait six », a remarqué Nora. On aurait pu recommencer. À la place, on a cherché un feutre.',
      decorHeading:'Du côté de la fenêtre',
      decorStory:'Elle est tout en haut du sapin, un peu penchée. On l’a tournée vers la fenêtre pour que vous la repériez en arrivant.',
      elvesNote:'Psst ! Une étoile à six branches ? On vient de recompter deux fois. Ici, à l’atelier, on aimerait bien en avoir une pareille. Si jamais il reste des biscuits dans la boîte, pensez à nous.',
      ending:'Quand vous arriverez, levez les yeux avant de sonner.'
    } }
});
