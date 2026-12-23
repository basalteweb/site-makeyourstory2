(() => {
  const token=location.hash.slice(1);
  history.replaceState(null,'',location.pathname);
  const input=document.querySelector('[data-film-token]');
  if(input && /^[a-zA-Z0-9_-]{43}$/.test(token)){
    input.value=token;
    input.form.querySelector('button').disabled=false;
  } else {
    document.querySelector('[data-film-status]').textContent='Ouvrez le lien complet reçu par e-mail pour télécharger votre film.';
  }
})();
