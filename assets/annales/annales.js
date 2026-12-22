/* Annales (accès libre) : un catalogue par bloc [data-annales] — Terminale (window.ANNALES, bac de spécialité) et Première
   (data-annales="ANNALES_1ERE", épreuve anticipée), TeSciA (data-annales="TESCIA", onglet Terminale). Deux entrées dans chaque catalogue.
   « Par date » : les sujets du plus récent au plus ancien, chacun avec son sujet complet et ses exercices.
   « Par thème » : un chapitre choisi -> tous les exercices qui l'utilisent, du plus récent au plus ancien.
   Attribut data-annales-blocs (Terminale, M. Colin, 22 déc. 2026) : on entre d'abord sur des blocs « Par date », « Par épreuve »
   (centre d'examen du bac, ou épreuve du TeSciA) et « Par chapitre / thème » ; le bouton ‹ revient à ces blocs, puis à l'onglet. */
(function () {
  Array.prototype.forEach.call(document.querySelectorAll('[data-annales]'), function (hote) {
  var D = window[hote.getAttribute('data-annales') || 'ANNALES']; if (!D) return;
  var THEME = {}; D.themes.forEach(function (t) { THEME[t.id] = t; });
  var MOIS = { janvier:1, 'février':2, mars:3, avril:4, mai:5, juin:6, juillet:7, 'août':8, septembre:9, octobre:10, novembre:11, 'décembre':12 };
  function cle(s) { var p = s.date.split(' '); return s.annee * 10000 + (MOIS[p[1]] || 0) * 100 + (parseInt(p[0], 10) || 0) + s.jour / 10; }
  var tous = D.sujets.slice().sort(function (a, b) { return cle(b) - cle(a); });
  var voirTout = false;      /* par défaut : seulement les sujets qui ont au moins une correction */
  function fait(s) { return s.exercices.some(function (x) { return x.page; }); }
  var sujets = tous;
  function filtre() { sujets = voirTout ? tous : tous.filter(fait); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function nomSujet(s) { return D.sansJour ? s.lieu : s.lieu + ' · Jour ' + s.jour; }
  /* l'exercice s'ouvre dans la page « Sujet complet », sur son onglet : boutons Énoncé PDF, Sujet PDF, Corrigé PDF */
  function lien(page, sujet, n) { return page === 'exemple' ? '#' : (sujet.complet ? sujet.complet + '#ex' + n : page); }

  function pastilles(ids, sauf) {
    var w = el('span', 'an-pastilles' + (D.motTheme ? ' an-de-themes' : ''));
    ids.forEach(function (id) {
      if (!THEME[id]) return;
      var b = el('button', 'an-pastille' + (id === sauf ? ' ici' : ''), THEME[id].titre); b.type = 'button';
      b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); vue('theme', id); });
      w.appendChild(b);
    });
    return w;
  }
  function ligneExo(s, x, mode, themeCourant) {
    var dispo = !!x.page;
    var a = el(dispo ? 'a' : 'div', 'an-exo' + (dispo ? '' : ' an-bientot'));
    if (dispo) a.href = lien(x.page, s, x.n);
    var tete = el('span', 'an-exo-tete');
    tete.appendChild(el('span', 'an-exo-n', x.n === 0 ? x.label : 'Exercice ' + (x.label || x.n)));
    if (x.pts) tete.appendChild(el('span', 'an-exo-pts', x.pts + ' pts'));
    if (mode === 'theme') tete.appendChild(el('span', 'an-exo-src', nomSujet(s) + (s.date ? ' · ' + s.date : '')));
    a.appendChild(tete);
    a.appendChild(el('span', 'an-exo-titre', x.titre));
    if (mode !== 'date') a.appendChild(pastilles(x.themes, themeCourant));   /* par date : seulement le nom de l'exercice */
    a.appendChild(el('span', 'an-exo-etat', dispo ? 'Correction animée ›' : 'Bientôt'));
    return a;
  }

  var corps = el('div', 'an-corps');
  var BLOCS = hote.hasAttribute('data-annales-blocs');
  var retour = BLOCS ? hote.closest('.libre-contenu').querySelector('[data-retour]') : null;
  var titreBloc = BLOCS ? hote.closest('.libre-contenu').querySelector('.libre-titre').textContent : '';
  function centre(s) { return s.lieu.replace(/ \(.*\)$/, ''); }      /* « Métropole (septembre) » est rangé avec « Métropole » */
  function carte(s) {
    var c = el('article', 'an-sujet');
    var t = el('header', 'an-sujet-tete');
    var tt = el('div'); tt.appendChild(el('h4', 'an-sujet-nom', nomSujet(s))); tt.appendChild(el('p', 'an-sujet-date', s.date));
    t.appendChild(tt);
    var faits = s.exercices.filter(function (x) { return x.page; }).length, tous = faits === s.exercices.length;
    var b = el(tous ? 'a' : 'span', 'an-complet' + (tous ? '' : ' an-bientot'), tous ? 'Sujet complet ›' : faits + ' / ' + s.exercices.length + ' corrigés');
    if (tous) b.href = s.complet || '#';
    t.appendChild(b); c.appendChild(t);
    s.exercices.forEach(function (x) { c.appendChild(ligneExo(s, x, 'date')); });
    return c;
  }
  function tuiles() {
    corps.innerHTML = '';
    var g = el('div', 'ch-tuiles');
    [['date', 'Par date', 'Les sujets, du plus récent au plus ancien'],
     ['epreuve', 'Par épreuve', D.motTheme ? 'Les sujets, rangés par épreuve' : 'Les sujets, rangés par centre d’examen'],
     ['theme', D.nomTheme || 'Par chapitre', 'Les exercices, rangés par ' + (D.motTheme || 'chapitre')]].forEach(function (d) {
      var b = el('button', 'ch-tuile'); b.type = 'button';
      b.appendChild(el('span', 'ch-tuile-titre', d[1]));
      var p = el('span', 'ch-tuile-pied'); p.appendChild(el('span', 'ch-tuile-compte', d[2])); p.appendChild(el('span', 'ch-tuile-fleche', '›'));
      b.appendChild(p);
      b.addEventListener('click', function () { vue(d[0], null); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      g.appendChild(b);
    });
    corps.appendChild(g);
  }
  function parEpreuve(nom) {
    corps.innerHTML = '';
    var compte = {}, noms = [];
    sujets.forEach(function (s) { var c = centre(s); if (!compte[c]) { compte[c] = 0; noms.push(c); } compte[c]++; });
    noms.sort(function (a, b) { return compte[b] - compte[a] || a.localeCompare(b, 'fr'); });
    var choix = el('div', 'an-themes');
    noms.forEach(function (c) {
      var b = el('button', 'an-theme' + (c === nom ? ' actif' : '')); b.type = 'button';
      b.setAttribute('aria-pressed', c === nom ? 'true' : 'false');
      b.appendChild(el('span', 'an-theme-titre', c)); b.appendChild(el('span', 'an-theme-n', String(compte[c])));
      b.addEventListener('click', function () { vue('epreuve', c); });
      choix.appendChild(b);
    });
    corps.appendChild(choix);
    if (!nom || !compte[nom]) { corps.appendChild(el('p', 'an-aide', D.motTheme ? 'Choisis une épreuve : tous ses sujets s’affichent, du plus récent au plus ancien.' : 'Choisis un centre d’examen : tous ses sujets s’affichent, du plus récent au plus ancien.')); return; }
    corps.appendChild(el('h3', 'an-annee', nom));
    var g = el('div', 'an-grille');
    sujets.forEach(function (s) { if (centre(s) === nom) g.appendChild(carte(s)); });
    corps.appendChild(g);
  }
  function parDate() {
    corps.innerHTML = '';
    if (!sujets.length) corps.appendChild(el('p', 'an-aide', 'Les premières corrections arrivent bientôt.'));
    var annee = null, grille;
    sujets.forEach(function (s) {
      var groupe = s.zero ? 'Sujets zéro' : 'Session ' + s.annee;
      if (groupe !== annee) {
        annee = groupe;
        corps.appendChild(el('h3', 'an-annee', groupe));
        grille = el('div', 'an-grille'); corps.appendChild(grille);
      }
      grille.appendChild(carte(s));
    });
  }
  function parTheme(id) {
    corps.innerHTML = '';
    var compte = {};
    sujets.forEach(function (s) { s.exercices.forEach(function (x) { if (!voirTout && !x.page) return; x.themes.forEach(function (t) { compte[t] = (compte[t] || 0) + 1; }); }); });
    var choix = el('div', 'an-themes');
    D.themes.forEach(function (t) {
      var b = el('button', 'an-theme' + (t.id === id ? ' actif' : '')); b.type = 'button';
      b.setAttribute('aria-pressed', t.id === id ? 'true' : 'false');
      b.appendChild(el('span', 'an-theme-titre', t.titre));
      b.appendChild(el('span', 'an-theme-n', String(compte[t.id] || 0)));
      if (!compte[t.id]) b.disabled = true;
      b.addEventListener('click', function () { vue('theme', t.id); });
      choix.appendChild(b);
    });
    corps.appendChild(choix);
    if (!id) { corps.appendChild(el('p', 'an-aide', D.motTheme ? 'Choisis un thème : tous les exercices ' + D.quoi + ' qui l’utilisent s’affichent, des plus récents aux plus anciens. Sous chaque exercice, tous ses thèmes.' : 'Choisis un chapitre : tous les exercices ' + (D.sansJour ? 'd’épreuve anticipée' : 'de bac') + ' qui l’utilisent s’affichent, des plus récents aux plus anciens. Sous chaque exercice, tous les chapitres dont il a besoin : vérifie que tu les as tous vus avant de t’y lancer.')); return; }
    corps.appendChild(el('h3', 'an-annee', THEME[id].titre));
    var g = el('div', 'an-liste');
    sujets.forEach(function (s) { s.exercices.forEach(function (x) { if ((voirTout || x.page) && x.themes.indexOf(id) >= 0) g.appendChild(ligneExo(s, x, 'theme', id)); }); });
    corps.appendChild(g);
  }

  var seg = el('div', 'segments an-vues'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Ranger les annales');
  var bDate = el('button', null, D.nomDate || 'Par date'), bEpr = el('button', null, 'Par épreuve'), bTheme = el('button', null, D.nomTheme || 'Par chapitre');
  (BLOCS ? [bDate, bEpr, bTheme] : [bDate, bTheme]).forEach(function (b) { b.type = 'button'; seg.appendChild(b); });
  var courant = { v: 'date', t: null };
  function vue(v, t) {
    courant.v = v; if (t !== undefined) courant.t = t;
    bDate.setAttribute('aria-pressed', v === 'date'); bEpr.setAttribute('aria-pressed', v === 'epreuve'); bTheme.setAttribute('aria-pressed', v === 'theme');
    filtre();
    seg.hidden = v === 'blocs'; if (opt) opt.hidden = v === 'blocs';
    if (retour) retour.innerHTML = '<span>‹</span> ' + (v === 'blocs' ? 'Terminale' : titreBloc);
    if (v === 'blocs') tuiles(); else if (v === 'date') parDate(); else if (v === 'epreuve') parEpreuve(courant.t); else parTheme(courant.t);
    if (t) hote.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  bDate.addEventListener('click', function () { vue('date'); });
  bEpr.addEventListener('click', function () { vue('epreuve', null); });
  bTheme.addEventListener('click', function () { vue('theme', null); });
  if (retour) retour.addEventListener('click', function (e) {      /* dans une liste : revenir aux blocs, pas à l'onglet */
    if (courant.v !== 'blocs') { e.stopPropagation(); vue('blocs', null); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
  if (D.maquette) hote.appendChild(el('p', 'an-maquette', 'Maquette : sujets et chapitres fictifs, pour juger la présentation.'));
  var aVenir = tous.length - tous.filter(fait).length;
  var opt = el('label', 'an-option');
  var cb = el('input'); cb.type = 'checkbox';
  cb.addEventListener('change', function () { voirTout = cb.checked; vue(courant.v); });
  opt.appendChild(cb); opt.appendChild(document.createTextNode(' Afficher aussi les sujets pas encore corrigés (' + aVenir + ')'));
  hote.appendChild(seg); if (aVenir) hote.appendChild(opt); hote.appendChild(corps);
  if (D.mention) hote.appendChild(el('p', 'an-aide', D.mention));   /* TeSciA : corrigés personnels, non officiels */
  vue(BLOCS ? 'blocs' : 'date');
  /* les deux tuiles de l'onglet ouvrent le même catalogue, chacune dans sa présentation */
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-annales-vue]');
    if (t && document.getElementById(t.dataset.ouvre) === hote.closest('.libre-contenu')) vue(t.dataset.annalesVue, t.dataset.annalesVue === 'date' ? undefined : null);
  });
  });
})();
