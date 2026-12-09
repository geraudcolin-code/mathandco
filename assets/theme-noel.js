/* Colinéaire — mouvement du thème « Noël » (chargé par theme.js seulement dans ce style) :
   - flocons et petits cadeaux qui tombent (canvas plein écran, ignore la souris, 30 images/s, arrêté onglet caché) ;
   - le Père Noël en traîneau (deux rennes, dont Rudolph) vole partout sur le site : allers-retours d'un bord à l'autre, ronds complets, il lâche
     en continu des cadeaux et des pages de DS, fuit la souris quand on s'en approche, et commente ce qu'il survole (exercice : « j'adore ce chapitre »,
     contrôle : « ça, c'est donné », quiz, DM, annales, classes… : tableau REGLES) ; position et cap pilotés en JavaScript ;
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
  function nombre() { return Math.round(Math.min(66, Math.max(22, larg / 23))); }
  function remplir() {
    parts = [];
    for (var i = 0; i < nombre(); i++) parts.push(flocon(false));
    var nb = larg < 560 ? 3 : 6;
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
  // ---------- Père Noël : il vole partout sur le site, fait des ronds et des allers-retours, fuit la souris et commente ce qu'il survole ----------
  // Position / cap pilotés en JavaScript (direction qui tourne vers une cible tirée au hasard, de part et d'autre de l'écran ; de temps en temps un ou deux ronds complets).
  var T = null, souris = null, dernierT = 0, delai = 0, bulle = null, bulleFin = 0, derniereBulle = 0, derniereCible = null, verif = 0, minuterieRond = 0;
  var FUITE = ['Oh ! Oh ! Oh !', 'Hé ! Pas touche !', 'Rattrape-moi !', 'Houlà, je file !'];
  var REGLES = [
    [/interro|controle|evaluation|\bds\b|devoir surveille|\btest\b/, 'Ça, c’est donné !'],
    [/bac blanc|epreuve anticipee/, 'Bon courage pour le bac blanc !'],
    [/annale|\bbac\b/, 'Les annales : le meilleur entraînement !'],
    [/\bdm\b|devoir maison/, 'Un devoir maison ? Un vrai cadeau !'],
    [/quiz|automatisme|acces libre/, 'Un quiz ! Allez, on s’entraîne !'],
    [/exercice|chapitre/, 'Oh oh oh ! J’adore ce chapitre !'],
    [/poly|cours/, 'Le cours d’abord, c’est la base !'],
    [/terminale/, 'Terminale ! Courage, le bac approche !'],
    [/premiere/, 'Première : on accélère !'],
    [/seconde/, 'Seconde : l’aventure commence !'],
    [/espace eleves/, 'Entrez, entrez, c’est Noël !'],
    [/colin/, 'Joyeux Noël de la part de M. Colin !'],
    [/style|classique|cyberpunk|pamplemousse|noel/, 'Alors, le style Noël vous plaît ?'],
    [/classe/, 'Choisissez votre classe !']
  ];
  // quiz : jamais la réponse, seulement des conseils généraux
  var CONSEILS = ['Prenez le temps de bien lire la question\u00a0!', 'Un brouillon, ça aide\u00a0!', 'Vérifiez vos signes avant de valider\u00a0!',
    'Relisez votre réponse avant de valider\u00a0!', 'Respirez\u00a0: vous en savez plus que vous ne le croyez\u00a0!', 'Un quiz\u00a0! Allez, on s\u2019entraîne\u00a0!'];
  var CIBLES = 'a, button, .fiche, .ch-tuile, .classe, .accueil-carte, .quiz-carte, .tuile, .bouton, h1, h2, h3, .logo, .dossier-tete, .theme-bascule';
  function sansAccent(t) { return (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function dire(texte, duree) {
    if (!bulle) { bulle = document.createElement('div'); bulle.id = 'nl-bulle'; bulle.setAttribute('aria-hidden', 'true'); document.body.appendChild(bulle); }
    bulle.textContent = texte; bulle.classList.add('on'); bulleFin = performance.now() + duree; derniereBulle = performance.now();
  }
  function commenter(w, h) {
    // ce qui se trouve sous le traîneau (le traîneau ignore la souris : elementFromPoint voit la page)
    var pts = [.3, .55, .8], el = null;
    for (var i = 0; i < pts.length && !el; i++) {
      var e = document.elementFromPoint(Math.max(1, Math.min(larg - 1, T.x + w * pts[i])), Math.max(1, Math.min(haut - 1, T.y + h * .6)));
      el = e && e.closest ? e.closest(CIBLES) : null;
    }
    if (!el || el === derniereCible) return;
    if (el.closest('[class*="quiz"], math-field')) { derniereCible = el; dire(CONSEILS[(Math.random() * CONSEILS.length) | 0], 3200); return; }
    var txt = sansAccent((el.innerText || '').slice(0, 220) + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.dataset ? (el.dataset.cherche || '') : ''));
    for (var k = 0; k < REGLES.length; k++) if (REGLES[k][0].test(txt)) { derniereCible = el; dire(REGLES[k][1], 3200); return; }
    derniereCible = el;
  }
  function borne(w, h) { return { x0: w / 2 + 8, x1: Math.max(w / 2 + 9, larg - w / 2 - 8), y0: h / 2 + 64, y1: Math.max(h / 2 + 65, haut - h / 2 - 24) }; }
  function nouvelleCible(w, h) {
    var B = borne(w, h), gauche = T.cx < larg / 2;           // allers-retours : on alterne la moitié de l'écran visée
    var xa = gauche ? B.x0 + (B.x1 - B.x0) * .6 : B.x0, xb = gauche ? B.x1 : B.x0 + (B.x1 - B.x0) * .4;
    T.tx = xa + Math.random() * Math.max(1, xb - xa); T.ty = B.y0 + Math.random() * (B.y1 - B.y0);
  }
  function rond(w, h) {                                   // un ou deux ronds complets, tangents à la trajectoire (aucun saut)
    var B = borne(w, h), v = T.v, essais = [150, 110, 80, 56];
    for (var i = 0; i < essais.length; i++) for (var sg = -1; sg <= 1; sg += 2) {
      var r = essais[i], X = T.cx + sg * r * -Math.sin(T.th), Y = T.cy + sg * r * Math.cos(T.th);
      if (X - r >= B.x0 - w / 2 + 8 && X + r <= B.x1 + w / 2 - 8 && Y - r >= B.y0 - h / 2 + 8 && Y + r <= B.y1 + h / 2 - 8) {
        T.rond = { sg: sg, om: v / r, reste: (1 + (Math.random() < .5 ? 1 : 0)) * 6.283 }; return;
      }
    }
  }
  function bouger(dt, t) {
    var w = traineau.offsetWidth, h = w * 120 / 420, v0 = larg < 600 ? 120 : 160, B = borne(w, h), fuit = false, om = 1.5, vc = v0;
    // fuite devant la souris : cible à l'opposé, plus vite et virages serrés
    if (souris) {
      var dx = T.cx - souris.x, dy = T.cy - souris.y, d = Math.sqrt(dx * dx + dy * dy), R = Math.max(150, w * .6);
      if (d < R) {
        fuit = true; T.rond = null;
        var ux = d > 1 ? dx / d : 1, uy = d > 1 ? dy / d : 0;
        T.tx = Math.max(B.x0, Math.min(B.x1, T.cx + ux * 420)); T.ty = Math.max(B.y0, Math.min(B.y1, T.cy + uy * 420)); om = 3.6; vc = v0 * 2.3;
        if (!T.fuyait || t - derniereBulle > 2500) dire(FUITE[(Math.random() * FUITE.length) | 0], 1400);
      }
    }
    T.fuyait = fuit;
    if (T.rond) {
      T.th += T.rond.sg * T.rond.om * dt; T.rond.reste -= T.rond.om * dt; om = 0; if (T.rond.reste <= 0) T.rond = null;
    } else {
      var ang = Math.atan2(T.ty - T.cy, T.tx - T.cx), dth = ang - T.th; dth = Math.atan2(Math.sin(dth), Math.cos(dth));
      T.th += Math.max(-om * dt, Math.min(om * dt, dth));
      if (Math.hypot(T.tx - T.cx, T.ty - T.cy) < 80 && !fuit) nouvelleCible(w, h);
    }
    T.v += (vc - T.v) * Math.min(1, 3 * dt);
    T.cx += Math.cos(T.th) * T.v * dt; T.cy += Math.sin(T.th) * T.v * dt;
    var dehors = T.cx < B.x0 || T.cx > B.x1 || T.cy < B.y0 || T.cy > B.y1;
    T.cx = Math.max(B.x0, Math.min(B.x1, T.cx)); T.cy = Math.max(B.y0, Math.min(B.y1, T.cy));
    if (dehors && T.rond) T.rond = null;
    T.x = T.cx - w / 2; T.y = T.cy - h / 2;
    var vx = Math.cos(T.th); if (vx > .3) T.face = 1; else if (vx < -.3) T.face = -1;
    var phi = T.face > 0 ? T.th : T.th - Math.PI; phi = Math.atan2(Math.sin(phi), Math.cos(phi));
    traineau.style.transform = 'translate(' + T.x.toFixed(1) + 'px,' + T.y.toFixed(1) + 'px)';
    T.ret.style.transform = 'scaleX(' + T.face + ')'; T.inc.style.transform = 'rotate(' + (Math.max(-.5, Math.min(.5, phi * .5)) * 57.3).toFixed(1) + 'deg)';
    traineau.classList.toggle('fuit', fuit);
    // distribution tout au long du vol : une page de DS ou un cadeau toutes les 0,7 à 1,3 s
    delai -= dt;
    if (delai <= 0 && parts.length < 120) {
      delai = .72 + Math.random() * .58;
      var sx = T.face > 0 ? T.x + w * .16 : T.x + w * .84, q = Math.random() < .18 && !document.querySelector('math-field') ? feuille(sx, T.y + h * .62) : cadeau(sx, T.y + h * .62);
      q.dx = Math.cos(T.th) * T.v * .008 + (Math.random() - .5) * .6; parts.push(q);
    }
    // bulle : suit le Père Noël, reste dans l'écran
    if (bulle) {
      if (t > bulleFin) bulle.classList.remove('on');
      var bw = bulle.offsetWidth, bh = bulle.offsetHeight, bx = Math.max(8, Math.min(larg - bw - 8, T.cx - bw / 2)), by = T.y - bh - 2;
      if (by < 8) by = T.y + h + 4;
      bulle.style.transform = 'translate(' + bx.toFixed(0) + 'px,' + by.toFixed(0) + 'px)';
    }
    // commentaire sur ce qui est survolé (quelques fois par seconde)
    verif += dt;
    if (verif > .25) { verif = 0; if (!fuit && t - derniereBulle > 3600) commenter(w, h); }
    if (!T.rond && !fuit) { minuterieRond -= dt; if (minuterieRond <= 0) { minuterieRond = 9 + Math.random() * 8; rond(w, h); } }
  }
  function image(t) {
    id = requestAnimationFrame(image);
    if (T && traineau) { var dt = Math.min(.05, (t - dernierT) / 1000 || .016); dernierT = t; bouger(dt, t); } else dernierT = t;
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

  function lancer() {
    if (calme() || document.hidden || !actif() || !cv || T) return;
    if (!traineau) {
      traineau = document.createElement('div'); traineau.id = 'nl-traineau'; traineau.setAttribute('aria-hidden', 'true');
      traineau.innerHTML = '<div class="nl-ret"><div class="nl-incl">' + SVG + '</div></div>'; document.body.appendChild(traineau);
    }
    traineau.style.display = 'block';
    var w = traineau.offsetWidth, h = w * 120 / 420;
    T = { cx: -w * .4, cy: Math.max(h / 2 + 70, haut * .3), th: 0, v: 160, face: 1, tx: larg * .5, ty: haut * .35, rond: null, fuyait: false, ret: traineau.querySelector('.nl-ret'), inc: traineau.querySelector('.nl-incl') };
    traineau.style.display = 'block'; delai = .6; minuterieRond = 6 + Math.random() * 5; dernierT = performance.now();
    bouger(.016, dernierT);
  }
  function pluieCadeaux() { if (!actif() || !cv) return; for (var i = 0; i < 8; i++) parts.push(cadeau(Math.random() * larg, -20 - Math.random() * 160)); }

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
    if (!minuterie) { minuterie = setTimeout(lancer, 1800); }
  }
  function vis() { cancelAnimationFrame(id); if (!document.hidden && cv) id = requestAnimationFrame(image); }
  function arreter() {
    cancelAnimationFrame(id); removeEventListener('resize', taille); document.removeEventListener('visibilitychange', vis);
    document.removeEventListener('quiz:juste', pluieCadeaux); removeEventListener('pointermove', surSouris); document.documentElement.removeEventListener('mouseleave', ailleurs); ecoute = false; T = null; souris = null;
    if (cv) { cv.remove(); cv = null; g = null; }
    if (traineau) { traineau.remove(); traineau = null; } derniereCible = null;
    if (minuterie) { clearTimeout(minuterie); minuterie = null; }
    if (bulle) { bulle.remove(); bulle = null; }
    parts = [];
    if (voeux) { voeux.remove(); voeux = null; document.removeEventListener('keydown', toucheVoeux); }
  }
  window.__noel = { demarrer: demarrer, arreter: arreter };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
