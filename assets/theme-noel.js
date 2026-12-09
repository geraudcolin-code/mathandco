/* Colinéaire — mouvement du thème « Noël » (chargé par theme.js seulement dans ce style) :
   - flocons et petits cadeaux qui tombent (canvas plein écran, ignore la souris, 30 images/s, arrêté onglet caché) ;
   - le Père Noël en traîneau, tiré par deux rennes dont Rudolph, traverse l'écran toutes les 30 s environ et lâche des cadeaux ;
   - quiz : pluie de cadeaux quand la réponse est juste ;
   - message de bienvenue « Joyeux Noël, bon courage pour le bac blanc » (une fois par visite, pages d'entrée seulement).
   Rien ne bouge si le visiteur a demandé « réduire les animations ». */
(function () {
  if (window.__noel) return;
  var calme = function () { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; };
  var actif = function () { return document.documentElement.classList.contains('noel'); };
  var cv = null, g = null, larg = 0, haut = 0, ratio = 1, id = 0, parts = [], traineau = null, minuterie = null, ecoute = false, dernier = 0;
  var COULEURS = [['#d1243a', '#f3c34a'], ['#1b8a5a', '#ffffff'], ['#2f6fd0', '#f3c34a'], ['#f3c34a', '#d1243a'], ['#8a3fd0', '#ffffff']];

  function flocon(haut0) {
    var gros = Math.random() < .35;
    return { t: 'f', x: Math.random() * larg, y: haut0 ? -10 - Math.random() * 40 : Math.random() * haut, r: gros ? 3.2 + Math.random() * 2.6 : 1 + Math.random() * 1.8,
      vy: (gros ? .5 : .7) + Math.random() * .7, ph: Math.random() * 6.28, dr: .015 + Math.random() * .02, rot: Math.random() * 3.14, vr: (Math.random() - .5) * .03 };
  }
  function cadeau(x, y) {
    var c = COULEURS[(Math.random() * COULEURS.length) | 0];
    return { t: 'c', x: x != null ? x : Math.random() * larg, y: y != null ? y : -30 - Math.random() * haut * .5, s: 15 + Math.random() * 13, c1: c[0], c2: c[1],
      vy: .8 + Math.random() * .9, ph: Math.random() * 6.28, dr: .012 + Math.random() * .014, rot: (Math.random() - .5) * .6, vr: (Math.random() - .5) * .03 };
  }
  function nombre() { return Math.round(Math.min(95, Math.max(32, larg / 16))); }
  function remplir() {
    parts = [];
    for (var i = 0; i < nombre(); i++) parts.push(flocon(false));
    var nb = larg < 560 ? 4 : 8;
    for (var j = 0; j < nb; j++) { var c = cadeau(); c.y = Math.random() * haut; parts.push(c); }
  }
  function taille() {
    larg = innerWidth; haut = innerHeight; ratio = Math.min(devicePixelRatio || 1, 2);
    cv.width = larg * ratio; cv.height = haut * ratio; g.setTransform(ratio, 0, 0, ratio, 0, 0);
    remplir();
  }
  function dessinerFlocon(p) {
    g.save(); g.translate(p.x, p.y);
    if (p.r < 2.4) {
      g.fillStyle = '#fff'; g.strokeStyle = 'rgba(110,150,205,.7)'; g.lineWidth = .8;
      g.beginPath(); g.arc(0, 0, p.r, 0, 6.283); g.fill(); g.stroke();
    } else {
      g.rotate(p.rot); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 1.5; g.lineCap = 'round';
      g.shadowColor = 'rgba(70,120,190,.9)'; g.shadowBlur = 3;
      for (var k = 0; k < 3; k++) { g.rotate(1.047); g.beginPath(); g.moveTo(-p.r * 1.6, 0); g.lineTo(p.r * 1.6, 0); g.moveTo(-p.r * .9, -p.r * .45); g.lineTo(0, 0); g.lineTo(-p.r * .9, p.r * .45); g.stroke(); }
    }
    g.restore();
  }
  function dessinerCadeau(p) {
    var s = p.s, h = s / 2;
    g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
    g.fillStyle = p.c1; g.fillRect(-h, -h * .8, s, s * .8 + h * .2); g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1; g.strokeRect(-h, -h * .8, s, s * .8 + h * .2);
    g.fillStyle = p.c2; g.fillRect(-s * .08, -h * .8, s * .16, s * .8 + h * .2); g.fillRect(-h, -s * .06, s, s * .16);
    g.beginPath(); g.ellipse(-s * .16, -h * .8 - s * .08, s * .17, s * .1, -.5, 0, 6.283); g.ellipse(s * .16, -h * .8 - s * .08, s * .17, s * .1, .5, 0, 6.283); g.fill();
    g.restore();
  }
  function image(t) {
    id = requestAnimationFrame(image);
    if (t - dernier < 33) return; dernier = t;
    g.clearRect(0, 0, larg, haut);
    var tr = traineau && traineau.classList.contains('vol') ? traineau.getBoundingClientRect() : null;
    if (tr && tr.right > 0 && tr.left < larg && Math.random() < .035 && parts.length < 140) parts.push(cadeau(tr.left + tr.width * .3 + Math.random() * 30, tr.top + tr.height * .7));
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.ph += p.dr * 2; p.y += p.vy; p.x += Math.sin(p.ph) * (p.t === 'f' ? .6 : .4); p.rot += p.vr;
      if (p.y > haut + 40) {
        if (parts.length > nombre() + 12 && p.t === 'c' && i >= nombre() + 8) { parts.splice(i, 1); continue; }
        if (p.t === 'f') { p.y = -10; p.x = Math.random() * larg; } else { p.y = -40; p.x = Math.random() * larg; }
      }
      if (p.t === 'f') dessinerFlocon(p); else dessinerCadeau(p);
    }
  }

  var SVG = '<svg viewBox="0 0 420 120" aria-hidden="true" focusable="false">' +
    '<g class="etincelle" fill="#f3c34a"><path d="M18 64l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/></g>' +
    '<g class="etincelle" fill="#fff"><path d="M-6 84l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/></g>' +
    '<g class="etincelle" fill="#f3c34a"><path d="M-30 70l2 4 4 2-4 2-2 4-2-4-4-2 4-2z"/></g>' +
    '<g class="etincelle" fill="#ffd9e0"><path d="M-48 92l2 4 4 2-4 2-2 4-2-4-4-2 4-2z"/></g>' +
    // rênes
    '<path d="M168 66 Q205 60 244 64 M168 70 Q205 70 290 66" stroke="#f3c34a" stroke-width="1.6" fill="none"/>' +
    // renne arrière
    '<g transform="translate(205 0)"><g fill="#5b3a29">' +
    '<ellipse cx="22" cy="64" rx="25" ry="11"/><path d="M40 58 Q52 44 56 40 L64 44 Q58 56 48 66Z"/><circle cx="62" cy="40" r="8.5"/>' +
    '<path d="M2 60 l-8 6 l4 2 l8 -3z"/>' +
    '<rect class="patte-a" x="8" y="70" width="4.5" height="26" rx="2"/><rect class="patte-b" x="18" y="70" width="4.5" height="26" rx="2"/>' +
    '<rect class="patte-b" x="34" y="70" width="4.5" height="26" rx="2"/><rect class="patte-a" x="44" y="70" width="4.5" height="26" rx="2"/></g>' +
    '<path d="M60 33 L56 18 L50 12 M56 18 L62 10 M63 32 L68 16 L75 10 M68 16 L66 8" stroke="#7a5238" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
    '<circle cx="66" cy="38" r="1.7" fill="#fff"/><circle cx="68" cy="43" r="3" fill="#2a1a12"/></g>' +
    // renne de tête (Rudolph)
    '<g transform="translate(285 -2)"><g fill="#6b452f">' +
    '<ellipse cx="22" cy="64" rx="25" ry="11"/><path d="M40 58 Q52 44 56 40 L64 44 Q58 56 48 66Z"/><circle cx="62" cy="40" r="8.5"/>' +
    '<path d="M2 60 l-8 6 l4 2 l8 -3z"/>' +
    '<rect class="patte-b" x="8" y="70" width="4.5" height="26" rx="2"/><rect class="patte-a" x="18" y="70" width="4.5" height="26" rx="2"/>' +
    '<rect class="patte-a" x="34" y="70" width="4.5" height="26" rx="2"/><rect class="patte-b" x="44" y="70" width="4.5" height="26" rx="2"/></g>' +
    '<path d="M60 33 L56 18 L50 12 M56 18 L62 10 M63 32 L68 16 L75 10 M68 16 L66 8" stroke="#8a6040" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
    '<circle cx="66" cy="38" r="1.7" fill="#fff"/><circle cx="69" cy="43" r="4" fill="#ff2b3d"/><circle cx="69" cy="43" r="9" fill="#ff2b3d" opacity=".25"/></g>' +
    // traîneau
    '<path d="M4 108 H150 Q170 108 168 88" stroke="#f3c34a" stroke-width="4.5" fill="none" stroke-linecap="round"/>' +
    '<path d="M52 100 V108 M122 100 V108" stroke="#f3c34a" stroke-width="3.5"/>' +
    '<path d="M14 62 Q16 98 52 100 H140 Q164 98 166 66 Q154 72 140 74 H36 Q24 72 14 62Z" fill="#c0172f" stroke="#f3c34a" stroke-width="2.4"/>' +
    '<path d="M24 80 H156" stroke="#f3c34a" stroke-width="2" opacity=".8"/>' +
    // sac de cadeaux
    '<path d="M18 66 Q6 40 34 36 Q58 36 52 66Z" fill="#8a5a2b"/><path d="M26 40 Q36 30 46 38" stroke="#5a3a18" stroke-width="3" fill="none"/>' +
    '<rect x="32" y="26" width="14" height="14" fill="#2f6fd0"/><path d="M39 26 V40 M32 33 H46" stroke="#f3c34a" stroke-width="2.4"/>' +
    // Père Noël
    '<path d="M88 76 Q86 52 106 50 Q128 52 126 76Z" fill="#d1243a"/><rect x="86" y="68" width="42" height="5" fill="#fff" opacity=".95"/>' +
    '<circle cx="107" cy="38" r="10.5" fill="#f6d2b0"/>' +
    '<path d="M95 40 Q96 58 107 58 Q118 58 119 40 Q113 47 107 47 Q101 47 95 40Z" fill="#fff"/>' +
    '<path d="M95 34 Q99 8 123 26 L122 34 Z" fill="#d1243a"/><rect x="94" y="31" width="30" height="6" rx="3" fill="#fff"/><circle cx="125" cy="26" r="5" fill="#fff"/>' +
    '<circle cx="111" cy="38" r="1.5" fill="#1a1a1a"/><circle cx="114" cy="42" r="2" fill="#e88b8b"/>' +
    '<path d="M120 58 Q142 54 158 62" stroke="#d1243a" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="160" cy="62" r="4.5" fill="#fff"/>' +
    '</svg>';

  function vol() {
    if (calme() || document.hidden || !actif()) return;
    if (!traineau) { traineau = document.createElement('div'); traineau.id = 'nl-traineau'; traineau.setAttribute('aria-hidden', 'true'); traineau.innerHTML = SVG; document.body.appendChild(traineau); }
    traineau.style.top = (8 + Math.random() * 14).toFixed(1) + 'vh';
    traineau.classList.remove('vol'); void traineau.offsetWidth; traineau.classList.add('vol');
  }
  function pluieCadeaux() { if (!actif() || !cv) return; for (var i = 0; i < 12; i++) parts.push(cadeau(Math.random() * larg, -20 - Math.random() * 160)); }

  // message de bienvenue (une fois par visite, seulement sur les pages d'entrée : accueil, espace élèves, accès libre, professeur)
  var voeux = null, retour = null;
  function fermerVoeux() {
    if (!voeux) return; document.removeEventListener('keydown', toucheVoeux);
    var v = voeux; voeux = null; v.classList.add('ferme'); setTimeout(function () { v.remove(); }, 260);
    if (retour && retour.focus) { try { retour.focus(); } catch (e) {} }
  }
  function toucheVoeux(e) { if (e.key === 'Escape') fermerVoeux(); }
  function bienvenue() {
    if (voeux || !actif() || !document.querySelector('.hero, .porte, .biblio-tete')) return;
    try { if (sessionStorage.getItem('nl-voeux') === '1') return; sessionStorage.setItem('nl-voeux', '1'); } catch (e) {}
    retour = document.activeElement;
    voeux = document.createElement('div'); voeux.id = 'nl-voeux'; voeux.setAttribute('role', 'dialog'); voeux.setAttribute('aria-modal', 'true'); voeux.setAttribute('aria-labelledby', 'nl-voeux-titre');
    voeux.innerHTML = '<div class="nl-voeux-carte"><div class="nl-voeux-etoile" aria-hidden="true">\u2605</div>' +
      '<p class="nl-voeux-petit">Bienvenue sur Colinéaire</p>' +
      '<h2 id="nl-voeux-titre">Joyeux Noël\u00a0!</h2>' +
      '<p class="nl-voeux-texte">M. Colin vous souhaite de belles fêtes de fin d\u2019année, et <strong>bon courage pour le bac blanc</strong>\u00a0!</p>' +
      '<button type="button" class="bouton">Merci, bonnes fêtes\u00a0!</button></div>';
    voeux.addEventListener('click', function (e) { if (e.target === voeux || e.target.tagName === 'BUTTON') fermerVoeux(); });
    document.addEventListener('keydown', toucheVoeux);
    document.body.appendChild(voeux);
    var b = voeux.querySelector('button'); if (b) b.focus({ preventScroll: true });
  }

  function demarrer() {
    bienvenue();
    if (calme()) return;
    if (!cv) {
      cv = document.createElement('canvas'); cv.id = 'nl-neige'; cv.setAttribute('aria-hidden', 'true'); document.body.appendChild(cv);
      g = cv.getContext('2d'); taille(); addEventListener('resize', taille);
      id = requestAnimationFrame(image); document.addEventListener('visibilitychange', vis);
    }
    if (!ecoute) { document.addEventListener('quiz:juste', pluieCadeaux); ecoute = true; }
    if (!minuterie) { setTimeout(vol, 2500); minuterie = setInterval(vol, 30000); }
  }
  function vis() { cancelAnimationFrame(id); if (!document.hidden && cv) id = requestAnimationFrame(image); }
  function arreter() {
    cancelAnimationFrame(id); removeEventListener('resize', taille); document.removeEventListener('visibilitychange', vis);
    document.removeEventListener('quiz:juste', pluieCadeaux); ecoute = false;
    if (cv) { cv.remove(); cv = null; g = null; }
    if (traineau) { traineau.remove(); traineau = null; }
    if (minuterie) { clearInterval(minuterie); minuterie = null; }
    parts = [];
    if (voeux) { voeux.remove(); voeux = null; document.removeEventListener('keydown', toucheVoeux); }
  }
  window.__noel = { demarrer: demarrer, arreter: arreter };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
