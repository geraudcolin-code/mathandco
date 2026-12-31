/* Bandeau « 2027 » de la page d'accueil. Avant le 1er janvier 2027, 00 h 00 (Paris) : compte à rebours.
   Ensuite : « Bonne année 2027 ! » et la bande-annonce, dès que assets/bande-annonce-2027.json est en ligne
   ({"video": identifiant YouTube}, avec l'image assets/bande-annonce-2027.jpg). L'heure vient du serveur.
   Rien n'est demandé à YouTube tant que le visiteur n'a pas touché « Lecture ».
   Pour retirer : supprimer le bloc <section id="annee-2027"> d'index.html, ce fichier et les deux fichiers bande-annonce. */
(function () {
  var bloc = document.getElementById('annee-2027');
  if (!bloc) return;
  var MINUIT = Date.UTC(2026, 11, 31, 23, 0, 0);
  var titre = bloc.querySelector('h2'), texte = bloc.querySelector('p'),
      rebours = bloc.querySelector('.rebours'), ecran = bloc.querySelector('.ecran');
  var ecart = 0, fini = false, demande = false, prochaine = 0;

  function deux(n) { return (n < 10 ? '0' : '') + n; }

  function montrer(video) {
    fini = true;
    var bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.setAttribute('aria-label', 'Lancer la bande-annonce');
    bouton.innerHTML = '<img src="assets/bande-annonce-2027.jpg" alt="Le lancement 2027" width="1280" height="672">' +
                       '<span class="lecture" aria-hidden="true"></span>';
    bouton.addEventListener('click', function () {
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + video + '?autoplay=1&rel=0&playsinline=1';
      f.title = 'Bande-annonce Colinéaire 2027';
      f.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
      f.allowFullscreen = true;
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      bouton.replaceWith(f);
    });
    ecran.appendChild(bouton);
    ecran.hidden = false;
    texte.hidden = true;
  }

  function chercher() {
    if (fini || demande || Date.now() < prochaine) return;
    demande = true;
    fetch('assets/bande-annonce-2027.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (!fini && d && /^[\w-]{11}$/.test(d.video)) montrer(d.video); })
      .catch(function () {})
      .then(function () { demande = false; prochaine = Date.now() + 10000; });
  }

  function voir() {
    var reste = Math.ceil((MINUIT - (Date.now() + ecart)) / 1000);
    bloc.hidden = false;
    if (reste > 0) {
      var j = Math.floor(reste / 86400), h = Math.floor(reste / 3600) % 24, m = Math.floor(reste / 60) % 60, s = reste % 60;
      var cases = (j ? [[j, j > 1 ? 'jours' : 'jour']] : []).concat([[deux(h), 'h'], [deux(m), 'min'], [deux(s), 's']]);
      rebours.innerHTML = cases.map(function (c) { return '<span><b>' + c[0] + '</b>' + c[1] + '</span>'; }).join('');
      rebours.hidden = false;
      return;
    }
    rebours.hidden = true;
    titre.textContent = 'Bonne année 2027 !';
    if (!fini) texte.textContent = 'La bande-annonce arrive dans un instant…';
    chercher();
  }

  voir();
  setInterval(voir, 1000);
  fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }).then(function (r) {
    var d = Date.parse(r.headers.get('date'));
    if (d) { ecart = d - Date.now(); voir(); }
  }).catch(function () {});
  document.addEventListener('visibilitychange', voir);
})();
