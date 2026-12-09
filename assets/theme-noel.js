/* Colinéaire — mouvement du thème « Noël » (chargé par theme.js seulement dans ce style) :
   - flocons et petits cadeaux qui tombent (canvas plein écran, ignore la souris, 30 images/s, arrêté onglet caché) ;
   - le Père Noël en traîneau, tiré par deux rennes dont Rudolph, traverse l'écran toutes les 30 s environ en lâchant tout du long des cadeaux et des pages de DS ;
     il fuit la souris (monte, descend, accélère) quand on s'en approche (position pilotée en JavaScript) ;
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
    return { t: 'c', tmp: y != null, dx: 0, x: x != null ? x : Math.random() * larg, y: y != null ? y : -30 - Math.random() * haut * .5, s: 15 + Math.random() * 13, c1: c[0], c2: c[1],
      vy: .8 + Math.random() * .9, ph: Math.random() * 6.28, dr: .012 + Math.random() * .014, rot: (Math.random() - .5) * .6, vr: (Math.random() - .5) * .03 };
  }
  // page de DS de math : feuille blanche qui voltige, avec « DS », une formule et une note en rouge
  var FORMULES = ['x² − 4', 'f ′(x) = 0', 'Σ uₙ', '∫ ln x dx', 'Δ = b² − 4ac', 'P(A ∩ B)', 'lim 1/x', 'u⃗ · v⃗ = 0'];
  function feuille(x, y) {
    return { t: 'd', tmp: true, dx: 0, x: x, y: y, s: 38 + Math.random() * 12, f: FORMULES[(Math.random() * FORMULES.length) | 0], n: (9 + ((Math.random() * 12) | 0)) + '/20',
      vy: .7 + Math.random() * .6, ph: Math.random() * 6.28, dr: .02 + Math.random() * .02, rot: 0, vr: 0 };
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
  function dessinerFeuille(p) {
    var w = p.s, h = w * 1.34;
    g.save(); g.translate(p.x, p.y); g.rotate(Math.sin(p.ph) * .7);
    g.shadowColor = 'rgba(10,25,60,.35)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
    g.fillStyle = '#fff'; g.fillRect(-w / 2, -h / 2, w, h); g.shadowColor = 'transparent';
    g.strokeStyle = '#b9c8de'; g.lineWidth = 1; g.strokeRect(-w / 2, -h / 2, w, h);
    g.strokeStyle = '#dbe6f4'; for (var k = 0; k < 5; k++) { var yy = -h / 2 + w * .62 + k * w * .17; g.beginPath(); g.moveTo(-w / 2 + 3, yy); g.lineTo(w / 2 - 3, yy); g.stroke(); }
    g.fillStyle = '#c0172f'; g.font = '700 ' + (w * .3) + 'px Inter, Arial, sans-serif'; g.textBaseline = 'alphabetic'; g.fillText('DS', -w / 2 + w * .1, -h / 2 + w * .3);
    g.fillStyle = '#14305c'; g.font = 'italic ' + (w * .19) + 'px Georgia, serif'; g.fillText(p.f, -w / 2 + w * .1, -h / 2 + w * .56, w * .8);
    g.fillStyle = '#d1243a'; g.font = 'italic 700 ' + (w * .2) + 'px Georgia, serif'; g.textAlign = 'right'; g.fillText(p.n, w / 2 - w * .08, h / 2 - w * .1); g.textAlign = 'left';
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
  // Père Noël : avance sur toute la largeur, lâche en continu des cadeaux et des pages de DS, et fuit la souris
  var T = null, souris = null, dernierT = 0, delai = 0;
  function bouger(dt) {
    var w = traineau.offsetWidth, h = w * 120 / 420, cx = T.x + w * .55, cy = T.y + h * .5, v0 = Math.max(90, (larg + w * 2) / 22), R = Math.max(150, w * .6), fuit = false;
    if (souris) {
      var dx = cx - souris.x, dy = cy - souris.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < R) {
        fuit = true; var k = 1 - d / R, ux = d > 1 ? dx / d : 0, uy = d > 1 ? dy / d : (Math.random() < .5 ? -1 : 1);
        T.vy += uy * k * 2600 * dt; T.vx += Math.abs(ux) * k * 1600 * dt + 260 * k * dt;
      }
    }
    T.vx += (v0 - T.vx) * 1.2 * dt; T.vx = Math.min(T.vx, v0 * 4.5);
    T.vy += (T.y0 - T.y) * 1.4 * dt; T.vy *= Math.max(0, 1 - 2.6 * dt);
    T.x += T.vx * dt; T.y += T.vy * dt;
    var ymin = 56, ymax = Math.max(ymin + 10, haut - h - 70); if (T.y < ymin) { T.y = ymin; T.vy = Math.max(T.vy, 0); } if (T.y > ymax) { T.y = ymax; T.vy = Math.min(T.vy, 0); }
    traineau.style.transform = 'translate(' + T.x.toFixed(1) + 'px,' + T.y.toFixed(1) + 'px) rotate(' + Math.max(-14, Math.min(14, T.vy * .03)).toFixed(1) + 'deg)';
    traineau.classList.toggle('fuit', fuit);
    // distribution tout au long du trajet : une page de DS ou un cadeau toutes les 0,3 à 0,5 s
    delai -= dt;
    if (delai <= 0 && T.x + w * .3 > 0 && T.x < larg && parts.length < 170) {
      delai = .3 + Math.random() * .2;
      var q = Math.random() < .5 ? feuille(T.x + w * .16, T.y + h * .62) : cadeau(T.x + w * .16, T.y + h * .62);
      q.dx = T.vx * .012 + (Math.random() - .5) * .6; parts.push(q);
    }
    if (T.x > larg + 40) { traineau.style.display = 'none'; T = null; }
  }
  function image(t) {
    id = requestAnimationFrame(image);
    if (T && traineau) { var dt = Math.min(.05, (t - dernierT) / 1000 || .016); dernierT = t; bouger(dt); } else dernierT = t;
    if (t - dernier < 33) return; dernier = t;
    g.clearRect(0, 0, larg, haut);
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.ph += p.dr * 2; p.y += p.vy; p.x += Math.sin(p.ph) * (p.t === 'f' ? .6 : p.t === 'd' ? .3 : .4) + (p.dx || 0); p.rot += p.vr; if (p.dx) p.dx *= .96;
      if (p.y > haut + 40) {
        if (p.tmp) { parts.splice(i, 1); continue; }
        if (p.t === 'f') { p.y = -10; p.x = Math.random() * larg; } else { p.y = -40; p.x = Math.random() * larg; }
      }
      if (p.t === 'f') dessinerFlocon(p); else if (p.t === 'd') dessinerFeuille(p); else dessinerCadeau(p);
    }
  }
  function surSouris(e) { souris = { x: e.clientX, y: e.clientY }; }
  function ailleurs() { souris = null; }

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
    if (calme() || document.hidden || !actif() || !cv || T) return;
    if (!traineau) {
      traineau = document.createElement('div'); traineau.id = 'nl-traineau'; traineau.setAttribute('aria-hidden', 'true');
      traineau.innerHTML = SVG + '<span class="nl-bulle">Oh\u00a0! Oh\u00a0! Oh\u00a0!</span>'; document.body.appendChild(traineau);
    }
    traineau.style.display = 'block';
    var w = traineau.offsetWidth, y0 = Math.max(60, Math.min(haut * .62, haut * (.12 + Math.random() * .3)));
    T = { x: -w - 30, y: y0, y0: y0, vx: Math.max(90, (larg + w * 2) / 22), vy: 0 }; delai = .2; dernierT = performance.now();
    bouger(.016);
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
    if (!ecoute) { document.addEventListener('quiz:juste', pluieCadeaux); addEventListener('pointermove', surSouris, { passive: true }); document.documentElement.addEventListener('mouseleave', ailleurs); ecoute = true; }
    if (!minuterie) { setTimeout(vol, 2500); minuterie = setInterval(vol, 30000); }
  }
  function vis() { cancelAnimationFrame(id); if (!document.hidden && cv) id = requestAnimationFrame(image); }
  function arreter() {
    cancelAnimationFrame(id); removeEventListener('resize', taille); document.removeEventListener('visibilitychange', vis);
    document.removeEventListener('quiz:juste', pluieCadeaux); removeEventListener('pointermove', surSouris); document.documentElement.removeEventListener('mouseleave', ailleurs); ecoute = false; T = null; souris = null;
    if (cv) { cv.remove(); cv = null; g = null; }
    if (traineau) { traineau.remove(); traineau = null; }
    if (minuterie) { clearInterval(minuterie); minuterie = null; }
    parts = [];
    if (voeux) { voeux.remove(); voeux = null; document.removeEventListener('keydown', toucheVoeux); }
  }
  window.__noel = { demarrer: demarrer, arreter: arreter };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
