import {occasionTemplates} from './occasion-designs.mjs';
export const templates = Object.freeze({
  ...occasionTemplates,
  eternite: { name:'Éternité', product:'mariage', amount:990, category:'mariage', css:'/assets/mys-eternite.css',
    sample:{ title:'Camille & Julien', message:'Nous serions heureux de vous retrouver pour célébrer notre mariage, entourés de ceux qui comptent le plus pour nous.',
      signature:'Camille et Julien', date:'2027-06-26', location:'Domaine des Tilleuls', photoUrl:'/images/demo-mariage-01.webp', venuePhotoUrl:'/images/demo-mariage-02.webp',
      story:'Tout a commencé par un café qui devait durer dix minutes. Il y a eu des voyages, des matins ordinaires devenus précieux, et un jour cette évidence : nous voulions écrire la suite ensemble.',
      program:'15 h 30 · La cérémonie — Un premier oui sous les tilleuls.\n17 h 00 · Le cocktail — Un verre dans le jardin, le temps de se retrouver.\n20 h 00 · Le dîner — À table, à la lumière des bougies.\n22 h 30 · La fête — On compte sur vous pour ouvrir la piste.',
      address:'Durtol, Puy-de-Dôme, France', details:'Prévoyez une petite veste pour la soirée dans le jardin. Un parking est prévu à l’entrée du domaine.' } },
  'joyeuses-fetes': { name:'Joyeuses fêtes', product:'anniversaire', amount:990, category:'voeux', css:'/assets/mys-fetes.css?v=20261204-direction-noel',
    sample:{ title:'Joyeuses fêtes', message:'Que cette fin d’année soit pleine de douceur, de lumière et de beaux moments ensemble.', signature:'La famille Martin', photoUrl:'/assets/mys-fetes-demo-famille.webp', venuePhotoUrl:'/assets/mys-fetes-demo-decor.webp',
      familyHeading:'Notre Noël en famille', familyStory:'Le meilleur de cette année ? Les dimanches où rien n’était prévu, sauf être ensemble. On avait envie de vous en partager un petit morceau.',
      decorStory:'Comme chaque année, la première guirlande était emmêlée. Et comme chaque année, personne n’avait envie d’être ailleurs.',
      elvesNote:'On a voulu aider à décorer le sapin. Résultat : une étoile de travers et des paillettes dans toutes nos bottes ! On compte sur vous pour garder le secret.',
      santaNote:'Depuis mon atelier, je vous envoie un peu de la lumière du pôle Nord. Ce soir, prenez le temps de rire ensemble, de faire un vœu et de regarder la maison briller. Ce sont ces moments-là qui font la magie de Noël.' } }
});
