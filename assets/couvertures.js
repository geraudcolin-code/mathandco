/* Tuiles « couverture » des chapitres (espace élèves) : inspirées des pages de garde des cours de M. Colin
   (titre en petites capitales, fond sombre dégradé ; sans noms de savants : demande de M. Colin, 2 déc. 2026). Demande de M. Colin, 1er déc. 2026.
   COUVERTURE(classe, chapitre) -> { teinte, motif (SVG en texte) } */
(function () {
  var S = function (d) { return '<svg viewBox="0 0 160 100" aria-hidden="true" focusable="false">' + d + '</svg>'; };
  var axes = '<path class="ax" d="M10 88H152M18 94V8"/>';
  var MOTIFS = {
    parabole: S(axes + '<path d="M30 10Q82 150 134 10"/><circle cx="82" cy="80" r="3.5" class="pt"/>'),
    suite: S(axes + '<g class="pt"><circle cx="32" cy="76" r="3.5"/><circle cx="52" cy="62" r="3.5"/><circle cx="72" cy="52" r="3.5"/><circle cx="92" cy="44" r="3.5"/><circle cx="112" cy="38" r="3.5"/><circle cx="132" cy="34" r="3.5"/></g><path class="fin" d="M20 30H150"/>'),
    limite: S('<path class="ax" d="M10 88H152M18 94V8"/><path class="fin" d="M20 28H152"/><path d="M24 90C34 40 60 32 152 29"/>'),
    proba: S('<path d="M12 50L58 24M12 50L58 76M58 24L108 12M58 24L108 36M58 76L108 64M58 76L108 88"/><g class="pt"><circle cx="12" cy="50" r="3"/><circle cx="58" cy="24" r="3"/><circle cx="58" cy="76" r="3"/><circle cx="108" cy="12" r="3"/><circle cx="108" cy="36" r="3"/><circle cx="108" cy="64" r="3"/><circle cx="108" cy="88" r="3"/></g>'),
    derivee: S(axes + '<path d="M22 84C50 80 66 20 92 38S130 70 150 30"/><path class="fin" d="M52 70L124 8"/><circle cx="88" cy="34" r="3.5" class="pt"/>'),
    expo: S(axes + '<path d="M22 84C70 82 100 70 124 8"/><path class="fin" d="M18 88H152"/>'),
    ln: S(axes + '<path d="M26 12C30 62 50 74 150 62"/><path class="fin" d="M26 12V90"/>'),
    trigo: S('<path class="ax" d="M10 50H152"/><path d="M12 50C28 -2 44 -2 60 50S92 102 108 50S132 -2 150 40"/><circle cx="60" cy="50" r="3.5" class="pt"/>'),
    vecteurs: S('<path d="M20 78L100 24"/><path d="M20 78L60 88"/><path d="M60 88L140 34"/><path d="M100 24L140 34"/><path class="pt" d="M92 20L102 24L94 31M132 30L142 34L135 41" fill="none"/>'),
    scalaire: S('<path d="M24 80H136"/><path d="M24 80L100 22"/><path class="fin" d="M72 80A48 48 0 0 0 62 58"/><path class="fin" d="M100 22V80"/>'),
    repere: S(axes + '<path class="fin" d="M104 88V32H18"/><circle cx="104" cy="32" r="4" class="pt"/>'),
    nombres: S('<path class="ax" d="M10 62H152"/><g><path d="M30 56V68M58 56V68M86 56V68M114 56V68M142 56V68"/></g><path class="fin" d="M30 44A28 20 0 0 1 86 44"/><path class="fin" d="M86 44A28 20 0 0 1 142 44"/><circle cx="86" cy="62" r="3.5" class="pt"/>'),
    litteral: S('<path d="M26 34H70M48 16V52M96 34H140M26 74H70M96 74H140M96 66V82" /><path class="fin" d="M100 30L136 38M100 38L136 30"/>'),
    alea: S('<g class="bar"><rect x="22" y="58" width="16" height="32"/><rect x="46" y="30" width="16" height="60"/><rect x="70" y="14" width="16" height="76"/><rect x="94" y="38" width="16" height="52"/><rect x="118" y="64" width="16" height="26"/></g><path class="ax" d="M14 90H146"/>'),
    denombrement: S('<g class="pt"><circle cx="24" cy="22" r="3.5"/><circle cx="52" cy="22" r="3.5"/><circle cx="80" cy="22" r="3.5"/><circle cx="108" cy="22" r="3.5"/><circle cx="24" cy="50" r="3.5"/><circle cx="52" cy="50" r="3.5"/><circle cx="80" cy="50" r="3.5"/><circle cx="108" cy="50" r="3.5"/><circle cx="24" cy="78" r="3.5"/><circle cx="52" cy="78" r="3.5"/><circle cx="80" cy="78" r="3.5"/><circle cx="108" cy="78" r="3.5"/></g><path class="fin" d="M24 22L52 50L80 78M52 22L80 50L108 78"/>'),
    integrale: S(axes + '<path class="aire" d="M40 88V54C62 30 90 34 118 58V88Z"/><path d="M26 66C52 22 94 28 140 70"/>'),
    cloche: S('<path class="ax" d="M10 88H152"/><path d="M14 88C50 86 58 12 80 12S110 86 146 88"/><path class="fin" d="M80 12V88"/>'),
    espace: S('<path d="M30 40H100V92H30ZM30 40L58 18H128L100 40M100 92L128 70V18M58 18V0" /><path class="fin" d="M30 92L58 70H128M58 70V18"/>'),
    continuite: S(axes + '<path d="M24 74C48 74 56 30 80 30S104 70 148 22"/><circle cx="80" cy="30" r="4" class="pt"/>'),
    plan: S('<path d="M14 70L70 90L146 62L90 38Z"/><path class="fin" d="M80 64V8"/><circle cx="80" cy="64" r="3.5" class="pt"/>')
  };
  var T = function (re, motif) { return { re: re, motif: motif }; };
  var TABLE = [
    T(/second degr/i, 'parabole'),
    T(/suites et récurrence/i, 'suite'),
    T(/limites de suites/i, 'suite'),
    T(/limites de fonctions/i, 'limite'),
    T(/suites arithm|suites num/i, 'suite'),
    T(/probabilités cond/i, 'proba'),
    T(/bernoulli|succession d/i, 'proba'),
    T(/dérivation|dérivée/i, 'derivee'),
    T(/exponentielle/i, 'expo'),
    T(/logarithme/i, 'ln'),
    T(/trigonom|fonctions trig/i, 'trigo'),
    T(/produit scalaire/i, 'scalaire'),
    T(/vecteurs, droites|espace/i, 'espace'),
    T(/vecteurs/i, 'vecteurs'),
    T(/paramétri|cartésien/i, 'plan'),
    T(/repère|géométrie repérée/i, 'repere'),
    T(/continuité/i, 'continuite'),
    T(/combinatoire|dénombrement/i, 'denombrement'),
    T(/primitives|différentielles/i, 'integrale'),
    T(/intégral/i, 'integrale'),
    T(/sommes de variables/i, 'cloche'),
    T(/concentration|grands nombres/i, 'cloche'),
    T(/variables aléatoires/i, 'alea'),
    T(/littéral|équations/i, 'litteral'),
    T(/nombres et calcul/i, 'nombres')
  ];
  // modèle en plâtre du style Classique (assets/cabinet/, 22 déc. 2026)
  var OBJETS = { parabole: 'bol', suite: 'suite', limite: 'limite', proba: 'proba', derivee: 'derivee', expo: 'horn', ln: 'lnb', trigo: 'heli', vecteurs: 'vecteurs', scalaire: 'scalaire', repere: 'repere', nombres: 'boulier', litteral: 'aires', alea: 'barres', denombrement: 'billes', integrale: 'riem', cloche: 'bell', espace: 'cube', continuite: 'mobius', plan: 'plan' };
  var BASE = { seconde: 168, premiere: 226, 'premiere-ms': 336, terminale: 252 };
  window.COUVERTURE = function (classe, ch) {
    var titre = (ch.titre || '') + ' ', base = BASE[classe.id] || 220;
    var t = null;
    for (var i = 0; i < TABLE.length; i++) if (TABLE[i].re.test(titre)) { t = TABLE[i]; break; }
    var n = +ch.numero || 0;
    return { teinte: (base + ((n * 23) % 44) - 22 + 360) % 360, motif: t ? MOTIFS[t.motif] : '', objet: /équations de droites/i.test(titre) ? 'plan' : /dérivation globale/i.test(titre) ? 'saddle' : /concentration/i.test(titre) ? 'barres' : t ? OBJETS[t.motif] : '' };
  };
})();
