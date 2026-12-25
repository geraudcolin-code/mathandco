/* Colinéaire : quiz en accès libre (saisie mathématique MathLive + clavier maths).
   Un quiz = un <div class="quiz" data-quiz="identifiant"> ; ses questions sont dans window.QUIZ[identifiant].
   Types de questions (détail : docs/quiz/GUIDE_QUIZ.md de l'atelier, règles : charte § 11) :
     - 'expr'        : une expression, une équation « lettre = … » ou un nombre tapé dans un cadre
                       (égalité testée numériquement + contrôle de la FORME demandée)
     - 'cases'       : plusieurs cadres dans une phrase (« 6,4 h = □ h □ min », « A(□ ; □) »)
     - 'ensemble'    : S = { … ; … } (solutions d'une équation, ordre libre)
     - 'intervalles' : S = ]a ; b] ∪ [c ; +∞[ (solutions d'une inéquation)
     - 'comparer'    : a □ b, l'élève tape <, > ou =
     - 'coords'      : coordonnées d'un vecteur (deux cases en colonne)
     - 'signes'      : tableau de signes à construire
     - 'variations'  : tableau de variations à construire
     - 'repere'      : placer un point / tracer une droite dans un repère, placer un point sur une droite graduée
   Types des quiz de chapitre (1ère CH03, 14 nov. 2026 ; format : docs/quiz/1ere-ch03/CONTRAT.md de l'atelier) :
     - 'qcm'         : propositions en cartes (une bonne réponse, ou plusieurs avec « bonnes »), mélangées
     - 'vf'          : vrai / faux, une seule tentative
     - 'associer'    : une ligne par élément de gauche, les choix de droite en pastilles
     - 'tableau'     : tableau à double entrée à remplir (option « totaux »)
     - 'arbre'       : arbre pondéré à compléter, dessiné par le moteur
     - 'scratch'     : démonstration à construire avec des blocs qu'on glisse et qui s'emboîtent (23 déc. 2026, section 2 ter)
     - 'atelier'     : « Je sais que … Donc, d'après le théorème … » : palette de blocs fixe, jugée par les théorèmes (24 déc. 2026, section 2 quater)
     - 'exercice'    : plusieurs questions (« parties ») sur un même énoncé, un seul bouton Valider
   Toute question peut montrer un arbre ou un tableau en lecture seule (champs « arbre », « tableau ») ; dans une
   correction, <!--cours:clé--> montre une capture du cours (window.QUIZ_COURS) et <!--v:k--> écrit la valeur de la
   case k dans l'arbre / le tableau dessiné en tête de la correction.
   Option d'un quiz : tirage { depuis: [identifiants], n } → n questions tirées au hasard à chaque essai, posées dans un
   ordre au hasard (thèmes mélangés) ; avec ordre: 'banque', elles sont remises dans l'ordre des banques.
*/
(function () {
  'use strict';

  /* ----- MODE D'UN QUIZ DE CHAPITRE : ENTRAÎNEMENT OU NOTÉ (M. Colin, 19 nov. 2026, charte § 11.2 septies) -----
     Le professeur bascule chaque quiz de chapitre depuis l'Espace professeur (admin.html) ; l'état est le fichier PUBLIC
     notes-modes.json, à la racine du site : {"notes": [noms des pages notées, sans .html], "quiz": {page: {id, titre}}}.
     Seulement sur une page de quiz réservée aux élèves (<html data-mc-type="quiz">) : quiz présent dans « notes » (par le
     nom de sa page, ou par sa clé de QUIZ_CONFIG) → quiz NOTÉ, 20 questions, clé publique de assets/notes-cle.json ;
     absent → ENTRAÎNEMENT, même si la page chiffrée contient une config « note ». REPLI : fichier absent ou illisible →
     la page fait ce que dit sa charge chiffrée (config « note » présente ou non), comme avant le 19 nov. 2026. */
  var RACINE_SITE = (function () {
    try { var src = document.currentScript && document.currentScript.src; if (src) return new URL('../', src).href; } catch (e) {}
    return null;
  })();
  var PAGE_QUIZ = document.documentElement.getAttribute('data-mc-type') === 'quiz';
  function lireJson(chemin) {
    return fetch(RACINE_SITE + chemin + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(chemin); return r.json(); });
  }
  var MODES = (PAGE_QUIZ && RACINE_SITE && window.fetch)            // lu tout de suite, pendant le chargement de MathLive
    ? lireJson('notes-modes.json').then(function (j) { return j && Array.isArray(j.notes) ? j.notes : null; }).catch(function () { return null; })
    : Promise.resolve(null);
  function pageCourante() { try { return decodeURIComponent(location.pathname.split('/').pop() || '').replace(/\.html$/, ''); } catch (e) { return ''; } }
  // -> promesse : 'note' | 'entrainement' | 'indisponible' (noté demandé, mais aucune clé publique pour chiffrer les résultats)
  function reglerMode(cfg, notes) {
    if (!notes) return Promise.resolve(cfg.note ? 'note' : 'entrainement');          // repli : la charge décide
    if (notes.indexOf(pageCourante()) < 0 && notes.indexOf(cfg.id) < 0) { delete cfg.note; return Promise.resolve('entrainement'); }
    var ancienne = cfg.note || {};
    return lireJson('assets/notes-cle.json').then(function (d) { return d.pub; }, function () { return null; }).then(function (cle) {
      cle = (cle && cle.x && cle.y) ? cle : ancienne.cle;
      if (!cle) { delete cfg.note; return 'indisponible'; }
      cfg.note = { n: 20, envoi: ancienne.envoi || '/api/quiz-notes', cle: cle };     // 20 questions : nombre fixe (M. Colin)
      return 'note';
    });
  }

  /* ======================= 1. Lecture du LaTeX produit par MathLive ======================= */
  function Erreur(msg) { this.message = msg; }

  function decouper(src) {
    var t = [], i = 0, s = src.replace(/\{,\}/g, ',');
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c) || c === '~') { i++; continue; }
      if (c === '\\') {
        var m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
        if (!m) throw new Erreur('lecture');
        var nom = m[1];
        i += m[0].length;
        if (/^[,;:! ]$/.test(nom) || nom === 'quad' || nom === 'qquad') continue;   // espaces
        if (/^(left|right|mleft|mright|bigl|bigr|Bigl|Bigr|big|Big|displaystyle)$/.test(nom)) continue; // tailles
        if (nom === 'lparen') { t.push('('); continue; }
        if (nom === 'rparen') { t.push(')'); continue; }
        if (nom === 'lbrack') { t.push('['); continue; }
        if (nom === 'rbrack') { t.push(']'); continue; }
        if (nom === 'lbrace' || nom === '{') { t.push('\\{'); continue; }
        if (nom === 'rbrace' || nom === '}') { t.push('\\}'); continue; }
        if (nom === 'lt') { t.push('<'); continue; }
        if (nom === 'gt') { t.push('>'); continue; }
        if (nom === 'leq' || nom === 'leqslant') { t.push('\\le'); continue; }
        if (nom === 'geq' || nom === 'geqslant') { t.push('\\ge'); continue; }
        if (nom === 'emptyset') { t.push('\\varnothing'); continue; }
        t.push('\\' + nom);
        continue;
      }
      t.push(c); i++;
    }
    return t;
  }

  var FONCTIONS = { '\\ln': Math.log, '\\exp': Math.exp, '\\sin': Math.sin, '\\cos': Math.cos, '\\tan': Math.tan, '\\log': function (v) { return Math.log(v) / Math.LN10; } };

  function analyser(latex) { return analyserTk(decouper(latex)); }
  function analyserTk(tk) {
    var p = 0;
    function voir() { return tk[p]; }
    function prendre(x) { if (x !== undefined && tk[p] !== x) throw new Erreur('lecture'); return tk[p++]; }
    function chiffre(c) { return c !== undefined && /^[0-9]$/.test(c); }
    function debutPrimaire(c) {
      if (c === undefined) return false;
      return chiffre(c) || /^[a-zA-Z]$/.test(c) || c === '(' || c === '[' || c === '{' ||
        /^\\(frac|dfrac|tfrac|sqrt|infty|pi|exponentialE|mathrm|operatorname|ln|exp|sin|cos|tan|log)$/.test(c);
    }
    function groupe() {           // argument entre accolades, ou un seul élément
      if (voir() === '{') { prendre('{'); var e = expression(); prendre('}'); return e; }
      if (chiffre(voir())) return { t: 'num', v: +prendre() };
      return primaire();
    }
    function primaire() {
      var c = voir();
      if (c === undefined) throw new Erreur('vide');
      if (chiffre(c) || c === ',' || c === '.') {
        var s = '';
        while (chiffre(voir())) s += prendre();
        if ((voir() === ',' || voir() === '.') && chiffre(tk[p + 1])) { prendre(); s += '.'; while (chiffre(voir())) s += prendre(); }
        if (s === '') throw new Erreur('lecture');
        return { t: 'num', v: parseFloat(s), txt: s };
      }
      if (/^[a-zA-Z]$/.test(c)) { prendre(); return { t: 'var', n: c }; }
      if (c === '(') {          // parenthèse fermante fantôme de MathLive : fermée en fin de groupe
        prendre(); var e = expression();
        if (voir() === ')') prendre(); else if (voir() !== '}' && voir() !== undefined && voir() !== '=') throw new Erreur('lecture');
        return { t: 'par', a: e };
      }
      if (c === '[') {          // crochets tapés par l'élève ([a − b][a + b]) : lus comme des parenthèses (15 nov. 2026)
        prendre(); var eb = expression();
        if (voir() === ']') prendre(); else if (voir() !== '}' && voir() !== undefined && voir() !== '=') throw new Erreur('lecture');
        return { t: 'par', a: eb };
      }
      if (c === '{') { prendre(); var g = expression(); prendre('}'); return g; }
      if (c === '|') { prendre(); var v = expression(); prendre('|'); return { t: 'fn', f: Math.abs, nom: 'abs', a: v }; }
      if (c === '\\frac' || c === '\\dfrac' || c === '\\tfrac') { prendre(); var n = groupe(), d = groupe(); return { t: '/', a: n, b: d, frac: true }; }
      if (c === '\\sqrt') {
        prendre(); var ordre = null;
        if (voir() === '[') { prendre('['); ordre = expression(); prendre(']'); }
        var r = groupe();
        return ordre ? { t: '^', a: r, b: { t: '/', a: { t: 'num', v: 1 }, b: ordre } } : { t: 'fn', f: Math.sqrt, nom: 'sqrt', a: r };
      }
      if (c === '\\infty') { prendre(); return { t: 'num', v: Infinity, infini: true }; }
      if (c === '\\pi') { prendre(); return { t: 'num', v: Math.PI, cst: 'pi' }; }
      if (c === '\\exponentialE') { prendre(); return { t: 'num', v: Math.E, cst: 'e' }; }
      if (c === '\\mathrm' || c === '\\operatorname') {
        prendre(); prendre('{'); var mot = ''; while (voir() !== '}' && voir() !== undefined) mot += prendre(); prendre('}');
        if (mot === 'e') return { t: 'num', v: Math.E, cst: 'e' };
        if (FONCTIONS['\\' + mot]) return appel('\\' + mot);
        throw new Erreur('lecture');
      }
      if (FONCTIONS[c]) { prendre(); return appel(c); }
      if (c === '\\placeholder') throw new Erreur('vide');
      throw new Erreur('lecture');
    }
    function appel(nom) {
      var arg = (voir() === '(' || voir() === '{') ? primaire() : puissance();
      return { t: 'fn', f: FONCTIONS[nom], nom: nom.slice(1), a: arg };
    }
    function puissance() {
      var b = primaire();
      while (voir() === '^' || voir() === '_') {
        var op = prendre();
        var e = groupe();
        if (op === '^') b = { t: '^', a: b, b: e };
        else b = { t: 'ind', a: b, b: e };     // indice : u_n (non calculé)
      }
      return b;
    }
    function unaire() {
      if (voir() === '-') { prendre(); return { t: 'neg', a: unaire() }; }
      if (voir() === '+') { prendre(); return unaire(); }
      return puissance();
    }
    function terme() {
      var g = unaire();
      for (;;) {
        var c = voir();
        if (c === '\\cdot' || c === '\\times' || c === '*') { prendre(); g = { t: '*', a: g, b: unaire() }; }
        else if (c === '\\div' || c === '/') { prendre(); g = { t: '/', a: g, b: unaire() }; }
        else if (debutPrimaire(c)) { g = { t: '*', a: g, b: puissance(), impl: true }; }
        else return g;
      }
    }
    function expression() {
      var g = terme();
      for (;;) {
        var c = voir();
        if (c === '+') { prendre(); g = { t: '+', a: g, b: terme() }; }
        else if (c === '-') { prendre(); g = { t: '-', a: g, b: terme() }; }
        else return g;
      }
    }
    if (!tk.length) throw new Erreur('vide');
    var gauche = expression(), droite = null;
    if (voir() === '=') { prendre(); droite = expression(); }
    if (p !== tk.length) throw new Erreur('lecture');
    return droite ? { t: '=', a: gauche, b: droite } : gauche;
  }

  function evaluer(n, env) {
    switch (n.t) {
      case 'num': return n.v;
      case 'var': if (!env || !(n.n in env)) return NaN; return env[n.n];
      case 'par': return evaluer(n.a, env);
      case 'neg': return -evaluer(n.a, env);
      case '+': return evaluer(n.a, env) + evaluer(n.b, env);
      case '-': return evaluer(n.a, env) - evaluer(n.b, env);
      case '*': return evaluer(n.a, env) * evaluer(n.b, env);
      case '/': return evaluer(n.a, env) / evaluer(n.b, env);
      case '^': return Math.pow(evaluer(n.a, env), evaluer(n.b, env));
      case 'fn': return n.f(evaluer(n.a, env));
      default: return NaN;
    }
  }
  function variables(n, acc) {
    acc = acc || {};
    if (!n) return acc;
    if (n.t === 'var') acc[n.n] = true;
    if (n.a) variables(n.a, acc);
    if (n.b) variables(n.b, acc);
    return acc;
  }
  function sansParentheses(n) { return n.t === 'par' ? sansParentheses(n.a) : n; }
  function valeurDe(latex) { return evaluer(analyser(latex), {}); }      // nombre écrit en LaTeX (réponse attendue)

  /* ----- contrôles de forme ----- */
  function termes(n, signe, acc) {            // découpe une somme en termes signés
    acc = acc || [];
    if (n.t === '+') { termes(n.a, signe, acc); termes(n.b, signe, acc); }
    else if (n.t === '-') { termes(n.a, signe, acc); termes(n.b, -signe, acc); }
    else if (n.t === 'neg' && acc.length === 0) { acc.push({ s: -signe, n: n.a }); }
    else acc.push({ s: signe, n: n });
    return acc;
  }
  function estConstante(n) { return Object.keys(variables(n)).length === 0; }
  function estNombre(n) { n = n.t === 'neg' ? n.a : n; return n.t === 'num' && isFinite(n.v); }
  function estEntier(n) { n = sansParentheses(n); if (n.t === 'neg') n = sansParentheses(n.a); return n.t === 'num' && Number.isInteger(n.v); }
  function sansSigne(n) { n = sansParentheses(n); while (n.t === 'neg') n = sansParentheses(n.a); return n; }
  function pgcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a; }
  function sansCarre(k) { for (var d = 2; d * d <= k; d++) if (k % (d * d) === 0) return false; return true; }
  function degreMonome(n, x) {                 // ax^k écrit simplement : renvoie k, sinon -1
    if (n.t === 'neg') return -1;
    if (estNombre(n)) return 0;
    if (n.t === '/' && estNombre(n.a) && estNombre(n.b)) return 0;          // coefficient fractionnaire seul
    function pur(m) {                          // x ou x^k
      if (m.t === 'var' && m.n === x) return 1;
      if (m.t === '^' && m.a.t === 'var' && m.a.n === x && m.b.t === 'num' && Number.isInteger(m.b.v) && m.b.v >= 2) return m.b.v;
      return -1;
    }
    var k = pur(n); if (k > 0) return k;
    if (n.t === '*' && (estNombre(n.a) || (n.a.t === '/' && estNombre(n.a.a) && estNombre(n.a.b)))) return pur(n.b);
    if (n.t === '/' && estNombre(n.b)) { var k2 = pur(n.a); if (k2 > 0) return k2; if (n.a.t === '*' && estNombre(n.a.a)) return pur(n.a.b); }
    return -1;
  }
  function estFractionIrred(n) {               // a/b d'entiers, b > 1, irréductible (signe devant ou au numérateur)
    n = sansSigne(n);
    if (n.t !== '/' ) return false;
    if (!estEntier(n.a) || !estEntier(n.b)) return false;
    var a = evaluer(n.a, {}), b = evaluer(n.b, {});
    return b > 1 && a !== 0 && pgcd(a, b) === 1;
  }
  function estRadical(n) {                     // √k simplifié, ou a√k, ou √k / b
    n = sansSigne(n);
    function rac(m) { m = sansParentheses(m); return m.t === 'fn' && m.nom === 'sqrt' && estEntier(m.a) && evaluer(m.a, {}) > 1 && sansCarre(evaluer(m.a, {})); }
    if (rac(n)) return true;
    if (n.t === '*' && estEntier(n.a) && rac(n.b)) return true;
    var h = n.t === '/' ? sansSigne(n.a) : null;     // « (−√2)/2 » : le signe au numérateur est permis (23 déc. 2026)
    if (h && (rac(h) || (h.t === '*' && estEntier(h.a) && rac(h.b))) && estEntier(n.b)) return true;
    return false;
  }
  function coefRadical(n) {                    // q√k : coefficient décimal ou fraction irréductible (0,4√6, 2/5 √6, 2 × (√6 / 5)), √k simplifié
    n = sansSigne(n);
    if (n.t !== '*' || !(estDecimal(n.a) || estFractionIrred(n.a))) return false;
    var r = sansParentheses(n.b);
    if (r.t === '/' && estEntier(r.b) && evaluer(r.b, {}) > 1) {   // 2 × (√6 / 5) : 2 et 5 premiers entre eux
      if (!estEntier(n.a) || pgcd(evaluer(n.a, {}), evaluer(r.b, {})) !== 1) return false;
      r = sansParentheses(r.a);
    }
    return r.t === 'fn' && r.nom === 'sqrt' && estEntier(r.a) && evaluer(r.a, {}) > 1 && sansCarre(evaluer(r.a, {}));
  }
  function radicalIrred(n) {                   // a√k / b : a et b premiers entre eux, b > 1 (24√2 / 2 n'est pas simplifié)
    n = sansSigne(n);
    if (n.t !== '/') return true;
    var b = evaluer(n.b, {}), num = sansParentheses(n.a), a = num.t === '*' ? Math.abs(evaluer(num.a, {})) : 1;
    return b > 1 && pgcd(a, b) === 1;
  }
  function radicande(n) {                      // le k de √k, a√k, √k / b, a√k / b, q × (√k / b) (après estRadical ou coefRadical)
    n = sansSigne(n);
    if (n.t === '/') n = sansParentheses(n.a);
    if (n.t === '*') n = sansParentheses(n.b);
    if (n.t === '/') n = sansParentheses(n.a);
    return evaluer(n.a, {});
  }
  function estDecimal(n) { n = sansSigne(n); return n.t === 'num' && isFinite(n.v); }
  function estPuissanceDe10(n) {
    n = sansParentheses(n);
    return n.t === '^' && sansParentheses(n.a).t === 'num' && sansParentheses(n.a).v === 10 && estEntier(n.b);
  }
  var FORMES = {
    polynome: function (n, x) {                // développée et réduite : monômes de degrés tous différents
      var vus = {}, ts = termes(n, 1);
      for (var i = 0; i < ts.length; i++) {
        var d = degreMonome(ts[i].n, x);
        if (d < 0 || vus[d]) return false;
        vus[d] = true;
      }
      return true;
    },
    affine: function (n, x) {                  // y = mx + p : au plus un terme en x, au plus une constante
      var ts = termes(n, 1), nx = 0, nc = 0;
      function termeX(m) {
        if (m.t === 'var' && m.n === x) return true;
        if (m.t === 'par') return termeX(m.a);
        if (m.t === '*') return (estConstante(m.a) && termeX(m.b)) || (estConstante(m.b) && termeX(m.a));
        if (m.t === '/') return estConstante(m.b) && termeX(m.a);
        return false;
      }
      for (var i = 0; i < ts.length; i++) {
        if (estConstante(ts[i].n)) nc++;
        else if (termeX(ts[i].n)) nx++;
        else return false;
      }
      return nx <= 1 && nc <= 1;
    },
    puissance: function (n, x, q) {           // une seule puissance : x, x^k, ou un nombre entier puissance k (option base : ce nombre-là, 24 déc. 2026)
      n = sansParentheses(n);
      if (n.t === 'var' && n.n === x) return true;
      if (n.t !== '^') return false;
      var b = sansParentheses(n.a);
      if (q && q.base != null && !(b.t === 'num' && b.v === q.base)) return false;
      return ((b.t === 'var' && b.n === x) || (b.t === 'num' && Number.isInteger(b.v))) && estEntier(n.b);
    },
    produit: function (n) {                   // forme factorisée : un produit (ou une puissance d'une parenthèse)
      n = sansSigne(n);
      if (n.t === '*') return true;
      if (n.t === '^') return sansParentheses(n.a) !== n.a;
      return false;
    },
    factorise: function (n, x, q) { return raisonFacto(n, x, true, q && q.facteursReduits) === ''; },    // factorisé AU MAXIMUM
    factorisee: function (n, x, q) { return raisonFacto(n, x, false, q && q.facteursReduits) === ''; },  // factorisé ; un entier commun peut rester dans un facteur
    quotient: function (n) {                  // UN SEUL quotient (24 déc. 2026) : pas de fraction ni d'exposant négatif dedans, numérateur réduit
      n = sansSigne(n);
      if (n.t !== '/') return false;
      function plat(m) { return !m || typeof m !== 'object' || (m.t !== '/' && !(m.t === '^' && evaluer(m.b, {}) < 0) && plat(m.a) && plat(m.b)); }
      function degres(m, d) {                 // monôme (produit de nombres et de puissances de lettres) : ses degrés, sinon false
        m = sansSigne(m);
        if (estConstante(m)) return true;
        if (m.t === 'var') { d[m.n] = (d[m.n] || 0) + 1; return true; }
        if (m.t === '^') { var b = sansParentheses(m.a), k = estEntier(m.b) ? evaluer(m.b, {}) : -1; if (b.t !== 'var' || k < 0) return false; d[b.n] = (d[b.n] || 0) + k; return true; }
        return m.t === '*' && degres(m.a, d) && degres(m.b, d);
      }
      if (!plat(n.a) || !plat(n.b)) return false;
      var ts = termes(sansParentheses(n.a), 1), vus = {};
      return ts.length === 1 || ts.every(function (t) {      // numérateur : une somme de monômes tous différents (ou un produit)
        var d = {}; if (!degres(t.n, d)) return false;
        var cle = Object.keys(d).filter(function (v) { return d[v]; }).sort().map(function (v) { return v + d[v]; }).join(' ');
        if (vus['|' + cle]) return false;
        return (vus['|' + cle] = true);
      });
    },
    decimal: function (n) { return estDecimal(n); },                          // un nombre, calcul effectué
    fraction: function (n) { return estEntier(n) || estFractionIrred(n); },   // entier ou fraction irréductible
    nombre: function (n) { return estDecimal(n) || estFractionIrred(n); },    // décimal ou fraction irréductible
    reduit: function (n) { return estDecimal(n) || estFractionIrred(n) || estRadical(n); },  // + racines simplifiées
    radicaux: function (n) {                  // a + b√c (sujets blancs, 21 nov. 2026) : un nombre et des radicaux simplifiés, radicandes distincts
      var ts = termes(sansParentheses(n), 1), nb = 0, vus = {};   // « (8 − 4√3) » : parenthèses extérieures permises
      for (var i = 0; i < ts.length; i++) {
        var t = ts[i].n;
        if (ts.length > 1 && Math.abs(evaluer(t, {})) < 1e-12) return false;   // un terme nul (« + 0√2 ») n'est pas réduit
        if (estDecimal(t) || estFractionIrred(t)) { if (++nb > 1) return false; continue; }
        if (!estRadical(t) && !coefRadical(t)) return false;
        if (!radicalIrred(t)) return false;
        var k = radicande(t);
        if (vus[k]) return false;
        vus[k] = true;
      }
      return true;
    },
    sansabs: function (n) {                   // 2nde CH01 (9 déc. 2026) : |π − 4| = 4 − π, sans barres ni parenthèses
      function propre(m) { if (!m || typeof m !== 'object') return true; if (m.t === 'fn' || m.t === 'par') return false; return propre(m.a) && propre(m.b); }
      return propre(n);
    },
    pi: function (n) {                        // k π avec k écrit comme un nombre (aire, volume : calcul effectué)
      n = sansSigne(n);
      function estPi(m) { m = sansParentheses(m); return m.t === 'num' && m.cst === 'pi'; }
      function coef(m) { return estDecimal(m) || estFractionIrred(m); }
      if (estPi(n)) return true;
      if (n.t === '*') return (coef(n.a) && estPi(n.b)) || (estPi(n.a) && coef(n.b));
      if (n.t === '/') return n.a && FORMES.pi(n.a) && estEntier(n.b);
      return false;
    },
    scientifique: function (n) {              // a × 10^n, 1 ≤ a < 10
      n = sansSigne(n);
      if (estPuissanceDe10(n)) return true;
      if (n.t !== '*') return false;
      var a = sansParentheses(n.a);
      return a.t === 'num' && a.v >= 1 && a.v < 10 && estPuissanceDe10(n.b);
    },
    angle: function (n) {                     // kπ/n irréductible, ou 0 (quiz de Première CH08, 23 déc. 2026) : 5π/6, −π/4, 5/6 π, 2π
      n = sansSigne(n);
      function estPi(m) { m = sansParentheses(m); return m.t === 'num' && m.cst === 'pi'; }
      function ent(m) { return estEntier(m) && evaluer(sansSigne(m), {}) !== 1 ? Math.abs(evaluer(m, {})) : 0; }
      function kpi(m) { m = sansSigne(m); if (estPi(m)) return 1; if (m.t !== '*') return 0; return estPi(m.b) ? ent(m.a) : estPi(m.a) ? ent(m.b) : 0; }   // le k de kπ (0 : pas cette forme)
      if (n.t === 'num' && n.v === 0) return true;
      if (kpi(n)) return true;
      if (n.t === '/') { var k = kpi(n.a), d = estEntier(n.b) ? Math.abs(evaluer(n.b, {})) : 0; return k > 0 && d > 1 && pgcd(k, d) === 1; }
      if (n.t === '*') return (estFractionIrred(n.a) && estPi(n.b)) || (estPi(n.a) && estFractionIrred(n.b));
      return false;
    },
    trigo: function (n, x) {                  // a cos x + b sin x + c, réduite : cos et sin de la lettre seule, une fois chacun
      var vus = {}, ts = termes(n, 1);
      function coef(m) { return estDecimal(m) || estFractionIrred(m) || estRadical(m); }
      function fn(m) { m = sansParentheses(m); if (m.t !== 'fn' || (m.nom !== 'cos' && m.nom !== 'sin')) return ''; var a = sansParentheses(m.a); return a.t === 'var' && a.n === x ? m.nom : ''; }
      function genre(m) {
        m = sansParentheses(m); if (m.t === 'neg') return genre(m.a);
        if (fn(m)) return fn(m);
        if (m.t === '*' && coef(m.a) && fn(m.b)) return evaluer(m.a, {}) === 0 || Math.abs(evaluer(m.a, {})) === 1 ? '' : fn(m.b);
        if (m.t === '/' && estEntier(m.b)) return genre(m.a);
        return coef(m) ? 'c' : '';
      }
      for (var i = 0; i < ts.length; i++) { var g = genre(ts[i].n); if (!g || vus[g] || (ts.length > 1 && g === 'c' && evaluer(ts[i].n, {}) === 0)) return false; vus[g] = true; }
      return true;
    },
    libre: function () { return true; }
  };
  /* Forme factorisée : '' si n convient, sinon la raison.
     Pour TOUS les quiz : 'produit' (pas un produit), 'un' (facteur numérique 1 ou −1 : « 1(x² − 100) » n'est pas une
     factorisation), 'x' (x encore en facteur dans un facteur), 'entier' (strict seulement : un entier commun reste dans un
     facteur, 2(2x + 4)) — et, dans verifierExpr, une réponse qui a MOINS de facteurs non constants que l'attendu
     (« 4(9x² + 6x + 1) » pour (6x + 2)²) n'est pas factorisée (15 nov. 2026).
     Option de question facteursReduits (quiz de Seconde CH03, 14 nov. 2026) : de plus 'reduire' (un facteur non réduit :
     parenthèses ou termes semblables à l'intérieur, ou plusieurs facteurs numériques) et 'regrouper' (plusieurs facteurs numériques ou
     puissances de x en plusieurs facteurs : 2 × 2(2x − 3), 3x × x(2x − 3)). Avec strict = false (forme 'factorisee'), (3x − 4)(3x + 6) est accepté comme
     3(3x − 4)(x + 2), comme dans les corrections de Seconde (« (4x + 12)(2x + 2) » du cours). */
  function contientSomme(m) {                // une somme à l'intérieur (pas dans une fraction ni une fonction)
    if (!m || typeof m !== 'object' || m.t === '/' || m.t === 'fn') return false;
    if (m.t === '+' || m.t === '-') return true;
    return contientSomme(m.a) || contientSomme(m.b);
  }
  function aplatirProduit(n) {
    var facteurs = [];
    (function aplatir(m) { m = sansSigne(m); if (m.t === '*') { aplatir(m.a); aplatir(m.b); } else facteurs.push(m.t === '^' ? sansParentheses(m.a) : m); })(n);
    return facteurs;
  }
  function raisonFacto(n, x, strict, reduits) {
    if (!FORMES.produit(n)) return 'produit';
    var facteurs = aplatirProduit(n), nombres = 0, puissX = 0;
    function coef(m) {                       // coefficient entier d'un monôme simple, sinon null
      if (estNombre(m)) return estEntier(m) ? Math.abs(evaluer(m, {})) : null;
      if (m.t === 'var' || m.t === '^') return 1;
      if (m.t === '*' && estNombre(m.a)) return estEntier(m.a) ? Math.abs(evaluer(m.a, {})) : null;
      return null;
    }
    for (var i = 0; i < facteurs.length; i++) {
      var f = sansSigne(facteurs[i]);
      if (estConstante(f)) {
        if (Math.abs(evaluer(f, {})) === 1) return 'un';
        nombres++; continue;
      }
      if (f.t === 'var' && f.n === x) puissX++;
      var ts = termes(f, 1);
      if (ts.length < 2) { if (reduits && contientSomme(f)) return 'reduire'; continue; }
      if (reduits && ts.some(function (t) { return contientSomme(t.n); })) return 'reduire';
      var degs = ts.map(function (t) { return degreMonome(t.n, x); }), vus = {};
      if (reduits) for (var j = 0; j < degs.length; j++) { if (degs[j] < 0) continue; if (vus[degs[j]]) return 'reduire'; vus[degs[j]] = true; }
      if (degs.some(function (d) { return d < 0; })) continue;
      if (Math.min.apply(null, degs) >= 1) return 'x';
      if (strict) {
        var cs = ts.map(function (t) { return coef(t.n); });
        if (cs.every(function (c) { return c !== null; }) && cs.reduce(pgcd) > 1) return 'entier';
      }
    }
    if (reduits && puissX > 1) return 'regrouper';
    if (reduits && nombres > 1) return 'regrouperN';      // 2 × 2(2x − 3) : seulement des nombres à regrouper
    return '';
  }
  function nbFacteurs(n) {                   // facteurs non constants, multiplicités comprises : (x − 5)² en compte 2
    n = sansSigne(n);
    if (n.t === '*') return nbFacteurs(n.a) + nbFacteurs(n.b);
    if (n.t === '^' && estEntier(n.b) && evaluer(n.b, {}) >= 1) return evaluer(n.b, {}) * nbFacteurs(n.a);
    if (n.t === '/' && estConstante(n.b)) return nbFacteurs(n.a);
    return estConstante(n) ? 0 : 1;
  }
  function canon(n) {                        // écriture d'une expression (pour reconnaître un piège de FORME écrit tel quel)
    switch (n.t) {
      case 'num': return String(n.v);
      case 'var': return n.n;
      case 'par': return canon(n.a);
      case 'neg': return '-' + canon(n.a);
      case 'fn': return n.nom + '(' + canon(n.a) + ')';
      case '=': return canon(n.a) + '=' + canon(n.b);
      default: return '(' + canon(n.a) + n.t + canon(n.b) + ')';
    }
  }
  function piegeForme(q, expr) {             // réponse égale mais mal écrite, prévue comme piège : son message
    if (!q.pieges) return '';
    var c = canon(expr);
    for (var i = 0; i < q.pieges.length; i++) {
      try { if (canon(lireTeX(q, q.pieges[i].si)) === c) return q.pieges[i].msg; } catch (e) {}
    }
    return '';
  }
  var MSG_FORME = {
    polynome: 'Le résultat est juste, mais l’expression n’est pas complètement développée et réduite.',
    affine: 'C’est la bonne droite, mais l’équation n’est pas sous la forme réduite y = mx + p.',
    puissance: 'C’est égal, mais on peut encore simplifier : une seule puissance.',
    produit: 'C’est égal, mais ce n’est pas une forme factorisée : on attend un produit.',
    factorise: 'C’est égal, mais ce n’est pas factorisé au maximum : un des facteurs se factorise encore.',
    factorisee: 'C’est égal, mais un des facteurs se factorise encore (x est encore en facteur).',
    reduire: 'C’est bien factorisé, mais chaque facteur doit être réduit : plus de parenthèses ni de termes semblables à l’intérieur d’un facteur.',
    regrouper: 'C’est égal, mais regroupe le coefficient et les puissances de x en un seul facteur (3x² et non 3x × x).',
    un: 'C’est égal, mais un facteur 1 (ou −1) ne factorise rien : il faut un vrai produit de facteurs.',
    pasfacto: 'C’est égal, mais ce n’est pas encore factorisé : un des facteurs se factorise encore.',
    quotient: 'C’est égal, mais on attend un seul quotient, avec un numérateur réduit.',
    decimal: 'C’est égal, mais il faut effectuer le calcul et donner un nombre.',
    fraction: 'C’est égal, mais il faut l’écrire sous forme d’une fraction irréductible (ou d’un entier).',
    nombre: 'C’est égal, mais il faut effectuer le calcul : un nombre décimal ou une fraction irréductible.',
    reduit: 'C’est égal, mais l’écriture peut encore être simplifiée.',
    radicaux: 'C’est égal, mais il faut l’écrire sous la forme a + b√c, avec la racine simplifiée (c le plus petit possible) et les calculs effectués.',
    scientifique: 'C’est égal, mais ce n’est pas une écriture scientifique a × 10ⁿ avec 1 ≤ a < 10.',
    pi: 'C’est égal, mais il faut effectuer le calcul : écris le résultat sous la forme k π (par exemple 12π).',
    angle: 'C’est égal, mais la fraction devant π doit être irréductible (et le calcul effectué).',
    trigo: 'C’est égal, mais on attend une écriture réduite, avec seulement cos x et sin x.',
    sansabs: 'C’est égal, mais écris le résultat sans barres de valeur absolue (et sans parenthèses).'
  };

  /* ======================= 2. Vérification d'une réponse ======================= */
  var ESSAIS = [-3.7, -1.3, -0.45, 0.35, 1.7, 2.6, 4.15, 7.9];
  var ESSAIS_POS = [0.35, 0.8, 1.3, 1.7, 2.6, 3.1, 4.15, 7.9];
  /* Suites (quiz TERM CH02, 18 nov. 2026) : avec l'option entiers d'une question (ou d'une case), la variable est un
     ENTIER naturel (n) : l'égalité est testée en n = 0, 1, …, 9 et 12 ((−2)ⁿ n'a pas de sens en n = 1,7 ; une valeur
     interdite, 1/n en 0, est sautée). Sans l'option, rien ne change. */
  var ESSAIS_N = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12];
  function listeVars(q) { var v = q.variable; return v == null ? [] : (Array.isArray(v) ? v : [v]); }
  /* bⁿ, b et n entiers, b ≥ 2 : n·ln b, sinon null (2nde calcul, 22 déc. 2026) */
  function logPuissance(n) {
    n = sansParentheses(n);
    if (n.t !== '^' || !estEntier(n.b)) return null;
    var b = sansParentheses(n.a);
    return b.t === 'num' && Number.isInteger(b.v) && b.v >= 2 ? evaluer(n.b, {}) * Math.log(b.v) : null;
  }
  function equivalentes(a, b, vars, positifs, entiers) {
    if (!vars.length) {                        // nombres : 2²⁰²⁴ ≠ 2²⁰²⁵ (tous deux « infinis » pour la machine), 7⁻²⁷ ≠ 7⁻¹⁵ et
      var la = logPuissance(a), lb = logPuissance(b);   // 4,27 × 10⁻¹¹ ≠ 4,27 × 10⁻¹⁰ (écart sous la tolérance absolue)
      if (la !== null && lb !== null) return Math.abs(la - lb) <= 1e-9 * Math.max(1, Math.abs(lb));
      var na = evaluer(a, {}), nb = evaluer(b, {});
      if (isFinite(na) && isFinite(nb) && nb !== 0 && Math.abs(nb) < 1e-3) return Math.abs(na - nb) <= 1e-8 * Math.abs(nb);
    }
    var ok = 0, E = entiers ? ESSAIS_N : positifs ? ESSAIS_POS : ESSAIS;
    for (var i = 0; i < E.length; i++) {
      var env = {};
      vars.forEach(function (v, j) { env[v] = entiers ? E[i] : E[(i + 3 * j) % E.length] + 0.11 * j; });
      var va = evaluer(a, env), vb = evaluer(b, env);
      if (!isFinite(vb)) { if (vb === va) ok++; continue; }
      if (!isFinite(va)) return false;
      if (Math.abs(va - vb) > 1e-8 * Math.max(1, Math.abs(vb))) return false;
      ok++;
    }
    return ok >= 4 || (vars.length === 0 && ok >= 1);
  }
  function nettoyer(q, latex) {               // retire un « % » ou une unité tapés en trop en fin de réponse
    latex = String(latex || '').trim();
    if (q.suffixe && /%/.test(q.suffixe)) latex = latex.replace(/\\%\s*$/, '');
    if (q.suffixe && /circ|°/.test(q.suffixe)) latex = latex.replace(/\^\{?\\circ\}?\s*$|°\s*$|\\degree\s*$/, '');
    return latex;
  }

  /* Nombre e (quiz TERM CH05, 16 nov. 2026) : avec l'option nombreE d'une question (ou d'une case), la lettre e tapée
     par l'élève (clavier de l'ordinateur, onglet abc) est le nombre d'Euler, comme la touche e^□ de l'onglet f(x)
     (\mathrm{e}) ; sans l'option, rien ne change (e reste une lettre). */
  function avecE(n) {
    if (!n || typeof n !== 'object') return n;
    if (n.t === 'var' && n.n === 'e') return { t: 'num', v: Math.E, cst: 'e' };
    var c = {}; for (var x in n) c[x] = (x === 'a' || x === 'b') ? avecE(n[x]) : n[x];
    return c;
  }
  function lireTeX(q, latex) { var a = analyser(latex); return q && q.nombreE ? avecE(a) : a; }
  /* Réponse en toutes lettres « aucun » (quiz TERM CH05 : « s'il n'y a pas de point d'inflexion, écrire aucun ») :
     question avec l'option aucun: true, ou attendu: 'aucun'. Le mot tapé (lettres, \text{…}, \mathrm{…}) est reconnu. */
  function motTape(latex) {
    var t = String(latex || '').replace(/\\(text|mathrm|textrm|operatorname|mathit)\s*/g, '').replace(/\\[,;:! ]|~|\s|[{}]/g, '');
    return /^[a-zA-ZÀ-ÿ]{3,}$/.test(t) ? t.toLowerCase() : '';
  }
  /* « aucune » (quiz TERM CH02, 18 nov. 2026 : « si la suite est géométrique, donner sa raison, sinon écrire aucune ») :
     attendu 'aucune' accepté comme 'aucun' ; aucun: 'aucune' (une chaîne) donne le mot des messages et le bouton « Aucune »
     sous le cadre (boutonAucun). */
  function motAucun(q) { return typeof q.aucun === 'string' ? q.aucun : /^aucune$/.test(String(q.attendu).trim()) ? 'aucune' : 'aucun'; }
  function verifierAucun(q, latex) {           // null : la question n'attend pas de mot ; sinon le résultat
    var attAucun = /^aucune?$/.test(String(q.attendu).trim()), lire = 'Écris un nombre, ou le mot « ' + motAucun(q) + ' ».';
    if (!q.aucun && !attAucun) return null;
    if (q.gauche) latex = String(latex || '').replace(new RegExp('^\\s*' + q.gauche + '\\s*=\\s*'), '');   // « x = aucun » (TERM CH05, 17 nov. 2026)
    var mot = motTape(latex);
    if (/^aucune?s?$/.test(mot)) return attAucun ? { etat: 'juste' } : { etat: 'faux', msg: q.indiceAucun || q.indiceFaux || '' };
    if (mot) return { etat: 'lecture', msg: lire };
    if (!attAucun) return null;
    try { lireTeX(q, nettoyer(q, latex)); } catch (e) { return { etat: 'lecture', msg: e.message === 'vide' ? lire : 'Je n’arrive pas à lire cette écriture.' }; }
    return { etat: 'faux', msg: q.indiceFaux || '' };
  }
  /* LIMITE d'une suite (quiz TERM CH02, 18 nov. 2026) : option limite: true d'une question « expr » (ou d'une case).
     L'élève tape +∞ ou −∞ (onglet ≤∈ℝ, ou « + » / « − » puis ∞), un nombre (forme de la question, « reduit » par défaut),
     ou le mot « aucune » si la suite n'a pas de limite (option aucun, ou attendu: 'aucune'). Messages : ∞ sans signe et
     calcul avec ∞ (gris, rien n'est jugé) ; mauvais signe de l'infini (indiceSigne) ; « aucune » alors que la suite a une
     limite (indiceAucun) ; valeur approchée d'une limite exacte ; les pièges valent aussi pour +∞ / −∞ (si: '+\\infty'). */
  var INF_P = { t: 'num', v: Infinity, infini: true }, INF_M = { t: 'neg', a: INF_P };
  function verifierLimite(q, latex) {
    var att = String(q.attendu).replace(/\s+|[{}]/g, ''), attAucun = /^aucune?$/.test(att), avecMot = !!(q.aucun || attAucun);
    var lire = 'Écris la limite : un nombre, +∞ ou −∞' + (avecMot ? ', ou le mot « ' + motAucun(q) + ' » si ' + (q.limiteDe || 'la suite') + ' n’a pas de limite' : '') + '.';
    latex = nettoyer(q, latex);
    var mot = motTape(latex);
    if (mot) {
      if (avecMot && /^aucune?s?$/.test(mot)) return attAucun ? { etat: 'juste' } : { etat: 'faux', msg: q.indiceAucun || (q.limiteDe ? 'Cette limite existe : cherche-la.' : 'Cette suite a une limite : cherche-la.') };
      return { etat: 'lecture', msg: lire };
    }
    var tk;
    try { tk = decouper(latex); } catch (e) { return { etat: 'lecture', msg: 'Je n’arrive pas à lire cette écriture.' }; }
    if (!tk.length || tk.indexOf('\\placeholder') >= 0) return { etat: 'lecture', msg: lire };
    var attInf = /^\+?\\infty$/.test(att) ? 1 : /^-\\infty$/.test(att) ? -1 : 0;
    if (tk.indexOf('\\infty') >= 0) {                     // un infini : +∞ ou −∞ SEUL
      var s = tk.filter(function (t) { return !/^[{}()]$/.test(t); }).join(''), m = /^([+-]*)\\infty$/.exec(s);
      if (!m) return { etat: 'lecture', msg: 'Écris +∞ ou −∞ seul : on ne calcule pas avec l’infini.' };
      if (!m[1]) return { etat: 'lecture', msg: 'Précise le signe : +∞ ou −∞.' };
      var sg = (m[1].match(/-/g) || []).length % 2 ? -1 : 1;
      if (sg === attInf) return { etat: 'juste' };
      var pg = piege(q, sg > 0 ? INF_P : INF_M, []);
      if (pg) return { etat: 'faux', msg: pg };
      if (attInf) return { etat: 'faux', msg: q.indiceSigne || 'Attention au signe de l’infini.' };
      return { etat: 'faux', msg: q.indiceFaux || '' };
    }
    if (attInf || attAucun) {                               // un nombre, alors que la limite est infinie (ou n'existe pas)
      var ex;
      try { ex = lireTeX(q, latex); } catch (e2) { return { etat: 'lecture', msg: e2.message === 'vide' ? lire : 'Je n’arrive pas à lire cette écriture.' }; }
      for (var v in variables(ex)) return { etat: 'faux', msg: 'Ta réponse contient la lettre ' + v + ' : une limite est un nombre, +∞ ou −∞.' };
      return { etat: 'faux', msg: piege(q, ex, []) || q.indiceFaux || '' };
    }
    var q2 = {}; for (var c in q) q2[c] = q[c];               // limite finie : comme une question « expr » (valeur, forme, pièges)
    q2.limite = false; q2.aucun = null; q2.variable = null; q2.entiers = false; q2.forme = q.forme || 'reduit';
    var r = verifierExpr(q2, latex);
    if (r.etat === 'faux' && (!r.msg || r.msg === q.indiceFaux)) {   // une valeur approchée d'une limite qui ne s'écrit pas en décimal court
      try {
        var a = lireTeX(q, latex), va = evaluer(a, {}), vb = evaluer(lireTeX(q, q.attendu), {});
        if (estDecimal(a) && isFinite(va) && isFinite(vb) && Math.abs(vb * 1e4 - Math.round(vb * 1e4)) > 1e-6 && Math.abs(va - vb) <= 0.01 * Math.max(1, Math.abs(vb)))
          return { etat: 'faux', msg: 'C’est une valeur approchée : donne la valeur exacte de la limite.' };
      } catch (e3) {}
    }
    return r;
  }
  /* SIGNE attendu (quiz TERM CH06, 9 déc. 2026 : tableau d'une dichotomie, « signe de f(a) ») : une case (ou une question
     « expr ») dont l'attendu est « + » ou « − » ; l'élève tape + ou − (le vrai moins « − » et « \\text{+} » acceptés).
     Autre écriture : message gris « Écris le signe + ou − » (rien n'est jugé) ; l'autre signe : faux (indiceFaux). */
  var SIGNE_SEUL = /^\s*(?:\\text\{\s*)?([+\-\u2212])(?:\s*\})?\s*$/;
  function signeDe(t) { var m = SIGNE_SEUL.exec(String(t == null ? '' : t)); return m ? (m[1] === '+' ? '+' : '-') : ''; }
  function estSigneAttendu(q) { return typeof q.attendu === 'string' && !!signeDe(q.attendu); }
  function verifierSigne(q, latex) {
    var t = String(latex || '').replace(/\\[,;:! ]|~/g, '').replace(/^\{+|\}+$/g, '').trim();
    if (!t) return { etat: 'lecture', msg: 'vide' };
    var s = signeDe(t);
    if (!s) return { etat: 'lecture', msg: 'Écris seulement le signe : + ou −.' };
    return s === signeDe(q.attendu) ? { etat: 'juste' } : { etat: 'faux', msg: q.indiceFaux || '' };
  }
  function verifierExpr(q, latex) {
    if (estSigneAttendu(q)) return verifierSigne(q, latex);
    if (q.forme === 'intervalle') return verifierIntervalles(q, latex);   // case qui attend UN intervalle (TERM CH06 : « F est continue sur □ et sur □ »)
    if (q.limite) return verifierLimite(q, latex);
    var arbre, ra = verifierAucun(q, latex);
    if (ra) return ra;
    latex = nettoyer(q, latex);
    try { arbre = lireTeX(q, latex); }
    catch (e) {
      return { etat: 'lecture', msg: e.message === 'vide' ? 'La réponse est incomplète : une case est restée vide.' : 'Je n’arrive pas à lire cette écriture. Vérifie les parenthèses et les cases.' };
    }
    var expr = arbre, vars = listeVars(q);
    if (arbre.t === '=') {
      var g = sansParentheses(arbre.a);
      if (!q.gauche || g.t !== 'var' || g.n !== q.gauche) {
        return { etat: 'faux', msg: q.gauche ? 'Le membre de gauche doit être ' + q.gauche + '.' : 'On attend une expression, pas une équation.' };
      }
      expr = arbre.b;
    } else if (q.gaucheObligatoire) {             // option gaucheGris (TERM CH05, 17 nov. 2026) : « y = » oublié = message gris, pas une erreur
      return { etat: q.gaucheGris ? 'lecture' : 'faux', msg: 'Écris une équation de la forme ' + q.gauche + ' = …' };
    }
    var vu = variables(expr);
    for (var v in vu) {
      if (vars.indexOf(v) < 0) return { etat: 'faux', msg: v === q.gauche ? 'Il reste ' + v + ' dans le membre de droite.' : 'Ta réponse contient la lettre ' + v + ', qui n’a rien à faire ici.' };
    }
    var attendu = lireTeX(q, q.attendu);
    var egal;
    if (q.tolerance != null) {
      var va = evaluer(expr, {}), vb = evaluer(attendu, {});
      egal = isFinite(va) && Math.abs(va - vb) <= q.tolerance + 1e-12;
    } else egal = equivalentes(expr, attendu, vars, q.positifs, q.entiers);
    if (!egal) {
      var pg = piege(q, expr, vars);
      if (!pg && q.forme === 'radicaux' && estDecimal(expr) && !vars.length) {   // 2,1 pour 8 − 4√3 (21 nov. 2026)
        var vr = evaluer(expr, {}), ve = evaluer(attendu, {});
        if (isFinite(ve) && Math.abs(vr - ve) <= 0.01 * Math.max(1, Math.abs(ve))) return { etat: 'faux', msg: 'C’est une valeur approchée : donne la valeur exacte (avec la racine carrée).' };
      }
      return { etat: 'faux', msg: pg || q.indiceFaux || '' };
    }
    var forme = q.forme || 'libre';
    var facto = forme === 'factorise' || forme === 'factorisee';
    /* forme: true : réponse ÉGALE à l'attendu mais mal écrite (lu par la revue finale d'un quiz noté, option revueForme) */
    if (!FORMES[forme](expr, vars[0], q)) {
      var pf = piegeForme(q, expr);                // une mauvaise écriture prévue comme piège : son message (15 nov. 2026)
      if (pf) return { etat: 'faux', msg: pf, forme: true };
      if (facto) {
        var rf = raisonFacto(expr, vars[0], forme === 'factorise', q.facteursReduits);
        if (rf === 'un') return { etat: 'faux', msg: MSG_FORME.un, forme: true };
        if (q.facteursReduits && rf === 'regrouperN') {      // le message ne parle que des nombres (« 2 × 2 = 4 »)
          var ns = aplatirProduit(expr).map(sansSigne).filter(estConstante).map(function (m) { return evaluer(m, {}); });
          var pr = ns.reduce(function (a, b) { return a * b; }, 1), f = function (v) { return String(Math.round(v * 1e6) / 1e6).replace('.', ','); };
          return { etat: 'faux', msg: 'C’est égal, mais regroupe les nombres en un seul coefficient : ' + ns.map(f).join(' × ') + ' = ' + f(pr) + '.', forme: true };
        }
        if (q.facteursReduits && (rf === 'produit' || rf === 'reduire' || rf === 'regrouper')) return { etat: 'faux', msg: MSG_FORME[rf], forme: true };
      }
      var mf = forme === 'factorise' && !FORMES.produit(expr) ? MSG_FORME.produit : MSG_FORME[forme];
      return { etat: 'faux', msg: q.indiceForme || mf || 'Le résultat est juste, mais pas écrit sous la forme demandée.', forme: true };
    }
    if (facto) {                                   // vraiment factorisé : au moins autant de facteurs que l'attendu
      var na = nbFacteurs(analyser(q.attendu));
      if (nbFacteurs(expr) < na) return { etat: 'faux', msg: piegeForme(q, expr) || MSG_FORME.pasfacto, forme: true };
    }
    return { etat: 'juste' };
  }
  function piege(q, expr, vars) {             // erreurs classiques prévues : message dédié
    if (!q.pieges) return '';
    for (var i = 0; i < q.pieges.length; i++) {
      try { if (equivalentes(expr, lireTeX(q, q.pieges[i].si), vars, q.positifs, q.entiers)) return q.pieges[i].msg; } catch (e) {}
    }
    return '';
  }

  /* ----- plusieurs cadres dans une phrase ----- */
  function verifierCases(q, latexs) {
    // TOUTES les cases d'abord (relecture du 16 nov. 2026) : une case vide ou illisible n'est pas une erreur ; on ne juge
    // rien tant que tout n'est pas rempli (sinon une 1re case fausse enregistrait 0 en quiz noté, et « Remplis toutes les
    // cases » trahissait qu'elle était juste)
    for (var i0 = 0; i0 < q.cases.length; i0++) {
      var c0 = q.cases[i0], l0 = latexs[i0], r0 = String(l0 || '').trim() ? verifierExpr({ attendu: c0.attendu, forme: c0.forme === 'intervalle' ? 'intervalle' : 'libre', variable: c0.variable, nombreE: c0.nombreE || q.nombreE,
        entiers: c0.entiers || q.entiers, limite: c0.limite, aucun: c0.aucun }, l0) : { etat: 'lecture', msg: 'vide' };
      if (r0.etat === 'lecture') return { etat: 'lecture', msg: /vide/.test(r0.msg) ? 'Remplis toutes les cases.' : r0.msg };
    }
    if (q.variantes) for (var vi = 0; vi < q.variantes.length; vi++) {   // autre remplissage juste ((x − 3)² au lieu de (x + 3)², 15 nov. 2026)
      var qv = { cases: q.cases.map(function (c, j) { var o = {}; for (var a in c) o[a] = c[a]; o.attendu = q.variantes[vi][j]; return o; }) };
      if (verifierCases(qv, latexs).etat === 'juste') return { etat: 'juste' };
    }
    if (q.cases.length === 2 && latexs.every(function (l) { return String(l || '').trim(); })) {   // deux valeurs inversées ?
      var inv = [latexs[1], latexs[0]], tout = true;
      for (var j = 0; j < 2; j++) {
        var cj = q.cases[j];
        if (verifierExpr({ attendu: cj.attendu, forme: cj.forme || 'nombre', variable: cj.variable, tolerance: cj.tolerance, suffixe: cj.suffixe, nombreE: cj.nombreE || q.nombreE,
          entiers: cj.entiers || q.entiers, limite: cj.limite, aucun: cj.aucun }, inv[j]).etat !== 'juste') tout = false;
      }
      if (tout && verifierExpr({ attendu: q.cases[0].attendu, forme: 'libre', variable: q.cases[0].variable, nombreE: q.cases[0].nombreE || q.nombreE, entiers: q.cases[0].entiers || q.entiers,
        limite: q.cases[0].limite, aucun: q.cases[0].aucun }, latexs[0]).etat !== 'juste') return { etat: 'faux', msg: 'Les deux valeurs sont justes, mais inversées.' };
    }
    for (var i = 0; i < q.cases.length; i++) {
      var c = q.cases[i];
      var sq = { attendu: c.attendu, forme: c.forme || 'nombre', variable: c.variable, tolerance: c.tolerance, suffixe: c.suffixe, pieges: c.pieges, nombreE: c.nombreE || q.nombreE,
        entiers: c.entiers || q.entiers, limite: c.limite, aucun: c.aucun, indiceSigne: c.indiceSigne, indiceAucun: c.indiceAucun, limiteDe: c.limiteDe };
      var r = verifierExpr(sq, latexs[i]);
      if (r.etat === 'lecture') return { etat: 'lecture', msg: /vide/.test(r.msg) || !String(latexs[i] || '').trim() ? 'Remplis toutes les cases.' : r.msg };
      if (r.etat !== 'juste') {
        if (!r.msg && q.cases.length > 1) r.msg = (c.nom ? 'La case « ' + c.nom + ' »' : 'La case n° ' + (i + 1)) + ' n’est pas juste.';
        return { etat: 'faux', msg: r.msg || q.indiceFaux || '' };
      }
    }
    return { etat: 'juste' };
  }

  /* Quiz NOTÉ (M. Colin, 16 nov. 2026, quiz de Seconde CH03) : une question à plusieurs cases (« compléter une égalité »)
     rapporte la part de ses cases justes, comme un exercice en plusieurs questions ; avec des remplissages justes
     différents (variantes), le meilleur compte. Tableaux et arbres à remplir : même barème (M. Colin, 16 nov. 2026,
     quiz 1ère CH03 : « Oui tu fais au prorata »), voir detailGrille / pointsReponse. */
  function detailCases(q, latexs) {                 // case par case (true = juste), pour le meilleur remplissage
    var rem = [q.cases.map(function (c) { return c.attendu; })].concat(q.variantes || []), mieux = null;
    rem.forEach(function (att) {
      var d = q.cases.map(function (c, j) {
        try { return verifierExpr({ attendu: att[j], forme: c.forme || 'nombre', variable: c.variable, tolerance: c.tolerance, suffixe: c.suffixe, nombreE: c.nombreE || q.nombreE,
          entiers: c.entiers || q.entiers, limite: c.limite, aucun: c.aucun }, latexs[j]).etat === 'juste'; } catch (e) { return false; }
      });
      if (!mieux || d.filter(Boolean).length > mieux.filter(Boolean).length) mieux = d;
    });
    return mieux || [];
  }
  function pointsCases(q, latexs) {
    var n = q.cases.length;
    return n ? detailCases(q, latexs).filter(Boolean).length / n : 0;
  }

  /* ----- ensemble de solutions { a ; b } ----- */
  function verifierEnsemble(q, latex) {
    var s = String(latex || '').replace(/^\s*S\s*=\s*/, '').replace(/^\\(\{|lbrace)|\\(\}|rbrace)$/g, '').trim();
    s = s.replace(/^\\left\\(\{|lbrace)|\\right\\(\}|rbrace)$/g, '').trim();
    if (!s) return { etat: 'lecture', msg: 'Écris les solutions, séparées par un point-virgule « ; ».' };
    var morceaux = s.split(';').map(function (m) { return m.trim(); });
    if (morceaux.some(function (m) { return !m; })) return { etat: 'lecture', msg: 'Il y a un « ; » en trop, ou une valeur manquante entre deux « ; ».' };
    var vals = [], formes = [];
    try {
      morceaux.forEach(function (m) {
        if (/[a-zA-Z]\s*=|\\le|\\ge|</.test(m.replace(/\\(sqrt|frac|dfrac|infty|pi)/g, ''))) throw new Erreur('egal');
        var a = analyser(m); vals.push(evaluer(a, {})); formes.push(a);
      });
    } catch (e) {
      return { etat: 'lecture', msg: e.message === 'egal' ? 'Écris seulement les valeurs, séparées par « ; » (pas « x = … »).' : 'Je n’arrive pas à lire une des valeurs.' };
    }
    if (vals.some(function (v) { return !isFinite(v); })) return { etat: 'lecture', msg: 'Je n’arrive pas à lire une des valeurs.' };
    var att = q.valeurs.map(function (l) { return typeof l === 'number' ? l : valeurDe(l); });
    function pres(a, b) { return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)); }
    for (var i = 0; i < vals.length; i++) for (var j = i + 1; j < vals.length; j++) if (pres(vals[i], vals[j])) return { etat: 'faux', msg: 'Une même valeur est écrite deux fois.' };
    if (q.dans) {                                  // équation trigonométrique : solution juste, mais hors de l'intervalle de l'énoncé (Première CH08)
      var I = lireIntervalles(q.dans)[0], hors = vals.filter(function (v) { return (I.fa ? v < I.a - 1e-9 : v <= I.a + 1e-9) || (I.fb ? v > I.b + 1e-9 : v >= I.b - 1e-9); });
      if (hors.length) return { etat: 'faux', msg: (hors.length > 1 ? 'Des valeurs ne sont pas' : 'Une valeur n’est pas') + ' dans l’intervalle de l’énoncé : on cherche les solutions de \\(' + q.dans + '\\) seulement.' };
    }
    var dedans = vals.filter(function (v) { return att.some(function (a) { return pres(v, a); }); }).length;
    if (dedans === att.length && vals.length === att.length) {
      var forme = q.forme || 'reduit';
      for (var k = 0; k < formes.length; k++) if (!FORMES[forme](formes[k])) return { etat: 'faux', msg: q.indiceForme || 'Les solutions sont justes, mais une des valeurs peut encore être simplifiée.' };
      return { etat: 'juste' };
    }
    var pgv = (q.piegesValeurs || []).filter(function (p) {        // erreur prévue : sin lu au lieu de cos, signe… (Première CH08)
      var x = p.valeurs.map(valeurDe); return x.length === vals.length && x.every(function (a) { return vals.some(function (v) { return pres(v, a); }); });
    })[0];
    if (pgv) return { etat: 'faux', msg: pgv.msg };
    if (dedans === vals.length && vals.length < att.length) return { etat: 'faux', msg: 'Ce que tu as écrit est juste, mais il manque ' + (att.length - vals.length > 1 ? 'des solutions.' : 'une solution.') };
    if (dedans === att.length) return { etat: 'faux', msg: 'Il y a une valeur en trop.' };
    return { etat: 'faux', msg: q.indiceFaux || (dedans ? 'Une partie seulement est juste.' : '') };
  }

  /* ----- intervalles : ]a ; b] ∪ [c ; +∞[ ----- */
  function lireIntervalles(latex) {
    var s = String(latex || '').replace(/^\s*S\s*=\s*/, '');
    var tk = decouper(s);
    if (tk.length === 1 && tk[0] === '\\varnothing') return [];
    if (/^(\\mathbb\{R\}|\\R|\\Reals|ℝ)$/.test(tk.join(''))) return [{ a: -Infinity, b: Infinity, fa: false, fb: false }];   // ℝ (quiz TERM CH05)
    if (!tk.length) throw new Erreur('vide');
    var parts = [[]];
    tk.forEach(function (t) { if (t === '\\cup') parts.push([]); else parts[parts.length - 1].push(t); });
    return parts.map(function (p) {
      if (p.length < 5) throw new Erreur('lecture');
      var o = p[0], f = p[p.length - 1];
      if ((o !== '[' && o !== ']') || (f !== '[' && f !== ']')) throw new Erreur('crochet');
      var corps = p.slice(1, -1), prof = 0, k = -1;
      for (var i = 0; i < corps.length; i++) {
        var t = corps[i];
        if (t === '(' || t === '{') prof++; else if (t === ')' || t === '}') prof--;
        else if (t === ';' && prof === 0) { k = i; break; }
      }
      if (k < 0) throw new Erreur('pointvirgule');
      var a = evaluer(analyserTk(corps.slice(0, k)), {}), b = evaluer(analyserTk(corps.slice(k + 1)), {});
      if (isNaN(a) || isNaN(b)) throw new Erreur('lecture');
      return { a: a, b: b, fa: o === '[', fb: f === ']' };
    });
  }
  function verifierIntervalles(q, latex) {
    var r;
    try { r = lireIntervalles(latex); }
    catch (e) {
      var m = { vide: 'Écris l’ensemble des solutions.', crochet: 'Chaque intervalle commence et finit par un crochet [ ou ].', pointvirgule: 'Sépare les deux bornes d’un intervalle par « ; ».' }[e.message];
      if (/\\le|\\ge|<|>/.test(latex || '')) m = 'Écris l’ensemble des solutions sous forme d’intervalle(s), par exemple ]−∞ ; 3].';
      return { etat: 'lecture', msg: m || 'Je n’arrive pas à lire cette écriture d’intervalle.' };
    }
    var att = lireIntervalles(q.attendu);
    // borne infinie : égalité exacte (21 nov. 2026 : |0 − (−∞)| ≤ 1e-9 × ∞ était vrai, « ]0 ; 1] » passait pour « ]−∞ ; 1] »)
    function pres(a, b) { return a === b || (isFinite(a) && isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b))); }
    for (var i = 0; i < r.length; i++) {
      if (!(r[i].a < r[i].b)) return { etat: 'faux', msg: 'Dans un intervalle, la plus petite borne s’écrit à gauche.' };
      if ((r[i].a === -Infinity && r[i].fa) || (r[i].b === Infinity && r[i].fb)) return { etat: 'faux', msg: 'Du côté de l’infini, le crochet est toujours ouvert.' };
    }
    r.sort(function (u, v) { return u.a - v.a; });
    var pgi = (q.piegesIntervalles || []).filter(function (p) {      // erreur prévue (2nde CH01 : la réunion donnée pour l'intersection)
      var x; try { x = lireIntervalles(p.si); } catch (e) { return false; }
      return x.length === r.length && x.every(function (m, i) { return pres(m.a, r[i].a) && pres(m.b, r[i].b) && m.fa === r[i].fa && m.fb === r[i].fb; });
    })[0];
    if (pgi && !(r.length === att.length && att.every(function (m, i) { return pres(m.a, r[i].a) && pres(m.b, r[i].b) && m.fa === r[i].fa && m.fb === r[i].fb; })))
      return { etat: 'faux', msg: pgi.msg };
    if (r.length !== att.length) {
      if (r.length < att.length) return { etat: 'faux', msg: att.length - r.length > 0 && r.every(function (x) { return att.some(function (y) { return pres(x.a, y.a) && pres(x.b, y.b); }); }) ? 'Il manque un intervalle (réunion « ∪ »).' : (q.indiceFaux || '') };
      return { etat: 'faux', msg: q.indiceFaux || 'Il y a trop d’intervalles.' };
    }
    if (q.dans) { var Id = lireIntervalles(q.dans)[0]; if (r.some(function (x) { return x.a < Id.a - 1e-9 || x.b > Id.b + 1e-9; })) return { etat: 'faux', msg: 'Une borne sort de l’intervalle de l’énoncé : on cherche les solutions de \\(' + q.dans + '\\) seulement.' }; }
    for (var j = 0; j < att.length; j++) if (!pres(r[j].a, att[j].a) || !pres(r[j].b, att[j].b)) return { etat: 'faux', msg: q.indiceFaux || 'Les bornes ne sont pas les bonnes.' };
    for (var k = 0; k < att.length; k++) if (r[k].fa !== att[k].fa || r[k].fb !== att[k].fb) return { etat: 'faux', msg: 'Les bornes sont justes : vérifie les crochets (chaque borne est-elle comprise ou non ?).' };
    return { etat: 'juste' };
  }

  /* ----- comparaison : a □ b ----- */
  function verifierComparer(q, latex) {
    var tk;
    try { tk = decouper(String(latex || '')); } catch (e) { tk = ['?']; }
    if (!tk.length) return { etat: 'lecture', msg: 'Tape le symbole <, > ou = dans la case.' };
    if (tk.length !== 1 || ['<', '>', '=', '\\le', '\\ge', '\\ne'].indexOf(tk[0]) < 0) return { etat: 'lecture', msg: 'Tape seulement un symbole : <, > ou =.' };
    var s = tk[0];
    if (s === q.attendu) return { etat: 'juste' };
    if ((s === '\\le' && q.attendu === '<') || (s === '\\ge' && q.attendu === '>')) return { etat: 'faux', msg: 'C’est presque ça : mais les deux nombres ne sont pas égaux, une inégalité stricte est attendue.' };
    if (s === '\\ne') return { etat: 'faux', msg: 'C’est vrai, mais on veut savoir lequel est le plus grand.' };
    return { etat: 'faux', msg: q.indiceFaux || '' };
  }

  /* ----- tableaux de signes et de variations : état lu dans le tableau ----- */
  function verifierTableau(q, e) {
    if (e && e.erreur) return { etat: 'lecture', msg: e.erreur };
    var b = (q.bornes || [-Infinity, Infinity]).map(nbTableau);   // bornes en nombres ou en LaTeX (« +\\infty » : ]0 ; +∞[, TERM CH06)
    if (!(Math.abs(e.gauche - b[0]) < 1e-9 || e.gauche === b[0]) || !(Math.abs(e.droite - b[1]) < 1e-9 || e.droite === b[1]))
      return { etat: 'faux', msg: q.bornes ? 'Les extrémités de la ligne des x sont les bornes de l’intervalle d’étude.' : 'Regarde les extrémités de la ligne des x.' };
    var vals = e.valeurs;
    var tous = [e.gauche].concat(vals, [e.droite]);
    for (var i = 1; i < tous.length; i++) if (!(tous[i] > tous[i - 1])) return { etat: 'faux', msg: 'Les valeurs de x doivent être rangées dans l’ordre croissant.' };
    var att = q.valeurs.map(nbTableau);
    var memes = vals.length === att.length && vals.every(function (v, i) { return Math.abs(v - att[i]) < 1e-9; });
    if (!memes) return { etat: 'faux', msg: q.type === 'variations' ? 'Les valeurs placées sur la ligne des x ne sont pas les bonnes (on y met les x où le sens de variation change).' : 'Les valeurs placées sur la ligne des x ne sont pas les bonnes.' };
    if (q.type === 'variations') {
      var ls = q.ligneSigne;                        // ligne « signe de f′(x) » (quiz TERM CH05) : vérifiée avant les flèches
      if (ls) {
        for (var t0 = 0; t0 < att.length; t0++) if (e.traits[t0] !== ls.traits[t0]) return { etat: 'faux', msg: 'Ligne du signe : vérifie les traits sous les valeurs de x.' };
        if (e.signes.some(function (sg) { return !sg; })) return { etat: 'faux', msg: 'Il reste des signes à placer.' };
        for (var k0 = 0; k0 < e.signes.length; k0++) if (e.signes[k0] !== ls.signes[k0]) return { etat: 'faux', msg: 'Il y a une erreur dans les signes.' };
      }
      if (e.fleches.some(function (f) { return !f; })) return { etat: 'faux', msg: 'Il reste des flèches à placer.' };
      for (var f = 0; f < e.fleches.length; f++) if (e.fleches[f] !== q.fleches[f]) return { etat: 'faux', msg: 'Il y a une erreur dans le sens des flèches.' };
      // images au bout des flèches ; une LIMITE (+∞, −∞ ou un nombre) à une borne infinie ou ouverte (quiz TERM CH06,
      // 9 déc. 2026 : q.images[0] ou le dernier non nul pour une borne infinie ; « +\\infty » accepté partout)
      var bb = b, nI = q.images.length;
      var lim = q.images.some(function (v, j) { return v != null && (!isFinite(nbTableau(v)) || (j === 0 && !isFinite(bb[0])) || (j === nI - 1 && !isFinite(bb[1]))); });
      for (var m = 0; m < q.images.length; m++) {
        if (q.images[m] == null) continue;
        var ei = e.images[m], ai = nbTableau(q.images[m]);
        if (ei == null || (typeof ei === 'number' && isNaN(ei))) return { etat: 'lecture', msg: lim ? 'Écris les images au bout des flèches, et les limites aux bornes.' : 'Écris les images sous chaque valeur de x (au bout des flèches).' };
        if (isFinite(ai) && isFinite(ei) ? Math.abs(ei - ai) > 1e-9 : ei !== ai)
          return { etat: 'faux', msg: lim ? 'Les flèches sont justes : vérifie les valeurs et les limites écrites au bout des flèches.' : 'Les flèches sont justes : vérifie les valeurs écrites au bout des flèches.' };
      }
      return { etat: 'juste' };
    }
    var ligne = q.ligne;
    for (var t = 0; t < att.length; t++) if (e.traits[t] !== ligne.traits[t]) return { etat: 'faux', msg: 'Vérifie les traits sous les valeurs de x.' };
    if (e.signes.some(function (sg) { return !sg; })) return { etat: 'faux', msg: 'Il reste des signes à placer.' };
    for (var k = 0; k < e.signes.length; k++) if (e.signes[k] !== ligne.signes[k]) return { etat: 'faux', msg: 'Il y a une erreur dans les signes.' };
    return { etat: 'juste' };
  }

  /* ----- repère : points placés par l'élève ----- */
  function verifierRepere(q, pts) {
    function pres(a, b) { return Math.abs(a - b) < 1e-9; }
    if (q.mode === 'graduee') {
      if (!pts.length) return { etat: 'lecture', msg: 'Touche la droite graduée pour placer le point.' };
      if (pres(pts[0][0], q.point)) return { etat: 'juste' };
      if (pres(pts[0][0], -q.point)) return { etat: 'faux', msg: 'Attention au signe : regarde de quel côté de 0 se trouve le point.' };
      return { etat: 'faux', msg: q.indiceFaux || 'Compte bien les graduations : que vaut une graduation ?' };
    }
    if (q.mode === 'point') {
      if (!pts.length) return { etat: 'lecture', msg: 'Touche le quadrillage pour placer le point.' };
      var p = pts[0], a = q.point;
      if (pres(p[0], a[0]) && pres(p[1], a[1])) return { etat: 'juste' };
      if (pres(p[0], a[1]) && pres(p[1], a[0])) return { etat: 'faux', msg: 'Tu as inversé abscisse et ordonnée : l’abscisse se lit sur l’axe horizontal.' };
      if (pres(p[0], a[0])) return { etat: 'faux', msg: 'L’abscisse est juste, vérifie l’ordonnée.' };
      if (pres(p[1], a[1])) return { etat: 'faux', msg: 'L’ordonnée est juste, vérifie l’abscisse.' };
      return { etat: 'faux', msg: q.indiceFaux || '' };
    }
    // droite : deux points distincts
    if (pts.length < 2) return { etat: 'lecture', msg: 'Place deux points de la droite (touche le quadrillage deux fois).' };
    var A = pts[0], B = pts[1], d = q.droite;
    if (pres(A[0], B[0]) && pres(A[1], B[1])) return { etat: 'lecture', msg: 'Les deux points sont confondus : place-les à deux endroits différents.' };
    if (d.x != null) return (pres(A[0], d.x) && pres(B[0], d.x)) ? { etat: 'juste' } : { etat: 'faux', msg: q.indiceFaux || '' };
    function sur(P) { return pres(P[1], d.m * P[0] + d.p); }
    if (sur(A) && sur(B)) return { etat: 'juste' };
    if (pres(A[0], B[0])) return { etat: 'faux', msg: 'Ta droite est verticale : ce n’est pas la représentation d’une fonction affine.' };
    var m = (B[1] - A[1]) / (B[0] - A[0]), p = A[1] - m * A[0];
    if (pres(m, d.m)) return { etat: 'faux', msg: 'Le coefficient directeur est bon : vérifie l’ordonnée à l’origine.' };
    if (pres(p, d.p)) return { etat: 'faux', msg: 'Elle coupe bien l’axe des ordonnées au bon endroit : vérifie le coefficient directeur.' };
    return { etat: 'faux', msg: q.indiceFaux || '' };
  }

  /* ======================= 2 bis. Types des quiz de chapitre : vérification (1ère CH03, 14 nov. 2026) ======================= */
  /* qcm, vf (vrai / faux), associer, tableau (double entrée à remplir), arbre (pondéré, à compléter), exercice (plusieurs
     questions sur un même énoncé). Format des questions : docs/quiz/1ere-ch03/CONTRAT.md de l'atelier.
     verifierReponse(q, rep) vérifie TOUS les types, sans toucher à la page ; rep a le format de reponseAttendue(q) :
     expr, intervalles, comparer : LaTeX ; cases, tableau, arbre : liste de LaTeX (une par case) ; ensemble : « a;b » ;
     coords : [x, y] ; signes, variations : état du tableau ; repere : points ; qcm : indice (ou liste avec bonnes) ;
     vf : true / false ; associer : un indice de « droite » par ligne ; exercice : la liste des réponses des parties.
     Résultat : { etat: 'juste' | 'faux' | 'lecture', msg, … } (+ faux : cases ou lignes fausses, fige : plus d'essai). */
  var CASE_SEULE = /^\{(\d+)\}$/;              // une cellule, une étiquette de branche, un chemin : « {k} » = case n° k
  function caseDe(s) { var m = CASE_SEULE.exec(String(s == null ? '' : s).trim()); return m ? +m[1] : -1; }
  function valeurTeX(s) {                       // nombre écrit (LaTeX, ou HTML avec \( \)) ; NaN si ce n'en est pas un
    s = String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/\\\(|\\\)/g, ' ').replace(/&nbsp;/g, ' ').trim();
    if (!s) return NaN;
    try { var v = evaluer(analyser(s), {}); return isFinite(v) ? v : NaN; } catch (e) { return NaN; }
  }
  function sansReponse(x) { return x == null || x === '' || (typeof x === 'string' && !x.trim()) || (typeof x === 'number' && x < 0); }
  function caseVerif(c) {                       // une case (tableau, arbre) vérifiée comme une question « expr »
    return { attendu: c.attendu, forme: c.forme || 'nombre', variable: c.variable, tolerance: c.tolerance, suffixe: c.suffixe, pieges: c.pieges, positifs: c.positifs, nombreE: c.nombreE,
      entiers: c.entiers, limite: c.limite, aucun: c.aucun, indiceSigne: c.indiceSigne, indiceAucun: c.indiceAucun, limiteDe: c.limiteDe, indiceFaux: c.indiceFaux };
  }
  function estVraiFaux(q) { return q.droite && q.droite.length === 2 && /^vrai$/i.test(String(q.droite[0]).trim()) && /^faux$/i.test(String(q.droite[1]).trim()); }

  /* ----- QCM : une bonne réponse (bonne), ou plusieurs (bonnes) ----- */
  function verifierQcm(q, rep) {
    if (q.bonnes) {
      var ch = (Array.isArray(rep) ? rep : sansReponse(rep) ? [] : [rep]).map(Number);
      if (!ch.length) return { etat: 'lecture', msg: 'Coche au moins une réponse.' };
      var fausses = ch.filter(function (i) { return q.bonnes.indexOf(i) < 0; }).length;
      if (fausses) return { etat: 'faux', msg: fausses > 1 ? 'Des réponses cochées sont fausses.' : 'Une des réponses cochées est fausse.' };
      if (q.bonnes.some(function (i) { return ch.indexOf(i) < 0; })) return { etat: 'faux', msg: 'Il manque au moins une bonne réponse.' };
      return { etat: 'juste' };
    }
    var i = Array.isArray(rep) ? rep[0] : rep;
    if (sansReponse(i)) return { etat: 'lecture', msg: 'Choisis une réponse.' };
    i = +i;
    if (i === q.bonne) return { etat: 'juste' };
    var m = q.messages ? q.messages[i] : '';
    return { etat: 'faux', msg: m || 'Ce n’est pas la bonne réponse.', choix: i };
  }

  /* ----- vrai / faux : une seule tentative (avec deux choix, la seconde serait devinée) ----- */
  function verifierVf(q, rep) {
    if (typeof rep === 'string') rep = /^\s*v/i.test(rep) ? true : /^\s*f/i.test(rep) ? false : null;
    if (rep !== true && rep !== false) return { etat: 'lecture', msg: 'Choisis « Vrai » ou « Faux ».' };
    return rep === !!q.attendu ? { etat: 'juste' } : { etat: 'faux', msg: 'Ce n’est pas la bonne réponse.', fige: true };
  }

  /* ----- associer : un choix de « droite » par ligne de « gauche » ----- */
  /* Plusieurs assemblages justes (quiz TERM CH02, relecture du 19 nov. 2026 : « On sait que A et B » vaut « On sait que B et
     A ») : q.variantes = [autre attendu, …], comme les variantes des questions à cases ; le jugement se fait contre l'assemblage
     le plus proche de la réponse (lignes rouges et message du piège comptés par rapport à lui). */
  function attenduAssocier(q, rep) {
    var atts = [q.attendu].concat(q.variantes || []), mieux = q.attendu, nf = Infinity;
    if (!rep) return mieux.slice();
    atts.forEach(function (att) {
      var f = 0; for (var i = 0; i < q.gauche.length; i++) if (+rep[i] !== att[i]) f++;
      if (f < nf) { nf = f; mieux = att; }
    });
    return mieux.slice();
  }
  function verifierAssocier(q, rep) {
    var n = q.gauche.length, vides = 0, faux = [], i;
    for (i = 0; i < n; i++) if (sansReponse(rep[i])) vides++;
    if (vides && q.blocs) return { etat: 'lecture', msg: vides === n ? 'Place un bloc après chaque mot de la démonstration.' : 'Il reste ' + (vides > 1 ? vides + ' places vides' : 'une place vide') + ' dans la démonstration.' };
    if (vides) return { etat: 'lecture', msg: vides === n ? 'Associe chaque ligne à une réponse.' : 'Il reste ' + (vides > 1 ? vides + ' lignes' : 'une ligne') + ' sans réponse.' };
    var att = attenduAssocier(q, rep);
    for (i = 0; i < n; i++) if (+rep[i] !== att[i]) faux.push(i);
    if (!faux.length) return { etat: 'juste' };
    var msg = '';
    (q.messages || []).some(function (m) { if (faux.indexOf(m.g) >= 0 && +rep[m.g] === m.d) { msg = m.msg; return true; } return false; });
    if (!msg && q.blocs) msg = faux.length === 1 ? 'Un bloc sur ' + n + ' n’est pas le bon (en rouge).' : faux.length + ' blocs sur ' + n + ' ne sont pas les bons (en rouge).';
    if (!msg) {
      var mot = estVraiFaux(q) ? 'réponse' : 'association';
      msg = faux.length === 1 ? 'Une ' + mot + ' sur ' + n + ' n’est pas juste (en rouge).' : faux.length + ' ' + mot + 's sur ' + n + ' ne sont pas justes (en rouge).';
    }
    return { etat: 'faux', msg: msg, faux: faux };
  }

  /* ----- tableau à double entrée, arbre pondéré : une case par {k} ----- */
  function verifierGrille(q, rep, genre) {
    var vides = [], illisibles = [], faux = [], msgCase = '';
    q.cases.forEach(function (c, k) {
      var l = rep[k];
      if (sansReponse(l)) { vides.push(k); return; }
      var r = verifierExpr(caseVerif(c), l);
      if (r.etat === 'lecture') illisibles.push(k);
      else if (r.etat !== 'juste') { faux.push(k); if (!msgCase && r.msg) msgCase = r.msg; }
    });
    if (vides.length) return { etat: 'lecture', msg: 'Remplis toutes les cases.', vides: vides };
    if (illisibles.length) return { etat: 'lecture', msg: illisibles.every(function (k) { return estSigneAttendu(q.cases[k]); })   // cases « signe » (TERM CH06)
      ? 'Écris seulement le signe dans ' + (illisibles.length > 1 ? 'les cases en question' : 'la case du signe') + ' : + ou −.'
      : 'Je n’arrive pas à lire ' + (illisibles.length > 1 ? 'certaines cases' : 'une des cases') + ' : vérifie l’écriture.', illisibles: illisibles };
    if (!faux.length) return { etat: 'juste' };
    if (q.variantes && detailGrille(q, rep).every(Boolean)) return { etat: 'juste' };   // autre remplissage juste (variantes)
    // ordre des messages : piège ou forme d'une case, puis la cohérence (totaux, somme 1, produit le long d'un chemin), puis le compte
    var msg = msgCase || (genre === 'arbre' ? incoherenceArbre(q.arbre, rep, faux) : incoherenceTableau(q.tableau, rep));
    if (!msg) msg = faux.length === 1 ? 'Une valeur n’est pas juste (en rouge).' : faux.length + ' valeurs ne sont pas justes (en rouge).';
    return { etat: 'faux', msg: msg, faux: faux };
  }
  /* Quiz NOTÉ (M. Colin, 16 nov. 2026, quiz 1ère CH03) : un tableau ou un arbre à remplir rapporte la part de ses cases
     justes (cases à remplir seulement : les valeurs déjà écrites ne comptent pas) ; s'il y a plusieurs remplissages justes
     (q.variantes : une liste d'attendus par remplissage), le meilleur compte. Rien n'est jugé tant qu'une case est vide
     ou illisible (verifierGrille rend alors « lecture » : rien d'enregistré). */
  function detailGrille(q, rep) {                   // case par case (true = juste), pour le meilleur remplissage
    rep = rep || [];
    var rem = [q.cases.map(function (c) { return c.attendu; })].concat(q.variantes || []), mieux = null;
    rem.forEach(function (att) {
      var d = q.cases.map(function (c, k) {
        if (sansReponse(rep[k])) return false;
        var cv = caseVerif(c); cv.attendu = att[k];
        try { return verifierExpr(cv, rep[k]).etat === 'juste'; } catch (e) { return false; }
      });
      if (!mieux || d.filter(Boolean).length > mieux.filter(Boolean).length) mieux = d;
    });
    return mieux || [];
  }
  function pointsGrille(q, rep) {
    var n = q.cases.length;
    return n ? detailGrille(q, rep).filter(Boolean).length / n : 0;
  }
  /* points d'une réponse JUGÉE (quiz noté) : 1 si juste ; « compléter », tableau, arbre : part des cases justes ; exercice :
     moyenne des points de ses questions (une question à cases, un tableau ou un arbre y compte aussi au prorata) ; 0 sinon */
  function pointsReponse(q, rep, r) {
    if (r && r.etat === 'juste') return 1;
    switch (q.type) {
      case 'cases': return pointsCases(q, rep || []);
      case 'tableau': case 'arbre': return pointsGrille(q, rep || []);
      case 'scratch': case 'atelier': return r && r.part ? r.part : 0;      // part juste avant la première erreur
      case 'exercice': {
        var n = q.parties.length, s = 0, rs = (r && r.parties) || [];
        q.parties.forEach(function (pa, i) { s += pointsReponse(pa, (rep || [])[i], rs[i]); });
        return n ? s / n : 0;
      }
      default: return 0;
    }
  }
  function valeurCellule(c, rep) { var k = caseDe(c); return k >= 0 ? valeurTeX(rep[k]) : valeurTeX(c); }
  function incoherenceTableau(t, rep) {         // totaux : dernière ligne et dernière colonne
    if (!t || !t.totaux || t.lignes.length < 3) return '';
    var V = t.lignes.map(function (l) { return l.map(function (c) { return valeurCellule(c, rep); }); });
    var R = V.length, C = V[0].length, ko = false, i, j;
    function pres(a, b) { return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)); }
    function compare(cells, tot) {
      if (!isFinite(tot) || !cells.length || !cells.every(isFinite)) return;
      if (!pres(cells.reduce(function (s, x) { return s + x; }, 0), tot)) ko = true;
    }
    if (C < 3) return '';
    for (i = 1; i < R - 1; i++) compare(V[i].slice(1, C - 1), V[i][C - 1]);           // chaque ligne
    for (j = 1; j < C; j++) { var col = []; for (i = 1; i < R - 1; i++) col.push(V[i][j]); compare(col, V[R - 1][j]); }   // chaque colonne (et la colonne des totaux)
    compare(V[R - 1].slice(1, C - 1), V[R - 1][C - 1]);                                  // total général
    return ko ? 'Vérifie les totaux : chaque total est la somme de sa ligne ou de sa colonne.' : '';
  }
  function cheminsArbre(a) {                    // les feuilles de haut en bas : branches de la racine à la feuille
    var out = [];
    (function tour(bs, pref) { (bs || []).forEach(function (b) { var ch = pref.concat([b]); if (b.branches && b.branches.length) tour(b.branches, ch); else out.push(ch); }); })(a.branches, []);
    return out;
  }
  function incoherenceArbre(a, rep, faux) {
    var msg = '';
    function val(p) { return valeurCellule(p, rep); }
    (function noeud(bs) {                         // la somme des branches issues d'un même nœud vaut 1
      if (!bs || !bs.length || msg) return;
      var vs = bs.map(function (b) { return val(b.p); });
      if (bs.some(function (b) { return caseDe(b.p) >= 0; }) && vs.every(isFinite) && Math.abs(vs.reduce(function (s, x) { return s + x; }, 0) - 1) > 1e-9)
        msg = 'La somme des probabilités des branches issues d’un même nœud est égale à 1.';
      bs.forEach(function (b) { noeud(b.branches); });
    })(a.branches);
    if (msg || !a.chemins) return msg;
    var ch = cheminsArbre(a);                     // la probabilité d'un chemin est le produit des probabilités de ses branches
    for (var i = 0; i < ch.length; i++) {
      var k = caseDe(a.chemins[i]); if (k < 0 || faux.indexOf(k) < 0) continue;
      var prod = ch[i].reduce(function (x, b) { return x * val(b.p); }, 1), v = valeurTeX(rep[k]);
      if (isFinite(prod) && isFinite(v) && Math.abs(prod - v) > 1e-9) return 'La probabilité d’un chemin est le produit des probabilités des branches qui le composent.';
    }
    return '';
  }

  /* ----- exercice : plusieurs questions sur un même énoncé, un seul bouton Valider ----- */
  function estVide(q, rep) {
    switch (q.type) {
      case 'qcm': return Array.isArray(rep) ? !rep.length : sansReponse(rep);
      case 'vf': return rep !== true && rep !== false && sansReponse(rep);
      case 'cases': case 'tableau': case 'arbre': case 'associer': case 'coords': return !rep || !rep.length || rep.every(sansReponse);
      case 'signes': case 'variations': return !rep || !!rep.vide;
      case 'scratch': case 'atelier': return !rep || !rep.length;
      case 'droite': return !rep || (!(rep.morceaux || []).length && !rep.indecis);
      default: return sansReponse(rep);
    }
  }
  function numeros(ks) {                        // [1, 2, 3] → « 2, 3 et 4 »
    ks = ks.map(function (k) { return k + 1; });
    return ks.length > 1 ? ks.slice(0, -1).join(', ') + ' et ' + ks[ks.length - 1] : String(ks[0]);
  }
  function bilanExercice(res) {                 // res : un résultat par partie ('vide' : pas encore de réponse ; 'rate' : vrai / faux raté)
    var faux = [], reste = [];
    res.forEach(function (r, i) { if (r.etat === 'faux' || r.etat === 'rate') faux.push(i); else if (r.etat !== 'juste') reste.push(i); });
    var msgR = reste.length ? 'Il reste à répondre ' + (reste.length > 1 ? 'aux questions ' : 'à la question ') + numeros(reste) + '.' : '';
    if (faux.length) return { etat: 'faux', parties: res, reste: reste, msg: (faux.length > 1 ? 'Les questions ' + numeros(faux) + ' ne sont pas justes.' : 'La question ' + numeros(faux) + ' n’est pas juste.') + (msgR ? ' ' + msgR : '') };
    if (reste.length) return { etat: 'lecture', parties: res, reste: reste, msg: msgR };
    return { etat: 'juste', parties: res, reste: reste };
  }
  function verifierExercice(q, rep) {
    return bilanExercice(q.parties.map(function (pa, i) { return estVide(pa, rep[i]) ? { etat: 'vide' } : verifierReponse(pa, rep[i]); }));
  }

  /* ----- coordonnées d'un vecteur (deux cases en colonne) ----- */
  function verifierCoords(q, vals) {
    var v = [];
    try { q.valeurs.forEach(function (_, i) { var x = vals[i]; v.push(typeof x === 'number' ? x : evaluer(analyser(x == null ? '' : x), {})); }); }
    catch (e) { return { etat: 'lecture', msg: e.message === 'vide' ? 'Remplis les deux cases (abscisse en haut, ordonnée en bas).' : 'Une des coordonnées est illisible.' }; }
    function pres(a, b) { return isFinite(a) && Math.abs(a - b) < 1e-9; }
    var att = q.valeurs;
    if (v.every(function (x, i) { return pres(x, att[i]); })) return { etat: 'juste' };
    if (v.length === 2 && pres(v[0], att[1]) && pres(v[1], att[0])) return { etat: 'faux', msg: 'Attention à l’ordre : l’abscisse en haut, l’ordonnée en bas.' };
    if (v.every(function (x, i) { return pres(x, -att[i]); })) return { etat: 'faux', msg: q.indiceSigne || 'Attention au sens : on calcule « arrivée − départ ».' };
    return { etat: 'faux', msg: q.indiceFaux || '' };
  }

  /* ----- pour TOUS les types ----- */
  function verifierReponse(q, rep) {
    switch (q.type) {
      case 'cases': return verifierCases(q, rep || []);
      case 'ensemble': return verifierEnsemble(q, rep);
      case 'intervalles': return verifierIntervalles(q, rep);
      case 'comparer': return verifierComparer(q, rep);
      case 'coords': return verifierCoords(q, rep || []);
      case 'signes': case 'variations': return rep ? verifierTableau(q, rep) : { etat: 'lecture', msg: 'Construis le tableau.' };
      case 'repere': return verifierRepere(q, rep || []);
      case 'droite': return verifierDroite(q, rep);
      case 'cercle': return verifierCercle(q, rep);
      case 'inegalite': return verifierInegalite(q, rep);
      case 'qcm': return verifierQcm(q, rep);
      case 'vf': return verifierVf(q, rep);
      case 'associer': return verifierAssocier(q, rep || []);
      case 'tableau': case 'arbre': return verifierGrille(q, rep || [], q.type);
      case 'exercice': return verifierExercice(q, rep || []);
      case 'scratch': return verifierScratch(q, rep || []);
      case 'atelier': return verifierAtelier(q, rep || []);
      default: return verifierExpr(q, rep);
    }
  }
  function reponseAttendue(q) {
    function num(v) { return typeof v === 'number' ? String(v).replace('.', '{,}') : v; }
    switch (q.type) {
      case 'cases': case 'tableau': case 'arbre': return q.cases.map(function (c) { return c.attendu; });
      case 'ensemble': return q.valeurs.map(num).join(';');
      case 'coords': return q.valeurs.slice();
      case 'signes': case 'variations': {
        var b = (q.bornes || [-Infinity, Infinity]).map(nbTableau), lg = q.ligne || q.ligneSigne;
        return { gauche: b[0], droite: b[1], valeurs: q.valeurs.map(nbTableau), traits: lg ? lg.traits.slice() : [], signes: lg ? lg.signes.slice() : [],
          fleches: (q.fleches || []).slice(), images: (q.images || []).map(nbTableau) };
      }
      case 'repere':
        return q.mode === 'droite' ? (q.droite.x != null ? [[q.droite.x, 0], [q.droite.x, 1]] : [[0, q.droite.p], [3, 3 * q.droite.m + q.droite.p]])
          : q.mode === 'graduee' ? [[q.point, 0]] : [q.point.slice()];
      case 'droite': return { morceaux: solDroite(q), indecis: false, texte: q.ecriture === 'ensemble' ? q.valeurs.map(num).join(';')
        : q.ecriture === 'libre' && q.valeurs ? '\\left\\{' + q.valeurs.map(num).join(';') + '\\right\\}' : (q.attendu || '') };
      case 'cercle': return q.points.slice();
      case 'qcm': return q.bonnes ? q.bonnes.slice() : q.bonne;
      case 'vf': return !!q.attendu;
      case 'associer': return q.attendu.slice();
      case 'scratch': case 'atelier': return JSON.parse(JSON.stringify(q.solution));
      case 'exercice': return q.parties.map(reponseAttendue);
      default: return (q.gaucheObligatoire ? q.gauche + '=' : '') + q.attendu;      // expr, intervalles, comparer
    }
  }

  /* ======================= 3. Clavier mathématique ======================= */
  function k(latex, extra) { var o = { latex: latex }; if (extra) for (var c in extra) o[c] = extra[c]; return o; }
  var CLAVIERS = [
    { label: '123', tooltip: 'Nombres et opérations', rows: [
      [k('x'), k('y'), { class: 'separator w5' }, '[7]', '[8]', '[9]', k('\\frac{#@}{#?}', { tooltip: 'fraction' }), k('#@^{#?}', { tooltip: 'puissance' }), k('#@^2', { tooltip: 'carré' }), k('\\sqrt{#0}', { tooltip: 'racine carrée' })],
      [k('X'), k('a'), { class: 'separator w5' }, '[4]', '[5]', '[6]', k('\\times'), '[(]', '[)]', k('\\infty', { tooltip: 'infini' })],
      [k('n'), k('\\overrightarrow{#0}', { tooltip: 'vecteur' }), { class: 'separator w5' }, '[1]', '[2]', '[3]', '[-]', k('\\le'), k('\\ge'), k(';', { tooltip: 'point-virgule' })],
      ['[left]', '[right]', { class: 'separator w5' }, '[0]', { label: ',', latex: '{,}', insert: '{,}' }, '[=]', '[+]', k('\\pi'), k('\\%', { tooltip: 'pour cent' }), '[backspace]']
    ] },
    { label: 'géo', tooltip: 'Vecteurs, points, angles', rows: [
      [k('\\overrightarrow{#0}', { tooltip: 'vecteur AB' }), k('\\vec{#0}', { tooltip: 'vecteur u' }), k('\\left\\Vert #0\\right\\Vert', { tooltip: 'norme' }), k('\\begin{pmatrix}#?\\\\#?\\end{pmatrix}', { tooltip: 'coordonnées en colonne' }), k('\\cdot', { tooltip: 'produit scalaire' }), k('\\widehat{#0}', { tooltip: 'angle' }), k('#@^{\\circ}', { tooltip: 'degré' }), k('\\parallel')],
      [k('A'), k('B'), k('C'), k('D'), k('E'), k('F'), k('M'), k('\\perp')],
      [k('I'), k('J'), k('O'), k('\\vec{u}'), k('\\vec{v}'), k('\\vec{i}'), k('\\vec{j}'), k('#@\'', { tooltip: 'prime' })],
      ['[left]', '[right]', '[(]', k(';'), '[)]', k('\\sqrt{#0}'), '[=]', '[backspace]']
    ] },
    { label: 'f(x)', tooltip: 'Fonctions et puissances', rows: [
      [k('#@^{#?}', { tooltip: 'puissance' }), k('#@^2'), k('#@^3'), k('#@^{-1}'), k('\\sqrt{#0}'), k('\\sqrt[#?]{#0}'), k('\\left|#0\\right|', { tooltip: 'valeur absolue' }), k('\\frac{#@}{#?}')],
      [k('\\mathrm{e}^{#?}'), k('\\ln\\left(#0\\right)'), k('\\exp\\left(#0\\right)'), k('\\log\\left(#0\\right)'), k('\\cos\\left(#0\\right)'), k('\\sin\\left(#0\\right)'), k('\\tan\\left(#0\\right)'), k('\\pi')],
      [k('f\\left(#0\\right)'), k("f'\\left(#0\\right)"), k('g\\left(#0\\right)'), k('#@_{#?}', { tooltip: 'indice' }), k('u_n'), k('u_{n+1}'), k('\\Delta'), k('\\infty')],
      ['[left]', '[right]', k('\\pm'), k('\\mapsto'), k('\\to'), k('\\lim_{#?\\to#?}'), k('\\sum_{#?}^{#?}'), '[backspace]']
    ] },
    { label: '≤∈ℝ', tooltip: 'Comparaisons, ensembles, logique', rows: [
      [k('<'), k('>'), k('\\le'), k('\\ge'), k('='), k('\\ne'), k('\\approx'), k('\\equiv')],
      [k('\\in'), k('\\notin'), k('\\subset'), k('\\cup'), k('\\cap'), k('\\varnothing'), k('\\lbrack', { tooltip: 'crochet [' }), k('\\rbrack', { tooltip: 'crochet ]' })],
      [k('\\mathbb{R}'), k('\\mathbb{N}'), k('\\mathbb{Z}'), k('\\mathbb{Q}'), k('\\mathbb{C}'), k('\\mathbb{R}^*'), k(';'), k('\\overline{#0}', { tooltip: 'barre (événement contraire)' })],
      [k('\\Rightarrow'), k('\\Leftrightarrow'), k('\\forall'), k('\\exists'), k('-\\infty', { tooltip: 'moins l’infini' }), k('+\\infty', { tooltip: 'plus l’infini' }), k('\\left\\{#0\\right\\}', { tooltip: 'accolades { } (ensemble)' }), '[backspace]']
    ] },
    'alphabetic',
    'greek'
  ];

  var mlPret = null;
  function preparerMathLive() {
    if (mlPret) return mlPret;
    mlPret = customElements.whenDefined('math-field').then(function () {
      var MF = window.MathfieldElement;
      try { MF.soundsDirectory = null; } catch (e) {}
      try { MF.decimalSeparator = ','; } catch (e) {}
      try { MF.locale = 'fr'; } catch (e) {}
      var vk = window.mathVirtualKeyboard;
      try { vk.alphabeticLayout = 'azerty'; } catch (e) {}
      vk.layouts = CLAVIERS;
      if (window.matchMedia && window.matchMedia('(max-width: 520px)').matches) try { vk.editToolbar = 'none'; } catch (e) {}   // téléphone : place pour les onglets
      vk.addEventListener('geometrychange', function () {
        var h = vk.visible ? vk.boundingRect.height : 0;
        document.documentElement.style.setProperty('--clavier', h + 'px');
        if (h) setTimeout(degager, 80);
      });
    });
    return mlPret;
  }

  /* le champ actif et le bouton Valider restent visibles au-dessus du clavier */
  function degager() {
    var vk = window.mathVirtualKeyboard, a = document.activeElement;
    if (!vk || !vk.visible || !a || !a.closest) return;
    var carte = a.closest('.quiz-carte'); if (!carte) return;
    var h = vk.boundingRect.height, haut = 140;                      // barre du site + onglets
    var limite = window.innerHeight - h - 12;
    var actions = carte.querySelector('.quiz-actions');
    var bas = (actions || a).getBoundingClientRect().bottom;
    var dy = bas - limite;
    var dispo = a.getBoundingClientRect().top - haut;              // ne pas faire passer le champ sous la barre
    if (dy > dispo) dy = dispo;
    if (dy > 4) window.scrollBy(0, dy);                             // instantané : deux appels rapprochés ne s'additionnent pas
  }

  function nouveauChamp(classe, etiquette) {
    var mf = document.createElement('math-field');
    mf.className = classe;
    mf.setAttribute('math-virtual-keyboard-policy', 'manual');
    mf.setAttribute('aria-label', etiquette);
    mf.setAttribute('smart-fence', '');
    mf.addEventListener('focusin', function () { if (window.mathVirtualKeyboard) { window.mathVirtualKeyboard.show(); setTimeout(degager, 120); } });
    mf.addEventListener('focusout', function () {
      setTimeout(function () {
        var a = document.activeElement;
        if (!a || a.tagName !== 'MATH-FIELD') window.mathVirtualKeyboard && window.mathVirtualKeyboard.hide();
      }, 120);
    });
    function majVide() { mf.classList.toggle('vide', !mf.value); }      // case vide : signalée « à remplir »
    mf.addEventListener('input', majVide);
    mf.addEventListener('focusout', majVide);
    mf.classList.add('vide');
    customElements.whenDefined('math-field').then(function () { try { mf.menuItems = []; mf.smartSuperscript = false; } catch (e) {} majVide(); });
    mf._majVide = majVide;
    return mf;
  }

  /* ======================= 4. Retours visuels ======================= */
  var voile = null, coche = null;
  function preparerRetours() {
    if (voile) return;
    voile = document.createElement('div'); voile.className = 'quiz-voile'; voile.setAttribute('aria-hidden', 'true');
    coche = document.createElement('div'); coche.className = 'quiz-coche'; coche.setAttribute('aria-hidden', 'true');
    coche.innerHTML = '<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"/><path d="M36 62 L53 79 L86 43"/></svg>';
    document.body.appendChild(voile); document.body.appendChild(coche);
  }
  function rejouer(el, classe) { el.classList.remove(classe); void el.offsetWidth; el.classList.add(classe); }
  function signalerFaux() {
    preparerRetours();
    rejouer(voile, 'actif');
    rejouer(document.querySelector('main') || document.body, 'quiz-secoue');
    if (navigator.vibrate) try { navigator.vibrate([60, 40, 60]); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('quiz:faux')); } catch (e) {}       // pour les styles (ex. « Braquage »)
  }
  function signalerJuste() { preparerRetours(); rejouer(coche, 'actif'); try { document.dispatchEvent(new CustomEvent('quiz:juste')); } catch (e) {} }

  /* ======================= 5. Le quiz ======================= */
  function el(tag, classe, html) { var e = document.createElement(tag); if (classe) e.className = classe; if (html != null) e.innerHTML = html; return e; }
  function rendre(elm) { if (window.MathLive && window.MathLive.renderMathInElement) try { window.MathLive.renderMathInElement(elm); insecables(elm); } catch (e) {} }
  var PONCT = /^(\s?)([.,;:!?…)\]»]+)/;
  function insecables(racine) {                  // « \(P(A)=0{,}4\). » : le point ne passe pas seul à la ligne (14 nov. 2026)
    Array.prototype.forEach.call(racine.querySelectorAll('.ML__sr-only'), function (sr) {
      var f = sr.parentNode, t = f && f.nextSibling, m;
      if (!f || !t || t.nodeType !== 3 || !(m = PONCT.exec(t.nodeValue)) || (f.parentNode && f.parentNode.classList && f.parentNode.classList.contains('qv-insec'))) return;
      var w = el('span', 'qv-insec'); f.parentNode.insertBefore(w, f); w.appendChild(f);
      w.appendChild(document.createTextNode((m[1] ? '\u00a0' : '') + m[2])); t.nodeValue = t.nodeValue.slice(m[0].length);
    });
  }
  /* Une formule d'un énoncé plus large que l'écran (téléphone) faisait défiler l'énoncé sans que rien ne le montre : elle était lue
     coupée. Elle baisse jusqu'à tenir sur la ligne (23 déc. 2026) ; sous 0,6 em, le défilement reste. Un tableau trop large de même. */
  function suivreLargeur(z, mesurer) {             // à l'affichage, à chaque nouvelle largeur, et quand une formule change de taille (les
    var vue = 0, ro = null, demande = 0;           // polices des formules arrivent après l'affichage : la première mesure était trop courte)
    function faire() { demande = 0; if (z.isConnected && z.clientWidth) mesurer(); }
    function voir() { if (!demande) demande = requestAnimationFrame(faire); }
    if (window.ResizeObserver) {
      ro = new ResizeObserver(function (l) {
        var W = z.clientWidth, autre = l.some(function (e) { return e.target !== z; });
        if (W && (autre || W !== vue)) { vue = W; voir(); }
      });
      ro.observe(z);
      Array.prototype.forEach.call(z.querySelectorAll('.ML__latex'), function (m) { if (!m.parentElement.closest('.ML__latex')) ro.observe(m.parentElement); });
    } else window.addEventListener('resize', voir);
    faire();
  }
  function ajusterFormules(z) {
    function dedans(b) { var s = getComputedStyle(b); return b.clientWidth - (parseFloat(s.paddingLeft) || 0) - (parseFloat(s.paddingRight) || 0); }
    suivreLargeur(z, function () {
      var fs = [];
      Array.prototype.forEach.call(z.querySelectorAll('.ML__latex'), function (m) {
        if (m.parentElement.closest('.ML__latex') || m.closest('svg, table, .qz-arbre, .qz-tab-cadre')) return;
        var w = m.parentElement; if (w.querySelectorAll('.ML__latex').length !== 1) return;
        var u = w.closest('.qv-insec') || w, b = u.parentElement;
        while (b && b !== z && getComputedStyle(b).display.indexOf('inline') === 0) b = b.parentElement;
        w.style.fontSize = ''; fs.push({ w: w, u: u, b: b || z, f: 1 });
      });
      for (var n = 0; n < 4; n++) {
        var ms = fs.map(function (x) { return dedans(x.b) / Math.max(1, x.u.getBoundingClientRect().width); }), encore = false;
        fs.forEach(function (x, i) {
          if (ms[i] >= 1 || x.f <= 0.601) return;
          x.f = Math.max(0.6, x.f * ms[i] * 0.985); x.w.style.fontSize = x.f.toFixed(3) + 'em'; encore = true;
        });
        if (!encore) break;
      }
      Array.prototype.forEach.call(z.querySelectorAll('.qz-code'), function (c) {          // un programme de même (jusqu'à 0,78)
        c.style.fontSize = ''; var base = parseFloat(getComputedStyle(c).fontSize), f = 1;
        for (var k = 0; k < 4 && c.scrollWidth > c.clientWidth + 1 && f > 0.781; k++) { f = Math.max(0.78, f * c.clientWidth / c.scrollWidth * 0.985); c.style.fontSize = (base * f).toFixed(2) + 'px'; }
      });
      Array.prototype.forEach.call(z.querySelectorAll('.quiz-table'), function (tb) {
        tb.style.fontSize = ''; var l = tb.parentElement.clientWidth, f = 1, base = parseFloat(getComputedStyle(tb).fontSize);
        for (var k = 0; k < 4 && tb.offsetWidth > l + 1 && f > 0.701; k++) { f = Math.max(0.7, f * l / tb.offsetWidth * 0.985); tb.style.fontSize = (base * f).toFixed(2) + 'px'; }
      });
    });
  }
  function melanger(t) { t = t.slice(); for (var i = t.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = t[i]; t[i] = t[j]; t[j] = x; } return t; }

  /* Tirage ÉQUILIBRÉ (option equilibre d'un quiz à réglages, 15 nov. 2026) : chaque sous-banque (même banque, même
     q.theme) fournit des questions en proportion de sa taille, puis tout est mélangé : 20 questions d'un thème qui
     regroupe plusieurs sous-banques ne tombent pas toutes dans la même. Arrondi SANS BIAIS (tirage systématique) :
     sous-banques dans un ordre au hasard, parts n × taille / total cumulées, n points u, u + 1, …, u + n − 1 (u au hasard
     dans [0 ; 1[) : une sous-banque reçoit les points de son intervalle, soit sa part arrondie au-dessous ou au-dessus,
     en moyenne exactement sa part (une petite sous-banque sort aussi en 5 questions, pas toujours la même). */
  function tirageEquilibre(toutes, n) {
    var groupes = {}, cles = [];
    toutes.forEach(function (t) { if (!groupes[t.g]) { groupes[t.g] = []; cles.push(t.g); } groupes[t.g].push(t); });
    n = Math.min(n, toutes.length);
    cles = melanger(cles);
    var u = Math.random(), cumul = 0, out = [];
    cles.forEach(function (c, j) {
      var a = cumul;
      cumul = j === cles.length - 1 ? n : cumul + n * groupes[c].length / toutes.length;
      var k = Math.ceil(cumul - u) - Math.ceil(a - u);           // nombre d'entiers m tels que a <= u + m < cumul
      out = out.concat(melanger(groupes[c]).slice(0, k));
    });
    return melanger(out);
  }
  function Quiz(racine, def, opts) {
    this.racine = racine; this.source = def; this.i = 0; this.opts = opts || {};
    this.construire();
  }
  Quiz.prototype.preparerQuestions = function () {
    var s = this.source;
    if (!s.tirage) { this.def = s; return; }
    var toutes = [];
    (s.tirage.depuis || [null]).forEach(function (id) {             // sans « depuis » : tirage dans la banque du quiz lui-même
      var d = id ? (window.QUIZ || {})[id] : s;
      if (d) d.questions.forEach(function (q, i) { toutes.push({ q: q, i: toutes.length, g: (id || '') + '|' + (q.theme || '') }); });
    });
    var vues = {};                                 // une seule question par famille (q.famille : même énoncé, d'autres nombres)
    toutes = melanger(toutes).filter(function (t) { var f = t.q.famille; if (!f) return true; if (vues[f]) return false; vues[f] = 1; return true; });
    var tirees = s.tirage.equilibre ? tirageEquilibre(toutes, s.tirage.n || 20) : melanger(toutes).slice(0, s.tirage.n || 20);
    if (s.tirage.ordre === 'banque') tirees.sort(function (a, b) { return a.i - b.i; });   // garde la progression de la banque
    var d2 = {}; for (var c in s) d2[c] = s[c];
    d2.questions = tirees.map(function (t) { return t.q; });
    this.def = d2;
  };
  Quiz.prototype.construire = function () {
    var self = this;
    fermerVolet();
    this.preparerQuestions();
    var d = this.def;
    this.etat = d.questions.map(function () { return { essais: 0, juste: false, premier: false, vue: false }; });
    this.racine.innerHTML = '';
    var tete = el('div', 'quiz-tete');
    var titres = el('div', 'quiz-titres', '<span class="quiz-etiquette">' + d.etiquette + '</span><h2>' + d.titre + '</h2>' + (d.sousTitre ? '<p class="quiz-sous-titre">' + d.sousTitre + '</p>' : ''));
    if (this.opts.reglages) {                      // retour à l'écran des réglages (nombre de questions, thèmes)
      var br = el('button', 'quiz-vers-reglages', '<span aria-hidden="true">‹</span> Réglages'); br.type = 'button';
      br.addEventListener('click', function () { fermerVolet(); self.opts.reglages(); });
      titres.insertBefore(br, titres.firstChild);
    }
    tete.appendChild(titres);
    this.points = el('div', 'quiz-points'); this.points.setAttribute('role', 'group'); this.points.setAttribute('aria-label', 'Questions');
    d.questions.forEach(function (q, n) {
      var b = el('button', 'quiz-point', String(n + 1)); b.type = 'button'; b.setAttribute('aria-label', 'Question ' + (n + 1));
      b.addEventListener('click', function () { self.aller(n); });
      self.points.appendChild(b);
    });
    tete.appendChild(this.points);
    this.racine.appendChild(tete);
    this.cartes = d.questions.map(function (q, n) { var c = self.carte(q, n); c.hidden = true; self.racine.appendChild(c); return c; });
    this.fin = el('div', 'quiz-carte quiz-fin'); this.fin.hidden = true; this.racine.appendChild(this.fin);
    this.aller(0);
  };
  Quiz.prototype.carte = function (q, n) {
    var self = this, total = this.def.questions.length;
    var c = el('section', 'quiz-carte');
    c.appendChild(el('p', 'quiz-num', 'Question ' + (n + 1) + ' / ' + total + (q.theme && this.source.tirage ? ' · ' + q.theme : '')));
    var enonce = el('div', 'quiz-enonce', q.enonce);
    if (q.figure) {
      var fig = el('figure', 'quiz-figure' + (q.figureLarge ? ' large' : ''));
      var img = el('img'); img.src = srcFigure(q.figure); img.alt = q.figureAlt || 'Figure de la question'; img.loading = 'lazy'; img.decoding = 'async';
      fig.appendChild(img); enonce.appendChild(fig);
    }
    figuresLecture(q, enonce);                     // arbre / tableau en lecture seule (quiz de chapitre, 14 nov. 2026)
    var apresFigure = q.enonceApres && (q.type === 'arbre' || q.type === 'tableau');   // la suite de l'énoncé vient après la figure à compléter
    if (q.enonceApres && !apresFigure) enonce.appendChild(el('div', 'quiz-enonce-apres', q.enonceApres));
    c.appendChild(enonce); rendre(enonce); ajusterFormules(enonce);
    var zone = el('div', 'quiz-zone'); c.appendChild(zone);
    function entree(mf) { mf.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); self.valider(n); } }); return mf; }
    var lire;
    if (NOUVEAUX[q.type]) {                        // qcm, vf, associer, tableau, arbre, exercice (quiz de chapitre, 14 nov. 2026)
      var s = saisiePour(q, { label: 'question ' + (n + 1), valider: function () { self.valider(n); },
        champ: function (classe, aria) { return nouveauChamp(classe, aria); } });
      zone.appendChild(s.el); c._saisie = s;
      if (enBlocs(q) || q.type === 'exercice' && q.parties.some(enBlocs)) carteLarge(c, this.racine);
      if (apresFigure) { var ea = el('div', 'quiz-enonce-apres', q.enonceApres); zone.appendChild(ea); rendre(ea); ajusterFormules(ea); }
      lire = s.verifier || function () { var r = verifierReponse(q, s.lire()); s.marquer(r); return r; };
    }
    else if (q.type === 'signes' || q.type === 'variations') lire = this.tableau(q, zone);
    else if (q.type === 'coords') lire = this.coords(q, zone, n);
    else if (q.type === 'repere') lire = this.repere(q, zone);
    else if (q.type === 'cercle') lire = this.cercle(q, zone);                 // cercle trigonométrique à toucher (Première CH08)
    else if (q.type === 'droite') lire = this.droiteSol(q, zone, n, entree);   // droite graduée à colorier (2nde CH01)
    else if (q.type === 'cases') lire = this.cases(q, zone, n, entree);
    else if (q.type === 'comparer') {
      var lc = el('div', 'quiz-ligne quiz-comparer');
      var g = el('span', 'quiz-prefixe', '\\(' + q.gauche + '\\)'), dr = el('span', 'quiz-prefixe', '\\(' + q.droite + '\\)');
      var mfc = entree(nouveauChamp('quiz-champ petit symbole', 'Symbole de comparaison (question ' + (n + 1) + ')'));
      lc.appendChild(g); lc.appendChild(mfc); lc.appendChild(dr); zone.appendChild(lc); rendre(lc);
      lire = function () { return verifierComparer(q, mfc.value); };
      lire.valeurs = function () { return mfc.value; };
    } else {
      var ligne = el('div', 'quiz-ligne');
      var mf = entree(nouveauChamp('quiz-champ', 'Ta réponse à la question ' + (n + 1)));
      var pre = q.prefixe, suf = q.suffixe;
      if (q.type === 'ensemble') { pre = q.prefixe || '\\(S=\\)'; suf = '<span class="quiz-accolade">\\(\\}\\)</span>'; }
      if (q.type === 'intervalles' && !pre) pre = '\\(S=\\)';
      if (pre) { var pf = el('span', 'quiz-prefixe', pre); ligne.appendChild(pf); rendre(pf); }
      ligne.appendChild(mf);
      if (suf) rendre(avecSuffixe(mf, suf, q.type === 'ensemble' ? '<span class="quiz-accolade">\\(\\{\\)</span>' : ''));
      if (typeof q.aucun === 'string' && q.type !== 'ensemble' && q.type !== 'intervalles') ligne.appendChild(boutonAucun(q, mf));   // « Aucune » (TERM CH02)
      zone.appendChild(ligne);
      if (q.type === 'ensemble') { zone.appendChild(el('p', 'quiz-aide-tab', 'Sépare les solutions par un point-virgule « ; » (touche ; du clavier 123).')); }
      if (q.type === 'ensemble' && q.dans) zone.appendChild(el('p', 'quiz-aide-tab', 'π et la fraction : onglet 123 du clavier (au clavier de l’ordinateur : « pi » donne π et « / » une fraction).'));
      if (q.type === 'intervalles') { var ai = el('p', 'quiz-aide-tab', 'Crochets [ ], infini ∞ et réunion ∪ : onglet ≤∈ℝ du clavier (au clavier de l’ordinateur : « oo » donne ∞).'); zone.appendChild(ai); }
      if (q.type === 'inegalite') zone.appendChild(el('p', 'quiz-aide-tab', 'Symboles < > ⩽ ⩾ : onglet ≤∈ℝ du clavier (⩽ ⩾ aussi dans 123 ; au clavier de l’ordinateur : « <= » donne ⩽ et « >= » donne ⩾).'));
      lire = q.type === 'ensemble' ? function () { return verifierEnsemble(q, mf.value); }
        : q.type === 'inegalite' ? function () { return verifierInegalite(q, mf.value); }
        : q.type === 'intervalles' ? function () { return verifierIntervalles(q, mf.value); }
        : function () { return verifierExpr(q, mf.value); };
      lire.valeurs = function () { return mf.value; };      // rapport détaillé (quiz noté) : ce que l'élève a tapé
    }
    // exercice, arbre, tableau, énoncé avec une figure : pas de mise au point automatique, le clavier virtuel cacherait
    // le haut de la figure ; il s'ouvre quand l'élève touche une case (14 nov. 2026)
    var aFigure = q.type === 'exercice' || q.type === 'arbre' || q.type === 'tableau' || q.type === 'droite' || q.type === 'cercle' || !!(q.figure || q.arbre || q.tableau);
    c._champ = aFigure ? null : zone.querySelector('math-field');
    c._lire = lire;
    var msg = el('p', 'quiz-message'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite'); c.appendChild(msg); c._msg = msg;
    var actions = el('div', 'quiz-actions');
    var bv = el('button', 'bouton', 'Valider'); bv.type = 'button'; bv.addEventListener('click', function () { self.valider(n); });
    var bs = el('button', 'bouton discret', 'Voir la correction <span aria-hidden="true">›</span>'); bs.type = 'button'; bs.hidden = true; bs.addEventListener('click', function () { self.correction(n); });
    var bn = el('button', 'bouton', n + 1 < total ? 'Question suivante' : (this.opts.note ? 'Terminer le quiz' : 'Voir le bilan')); bn.type = 'button'; bn.hidden = true;
    bn.addEventListener('click', function () { fermerVolet(); self.suivante(n); });
    actions.appendChild(bv); actions.appendChild(bs); actions.appendChild(bn); c.appendChild(actions);
    c._bv = bv; c._bs = bs; c._bn = bn; c._q = q;
    return c;
  };
  Quiz.prototype.prochaine = function () {        // quiz noté : première question sans réponse
    for (var j = 0; j < this.etat.length; j++) if (!this.etat[j].repondue) return j;
    return -1;
  };
  Quiz.prototype.aller = function (n) {
    if (this.opts.note && !this.noteFinie && !this.etat[n].repondue && n !== this.prochaine()) return;   // répondre avant de passer à la suivante (M. Colin, 15 nov. 2026)
    if (volet && volet.quiz === this && volet.n !== n) fermerVolet();
    this.i = n;
    this.fin.hidden = true;
    this.cartes.forEach(function (c, j) { c.hidden = j !== n; });
    this.majPoints();
    var c = this.cartes[n];
    majLanguette(this);
    espacerCarte(c);                               // fractions de l'énoncé : leur ligne leur fait la place
    if (document.fonts && document.fonts.status !== 'loaded' && document.fonts.ready) document.fonts.ready.then(function () { if (!c.hidden) espacerCarte(c, true); });
    if (c._champ && !this.etat[n].juste && !c._fini) setTimeout(function () { if (voletOuvert()) return; try { c._champ.focus(); } catch (e) {} }, 50);
    else if (window.mathVirtualKeyboard) try { window.mathVirtualKeyboard.hide(); } catch (e) {}
  };
  Quiz.prototype.majPoints = function () {
    var self = this;
    Array.prototype.forEach.call(this.points.children, function (b, j) {
      var e = self.etat[j];
      b.classList.toggle('courant', j === self.i && self.fin.hidden);
      if (self.opts.note) {                        // quiz noté : « répondue » pendant le quiz, juste / fausse après la note
        b.classList.toggle('repondue', !!e.repondue && !self.noteFinie);
        b.classList.toggle('bloquee', !self.noteFinie && !e.repondue && j !== self.prochaine());
        b.disabled = !self.noteFinie && !e.repondue && j !== self.prochaine();
        b.classList.toggle('juste', !!self.noteFinie && e.points === 1);
        b.classList.toggle('partielle', !!self.noteFinie && e.points > 0 && e.points < 1);   // en partie juste : orange
        b.classList.toggle('fausse', !!self.noteFinie && !(e.points > 0));
      } else {
      b.classList.toggle('juste', e.juste);
      b.classList.toggle('vue', !e.juste && e.vue);
      }
      b.setAttribute('aria-current', j === self.i && self.fin.hidden ? 'step' : 'false');
    });
  };
  Quiz.prototype.valider = function (n) {
    if (this.opts.note) return this.validerNote(n);
    var c = this.cartes[n], e = this.etat[n], q0 = c._q;
    if (e.juste || c._fini) return;
    var r = c._lire();
    c._msg.className = 'quiz-message';
    if (r.etat === 'lecture') { ecrireMsg(c._msg, r.msg); c._msg.classList.add('info'); return; }
    e.essais++;
    if (r.etat === 'juste') {
      e.juste = true; e.premier = e.essais === 1 && !e.vue;
      c.classList.add('reussie'); c.classList.remove('ratee');
      c._msg.textContent = 'Bonne réponse !'; c._msg.classList.add('ok');
      c._bv.hidden = true; c._bs.hidden = !e.vue && !enBlocs(q0); c._bn.hidden = false;
      if (enBlocs(q0) && !e.vue) { c._bs.innerHTML = 'Voir la rédaction <span aria-hidden="true">›</span>'; }   // la démonstration, comme sur une copie
      c._bn.className = 'bouton';
      c.querySelectorAll('.quiz-zone math-field').forEach(function (s) { s.readOnly = true; s.blur(); });
      c.querySelectorAll('.quiz-zone button').forEach(function (s) { s.disabled = true; });
      if (c._saisie) c._saisie.figer();
      window.mathVirtualKeyboard && window.mathVirtualKeyboard.hide();
      signalerJuste();
      setTimeout(function () { c._bn.focus(); }, 50);
    } else {
      c.classList.add('ratee');
      ecrireMsg(c._msg, r.msg ? r.msg : 'Ce n’est pas la bonne réponse. Cherche encore !');
      c._msg.classList.add('ko');
      // dès la première erreur : la correction animée est proposée (volet sur le côté), et l'on peut passer à la suite
      c._bs.hidden = false; c._bn.hidden = false; c._bn.className = 'bouton secondaire';
      if (!r.calme) signalerFaux();                // calme : rien de nouveau de faux (exercice dont un vrai / faux était raté)
      if (r.fige) {                                // plus d'essai possible (vrai / faux) : la correction, ou la question suivante
        c._fini = true; c._bv.hidden = true;
        if (c._saisie) c._saisie.figer();
        window.mathVirtualKeyboard && window.mathVirtualKeyboard.hide();
        setTimeout(function () { try { c._bs.focus({ preventScroll: true }); } catch (x) {} }, 60);
      }
    }
    this.majPoints();
  };
  Quiz.prototype.correction = function (n) {
    if (this.opts.note && !this.noteFinie) return;             // quiz noté : les corrections viennent après la note
    var c = this.cartes[n];
    if (!(enBlocs(c._q) && this.etat[n].juste)) this.etat[n].vue = true;   // blocs : la rédaction se lit aussi APRÈS avoir réussi
    c._bn.hidden = false;
    this.majPoints();
    ouvrirVolet(this, n);
    if (c._saisie && c._saisie.apresCorrection) c._saisie.apresCorrection();
  };
  Quiz.prototype.suivante = function (n) { if (n + 1 < this.cartes.length) this.aller(n + 1); else this.bilan(); };
  Quiz.prototype.bilan = function () {
    if (this.opts.note) return this.terminerNote();
    var self = this, total = this.etat.length;
    var premier = this.etat.filter(function (e) { return e.premier; }).length;
    var justes = this.etat.filter(function (e) { return e.juste; }).length;
    fermerVolet(); this.cartes.forEach(function (c) { c.hidden = true; });
    this.fin.innerHTML = '';
    this.fin.appendChild(el('p', 'quiz-num', 'Bilan'));
    this.fin.appendChild(el('p', 'quiz-score', '<strong>' + justes + ' / ' + total + '</strong> questions réussies'));
    this.fin.appendChild(el('p', 'quiz-detail', premier + ' du premier coup' + (justes < total ? ' · ' + (total - justes) + ' à retravailler' : '')));
    var r = el('button', 'bouton', this.source.tirage ? 'Nouveau tirage' : 'Recommencer le quiz'); r.type = 'button';
    r.addEventListener('click', function () { self.construire(); self.racine.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    var a = el('div', 'quiz-actions'); a.appendChild(r);
    if (this.opts.reglages) {
      var g = el('button', 'bouton secondaire', 'Changer les réglages'); g.type = 'button';
      g.addEventListener('click', function () { self.opts.reglages(); });
      a.appendChild(g);
    }
    this.fin.appendChild(a);
    this.fin.hidden = false;
    this.majPoints(); majLanguette(this);
    this.fin.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  /* ----- plusieurs cadres dans une phrase : modele 'texte {0} texte {1}' ----- */
  Quiz.prototype.cases = function (q, zone, n, entree) {
    var self = this, ligne = el('div', 'quiz-ligne quiz-cases'), champs = [];
    poserCases(ligne, q.modele, function (i) {
      var cd = q.cases[i] || {};
      var mf = entree(nouveauChamp('quiz-champ petit' + (cd.large ? ' large' : ''), (cd.nom || 'case ' + (i + 1)) + ' (question ' + (n + 1) + ')'));
      champs[i] = mf;
      if (!cd.sur) return mf;                      // case.sur : la case est le NUMÉRATEUR d'une fraction, sur ce dénominateur (2nde calcul, 22 déc. 2026)
      var fr = el('span', 'qz-case-fraction'); fr.appendChild(mf); fr.appendChild(el('span', 'qz-case-denom', cd.sur)); return fr;
    });
    zone.appendChild(ligne); rendre(ligne);
    var lire = function () {
      var l = champs.map(function (mf) { return mf.value; }), r = verifierCases(q, l);
      if (self.opts.note && r.etat !== 'lecture') r.prorata = r.etat === 'juste' ? 1 : pointsCases(q, l);   // quiz noté : part des cases justes
      return r;
    };
    lire.valeurs = function () { return champs.map(function (mf) { return mf ? mf.value : ''; }); };   // rapport détaillé (quiz noté)
    lire.marquerCases = function () {              // revue finale du quiz noté : chaque case en vert ou en rouge
      var d = detailCases(q, champs.map(function (mf) { return mf.value; }));
      champs.forEach(function (mf, j) { if (!mf) return; mf.classList.remove('vide'); mf.classList.toggle('qz-juste', !!d[j]); mf.classList.toggle('qz-faux', !d[j]); });
    };
    return lire;
  };

  /* ----- coordonnées d'un vecteur : deux cases en colonne ----- */
  Quiz.prototype.coords = function (q, zone, n) {
    var self = this;
    var ligne = el('div', 'quiz-ligne quiz-coords');
    if (q.prefixe) { var pf = el('span', 'quiz-prefixe', q.prefixe); ligne.appendChild(pf); rendre(pf); }
    var col = el('div', 'coords-col');
    var noms = q.noms || ['abscisse', 'ordonnée'];
    var champs = q.valeurs.map(function (_, i) {
      var mf = nouveauChamp('quiz-champ petit', (noms[i] || 'coordonnée ' + (i + 1)) + ' (question ' + (n + 1) + ')');
      mf.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); self.valider(n); } });
      col.appendChild(mf); return mf;
    });
    ligne.appendChild(col); zone.appendChild(ligne);
    var lire = function () { return verifierCoords(q, champs.map(function (mf) { return mf.value; })); };
    lire.valeurs = function () { return champs.map(function (mf) { return mf.value; }); };
    return lire;
  };

  /* ----- tableau de signes / de variations : valeurs de x ajoutées par l'élève ----- */
  var TRAITS = ['pointille', 'zero', 'double'];
  var NOM_TRAIT = { pointille: 'pointillés', zero: 'trait avec un 0', double: 'double trait (valeur interdite)' };
  var FLECHES = ['', '↗', '↘'];
  var nFleche = 0;
  function flecheLongue(v) {          // une flèche qui couvre tout l'intervalle (M. Colin, 12 nov. 2026), pas un petit symbole
    if (v !== '↗' && v !== '↘') return '';
    var id = 'qvf' + (++nFleche), y1 = v === '↗' ? '86%' : '14%', y2 = v === '↗' ? '14%' : '86%';
    return '<svg class="fleche-longue" aria-hidden="true" focusable="false"><defs><marker id="' + id + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" markerUnits="strokeWidth" orient="auto">' +
      '<path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs><line x1="6%" y1="' + y1 + '" x2="94%" y2="' + y2 + '" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" marker-end="url(#' + id + ')"/></svg>';
  }
  function nombreTeX(v) {
    if (v === Infinity) return '+\\infty';
    if (v === -Infinity) return '-\\infty';
    return String(Math.round(v * 1000) / 1000).replace('.', '{,}');
  }
  /* Valeur d'une ligne des x ou d'une image donnée dans la question : un nombre, ou du LaTeX (« \frac{5}{3} », « 2\mathrm{e} »,
     quiz TERM CH05) ; texTableau : son écriture dans le tableau de la correction. */
  function nbTableau(v) { return v == null ? v : typeof v === 'number' ? v : valeurDe(String(v)); }
  function texTableau(v) { return typeof v === 'number' ? nombreTeX(v) : String(v); }
  Quiz.prototype.tableau = function (q, zone) {
    var s = saisieSV(q); zone.appendChild(s.el);
    return function () { return verifierReponse(q, s.lire()); };
  };
  /* Saisie d'un tableau de signes ou de variations (question seule, ou partie d'un exercice depuis le 16 nov. 2026) ;
     q.ligneSigne (type 'variations', quiz TERM CH05) : une ligne « signe de f′(x) » (traits et signes) entre la ligne des x
     et celle des variations, comme dans les tableaux de M. Colin. lire() rend l'état du tableau (format de
     reponseAttendue) ; une valeur illisible : e.erreur (message gris) ; rien de rempli : e.vide. */
  function saisieSV(q) {
    var vari = q.type === 'variations', ls = vari ? q.ligneSigne : null, avecSigne = !vari || !!ls;
    var box = el('div', 'qz-sv'), wrap = el('div', 'quiz-tab-cadre'), tab = el('div', 'quiz-tab' + (vari ? ' quiz-var' : '') + (ls ? ' quiz-var-signe' : ''));
    var gauche = nouveauChamp('quiz-champ petit', 'Première valeur de la ligne x');
    var droite = nouveauChamp('quiz-champ petit', 'Dernière valeur de la ligne x');
    var racines = [];                 // { mf, trait, img }
    var inter = [''];                 // un signe (tableau de signes) ou une flèche (variations) par intervalle
    var sgn = [''];                   // tableau de variations avec ligne de signe : un signe par intervalle
    var imgG = nouveauChamp('quiz-champ petit', 'Image de la première valeur'), imgD = nouveauChamp('quiz-champ petit', 'Image de la dernière valeur');
    var lab = el('span', null, '\\(' + lettreX(q) + '\\)'); rendre(lab);
    var labL = el('span', null, vari ? (q.label || 'variation de \\(f\\)') : q.ligne.label); rendre(labL);
    var labS = ls ? el('span', null, ls.label || 'signe de \\(f\'(x)\\)') : null; if (labS) rendre(labS);
    var finiG = !q.bornes || isFinite(nbTableau(q.bornes[0])), finiD = !q.bornes || isFinite(nbTableau(q.bornes[1]));
    if (!q.bornes) finiG = finiD = false;
    // LIMITES aux bornes infinies (quiz TERM CH06, 9 déc. 2026) : une case au bout de la flèche dès que la question attend
    // une image à cette extrémité (q.images[0] / le dernier non nul) ; l'élève y tape +∞, −∞ ou un nombre
    var limG = vari && !finiG && q.images && q.images[0] != null, limD = vari && !finiD && q.images && q.images[q.images.length - 1] != null;
    finiG = finiG || limG; finiD = finiD || limD;
    var avecLim = limG || limD || (vari && (q.images || []).some(function (v) { return v != null && !isFinite(nbTableau(v)); }));
    var touche = false, fige = false;

    function cellule(classe, contenu) { var c = el('div', 'tcell ' + (classe || '')); if (contenu) c.appendChild(contenu); tab.appendChild(c); return c; }
    function bouton(classe, texte, aria, action) {
      var b = el('button', classe, texte); b.type = 'button'; b.setAttribute('aria-label', aria);
      b.addEventListener('click', function () { touche = true; action(); }); return b;
    }
    function ajouter(k) {             // nouvelle valeur entre la valeur k et la valeur k+1
      var mf = nouveauChamp('quiz-champ petit', 'Valeur de x');
      racines.splice(k, 0, { mf: mf, trait: 'pointille', img: vari ? nouveauChamp('quiz-champ petit', 'Image de cette valeur') : null });
      inter.splice(k + 1, 0, ''); sgn.splice(k + 1, 0, '');
      dessiner();
      setTimeout(function () { try { mf.focus(); } catch (e) {} }, 30);
    }
    function retirer(k) { racines.splice(k, 1); inter.splice(k + 1, 1); sgn.splice(k + 1, 1); dessiner(); }
    function position(i) {            // valeur n° i (0 = extrémité gauche) : en haut, en bas ou au milieu
      var L = inter[i - 1], R = inter[i];
      if (L === '↗' || R === '↘') return 'haut';
      if (L === '↘' || R === '↗') return 'bas';
      return 'milieu';
    }
    function majPositions() {
      Array.prototype.forEach.call(tab.querySelectorAll('.timg'), function (c) { c.dataset.pos = position(+c.dataset.i); });
    }
    function ligneSignes(T, classe) {  // traits sous les valeurs et un signe par intervalle (T : tableau des signes)
      cellule('tval tvide' + classe);
      for (var m = 0; m <= racines.length; m++) {
        (function (m) {
          var cyc = ['', '+', '−'];
          var b = bouton('signe sint', T[m], 'Signe sur l’intervalle ' + (m + 1), function () {
            T[m] = cyc[(cyc.indexOf(T[m]) + 1) % cyc.length]; b.textContent = T[m]; b.dataset.v = T[m];
          });
          b.dataset.v = T[m];
          cellule('tint' + classe, b);
        })(m);
        if (m < racines.length) (function (m) {
          var r = racines[m];
          var t = bouton('trait-choix', '', '', function () {
            r.trait = TRAITS[(TRAITS.indexOf(r.trait) + 1) % 3]; r.touche = true;
            t.dataset.t = r.trait; t.dataset.touche = '1'; t.setAttribute('aria-label', 'Trait : ' + NOM_TRAIT[r.trait] + ' (toucher pour changer)');
          });
          t.dataset.t = r.trait; if (r.touche) t.dataset.touche = '1'; t.setAttribute('aria-label', 'Trait : ' + NOM_TRAIT[r.trait] + ' (toucher pour changer)');
          t.innerHTML = '<span>0</span>';
          cellule('tval ttrait' + classe, t);
        })(m);
      }
      cellule('tval tvide' + classe);
    }
    function dessiner() {
      var n = racines.length;
      while (tab.firstChild) tab.removeChild(tab.firstChild);
      var cols = ['minmax(4em, max-content)'];
      for (var c = 0; c < 2 * n + 3; c++) cols.push(c % 2 === 0 ? 'minmax(2.4em, auto)' : 'minmax(1.9em, 1fr)');
      tab.style.gridTemplateColumns = cols.join(' ');
      // ligne des x
      cellule('tlab tx', lab);
      cellule('tx tval', gauche);
      for (var k = 0; k <= n; k++) {
        (function (k) { cellule('tx tint', bouton('tab-plus', '+', 'Ajouter une valeur de x ici', function () { ajouter(k); })); })(k);
        if (k < n) {
          (function (k) {
            var boite = el('div', 'tab-valeur'); boite.appendChild(racines[k].mf);
            boite.appendChild(bouton('tab-suppr', '×', 'Retirer cette valeur', function () { retirer(k); }));
            cellule('tx tval', boite);
          })(k);
        }
      }
      cellule('tx tval', droite);
      if (ls) { cellule('tlab tsg', labS); ligneSignes(sgn, ' tsg'); }     // ligne « signe de f′(x) »
      // ligne du signe (tableau de signes) ou des variations
      cellule('tlab', labL);
      if (!vari) { ligneSignes(inter, ''); return; }
      var cg = cellule('tval timg', finiG ? imgG : null); cg.dataset.i = 0;
      for (var m = 0; m <= n; m++) {
        (function (m) {
          var b = bouton('signe sint fleche', flecheLongue(inter[m]), 'Sens de variation sur l’intervalle ' + (m + 1), function () {
            inter[m] = FLECHES[(FLECHES.indexOf(inter[m]) + 1) % FLECHES.length];
            b.innerHTML = flecheLongue(inter[m]); b.dataset.v = inter[m];
            b.setAttribute('aria-label', 'Sens de variation sur l’intervalle ' + (m + 1) + (inter[m] ? ' : ' + (inter[m] === '↗' ? 'croissante' : 'décroissante') : '')); majPositions();
          });
          b.dataset.v = inter[m];
          cellule('tint', b);
        })(m);
        if (m < n) { var ci = cellule('tval timg', racines[m].img); ci.dataset.i = m + 1; }
      }
      var cd = cellule('tval timg', finiD ? imgD : null); cd.dataset.i = n + 1; majPositions();
    }
    dessiner();
    wrap.appendChild(tab); box.appendChild(wrap);
    var aide = el('p', 'quiz-aide-tab', vari
      ? 'Le bouton <b>+</b> ajoute une valeur de \\(x\\) (× la retire).' + (ls ? ' Touche une case de la ligne du signe pour y mettre + ou −, et un trait pour choisir : pointillés, trait avec un 0, ou double trait (valeur interdite).' : '') + ' Touche un rond pour tracer la flèche (montante, puis descendante), et écris les images au bout des flèches' + (avecLim ? ' (aux bornes : les limites, +∞ ou −∞ dans l’onglet ≤∈ℝ).' : '.')
      : 'Le bouton <b>+</b> ajoute une valeur de \\(x\\) (× la retire). Touche une case pour y mettre + ou −, et un trait pour choisir : pointillés, trait avec un 0, ou double trait (valeur interdite).');
    box.appendChild(aide); rendre(aide);

    function lire(mf) { return evaluer(lireTeX(q, mf.value), {}); }
    function lireSiRempli(mf) { if (!mf.value) return NaN; try { return lire(mf); } catch (e) { return NaN; } }
    function champs() { return [gauche, droite].concat(racines.map(function (r) { return r.mf; }), vari ? [imgG, imgD].concat(racines.map(function (r) { return r.img; })) : []); }
    return {
      el: box,
      lire: function () {
        var e = { valeurs: [], traits: [], signes: (ls ? sgn : inter).slice(), fleches: vari ? inter.slice() : [], images: [] };
        e.vide = !touche && !racines.length && champs().every(function (mf) { return !mf || !String(mf.value || '').trim(); }) && inter.every(function (x) { return !x; });
        var tx = function (mf) { return mf ? String(mf.value || '') : ''; };   // écritures tapées, pour le rapport du quiz noté (25 nov. 2026)
        e.tex = { gauche: tx(gauche), droite: tx(droite), valeurs: racines.map(function (r) { return tx(r.mf); }),
          images: vari ? [finiG ? tx(imgG) : ''].concat(racines.map(function (r) { return tx(r.img); }), [finiD ? tx(imgD) : '']) : [] };
        try { e.gauche = lire(gauche); e.droite = lire(droite); racines.forEach(function (r) { e.valeurs.push(lire(r.mf)); e.traits.push(r.trait); }); }
        catch (err) { e.erreur = err.message === 'vide' ? (q.bornes ? 'Remplis toutes les cases de la ligne des x.' : 'Remplis toutes les cases de la ligne des x (aux extrémités : −∞ et +∞).') : 'Une valeur de la ligne des x est illisible.'; }
        if (vari) {
          e.images.push(finiG ? lireSiRempli(imgG) : null);
          racines.forEach(function (r) { e.images.push(lireSiRempli(r.img)); });
          e.images.push(finiD ? lireSiRempli(imgD) : null);
        }
        if (!avecSigne) e.traits = [];
        return e;
      },
      marquer: function () {},
      figer: function () {
        fige = true; box.classList.add('fige');
        box.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
        figerChamps(champs());
      }
    };
  }

  /* ----- repère : placer un point, tracer une droite (deux points), droite graduée ----- */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, at) { var e = document.createElementNS(SVGNS, tag); for (var a in at) e.setAttribute(a, at[a]); return e; }
  function fmt(v) { return String(Math.round(v * 100) / 100).replace('.', ',').replace('-', '−'); }
  Quiz.prototype.repere = function (q, zone) {
    var pts = [], U = 40;                                     // unité : 40 px
    var gr = q.mode === 'graduee';
    var f = q.fenetre || (gr ? [-5, 5] : [-5, 5, -5, 5]);
    var xmin = f[0], xmax = f[1], ymin = gr ? -0.6 : f[2], ymax = gr ? 0.6 : f[3];
    var pas = q.pas || 1, grad = q.graduation || pas;
    if (gr) U = Math.min(60, 560 / (xmax - xmin));
    var W = (xmax - xmin) * U, H = (ymax - ymin) * U, M = 22;
    var svg = svgEl('svg', { viewBox: (-M) + ' ' + (-M) + ' ' + (W + 2 * M) + ' ' + (H + 2 * M), class: 'quiz-repere' + (gr ? ' graduee' : ''), role: 'img', 'aria-label': gr ? 'Droite graduée' : 'Repère quadrillé' });
    function X(x) { return (x - xmin) * U; }
    function Y(y) { return (ymax - y) * U; }
    var fond = svgEl('rect', { x: -M, y: -M, width: W + 2 * M, height: H + 2 * M, class: 'r-fond' }); svg.appendChild(fond);
    var g = svgEl('g', {}); svg.appendChild(g);
    if (!gr) {
      for (var i = Math.ceil(xmin); i <= xmax; i++) g.appendChild(svgEl('line', { x1: X(i), y1: 0, x2: X(i), y2: H, class: 'r-grille' }));
      for (var j = Math.ceil(ymin); j <= ymax; j++) g.appendChild(svgEl('line', { x1: 0, y1: Y(j), x2: W, y2: Y(j), class: 'r-grille' }));
      g.appendChild(svgEl('line', { x1: 0, y1: Y(0), x2: W, y2: Y(0), class: 'r-axe' }));
      g.appendChild(svgEl('line', { x1: X(0), y1: 0, x2: X(0), y2: H, class: 'r-axe' }));
      var et = q.etiquettes || 1;
      for (var a = Math.ceil(xmin); a <= xmax; a++) if (a !== 0 && a % et === 0) { var t = svgEl('text', { x: X(a), y: Y(0) + 15, class: 'r-txt' }); t.textContent = fmt(a); g.appendChild(t); }
      for (var b = Math.ceil(ymin); b <= ymax; b++) if (b !== 0 && b % et === 0) { var t2 = svgEl('text', { x: X(0) - 6, y: Y(b) + 4, class: 'r-txt fin' }); t2.textContent = fmt(b); g.appendChild(t2); }
      var t0 = svgEl('text', { x: X(0) - 6, y: Y(0) + 15, class: 'r-txt fin' }); t0.textContent = '0'; g.appendChild(t0);
    } else {
      g.appendChild(svgEl('line', { x1: -8, y1: Y(0), x2: W + 8, y2: Y(0), class: 'r-axe' }));
      for (var v = xmin; v <= xmax + 1e-9; v += grad) {
        var vv = Math.round(v * 1e6) / 1e6;
        g.appendChild(svgEl('line', { x1: X(vv), y1: Y(0) - 7, x2: X(vv), y2: Y(0) + 7, class: 'r-axe fin' }));
      }
      (q.etiquettesGraduee || [0, 1]).forEach(function (v) { var tt = svgEl('text', { x: X(v), y: Y(0) + 26, class: 'r-txt' }); tt.textContent = fmt(v); g.appendChild(tt); });
    }
    var calque = svgEl('g', {}); svg.appendChild(calque);
    var noms = q.noms || (q.mode === 'droite' ? ['A', 'B'] : [q.nom || 'A']);
    function coupe(m, p) {            // segment de la droite y = mx + p visible dans la fenêtre
      var P = [];
      [[xmin, m * xmin + p], [xmax, m * xmax + p]].forEach(function (u) { if (u[1] >= ymin - 1e-9 && u[1] <= ymax + 1e-9) P.push(u); });
      if (m !== 0) [[(ymin - p) / m, ymin], [(ymax - p) / m, ymax]].forEach(function (u) { if (u[0] > xmin && u[0] < xmax) P.push(u); });
      return P.length >= 2 ? P : null;
    }
    function redessiner() {
      while (calque.firstChild) calque.removeChild(calque.firstChild);
      if (q.mode === 'droite' && pts.length === 2) {
        var A = pts[0], B = pts[1], seg = null;
        if (A[0] === B[0] && A[1] !== B[1]) seg = [[A[0], ymin], [A[0], ymax]];
        else if (A[0] !== B[0]) { var m = (B[1] - A[1]) / (B[0] - A[0]); seg = coupe(m, A[1] - m * A[0]); }
        if (seg) calque.appendChild(svgEl('line', { x1: X(seg[0][0]), y1: Y(seg[0][1]), x2: X(seg[1][0]), y2: Y(seg[1][1]), class: 'r-droite' }));
      }
      pts.forEach(function (P, i) {
        var x = X(P[0]), y = Y(P[1]);
        calque.appendChild(svgEl('path', { d: 'M' + (x - 6) + ' ' + (y - 6) + 'L' + (x + 6) + ' ' + (y + 6) + 'M' + (x - 6) + ' ' + (y + 6) + 'L' + (x + 6) + ' ' + (y - 6), class: 'r-point' }));
        var t = svgEl('text', { x: x + 8, y: y - 8, class: 'r-nom' }); t.textContent = noms[i] || ''; calque.appendChild(t);
      });
      info.textContent = pts.length ? pts.map(function (P, i) { return (noms[i] || '') + (gr ? ' : ' + fmt(P[0]) : '(' + fmt(P[0]) + ' ; ' + fmt(P[1]) + ')'); }).join('   ') : '';
    }
    var fini = false;
    svg.addEventListener('click', function (ev) {
      if (fini || svg.closest('.quiz-carte.reussie')) return;
      var pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      var loc = pt.matrixTransform(svg.getScreenCTM().inverse());
      var x = Math.round((loc.x / U + xmin) / pas) * pas, y = gr ? 0 : Math.round((ymax - loc.y / U) / pas) * pas;
      x = Math.max(xmin, Math.min(xmax, Math.round(x * 1e6) / 1e6)); y = Math.max(ymin, Math.min(ymax, Math.round(y * 1e6) / 1e6));
      var max = q.mode === 'droite' ? 2 : 1;
      if (pts.length >= max) pts.shift();
      pts.push([x, y]);
      redessiner();
    });
    var cadre = el('div', 'quiz-repere-cadre'); cadre.appendChild(svg); zone.appendChild(cadre);
    var bas = el('div', 'quiz-repere-bas');
    var info = el('span', 'quiz-repere-info');
    var eff = el('button', 'bouton secondaire petit', 'Effacer'); eff.type = 'button';
    eff.addEventListener('click', function () { pts = []; redessiner(); });
    bas.appendChild(info); bas.appendChild(eff); zone.appendChild(bas);
    zone.appendChild(el('p', 'quiz-aide-tab', gr ? 'Touche la droite graduée pour placer le point (toucher ailleurs le déplace).'
      : q.mode === 'droite' ? 'Touche le quadrillage pour placer deux points : la droite passe par eux. Un troisième toucher remplace le premier point.'
        : 'Touche le quadrillage pour placer le point (toucher ailleurs le déplace).'));
    redessiner();
    return function () { return verifierRepere(q, pts.map(function (P) { return P.slice(); })); };
  };

  /* ======================= 5 ter. Droite graduée à colorier, inégalités (quiz de Seconde CH01, 9 déc. 2026) =======================
     type 'droite' : l'élève COLORIE les solutions sur une droite graduée (il touche les morceaux, ou glisse le doigt), ENTOURE
     un nombre isolé (il touche sa graduation) et choisit le crochet de chaque extrémité d'une partie coloriée (il touche la
     graduation : [ comprise, ] exclue, tourné comme dans le cours de M. Colin) ; puis, si q.ecriture, il écrit S sous forme
     d'intervalle(s) ('intervalles', q.attendu) ou d'ensemble ('ensemble', q.valeurs).
     q.fenetre [xmin, xmax], q.pas (écart des graduations, 1 par défaut), q.etiquettes (écart des nombres écrits, défaut 1),
     q.solution : [{a, b, fa, fb}] (un nombre isolé : a = b, fa = fb = true ; −∞ / +∞ : -Infinity / Infinity, écrits
     '-inf' / 'inf' dans les banques), q.piegesDroite : [{solution, msg}].
     type 'inegalite' : l'élève tape une inégalité ou un encadrement (−2 ⩽ x < 6, x > −4, −4 < x) ; q.attendu en LaTeX. */
  function nbDroite(v) { return v === 'inf' || v === '+inf' ? Infinity : v === '-inf' ? -Infinity : +v; }
  function solDroite(q) {
    return (q.solution || []).map(function (s) { return { a: nbDroite(s.a), b: nbDroite(s.b), fa: !!s.fa, fb: !!s.fb }; })
      .sort(function (u, v) { return u.a - v.a; });
  }
  function egalMorceaux(r, s, crochets) {
    if (r.length !== s.length) return false;
    for (var i = 0; i < s.length; i++) {
      if (!(r[i].a === s[i].a || Math.abs(r[i].a - s[i].a) < 1e-9) || !(r[i].b === s[i].b || Math.abs(r[i].b - s[i].b) < 1e-9)) return false;
      if (crochets && (r[i].fa !== s[i].fa || r[i].fb !== s[i].fb)) return false;
    }
    return true;
  }
  function verifierDroite(q, rep) {
    rep = rep || {};
    var r = (rep.morceaux || []).slice().sort(function (u, v) { return u.a - v.a; }), s = solDroite(q);
    var t0 = String(rep.texte || '').replace(/\s|\\[,;: ]/g, '');
    if (!r.length && !rep.indecis) {
      // M. Colin (9 déc. 2026) : colorier n'est pas obligatoire quand S est demandé ; seule l'écriture de S est alors jugée
      if (q.ecriture) {
        if (!t0) return { etat: 'lecture', msg: 'Écris l’ensemble des solutions S. La droite graduée est là pour t’aider, si tu veux.' };
        var rs = verifierS(q, rep.texte);
        if (rs.etat === 'faux' && !rs.msg) rs.msg = 'Ce n’est pas le bon ensemble. Tu peux t’aider de la droite graduée.';
        return rs;
      }
      return { etat: 'lecture', msg: 'Colorie les solutions sur la droite graduée (ou entoure-les si ce sont des nombres isolés).' };
    }
    if (rep.indecis) return { etat: 'lecture', msg: 'Touche chaque extrémité de la partie coloriée pour choisir son crochet : [ si le nombre est compris, ] s’il est exclu.' };
    if (!egalMorceaux(r, s, true)) {
      var pg = (q.piegesDroite || []).filter(function (p) { return egalMorceaux(r, solDroite(p), true); })[0];
      if (pg) return { etat: 'faux', msg: pg.msg };
      if (egalMorceaux(r, s, false)) return { etat: 'faux', msg: 'La partie coloriée est la bonne : vérifie les crochets (chaque extrémité est-elle comprise ou exclue ?).' };
      if (!s.length) return { etat: 'faux', msg: 'Aucun nombre ne convient ici : ne colorie rien, et écris S = ∅ (onglet ≤∈ℝ du clavier).' };
      var pointsAtt = s.length && s.every(function (m) { return m.a === m.b; }), pointsRep = r.every(function (m) { return m.a === m.b; });
      if (pointsAtt && !pointsRep) return { etat: 'faux', msg: 'Ici, les solutions sont des nombres isolés : entoure-les (touche leur graduation) au lieu de colorier.' };
      if (!pointsAtt && pointsRep) return { etat: 'faux', msg: 'Les solutions ne sont pas seulement des nombres isolés : colorie toute la partie de la droite qui convient.' };
      return { etat: 'faux', msg: q.indiceDroite || 'Ce ne sont pas les bonnes solutions sur la droite graduée.' };
    }
    if (!q.ecriture) return { etat: 'juste' };
    var t = rep.texte || '';
    if (!String(t).replace(/\s|\\[,;: ]/g, '')) return { etat: 'lecture', msg: 'La droite est juste ! Écris maintenant l’ensemble des solutions S.' };
    var rt = verifierS(q, t);
    if (rt.etat === 'faux') return { etat: 'faux', msg: 'La droite est juste, mais pas l’écriture de S. ' + (rt.msg || 'Relis ta droite : quelles sont les bornes et les crochets ?') };
    return rt;
  }
  function verifierS(q, t) {
    if (q.ecriture === 'ensemble') return verifierEnsemble(q, t);
    if (q.ecriture !== 'libre') return verifierIntervalles(q, t);
    var s = String(t || '').replace(/^\s*S\s*=\s*/, ''), sol = solDroite(q);
    var pts = sol.length > 0 && sol.every(function (m) { return m.a === m.b; });
    var accolades = /\\\{|\\lbrace/.test(s);
    if (accolades) {
      if (!pts) return { etat: 'faux', msg: 'Les solutions ne sont pas des nombres isolés : écris un intervalle (ou une réunion d’intervalles).' };
      return verifierEnsemble({ valeurs: sol.map(function (m) { return m.a; }), forme: q.forme || 'nombre' }, s);
    }
    if (pts) {
      if (/varnothing|emptyset/.test(s)) return { etat: 'faux', msg: q.indiceFaux || '' };
      return { etat: 'lecture', msg: 'Des nombres isolés s’écrivent entre accolades : S = {… ; …} (touche { } de l’onglet ≤∈ℝ).' };
    }
    return verifierIntervalles(q, s);
  }
  Quiz.prototype.droiteSol = function (q, zone, n, entree) {
    var f = q.fenetre || [-5, 5], xmin = f[0], xmax = f[1], pas = q.pas || 1, et = q.etiquettes || 1;
    var N = Math.round((xmax - xmin) / pas) + 1;                  // graduations 0 … N−1 ; morceaux 0 … N (0 et N : vers −∞ et +∞)
    var R = 40, u = Math.max(30, Math.min(62, (560 - 2 * R) / (N - 1))), W = 2 * R + (N - 1) * u, Y0 = 46, H = 92;
    var segs = [], marques = [], i;                               // marques[k] : '' (rien), 'in' (comprise / entourée), 'out' (exclue)
    for (i = 0; i <= N; i++) segs.push(false);
    for (i = 0; i < N; i++) marques.push('');
    function V(k) { return Math.round((xmin + k * pas) * 1e6) / 1e6; }
    function X(k) { return R + k * u; }
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'quiz-droite', role: 'img', 'aria-label': 'Droite graduée à colorier' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, class: 'd-fond' }));
    var sous = svgEl('g', {}), axe = svgEl('g', {}), dessus = svgEl('g', {});
    svg.appendChild(sous); svg.appendChild(axe); svg.appendChild(dessus);
    axe.appendChild(svgEl('line', { x1: 4, y1: Y0, x2: W - 12, y2: Y0, class: 'd-axe' }));
    axe.appendChild(svgEl('path', { d: 'M' + (W - 4) + ' ' + Y0 + 'l-11 -5v10z', class: 'd-fleche' }));
    var tiques = '';
    for (i = 0; i < N; i++) {
      tiques += 'M' + X(i) + ' ' + (Y0 - 7) + 'v14';
      var v = V(i);
      if (Math.abs(v / et - Math.round(v / et)) < 1e-9) { var t = svgEl('text', { x: X(i), y: Y0 + 30, class: 'd-txt' }); t.textContent = fmt(v); axe.appendChild(t); }
    }
    axe.appendChild(svgEl('path', { d: tiques, class: 'd-tique' }));
    function zigzag(x1, x2) {                                    // hachures en zigzag, comme dans le cours
      var d = 'M' + x1 + ' ' + Y0, k = 0;
      for (var x = x1 + 3; x < x2; x += 3) d += 'L' + x + ' ' + (Y0 + ((k++ % 2) ? 4 : -4));
      return d + 'L' + x2 + ' ' + Y0;
    }
    function bornes(k) { return { g: k === 0 ? 4 : X(k - 1), d: k === N ? W - 14 : X(k) }; }
    function etatMarque(k) {                                     // 'interieur' | 'borne-g' | 'borne-d' | 'isole'
      var L = segs[k], Rr = segs[k + 1];
      return L && Rr ? 'interieur' : Rr ? 'borne-g' : L ? 'borne-d' : 'isole';
    }
    function crochet(x, ouvreVersDroite) {                       // « [ » ouvert vers la droite, « ] » ouvert vers la gauche
      var s = ouvreVersDroite ? 1 : -1;
      return svgEl('path', { d: 'M' + (x + 7 * s) + ' ' + (Y0 - 13) + 'H' + x + 'V' + (Y0 + 13) + 'H' + (x + 7 * s), class: 'd-crochet' });
    }
    function lire() {
      var m = [], indecis = false, cur = null;
      function fermer(b, fb) { cur.b = b; cur.fb = fb; m.push(cur); cur = null; }
      if (segs[0]) cur = { a: -Infinity, fa: false };
      for (var k = 0; k < N; k++) {
        var e = etatMarque(k), mk = marques[k];
        if (e === 'interieur') {                                 // un nombre exclu au milieu : « a[ ∪ ]a »
          if (mk === 'out') { fermer(V(k), false); cur = { a: V(k), fa: false }; }
          continue;
        }
        if (e === 'borne-d') { if (!mk) indecis = true; fermer(V(k), mk === 'in'); }
        else if (e === 'borne-g') { if (!mk) indecis = true; cur = { a: V(k), fa: mk === 'in' }; }
        else if (mk === 'in') m.push({ a: V(k), b: V(k), fa: true, fb: true });
      }
      if (cur) fermer(Infinity, false);
      return { morceaux: m, indecis: indecis };
    }
    function redessiner() {
      while (sous.firstChild) sous.removeChild(sous.firstChild);
      while (dessus.firstChild) dessus.removeChild(dessus.firstChild);
      for (var k = 0; k <= N; k++) {
        if (!segs[k]) continue;
        var b = bornes(k);
        sous.appendChild(svgEl('rect', { x: b.g, y: Y0 - 9, width: b.d - b.g, height: 18, class: 'd-bande' }));
        sous.appendChild(svgEl('path', { d: zigzag(b.g, b.d), class: 'd-zigzag' }));
      }
      if (segs[0]) { var ti = svgEl('text', { x: 14, y: Y0 - 18, class: 'd-inf' }); ti.textContent = '−∞'; dessus.appendChild(ti); }
      if (segs[N]) { var ts = svgEl('text', { x: W - 18, y: Y0 - 18, class: 'd-inf' }); ts.textContent = '+∞'; dessus.appendChild(ts); }
      for (var j = 0; j < N; j++) {
        var e = etatMarque(j), mk = marques[j], x = X(j);
        if (e === 'isole') { if (mk === 'in') dessus.appendChild(svgEl('circle', { cx: x, cy: Y0, r: 11, class: 'd-cercle' })); }
        else if (e === 'interieur') {
          if (mk === 'out') { dessus.appendChild(crochet(x - 6, true)); dessus.appendChild(crochet(x + 6, false)); }
        }
        else if (e === 'borne-g' || e === 'borne-d') {
          if (!mk) dessus.appendChild(svgEl('circle', { cx: x, cy: Y0, r: 12, class: 'd-afaire' }));
          else dessus.appendChild(crochet(x, (e === 'borne-g') === (mk === 'in')));
        }
      }
      info.textContent = '';
    }
    var peinture = null, fini = function () { return !!svg.closest('.quiz-carte.reussie'); };
    function local(ev) { var p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
    function marqueSous(p) {
      if (p.y < Y0 - 26 || p.y > Y0 + 40) return -1;            // la graduation ou son nombre
      var k = Math.round((p.x - R) / u);
      return k >= 0 && k < N && Math.abs(p.x - X(k)) <= Math.max(11, 0.3 * u) ? k : -1;
    }
    function segSous(p) { if (p.x < R) return 0; if (p.x > X(N - 1)) return N; return Math.min(N - 1, Math.floor((p.x - R) / u)) + 1; }
    svg.addEventListener('pointerdown', function (ev) {
      if (fini()) return;
      ev.preventDefault();
      var p = local(ev), k = marqueSous(p);
      if (k >= 0) {
        var e = etatMarque(k);
        if (e === 'isole') marques[k] = marques[k] === 'in' ? '' : 'in';
        else if (e === 'interieur') marques[k] = marques[k] === 'out' ? '' : 'out';   // exclure un nombre au milieu
        else marques[k] = marques[k] === 'in' ? 'out' : 'in';
        redessiner(); return;
      }
      var s = segSous(p);
      peinture = !segs[s]; segs[s] = peinture; redessiner();
      try { svg.setPointerCapture(ev.pointerId); } catch (x) {}
    });
    svg.addEventListener('pointermove', function (ev) {
      if (peinture === null || fini()) return;
      var s = segSous(local(ev));
      if (segs[s] !== peinture) { segs[s] = peinture; redessiner(); }
    });
    function lacher() { peinture = null; }
    svg.addEventListener('pointerup', lacher); svg.addEventListener('pointercancel', lacher);
    var cadre = el('div', 'quiz-droite-cadre'); cadre.appendChild(svg); zone.appendChild(cadre);
    var bas = el('div', 'quiz-repere-bas quiz-droite-bas'), info = el('span', 'quiz-repere-info');
    var eff = el('button', 'bouton secondaire petit', 'Effacer la droite'); eff.type = 'button';
    eff.addEventListener('click', function () { for (var a = 0; a <= N; a++) segs[a] = false; for (var b = 0; b < N; b++) marques[b] = ''; redessiner(); });
    bas.appendChild(info); bas.appendChild(eff); zone.appendChild(bas);
    zone.appendChild(el('p', 'quiz-aide-tab', 'Touche les morceaux de la droite pour les colorier (tu peux glisser le doigt ; toucher à nouveau efface). '
      + 'Touche une graduation pour l’entourer, ou, au bout d’une partie coloriée, pour choisir le crochet : [ le nombre est compris, ] il est exclu ; au milieu d’une partie coloriée, toucher une graduation l’exclut. Les bouts de la droite vont jusqu’à −∞ et +∞.'
      + (q.ecriture ? ' Colorier est facultatif : tu peux écrire S directement.' : '')));
    var mf = null;
    if (q.ecriture) {
      var lg = el('div', 'quiz-ligne quiz-droite-s');
      var pre = q.prefixe || '\\(S=\\)';
      var pf = el('span', 'quiz-prefixe', pre); lg.appendChild(pf);
      mf = entree(nouveauChamp('quiz-champ', 'Ensemble des solutions (question ' + (n + 1) + ')')); lg.appendChild(mf);
      if (q.ecriture === 'ensemble') avecSuffixe(mf, '<span class="quiz-accolade">\\(\\}\\)</span>', '<span class="quiz-accolade">\\(\\{\\)</span>');
      zone.appendChild(el('p', 'quiz-droite-puis', q.ecriture === 'intervalles' ? 'Puis écris l’ensemble des solutions sous forme d’intervalle(s) :' : 'Puis écris l’ensemble des solutions :'));
      zone.appendChild(lg); rendre(lg);
      zone.appendChild(el('p', 'quiz-aide-tab', q.ecriture === 'ensemble' ? 'Sépare les solutions par un point-virgule « ; » (touche ; du clavier 123).'
        : q.ecriture === 'libre' ? 'Selon le cas : des nombres entre accolades {… ; …}, un intervalle ou une réunion d’intervalles, ou ∅ (onglet ≤∈ℝ du clavier ; au clavier de l’ordinateur : « oo » donne ∞).'
        : 'Crochets [ ], infini ∞ et réunion ∪ : onglet ≤∈ℝ du clavier (au clavier de l’ordinateur : « oo » donne ∞).'));
    }
    redessiner();
    function rep() { var r = lire(); r.texte = mf ? mf.value : ''; return r; }
    var lireTout = function () { return verifierDroite(q, rep()); };
    lireTout.valeurs = function () { var r = rep(); return JSON.stringify({ droite: r.morceaux, S: r.texte }); };
    return lireTout;
  };

  /* ======================= 5 quater. Cercle trigonométrique (quiz de Première CH08, 23 déc. 2026) =======================
     cercleSVG(o) dessine le cercle à partir d'une description ; tous les angles sont en unités de π (0.5 = π/2), toutes les
     étiquettes sont des chaînes « 5π/6 », « -√3/2 », « M »… écrites en vraies fractions et en vrais radicaux :
       crans : 'r' (les 16 points remarquables) ou liste d'angles   -> petits points sur le cercle
       i     : [a, b, nomA, nomB, fermeA, fermeB]                    -> intervalle de l'énoncé (arc orange, bornes nommées)
       dr    : [['x' | 'y', valeur, étiquette]]                      -> droite d'abscisse (vert) ou d'ordonnée (bleu) donnée
       seg   : [['x' | 'y', v0, v1, plein0, plein1]]                 -> segment rose de l'axe
       arcs  : [[a, b]]                                              -> arc rose des solutions
       pts   : [[angle, nom, étiquette, 'p' | 'v', couleur]]         -> point plein (retenu) ou vide (exclu)
       proj  : [[angle, étiquette abscisse, étiquette ordonnée]]     -> pointillés vers les axes
       ray   : [[angle, couleur]]                                    -> rayons
       ch    : [[angle, angle]]                                      -> corde en pointillés (symétrie)
       dep   : [angle signé, étiquette]                              -> trajet depuis I, avec sa pointe
       pas   : [angle d'un pas, nombre de pas signé]                 -> trajet découpé en petits arcs égaux
       tour  : [a, b, [[a1, b1], …], durée]                          -> le point parcourt l'intervalle de a à b : tracé rouge, vert
               dans l'arc des solutions ; chaque valeur remarquable s'écrit quand on la croise (M. Colin, 29-30 nov. 2026)
     Une figure de question (q.figure, q.figureCorrection, un élément de q.figuresEtapes) peut être une telle description. */
  var C_R = 150, C_COUL = { orange: '#e0701a', vert: '#1a8f47', bleu: '#1b66c9', violet: '#7030a0', rose: '#e6007e', rouge: '#d4322c', noir: '#1d1d1f', gris: '#7b8594' };
  var CRANS_R = [0, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 5 / 6, 1, 7 / 6, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 7 / 4, 11 / 6];
  function cx(a, r) { return +((r == null ? C_R : r) * Math.cos(a * Math.PI)).toFixed(2); }
  function cy(a, r) { return +(-(r == null ? C_R : r) * Math.sin(a * Math.PI)).toFixed(2); }
  function cArc(a, b, r) {                       // chemin de l'arc de a à b (b > a : sens direct), découpé en morceaux d'un tiers de tour
    var n = Math.max(1, Math.ceil(Math.abs(b - a) / 0.6)), d = 'M' + cx(a, r) + ' ' + cy(a, r);
    for (var k = 1; k <= n; k++) { var t = a + (b - a) * k / n; d += 'A' + r + ' ' + r + ' 0 0 ' + (b > a ? 0 : 1) + ' ' + cx(t, r) + ' ' + cy(t, r); }
    return d;
  }
  function cPointe(a, sens, r, c) {              // pointe de flèche posée sur le cercle de rayon r, à l'angle a
    var x = cx(a, r), y = cy(a, r), t = a * Math.PI, ux = -Math.sin(t) * sens, uy = -Math.cos(t) * sens, nx = -uy, ny = ux;
    return '<path d="M' + x + ' ' + y + 'L' + (x - 11 * ux + 5 * nx).toFixed(1) + ' ' + (y - 11 * uy + 5 * ny).toFixed(1) + 'L' + (x - 11 * ux - 5 * nx).toFixed(1) + ' ' + (y - 11 * uy - 5 * ny).toFixed(1) + 'z" fill="' + c + '"/>';
  }
  /* étiquette mathématique : taille, puis dessin centré */
  function cLarg(t, s) { var w = 0; for (var k = 0; k < t.length; k++) w += t[k] === '√' ? 0.62 : /[−+]/.test(t[k]) ? 0.62 : /[ ;,.()[\]]/.test(t[k]) ? 0.36 : /[A-Zmw]/.test(t[k]) ? 0.72 : 0.56; return w * s; }
  function cLire(t) {
    t = String(t).replace(/-/g, '−'); var m = /^(.*?)(−?)([^−\/ ]+)\/(\d+)$/.exec(t);
    return m ? { av: m[1], sg: m[2], n: m[3], d: m[4] } : { txt: t };   // « M 5π/6 » : av = « M »
  }
  function cTaille(t, s) {
    var o = cLire(t); if (o.txt != null) return { w: cLarg(o.txt, s), h: s * 1.05 };
    return { w: cLarg(o.av + o.sg, s) + Math.max(cLarg(o.n, s), cLarg(o.d, s)) + 4 + (o.av ? 3 : 0), h: s * 2.35 };
  }
  function cMot(t, x, y, s, c, it) {             // texte simple centré, ligne de base en y ; « √3 » : vrai radical
    var H = ' paint-order="stroke" stroke="#fff" stroke-width="4" stroke-linejoin="round"';
    var i = t.indexOf('√');
    if (i < 0) return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle" font-size="' + s + '" fill="' + c + '"' + H + (it ? ' font-style="italic"' : '') + '>' + t.replace(/(^|[^a-zA-Z])([a-zA-Z])(?![a-zA-Z])/g, '$1<tspan font-style="italic">$2</tspan>') + '</text>';
    var w = cLarg(t, s), g = x - w / 2, a = cLarg(t.slice(0, i), s), r = t.slice(i + 1), wr = cLarg(r, s), q = g + a, o = '';
    if (i) o += '<text x="' + g.toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="' + s + '" fill="' + c + '"' + H + '>' + t.slice(0, i) + '</text>';
    o += '<text x="' + (q + s * 0.64).toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="' + s + '" fill="' + c + '"' + H + '>' + r + '</text>';
    return o + '<path d="M' + (q + s * 0.06).toFixed(1) + ' ' + (y - s * 0.3).toFixed(1) + 'l' + (s * 0.14).toFixed(1) + ' ' + (-s * 0.08).toFixed(1) + 'l' + (s * 0.17).toFixed(1) + ' ' + (s * 0.4).toFixed(1) + 'L' + (q + s * 0.6).toFixed(1) + ' ' + (y - s * 0.86).toFixed(1) + 'h' + (wr + s * 0.08).toFixed(1) + '" fill="none" stroke="' + c + '" stroke-width="' + (s * 0.085).toFixed(2) + '" stroke-linejoin="round"/>';
  }
  function cEtiq(t, x, y, s, c, op) {            // op : attributs du groupe
    var o = cLire(t), z = '';
    if (o.txt != null) z = cMot(o.txt, x, y + s * 0.35, s, c, /^[A-Z]$/.test(o.txt));
    else {
      var T = cTaille(t, s), g = x - T.w / 2, wn = Math.max(cLarg(o.n, s), cLarg(o.d, s)) + 4;
      if (o.av) { var wa = cLarg(o.av, s); z += cMot(o.av.trim(), g + wa / 2, y + s * 0.35, s, c, true); g += wa + 3; }
      var zs = ''; if (o.sg) { zs = cMot('−', g + cLarg('−', s) / 2, y + s * 0.35, s, c); g += cLarg('−', s); }
      z += cMot(o.n, g + wn / 2, y - s * 0.24, s, c) + cMot(o.d, g + wn / 2, y + s * 0.98, s, c) + zs;
      z += '<path d="M' + g.toFixed(1) + ' ' + y.toFixed(1) + 'h' + wn.toFixed(1) + '" stroke="' + c + '" stroke-width="' + (s * 0.085).toFixed(2) + '"/>';
    }
    return '<g' + (op || '') + '>' + z + '</g>';
  }
  function cercleSVG(o, dedans) {
    var e = [], fin = [], pris = [], K = C_COUL;
    function occupe(x, y, w, h) { pris.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2]); }
    function libre(x, y, w, h) {
      var a = x - w / 2, b = y - h / 2, c = x + w / 2, d = y + h / 2, t = 0;
      if (a < -228) t += 40 * (-228 - a); if (c > 228) t += 40 * (c - 228); if (b < -213) t += 40 * (-213 - b); if (d > 213) t += 40 * (d - 213);
      pris.forEach(function (p) { var u = Math.min(c, p[2]) - Math.max(a, p[0]), v = Math.min(d, p[3]) - Math.max(b, p[1]); if (u > 0 && v > 0) t += u * v; });
      return t;
    }
    function autour(t, a, s, c, r0, op) {        // étiquette posée à l'extérieur du cercle, près de l'angle a, à la première place libre
      var T = cTaille(t, s), mieux = null;
      [0, .035, -.035, .07, -.07, .1, -.1, .14, -.14].forEach(function (da) {
        [0, 9, 20].forEach(function (dr) {
          var an = a + da, C = Math.cos(an * Math.PI), S = -Math.sin(an * Math.PI), r = C_R + r0 + dr + Math.abs(C) * T.w / 2 + Math.abs(S) * T.h / 2, x = r * C, y = r * S;
          var n = libre(x, y, T.w + 3, T.h + 2) + Math.abs(da) * 60 + dr * 0.4;
          if (!mieux || n < mieux[0]) mieux = [n, x, y];
        });
      });
      occupe(mieux[1], mieux[2], T.w + 3, T.h + 2); fin.push(cEtiq(t, mieux[1], mieux[2], s, c, op));
    }
    // axes, cercle, I, J, O, sens direct
    e.push('<path d="M-196 0H200M0 186V-190" stroke="' + K.noir + '" stroke-width="1.5"/><path d="M206 0l-10 -4v8zM0 -196l-4 10h8z" fill="' + K.noir + '"/>');
    pris.push([C_R, -4, 208, 4], [-200, -4, -C_R, 4], [-4, -198, 4, -C_R], [-4, C_R, 4, 188]);
    e.push('<circle r="' + C_R + '" fill="none" stroke="' + K.noir + '" stroke-width="1.8"/>');
    if (o.ray) o.ray.forEach(function (r) { e.push('<path d="M0 0L' + cx(r[0]) + ' ' + cy(r[0]) + '" stroke="' + (K[r[1]] || K.gris) + '" stroke-width="1.8"/>'); });
    if (o.i) { e.push('<path d="' + cArc(o.i[0], o.i[1], C_R) + '" fill="none" stroke="' + K.orange + '" stroke-width="4.5"/>'); }
    if (o.arcs) o.arcs.forEach(function (a) { e.push('<path d="' + cArc(a[0], a[1], C_R) + '" fill="none" stroke="' + K.rose + '" stroke-width="6.5"/>'); });
    if (o.ch) o.ch.forEach(function (c) { e.push('<path d="M' + cx(c[0]) + ' ' + cy(c[0]) + 'L' + cx(c[1]) + ' ' + cy(c[1]) + '" stroke="' + K.gris + '" stroke-width="1.6" stroke-dasharray="6 5"/>'); });
    if (o.seg) o.seg.forEach(function (g) {
      var x = g[0] === 'x', A = g[1] * C_R, B = g[2] * C_R;
      e.push(x ? '<path d="M' + A + ' 0H' + B + '" stroke="' + K.rose + '" stroke-width="6"/>' : '<path d="M0 ' + -A + 'V' + -B + '" stroke="' + K.rose + '" stroke-width="6"/>');
      [[A, g[3]], [B, g[4]]].forEach(function (p) { fin.push('<circle cx="' + (x ? p[0] : 0) + '" cy="' + (x ? 0 : -p[0]) + '" r="5" fill="' + (p[1] ? K.rose : '#fff') + '" stroke="' + K.rose + '" stroke-width="2.2"/>'); });
    });
    if (o.dr) o.dr.forEach(function (d) {
      var x = d[0] === 'x', v = d[1], h = Math.sqrt(Math.max(0, 1 - v * v)) * C_R, c = x ? K.vert : K.bleu, p = v * C_R, L = Math.max(h + 14, 40);
      e.push('<path d="' + (x ? 'M' + p + ' ' + -L + 'V' + L : 'M' + -L + ' ' + -p + 'H' + L) + '" stroke="' + c + '" stroke-width="2.4" stroke-dasharray="8 5"/>');
      if (d[2] != null) {
        var T = cTaille(d[2], 19), X, Y;
        // près de l'axe, du côté de O si possible ; sinon la première place libre (deux droites voisines)
        var cote = Math.abs(v) < 0.01 ? -1 : v > 0 ? -1 : 1, places = x
          ? [[cote, 1], [-cote, 1], [cote, -1], [-cote, -1]].map(function (z) { return [p + z[0] * (T.w / 2 + 6), z[1] * (T.h / 2 + 7)]; })
          : [[-1, -cote], [1, -cote], [-1, cote], [1, cote]].map(function (z) { return [z[0] * (T.w / 2 + 8), -p + z[1] * (T.h / 2 + 4)]; });
        var bonne = places.map(function (z, n) { var g = o.dr.some(function (e2) { return e2 !== d && e2[0] === d[0] && (x ? Math.abs(z[0] - e2[1] * C_R) < T.w / 2 : Math.abs(z[1] + e2[1] * C_R) < T.h / 2); }); return [libre(z[0], z[1], T.w, T.h) + n * 8 + (g ? 40 : 0), z]; }).sort(function (u, w) { return u[0] - w[0]; })[0][1];
        X = bonne[0]; Y = bonne[1];
        occupe(X, Y, T.w, T.h); fin.push(cEtiq(d[2], X, Y, 19, c));
      }
    });
    if (o.proj) o.proj.forEach(function (p) {
      var X = cx(p[0]), Y = cy(p[0]);
      if (p[1] != null) { e.push('<path d="M' + X + ' ' + Y + 'V0" stroke="' + K.vert + '" stroke-width="2" stroke-dasharray="5 4"/>'); var T = cTaille(p[1], 19); fin.push('<circle cx="' + X + '" r="3.5" fill="' + K.vert + '"/>' + cEtiq(p[1], X, Y < 0 ? T.h / 2 + 7 : -T.h / 2 - 7, 19, K.vert)); }
      if (p[2] != null) { e.push('<path d="M' + X + ' ' + Y + 'H0" stroke="' + K.bleu + '" stroke-width="2" stroke-dasharray="5 4"/>'); var U = cTaille(p[2], 19); fin.push('<circle cy="' + Y + '" r="3.5" fill="' + K.bleu + '"/>' + cEtiq(p[2], X > 0 ? -U.w / 2 - 8 : U.w / 2 + 8, Y, 19, K.bleu)); }
    });
    if (o.crans) (o.crans === 'r' ? CRANS_R : o.crans).forEach(function (a) { e.push('<circle cx="' + cx(a) + '" cy="' + cy(a) + '" r="4" fill="#fff" stroke="' + K.noir + '" stroke-width="1.6"/>'); });
    if (o.pas) {
      var np = Math.abs(o.pas[1]), sp = o.pas[1] < 0 ? -1 : 1;
      for (var k = 0; k < np; k++) e.push('<path d="' + cArc(sp * o.pas[0] * k, sp * o.pas[0] * (k + 1), C_R - 15) + '" fill="none" stroke="' + (k % 2 ? '#f2a65e' : K.orange) + '" stroke-width="5"/>');
      e.push(cPointe(sp * (o.pas[0] * np), sp, C_R - 15, K.orange));
    }
    if (o.dep) {
      var A = o.dep[0], s1 = A < 0 ? -1 : 1, m = A / 2, r1 = C_R - 15;
      if (Math.abs(A) > 0.01) {
        if (!o.pas) e.push('<path d="' + cArc(0, A - s1 * 0.02, r1) + '" fill="none" stroke="' + K.orange + '" stroke-width="3.2"/>' + cPointe(A, s1, r1, K.orange));
        if (o.dep[1] != null) { var Td = cTaille(o.dep[1], 20), rm = r1 - 12 - Math.abs(Math.cos(m * Math.PI)) * Td.w / 2 - Math.abs(Math.sin(m * Math.PI)) * Td.h / 2, mm = Math.abs(Math.sin(m * Math.PI * 2)) < 0.2 ? m + s1 * 0.07 : m; fin.push(cEtiq(o.dep[1], cx(mm, rm), cy(mm, rm), 20, K.orange)); }
      }
    }
    if (o.tour) {                                // le point parcourt l'intervalle : tracé rouge hors des solutions, vert dedans
      var a = o.tour[0], b = o.tour[1], D = o.tour[3] || Math.max(2, 2.8 * (b - a)), r2 = C_R + 11, bornes = [a, b], vals = [], temps = [];
      function inst(x) { return D * (x - a) / (b - a); }
      (o.tour[2] || []).forEach(function (z) { bornes.push(z[0], z[1]); });
      bornes = bornes.filter(function (x, i) { return x >= a - 1e-9 && x <= b + 1e-9 && bornes.indexOf(x) === i; }).sort(function (x, y) { return x - y; });
      for (var j = 0; j + 1 < bornes.length; j++) {
        var u = bornes[j], v = bornes[j + 1], mil = (u + v) / 2, vert = (o.tour[2] || []).some(function (z) { return mil > z[0] && mil < z[1]; }), t0 = inst(u), dt = inst(v) - t0, c = vert ? K.vert : K.rouge;
        e.push('<path d="' + cArc(u, v, r2) + '" pathLength="100" fill="none" stroke="' + c + '" stroke-width="' + (vert ? 5.5 : 3.5) + '" stroke-dasharray="100" stroke-dashoffset="0">' + (t0 > 0 ? '<set attributeName="stroke-dashoffset" to="100" begin="0s" dur="' + t0.toFixed(2) + 's"/>' : '') + '<animate attributeName="stroke-dashoffset" from="100" to="0" begin="' + t0.toFixed(2) + 's" dur="' + dt.toFixed(2) + 's" fill="freeze"/></path>');
        vals.push(c); temps.push((t0 / D).toFixed(4));
      }
      for (var q = Math.ceil(a * 12 - 1e-6); q <= b * 12 + 1e-6; q++) {       // multiples de π/6 et de π/4 croisés
        if ((q % 2 && q % 3) || q / 12 <= a + 1e-6 || q / 12 >= b - 1e-6) continue;
        var f = q / 12, n = q, d = 12, g = pgcd(q, 12) || 12; n /= g; d /= g;
        var lt = n === 0 ? '0' : (n === 1 ? 'π' : n === -1 ? '−π' : n + 'π') + (d > 1 ? '/' + d : ''), S = 13, Tq = cTaille(lt, S), axe = q % 6 === 0, rq = C_R - 9 - Math.abs(Math.cos(f * Math.PI)) * Tq.w / 2 - Math.abs(Math.sin(f * Math.PI)) * Tq.h / 2, fq = axe ? f + (q % 12 === 0 ? 0.05 : -0.045) : f;
        for (var rec = 0; rec < 3 && (libre(cx(fq, rq), cy(fq, rq), Tq.w, Tq.h) > 0.5 || (o.dr || []).some(function (z) { var w = z[1] * C_R; return z[0] === 'x' ? Math.abs(cx(fq, rq) - w) < Tq.w / 2 + 3 : Math.abs(-cy(fq, rq) - w) < Tq.h / 2 + 3; })); rec++) rq -= 14;
        if (rec === 3) continue;                    // toujours pas de place : la valeur n'est pas écrite (elle n'est qu'un repère)
        occupe(cx(fq, rq), cy(fq, rq), Tq.w, Tq.h); fin.push(cEtiq(lt, cx(fq, rq), cy(fq, rq), S, K.gris, '><set attributeName="opacity" to="0" begin="0s" dur="' + inst(f).toFixed(2) + 's"/'));
      }
      fin.push('<g transform="rotate(' + (-180 * b) + ')"><circle cx="' + C_R + '" r="7.5" fill="' + vals[vals.length - 1] + '" stroke="#fff" stroke-width="2">' + (vals.length > 1 ? '<animate attributeName="fill" calcMode="discrete" values="' + vals.join(';') + '" keyTimes="' + temps.join(';') + '" dur="' + D.toFixed(2) + 's" fill="freeze"/>' : '')
        + '</circle><animateTransform attributeName="transform" type="rotate" from="' + (-180 * a) + '" to="' + (-180 * b) + '" dur="' + D.toFixed(2) + 's" fill="freeze"/></g>');
    }
    (o.pts || []).forEach(function (p) {
      var c = K[p[4]] || K.violet;
      fin.push('<circle cx="' + cx(p[0]) + '" cy="' + cy(p[0]) + '" r="6.2" fill="' + (p[3] === 'v' ? '#fff' : c) + '" stroke="' + c + '" stroke-width="2.6"/>'); occupe(cx(p[0]), cy(p[0]), 14, 14);
    });
    (o.pts || []).forEach(function (p) { var t = (p[1] || '') + (p[1] && p[2] ? ' ' : '') + (p[2] || ''); if (t) autour(t, p[0], 21, K[p[4]] || K.violet, o.tour ? 19 : 12); });
    if (o.i) {
      var ia = o.i[0], ib = o.i[1];
      if (Math.abs(Math.abs(ib - ia) - 2) < 1e-6 && !/\//.test(o.i[2] + o.i[3])) autour(o.i[2] + ' ; ' + o.i[3], ia, 19, K.orange, o.tour ? 19 : 12);
      else { autour(o.i[2], ia, 19, K.orange, o.tour ? 19 : 12); autour(o.i[3], ib, 19, K.orange, o.tour ? 19 : 12); }
    }
    if (!o.i || ![o.i[0], o.i[1]].some(function (x) { return Math.abs(Math.round(x / 2) * 2 - x) < 1e-6; }) ) autour('I', -0.045, 18, K.noir, o.tour ? 17 : 5); else autour('I', -0.06, 18, K.noir, o.tour ? 17 : 5);
    autour('J', 0.545, 18, K.noir, o.tour ? 17 : 5);
    fin.push(cEtiq('O', -12, 14, 18, K.noir));
    fin.push('<path d="M196 -168A205 205 0 0 0 160 -203" fill="none" stroke="' + K.noir + '" stroke-width="1.8"/><path d="M155 -207l12.5 2.5l-6 8.5z" fill="' + K.noir + '"/>' + cEtiq('+', 196, -196, 20, K.noir));
    var corps = '<g font-family="Georgia, \'Times New Roman\', serif">' + e.join('') + fin.join('') + '</g>';
    return dedans ? corps : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-230 -215 460 430" width="460" height="430"><rect x="-230" y="-215" width="460" height="430" fill="#fff"/>' + corps + '</svg>';
  }
  /* adresse d'une figure : une chaîne reste telle quelle ; une description de cercle devient une image (data URI). neuf : une
     image animée repart du début chaque fois qu'on arrive à son étape (sinon le navigateur garde le même déroulé). */
  var nFig = 0;
  function srcFigure(f, neuf) {
    if (!f || typeof f !== 'object') return f;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cercleSVG(f) + (f.tour && neuf ? '<!--' + (++nFig) + '-->' : ''));
  }

  /* ----- type 'cercle' : l'élève touche le cercle pour placer un ou plusieurs points-images -----
     q.points (angles attendus, en unités de π), q.crans ('r' ou liste d'angles), q.base (description dessinée dessous : un
     point M donné…), q.nom (nom écrit près du point), q.max (nombre de points qu'on peut placer : 1 pour un seul point),
     q.piegesPoints : [{ points: […], msg }]. Réponse : la liste des angles placés. */
  function memePoint(a, b) { var d = Math.abs(a - b) % 2; return Math.min(d, 2 - d) < 1e-4; }        // les banques donnent les angles à 5 décimales
  function memesPoints(P, Q) { return P.length === Q.length && P.every(function (a) { return Q.some(function (b) { return memePoint(a, b); }); }); }
  function verifierCercle(q, rep) {
    rep = rep || [];
    if (!rep.length) return { etat: 'lecture', msg: q.points.length > 1 || (q.max || 1) > 1 ? 'Touche le cercle pour placer les points.' : 'Touche le cercle pour placer le point.' };
    if (memesPoints(rep, q.points)) return { etat: 'juste' };
    var pg = (q.piegesPoints || []).filter(function (p) { return memesPoints(rep, p.points); })[0];
    if (pg) return { etat: 'faux', msg: pg.msg };
    var bons = rep.filter(function (a) { return q.points.some(function (b) { return memePoint(a, b); }); }).length;
    if (bons === rep.length) return { etat: 'faux', msg: q.points.length - bons > 1 ? 'Ce que tu as placé est juste, mais il manque des points.' : 'Ce que tu as placé est juste, mais il manque un point.' };
    if (bons === q.points.length) return { etat: 'faux', msg: rep.length - bons > 1 ? 'Il y a des points en trop.' : 'Il y a un point en trop.' };
    return { etat: 'faux', msg: q.indiceFaux || '' };
  }
  Quiz.prototype.cercle = function (q, zone) {
    var crans = q.crans && q.crans !== 'r' ? q.crans : CRANS_R, max = q.max || Math.max(1, q.points.length), mis = [], vise = -1;
    var base = {}; for (var c in (q.base || {})) base[c] = q.base[c];
    base.crans = crans;
    var svg = svgEl('svg', { viewBox: '-230 -215 460 430', class: 'quiz-repere quiz-cercle', role: 'application', tabindex: '0', 'aria-label': 'Cercle trigonométrique : touche le cercle pour placer ' + (max > 1 ? 'les points' : 'le point') + '. Au clavier : flèches pour se déplacer, Entrée pour placer.' });
    svg.appendChild(svgEl('rect', { x: -230, y: -215, width: 460, height: 430, fill: '#fff' }));
    var fond = svgEl('g', {}); fond.innerHTML = cercleSVG(base, true); svg.appendChild(fond);
    var calque = svgEl('g', {}); svg.appendChild(calque);
    function gele() { return !!svg.closest('.quiz-carte.reussie'); }
    function redessiner() {
      calque.innerHTML = (vise >= 0 && !gele() ? '<circle cx="' + cx(crans[vise]) + '" cy="' + cy(crans[vise]) + '" r="11" class="qc-vise"/>' : '')
        + mis.map(function (k) { return '<circle cx="' + cx(crans[k]) + '" cy="' + cy(crans[k]) + '" r="8.5" class="qc-mis"/>' + (q.nom && max === 1 ? '<g class="qc-nom">' + cEtiq(q.nom, cx(crans[k], C_R + 22), cy(crans[k], C_R + 22), 19, C_COUL.rouge) + '</g>' : ''); }).join('');
      info.textContent = max > 1 ? (mis.length ? mis.length + (mis.length > 1 ? ' points placés' : ' point placé') : '') : '';
      eff.disabled = !mis.length;
    }
    function proche(ev) {
      var pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      var l = pt.matrixTransform(svg.getScreenCTM().inverse()); if (Math.sqrt(l.x * l.x + l.y * l.y) < 45) return -1;     // au centre : rien
      var a = Math.atan2(-l.y, l.x) / Math.PI, m = -1, d = 9;
      crans.forEach(function (x, k) { var e = Math.abs(x - a) % 2; e = Math.min(e, 2 - e); if (e < d) { d = e; m = k; } });
      return m;
    }
    function poser(k) {
      if (k < 0 || gele()) return;
      var j = mis.indexOf(k);
      if (j >= 0) mis.splice(j, 1); else { if (mis.length >= max) mis.shift(); mis.push(k); }
      redessiner();
    }
    svg.addEventListener('click', function (ev) { poser(proche(ev)); });
    svg.addEventListener('pointermove', function (ev) { if (ev.pointerType !== 'mouse') return; var k = proche(ev); if (k !== vise) { vise = k; redessiner(); } });
    svg.addEventListener('pointerleave', function () { if (vise >= 0) { vise = -1; redessiner(); } });
    svg.addEventListener('keydown', function (ev) {
      var n = crans.length;
      if (/^Arrow(Left|Up)$/.test(ev.key)) { ev.preventDefault(); vise = (vise + 1) % n; redessiner(); }
      else if (/^Arrow(Right|Down)$/.test(ev.key)) { ev.preventDefault(); vise = (Math.max(vise, 0) + n - 1) % n; redessiner(); }
      else if ((ev.key === 'Enter' || ev.key === ' ') && vise >= 0) { ev.preventDefault(); poser(vise); }
    });
    var cadre = el('div', 'quiz-repere-cadre'); cadre.appendChild(svg); zone.appendChild(cadre);
    var bas = el('div', 'quiz-repere-bas'), info = el('span', 'quiz-repere-info'), eff = el('button', 'bouton secondaire petit', 'Effacer'); eff.type = 'button';
    eff.addEventListener('click', function () { mis = []; redessiner(); });
    bas.appendChild(info); bas.appendChild(eff); zone.appendChild(bas);
    zone.appendChild(el('p', 'quiz-aide-tab', max > 1 ? 'Touche les points du cercle pour les choisir (toucher à nouveau un point l’enlève).' : 'Touche un des points du cercle (toucher ailleurs déplace ta réponse).'));
    redessiner();
    return function () { return verifierCercle(q, mis.map(function (k) { return crans[k]; })); };
  };

  /* ----- inégalité ou encadrement tapé : −2 ⩽ x < 6, x > −4 ----- */
  var RELATIONS = { '<': 1, '>': 1, '\\le': 1, '\\ge': 1 };
  function lireInegalite(latex, lettre) {
    var tk = decouper(String(latex || ''));
    if (!tk.length) throw new Erreur('vide');
    if (tk.indexOf('\\in') >= 0 || tk.indexOf('[') >= 0 || tk.indexOf(']') >= 0) throw new Erreur('intervalle');
    if (tk.some(function (t) { return t === '\\infty'; })) throw new Erreur('infini');
    function petit(o) { return o === '<' || o === '\\le'; }
    function large(o) { return o === '\\le' || o === '\\ge'; }
    var parts = [[]], ops = [];
    tk.forEach(function (t) { if (RELATIONS[t]) { ops.push(t); parts.push([]); } else parts[parts.length - 1].push(t); });
    if (!ops.length) throw new Erreur('sans');
    if (ops.length > 2 || parts.some(function (p) { return !p.length; })) throw new Erreur('lecture');
    function estX(p) { return p.length === 1 && p[0] === lettre; }
    function val(p) { var v = evaluer(analyserTk(p), {}); if (!isFinite(v)) throw new Erreur('lecture'); return v; }
    function centreAbs(p) {                                      // |x − c| (ou |c − x|) : le centre c, sinon null
      if (p.length < 3 || p[0] !== '|' || p[p.length - 1] !== '|') return null;
      var a = analyserTk(p.slice(1, -1)), e0 = {}, e1 = {}; e0[lettre] = 0; e1[lettre] = 1;
      var v0 = evaluer(a, e0), v1 = evaluer(a, e1), e2 = {}; e2[lettre] = 2.5;
      if (!isFinite(v0) || Math.abs(Math.abs(v1 - v0) - 1) > 1e-9 || Math.abs(evaluer(a, e2) - (v0 + 2.5 * (v1 - v0))) > 1e-9) return null;
      return v1 > v0 ? -v0 : v0;
    }
    if (ops.length === 1 && (centreAbs(parts[0]) !== null || centreAbs(parts[1]) !== null)) {   // |x − c| < r (centre et rayon)
      var oa = ops[0], ia = centreAbs(parts[0]) !== null ? 0 : 1, ca = centreAbs(parts[ia]), ra = val(parts[1 - ia]);
      if (ia === 1) oa = { '<': '>', '>': '<', '\\le': '\\ge', '\\ge': '\\le' }[oa];
      if (!petit(oa)) throw new Erreur('abs-sup');
      if (!(ra > 0)) throw new Erreur('vide-ens');
      return { a: ca - ra, b: ca + ra, fa: large(oa), fb: large(oa), abs: true };
    }
    var r = { a: -Infinity, b: Infinity, fa: false, fb: false };
    if (ops.length === 1) {
      var o = ops[0], v;
      if (estX(parts[0])) { v = val(parts[1]); }
      else if (estX(parts[1])) { v = val(parts[0]); o = { '<': '>', '>': '<', '\\le': '\\ge', '\\ge': '\\le' }[o]; }
      else throw new Erreur('lettre');
      if (petit(o)) { r.b = v; r.fb = large(o); } else { r.a = v; r.fa = large(o); }
      return r;
    }
    if (!estX(parts[1])) throw new Erreur('milieu');
    if (petit(ops[0]) !== petit(ops[1])) throw new Erreur('sens');
    var g = val(parts[0]), d = val(parts[2]);
    if (petit(ops[0])) { r.a = g; r.fa = large(ops[0]); r.b = d; r.fb = large(ops[1]); }
    else { r.a = d; r.fa = large(ops[1]); r.b = g; r.fb = large(ops[0]); }
    if (!(r.a < r.b)) throw new Erreur('vide-ens');
    return r;
  }
  function verifierInegalite(q, latex) {
    var x = q.variable || 'x', r;
    try { r = lireInegalite(latex, x); }
    catch (e) {
      var m = {
        vide: 'Écris une inégalité, par exemple ' + x + ' > 3 ou −1 < ' + x + ' ⩽ 4.',
        intervalle: 'On attend une inégalité (avec <, >, ⩽ ou ⩾), pas un intervalle.',
        infini: 'Pas de ∞ dans une inégalité : par exemple, x ∈ ]3 ; +∞[ s’écrit simplement x > 3.',
        sans: 'Il manque le symbole <, >, ⩽ ou ⩾ (clavier 123 ou onglet ≤∈ℝ ; au clavier : « <= » donne ⩽).',
        lettre: 'L’inégalité doit porter sur ' + x + '.',
        milieu: 'Dans un encadrement, ' + x + ' s’écrit au milieu : a < ' + x + ' < b.',
        sens: 'Dans un encadrement, les deux symboles vont dans le même sens (a < ' + x + ' ⩽ b).',
        'abs-sup': 'Ici, on attend une écriture de la forme |' + x + ' − a| < r ou |' + x + ' − a| ⩽ r.',
        'vide-ens': 'Aucun nombre ne vérifie cet encadrement : la plus petite borne s’écrit du côté de la pointe de « < ».'
      }[e.message];
      return { etat: 'lecture', msg: m || 'Je n’arrive pas à lire cette inégalité.' };
    }
    var att = lireInegalite(q.attendu, x);
    if (att.abs && !r.abs) return { etat: 'faux', msg: 'Écris-le à l’aide d’une valeur absolue : |' + x + ' − a| < r ou |' + x + ' − a| ⩽ r, avec a le centre et r le rayon.' };
    if (!att.abs && r.abs) return { etat: 'faux', msg: 'On attend ici une inégalité sans valeur absolue.' };
    function pres(a, b) { return a === b || (isFinite(a) && isFinite(b) && Math.abs(a - b) < 1e-9); }
    if (pres(r.a, att.a) && pres(r.b, att.b)) {
      if (r.fa === att.fa && r.fb === att.fb) return { etat: 'juste' };
      return { etat: 'faux', msg: 'Les nombres sont les bons : vérifie si chaque inégalité est stricte (<) ou large (⩽), c’est-à-dire si chaque borne est comprise ou non.' };
    }
    var bornesR = [r.a, r.b].filter(isFinite), bornesA = [att.a, att.b].filter(isFinite);
    if (bornesR.length === bornesA.length && bornesR.every(function (v, i) { return pres(v, bornesA[i]); }))
      return { etat: 'faux', msg: 'Les nombres sont les bons, mais pas le sens de l’inégalité : de quel côté sont les solutions ?' };
    return { etat: 'faux', msg: q.indiceFaux || 'Ce n’est pas la bonne inégalité.' };
  }

  /* ======================= 5 quater. Types des quiz de chapitre : saisie et figures (1ère CH03, 14 nov. 2026) ======================= */
  /* Chaque saisie rend { el, lire() → réponse (format de reponseAttendue), marquer(résultat), figer() } ; la vérification
     est celle de verifierReponse. Classes préfixées « qz- » (site.css, « Quiz de chapitre »). */
  var LETTRES = 'ABCDEFGH';
  var NOUVEAUX = { qcm: 1, vf: 1, associer: 1, tableau: 1, arbre: 1, exercice: 1, scratch: 1, atelier: 1 };
  function texteJoli(t) {                        // texte brut d'un message : « P_A(B) », « P_C₁(S) » avec un vrai indice
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/_\{([^{}]+)\}|_([A-Za-zÀ-ÿ][\u0304\u0305]?[₀-₉0-9]*)/g, function (x, a, b) { return '<sub>' + (a || b) + '</sub>'; });
  }
  function ecrireMsg(m, txt) {                  // texte simple ; avec des formules \( … \), elles sont rendues
    if (txt && /\\\(/.test(txt)) { m.innerHTML = txt; rendre(m); }
    else if (txt && /_/.test(txt)) m.innerHTML = texteJoli(txt);
    else m.textContent = txt || '';
  }
  function texteSimple(tex) {                   // « \overline{A} » → « A barre » (étiquettes pour les lecteurs d'écran)
    return String(tex == null ? '' : tex).replace(/<[^>]*>/g, ' ').replace(/\\\(|\\\)/g, ' ').replace(/\\overline\{([^{}]*)\}/g, '$1 barre')
      .replace(/\\cap/g, ' inter ').replace(/\\cup/g, ' union ').replace(/\{,\}/g, ',').replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  }
  function celluleHTML(c) {                     // une cellule : HTML ; un nombre LaTeX écrit sans \( \) (« 0{,}3 ») y est mis
    c = String(c == null ? '' : c);
    return !/\\\(/.test(c) && !/</.test(c) && /\\|\{,\}|\^|_/.test(c) ? '\\(' + c + '\\)' : c;
  }
  /* Une ligne de cases « texte {0} texte {1} » : le texte qui PRÉCÈDE une case lui reste collé (span.qz-case-paire), de
     même que le texte qui suit la dernière (unité) : au retour à la ligne, « Membre de droite : » ne se sépare plus de sa
     case (relecture du quiz TERM CH02, 19 nov. 2026) ; un long texte passe à la ligne DANS sa paire. champ(i) crée la case i. */
  /* L'unité écrite juste après une case (« {0} h {1} min », « {0} degrés, c’est-à-dire {1} radians ») va avec CETTE case, pas
     avec la suivante : sur téléphone, « h » passait à la ligne avec les minutes (M. Colin, 24 déc. 2026). */
  var UNITE_CASE = /^\s*((?:\\\(\s*(?:\\%|\^\\circ|\^\{\\circ\})\s*\\\)|(?:heures?|minutes?|secondes?|jours?|ans|degrés?|radians?|rad|km\/h|m\/s|[ckdm]?m[²³]?|[mk]?g|[cm]?L|kWh|min|ms|h|s|j|J|%|€|°C?)(?![\wÀ-ÿ\/]))[,;.]?)([\s\S]*)$/;
  function poserCases(ligne, modele, champ) {
    var texte = null, dernier = null;
    function coller(t, unite) {                  // t rejoint la case précédente (même paire) ; une unité lui est liée (bloc insécable),
      if (!dernier.classList.contains('qz-case-paire')) {   // et un long texte de tête passe alors au-dessus de « case + unité »
        var g = el('span', 'qz-case-paire'); ligne.replaceChild(g, dernier); g.appendChild(dernier); dernier = g;
      }
      if (!unite) { dernier.appendChild(t); return; }
      var c = dernier.lastChild, bl = el('span', 'qz-case-bloc'); dernier.replaceChild(bl, c); bl.appendChild(c); bl.appendChild(t);
      dernier.classList.add('qz-avec-unite');
    }
    morceauxModele(String(modele)).forEach(function (m, k, tous) {
      var x = /^\{(\d+)\}$/.exec(m);
      if (x) {
        var mf = champ(+x[1]);
        if (texte) { dernier = el('span', 'qz-case-paire'); dernier.appendChild(texte); dernier.appendChild(mf); texte = null; }
        else dernier = mf;
        ligne.appendChild(dernier);
      } else if (m) {
        if (texte) ligne.appendChild(texte);
        var u = dernier && k < tous.length - 1 && UNITE_CASE.exec(m);
        if (u) { coller(el('span', 'quiz-prefixe', u[1]), true); m = u[2]; if (!m.trim()) { texte = null; return; } }
        // « \\(\\qquad\\) Membre de droite : » : l'espace de tête devient une marge à droite de ce qui précède (invisible en
        // fin de ligne) ; au retour à la ligne, l'étiquette ne commence plus par un blanc
        var e = /^\s*\\\(\s*\\(q?quad)(?![a-zA-Z])\s*/.exec(m);
        if (e && ligne.lastChild) {
          ligne.lastChild.classList.add(e[1] === 'qquad' ? 'qz-case-tres-loin' : 'qz-case-loin');
          m = '\\(' + m.slice(e[0].length);
          m = m.replace(/^\\\(\s*\\\)\s*/, '');
        }
        texte = m.trim() ? el('span', 'quiz-prefixe', m) : null;
      }
    });
    if (!texte) return;
    var fin = UNITE_CASE.exec(texte.innerHTML);
    if (dernier) coller(texte, !!fin && !fin[2].trim()); else ligne.appendChild(texte);
  }
  /* Cadre + ce qui le suit (unité, « % », accolade fermante) : un seul bloc insécable, l'unité ne passe jamais seule à la ligne */
  function avecSuffixe(mf, suf, av) {            // av : ce qui précède le cadre et lui reste collé (accolade ouvrante d'un ensemble)
    var g = el('span', 'quiz-champ-unite'), sf = el('span', 'quiz-prefixe quiz-suffixe', suf);
    mf.parentNode.replaceChild(g, mf); g.appendChild(mf); g.appendChild(sf);
    if (av) g.insertBefore(el('span', 'quiz-prefixe quiz-avant', av), mf);
    return g;
  }
  function morceauxModele(s) {                  // « texte {0} texte {1} » ; un {k} DANS une formule \( … \) n'est pas une case
    var out = [], re = /\\\([\s\S]*?\\\)|\{(\d+)\}/g, m, d = 0;
    while ((m = re.exec(s))) { if (m[1] == null) continue; out.push(s.slice(d, m.index), m[0]); d = re.lastIndex; }
    out.push(s.slice(d));
    return out;
  }
  function boutonChoix(classe, html) { var b = el('button', classe, html); b.type = 'button'; b.setAttribute('aria-pressed', 'false'); return b; }
  function entreeSuivante(champs, valider) {    // Entrée : la case vide suivante, sinon on valide
    champs.forEach(function (mf, i) {
      mf.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Enter') return;
        ev.preventDefault();
        for (var j = 1; j < champs.length; j++) {
          var m = champs[(i + j) % champs.length];
          if (m && !m.readOnly && !String(m.value || '').trim()) { try { m.focus(); } catch (e) {} return; }
        }
        valider();
      });
    });
  }
  function figerChamps(mfs) { mfs.forEach(function (mf) { if (mf) { mf.readOnly = true; mf.classList.remove('vide'); } }); }

  /* Une proposition trop large pour sa carte (téléphone) défilait sans que rien ne le montre : l'élève lisait une formule coupée.
     Toutes les propositions de la question baissent ensemble jusqu'à tenir (23 déc. 2026) ; sous 0,66 em, le défilement reste. */
  function ajusterPropositions(grille) {
    suivreLargeur(grille, function () {
      var ts = Array.prototype.slice.call(grille.querySelectorAll('.qz-prop-txt')), f = 1;
      ts.forEach(function (e) { e.style.fontSize = ''; });
      for (var n = 0; n < 4 && f > 0.661; n++) {
        var r = Math.min.apply(null, ts.map(function (e) { return e.scrollWidth > e.clientWidth + 1 ? e.clientWidth / e.scrollWidth : 1; }));
        if (r === 1) break;
        f = Math.max(0.66, f * r * 0.985);
        ts.forEach(function (e) { e.style.fontSize = f.toFixed(3) + 'em'; });
      }
    });
  }
  /* ----- QCM : cartes à toucher (lettres A, B, C… après mélange) ----- */
  function saisieQcm(q) {
    var multi = !!q.bonnes, ordre = q.propositions.map(function (_, i) { return i; });
    if (q.melanger !== false) ordre = melanger(ordre);
    var figs = q.propositions.some(function (t) { return /<img\b/.test(String(t)); });   // cartes à figures (TERM CH05) : une colonne
    // uneColonne (quiz TERM CH02, 18 nov. 2026) : une proposition par ligne (longues formules qui ne passent pas à la ligne)
    var box = el('div', 'qz-qcm' + (multi ? ' qz-multi' : '') + (figs ? ' qz-figures' : '') + (q.uneColonne ? ' qz-une-colonne' : '')), grille = el('div', 'qz-props'), choix = multi ? [] : null, cartes = {};
    grille.setAttribute('role', 'group'); grille.setAttribute('aria-label', multi ? 'Propositions (plusieurs réponses possibles)' : 'Propositions');
    if (multi) box.appendChild(el('p', 'qz-consigne', 'Plusieurs réponses possibles.'));
    ordre.forEach(function (i, rang) {
      var b = boutonChoix('qz-prop', '<span class="qz-lettre" aria-hidden="true">' + LETTRES[rang] + '</span><span class="qz-prop-txt">' + q.propositions[i] +
        '</span><span class="qz-marque" aria-hidden="true"></span>');
      b.dataset.i = i; cartes[i] = b;
      b.addEventListener('click', function () {
        if (b.disabled) return;
        if (multi) { var j = choix.indexOf(i); if (j >= 0) choix.splice(j, 1); else choix.push(i); } else choix = i;
        maj();
      });
      grille.appendChild(b);
    });
    box.appendChild(grille); rendre(box); ajusterPropositions(grille);
    function maj() {
      ordre.forEach(function (i) { var on = multi ? choix.indexOf(i) >= 0 : choix === i; cartes[i].classList.toggle('choisie', on); cartes[i].setAttribute('aria-pressed', on ? 'true' : 'false'); });
    }
    return {
      el: box, ordre: ordre,
      lire: function () { return multi ? choix.slice().sort(function (a, b) { return a - b; }) : choix; },
      marquer: function (r) {
        if (r.etat === 'faux' && !multi && choix != null) {           // la carte fausse passe en rouge, on ne peut plus la choisir
          var b = cartes[choix]; b.classList.add('qz-faux'); b.disabled = true;
          b.appendChild(el('span', 'qz-sr', ' (réponse fausse)'));
          choix = null; maj();
        }
        if (r.etat === 'juste') (multi ? choix : [choix]).forEach(function (i) { cartes[i].classList.add('qz-juste'); });
      },
      figer: function () { ordre.forEach(function (i) { cartes[i].disabled = true; }); }
    };
  }

  /* ----- vrai / faux : deux grands boutons, une seule tentative ----- */
  function saisieVf() {
    var box = el('div', 'qz-vf'), choix = null, bs = [];
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Vrai ou faux');
    [['Vrai', true], ['Faux', false]].forEach(function (x) {
      var b = boutonChoix('qz-vf-b', '<span class="qz-marque" aria-hidden="true"></span><span>' + x[0] + '</span>'); b.dataset.v = x[1] ? 'vrai' : 'faux';
      b.addEventListener('click', function () { if (b.disabled) return; choix = x[1]; maj(); });
      box.appendChild(b); bs.push([b, x[1]]);
    });
    function maj() { bs.forEach(function (x) { x[0].classList.toggle('choisie', choix === x[1]); x[0].setAttribute('aria-pressed', choix === x[1] ? 'true' : 'false'); }); }
    return {
      el: box,
      lire: function () { return choix; },
      marquer: function (r) {
        bs.forEach(function (x) { if (x[1] !== choix) return; if (r.etat === 'faux') x[0].classList.add('qz-faux'); if (r.etat === 'juste') x[0].classList.add('qz-juste'); });
      },
      figer: function () { bs.forEach(function (x) { x[0].disabled = true; }); }
    };
  }

  /* ----- bouton « Aucune » (quiz TERM CH02, 18 nov. 2026, comme le bouton de kwyk) : aucun: 'aucune' (le mot attendu
     quand il n'y a pas de limite, pas de raison…) ; il écrit le mot dans le cadre, l'élève valide ensuite ----- */
  function boutonAucun(q, mf) {
    var mot = String(q.aucun), b = el('button', 'qz-aucun', mot.charAt(0).toUpperCase() + mot.slice(1));
    b.type = 'button'; b.setAttribute('aria-label', 'Écrire « ' + mot + ' » dans le cadre');
    b.addEventListener('click', function () {
      if (b.disabled || mf.readOnly) return;
      mf.value = '\\text{' + mot + '}';
      mf.dispatchEvent(new Event('input', { bubbles: true }));
      if (mf._majVide) mf._majVide();
    });
    return b;
  }

  /* ----- DÉMONSTRATION EN BLOCS (quiz TERM CH02, 18 nov. 2026, façon kwyk) : une question « associer » avec blocs: true.
     Les lignes (gauche) sont les mots de liaison « On sait que », « or, », « donc » (une nouvelle étape commence à chaque
     « On sait que », jamais d'imbrication) ; les choix (droite) sont les BLOCS, dans une palette sous la démonstration.
     On touche une place (la première place vide est prête), puis un bloc : il s'y pose et la place vide suivante est prête ;
     un bloc sert autant de fois qu'il faut ; une place remplie se touche pour être changée, une seconde fois pour être
     vidée. Couleurs des blocs (genres, comme kwyk) : 'prop' propriété / théorème / définition (brun), 'fait' affirmation
     sur la suite (bleu), 'ineg' inégalité (violet). Même vérification, même barème et même rapport qu'« associer ».
     Apparence FAÇON SCRATCH (M. Colin, 18 nov. 2026, 22 h 33) : « Démonstration » en bloc chapeau, chaque ligne une pièce de
     commande à encoche et à ergot (une seule pile), un trou de la forme des blocs dans chaque ligne ; tous les blocs ont la
     même forme ; un bloc posé s'incruste dans son trou (site.css : formes en clip-path). ----- */
  function saisieBlocs(q) {
    var n = q.gauche.length, rep = q.gauche.map(function () { return null; }), actif = 0, fige = false;
    var ordreD = q.droite.map(function (_, j) { return j; });
    if (q.melanger !== false) ordreD = melanger(ordreD);
    function genre(j) { var g = q.genres && q.genres[j]; return g === 'prop' || g === 'ineg' ? g : 'fait'; }
    var box = el('div', 'qz-blocs'), demo = el('div', 'qz-blocs-demo'), pal = el('div', 'qz-blocs-palette');
    demo.appendChild(el('p', 'qz-blocs-cap qz-blocs-chapeau', 'Démonstration'));      // le bloc chapeau de la pile
    var lignes = q.gauche.map(function (g, i) {
      var etape = i > 0 && /^(on sait|initialisation|hérédité|conclusion)/i.test(texteSimple(g));   // une nouvelle étape de la démonstration
      var li = el('div', 'qz-blocs-ligne' + (etape ? ' qz-blocs-etape' : '')), mot = el('span', 'qz-blocs-mot', g), place = el('button', 'qz-blocs-place');
      place.type = 'button'; place.dataset.i = i;
      place.addEventListener('click', function () {
        if (fige) return;
        if (actif === i && rep[i] != null) rep[i] = null;          // seconde touche sur une place remplie : vidée
        actif = i; li.classList.remove('qz-faux'); maj();
      });
      li.appendChild(mot); li.appendChild(place); demo.appendChild(li);
      return { li: li, place: place, nom: texteSimple(g) };
    });
    pal.appendChild(el('p', 'qz-blocs-cap qz-blocs-cap-pal', 'Blocs à placer'));
    var liste = el('div', 'qz-blocs-liste'), bs = {};
    liste.setAttribute('role', 'group'); liste.setAttribute('aria-label', 'Blocs à placer dans la démonstration');
    ordreD.forEach(function (j) {
      var b = el('button', 'qz-bloc qz-bloc-' + genre(j), q.droite[j]); b.type = 'button'; b.dataset.j = j;
      b.addEventListener('click', function () { if (!fige) poser(j); });
      liste.appendChild(b); bs[j] = b;
    });
    pal.appendChild(liste);
    box.appendChild(demo); box.appendChild(pal);
    rendre(box);
    function poser(j) {
      if (actif < 0) actif = rep.indexOf(null);
      if (actif < 0) return;                                      // tout est rempli : toucher d'abord la place à changer
      rep[actif] = j; lignes[actif].li.classList.remove('qz-faux');
      var suivante = -1;
      for (var k = 1; k <= n; k++) { var x = (actif + k) % n; if (rep[x] == null) { suivante = x; break; } }
      actif = suivante;
      maj();
    }
    function maj() {
      lignes.forEach(function (l, i) {
        var j = rep[i], p = l.place;
        p.className = 'qz-blocs-place' + (j != null ? ' remplie qz-bloc-' + genre(j) : '') + (i === actif && !fige ? ' active' : '');
        if (p._j !== j) {
          p._j = j; p.innerHTML = j != null ? q.droite[j] : '';
          if (j != null) {
            rendre(p);
            if (pret) { p.classList.add('qz-incruste'); p.addEventListener('animationend', function fin() { p.classList.remove('qz-incruste'); p.removeEventListener('animationend', fin); }); }   // le bloc s'incruste dans son trou
          }
        }
        p.setAttribute('aria-pressed', i === actif && !fige ? 'true' : 'false');
        p.setAttribute('aria-label', 'Place ' + (i + 1) + ', après « ' + l.nom + ' » : ' + (j != null ? texteSimple(q.droite[j]) : 'vide'));
      });
    }
    var pret = false;                                               // pas d'animation au premier affichage
    maj();
    pret = true;
    return {
      el: box, ordreD: ordreD,
      lire: function () { return rep.slice(); },
      marquer: function (r) {
        lignes.forEach(function (l, i) { l.li.classList.toggle('qz-faux', !!(r.faux && r.faux.indexOf(i) >= 0)); l.li.classList.toggle('qz-juste', r.etat === 'juste'); });
      },
      figer: function () { fige = true; maj(); lignes.forEach(function (l) { l.place.disabled = true; }); ordreD.forEach(function (j) { bs[j].disabled = true; }); }
    };
  }

  /* ======================= 2 ter. DÉMONSTRATIONS À CONSTRUIRE, FAÇON SCRATCH (M. Colin, 23 déc. 2026) =======================
     « des questions avec des blocs à faire glisser pour créer des raisonnements mathématiques ». Rien à voir avec l'ancien
     « associer » à blocs: true (canevas « On sait que / or / donc » à remplir, désactivé le 21 nov. 2026) : ici l'élève CONSTRUIT
     la démonstration. Les blocs se glissent de la réserve à l'atelier, s'aimantent sous le chapeau, changent de place ; un bloc
     « structure » en CONTIENT d'autres (« On suppose que … », « 1er cas », « Hérédité ») ; une pastille s'incruste dans le trou
     d'un bloc ; un menu ▾ se règle dans le bloc. Au doigt : appui long (ou la poignée) pour glisser, ou toucher un bloc : il se
     pose au repère. Au clavier : Entrée pose, flèches haut / bas déplacent, Suppr retire.
       q = { type: 'scratch', enonce, titre (chapeau), hyp: [faits de l'énoncé], but: [faits à établir], pieces, jetons, solution, correction }
       pièce = { id, t (HTML, {0} {1} : trous), g: 'struct' | 'def' | 'calcul' | 'fait' | 'fin', n (exemplaires, 1 par défaut),
                 b: [faits dont elle a besoin] ou ou: [[…], […]] (l'un ou l'autre), d: [faits qu'elle établit],
                 c: true (contient d'autres blocs), ferme (texte du bas), s: [faits supposés à l'intérieur], x: [faits à établir avant le bas],
                 f: message (bloc faux : piège), m: message si un besoin manque (ou {fait: message}), xm: message si le bas n'est pas établi,
                 trous: [{menu: [HTML…]} | {jeton: true}], v: { 'clé du trou 0,clé du trou 1': {b, d, f…} }, vf: message des autres réglages }
       clé d'un menu = rang de l'option (0, 1…) ; clé d'une pastille = son id. Un FAIT est une étiquette (« n=2k »), jamais affichée.
     VÉRIFICATION LOGIQUE, sans modèle à recopier : on lit de haut en bas, chaque bloc doit trouver AU-DESSUS (et dans sa portée :
     ce qui est supposé dans un bloc n'est plus disponible dehors) tout ce dont il a besoin ; tout ordre juste est donc accepté. Le
     premier bloc qui ne tient pas est montré en rouge. Une démonstration juste mais pas finie, ou avec un bloc inutile : message
     gris (rien n'est compté faux). Réponse : [[id, [clés], [blocs contenus]], …]. ----- */
  function scrPiece(q, id) { for (var i = 0; i < q.pieces.length; i++) if (q.pieces[i].id === id) return q.pieces[i]; return null; }
  function scrSens(p, vals) {                    // ce que dit la pièce, une fois ses trous remplis
    if (!p.trous) return p;
    var r = (p.v || {})[(vals || []).join(',')];
    if (!r) return { f: p.vf || 'Ce bloc est mal complété.' };
    var o = {}; for (var c in p) o[c] = p[c]; for (c in r) o[c] = r[c];
    return o;
  }
  function scrCompter(l) { return (l || []).reduce(function (s, x) { return s + 1 + scrCompter(x[2]); }, 0); }
  function scrJuger(q, rep) {
    var infos = [], partout = {}, but = q.but, erreur = null, trou = -1;
    (function tour(l, parents) {
      (l || []).forEach(function (x) {
        var k = infos.length, p = scrPiece(q, x[0]), s = scrSens(p, x[1]), inf = { k: k, p: p, s: s, parents: parents, sert: [], enfants: x[2] };
        infos.push(inf); x._k = k;
        if (trou < 0 && p.trous && p.trous.some(function (_, i) { return x[1] == null || x[1][i] == null; })) trou = k;
        (s.d || []).forEach(function (f) { (partout[f] = partout[f] || []).push({ k: k, parents: parents }); });
        (s.s || []).forEach(function (f) { (partout[f] = partout[f] || []).push({ k: k, parents: parents.concat([k]), sup: true }); });
        tour(x[2], parents.concat([k]));
      });
    })(rep, []);
    if (!infos.length) return { vide: true };
    if (trou >= 0) return { trou: trou };
    function manque(inf, faits) {
      // un résultat bien établi, mais dans un bloc déjà refermé : c'est une question de place (avant tout message prévu)
      var ferme = faits.some(function (f) { var l = (partout[f] || []).filter(function (x) { return x.k !== inf.k && x.k < inf.k; }); return l.length && l.every(function (x) { return !x.sup && x.parents.some(function (p) { return inf.parents.indexOf(p) < 0; }); }); });
      if (ferme) return 'Ce bloc utilise un résultat qui n’est écrit qu’à l’intérieur d’un autre bloc : en dehors, il n’est plus disponible.';
      if (typeof inf.s.m === 'string') return inf.s.m;                     // message prévu : un seul, ou un par fait qui manque
      for (var i = 0; inf.s.m && i < faits.length; i++) if (inf.s.m[faits[i]]) return inf.s.m[faits[i]];
      var lieux = []; faits.forEach(function (f) { lieux = lieux.concat(partout[f] || []); });
      lieux = lieux.filter(function (l) { return l.k !== inf.k; });
      if (lieux.length && lieux.every(function (l) { return l.parents.some(function (p) { return inf.parents.indexOf(p) < 0; }); }))
        return 'Ce bloc utilise un résultat qui n’est écrit qu’à l’intérieur d’un autre bloc : en dehors, il n’est plus disponible.';
      if (lieux.some(function (l) { return l.k > inf.k; })) return 'Ce bloc arrive trop tôt : ce qu’il utilise n’est écrit que plus bas.';
      return 'Ce bloc s’appuie sur quelque chose qui n’est pas encore écrit au-dessus de lui.';
    }
    var justes = 0;
    function lire(l, portee) {
      for (var i = 0; i < (l || []).length; i++) {
        var inf = infos[l[i]._k], s = inf.s;
        if (s.f) { erreur = { k: inf.k, msg: s.f }; return false; }
        var choix = s.ou || [s.b || []], bon = null, pire = null;
        choix.forEach(function (a) {
          var m = a.filter(function (f) { return !(f in portee); });
          if (!m.length) { if (!bon) bon = a; } else if (!pire || m.length < pire.length) pire = m;
        });
        if (!bon) { erreur = { k: inf.k, msg: manque(inf, pire) }; return false; }
        inf.sert = bon.map(function (f) { return portee[f]; });
        if (inf.p.c) {
          var dedans = {}; for (var c in portee) dedans[c] = portee[c];
          (s.s || []).forEach(function (f) { dedans[f] = inf.k; });
          if (!lire(l[i][2], dedans)) return false;
          if ((s.x || []).some(function (f) { return !(f in dedans); })) {
            erreur = { k: inf.k, bas: true, msg: s.xm || (l[i][2].length ? 'Le bas de ce bloc annonce un résultat qui n’est pas encore établi à l’intérieur.' : 'Ce bloc est vide : il faut démontrer à l’intérieur ce qu’annonce son bas.') };
            return false;
          }
          inf.sert = inf.sert.concat((s.x || []).map(function (f) { return dedans[f]; }));
        }
        justes++;
        (s.d || []).forEach(function (f) { if (!(f in portee)) portee[f] = inf.k; });
      }
      return true;
    }
    var haut = {}; (q.hyp || []).forEach(function (f) { haut[f] = -1; });
    if (!lire(rep, haut)) return { erreur: erreur, justes: justes, total: infos.length };
    if (but.some(function (f) { return !(f in haut); })) return { incomplet: true, justes: justes, total: infos.length };
    var utile = {}, file = but.map(function (f) { return haut[f]; });      // ce qui sert, en remontant depuis le but
    while (file.length) { var k = file.pop(); if (k < 0 || utile[k]) continue; utile[k] = 1; file = file.concat(infos[k].sert); }
    var trop = infos.filter(function (x) { return !utile[x.k]; }).map(function (x) { return x.k; });
    return { ok: true, trop: trop, justes: justes, total: infos.length };
  }
  function verifierScratch(q, rep) {
    var j = scrJuger(q, rep || []), n = scrCompter(q.solution);
    if (j.vide) return { etat: 'lecture', msg: 'Fais glisser des blocs sous le chapeau « ' + texteSimple(q.titre || 'Démonstration') + ' » pour écrire la démonstration.' };
    if (j.trou >= 0) return { etat: 'lecture', msg: 'Il reste une place vide dans un bloc.', bloc: j.trou, gris: true };
    var part = Math.min(j.justes / n, 0.9);      // quiz noté : part de la démonstration juste avant la première erreur
    if (j.erreur) return { etat: 'faux', msg: j.erreur.msg, bloc: j.erreur.k, bas: !!j.erreur.bas, part: part };
    if (j.incomplet) return { etat: 'lecture', msg: 'Chaque bloc s’appuie bien sur ce qui précède, mais la démonstration n’est pas finie.', incomplet: true, part: part };
    if (j.trop.length) return { etat: 'lecture', msg: j.trop.length > 1 ? 'La démonstration tient, mais ' + j.trop.length + ' blocs ne servent à rien : retire-les.' : 'La démonstration tient, mais un bloc ne sert à rien : retire-le.', trop: j.trop };
    return { etat: 'juste' };
  }

  /* ----- l'atelier : réserve, pile, glisser-déposer ----- */
  var SCR_FAMILLES = [['struct', 'Structure'], ['def', 'Définitions et théorèmes'], ['calcul', 'Calculs'], ['fait', 'Déductions'], ['fin', 'Conclusion']];
  var SCR = { x: 16, l: 30, h: 7, r: 5, bras: 16 };       // encoche : abscisse, largeur, profondeur ; rayon des coins ; bras d'un bloc qui contient
  function scrEncoche(sens) {                    // de gauche à droite (sens = 1) ou de droite à gauche (−1) ; toujours vers le bas
    var p = 6, m = SCR.l - 2 * p, h = SCR.h;
    return 'c' + sens * 2.5 + ' 0 ' + sens * 3 + ' 1 ' + sens * 4 + ' 2.5 l' + sens * 1.5 + ' ' + (h - 4.5) + ' c' + sens * 1 + ' 1.5 ' + sens * 1.6 + ' 2 ' + sens * 3.5 + ' 2 h' + sens * (m - 6)
      + ' c' + sens * 1.9 + ' 0 ' + sens * 2.5 + ' -.5 ' + sens * 3.5 + ' -2 l' + sens * 1.5 + ' ' + (4.5 - h) + ' c' + sens * 1 + ' -1.5 ' + sens * 1.5 + ' -2.5 ' + sens * 4 + ' -2.5 ';
  }
  var SCR_LE = (function () { var p = 6; return 4 + 1.5 + 3.5 + (SCR.l - 2 * p - 6) + 3.5 + 1.5 + 4; })();   // largeur réelle du tracé ci-dessus
  function scrChemin(w, hl, hc, hf, fin) {       // hl : ligne du haut ; hc : ce qui est contenu (−1 : bloc simple) ; hf : bas
    var r = SCR.r, X = SCR.x, B = SCR.bras, h = hc < 0 ? hl : hl + hc + hf;
    var bas = 'H' + (X + SCR_LE) + (fin ? '' : scrEncoche(-1)) + 'H' + r + 'Q0 ' + h + ' 0 ' + (h - r) + 'V' + r + 'Q0 0 ' + r + ' 0Z';
    var d = 'M' + r + ' 0H' + X + scrEncoche(1) + 'H' + (w - r) + 'Q' + w + ' 0 ' + w + ' ' + r;
    if (hc < 0) return d + 'V' + (h - r) + 'Q' + w + ' ' + h + ' ' + (w - r) + ' ' + h + bas;
    return d + 'V' + (hl - r) + 'Q' + w + ' ' + hl + ' ' + (w - r) + ' ' + hl + 'H' + (B + X + SCR_LE) + scrEncoche(-1) + 'H' + (B + r) + 'Q' + B + ' ' + hl + ' ' + B + ' ' + (hl + r)
      + 'V' + (hl + hc - r) + 'Q' + B + ' ' + (hl + hc) + ' ' + (B + r) + ' ' + (hl + hc) + 'H' + (w - r) + 'Q' + w + ' ' + (hl + hc) + ' ' + w + ' ' + (hl + hc + r)
      + 'V' + (h - r) + 'Q' + w + ' ' + h + ' ' + (w - r) + ' ' + h + bas;
  }
  function enBlocs(q) { return !!q && (q.type === 'scratch' || q.type === 'atelier'); }
  function carteLarge(c, racine) {               // l'atelier a besoin de place : la carte prend toute la colonne de la page
    c.classList.add('qs-carte');
    function faire() { var p = racine.parentElement; if (!p || !racine.clientWidth) return; var m = Math.max(0, (p.clientWidth - racine.clientWidth) / 2); c.style.marginInline = m ? -m + 'px' : ''; }
    if (window.ResizeObserver && racine.parentElement) new ResizeObserver(faire).observe(racine.parentElement); else window.addEventListener('resize', faire);
    faire();
  }
  function saisieScratch(q, ctx) {
    var N = {}, ordreN = [], J = {}, pile = [], curseur = { dans: null, i: 0 }, fige = false, choisi = null, glisse = null, menuOuvert = null;
    var box = el('div', 'qs'), atelier = el('div', 'qs-atelier'), reserve = el('div', 'qs-reserve');
    var chapeau = el('div', 'qs-chapeau', '<svg class="qs-fond" aria-hidden="true"><path/></svg><span>' + (q.titre || 'Démonstration') + '</span>');
    var pileEl = el('div', 'qs-pile'), vide = el('p', 'qs-vide', 'Fais glisser le premier bloc ici'), repere = el('div', 'qs-repere'), ombre = el('div', 'qs-ombre');
    repere.setAttribute('aria-hidden', 'true');
    var outils = el('div', 'qs-outils'), bVider = el('button', 'qs-lien', 'Tout retirer'); bVider.type = 'button'; bVider.hidden = true;
    var dire = el('p', 'qs-dire'); dire.setAttribute('role', 'status'); dire.setAttribute('aria-live', 'polite');
    atelier.setAttribute('role', 'group'); atelier.setAttribute('aria-label', 'Démonstration en construction');
    reserve.setAttribute('role', 'group'); reserve.setAttribute('aria-label', 'Réserve de blocs');
    outils.appendChild(bVider);
    atelier.appendChild(chapeau); atelier.appendChild(pileEl); atelier.appendChild(outils); atelier.appendChild(dire);
    box.appendChild(atelier); box.appendChild(reserve);
    var suivi = window.ResizeObserver ? new ResizeObserver(function (l) { l.forEach(function (e) { var n = N[e.target.dataset.u]; if (n) tracer(n); else if (e.target === chapeau) tracerChapeau(); }); }) : null;

    /* ---- fabrication ---- */
    function noeud(p, k) {
      var u = p.id + (k ? '~' + k : ''), n = { u: u, p: p, vals: (p.trous || []).map(function () { return null; }), enfants: [], sorti: false };
      var e = el('div', 'qs-bloc qs-' + p.g + (p.c ? ' qs-contient' : '')); e.dataset.u = u; e.tabIndex = 0;
      e.setAttribute('role', 'group'); e.setAttribute('aria-roledescription', 'bloc');
      e.appendChild(el('span', 'qs-svg', '<svg class="qs-fond" aria-hidden="true"><path/></svg>'));
      var l = el('div', 'qs-ligne'), t = el('div', 'qs-texte');
      l.appendChild(el('span', 'qs-prise', '<svg viewBox="0 0 8 14" aria-hidden="true"><circle cx="2" cy="2" r="1.2"/><circle cx="6" cy="2" r="1.2"/><circle cx="2" cy="7" r="1.2"/><circle cx="6" cy="7" r="1.2"/><circle cx="2" cy="12" r="1.2"/><circle cx="6" cy="12" r="1.2"/></svg>'));
      morceauxModele(p.t).forEach(function (m, r) {        // texte, trou, texte, trou…
        if (r % 2) m = +m.slice(1, -1);
        else { var s = el('span', '', m); while (s.firstChild) t.appendChild(s.firstChild); return; }
        t.appendChild(p.trous[m].menu ? menu(n, m) : trou(n, m));
      });
      l.appendChild(t);
      var x = el('button', 'qs-oter', '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7l-7 7"/></svg>'); x.type = 'button'; x.tabIndex = -1;
      x.setAttribute('aria-label', 'Retirer ce bloc'); x.addEventListener('click', function (ev) { ev.stopPropagation(); if (!fige) { retirer(u); annoncer('Bloc retiré.'); } });
      l.appendChild(x); e.appendChild(l);
      if (p.c) {
        n.corps = el('div', 'qs-corps'); n.bas = el('div', 'qs-ferme', p.ferme || '');
        e.appendChild(n.corps); e.appendChild(n.bas);
      }
      n.el = e; n.ligne = l; N[u] = n; ordreN.push(u);
      n.nom = texteSimple(p.t.replace(/\{\d\}/g, '…'));
      e.setAttribute('aria-label', n.nom);
      ecouter(e, function () { return { bloc: n }; });
      e.addEventListener('keydown', function (ev) { if (ev.target === e) clavier(ev, n); });
      return n;
    }
    function menu(n, k) {
      var b = el('button', 'qs-menu', '<span class="qs-menu-v">choisir</span><svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg>'); b.type = 'button';
      b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false'); b.dataset.k = k;
      b.addEventListener('click', function (ev) { ev.stopPropagation(); if (fige) return; if (menuOuvert && menuOuvert.b === b) fermerMenu(); else ouvrirMenu(n, k, b); });
      n.menus = n.menus || {}; n.menus[k] = b;
      return b;
    }
    function ouvrirMenu(n, k, b) {
      fermerMenu();
      var l = el('div', 'qs-options'); l.setAttribute('role', 'listbox');
      n.p.trous[k].menu.forEach(function (t, i) {
        var o = el('button', 'qs-option', t); o.type = 'button'; o.setAttribute('role', 'option'); o.setAttribute('aria-selected', String(n.vals[k]) === String(i) ? 'true' : 'false');
        o.addEventListener('click', function () { regler(n, k, i); fermerMenu(); b.focus({ preventScroll: true }); });
        l.appendChild(o);
      });
      l.addEventListener('keydown', function (ev) {
        var os = Array.prototype.slice.call(l.children), i = os.indexOf(document.activeElement);
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); os[(i + (ev.key === 'ArrowDown' ? 1 : os.length - 1)) % os.length].focus(); }
        else if (ev.key === 'Escape') { ev.stopPropagation(); fermerMenu(); b.focus(); }
      });
      document.body.appendChild(l); rendre(l);
      var r = b.getBoundingClientRect(), h = l.offsetHeight, w = l.offsetWidth;
      l.style.left = Math.max(8, Math.min(r.left + scrollX, scrollX + document.documentElement.clientWidth - w - 8)) + 'px';
      l.style.top = (r.bottom + h + 10 > innerHeight && r.top > h + 10 ? r.top - h - 5 : r.bottom + 5) + scrollY + 'px';
      b.setAttribute('aria-expanded', 'true'); menuOuvert = { l: l, b: b };
      (l.querySelector('[aria-selected="true"]') || l.firstChild).focus({ preventScroll: true });
      setTimeout(function () { document.addEventListener('pointerdown', dehors, true); }, 0);
    }
    function dehors(ev) { if (menuOuvert && !menuOuvert.l.contains(ev.target) && !menuOuvert.b.contains(ev.target)) fermerMenu(); }
    function fermerMenu() { if (!menuOuvert) return; menuOuvert.l.remove(); menuOuvert.b.setAttribute('aria-expanded', 'false'); menuOuvert = null; document.removeEventListener('pointerdown', dehors, true); }
    function regler(n, k, i) {
      n.vals[k] = i == null ? null : String(i);
      var s = n.menus[k].querySelector('.qs-menu-v'); s.innerHTML = i == null ? 'choisir' : n.p.trous[k].menu[i]; n.menus[k].classList.toggle('regle', i != null);
      if (i != null) rendre(s);
      effacer(); tracer(n);
    }
    function trou(n, k) {
      var s = el('span', 'qs-trou'); s.dataset.k = k; n.trous = n.trous || {}; n.trous[k] = s;
      s.setAttribute('role', 'button'); s.tabIndex = 0; s.setAttribute('aria-label', 'Place vide pour une pastille');
      s.addEventListener('click', function (ev) { if (fige || ev.target.closest('.qs-jeton')) return; ev.stopPropagation(); viser(n, k); });
      s.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && ev.target === s) { ev.preventDefault(); ev.stopPropagation(); viser(n, k); } });
      return s;
    }
    var vise = null;                                // trou touché : la prochaine pastille touchée y va
    function viser(n, k) { vise = { n: n, k: k }; maj(); }
    function jeton(d) {
      var j = { u: d.id, t: d.t, lieu: null }, e = el('span', 'qs-jeton', '<span>' + d.t + '</span>'); e.dataset.j = d.id; e.tabIndex = 0;
      e.setAttribute('role', 'button'); e.setAttribute('aria-label', 'Pastille : ' + texteSimple(d.t));
      j.el = e; J[d.id] = j;
      ecouter(e, function () { return { jeton: j }; });
      e.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); toucherJeton(j); } });
      return j;
    }
    function trouLibre() {                          // premier trou vide de la pile, puis de la réserve
      var out = null;
      (function tour(l) { l.forEach(function (u) { var n = N[u]; if (out) return; for (var k in (n.trous || {})) if (n.vals[k] == null && !out) out = { n: n, k: +k }; tour(n.enfants); }); })(pile);
      if (!out) ordreN.forEach(function (u) { var n = N[u]; for (var k in (n.trous || {})) if (!out && n.vals[k] == null) out = { n: n, k: +k }; });
      return out;
    }
    function toucherJeton(j) {
      if (fige) return;
      if (j.lieu) { oterJeton(j); maj(); return; }
      var v = vise || trouLibre(); if (!v) return;
      poserJeton(j, v.n, v.k); maj();
    }
    function oterJeton(j) { if (j.lieu) { j.lieu.n.vals[j.lieu.k] = null; j.lieu = null; } }
    function poserJeton(j, n, k) {
      var avant = n.vals[k] != null ? J[n.vals[k]] : null, d = j.lieu;
      if (avant && avant !== j) { oterJeton(avant); if (d) { avant.lieu = d; d.n.vals[d.k] = avant.u; } }   // échange de deux pastilles
      if (d && !(avant && avant !== j)) d.n.vals[d.k] = null;
      j.lieu = { n: n, k: k }; n.vals[k] = j.u; vise = null; effacer();
    }

    /* ---- modèle : où est chaque bloc ---- */
    function listeDe(u) { return u == null ? pile : N[u].enfants; }
    function parentDe(u) { var r; (function tour(l, p) { var i = l.indexOf(u); if (i >= 0) { r = { dans: p, i: i }; return; } l.forEach(function (v) { if (!r) tour(N[v].enfants, v); }); })(pile, null); return r; }
    function contientBloc(a, b) { return a === b || N[a].enfants.some(function (v) { return contientBloc(v, b); }); }
    function detacher(u) { var w = parentDe(u); if (w) { listeDe(w.dans).splice(w.i, 1); if (curseur.dans === w.dans && curseur.i > w.i) curseur.i--; } return w; }
    function placer(u, ou, bouge) {
      var w = bouge ? detacher(u) : null, i = ou.i;
      if (w && w.dans === ou.dans && w.i < i) i--;
      listeDe(ou.dans).splice(i, 0, u); N[u].sorti = true;
      curseur = N[u].p.c && !N[u].enfants.length ? { dans: u, i: 0 } : { dans: ou.dans, i: i + 1 };
      choisi = u; effacer();
    }
    function retirer(u) {
      (function rendreTout(v) { N[v].enfants.slice().forEach(rendreTout); N[v].enfants = []; N[v].sorti = false; })(u);
      detacher(u); if (choisi === u) choisi = null;
      if (curseur.dans != null && !N[curseur.dans].sorti) curseur = { dans: null, i: pile.length };
      effacer(); maj();
    }

    /* ---- affichage ---- */
    function tracer(n) {
      var w = n.el.offsetWidth, hl = n.ligne.offsetHeight; if (!w) return;
      var svg = n.el.querySelector('.qs-fond'), hc = n.p.c ? n.corps.offsetHeight : -1, hf = n.p.c ? n.bas.offsetHeight : 0;
      svg.firstChild.setAttribute('d', scrChemin(w, hl, hc, hf, n.p.g === 'fin'));
      if (n.p.c) n.el.style.setProperty('--qs-bas', (hl + hc) + 'px');
    }
    function tracerChapeau() {
      var w = chapeau.offsetWidth, h = chapeau.offsetHeight, X = SCR.x, r = SCR.r; if (!w) return;
      chapeau.querySelector('path').setAttribute('d', 'M0 18C22 -4 74 -4 96 14H' + (w - r) + 'Q' + w + ' 14 ' + w + ' ' + (14 + r) + 'V' + (h - r) + 'Q' + w + ' ' + h + ' ' + (w - r) + ' ' + h + 'H' + (X + SCR_LE) + scrEncoche(-1) + 'H' + r + 'Q0 ' + h + ' 0 ' + (h - r) + 'Z');
    }
    function ranger(cont, els) {                     // met les éléments dans l'ordre voulu en bougeant le moins possible
      els.forEach(function (e, i) { if (cont.children[i] !== e) cont.insertBefore(e, cont.children[i] || null); });
      while (cont.children.length > els.length) cont.removeChild(cont.lastChild);
    }
    var cases = {}, casesJ = {};
    function maj(sansAnim) {
      var avant = {}, anime = !sansAnim && box.isConnected && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (anime) ordreN.forEach(function (u) { var r = N[u].el.getBoundingClientRect(); if (r.width) avant[u] = { x: r.left, y: r.top }; });
      if (repere.parentNode) repere.remove();
      (function tour(l, cont) {
        ranger(cont, l.map(function (u) { return N[u].el; }));
        l.forEach(function (u) { if (N[u].p.c) tour(N[u].enfants, N[u].corps); });
      })(pile, pileEl);
      ordreN.forEach(function (u) { var n = N[u]; if (!n.sorti) { if (n.el.parentNode !== cases[u]) cases[u].appendChild(n.el); if (n.p.c) ranger(n.corps, []); } cases[u].classList.toggle('qs-absente', n.sorti); });
      for (var j in J) { var d = J[j], c = d.lieu ? d.lieu.n.trous[d.lieu.k] : casesJ[j]; if (d.el.parentNode !== c) c.appendChild(d.el); casesJ[j].classList.toggle('qs-absente', !!d.lieu); }
      ordreN.forEach(function (u) { var n = N[u]; for (var k in (n.trous || {})) { n.trous[k].classList.toggle('rempli', n.vals[k] != null); n.trous[k].classList.toggle('vise', !!vise && vise.n === n && vise.k === +k); }
        n.el.classList.toggle('choisi', !fige && choisi === u && n.sorti); if (n.corps) n.corps.classList.toggle('qs-creux', !n.enfants.length); });
      Array.prototype.forEach.call(reserve.querySelectorAll('.qs-groupe'), function (g) { g.hidden = !g.querySelector('.qs-case:not(.qs-absente)'); });
      reserve.classList.toggle('epuisee', !reserve.querySelector('.qs-case:not(.qs-absente)'));
      vide.hidden = pile.length > 0; if (!pile.length) pileEl.appendChild(vide);
      bVider.hidden = fige || !pile.length;
      if (!fige && pile.length && !(curseur.dans == null && curseur.i > 0 && N[pile[Math.min(curseur.i, pile.length) - 1]].p.g === 'fin')) {   // le repère : où se posera un bloc touché
        var cL = listeDe(curseur.dans), cE = curseur.dans == null ? pileEl : N[curseur.dans].corps;
        curseur.i = Math.min(curseur.i, cL.length); cE.insertBefore(repere, cE.children[curseur.i] || null);
      }
      ordreN.forEach(function (u) { tracer(N[u]); });
      if (!anime) return;
      var dep = {};
      ordreN.forEach(function (u) { if (!avant[u]) return; var r = N[u].el.getBoundingClientRect(); if (r.width) dep[u] = { x: avant[u].x - r.left, y: avant[u].y - r.top }; });
      ordreN.forEach(function (u) {
        if (!dep[u] || !N[u].el.animate) return;
        var p = N[u].el.parentNode && N[u].el.parentNode.closest('.qs-bloc'), dp = p && dep[p.dataset.u] || { x: 0, y: 0 }, x = dep[u].x - dp.x, y = dep[u].y - dp.y;
        if (Math.abs(x) + Math.abs(y) < 2 || glisse && glisse.fantome && glisse.n && glisse.n.u === u) return;
        N[u].el.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }], { duration: 190, easing: 'cubic-bezier(.2,.8,.3,1)' });
      });
    }
    function annoncer(t) { dire.textContent = t; }
    function effacer() {
      Array.prototype.forEach.call(box.querySelectorAll('.qs-faux, .qs-bas-faux, .qs-trop, .qs-trou-vide'), function (e) { e.classList.remove('qs-faux', 'qs-bas-faux', 'qs-trop', 'qs-trou-vide'); });
    }

    /* ---- toucher, clavier ---- */
    function toucher(n, ev) {
      if (fige) return;
      if (!n.sorti) { placer(n.u, { dans: curseur.dans, i: curseur.i }); maj(); annoncer('Bloc posé : ' + n.nom); montrerBloc(n); return; }
      var bas = n.bas && ev && ev.target && n.bas.contains(ev.target), w = parentDe(n.u);
      choisi = n.u; curseur = n.p.c && !bas ? { dans: n.u, i: 0 } : { dans: w.dans, i: w.i + 1 };
      maj(true);
    }
    function montrerBloc(n) {                         // téléphone : le bloc posé reste visible au-dessus de la réserve
      var r = n.el.getBoundingClientRect(), bas = empile() ? reserve.getBoundingClientRect().top : innerHeight;
      if (r.bottom > bas - 16) window.scrollBy({ top: r.bottom - bas + 40, behavior: 'smooth' });
    }
    function clavier(ev, n) {
      if (fige) return;
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toucher(n, null); n.el.focus({ preventScroll: true }); }
      else if ((ev.key === 'Delete' || ev.key === 'Backspace') && n.sorti) { ev.preventDefault(); retirer(n.u); annoncer('Bloc retiré.'); n.el.focus({ preventScroll: true }); }
      else if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && n.sorti) {
        ev.preventDefault();
        var l = []; (function tour(liste, dans) { for (var i = 0; i <= liste.length; i++) { l.push({ dans: dans, i: i }); if (i < liste.length && liste[i] !== n.u) { if (N[liste[i]].p.c) tour(N[liste[i]].enfants, liste[i]); } } })(pile, null);
        var w = parentDe(n.u), k = -1; l.forEach(function (o, i) { if (o.dans === w.dans && o.i === w.i) k = i; });
        k += ev.key === 'ArrowDown' ? 2 : -1;         // la place juste après le bloc est la sienne
        if (l[k]) { placer(n.u, l[k], true); maj(); n.el.focus({ preventScroll: true }); annoncer('Bloc déplacé.'); }
      }
    }

    /* ---- glisser ---- */
    function empile() { return getComputedStyle(box).getPropertyValue('--qs-empile').trim() === '1'; }
    function ecouter(e, quoi) {
      e.addEventListener('pointerdown', function (ev) {
        if (fige || glisse || (ev.button != null && ev.button > 0) || ev.target.closest('.qs-menu, .qs-oter')) return;
        var o = quoi(); if (o.bloc && (ev.target.closest('.qs-bloc') !== e || ev.target.closest('.qs-jeton'))) return;   // le plus intérieur
        if (o.bloc && ev.target.closest('.qs-trou')) return;
        glisse = { e: e, n: o.bloc, j: o.jeton, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, doigt: ev.pointerType === 'touch', cible: ev.target };
        try { e.setPointerCapture(ev.pointerId); } catch (x) {}
        if (glisse.doigt && !ev.target.closest('.qs-prise') && !o.jeton) glisse.attente = setTimeout(function () { if (glisse && !glisse.fantome) { if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) {} partir(); } }, 210);
      });
      e.addEventListener('pointermove', function (ev) {
        var g = glisse; if (!g || g.e !== e || ev.pointerId !== g.id) return;
        g.x = ev.clientX; g.y = ev.clientY;
        if (!g.fantome) {
          var d = Math.hypot(g.x - g.x0, g.y - g.y0);
          if (g.attente != null) { if (d > 9) finir(false); return; }      // le doigt fait défiler la page
          if (d < 5) return;
          partir();
        }
        ev.preventDefault(); suivre();
      });
      e.addEventListener('pointerup', function (ev) {
        var g = glisse; if (!g || g.e !== e || ev.pointerId !== g.id) return;
        if (g.fantome) { finir(true); return; }
        clearTimeout(g.attente); glisse = null;
        if (g.j) toucherJeton(g.j); else toucher(g.n, { target: g.cible });
      });
      e.addEventListener('pointercancel', function () { if (glisse && glisse.e === e) finir(false); });
      e.addEventListener('touchmove', function (ev) { if (glisse && glisse.fantome && ev.cancelable) ev.preventDefault(); }, { passive: false });
      e.addEventListener('contextmenu', function (ev) { if (glisse) ev.preventDefault(); });
    }
    function partir() {
      var g = glisse, r = g.e.getBoundingClientRect(); clearTimeout(g.attente); g.attente = null;
      fermerMenu(); effacer(); vise = null;
      g.dx = g.x0 - r.left; g.dy = g.y0 - r.top; g.w = r.width; g.h = r.height; g.reserve = g.n ? !g.n.sorti : !g.j.lieu;
      g.fantome = el('div', 'qs-fantome'); var c = g.e.cloneNode(true); c.classList.remove('choisi'); c.removeAttribute('tabindex');
      Array.prototype.forEach.call(c.querySelectorAll('.qs-repere'), function (x) { x.remove(); });
      g.fantome.appendChild(c); g.fantome.style.width = r.width + 'px'; g.fantome.style.fontSize = getComputedStyle(g.e).fontSize;
      box.classList.add('qs-glisse', g.n ? 'qs-glisse-bloc' : 'qs-glisse-jeton'); if (repere.parentNode) repere.remove();
      box.style.minHeight = box.offsetHeight + 'px';      // la page garde sa hauteur pendant le geste
      g.e.classList.add(g.n && g.n.sorti ? 'qs-parti' : 'qs-pris');
      document.body.appendChild(g.fantome); document.body.classList.add('qs-en-cours');
      if (g.n) { if (g.n.sorti && pile.length === 1 && pile[0] === g.n.u) { pileEl.appendChild(vide); vide.hidden = false; } mesurerPlaces(); ombre.style.setProperty('--qs-large', Math.max(90, Math.min(r.width, 420)) + 'px'); }
      suivre();
    }
    function mesurerPlaces() {
      var g = glisse; g.places = [];
      (function tour(l, cont, dans) {
        var vus = l.filter(function (u) { return u !== g.n.u; }), rc = cont.getBoundingClientRect(), y = rc.top + 2;
        vus.forEach(function (u, i) {
          var r = N[u].el.getBoundingClientRect(); g.places.push({ dans: dans, i: l.indexOf(u), x: rc.left + scrollX, y: r.top + scrollY, avant: N[u].el, cont: cont });
          y = r.bottom; if (N[u].p.c) tour(N[u].enfants, N[u].corps, u);
        });
        g.places.push({ dans: dans, i: l.length, x: rc.left + scrollX, y: y + scrollY, avant: null, cont: cont });
      })(pile, pileEl, null);
    }
    function suivre() {
      var g = glisse; if (!g || !g.fantome) return;
      g.fantome.style.transform = 'translate(' + (g.x - g.dx) + 'px,' + (g.y - g.dy) + 'px) rotate(' + (g.n ? 1.2 : 0) + 'deg)';
      if (g.j) {
        var mieux = null, md = 46;
        Array.prototype.forEach.call(box.querySelectorAll('.qs-trou'), function (t) {
          var r = t.getBoundingClientRect(); if (!r.width) return;
          var ex = Math.max(r.left - g.x, 0, g.x - r.right), ey = Math.max(r.top - g.y, 0, g.y - r.bottom), d = Math.hypot(ex, ey);
          if (d < md) { md = d; mieux = t; }
          t.classList.remove('vise');
        });
        g.trou = mieux; if (mieux) mieux.classList.add('vise');
      } else {
        var a = atelier.getBoundingClientRect(), rr = reserve.getBoundingClientRect(), gx = g.x - g.dx, gy = g.y - g.dy, best = null, bd = Infinity;
        var surReserve = g.x > rr.left && g.x < rr.right && g.y > rr.top && g.y < rr.bottom;
        var dans = !surReserve && gx + Math.min(g.w, 120) > a.left - 10 && Math.min(gx, g.x) < a.right && g.y > a.top - 50 && g.y < a.bottom + 90;
        if (dans) g.places.forEach(function (p) {
          var d = Math.abs(gy - (p.y - scrollY)) + 0.45 * Math.abs(gx - (p.x - scrollX));
          if (d < bd) { bd = d; best = p; }
        });
        if (best !== g.place) { g.place = best; if (best) best.cont.insertBefore(ombre, best.avant); else ombre.remove(); }
        reserve.classList.toggle('qs-accueille', !best && !g.reserve);
      }
      // près d'un bord, la page défile, seulement si la pile continue de ce côté
      var at = atelier.getBoundingClientRect(), bas = empile() ? Math.min(innerHeight, reserve.getBoundingClientRect().top) : innerHeight, v = 0;
      if (g.x > at.left && g.x < at.right) { if (g.y < 96 && at.top < 60) v = -9; else if (g.y > bas - 46 && g.y < bas + (empile() ? 0 : 60) && at.bottom > bas + 6) v = 9; }
      if (v && !g.defile) g.defile = setInterval(function () { if (!glisse || !glisse.v) return; window.scrollBy({ top: glisse.v, behavior: 'instant' }); suivre(); }, 16);
      g.v = v; if (!v && g.defile) { clearInterval(g.defile); g.defile = null; }
    }
    function finir(poser) {
      var g = glisse; if (!g) return; clearTimeout(g.attente); clearInterval(g.defile);
      if (g.fantome) {
        var f = g.fantome.getBoundingClientRect(), u = g.n && g.n.u;
        ombre.remove(); box.style.minHeight = ''; g.e.classList.remove('qs-parti', 'qs-pris'); reserve.classList.remove('qs-accueille');
        document.body.classList.remove('qs-en-cours'); box.classList.remove('qs-glisse', 'qs-glisse-bloc', 'qs-glisse-jeton');
        if (poser && g.n) { if (g.place) { placer(u, { dans: g.place.dans, i: g.place.i }, g.n.sorti); annoncer('Bloc posé.'); } else if (g.n.sorti) retirer(u); }
        if (poser && g.j) { if (g.trou) { var h = g.trou.closest('.qs-bloc'); poserJeton(g.j, N[h.dataset.u], +g.trou.dataset.k); } else { oterJeton(g.j); effacer(); } }
        maj();
        g.fantome.remove();
        var r = g.e.getBoundingClientRect();         // le bloc lâché rejoint sa place depuis le doigt
        if (g.e.animate && r.width && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) g.e.animate([{ transform: 'translate(' + (f.left - r.left) + 'px,' + (f.top - r.top) + 'px)' }, { transform: 'none' }], { duration: 150, easing: 'cubic-bezier(.2,.9,.3,1.15)' });
      }
      glisse = null;
    }

    /* ---- montage ---- */
    var parFam = {};
    q.pieces.forEach(function (p) { for (var k = 0; k < (p.n || 1); k++) (parFam[p.g] = parFam[p.g] || []).push(noeud(p, k)); });
    SCR_FAMILLES.forEach(function (f) {
      if (!parFam[f[0]]) return;
      var g = el('div', 'qs-groupe'); g.appendChild(el('p', 'qs-famille qs-' + f[0], f[1]));
      melanger(parFam[f[0]]).forEach(function (n) { var c = el('div', 'qs-case'); cases[n.u] = c; c.appendChild(n.el); g.appendChild(c); });
      reserve.appendChild(g);
    });
    if (q.jetons && q.jetons.length) {
      var gj = el('div', 'qs-groupe qs-groupe-jetons'); gj.appendChild(el('p', 'qs-famille qs-pastilles', 'Pastilles à glisser dans un trou'));
      var lj = el('div', 'qs-jetons'); melanger(q.jetons).forEach(function (d) { var j = jeton(d), c = el('span', 'qs-case'); casesJ[d.id] = c; c.appendChild(j.el); lj.appendChild(c); });
      gj.appendChild(lj);
      var g1 = Array.prototype.filter.call(reserve.children, function (g) { return g.querySelector('.qs-trou'); })[0];      // juste au-dessus des blocs à trous
      reserve.insertBefore(gj, g1 || reserve.firstChild);
    }
    reserve.appendChild(el('p', 'qs-epuisee', 'Tous les blocs sont posés.'));
    rendre(box); ajusterFormules(reserve);
    function assembler(sol) {                          // la réponse au format [[id, clés, contenus], …] → la pile
      var pris = {};
      return (sol || []).map(function mettre(x) {
        var k = 0; while (pris[x[0] + (k ? '~' + k : '')]) k++;
        var n = N[x[0] + (k ? '~' + k : '')]; pris[n.u] = 1; n.sorti = true;
        (x[1] || []).forEach(function (v, i) { if (v == null) return; if (n.menus && n.menus[i]) regler(n, i, v); else if (J[v]) { oterJeton(J[v]); J[v].lieu = { n: n, k: i }; n.vals[i] = v; } });
        n.enfants = (x[2] || []).map(mettre);
        return n.u;
      });
    }
    function toutRetirer() { pile.slice().forEach(function (u) { retirer(u); }); for (var j in J) oterJeton(J[j]); ordreN.forEach(function (u) { var n = N[u]; for (var k in (n.menus || {})) regler(n, k, null); }); curseur = { dans: null, i: 0 }; choisi = null; vise = null; }
    if (q.depart) { pile = assembler(q.depart); curseur = { dans: null, i: pile.length }; }
    bVider.addEventListener('click', function () { if (fige) return; toutRetirer(); maj(); annoncer('Tous les blocs sont retirés.'); });
    if (suivi) { suivi.observe(chapeau); ordreN.forEach(function (u) { suivi.observe(N[u].el); }); }
    maj(true);
    function lireListe(l) { return l.map(function (u) { var n = N[u]; return [n.p.id, n.vals.slice(), lireListe(n.enfants)]; }); }
    function parRang() { var out = []; (function tour(l) { l.forEach(function (u) { out.push(N[u]); tour(N[u].enfants); }); })(pile); return out; }
    var bSol = null;
    return {
      el: box,
      lire: function () { fermerMenu(); return lireListe(pile); },
      poser: function (sol) { pile = assembler(sol); curseur = { dans: null, i: pile.length }; maj(true); },      // pour les tests
      marquer: function (r) {
        effacer(); var l = parRang();
        if (r.bloc != null && l[r.bloc]) {
          var n = l[r.bloc]; n.el.classList.add(r.gris ? 'qs-trou-vide' : r.bas ? 'qs-bas-faux' : 'qs-faux');
          var b = n.el.getBoundingClientRect(); if (b.top < 80 || b.top > innerHeight - 120) n.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        (r.trop || []).forEach(function (k) { if (l[k]) l[k].el.classList.add('qs-trop'); });
        if (r.etat === 'juste') { box.classList.add('qs-reussi'); l.forEach(function (n, i) { n.el.style.setProperty('--qs-i', i); }); }
      },
      figer: function () { fige = true; choisi = null; fermerMenu(); box.classList.add('qs-fige'); maj(true); },
      apresCorrection: function () {                  // correction ouverte : l'assemblage peut se monter tout seul, bloc par bloc
        if (bSol || box.classList.contains('qs-reussi')) return;
        bSol = el('button', 'qs-lien qs-solution', 'Voir les blocs s’assembler'); bSol.type = 'button'; outils.appendChild(bSol);
        bSol.addEventListener('click', function () {
          if (box._film) return; effacer(); box.classList.add('qs-film');
          var gel = fige; fige = true; toutRetirer(); maj();
          var pas = []; (function plat(l, chemin) { (l || []).forEach(function (x) { pas.push({ x: x, chemin: chemin }); plat(x[2], chemin.concat([x])); }); })(q.solution, []);
          var faits = [], i = 0;
          (function tour() {
            if (i >= pas.length) { box._film = null; box.classList.remove('qs-film'); fige = gel; maj(true); return; }
            faits.push(pas[i++].x);
            var garder = function (l) { return (l || []).filter(function (x) { return faits.indexOf(x) >= 0; }).map(function (x) { return [x[0], x[1], garder(x[2])]; }); };
            ordreN.forEach(function (u) { N[u].enfants = []; N[u].sorti = false; }); for (var j in J) oterJeton(J[j]);
            pile = assembler(garder(q.solution)); maj();
            box._film = setTimeout(tour, 650);
          })();
        });
      }
    };
  }

  /* ----- associer : une ligne par élément de gauche, les choix de droite en pastilles ----- */
  function saisieAssocier(q) {
    if (q.blocs) return saisieBlocs(q);
    var vf = estVraiFaux(q), box = el('div', 'qz-assoc' + (vf ? ' qz-assoc-vf' : '')), rep = q.gauche.map(function () { return null; }), lignes = [];
    var ordreD = q.droite.map(function (_, j) { return j; });
    if (q.melanger === true && !vf) ordreD = melanger(ordreD);      // option : choix de droite dans un ordre au hasard
    q.gauche.forEach(function (g, i) {
      var li = el('div', 'qz-assoc-ligne'), gl = el('div', 'qz-assoc-g', g), dr = el('div', 'qz-assoc-d');
      dr.setAttribute('role', 'group'); dr.setAttribute('aria-label', 'Réponse associée à ' + texteSimple(g));
      var ps = [];
      ordreD.forEach(function (j) {
        var b = boutonChoix('qz-pastille', q.droite[j]); b.dataset.j = j; ps[j] = b;
        b.addEventListener('click', function () { if (b.disabled) return; rep[i] = rep[i] === j ? null : j; li.classList.remove('qz-faux'); maj(i); });
        dr.appendChild(b);
      });
      li.appendChild(gl); li.appendChild(dr); box.appendChild(li); lignes.push({ li: li, ps: ps });
    });
    rendre(box);
    function maj(i) { lignes[i].ps.forEach(function (b, j) { b.classList.toggle('choisie', rep[i] === j); b.setAttribute('aria-pressed', rep[i] === j ? 'true' : 'false'); }); }
    return {
      el: box, ordreD: ordreD,
      lire: function () { return rep.slice(); },
      marquer: function (r) {
        lignes.forEach(function (l, i) { l.li.classList.toggle('qz-faux', !!(r.faux && r.faux.indexOf(i) >= 0)); l.li.classList.toggle('qz-juste', r.etat === 'juste'); });
      },
      figer: function () { lignes.forEach(function (l) { l.ps.forEach(function (b) { b.disabled = true; }); }); }
    };
  }

  /* ----- tableau à double entrée, arbre pondéré : des cases MathLive compactes à la place des {k} ----- */
  function saisieGrille(q, ctx) {
    var champs = [], arbre = q.type === 'arbre';
    var o = { champ: function (k, aria) {
      var c = q.cases[k] || {}, mf = ctx.champ('quiz-champ petit qz-champ', (c.nom || aria || 'case ' + (k + 1)) + ' (' + ctx.label + ')');
      mf.dataset.case = k;                         // l'ordre des cadres est celui de la lecture : math-field[data-case="k"] = case k
      mf.addEventListener('input', function () { mf.classList.remove('qz-faux', 'qz-illisible'); });
      champs[k] = mf; return mf;
    } };
    var fig = arbre ? dessinerArbre(q.arbre, 'saisie', o) : dessinerTableau(q.tableau, 'saisie', o);
    rendre(fig.el);
    entreeSuivante(Array.prototype.slice.call(fig.el.querySelectorAll('math-field')), ctx.valider);
    return {
      el: fig.el, champs: champs,
      lire: function () { return q.cases.map(function (_, k) { return champs[k] ? champs[k].value : ''; }); },
      marquer: function (r) {
        champs.forEach(function (mf, k) {
          if (!mf) return;
          mf.classList.toggle('qz-faux', !!(r.faux && r.faux.indexOf(k) >= 0));
          mf.classList.toggle('qz-illisible', !!(r.illisibles && r.illisibles.indexOf(k) >= 0));
        });
      },
      marquerFin: function (rep) {                // revue finale du quiz noté : chaque case en vert ou en rouge
        var d = detailGrille(q, rep);
        champs.forEach(function (mf, k) { if (!mf) return; mf.classList.remove('vide', 'qz-illisible'); mf.classList.toggle('qz-juste', !!d[k]); mf.classList.toggle('qz-faux', !d[k]); });
      },
      figer: function () { figerChamps(champs); }
    };
  }

  /* ----- expression, cases dans une phrase : pour les parties d'un exercice (même aspect que les questions seules) ----- */
  function saisieExpr(q, ctx) {
    var ligne = el('div', 'quiz-ligne'), mf = ctx.champ('quiz-champ', 'Ta réponse (' + ctx.label + ')');
    if (q.prefixe) ligne.appendChild(el('span', 'quiz-prefixe', q.prefixe));
    ligne.appendChild(mf);
    if (q.suffixe) avecSuffixe(mf, q.suffixe);
    var bA = typeof q.aucun === 'string' && q.type !== 'intervalles' ? boutonAucun(q, mf) : null;   // « Aucune » (TERM CH02)
    if (bA) ligne.appendChild(bA);
    rendre(ligne);
    mf.addEventListener('input', function () { mf.classList.remove('qz-faux'); });
    entreeSuivante([mf], ctx.valider);
    var bloc = ligne;
    if (q.type === 'intervalles') {             // partie « intervalles » (quiz TERM CH05) : l'aide du clavier, comme une question seule
      bloc = el('div'); bloc.appendChild(ligne);
      var ai = el('p', 'quiz-aide-tab', 'Crochets [ ], infini ∞ et réunion ∪ : onglet ≤∈ℝ du clavier (au clavier de l’ordinateur : « oo » donne ∞).'); bloc.appendChild(ai);
    }
    return { el: bloc, champs: [mf], lire: function () { return mf.value; },
      marquer: function (r) { mf.classList.toggle('qz-faux', r.etat === 'faux'); }, figer: function () { figerChamps([mf]); if (bA) bA.disabled = true; } };
  }
  function saisieCases(q, ctx) {
    var ligne = el('div', 'quiz-ligne quiz-cases'), champs = [];
    poserCases(ligne, q.modele, function (i) {
      var cd = q.cases[i] || {}, mf = ctx.champ('quiz-champ petit' + (cd.large ? ' large' : ''), (cd.nom || 'case ' + (i + 1)) + ' (' + ctx.label + ')');
      mf.addEventListener('input', function () { mf.classList.remove('qz-faux'); });
      champs[i] = mf; return mf;
    });
    rendre(ligne);
    entreeSuivante(Array.prototype.slice.call(ligne.querySelectorAll('math-field')), ctx.valider);
    return { el: ligne, champs: champs, lire: function () { return champs.map(function (mf) { return mf ? mf.value : ''; }); },
      marquer: function (r) {
        champs.forEach(function (mf, k) { if (mf) mf.classList.toggle('qz-faux', r.etat === 'faux' && verifierExpr(caseVerif(q.cases[k]), mf.value).etat === 'faux'); });
      },
      marquerFin: function (rep) {                // revue finale du quiz noté (question d'un exercice) : cases vertes / rouges
        var d = detailCases(q, rep || []);
        champs.forEach(function (mf, k) { if (!mf) return; mf.classList.remove('vide'); mf.classList.toggle('qz-juste', !!d[k]); mf.classList.toggle('qz-faux', !d[k]); });
      },
      figer: function () { figerChamps(champs); } };
  }

  /* ----- exercice : énoncé commun, parties numérotées « 1. », « 2. »…, un seul bouton Valider ----- */
  function saisieExercice(q, ctx) {
    var box = el('ol', 'qz-exo'), parties = [];
    q.parties.forEach(function (pa, i) {
      var li = el('li', 'qz-partie'), tete = el('div', 'qz-partie-tete'), en = el('div', 'qz-partie-enonce', pa.enonce);
      tete.appendChild(el('span', 'qz-partie-num', (i + 1) + '.'));
      if (pa.figure) { var f = el('figure', 'quiz-figure'), im = el('img'); im.src = srcFigure(pa.figure); im.alt = pa.figureAlt || 'Figure de la question'; f.appendChild(im); en.appendChild(f); }
      figuresLecture(pa, en);
      var apresZ = pa.enonceApres && (pa.type === 'arbre' || pa.type === 'tableau');   // après la figure à compléter
      if (pa.enonceApres && !apresZ) en.appendChild(el('div', 'quiz-enonce-apres', pa.enonceApres));
      tete.appendChild(en);
      var coche = el('span', 'qz-partie-coche', '<svg viewBox="0 0 24 24" focusable="false"><path d="M6 12.5l4 4 8-9"/></svg>'); coche.setAttribute('aria-hidden', 'true');
      tete.appendChild(coche); li.appendChild(tete); rendre(tete); ajusterFormules(en);
      var s = saisiePour(pa, { label: ctx.label + ', partie ' + (i + 1), valider: ctx.valider, champ: ctx.champ });
      var z = el('div', 'qz-partie-zone'), msg = el('p', 'qz-partie-msg');
      msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
      z.appendChild(s.el); li.appendChild(z); li.appendChild(msg); box.appendChild(li);
      if (apresZ) { var ea = el('div', 'quiz-enonce-apres', pa.enonceApres); z.appendChild(ea); rendre(ea); ajusterFormules(ea); }
      z.addEventListener('input', function () { if (msg.classList.contains('ko') || msg.classList.contains('info')) { msg.className = 'qz-partie-msg'; ecrireMsg(msg, ''); } });      // il jugeait la réponse d'avant
      parties.push({ q: pa, li: li, s: s, msg: msg, etat: '' });
    });
    function verifier() {
      var nouveaux = false;
      var res = parties.map(function (p) {
        if (p.etat) return { etat: p.etat };                         // déjà figée : juste, ou vrai / faux raté
        var rep = p.s.lire();
        return estVide(p.q, rep) ? { etat: 'vide' } : verifierReponse(p.q, rep);
      });
      res.forEach(function (r, i) {
        var p = parties[i];
        if (p.etat) return;
        p.msg.className = 'qz-partie-msg'; ecrireMsg(p.msg, '');
        if (r.etat === 'juste') { p.etat = 'juste'; p.li.classList.add('reussie'); p.s.marquer(r); p.s.figer(); }
        else if (r.etat === 'faux') {
          nouveaux = true; p.s.marquer(r); ecrireMsg(p.msg, r.msg || 'Ce n’est pas la bonne réponse.'); p.msg.classList.add('ko');
          if (r.fige) { p.etat = 'rate'; p.li.classList.add('ratee'); p.s.figer(); }
        } else if (r.etat === 'lecture') { p.s.marquer(r); ecrireMsg(p.msg, r.msg); p.msg.classList.add('info'); }
      });
      var b = bilanExercice(res), fini = !b.reste.length;
      if (b.etat === 'faux' && !nouveaux)                            // seule une partie déjà ratée (vrai / faux) reste fausse
        b = fini ? { etat: 'faux', calme: true, fige: true, parties: res, msg: 'Les autres questions sont justes, mais ' + b.msg.charAt(0).toLowerCase() + b.msg.slice(1, -1) + ' : regarde la correction.' }
          : { etat: 'lecture', parties: res, msg: b.msg.replace(/^.*?\.\s*/, '') };
      else if (b.etat === 'faux' && fini && parties.every(function (p) { return p.etat; })) b.fige = true;
      return b;
    }
    return {
      el: box, parties: parties, verifier: verifier,
      lire: function () { return parties.map(function (p) { return p.s.lire(); }); },
      marquer: function () {}, figer: function () { parties.forEach(function (p) { p.s.figer(); }); },
      marquerFin: function (rep, r) {             // revue finale du quiz noté : chaque question juste (vert), en partie juste (orange), fausse (rouge)
        var rs = (r && r.parties) || [];
        parties.forEach(function (p, i) {
          var ri = rs[i], x = pointsReponse(p.q, (rep || [])[i], ri);
          p.li.classList.toggle('reussie', x === 1); p.li.classList.toggle('partielle', x > 0 && x < 1); p.li.classList.toggle('ratee', !(x > 0));
          if (p.s.marquerFin) p.s.marquerFin((rep || [])[i], ri);
          else if (ri && ri.etat && ri.etat !== 'juste') try { p.s.marquer(ri); } catch (e) {}
        });
      }
    };
  }
  /* <noyau-atelier> ================= 2 quater. « JE SAIS QUE … DONC, D'APRÈS LE THÉORÈME … » (M. Colin, 24 déc. 2026) =================
     « Je veux que tu mettes les blocs suivants : je sais que [lim wₙ = …, lim vₙ = …, vₙ ⩽ uₙ ⩽ wₙ], donc d'après le théorème des gendarmes…
     Le but, c'est qu'à chaque question tu remettes tous les mêmes blocs. » La PALETTE est donc fixe (ATE) : les mêmes blocs, à compléter,
     quelle que soit la question ; on en prend autant qu'on veut, comme dans Scratch. Rien n'est propre à une question : le moteur connaît
     les théorèmes du chapitre et juge toute démonstration.
       q = { type: 'atelier', enonce, donnees: [blocs : ce que dit l'énoncé], but: [blocs : ce qu'il faut établir], solution, correction }
       q.ens : « n ⩾ 1 » si les suites commencent à 1 ; q.avant : lignes de la correction qui traduisent l'énoncé ; q.suite : question d'un problème.
       bloc = [type, [places], [blocs contenus]] ; place = 'u' | 'v' | 'w' (suites), 'n:0.5' (nombre), '+inf', '-inf', 'l' (ℓ), clé de menu,
              ou un bloc rond ['plus', ['u', 'v']]. Exemple : ['sait', [], [['lim', ['v', 'n:3']], ['enc', ['v', 'u', 'w']]]],
              ['donc', ['gend'], [['lim', ['u', 'n:3']]]].
     Lecture de haut en bas : « Je sais que » ne contient que ce que dit l'énoncé (ou ce qui est démontré plus haut) ; « Donc, d'après T »
     doit découler, par le théorème T, de ce qui est ÉCRIT au-dessus. Tout ordre, tout chemin juste est accepté. ----- */
  var ATE = {
    cats: [['rais', 'Raisonnement', ['pose', 'sait', 'donc']], ['lim', 'Limites', ['lim', 'conv']], ['ineg', 'Inégalités', ['le', 'enc', 'lev']], ['var', 'Variations', ['mono', 'borne', 'nonb']],
      ['ope', 'Expressions', ['eg', 'rg', 'plus', 'moins', 'fois', 'sur', 'pow']], ['val', 'Suites et valeurs', ['u', 'v', 'w', '+inf', '-inf', 'l']]],
    menus: {
      th: [['gend', 'le théorème des gendarmes'], ['comp', 'le théorème de comparaison'], ['tcm', 'le théorème de convergence monotone'], ['mnb', 'la propriété des suites monotones non bornées'],
        ['mcv', 'la propriété des suites monotones convergentes'], ['qn', 'la limite de \\(q^n\\)'], ['ops', 'les opérations sur les limites'], ['pal', 'le passage à la limite dans une inégalité']],
      conv: [['o', 'convergente'], ['n', 'divergente']], mono: [['c', 'croissante'], ['d', 'décroissante']], borne: [['M', 'majorée'], ['m', 'minorée']],
      sens: [['le', '\\(\\leqslant\\)'], ['ge', '\\(\\geqslant\\)']],      // un clic sur le signe retourne l'inégalité (M. Colin, 24 déc. 2026, 23 h 23) ; absent = ⩽
      rg: [['in', '\\(-1\\lt q\\lt1\\)'], ['sup', '\\(q>1\\)'], ['inf', '\\(q\\leqslant-1\\)']]
    },
    /* places : x (nom d'une suite nouvelle), s (suite ou expression), o (suite, expression ou nombre), l (valeur d'une limite), r (nombre ou ℓ), n (nombre), {m: menu} */
    blocs: {                                     // c : contient des blocs ; h : au même niveau que « Je sais que », sans contenu
      pose: { h: 1, cat: 'rais', t: 'On pose, pour tout \\(n\\), {0} \\(=\\) {1}', p: ['x', 'o'] },
      sait: { c: 1, cat: 'rais', t: 'Je sais que', p: [] },
      donc: { c: 1, cat: 'rais', t: 'Donc, d’après {0}', p: [{ m: 'th' }] },
      lim: { cat: 'lim', t: '\\(\\lim\\limits_{n\\to+\\infty}\\) {0} \\(=\\) {1}', p: ['s', 'l'] },
      conv: { cat: 'lim', t: 'la suite ( {0} ) est {1}', p: ['s', { m: 'conv' }] },
      le: { cat: 'ineg', t: 'pour tout \\(n\\), {0} {2} {1}', p: ['o', 'o', { m: 'sens' }] },
      enc: { cat: 'ineg', t: 'pour tout \\(n\\), {0} {3} {1} {3} {2}', p: ['o', 'o', 'o', { m: 'sens' }] },
      lev: { cat: 'ineg', t: '{0} {2} {1}', p: ['r', 'r', { m: 'sens' }] },
      mono: { cat: 'var', t: 'la suite ( {0} ) est {1}', p: ['s', { m: 'mono' }] },
      borne: { cat: 'var', t: 'la suite ( {0} ) est {1} par {2}', p: ['s', { m: 'borne' }, 'r'] },
      nonb: { cat: 'var', t: 'la suite ( {0} ) n’est pas {1}', p: ['s', { m: 'borne' }] },
      eg: { cat: 'ope', t: 'pour tout \\(n\\), {0} \\(=\\) {1}', p: ['s', 'o'] },
      rg: { cat: 'ope', t: 'avec \\(q=\\) {0} , on a {1}', p: ['n', { m: 'rg' }] },
      plus: { rond: 1, cat: 'ope', t: '{0} \\(+\\) {1}', p: ['o', 'o'] },
      moins: { rond: 1, cat: 'ope', t: '{0} \\(-\\) {1}', p: ['o', 'o'] },
      fois: { rond: 1, cat: 'ope', t: '{0} \\(\\times\\) {1}', p: ['o', 'o'] },
      sur: { rond: 1, cat: 'ope', t: '{0} \\(\\div\\) {1}', p: ['o', 'o'] },
      pow: { rond: 1, cat: 'ope', t: '( {0} ) \\({}^n\\)', p: ['n'] }
    },
    atomes: { u: 'u_n', v: 'v_n', w: 'w_n', '+inf': '+\\infty', '-inf': '-\\infty', l: '\\ell' }
  };
  var ATE_TH = {                                 // nom dans une phrase, « de … », rappel des hypothèses
    gend: ['Le théorème des gendarmes', 'du théorème des gendarmes', 'Il faut encadrer la suite par deux suites qui ont la même limite finie.'],
    comp: ['Le théorème de comparaison', 'du théorème de comparaison', 'Il faut une suite plus petite qui tend vers \\(+\\infty\\), ou une suite plus grande qui tend vers \\(-\\infty\\).'],
    tcm: ['Le théorème de convergence monotone', 'du théorème de convergence monotone', 'Il faut une suite croissante et majorée, ou décroissante et minorée.'],
    mnb: ['La propriété des suites monotones non bornées', 'de la propriété des suites monotones non bornées', 'Il faut une suite croissante et non majorée, ou décroissante et non minorée.'],
    mcv: ['La propriété des suites monotones convergentes', 'de la propriété des suites monotones convergentes', 'Il faut le sens de variation de la suite, et sa limite.'],
    qn: ['La limite de \\(q^n\\)', 'de la limite de \\(q^n\\)', 'Il faut écrire la suite sous la forme \\(q^n\\), et comparer \\(q\\) à \\(-1\\) et à \\(1\\).'],
    ops: ['Les opérations sur les limites', 'des opérations sur les limites', 'Il faut connaître la limite de chaque morceau de l’expression.'],
    pal: ['Le passage à la limite', 'du passage à la limite', 'Il faut une inégalité vraie pour tout \\(n\\), et la limite de la suite.']
  };
  function ateNombre(t) {                        // « 0,5 », « -2 », « 1/3 » → nombre ; null si illisible
    var m = /^\s*([-−+]?)\s*(\d+(?:[.,]\d+)?)\s*(?:\/\s*(\d+(?:[.,]\d+)?))?\s*$/.exec(String(t == null ? '' : t)); if (!m) return null;
    var x = parseFloat(m[2].replace(',', '.')); if (m[3]) { var d = parseFloat(m[3].replace(',', '.')); if (!d) return null; x = x / d; }
    return /[-−]/.test(m[1]) ? -x || 0 : x;
  }
  function ateEstNb(x) { return typeof x === 'string' && x.slice(0, 2) === 'n:'; }
  function ateCle(x) {                           // écriture canonique d'une place
    if (x == null) return null;
    if (ateEstNb(x)) { var v = ateNombre(x.slice(2)); return v == null ? null : '#' + (Math.round(v * 1e9) / 1e9); }
    if (typeof x === 'string') return x;
    var a = x[1].map(ateCle); if (a.some(function (y) { return y == null; })) return null;
    if (x[0] === 'fois') { a = a.filter(function (y) { return y !== '#1'; }); if (a.length < 2) return a[0] || '#1'; }      // 1 × 0,8ⁿ
    if (x[0] === 'plus' || x[0] === 'fois') a.sort();
    return x[0] + '(' + a.join(';') + ')';
  }
  function ateVal(c) { return c && c.charAt(0) === '#' ? parseFloat(c.slice(1)) : null; }      // clé d'un nombre → nombre
  function ateTex(x, prio) {                     // en LaTeX ; prio : 0 rien, 1 dans un produit
    if (x == null) return '\\ldots';
    if (ateEstNb(x)) {
      var t = x.slice(2).trim().replace('−', '-'), f = /^(-?)([^\/]+)\/(.+)$/.exec(t), d = function (s) { return s.trim().replace(/[.,]/, '{,}'); };
      t = f ? f[1] + '\\dfrac{' + d(f[2]) + '}{' + d(f[3]) + '}' : d(t);
      return prio && t.charAt(0) === '-' ? '(' + t + ')' : t;
    }
    if (typeof x === 'string') return ATE.atomes[x] || x;
    var a = x[1], r;
    if (x[0] === 'plus') r = ateTex(a[0]) + '+' + ateTex(a[1], ateEstNb(a[1]) || Array.isArray(a[1]) && a[1][0] === 'fois' ? 1 : 0);
    else if (x[0] === 'moins') r = ateTex(a[0]) + '-' + ateTex(a[1], 1);
    else if (x[0] === 'fois') return ateTex(a[0], Array.isArray(a[0]) ? 1 : prio) + '\\times' + (ateEstNb(a[1]) || typeof a[1] === 'string' ? ' ' : '') + ateTex(a[1], 1);
    else if (x[0] === 'sur') return '\\dfrac{' + ateTex(a[0]) + '}{' + ateTex(a[1]) + '}';
    else if (x[0] === 'pow') { var b = ateTex(a[0]); return (/^-|frac/.test(b) ? '\\left(' + b + '\\right)' : b) + '^n'; }
    return prio ? '(' + r + ')' : r;
  }
  function atePropre(b, q) {                        // réponse reçue d'ailleurs (rapport d'un quiz noté) : ne garde que ce que la palette sait écrire
    if (fctPal(q)) return fctPropre(b, q);
    if (!Array.isArray(b) || typeof b[0] !== 'string' || !Object.prototype.hasOwnProperty.call(ATE.blocs, b[0])) return null; var P = ATE.blocs[b[0]].p, v = Array.isArray(b[1]) ? b[1] : [];
    return [b[0], P.map(function (p, k) { var x = v[k]; if (p.m) return ATE.menus[p.m].some(function (o) { return o[0] === x; }) ? x : null; if (p === 'x') return /^[uvw]$/.test(x) ? x : null; if (Array.isArray(x)) return atePropre(x);
      return typeof x === 'string' && (Object.prototype.hasOwnProperty.call(ATE.atomes, x) || ateEstNb(x) && ateNombre(x.slice(2)) != null) ? x : null; }), (Array.isArray(b[2]) ? b[2] : []).slice(0, 40).map(atePropre).filter(Boolean)];
  }
  function ateMot(menu, k) { var r = '…'; ATE.menus[menu].forEach(function (o) { if (o[0] === k) r = o[1]; }); return r; }
  function atePhrase(b, cadre, ens, q) {            // un bloc écrit comme sur une copie (HTML) ; ens : « n ⩾ 1 » si la suite commence à 1
    if (fctPal(q)) return fctPhrase(b, cadre);
    var v = b[1] || [], fixe = function (x) { return x === 'l' || ateEstNb(x); }, retourne = (b[0] === 'le' || b[0] === 'lev') && ateEstNb(v[0]) && !ateEstNb(v[1]), T = function (k) { return ateTex(v[k]); }, m = function (t) { return cadre ? '\\(\\boxed{' + t + '}\\)' : '\\(' + t + '\\)'; }, pt = 'pour tout \\(' + (ens || 'n\\in\\mathbb{N}') + '\\), ';
    if (b[0] === 'le' && v[2] === 'ge' || b[0] === 'lev' && v[2] === 'ge') return (b[0] === 'lev' || fixe(v[0]) && fixe(v[1]) ? '' : pt) + m(T(0) + '\\geqslant ' + T(1));      // écrite dans le sens choisi par l'élève
    if (b[0] === 'enc' && v[3] === 'ge') return pt + m(T(0) + '\\geqslant ' + T(1) + '\\geqslant ' + T(2));
    switch (b[0]) {
      case 'sait': return 'Je sais que';
      case 'pose': return 'On pose, ' + pt + m(T(0) + '=' + T(1));
      case 'donc': return 'Donc, d’après ' + ateMot('th', v[0]);
      case 'lim': return m('\\lim\\limits_{n\\to+\\infty}' + (Array.isArray(v[0]) && (v[0][0] === 'plus' || v[0][0] === 'moins') ? '(' + T(0) + ')' : T(0)) + '=' + T(1));
      case 'conv': return cadre ? m('(' + T(0) + ')\\text{ est ' + ateMot('conv', v[1]) + '}') : 'la suite ' + m('(' + T(0) + ')') + ' est ' + ateMot('conv', v[1]);
      case 'le': return (fixe(v[0]) && fixe(v[1]) ? '' : pt) + (retourne ? m(T(1) + '\\geqslant ' + T(0)) : m(T(0) + '\\leqslant ' + T(1)));
      case 'enc': return pt + m(T(0) + '\\leqslant ' + T(1) + '\\leqslant ' + T(2));
      case 'lev': return retourne ? m(T(1) + '\\geqslant ' + T(0)) : m(T(0) + '\\leqslant ' + T(1));
      case 'mono': return 'la suite \\((' + T(0) + ')\\) est ' + ateMot('mono', v[1]);
      case 'borne': return cadre ? m('(' + T(0) + ')\\text{ est ' + ateMot('borne', v[1]) + ' par }' + T(2)) : 'la suite \\((' + T(0) + ')\\) est ' + ateMot('borne', v[1]) + ' par ' + m(T(2));
      case 'nonb': return 'la suite \\((' + T(0) + ')\\) n’est pas ' + ateMot('borne', v[1]);
      case 'eg': return pt + m(T(0) + '=' + T(1));
      case 'rg': return m(v[1] === 'in' ? '-1\\lt ' + T(0) + '\\lt1' : v[1] === 'sup' ? T(0) + '>1' : v[1] === 'inf' ? T(0) + '\\leqslant-1' : T(0) + '\\ldots');
    }
    return '';
  }
  function ateIneg(a, b) {                       // « 0 ⩽ uₙ − vₙ » est « vₙ ⩽ uₙ » ; entre deux constantes (nombre ou ℓ), « pour tout n » ne change rien
    var t; if (a === '#0' && (t = ateArbre(b)) && t.op === 'moins') return ateIneg(t.a[1], t.a[0]);
    if (b === '#0' && (t = ateArbre(a)) && t.op === 'moins') return ateIneg(t.a[0], t.a[1]);
    var k = function (c) { return c === 'l' || ateVal(c) != null; }; return [k(a) && k(b) ? 'lev' : 'le', a, b];
  }
  /* un bloc → les faits qu'il énonce (« majorée par 5 » et « uₙ ⩽ 5 » sont le même fait) */
  function ateFaits(b) {
    var v = b[1] || [], c = v.map(function (x) { return ateCle(x); });
    switch (b[0]) {
      case 'lim': return [['lim', c[0], c[1]]];
      case 'conv': return [[v[1] === 'o' ? 'conv' : 'div', c[0]]];
      case 'le': return [v[2] === 'ge' ? ateIneg(c[1], c[0]) : ateIneg(c[0], c[1])];
      case 'enc': return v[3] === 'ge' ? [ateIneg(c[2], c[1]), ateIneg(c[1], c[0])] : [ateIneg(c[0], c[1]), ateIneg(c[1], c[2])];
      case 'lev': return [v[2] === 'ge' ? ['lev', c[1], c[0]] : ['lev', c[0], c[1]]];
      case 'mono': return [['mono', c[0], v[1]]];
      case 'borne': return [v[1] === 'M' ? ateIneg(c[0], c[2]) : ateIneg(c[2], c[0])];
      case 'nonb': return [['nonb', c[0], v[1]]];
      case 'eg': return [['eg', c[0], c[1]]];
      case 'rg': return [['rg', c[0], v[1]]];
    }
    return [];
  }
  function ateEval(c, x) {                       // valeur d'une expression, uₙ, vₙ, wₙ et n remplacés par des nombres
    var t = ateArbre(c), n = ateVal(c); if (n != null) return n; if (!t) return x[c]; var a = ateEval(t.a[0], x), b = t.a[1] != null ? ateEval(t.a[1], x) : x.n;
    return t.op === 'plus' ? a + b : t.op === 'moins' ? a - b : t.op === 'fois' ? a * b : t.op === 'sur' ? a / b : Math.pow(a, b);
  }
  function ateEquiv(c, d) {                      // « 20 − 19 × 0,7ⁿ » et « −19 × 0,7ⁿ + 20 » : la même expression
    if (c === d) return true; if (!/\(/.test(c + d) || c == null || d == null) return false;
    return [{ u: 1.37, v: -2.41, w: 3.19, n: 2 }, { u: -.73, v: 1.91, w: 2.57, n: 3 }, { u: 4.13, v: .59, w: -1.77, n: 5 }].every(function (x) { var a = ateEval(c, x), b = ateEval(d, x); return isFinite(a) && Math.abs(a - b) <= 1e-8 * (1 + Math.abs(a)); });
  }
  function ateMeme(f, g) { return f[0] === g[0] && (ateEquiv(f[1], g[1]) && ateEquiv(f[2], g[2]) || f[0] === 'eg' && ateEquiv(f[1], g[2]) && ateEquiv(f[2], g[1])); }
  function ateFini(v) { return v != null && v !== '+inf' && v !== '-inf'; }
  /* f est-il connu dans B (liste de {f, …}) ? → les éléments de B qui servent, ou null. calcul : les vérités numériques sont admises */
  function ateTrouver(f, B, calcul, direct) {
    var i, a = f[1], b = f[2];
    for (i = B.length - 1; i >= 0; i--) if (ateMeme(B[i].f, f)) return [B[i]];
    if (f[0] === 'lim' && ateVal(a) != null) return a === b ? [] : null;                       // une constante est sa propre limite
    if (f[0] === 'lim' && !direct) for (i = B.length - 1; i >= 0; i--) if (B[i].f[0] === 'eg') for (var s = 1; s < 3; s++) if (ateEquiv(B[i].f[s], a)) { var l = ateTrouver(['lim', B[i].f[3 - s], b], B, calcul, true); if (l && l.length) return [B[i]].concat(l); }
    if (f[0] === 'conv' || f[0] === 'div') { for (i = B.length - 1; i >= 0; i--) if (B[i].f[0] === 'lim' && B[i].f[1] === a && ateFini(B[i].f[2]) === (f[0] === 'conv')) return [B[i]]; return null; }
    if (f[0] === 'rg' && calcul) { var q = ateVal(a); return q != null && (b === 'in' ? q > -1 && q < 1 : b === 'sup' ? q > 1 : b === 'inf' ? q <= -1 : false) ? [] : null; }
    if (f[0] === 'lev') { var x = ateVal(a), y = ateVal(b); return a === b || x != null && y != null && x <= y ? [] : null; }
    if (f[0] === 'eg') { if (ateEquiv(a, b)) return []; var val = {}; for (i = 0; i < B.length; i++) if (B[i].f[0] === 'eg' && /^[uvw]$/.test(B[i].f[1]) && !/[uvw]/.test(B[i].f[2].replace(/plus|moins|fois|sur|pow/g, ''))) val[B[i].f[1]] = B[i];
      var L = Object.keys(val).filter(function (y) { return new RegExp('(^|[(;])' + y + '($|[);])').test(a + ';' + b); }); if (!L.length) return null;
      return [2, 3, 5].every(function (m) { var x = { u: 1.37 + m, v: -2.41 * m, w: 3.19 / m, n: m }; L.forEach(function (y) { x[y] = ateEval(val[y].f[2], x); }); var p = ateEval(a, x), q = ateEval(b, x); return isFinite(p) && Math.abs(p - q) <= 1e-8 * (1 + Math.abs(p)); }) ? L.map(function (y) { return val[y]; }) : null; }
    if (f[0] !== 'le') return null;
    var vus = {}, file = [[a, []]];                                                            // chaîne d'inégalités
    while (file.length) {
      var t = file.shift(), c = t[0]; if (c === b) return t[1]; if (vus[c]) continue; vus[c] = 1;
      var nc = ateVal(c), nb = ateVal(b); if (nc != null && nb != null && nc <= nb) return t[1];
      for (i = B.length - 1; i >= 0; i--) { var g = B[i].f; if (g[0] !== 'le') continue; var ng = ateVal(g[1]); if (g[1] === c || nc != null && ng != null && nc <= ng) file.push([g[2], t[1].concat([B[i]])]); }
    }
    return null;
  }
  function ateArbre(x) {                         // clé canonique → { op, a: [clés] } (ou null : suite, nombre)
    var m = /^(plus|moins|fois|sur|pow)\((.*)\)$/.exec(x || ''); if (!m) return null;
    var a = [], p = 0, d = 0, s = m[2];
    for (var i = 0; i <= s.length; i++) { var ch = s.charAt(i); if (ch === '(') p++; else if (ch === ')') p--; if (i === s.length || ch === ';' && !p) { a.push(s.slice(d, i)); d = i + 1; } }
    return { op: m[1], a: a };
  }
  function ateOperer(op, x, y) {                 // limites → limite ; {fi: 'forme'} si indéterminée ; null si on ne sait pas
    var N = function (z) { return z === '+inf' ? Infinity : z === '-inf' ? -Infinity : ateVal(z); }, a = N(x), b = N(y), inf = function (z) { return !isFinite(z); }, r;
    if (a == null || b == null) return null;
    if (op === 'moins') { b = -b; op = 'plus'; }
    if (op === 'plus') { if (inf(a) && inf(b) && a !== b) return { fi: '\\(+\\infty-\\infty\\)' }; r = a + b; }
    else if (op === 'fois') { if (inf(a) && b === 0 || inf(b) && a === 0) return { fi: '\\(\\infty\\times0\\)' }; r = a * b; }
    else if (op === 'sur') { if (inf(a) && inf(b)) return { fi: '\\(\\dfrac{\\infty}{\\infty}\\)' }; if (b === 0) return a === 0 ? { fi: '\\(\\dfrac{0}{0}\\)' } : { zero: 1 }; r = a / b; }
    else return null;
    return { v: r === Infinity ? '+inf' : r === -Infinity ? '-inf' : '#' + ((Math.round(r * 1e9) / 1e9) || 0) };
  }
  function ateLimite(c, S, haut) {               // limite d'une expression par opérations, à partir des limites ÉCRITES
    if (ateVal(c) != null) return { v: c, sert: [] };
    if (!haut) for (var i = S.length - 1; i >= 0; i--) if (S[i].f[0] === 'lim' && S[i].f[1] === c) return { v: S[i].f[2], sert: [S[i]] };
    var t = ateArbre(c); if (!t || t.op === 'pow') return { manque: c };
    var x = ateLimite(t.a[0], S), y = ateLimite(t.a[1], S);
    if (x.v == null) return x; if (y.v == null) return y;
    var r = ateOperer(t.op, x.v, y.v); if (!r) return { manque: c }; if (r.v == null) return r;
    return { v: r.v, sert: x.sert.concat(y.sert) };
  }
  /* le théorème T donne-t-il le fait f à partir de S (ce qui est écrit au-dessus) ? → les éléments de S qui servent, ou null */
  function ateConclut(T, f, S) {
    var E = f[1], V = f[2], mieux = null;
    function propose(l) { if (l && (!mieux || l.length < mieux.length)) mieux = l; }
    function un(g) { return ateTrouver(g[0] === 'le' ? ateIneg(g[1], g[2]) : g, S); }
    function tous(l) { var out = []; for (var i = 0; i < l.length; i++) { var r = un(l[i]); if (!r) return null; r.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); }); } return out; }
    if (f[0] === 'conv' || f[0] === 'div') {     // « converge » se déduit d'une limite finie donnée par T
      var vals = {}; S.forEach(function (s) { s.f.forEach(function (c, i) { if (i && (ateVal(c) != null || c === 'l')) vals[c] = 1; }); }); vals.l = vals['#0'] = 1;
      if (f[0] === 'div') { vals = { '+inf': 1, '-inf': 1 }; if (T === 'qn') formes().forEach(function (x) { var t = ateArbre(x.c); if (t && t.op === 'pow') { var r = un(['rg', t.a[0], 'inf']); if (r) propose(x.s.concat(r)); } }); }
      if (T === 'ops') formes().forEach(function (x) { var r = ateLimite(x.c, S, true); if (r.v != null && ateFini(r.v) === (f[0] === 'conv')) propose(x.s.concat(r.sert)); });
      else for (var k in vals) propose(ateConclut(T, ['lim', E, k], S));
      return mieux;
    }
    function noms() { var o = { '#0': 1 }; S.forEach(function (s) { if (s.f[0] === 'le') { o[s.f[1]] = 1; o[s.f[2]] = 1; } }); return Object.keys(o); }
    function formes() { var o = [{ c: E, s: [] }]; S.forEach(function (s) { if (s.f[0] === 'eg') { if (s.f[1] === E) o.push({ c: s.f[2], s: [s] }); else if (s.f[2] === E) o.push({ c: s.f[1], s: [s] }); } }); return o; }
    if (T === 'gend' && f[0] === 'lim' && ateFini(V)) {
      var bas = noms().filter(function (x) { return x !== E && un(['le', x, E]) && un(['lim', x, V]); }), hauts = noms().filter(function (x) { return x !== E && un(['le', E, x]) && un(['lim', x, V]); });
      bas.forEach(function (x) { hauts.forEach(function (y) { propose(tous([['le', x, E], ['le', E, y], ['lim', x, V], ['lim', y, V]])); }); });
    }
    if (T === 'comp' && f[0] === 'lim' && !ateFini(V)) noms().forEach(function (x) { if (x !== E) propose(tous([V === '+inf' ? ['le', x, E] : ['le', E, x], ['lim', x, V]])); });
    if (T === 'tcm' && f[0] === 'lim' && V === 'l') noms().concat(['l']).forEach(function (x) { if (ateVal(x) == null) return; propose(tous([['mono', E, 'c'], ['le', E, x]])); propose(tous([['mono', E, 'd'], ['le', x, E]])); });
    if (T === 'mnb' && f[0] === 'lim' && !ateFini(V)) propose(tous(V === '+inf' ? [['mono', E, 'c'], ['nonb', E, 'M']] : [['mono', E, 'd'], ['nonb', E, 'm']]));
    if (T === 'mcv' && f[0] === 'le') { if (V === 'l' || ateVal(V) != null) propose(tous([['mono', E, 'c'], ['lim', E, V]])); if (E === 'l' || ateVal(E) != null) propose(tous([['mono', V, 'd'], ['lim', V, E]])); }
    if ((T === 'qn' || T === 'ops') && f[0] === 'lim') formes().forEach(function (x) { if (!x.s.length) return; var r = ateTrouver(['lim', x.c, V], S, false, true); if (r && r.length) propose(x.s.concat(r)); });
    if (T === 'qn' && f[0] === 'lim') formes().forEach(function (x) { var t = ateArbre(x.c); if (!t || t.op !== 'pow') return; var r = V === '#0' ? un(['rg', t.a[0], 'in']) : V === '+inf' ? un(['rg', t.a[0], 'sup']) : null; if (r) propose(x.s.concat(r)); });
    if (T === 'ops' && f[0] === 'lim') formes().forEach(function (x) { var r = ateLimite(x.c, S, true); if (r.v === V && (ateArbre(x.c) || x.s.length)) propose(x.s.concat(r.sert)); });
    if (T === 'ops' && f[0] === 'lim') S.forEach(function (s) { var t = s.f[0] === 'lim' && ateArbre(s.f[1]), l;      // lim (uₙ − 1) = 0, donc lim uₙ = 1
      if (t && t.op === 'moins' && t.a[0] === E && ateVal(t.a[1]) != null && (l = ateOperer('plus', s.f[2], t.a[1])) && l.v === V) propose([s]); });
    if (T === 'pal' && f[0] === 'lev') { var L = []; S.forEach(function (s) { if (s.f[0] === 'le' && L.indexOf(s.f[1]) < 0) L.push(s.f[1]); if (s.f[0] === 'le' && L.indexOf(s.f[2]) < 0) L.push(s.f[2]); });
      L.forEach(function (x) { L.forEach(function (y) { if (x !== y && !(ateVal(x) != null && ateVal(y) != null)) propose(tous([['le', x, y], ['lim', x, E], ['lim', y, V]])); }); }); }
    return mieux;
  }
  function ateSuite(c) { return c && ATE.atomes[c] ? '\\((' + ATE.atomes[c] + ')\\)' : 'la suite étudiée'; }
  function ateManque(T, l, S, f) {               // hypothèses écrites nulle part : on dit leur nature, pas leur valeur
    var borne = T === 'tcm' && S.some(function (s) { return s.f[0] === 'le' && (s.f[1] === f[1] && ateVal(s.f[2]) != null || s.f[2] === f[1] && ateVal(s.f[1]) != null); });
    if (borne && l.every(function (x) { return x.f[0] === 'le'; })) return 'Cette borne ne convient pas avec ce sens de variation : relis les hypothèses du théorème.';
    if (T === 'ops' && /^[uvw]$/.test(f[1]) && l.some(function (x) { return x.f[0] === 'eg'; }) && S.some(function (s) { return s.f[0] === 'eg' && s.f[1] !== f[1] && (s.f[1] + ' ' + s.f[2]).split(/[^a-z]+/).indexOf(f[1]) >= 0; }))
      return 'Écris d’abord cette suite en fonction des autres : \\(' + f[1] + '_n=\\ldots\\).';
    if (T === 'qn' && l.every(function (x) { return x.f[0] === 'rg'; }) && S.some(function (s) { return s.f[0] === 'rg'; })) return 'Compare à \\(-1\\) et à \\(1\\) le nombre \\(q\\) qui est dans l’expression de la suite.';
    var o = {}; l.forEach(function (x) { o[x.f[0]] = (o[x.f[0]] || 0) + 1; });
    var t = [];
    if (o.le && !borne) t.push(T === 'tcm' ? 'un majorant ou un minorant de la suite' : o.le > 1 ? 'les inégalités' : 'une inégalité');
    if (o.mono) t.push('le sens de variation de la suite'); if (o.nonb) t.push('le fait que la suite n’est pas majorée ou pas minorée');
    if (o.lim) t.push(o.lim > 1 ? 'des limites' : 'une limite'); if (o.eg) t.push('l’expression de la suite'); if (o.rg) t.push('la comparaison de \\(q\\) avec \\(-1\\) et \\(1\\)');
    return ATE_TH[T][0] + (T === 'ops' ? ' demandent' : ' demande') + ' plus d’hypothèses. Il manque ' + t.join(' et ') + '.';
  }
  function ateJuger(q, rep) {
    if (fctPal(q)) return fctJuger(q, rep);            // continuité, limites de fonctions, dérivation (section 2 quinquies)
    var K = [], S = [], rang = -1, trou = -1, creux = -1, blocs = [], but = [], erreur = null, justes = 0, lie = {};
    (q.donnees || []).forEach(function (b) { ateFaits(b).forEach(function (f) { K.push({ f: f, k: -1 }); if (f[0] === 'lim' && f[2] === 'l') lie.l = f[1]; }); });
    (q.but || []).forEach(function (b) { but = but.concat(ateFaits(b)); });
    if (!rep || !rep.length) return { vide: true };
    function plein(b) { return ATE.blocs[b[0]].p.every(function (p, i) { var x = (b[1] || [])[i]; return p.m === 'sens' || x != null && (Array.isArray(x) ? plein(x) : !ateEstNb(x) || ateNombre(x.slice(2)) != null); }); }
    /* « On pose vₙ = 2ⁿ » (M. Colin, 24 déc. 2026 : « il faut commencer par définir la suite vₙ = 2ⁿ ») : nom nouveau, expression connue ;
       ensuite vₙ vaut 2ⁿ partout, dans les blocs qui SUIVENT */
    var noms = {}, quand = {}, alias = {}, connus = JSON.stringify([q.donnees, q.but]) + (q.enonce || '').replace(/([uvw])_(?=n|\{)/g, '"$1"');
    ['u', 'v', 'w'].forEach(function (a) { if (connus.indexOf('"' + a + '"') >= 0) noms[a] = 1; });
    function lettres(x, o) { if (/^[uvw]$/.test(x)) o[x] = 1; else if (Array.isArray(x)) (x[1] || []).concat(x[2] || []).forEach(function (y) { lettres(y, o); }); return o; }
    function mis(x) { return typeof x === 'string' ? (Object.prototype.hasOwnProperty.call(alias, x) ? alias[x] : x) : Array.isArray(x) ? [x[0], (x[1] || []).map(mis)].concat(x.length > 2 ? [(x[2] || []).map(mis)] : []) : x; }
    var brut = rep;
    rep = rep.map(function (b, i) {
      if (b[0] !== 'pose' || !plein(b)) return mis(b);
      var a = b[1][0], x = b[1][1], n = '\\(' + ATE.atomes[a] + '\\)', l = lettres(x, {}), P = ['pose', b[1], []];
      P.sert = rep.slice(i + 1).some(function (c) { return lettres(c, {})[a]; });
      if (noms[a]) P.non = n + ' désigne déjà une suite' + (noms.u && noms.v && noms.w ? '.' : ' : choisis une autre lettre.');
      else if (l[a]) P.non = n + ' ne peut pas être définie avec elle-même.';
      else for (var y in l) if (!noms[y]) P.non = 'La suite \\((' + ATE.atomes[y] + ')\\) ' + (rep.slice(i + 1).some(function (c) { return c[0] === 'pose' && c[1][0] === y; }) ? 'est utilisée avant d’être définie.' : 'n’est définie nulle part.');
      if (!P.non) { alias[a] = mis(x); noms[a] = 1; quand[a] = i; }
      return P;
    });
    rep.forEach(function (b) {
      var B = { k: ++rang, b: b, e: [] }; blocs.push(B); if (trou < 0 && !plein(b)) trou = B.k; if (creux < 0 && b[0] !== 'pose' && !(b[2] || []).length) creux = B.k;
      (b[2] || []).forEach(function (x) { var e = { k: ++rang, b: x, f: ateFaits(x) }; B.e.push(e); if (trou < 0 && !plein(x)) trou = e.k; });
    });
    var total = rang + 1;
    if (trou >= 0) return { trou: trou, total: total }; if (creux >= 0) return { creux: creux, total: total };
    function faux(k, msg) { erreur = { k: k, msg: msg }; }
    for (var i = 0; i < blocs.length && !erreur; i++) {
      var B = blocs[i];
      if (B.b[0] === 'pose') { if (B.b.non) faux(B.k, B.b.non); else justes++; }
      else if (B.b[0] === 'sait') {
        for (var j = 0; j < B.e.length && !erreur; j++) {
          var e = B.e[j], src = []; e.sert = [];
          e.f.forEach(function (f) { var r = sansNom(f) ? null : ateTrouver(f, K, true); if (f[0] === 'eg' && ateEquiv(f[1], f[2]) && Object.keys(lettres(brut[i][2][j], {})).some(function (y) { return quand[y] < i; })) e.rappel = true;      // « vₙ = 2ⁿ » redit après « On pose »
            if (!r && f[0] === 'lim' && f[2] === 'l' && (!lie.l || lie.l === f[1])) { r = K.filter(function (x) { return x.f[0] === 'conv' && x.f[1] === f[1]; }); if (r.length) { lie.l = f[1]; K.push({ f: f, k: e.k, src: r }); } else r = null; }
            if (!r) { if (!erreur) faux(e.k, inconnu(f)); } else r.forEach(function (x) { src.push(x); }); });
          if (erreur) break;
          e.f.forEach(function (f) { S.push({ f: f, k: e.k, src: src }); }); justes++;
        }
        if (!erreur) justes++;
      } else {
        var T = B.b[1][0], neufs = [];
        for (j = 0; j < B.e.length && !erreur; j++) {
          e = B.e[j]; src = [];
          e.f.forEach(function (f) {
            if (erreur) return;
            if (f[0] === 'lim' && f[2] === 'l' && lie.l && lie.l !== f[1]) { faux(e.k, '\\(\\ell\\) désigne déjà la limite d’une autre suite.'); return; }
            var r = ateConclut(T, f, S);
            if (!r) { faux(e.k, sansNom(f) || refus(T, f, i)); return; }
            if (f[0] === 'lim' && f[2] === 'l') lie.l = f[1];
            r.forEach(function (x) { src.push(x); }); neufs.push({ f: f, k: e.k, src: src });
          });
          if (!erreur) justes++;
        }
        if (!erreur) { justes++; S = S.concat(neufs); K = K.concat(neufs); }
      }
    }
    function inconnu(f) {
      var relis = 'Cette information n’est pas la bonne : relis l’énoncé et tes réponses aux questions précédentes.';   // q.suite : question d'un problème
      if (sansNom(f)) return sansNom(f);
      if (but.some(function (g) { return ateMeme(f, g); })) return 'C’est ce que l’on cherche à démontrer : on ne le sait pas encore.';
      for (var T in ATE_TH) if (ateConclut(T, f, K.concat(rgVrais()))) return 'L’énoncé ne le dit pas : c’est une conclusion, à démontrer dans un bloc « Donc ».';
      if (f[0] === 'rg') return 'Compare encore ce nombre à \\(-1\\) et à \\(1\\).';
      if (f[0] === 'le' && ateTrouver(['le', f[2], f[1]], K, true)) return q.suite ? relis : 'Relis l’énoncé : l’inégalité est dans l’autre sens.';
      if (f[0] === 'mono' && K.some(function (x) { return x.f[0] === 'mono' && x.f[1] === f[1]; })) return 'Compare \\(' + f[1] + '_{n+1}\\) et \\(' + f[1] + '_n\\) : que peut-on en déduire sur le sens de variation ?';
      if (K.some(function (x) { return x.f[0] === f[0] && x.f[1] === f[1] && f[0] !== 'le'; })) return q.suite ? relis : 'Relis l’énoncé : ce n’est pas ce qu’il dit de ' + ateSuite(f[1]) + '.';
      return q.suite ? relis : 'L’énoncé ne donne pas cette information.';
    }
    function sansNom(f) { var a = f.slice(1).join(' ').split(/[^a-z]+/).filter(function (x) { return /^[uvw]$/.test(x) && (!noms[x] || quand[x] > i); })[0]; return a ? 'La suite \\((' + ATE.atomes[a] + ')\\) ' + (noms[a] ? 'est utilisée avant d’être définie.' : 'n’est définie nulle part.') : ''; }
    function rgVrais() { var o = []; K.forEach(function (x) { x.f.forEach(function (c) { var m = /pow\((#[^)]*)\)/.exec(c || ''); if (m) ['in', 'sup', 'inf'].forEach(function (r) { var f = ['rg', m[1], r]; if (ateTrouver(f, [], true)) o.push({ f: f, k: -1 }); }); }); }); return o; }
    function refus(T, f, i) {
      var tout = K.concat(rgVrais()), r = ateConclut(T, f, tout), t, nom = ATE_TH[T];
      if (r) {
        var m = r.filter(function (x) { return !ateTrouver(x.f, S); }), apres = [];
        blocs.slice(i + 1).forEach(function (b) { if (b.b[0] === 'sait') b.e.forEach(function (e) { e.f.forEach(function (g) { apres.push({ f: g }); }); }); });
        if (m.length && m.every(function (x) { return ateTrouver(x.f, apres); })) return 'Les hypothèses doivent être écrites AVANT la conclusion.';
        if (T === 'qn' && !m.length) return 'Écris d’abord la suite sous la forme \\(q^n\\).';
        return ateManque(T, m.length ? m : r, S, f);
      }
      if (T === 'tcm' && f[0] === 'lim' && f[2] !== 'l' && ateConclut('tcm', ['lim', f[1], 'l'], S)) return 'Ce théorème dit que la suite converge, mais il ne donne pas la valeur de sa limite : écris « convergente », ou note \\(\\ell\\) la limite.';
      if ((f[0] === 'le' || f[0] === 'lev') && ateConclut(T, [f[0], f[2], f[1]], S)) return 'Les hypothèses conviennent, mais l’inégalité est dans l’autre sens.';
      for (t in ATE_TH) if (t !== T && ateConclut(t, f, S)) return 'La conclusion est juste, mais elle ne vient pas ' + nom[1] + '.';
      if (T === 'ops' && f[0] === 'lim') {
        var x = ateLimite(f[1], S, true); S.forEach(function (s) { if (x.v == null && !x.fi && s.f[0] === 'eg' && s.f[1] === f[1]) x = ateLimite(s.f[2], S, true); });
        if (x.fi) return '« ' + x.fi + ' » est une forme indéterminée : on ne peut pas conclure.'; if (x.zero) return 'Le dénominateur tend vers \\(0\\) : on ne peut pas conclure sans son signe.';
        if (x.v != null) return 'Reprends le calcul : ce n’est pas la bonne limite.';
      }
      var autres = f[0] === 'lim' ? ['+inf', '-inf', 'l'] : []; S.forEach(function (s) { if (s.f[0] === 'lim') autres.push(s.f[2]); });
      if (f[0] === 'lim' && T !== 'tcm' && autres.concat(['#0']).some(function (v) { return v !== f[2] && ateConclut(T, ['lim', f[1], v], S); })) return 'Les hypothèses conviennent, mais ce n’est pas la bonne limite.';
      return 'Ce qui est écrit au-dessus ne permet pas cette conclusion avec ce théorème. ' + nom[2];
    }
    if (erreur) return { erreur: erreur, justes: justes, total: total };
    var D = K.filter(function (x) { return x.k >= 0; }).concat(S.filter(function (x) { return x.f[0] === 'eg'; })), fins = but.map(function (g) { return ateTrouver(g, D); });
    if (fins.some(function (x) { return !x || !x.length; })) return { incomplet: true, justes: justes, total: total };
    var utile = {}, file = []; fins.forEach(function (l) { file = file.concat(l); });
    while (file.length) { var x = file.pop(); if (x.k < 0 || utile[x.k]) continue; utile[x.k] = 1; file = file.concat(x.src || []); S.forEach(function (s) { if (s.k === x.k && s !== x) file = file.concat(s.src || []); }); }
    var trop = [];
    blocs.forEach(function (B) { if (B.b[0] === 'pose') { if (!B.b.sert) trop.push(B.k); return; } var l = B.e.filter(function (e) { return !utile[e.k] && !e.rappel; });
      if (l.length < B.e.length && B.b[0] === 'donc') l = l.filter(function (e) { return e.f[0][0] !== 'conv' && e.f[0][0] !== 'div' && !(e.f[0][0] === 'lim' && e.f[0][2] === 'l'); }); if (l.length === B.e.length) trop.push(B.k); else l.forEach(function (e) { trop.push(e.k); }); });
    return { ok: true, trop: trop, justes: justes, total: total };
  }
  function ateCompter(l) { return (l || []).reduce(function (s, b) { return s + 1 + (b[2] || []).length; }, 0); }
  function verifierAtelier(q, rep) {               // rep.libres : nombre de groupes laissés à part dans l'atelier ; comme dans Scratch, ils ne comptent pas
    var r = jugerAtelier(q, rep); if (rep && rep.length && rep.libres && r.etat !== 'juste' && !r.trop && r.bloc == null) r.msg += ' Les blocs qui ne sont pas reliés à « Début » ne comptent pas.';
    return r;
  }
  function jugerAtelier(q, rep) {
    var j = ateJuger(q, rep || []), n = ateCompter(q.solution);
    if (j.vide) return { etat: 'lecture', msg: (rep || []).libres ? 'Tes blocs ne sont pas encore reliés à « Début » : accroche-les dessous.' : 'Assemble ta démonstration sous « Début ».' };
    if (j.trou >= 0) return { etat: 'lecture', msg: 'Il reste une place vide dans un bloc.', bloc: j.trou, gris: true };
    if (j.creux >= 0) return { etat: 'lecture', msg: rep[0] && j.creux === 0 && rep[0][0] === 'sait' ? 'Ce bloc est vide : mets dedans les hypothèses utiles.' : 'Ce bloc est vide.', bloc: j.creux, gris: true };
    var part = Math.min(j.justes / n, 0.9);
    if (j.erreur) return { etat: 'faux', msg: j.erreur.msg, bloc: j.erreur.k, part: part };
    if (j.incomplet) return { etat: 'lecture', msg: j.calcul ? 'Tout est juste. Il reste à calculer cette image.' : 'Tout ce qui est écrit est juste, mais la question n’a pas encore sa réponse.', incomplet: true, part: part };
    if (j.trop.length) return { etat: 'lecture', msg: j.trop.length > 1 ? 'La démonstration est juste, mais ' + j.trop.length + ' informations ne servent pas ici : retire-les.' : 'La démonstration est juste, mais une information ne sert pas ici : retire-la.', trop: j.trop };
    return { etat: 'juste' };
  }
  function ateRediger(q, cours) {                // la correction, comme sur une copie (HTML) ; cours : { théorème: capture }, affichée AVANT la phrase qui l'utilise
    if (fctPal(q)) return fctRediger(q, cours);
    var out = q.avant || '', but = []; (q.but || []).forEach(function (b) { but = but.concat(ateFaits(b)); });
    q.solution.forEach(function (b) {
      if (b[0] === 'sait') { out += '<p>Je sais que :</p>'; b[2].forEach(function (x, i) { out += '<p>• ' + atePhrase(x, false, q.ens) + (i === b[2].length - 1 ? '.' : ' ;') + '</p>'; }); return; }
      if (b[0] === 'pose') { out += '<p>' + atePhrase(b, false, q.ens) + '.</p>'; return; }
      out += ((cours || {})[b[1][0]] || '') + '<p>Donc, d’après ' + ateMot('th', b[1][0]) + ', ' + b[2].map(function (x) {
        var fin = ateFaits(x).some(function (f) { return but.some(function (g) { return ateMeme(f, g); }); }), t = atePhrase(x, fin, q.ens);
        return b[1][0] === 'tcm' && x[0] === 'lim' ? 'la suite \\((' + ateTex(x[1][0]) + ')\\) converge vers un réel \\(\\ell\\), c-à-d ' + t : t;
      }).join(' et ') + '.</p>';
    });
    return out;
  }
  /* </noyau-atelier> */

  /* <noyau-fonctions> ================= 2 quinquies. RAISONNEMENTS SUR LES FONCTIONS (M. Colin, 25 déc. 2026, 0 h 39) =================
     « Je veux que tu fasses ce type de question pour la continuité, les limites de fonctions et la dérivation. » Même atelier que pour les
     suites (section 2 quater), une palette par chapitre : q.palette = 'cont' | 'limf' | 'deriv' (absente : les suites, rien ne change).
       q.def   : { f: [['i:]-inf;1]', expression], …] } fonctions données par une formule (par morceaux : une ligne par intervalle) ; le moteur
                 calcule alors lui-même les images et les limites en un point ;
       place   = 'n:3' (nombre), '+inf', '-inf', '0+', '0-', 'l' (ℓ), 'i:[0;1]' (intervalle), 'f', 'g', 'h', 'f1' (f′), 'f2' (f″), 'x', 'X', 'cos', 'sin',
                 'un', 'un1' (uₙ₊₁), clé de menu, ou un bloc rond ['fois', ['n:2', 'x']].
     Un « fait » est un objet { t: type, … } (ateliers de fonctions seulement). Tout se juge par les théorèmes (fctConclut) : un théorème ne donne que ce
     qui découle VRAIMENT de ce qui est écrit au-dessus. ----- */
  var FCT_NOMS = { f: 'f', g: 'g', h: 'h', f1: 'f\'', g1: 'g\'', h1: 'h\'', f2: 'f\'\'', g2: 'g\'\'' };
  var FCT_DERIVEE = { f: 'f1', g: 'g1', h: 'h1', f1: 'f2', g1: 'g2' };
  var FCT = (function () {
    var rel = [['lt', '\\(\\lt\\)'], ['le', '\\(\\leqslant\\)'], ['gt', '\\(\\gt\\)'], ['ge', '\\(\\geqslant\\)']];
    var menus = {
      rel: rel, sens: [['le', '\\(\\leqslant\\)'], ['ge', '\\(\\geqslant\\)']], cote: [['g', '\\(\\lt\\)'], ['d', '\\(\\gt\\)']],
      est: [['o', 'est continue'], ['n', 'n’est pas continue']],
      nat: [['pol', 'une fonction polynôme'], ['usu', 'une fonction usuelle (racine carrée, exponentielle, valeur absolue)'], ['ops', 'une somme, un produit, un quotient ou une composée de fonctions usuelles']],
      monos: [['c', 'strictement croissante'], ['d', 'strictement décroissante']], mono: [['c', 'croissante'], ['d', 'décroissante']],
      nb: [['a', 'au moins une solution'], ['u', 'une unique solution']], cvx: [['x', 'convexe'], ['v', 'concave']], ext: [['M', 'maximum'], ['m', 'minimum']],
      der: [['1', 'dérivable'], ['2', 'deux fois dérivable']],
      pos: [['ht', 'au-dessus de ses tangentes'], ['bt', 'au-dessous de ses tangentes'], ['hc', 'au-dessus de ses cordes'], ['bc', 'au-dessous de ses cordes']]
    };
    /* places : F fonction, E expression en x (f y devient f(x)), P fonction nommée f(x), N nom nouveau, i intervalle, n nombre, b nombre ou ±∞, inf ±∞, w valeur d'une
       limite, r réel (nombre, ℓ, f(ℓ)), t argument (nombre, ℓ, uₙ), S terme d'une suite, m menu */
    var blocs = {
      sait: { c: 1, cat: 'rais', t: 'Je sais que', p: [] },
      donc: { c: 1, cat: 'rais', t: 'Donc, d’après {0}', p: [{ m: 'th' }] },
      pose: { h: 1, cat: 'rais', t: 'On pose, pour tout \\(x\\in\\) {0} , {1} \\(=\\) {2}', p: ['i', 'N', 'E'] },
      nat: { cat: 'var', t: 'sur {2} , {0} est {1}', p: ['F', { m: 'nat' }, 'i'] },
      cont: { cat: 'var', t: '{0} {1} sur {2}', p: ['F', { m: 'est' }, 'i'] },
      conta: { cat: 'var', t: '{0} {1} en {2}', p: ['F', { m: 'est' }, 'r1'] },
      deriv: { cat: 'var', t: '{0} est dérivable sur {1}', p: ['F', 'i'] },
      deriv2: { cat: 'var', t: '{0} est {1} sur {2}', p: ['F', { m: 'der' }, 'i'] },
      le: { cat: 'ineg', t: 'pour tout \\(x\\in\\) {0} , {1} {2} {3}', p: ['i', 'E', { m: 'rel' }, 'E'] },
      enc: { cat: 'ineg', t: 'pour tout \\(x\\in\\) {0} , {1} {4} {2} {4} {3}', p: ['i', 'E', 'E', 'E', { m: 'sens' }] },
      monos: { cat: 'var', t: '{0} est {1} sur {2}', p: ['F', { m: 'monos' }, 'i'] },
      mono: { cat: 'var', t: '{0} est {1} sur {2}', p: ['F', { m: 'mono' }, 'i'] },
      img: { cat: 'lim', t: '{0} \\((\\) {1} \\()=\\) {2}', p: ['F', 'n', 'n'] },
      lim: { cat: 'lim', lim: [1], t: '{L} {0} \\(=\\) {2}', p: ['E', 'b', 'w'] },
      limc: { cat: 'lim', lim: [1, 3], t: '{L} {0} \\(=\\) {2}', p: ['E', 'n', 'w', { m: 'cote' }] },
      nolim: { cat: 'lim', t: '{0} n’a pas de limite en {1}', p: ['F', 'n'] },
      entre: { cat: 'ineg', t: '{0} est compris entre {1} et {2}', p: ['n', 'b', 'b'] },
      app: { cat: 'ineg', t: '{0} \\(\\in\\) {1}', p: ['r1', 'i'] },
      sol: { cat: 'ope', t: 'l’équation {0} \\(=\\) {1} admet {2} dans {3}', p: ['P', 'n', { m: 'nb' }, 'i'] },
      rec: { cat: 'sui', t: 'pour tout \\(n\\), \\(u_{n+1}=\\) {0} \\((u_n)\\)', p: ['F'] },
      limu: { cat: 'sui', t: '\\(\\lim\\limits_{n\\to+\\infty}\\) {0} \\(=\\) {1}', p: ['S', 'r'] },
      eqr: { cat: 'sui', t: '{0} \\(=\\) {1}', p: ['r', 'r'] },
      cvx: { cat: 'var', t: '{0} est {1} sur {2}', p: ['F', { m: 'cvx' }, 'i'] },
      chg: { cat: 'var', t: '{0} s’annule en changeant de signe en {1}', p: ['F', 'n'] },
      ext: { cat: 'var', t: 'sur {0} , {1} admet un {2} en {3}', p: ['i', 'F', { m: 'ext' }, 'n'] },
      tang: { cat: 'cou', t: 'la tangente à la courbe de {0} au point d’abscisse {1} a pour équation \\(y=\\) {2}', p: ['F', 'n', 'E'] },
      tpos: { cat: 'cou', t: 'sur {2} , la courbe de {0} est {1}', p: ['F', { m: 'pos' }, 'i'] },
      infl: { cat: 'cou', t: 'le point d’abscisse {1} de la courbe de {0} est un point d’inflexion', p: ['F', 'n'] },
      ash: { cat: 'cou', t: 'la droite d’équation \\(y=\\) {1} est asymptote à la courbe de {0} en {2}', p: ['F', 'n', 'inf'] },
      asv: { cat: 'cou', t: 'la droite d’équation \\(x=\\) {1} est asymptote à la courbe de {0}', p: ['F', 'n'] },
      eg: { cat: 'ope', t: 'pour tout \\(x\\in\\) {0} , {1} \\(=\\) {2}', p: ['i', 'P', 'E'] },
      ap: { rond: 1, cat: 'sui', t: '{0} \\((\\) {1} \\()\\)', p: ['F', 't'] },
      plus: { rond: 1, cat: 'ope', t: '{0} \\(+\\) {1}', p: ['E', 'E'] }, moins: { rond: 1, cat: 'ope', t: '{0} \\(-\\) {1}', p: ['E', 'E'] },
      fois: { rond: 1, cat: 'ope', t: '{0} \\(\\times\\) {1}', p: ['E', 'E'] }, sur: { rond: 1, cat: 'ope', t: '{0} \\(\\div\\) {1}', p: ['E', 'E'] },
      puis: { rond: 1, cat: 'ope', haut: 1, t: '{0} {1}', p: ['E', 'n'] }, exp: { rond: 1, cat: 'ope', haut: 0, t: '\\(\\mathrm{e}\\) {0}', p: ['E'] },
      rac: { rond: 1, cat: 'ope', t: '<span class="qa-radical">√</span> {0}', p: ['E'] }
    };
    var th = {                                   // [dans le menu, au début d'une phrase, « de … », rappel des hypothèses]
      usu: ['la continuité des fonctions usuelles', 'La continuité des fonctions usuelles', 'de la continuité des fonctions usuelles', 'Il faut dire de quelle sorte de fonction il s’agit.'],
      dc: ['le lien entre continuité et dérivabilité', 'Le lien entre continuité et dérivabilité', 'du lien entre continuité et dérivabilité', 'Il faut une fonction dérivable sur l’intervalle.'],
      sgn: ['le signe de la dérivée', 'Le signe de la dérivée', 'du signe de la dérivée', 'Il faut le signe de la dérivée sur tout l’intervalle.'],
      lgd: ['les limites à gauche et à droite', 'La comparaison des limites à gauche et à droite', 'de la comparaison des limites à gauche et à droite', 'Il faut la limite à gauche et la limite à droite.'],
      defc: ['la définition de la continuité', 'La définition de la continuité', 'de la définition de la continuité', 'Il faut comparer la limite de la fonction en ce point et son image.'],
      tvi: ['le théorème des valeurs intermédiaires', 'Le théorème des valeurs intermédiaires', 'du théorème des valeurs intermédiaires', 'Il faut une fonction continue sur un intervalle fermé, et un nombre compris entre les images des deux bornes.'],
      cor: ['le corollaire du TVI', 'Le corollaire du TVI', 'du corollaire du TVI', 'Il faut une fonction continue et strictement monotone sur un intervalle fermé, et un nombre compris entre les images des deux bornes.'],
      xt: ['l’extension du corollaire du TVI', 'L’extension du corollaire du TVI', 'de l’extension du corollaire du TVI', 'Il faut une fonction continue et strictement monotone sur l’intervalle, et un nombre compris entre les images ou les limites aux deux bornes.'],
      p3: ['la limite de l’image d’une suite', 'La propriété sur la limite de l’image d’une suite', 'de la propriété sur la limite de l’image d’une suite', 'Il faut une suite convergente, et une fonction continue en sa limite.'],
      unic: ['l’unicité de la limite', 'L’unicité de la limite', 'de l’unicité de la limite', 'Il faut deux limites de la même suite.'],
      ops: ['les opérations sur les limites', 'Les opérations sur les limites', 'des opérations sur les limites', 'Il faut connaître la limite de chaque morceau de l’expression.'],
      compo: ['la limite d’une fonction composée', 'La limite d’une fonction composée', 'de la limite d’une fonction composée', 'Il faut la limite de la fonction qui est « à l’intérieur », puis celle de la fonction qu’on lui applique.'],
      comp: ['le théorème de comparaison', 'Le théorème de comparaison', 'du théorème de comparaison', 'Il faut une fonction plus petite qui tend vers \\(+\\infty\\), ou une fonction plus grande qui tend vers \\(-\\infty\\).'],
      gend: ['le théorème des gendarmes', 'Le théorème des gendarmes', 'du théorème des gendarmes', 'Il faut encadrer la fonction par deux fonctions qui ont la même limite finie.'],
      cc: ['les croissances comparées', 'Les croissances comparées', 'des croissances comparées', 'Compare avec les limites du cours, écrites avec \\(\\mathrm{e}^x\\) et \\(x^n\\).'],
      asy: ['la définition d’une asymptote', 'La définition d’une asymptote', 'de la définition d’une asymptote', 'Il faut une limite de la fonction : finie en \\(+\\infty\\) ou en \\(-\\infty\\), infinie en un nombre.'],
      vari: ['les variations de la fonction', 'Les variations de la fonction', 'des variations de la fonction', 'Il faut le sens de variation de la fonction sur tout l’intervalle.'],
      dext: ['la définition d’un extremum', 'La définition d’un extremum', 'de la définition d’un extremum', 'Il faut savoir où la fonction atteint son extremum, et sa valeur.'],
      cvd: ['la convexité des fonctions deux fois dérivables', 'Le théorème sur la convexité des fonctions deux fois dérivables', 'du théorème sur la convexité des fonctions deux fois dérivables', 'Il faut le signe de la dérivée seconde, ou les variations de la dérivée, ou la position de la courbe par rapport à ses tangentes.'],
      usc: ['la convexité des fonctions de référence', 'La convexité des fonctions de référence', 'de la convexité des fonctions de référence', 'Il faut l’expression de la fonction.'],
      dcv: ['la définition de la convexité', 'La définition de la convexité', 'de la définition de la convexité', 'Il faut savoir si la fonction est convexe ou concave sur l’intervalle.'],
      pti: ['la définition ou la propriété du point d’inflexion', 'La définition ou la propriété du point d’inflexion', 'de la définition ou de la propriété du point d’inflexion', 'Il faut que la convexité change en ce point, ou que la dérivée seconde s’annule en changeant de signe.'],
      tan: ['l’équation d’une tangente', 'La propriété donnant l’équation d’une tangente', 'de la propriété donnant l’équation d’une tangente', 'Il faut l’image et le nombre dérivé en ce point.']
    };
    var pal = {
      cont: { nom: 'continuité', th: ['usu', 'dc', 'sgn', 'lgd', 'defc', 'tvi', 'cor', 'xt', 'p3', 'unic'], fonctions: ['f', 'g', 'f1', 'g1'], valeurs: ['+inf', '-inf', 'l'],
        cats: [['rais', 'Raisonnement', ['sait', 'donc']], ['var', 'Fonction', ['nat', 'deriv', 'cont', 'conta', 'monos']], ['lim', 'Images et limites', ['img', 'lim', 'limc', 'nolim']],
          ['ineg', 'Inégalités', ['le', 'entre', 'app']], ['ope', 'Équation', ['sol']], ['sui', 'Suites', ['rec', 'limu', 'eqr', 'ap', 'un', 'un1']], ['val', 'Fonctions et valeurs', ['f', 'g', 'f1', 'g1', '+inf', '-inf', 'l']]] },
      limf: { nom: 'limites de fonctions', th: ['ops', 'compo', 'comp', 'gend', 'cc', 'asy'], fonctions: ['f', 'g', 'h'], valeurs: ['+inf', '-inf', '0+', '0-'],
        cats: [['rais', 'Raisonnement', ['pose', 'sait', 'donc']], ['lim', 'Limites', ['lim', 'limc']], ['ineg', 'Inégalités', ['le', 'enc']], ['cou', 'Courbe', ['ash', 'asv']],
          ['ope', 'Expressions', ['eg', 'plus', 'moins', 'fois', 'sur', 'puis', 'exp', 'rac']], ['val', 'Fonctions et valeurs', ['f', 'g', 'h', 'x', 'X', 'cos', 'sin', '+inf', '-inf', '0+', '0-']]] },
      deriv: { nom: 'dérivation', th: ['sgn', 'vari', 'dext', 'cvd', 'usc', 'dcv', 'pti', 'tan'], fonctions: ['f', 'f1', 'f2', 'g', 'g1', 'g2'], valeurs: [],
        cats: [['rais', 'Raisonnement', ['sait', 'donc']], ['var', 'Fonction', ['deriv2', 'mono', 'cvx', 'ext', 'chg']], ['lim', 'Images', ['img']], ['ineg', 'Inégalités', ['le']], ['cou', 'Courbe', ['tang', 'tpos', 'infl']],
          ['ope', 'Expressions', ['eg', 'plus', 'moins', 'fois', 'sur', 'puis', 'exp', 'rac']], ['val', 'Fonctions', ['f', 'f1', 'f2', 'g', 'g1', 'g2', 'x']]] }
    };
    var atomes = { x: 'x', X: 'X', cos: '\\cos(x)', sin: '\\sin(x)', un: 'u_n', un1: 'u_{n+1}', '+inf': '+\\infty', '-inf': '-\\infty', '0+': '0^+', '0-': '0^-', l: '\\ell' };
    for (var k in FCT_NOMS) atomes[k] = FCT_NOMS[k];
    for (k in pal) {                               // même forme que ATE (suites)
      var o = pal[k], bl = {}, me = {}, r; o.cats.forEach(function (c) { c[2].forEach(function (t) { if (blocs[t]) bl[t] = blocs[t]; }); });
      for (r in menus) me[r] = menus[r]; me.th = o.th.map(function (t) { return [t, th[t][0]]; }); o.blocs = bl; o.menus = me; o.atomes = atomes; o.cle = k;
    }
    pal.indices = { est: 'continue ?', nat: 'sorte de fonction', monos: 'variation', mono: 'variation', nb: 'solutions', cvx: 'convexité', ext: 'extremum', der: 'dérivable ?', pos: 'position' };      // ce qu'on lit dans un menu pas encore réglé
    pal.blocs = blocs; pal.theoremes = th; pal.atomes = atomes; pal.menus = menus;
    return pal;
  })();
  function fctPal(q) { return q && q.palette && FCT[q.palette] && FCT[q.palette].cats ? FCT[q.palette] : null; }

  /* ---- intervalles, nombres, écriture ---- */
  function fctBorne(t) { t = String(t).trim(); return t === '+inf' ? Infinity : t === '-inf' ? -Infinity : ateNombre(t); }
  function fctI(x) {                               // 'i:]-inf;2]' → { a, b, ga, gb } (ga, gb : borne comprise) ; null si illisible
    var m = typeof x === 'string' && /^i:([\[\]])([^;]+);([^;]+)([\[\]])$/.exec(x); if (!m) return null;
    var a = fctBorne(m[2]), b = fctBorne(m[3]); if (a == null || b == null || !(a < b)) return null;
    return { a: a, b: b, ga: m[1] === '[' && isFinite(a), gb: m[4] === ']' && isFinite(b) };
  }
  function fctPiece(x) { var m = /^i:\[([^;]+);([^;]+)\]$/.exec(x || ''), a = m && fctBorne(m[1]); return m && a != null && a === fctBorne(m[2]) ? { a: a, b: a, ga: true, gb: true } : fctI(x); }      // [2 ; 2] : une valeur isolée (q.def)
  function fctDans(v, I) { return v != null && isFinite(v) && (v > I.a || v === I.a && I.ga) && (v < I.b || v === I.b && I.gb); }
  function fctInclus(I, J) { return (I.a > J.a || I.a === J.a && (J.ga || !I.ga)) && (I.b < J.b || I.b === J.b && (J.gb || !I.gb)); }
  function fctMemeI(I, J) { return fctInclus(I, J) && fctInclus(J, I); }
  function fctOuvert(I) { return { a: I.a, b: I.b, ga: false, gb: false }; }
  function fctCouvre(I, L) {                       // I est-il recouvert par la réunion des intervalles L ?
    var x = I.a, pris = !I.ga;                       // tout ce qui est à gauche de x est couvert ; pris : x aussi
    for (var tour = 0; tour <= L.length + 1; tour++) {
      if (x > I.b || x === I.b && (pris || !I.gb)) return true;
      var m = null; L.forEach(function (J) { if ((pris ? J.a <= x : J.a < x || J.a === x && J.ga) && (J.b > x || J.b === x && J.gb && !pris) && (!m || J.b > m.b || J.b === m.b && J.gb)) m = J; });
      if (!m) return false; x = m.b; pris = m.gb;
    }
    return false;
  }
  function fctPoints(I) {
    var a = I.a, b = I.b; if (isFinite(a) && isFinite(b)) return [0.07, 0.23, 0.41, 0.58, 0.79, 0.93].map(function (t) { return a + (b - a) * t; });
    if (isFinite(a)) return [0.13, 0.7, 1.6, 3.1, 5.3].map(function (t) { return a + t; }); if (isFinite(b)) return [0.13, 0.7, 1.6, 3.1, 5.3].map(function (t) { return b - t; });
    return [-3.7, -1.9, -0.6, 0.45, 1.7, 3.3];
  }
  function fctDefinie(e, I, E) {                   // l'expression a-t-elle une valeur sur tout l'intervalle ? (bornes comprises et nombres simples)
    var L = fctPoints(I); if (I.ga) L.push(I.a); if (I.gb) L.push(I.b); for (var i = -40; i <= 40; i++) if (fctDans(i / 4, I)) L.push(i / 4); return L.every(function (x) { return isFinite(E.ev(e, x)); });
  }
  function fctTexI(x) {
    var m = typeof x === 'string' && /^i:([\[\]])([^;]+);([^;]+)([\[\]])$/.exec(x); if (!m) return '\\ldots';
    if (m[2] === '-inf' && m[3] === '+inf') return '\\mathbb{R}';
    var B = function (t) { return t === '+inf' ? '+\\infty' : t === '-inf' ? '-\\infty' : ateTex('n:' + t); };
    return (m[1] === '[' ? '\\left[' : '\\left]') + B(m[2]) + '\\,;' + B(m[3]) + (m[4] === ']' ? '\\right]' : '\\right[');
  }
  function fctPar(t) { return /\\dfrac/.test(t) ? '\\left(' + t + '\\right)' : '(' + t + ')'; }
  function fctTex(x, prio, seule) {                // une place en LaTeX ; prio 1 : dans un produit ; seule : « f » et non « f(x) »
    if (x == null) return '\\ldots'; if (ateEstNb(x)) return ateTex(x, prio); var v = JSON.stringify(x).indexOf('"X"') >= 0 ? 'X' : 'x';
    if (typeof x === 'string') return x.slice(0, 2) === 'i:' ? fctTexI(x) : FCT_NOMS[x] ? FCT_NOMS[x] + (seule ? '' : '(x)') : FCT.atomes[x] || x;
    var a = x[1], T = function (k, p) { return fctTex(a[k], p); }, num = ateEstNb(a[0]), r;
    var neg = function (y) { return ateEstNb(y) && /^n:\s*[-−]/.test(y) || Array.isArray(y) && y[0] === 'fois' && ateEstNb(y[1][0]) && /^n:\s*[-−]/.test(y[1][0]); };
    switch (x[0]) {
      case 'ap': return fctTex(a[0], 0, true) + '(' + T(1) + ')';
      case 'plus': r = T(0) + '+' + T(1, neg(a[1]) ? 1 : 0); if (neg(a[1])) r = T(0) + '+' + fctPar(fctTex(a[1])); break;
      case 'moins': r = T(0) + '-' + (neg(a[1]) || Array.isArray(a[1]) && (a[1][0] === 'plus' || a[1][0] === 'moins') ? fctPar(fctTex(a[1])) : T(1)); break;
      case 'fois':
        if (num && a[0].replace(/\s/g, '') === 'n:-1') return prio ? fctPar('-' + T(1, 1)) : '-' + T(1, 1);
        r = T(0, num ? 0 : 1) + (ateEstNb(a[1]) || Array.isArray(a[1]) && (a[1][0] === 'sur' || a[1][0] === 'fois' && ateEstNb(a[1][1][0])) ? '\\times ' : num || a[0] === v || Array.isArray(a[1]) && /^(exp|plus|moins)$/.test(a[1][0]) ? '' : '\\times ') + T(1, 1);
        return prio && num && neg(a[0]) ? fctPar(r) : r;
      case 'sur': if (num && /^n:\s*[-−]/.test(a[0])) return prio ? fctPar('-\\dfrac{' + fctTex('n:' + a[0].slice(2).replace(/^\s*[-−]/, '')) + '}{' + T(1) + '}') : '-\\dfrac{' + fctTex('n:' + a[0].slice(2).replace(/^\s*[-−]/, '')) + '}{' + T(1) + '}'; return '\\dfrac{' + T(0) + '}{' + T(1) + '}';
      case 'puis': return (Array.isArray(a[0]) && a[0][0] !== 'rac' || ateEstNb(a[0]) && !/^n:\d+$/.test(a[0]) ? '\\left(' + T(0) + '\\right)' : T(0)) + '^{' + T(1) + '}';
      case 'exp': return '\\mathrm{e}^{' + T(0).replace(/\\dfrac/g, '\\frac') + '}';
      case 'rac': return '\\sqrt{' + T(0) + '}';
    }
    return prio ? fctPar(r) : r;
  }

  function fctDer(e) {                             // dérivée d'une expression (null si on ne sait pas)
    if (ateEstNb(e) || typeof e === 'number') return 'n:0'; if (e === 'x') return 'n:1'; if (e === 'sin') return 'cos'; if (e === 'cos') return ['fois', ['n:-1', 'sin']]; if (typeof e === 'string') return null;
    var u = e[1][0], v = e[1][1], du = fctDer(u), dv = e[1].length > 1 ? fctDer(v) : 'n:0'; if (du == null || dv == null) return null;
    switch (e[0]) {
      case 'plus': case 'moins': return [e[0], [du, dv]]; case 'fois': return ['plus', [['fois', [du, v]], ['fois', [u, dv]]]];
      case 'sur': return ['sur', [['moins', [['fois', [du, v]], ['fois', [u, dv]]]], ['puis', [v, 'n:2']]]];
      case 'puis': var n = ateEstNb(v) ? ateNombre(v.slice(2)) : null; if (n == null || n !== Math.round(n) || n < 1) return null; return n === 1 ? du : ['fois', [['fois', [v, ['puis', [u, 'n:' + (n - 1)]]]], du]];
      case 'exp': return ['fois', [du, e]]; case 'rac': return ['sur', [du, ['fois', ['n:2', e]]]];
    }
    return null;
  }
  function fctPol(e) { return ateEstNb(e) || e === 'x' || Array.isArray(e) && (/^(plus|moins|fois)$/.test(e[0]) && e[1].every(fctPol) || e[0] === 'puis' && fctPol(e[1][0]) && ateEstNb(e[1][1]) || e[0] === 'sur' && fctPol(e[1][0]) && ateEstNb(e[1][1])); }      // une fonction polynôme ?

  /* ---- valeurs : un environnement par question (fonctions données, fonctions inconnues tirées au hasard) ---- */
  function fctEnv(q) {
    var D = q.def || {}, pieces = {};
    Object.keys(D).forEach(function (n) { pieces[n] = D[n].map(function (p) { return { I: fctPiece(p[0]), e: p[1] }; }); });
    ['f', 'g', 'h'].forEach(function (n) { [n + '1', n + '2'].forEach(function (d, i) {      // f′, puis f″ : sur l'intérieur de chaque morceau, et au bord du domaine quand elle y existe
      var P = pieces[i ? n + '1' : n]; if (!P || pieces[d]) return; var L = P.filter(function (p) { return p.I.a < p.I.b; }).map(function (p) { var y = fctDer(p.e); if (y == null) return null;
        var seul = function (v) { return P.every(function (o) { return o === p || o.I.a > v || o.I.b < v; }) && isFinite(ev(y, v)); };
        return { I: { a: p.I.a, b: p.I.b, ga: p.I.ga && seul(p.I.a), gb: p.I.gb && seul(p.I.b) }, e: y }; }); if (L.length && L.every(Boolean)) pieces[d] = L; }); });
    function val(n, x) {
      var P = pieces[n]; if (P) { for (var i = 0; i < P.length; i++) if (fctDans(x, P[i].I)) return ev(P[i].e, x); return NaN; }
      var h = n.charCodeAt(0) * 7 + (n.length > 1 ? 31 * +n.charAt(1) : 0); return 2.3 * Math.sin(x * (0.71 + h % 5 * 0.13) + h) + 0.37 * x + (h % 7) - 2.6;
    }
    function ev(e, x) {
      if (typeof e === 'number') return e; if (ateEstNb(e)) return ateNombre(e.slice(2)); if (e === 'x' || e === 'X') return x; if (e === 'cos') return Math.cos(x); if (e === 'sin') return Math.sin(x);
      if (typeof e === 'string') return FCT_NOMS[e] ? val(e, x) : NaN;
      var a = ev(e[1][0], x), b = e[1].length > 1 ? ev(e[1][1], x) : 0;
      switch (e[0]) { case 'plus': return a + b; case 'moins': return a - b; case 'fois': return a * b; case 'sur': return b === 0 ? NaN : a / b; case 'puis': return a === 0 && b <= 0 ? NaN : Math.pow(a, b); case 'exp': return Math.exp(a); case 'rac': return a < 0 ? NaN : Math.sqrt(a); }
      return NaN;
    }
    return { pieces: pieces, ev: ev, val: val };
  }
  function fctProche(p, q) { return isFinite(p) && isFinite(q) && Math.abs(p - q) <= 1e-8 * (1 + Math.abs(p) + Math.abs(q)); }
  function fctPareil(p, q) { var m = Math.max(Math.abs(p), Math.abs(q)); return m < 1e-6 ? isFinite(m) && Math.abs(p - q) <= 1e-8 * m : fctProche(p, q); }
  function fctEgal(A, B, pts, E) {                 // deux expressions égales aux points donnés (au moins trois où elles existent)
    if (JSON.stringify(A) === JSON.stringify(B)) return true; var n = 0;
    return pts.every(function (x) { var p = E.ev(A, x), q = E.ev(B, x); if (!isFinite(p) && !isFinite(q)) return true; if (!fctPareil(p, q)) return false; n++; return true; }) && n >= 3;
  }
  function fctPres(a, c) {                         // points voisins de a (c : 'g', 'd' ou les deux côtés)
    if (a === Infinity) return [4.3, 5.1, 6.7, 8.2, 11.4]; if (a === -Infinity) return [-4.3, -5.1, -6.7, -8.2, -11.4];
    var d = [0.031, 0.013, 0.0071, 0.0023]; return (c === 'd' ? [] : d.map(function (t) { return a - t; })).concat(c === 'g' ? [] : d.map(function (t) { return a + t; }));
  }
  /* valeur d'une limite : { n: nombre ou ±Infinity, s: signe quand n = 0 (1 : 0⁺, −1 : 0⁻, 0 : inconnu) } ou { l: 1 } */
  function fctV(v) { if (v === '+inf') return { n: Infinity, s: 0 }; if (v === '-inf') return { n: -Infinity, s: 0 }; if (v === '0+') return { n: 0, s: 1 }; if (v === '0-') return { n: 0, s: -1 }; var x = ateEstNb(v) ? ateNombre(v.slice(2)) : null; return x == null ? null : { n: x, s: 0 }; }
  function fctVeq(u, w) { return !!u && !!w && (u.n === w.n || fctProche(u.n, w.n)) && (u.n !== 0 || !w.s || u.s === w.s); }      // u (établi) donne-t-il w (affirmé) ?
  function fctPoly(e, E, a) {                      // a·xⁿ + b·xᵐ + … → { exposant: coefficient } ; null si ce n'est pas de cette forme
    if (ateEstNb(e) || typeof e === 'number') return { 0: ateEstNb(e) ? ateNombre(e.slice(2)) : e }; if (e === 'x' || e === 'X') return { 1: 1 };
    if (typeof e === 'string') { var P = E.pieces[e]; if (!P) return null; var p = P.filter(function (y) { return a === Infinity ? y.I.b === a : a === -Infinity ? y.I.a === a : false; })[0]; return p ? fctPoly(p.e, E, a) : null; }
    var u = fctPoly(e[1][0], E, a), v = e[1].length > 1 ? fctPoly(e[1][1], E, a) : {}, r = {}, k, l; if (!u || !v) return null;
    if (e[0] === 'plus' || e[0] === 'moins') { for (k in u) r[k] = u[k]; for (k in v) r[k] = (r[k] || 0) + (e[0] === 'plus' ? v[k] : -v[k]); }
    else if (e[0] === 'fois') { if (Object.keys(u).length > 1 && Object.keys(v).length > 1) return null; if (Object.keys(u).length > 1 && !(0 in v) || Object.keys(v).length > 1 && !(0 in u)) return null; for (k in u) for (l in v) r[+k + +l] = (r[+k + +l] || 0) + u[k] * v[l]; }
    else if (e[0] === 'sur') { l = Object.keys(v); if (l.length !== 1 || !v[l[0]] || Object.keys(u).length > 1 && +l[0] !== 0) return null; for (k in u) r[+k - +l[0]] = u[k] / v[l[0]]; }
    else if (e[0] === 'puis') { l = Object.keys(u); k = v[0]; if (l.length !== 1 || k !== Math.round(k)) return null; r[+l[0] * k] = Math.pow(u[l[0]], k); }
    else if (e[0] === 'rac') { l = Object.keys(u); if (l.length !== 1 || +l[0] !== 1 || u[1] !== 1) return null; r[0.5] = 1; }
    else return null;
    for (k in r) if (Math.abs(r[k]) < 1e-12) delete r[k]; return r;
  }
  /* limites que l'on a le droit d'écrire sans démonstration : fonctions de référence, a·xⁿ + b, k/xⁿ, eˣ, et l'image quand l'expression est définie au point */
  function fctRefLim(e, a, c, E) {
    var s1, s2;
    if (isFinite(a)) {
      var un = function (s) {                       // d'un seul côté
        var morceau = function (y, x0) { if (typeof y === 'string' && FCT_NOMS[y]) { var P = E.pieces[y]; if (!P) return NaN; var p = P.filter(function (z) { return s > 0 ? z.I.a <= a && a < z.I.b : z.I.a < a && a <= z.I.b; })[0]; return p ? morceau(p.e, x0) : NaN; }
          if (!Array.isArray(y)) return E.ev(y, x0); return E.ev([y[0], y[1].map(function (z) { return morceau(z, x0); })], x0); };
        var v = morceau(e, a), p = E.ev(e, a + s * 1e-5), q = E.ev(e, a + s * 1e-7); if (!isFinite(v) || !isFinite(p) || !isFinite(q) || Math.abs(q - v) > 1e-3 * (1 + Math.abs(v))) return null;
        v = Math.abs(v) < 1e-12 ? 0 : v; return { n: v, s: v === 0 ? (p > 0 && q > 0 ? 1 : p < 0 && q < 0 ? -1 : 0) : 0 };
      };
      if (a === 0 && (c === 'g' || c === 'd')) for (var n = 1; n < 4; n++) { var zs = fctPres(0, c), k0 = E.ev(e, zs[0]) * Math.pow(zs[0], n); if (k0 && zs.every(function (z) { return fctProche(E.ev(e, z) * Math.pow(z, n), k0); })) return { n: k0 * (c === 'g' && n % 2 ? -1 : 1) > 0 ? Infinity : -Infinity, s: 0 }; }      // k/xⁿ en 0
      if (c === 'g' || c === 'd') return un(c === 'g' ? -1 : 1);
      s1 = un(-1); s2 = un(1); if (!s1 || !s2 || !fctProche(s1.n, s2.n)) return null; return { n: s1.n, s: s1.s === s2.s ? s1.s : 0 };
    }
    var P = fctPoly(e, E, a), sg = function () { var z = fctPres(a).map(function (x) { return E.ev(e, x); }); return z.every(function (y) { return y > 0; }) ? 1 : z.every(function (y) { return y < 0; }) ? -1 : 0; };
    if (P) {
      var ks = Object.keys(P).map(Number), h = ks.filter(function (k) { return k > 0; }); if (h.length > 1 || h.length && ks.some(function (k) { return k < 0; })) return null;
      if (!h.length) return P[0] ? { n: P[0], s: 0 } : { n: 0, s: sg() };
      if (a < 0 && h[0] !== Math.round(h[0])) return null; return { n: P[h[0]] * (a < 0 && h[0] % 2 ? -1 : 1) > 0 ? Infinity : -Infinity, s: 0 };
    }
    if (typeof e === 'string' && E.pieces[e]) { var pi = E.pieces[e].filter(function (y) { return a > 0 ? y.I.b === a : y.I.a === a; })[0]; return pi ? fctRefLim(pi.e, a, c, E) : null; }
    var t = JSON.stringify(e); if (t.indexOf('"exp"') < 0 || /"(sur|puis|rac|cos|sin)"/.test(t)) return null; var q = [1.3, 2.1, 3.4, -1.7, -0.4], y0 = E.ev(e, 0), k1 = (E.ev(e, 1) - y0) / (Math.E - 1), m = y0 - k1; if (Math.abs(m) < 1e-12) m = 0;      // k·eˣ + m
    if (!isFinite(k1) || Math.abs(k1) < 1e-12 || !q.every(function (x) { return fctProche(E.ev(e, x), k1 * Math.exp(x) + m); })) return null; return a > 0 ? { n: k1 > 0 ? Infinity : -Infinity, s: 0 } : { n: m, s: m ? 0 : k1 > 0 ? 1 : -1 };
  }

  /* ---- un bloc → les faits qu'il énonce ---- */
  function fctReel(x) {                            // nombre, ℓ, f(ℓ), f(2) → '#3', 'l', 'f(l)' ; uₙ, uₙ₊₁, f(uₙ) → 'un', 'un1', 'f(un)'
    if (ateEstNb(x)) return ateCle(x); if (typeof x === 'string') return x; if (!Array.isArray(x) || x[0] !== 'ap') return null; var r = fctReel(x[1][1]); return r == null || /\(/.test(r) ? null : x[1][0] + '(' + r + ')';
  }
  function fctSuite(r) { return /un/.test(r || ''); }
  function fctFaits(b) {
    var v = b[1] || [], nb = function (k) { return ateEstNb(v[k]) ? ateNombre(v[k].slice(2)) : null; }, bn = function (k) { return v[k] === '+inf' ? Infinity : v[k] === '-inf' ? -Infinity : nb(k); }, nul = [{ t: 'nul' }], I, r, s;
    var sens = function (A, B, m, J) { return m === 'gt' || m === 'ge' ? { t: 'le', A: B, B: A, s: m === 'gt', I: J } : { t: 'le', A: A, B: B, s: m === 'lt', I: J }; };
    switch (b[0]) {
      case 'nat': return [{ t: 'nat', F: v[0], k: v[1], I: fctI(v[2]) }];
      case 'cont': return [{ t: 'cont', F: v[0], o: v[1], I: fctI(v[2]) }];
      case 'conta': return [{ t: 'conta', F: v[0], o: v[1], a: fctReel(v[2]) }];
      case 'deriv': return [{ t: 'deriv', F: v[0], n: 1, I: fctI(v[1]) }];
      case 'deriv2': return [{ t: 'deriv', F: v[0], n: +v[1], I: fctI(v[2]) }];
      case 'le': return [sens(v[1], v[3], v[2], fctI(v[0]))];
      case 'enc': I = fctI(v[0]); s = v[4] === 'ge' ? 'ge' : 'le'; return [sens(v[1], v[2], s, I), sens(v[2], v[3], s, I)];
      case 'monos': case 'mono': return [{ t: 'mono', F: v[0], d: v[1], s: b[0] === 'monos', I: fctI(v[2]) }];
      case 'img': return [{ t: 'img', F: v[0], a: nb(1), b: nb(2) }];
      case 'lim': return [{ t: 'lim', e: v[0], a: bn(1), c: '', v: fctV(v[2]) }];
      case 'limc': return [{ t: 'lim', e: v[0], a: nb(1), c: v[3] === 'd' ? 'd' : 'g', v: fctV(v[2]) }];
      case 'nolim': return [{ t: 'nolim', F: v[0], a: nb(1) }];
      case 'entre': return [{ t: 'entre', k: nb(0), p: Math.min(bn(1), bn(2)), q: Math.max(bn(1), bn(2)) }];
      case 'app': return [{ t: 'app', k: fctReel(v[0]), I: fctI(v[1]) }];
      case 'sol': return [{ t: 'sol', F: v[0], k: nb(1), n: v[2], I: fctI(v[3]) }];
      case 'rec': return [{ t: 'rec', F: v[0] }];
      case 'limu': r = fctReel(v[0]); s = fctReel(v[1]); return fctSuite(r) && s != null && !fctSuite(s) ? [{ t: 'limu', S: r, v: s }] : nul;
      case 'eqr': r = fctReel(v[0]); s = fctReel(v[1]); return r != null && s != null && !fctSuite(r) && !fctSuite(s) ? [{ t: 'eqr', p: r, q: s }] : nul;
      case 'cvx': return [{ t: 'cvx', F: v[0], k: v[1], I: fctI(v[2]) }];
      case 'chg': return [{ t: 'chg', F: v[0], a: nb(1) }];
      case 'ext': return [{ t: 'ext', I: fctI(v[0]), F: v[1], k: v[2], a: nb(3) }];
      case 'tang': return [{ t: 'tang', F: v[0], a: nb(1), e: v[2] }];
      case 'tpos': return [{ t: 'tpos', F: v[0], k: v[1], I: fctI(v[2]) }];
      case 'infl': return [{ t: 'infl', F: v[0], a: nb(1) }];
      case 'ash': return [{ t: 'ash', F: v[0], y: nb(1), e: v[2] }];
      case 'asv': return [{ t: 'asv', F: v[0], a: nb(1) }];
      case 'eg': return [{ t: 'eg', F: v[1], e: v[2], I: fctI(v[0]) }];
    }
    return nul;
  }

  function fctNature(E) {                          // ce que la formule donne d'elle-même : la sorte de fonction, la dérivabilité
    var o = []; ['f', 'g', 'h'].forEach(function (n) { (E.pieces[n] || []).forEach(function (p) { if (!(p.I.a < p.I.b)) return; var t = JSON.stringify(p.e); o.push({ f: { t: 'nat', F: n, k: fctPol(p.e) ? 'pol' : t === '["exp",["x"]]' || t === '["rac",["x"]]' ? 'usu' : 'ops', I: p.I }, k: -1 }); });
      ['1', '2'].forEach(function (d) { (E.pieces[n + d] || []).forEach(function (p) { o.push({ f: { t: 'deriv', F: n, n: +d, I: p.I }, k: -1 }); }); }); }); return o;
  }
  function fctPur(f) { var z = function (y) { return ateEstNb(y) && ateNombre(y.slice(2)) === 0; }, p = function (y) { return !ateEstNb(y) && !/"([fgh][12]?|X)"/.test(JSON.stringify(y)); }; return z(f.A) && p(f.B) || z(f.B) && p(f.A); }
  function fctOrdre(F) { return +F.charAt(1) || 0; }
  function fctChange(e, a, E) {                    // la formule change-t-elle en a ?
    var P = typeof e === 'string' && E.pieces[e]; if (!P) return false; var g = P.filter(function (p) { return p.I.a < a && p.I.b >= a; })[0], d = P.filter(function (p) { return p.I.b > a && p.I.a <= a; })[0]; return !!g && !!d && g !== d && JSON.stringify(g.e) !== JSON.stringify(d.e);
  }

  /* ---- f est-il connu dans B ? → les éléments de B qui servent, ou null ; calcul : ce qui se calcule est admis (images, limites en un point, fonctions de référence) ---- */
  function fctTrouver(f, B, C, calcul) {
    var E = C.E, i, x, L;
    function un(p) { for (var j = B.length - 1; j >= 0; j--) if (B[j].f.t === f.t && p(B[j].f)) return [B[j]]; return null; }
    function cherche(t, p) { for (var j = B.length - 1; j >= 0; j--) if (B[j].f.t === t && p(B[j].f)) return B[j]; return null; }
    if ('I' in f && !f.I) return null;
    switch (f.t) {
      case 'nat': return un(function (g) { return g.F === f.F && (g.k === f.k || f.k === 'ops') && fctInclus(f.I, g.I); });
      case 'deriv': return un(function (g) { return g.F.charAt(0) === f.F.charAt(0) && fctOrdre(g.F) <= fctOrdre(f.F) && fctOrdre(g.F) + g.n >= fctOrdre(f.F) + f.n && fctInclus(f.I, g.I); });
      case 'cont':
        if (f.o === 'n') { x = cherche('conta', function (g) { return g.F === f.F && g.o === 'n' && g.a.charAt(0) === '#' && fctDans(ateVal(g.a), fctOuvert(f.I)); }); return un(function (g) { return g.F === f.F && g.o === 'n' && fctInclus(g.I, f.I); }) || (x ? [x] : null); }
        return un(function (g) { return g.F === f.F && g.o === 'o' && fctInclus(f.I, g.I); });
      case 'conta':
        x = un(function (g) { return g.F === f.F && g.o === f.o && g.a === f.a; }); if (x || f.o === 'n') return x;
        for (i = B.length - 1; i >= 0; i--) if (B[i].f.t === 'cont' && B[i].f.F === f.F && B[i].f.o === 'o') {      // « f est continue sur ℝ, donc en ℓ »
          var J = B[i].f.I, P = E.pieces[f.F], bord = function (v) { return P && fctDans(v, J) && (v === J.a && P.every(function (y) { return y.I.a >= v; }) || v === J.b && P.every(function (y) { return y.I.b <= v; })); };
          if (f.a.charAt(0) === '#' ? fctDans(ateVal(f.a), fctOuvert(J)) || bord(ateVal(f.a)) : J.a === -Infinity && J.b === Infinity) return [B[i]];
          if (f.a === 'l') { x = cherche('app', function (g) { return g.k === 'l' && fctInclus(g.I, J); }); if (x) return [B[i], x]; }
        }
        return null;
      case 'mono': return un(function (g) { return g.F === f.F && g.d === f.d && (g.s || !f.s) && fctInclus(f.I, g.I); });
      case 'le':
        x = fctIneg(f, B, E); if (x || !calcul) return x; if (fctPur(f)) { var gr = fctPoints(f.I); for (i = -40; i <= 40; i++) if (fctDans(i / 4, f.I)) gr.push(i / 4); if (f.I.ga) gr.push(f.I.a); if (f.I.gb) gr.push(f.I.b); if (gr.every(function (z) { var d = E.ev(f.B, z) - E.ev(f.A, z); return f.s ? d > 0 : d >= -1e-12; })) return []; }      // signe d'une expression en x : « pour tout x ⩽ 3, x − 3 ⩽ 0 »
        var ex = function (y) { return ateEstNb(y) || typeof y === 'string' && !!E.pieces[y]; };
        if (!ex(f.A) || !ex(f.B)) return null; var ec = function (z) { return E.ev(f.B, z) - E.ev(f.A, z); };
        if (f.s && (x = fctIneg(Object.assign({}, f, { s: false }), B, E)) && fctPoints(f.I).concat([f.I.a, f.I.b, 0, 1, -1, 2, -2, 3, -3].filter(function (z) { return fctDans(z, f.I); })).every(function (z) { return ec(z) > 1e-9; })) return x;      // large et jamais nulle : stricte
        x = fctIneg(Object.assign({}, f, { I: fctOuvert(f.I) }), B, E); return x && [f.I.ga && f.I.a, f.I.gb && f.I.b].every(function (z) { return z === false || (f.s ? ec(z) > 1e-9 : ec(z) >= -1e-9); }) ? x : null;      // vraie à l'intérieur, et vérifiée aux bornes
      case 'img':
        x = un(function (g) { return g.F === f.F && g.a === f.a && fctProche(g.b, f.b); }); if (x) return x;
        return calcul && E.pieces[f.F] && f.a != null && f.b != null && fctProche(E.val(f.F, f.a), f.b) ? [] : null;
      case 'lim':
        if (!f.v || f.a == null) return null;
        x = un(function (g) { return g.a === f.a && (g.c === '' || g.c === f.c) && fctVeq(g.v, f.v) && fctEgal(g.e, f.e, fctPres(f.a, f.c), E); }); if (x) return x;
        if (f.c === '' && isFinite(f.a) && C.pal !== 'cont') { x = ['g', 'd'].map(function (c) { return un(function (g) { return g.a === f.a && g.c === c && fctVeq(g.v, f.v) && fctEgal(g.e, f.e, fctPres(f.a, c), E); }); }); if (x[0] && x[1]) return x[0].concat(x[1]); }
        if (C.pal === 'cont' && f.c === '' && fctChange(f.e, f.a, E)) return null;      // la formule change en ce point : étudier chaque côté
        if (calcul && C.pal === 'limf' && !isFinite(f.a) && ['f', 'g', 'h'].some(function (n) { return (E.pieces[n] || []).some(function (p) { var y = fctPoly(p.e, E, f.a); return fctVoisin(p.I, f.a, '') && (y ? Object.keys(y).length > 1 : p.e[0] !== 'exp') && fctEgal(p.e, f.e, fctPres(f.a), E); }); })) return null;      // la limite de f elle-même se démontre
        return calcul && fctVeq(fctRefLim(f.e, f.a, f.c, E), f.v) ? [] : null;
      case 'nolim': return un(function (g) { return g.F === f.F && g.a === f.a; });
      case 'entre': x = un(function (g) { return g.k === f.k && g.p === f.p && g.q === f.q; }); return x || (calcul && f.k != null && f.p !== f.q && f.k >= f.p && f.k <= f.q ? [] : null);
      case 'app':
        x = un(function (g) { return g.k === f.k && fctInclus(g.I, f.I); }); return x || (calcul && f.k && f.k.charAt(0) === '#' && fctDans(ateVal(f.k), f.I) ? [] : null);
      case 'sol': return un(function (g) { return g.F === f.F && g.k === f.k && (g.n === 'u' && f.n === 'u' ? fctMemeI(g.I, f.I) : f.n === 'a' && fctInclus(g.I, f.I)); });
      case 'rec': return un(function (g) { return g.F === f.F; });
      case 'limu':
        x = un(function (g) { return g.S === f.S && fctMemeReel(g.v, f.v, C); }); if (x) return x;
        if (f.S === 'un1' || f.S === 'un') return un(function (g) { return g.S === (f.S === 'un' ? 'un1' : 'un') && fctMemeReel(g.v, f.v, C); });      // (uₙ₊₁) a la même limite que (uₙ)
        return null;
      case 'eqr': return un(function (g) { return fctMemeReel(g.p, f.p, C) && fctMemeReel(g.q, f.q, C) || fctMemeReel(g.p, f.q, C) && fctMemeReel(g.q, f.p, C); });
      case 'cvx': return un(function (g) { return g.F === f.F && g.k === f.k && fctInclus(f.I, g.I); });
      case 'chg':
        x = un(function (g) { return g.F === f.F && g.a === f.a; }); return x || fctBascule(f.F, f.a, B);
      case 'ext': return un(function (g) { return g.F === f.F && g.k === f.k && g.a === f.a && fctInclus(f.I, g.I) && fctDans(f.a, f.I); });
      case 'tang': return un(function (g) { return g.F === f.F && g.a === f.a && fctEgal(g.e, f.e, [-2.3, -0.7, 1.1, 3.4], E); });
      case 'tpos': return un(function (g) { return g.F === f.F && g.k === f.k && fctInclus(f.I, g.I); });
      case 'infl': case 'asv': return un(function (g) { return g.F === f.F && g.a === f.a; });
      case 'ash': return un(function (g) { return g.F === f.F && g.y === f.y && g.e === f.e; });
      case 'eg':
        x = un(function (g) { return g.F === f.F && fctInclus(f.I, g.I) && fctEgal(g.e, f.e, fctPoints(f.I), E) && fctDefinie(f.e, f.I, E); }); if (x) return x;
        L = fctPoints(f.I); if (calcul && Array.isArray(f.F)) return fctDefinie(f.F, f.I, E) && fctDefinie(f.e, f.I, E) && fctEgal(f.F, f.e, L, E) ? [] : null;      // fonction posée plus haut
        return calcul && E.pieces[f.F] && fctDefinie(f.F, f.I, E) && fctDefinie(f.e, f.I, E) && fctEgal(f.F, f.e, L, E) ? [] : null;
    }
    return null;
  }
  function fctMemeReel(p, q, C) {                  // f(2) et sa valeur : le même réel
    if (p === q) return true; var V = function (r) { var m = /^(\w+)\(#(.+)\)$/.exec(r || ''); return m ? (C.E.pieces[m[1]] ? C.E.val(m[1], parseFloat(m[2])) : null) : ateVal(r); }, a = V(p), b = V(q); return a != null && b != null && fctProche(a, b);
  }
  function fctIneg(f, B, E) {                      // inégalité connue (ou écrite autrement : 0 ⩽ f(x) − x² est x² ⩽ f(x)), sur un intervalle contenu dans le sien
    var P = fctPoints(f.I), na = ateEstNb(f.A) ? ateNombre(f.A.slice(2)) : null, nb = ateEstNb(f.B) ? ateNombre(f.B.slice(2)) : null, L;
    if (na != null && nb != null) return na < nb || na === nb && !f.s ? [] : null;
    if (na != null && (f.B === 'cos' || f.B === 'sin') && (na < -1 || na === -1 && !f.s) || nb != null && (f.A === 'cos' || f.A === 'sin') && (nb > 1 || nb === 1 && !f.s)) return [];
    if (na != null && na <= 0 && Array.isArray(f.B) && f.B[0] === 'exp') return [];
    if (![f.A, f.B].every(function (y) { return typeof y === 'string' && !E.pieces[y] || fctDefinie(y, f.I, E); })) return null;
    if (na != null || nb != null) {                  // f(x) ⩾ 2, donc f(x) > 0
      var plus = B.filter(function (b) { var h = b.f; return h.t === 'le' && h.I && (na != null && JSON.stringify(h.B) === JSON.stringify(f.B) && ateEstNb(h.A) && ateNombre(h.A.slice(2)) > na || nb != null && JSON.stringify(h.A) === JSON.stringify(f.A) && ateEstNb(h.B) && ateNombre(h.B.slice(2)) < nb); });
      for (var u = plus.length - 1; u >= 0; u--) if (fctInclus(f.I, plus[u].f.I)) return [plus[u]]; if (plus.length && fctCouvre(f.I, plus.map(function (b) { return b.f.I; }))) return plus;
    }
    var ecart = P.map(function (x) { return E.ev(f.B, x) - E.ev(f.A, x); });
    L = B.filter(function (b) {
      var g = b.f; if (g.t !== 'le' || !g.I || f.s && !g.s) return false; var k = null, n = 0;
      return P.every(function (x, i) { var d = E.ev(g.B, x) - E.ev(g.A, x); if (!isFinite(d) || !isFinite(ecart[i])) return !isFinite(d) && !isFinite(ecart[i]); if (Math.abs(d) < 1e-9) return Math.abs(ecart[i]) < 1e-8; var r = ecart[i] / d; if (r <= 0) return false; if (k == null) k = r; n++; return Math.abs(r - k) <= 1e-7 * Math.abs(k); }) && n >= 3;
    });
    for (var i = L.length - 1; i >= 0; i--) if (fctInclus(f.I, L[i].f.I)) return [L[i]];
    return L.length && fctCouvre(f.I, L.map(function (b) { return b.f.I; })) ? L : null;
  }
  function fctSigne(F, s, strict, I) { return s > 0 ? { t: 'le', A: 'n:0', B: F, s: strict, I: I } : { t: 'le', A: F, B: 'n:0', s: strict, I: I }; }
  function fctBascule(F, a, B) {                   // F change-t-elle de signe en a, d'après deux signes écrits de part et d'autre ?
    var S = function (g) { return g.t !== 'le' || !g.I ? 0 : g.B === F && ateEstNb(g.A) && ateNombre(g.A.slice(2)) === 0 ? 1 : g.A === F && ateEstNb(g.B) && ateNombre(g.B.slice(2)) === 0 ? -1 : 0; };
    for (var i = 0; i < B.length; i++) for (var j = 0; j < B.length; j++) if (S(B[i].f) && S(B[i].f) === -S(B[j].f) && B[i].f.I.b === a && B[j].f.I.a === a) return [B[i], B[j]];
    return null;
  }

  /* ---- le théorème T donne-t-il le fait f à partir de S (ce qui est écrit au-dessus) ? C.K : ce que l'on sait par ailleurs (énoncé) ---- */
  function fctConclut(T, f, S, C) {
    var E = C.E, tout = C.K.concat(S), J, a, x, y, i, j;
    function su(g, B) { return fctTrouver(g, B || S, C); }
    function tous(l) { var o = []; for (var n = 0; n < l.length; n++) { if (!l[n]) return null; l[n].forEach(function (z) { if (o.indexOf(z) < 0) o.push(z); }); } return o; }
    function liste(t, p) { return S.filter(function (z) { return z.f.t === t && p(z.f); }); }
    function contient(F, I) { return su({ t: 'cont', F: F, o: 'o', I: I }, tout) || su({ t: 'deriv', F: F, n: 1, I: I }, tout) || su({ t: 'nat', F: F, k: 'ops', I: I }, tout); }      // continuité admise aux bornes
    function auxBornes(g, F, I) { var z = su(g(I)); if (z) return z; if (fctMemeI(I, fctOuvert(I))) return null; z = su(g(fctOuvert(I))); return z && contient(F, I) ? z : null; }      // vrai à l'intérieur, et fonction continue aux bornes
    function mono(F, d, s, I) { return auxBornes(function (H) { return { t: 'mono', F: F, d: d, s: s, I: H }; }, F, I); }
    function cont(F, I) { return su({ t: 'cont', F: F, o: 'o', I: I }); }      // continuité ÉCRITE, bornes comprises : c'est le piège des crochets
    if ('I' in f && !f.I) return null;
    switch (T) {
      case 'usu': return f.t === 'cont' && f.o === 'o' ? su({ t: 'nat', F: f.F, k: 'ops', I: f.I }) : null;
      case 'dc': return f.t === 'cont' && f.o === 'o' ? su({ t: 'deriv', F: f.F, n: 1, I: f.I }) : null;
      case 'sgn':
        if (f.t !== 'mono' || !FCT_DERIVEE[f.F]) return null; var D = FCT_DERIVEE[f.F];
        return auxBornes(function (H) { return fctSigne(D, f.d === 'c' ? 1 : -1, f.s, H); }, f.F, f.I);
      case 'lgd': case 'defc':
        var cote = function (c) { return liste('lim', function (g) { return g.e === f.F0 && g.a === f.a0 && g.c === c; }).pop(); };
        f = Object.assign({}, f, { F0: f.t === 'lim' ? f.e : f.F, a0: f.t === 'conta' ? ateVal(f.a) : f.a });
        if (f.t === 'cont') {
          if (T === 'lgd') return null;
          if (f.o === 'n') { x = S.filter(function (z) { return (z.f.t === 'nolim' && fctDans(z.f.a, fctOuvert(f.I)) || z.f.t === 'conta' && z.f.o === 'n' && fctDans(ateVal(z.f.a), fctOuvert(f.I))) && z.f.F === f.F; }).pop(); return x ? [x] : null; }
          x = S.filter(function (z) { return z.f.F === f.F && z.f.o === 'o' && (z.f.t === 'cont' || z.f.t === 'conta' && z.f.a.charAt(0) === '#'); });
          y = x.map(function (z) { if (z.f.t === 'conta') { var v = ateVal(z.f.a); return { a: v, b: v, ga: true, gb: true }; } return { a: z.f.I.a, b: z.f.I.b, ga: z.f.I.ga && z.f.I.a === f.I.a, gb: z.f.I.gb && z.f.I.b === f.I.b }; });
          if (!fctCouvre(f.I, y)) return null; return x.filter(function (z, n) { return !fctCouvre(f.I, y.filter(function (_, m) { return m !== n; })); });
        }
        if (T === 'defc' && f.t === 'conta' && f.o === 'o' && (x = su({ t: 'conta', F: f.F, o: 'o', a: f.a })) && x.every(function (z) { return z.f.t !== 'conta'; })) return x;      // continue sur I, donc en chaque point de I
        if (f.a0 == null) return null; var g1 = cote('g'), d1 = cote('d'), tt = cote(''), im = liste('img', function (g) { return g.F === f.F0 && g.a === f.a0; }).pop();
        if (T === 'lgd' && f.t === 'lim') return f.c === '' && g1 && d1 && fctVeq(g1.f.v, f.v) && fctVeq(d1.f.v, f.v) ? [g1, d1] : null;
        if (f.t === 'nolim' || f.t === 'conta' && f.o === 'n') {
          x = f.t === 'conta' && T === 'defc' && liste('nolim', function (g) { return g.F === f.F && g.a === f.a0; }).pop(); if (x) return [x];
          if (g1 && d1 && !fctVeq(g1.f.v, { n: d1.f.v.n, s: 0 })) return [g1, d1]; if (f.t === 'nolim' || T === 'lgd') return null;
          y = [g1, d1, tt].filter(function (z) { return z && im && !fctVeq(z.f.v, { n: im.f.b, s: 0 }); })[0]; return y ? [y, im] : null;
        }
        if (T === 'lgd' || f.t !== 'conta' || !im) return null; y = function (z) { return z && fctVeq(z.f.v, { n: im.f.b, s: 0 }); };
        return y(tt) ? [tt, im] : y(g1) && y(d1) ? [g1, d1, im] : null;
      case 'tvi': case 'cor': case 'xt':
        if (f.t !== 'sol' || f.k == null) return null; if (T === 'tvi' && f.n === 'u') return null;
        var V = []; S.forEach(function (z) { var g = z.f; if (g.t === 'img' && g.F === f.F) V.push({ p: g.a, v: g.b, plein: true, z: z }); if (T === 'xt' && g.t === 'lim' && g.e === f.F && g.v) V.push({ p: g.a, v: g.v.n, c: g.c, z: z }); });
        for (i = V.length - 1; i >= 0; i--) for (j = V.length - 1; j >= 0; j--) {
          var P = V[i], Q = V[j]; if (!(P.p < Q.p) || P.c === 'g' || Q.c === 'd') continue;
          var lo = Math.min(P.v, Q.v), hi = Math.max(P.v, Q.v), strict = f.k > lo && f.k < hi; if (!strict && !(P.plein && f.k === P.v || Q.plein && f.k === Q.v)) continue;
          J = { a: P.p, b: Q.p, ga: !!P.plein, gb: !!Q.plein }; if (!fctInclus(strict ? fctOuvert(J) : J, f.I) || f.n === 'u' && (f.I.a !== J.a || f.I.b !== J.b)) continue;
          var place = S.filter(function (z) { return z.f.t === 'entre' && z.f.k === f.k && z.f.p === lo && z.f.q === hi || z.f.t === 'app' && ateVal(z.f.k) === f.k && z.f.I && z.f.I.a === lo && z.f.I.b === hi; }).pop();
          x = tous([cont(f.F, J), place ? [place] : null, [P.z, Q.z], T === 'tvi' ? [] : mono(f.F, 'c', true, f.n === 'u' ? f.I : J) || mono(f.F, 'd', true, f.n === 'u' ? f.I : J)]); if (x) return x;
        }
        return null;
      case 'p3':
        if (f.t !== 'limu' || f.S === 'un') return null; var nom = /^(\w+)\(un\)$/.exec(f.S), r = nom ? null : liste('rec', function () { return true; }).pop(), G = nom ? nom[1] : r && r.f.F; if (!G) return null;
        return S.map(function (z) {
          if (z.f.t !== 'limu' || z.f.S !== 'un' || /\(/.test(z.f.v)) return null; var c = su({ t: 'conta', F: G, o: 'o', a: z.f.v }); if (!c) return null;
          var im2 = z.f.v === 'l' ? null : liste('img', function (g) { return g.F === G && g.a === ateVal(z.f.v); }).pop(), ok = fctMemeReel(f.v, G + '(' + z.f.v + ')', C) || im2 && fctProche(im2.f.b, ateVal(f.v));
          return ok ? tous([[z], c, r ? [r] : [], im2 && !fctMemeReel(f.v, G + '(' + z.f.v + ')', { E: { pieces: {} } }) ? [im2] : []]) : null;
        }).filter(Boolean).pop() || null;
      case 'unic':
        if (f.t !== 'eqr') return null; var Lu = liste('limu', function () { return true; }), rc = liste('rec', function () { return true; });
        for (i = 0; i < Lu.length; i++) for (j = 0; j < Lu.length; j++) if (i !== j && fctMemeReel(Lu[i].f.v, f.p, C) && fctMemeReel(Lu[j].f.v, f.q, C)) {
          a = Lu[i].f.S; y = Lu[j].f.S; var base = function (s) { return s === 'un' || s === 'un1'; }; if (a === y || base(a) && base(y)) return [Lu[i], Lu[j]];
          x = rc.filter(function (z) { return base(a) && y === z.f.F + '(un)' || base(y) && a === z.f.F + '(un)'; })[0]; if (x) return [Lu[i], Lu[j], x];
        }
        return null;
      case 'ops': if (f.t !== 'lim' || !f.v) return null; x = fctOps(f, S, C); return x.v && fctVeq(x.v, f.v) && x.sert.length ? x.sert : null;
      case 'compo':
        if (f.t !== 'lim' || !f.v || f.a == null) return null; var arbres = fctArbres(f.e, S, C, f.a, f.c), L = S.filter(function (z) { return z.f.t === 'lim' && z.f.v; });
        for (i = 0; i < L.length; i++) { var gi = L[i].f; if (gi.a !== f.a || gi.c !== '' && gi.c !== f.c || ateEstNb(gi.e)) continue;
          for (j = 0; j < L.length; j++) { var he = L[j].f; if (he.a !== gi.v.n || !(he.c === '' || he.deux && fctVeq(fctRefLim(he.e, he.a, '', E), he.v) || he.c === 'd' && gi.v.s > 0 || he.c === 'g' && gi.v.s < 0) || !fctVeq(he.v, f.v) || i === j || he.e === 'x' || he.e === 'X') continue;
            for (var n = 0; n < arbres.length; n++) { var ptsC = fctPres(f.a, f.c), nC = 0; if (ptsC.every(function (z) { var u = E.ev(arbres[n].e, z), w = E.ev(he.e, E.ev(gi.e, z)); if (!isFinite(u) && !isFinite(w)) return true; nC++; return fctPareil(u, w); }) && nC >= 3) return tous([[L[i], L[j]], arbres[n].sert]); } } }
        return null;
      case 'comp': case 'gend':
        if (f.t !== 'lim' || !f.v || f.a == null) return null; var fini = isFinite(f.v.n); if (fini !== (T === 'gend')) return null;
        var bornes = function (s) {                 // s = −1 : une fonction plus petite que e qui a la limite f.v ; +1 : une plus grande
          var cste = fini ? [{ f: { t: 'lim', e: 'n:' + String(f.v.n).replace('.', ','), a: f.a, c: f.c, v: { n: f.v.n, s: 0 } }, cste: 1 }] : [], SC = cste.concat(S);
          for (var m = SC.length - 1; m >= 0; m--) { var g = SC[m].f; if (g.t !== 'lim' || !g.v || g.a !== f.a || g.c !== '' && g.c !== f.c || !fctVeq(g.v, f.v)) continue;
            if (fctEgal(g.e, f.e, fctPres(f.a, f.c), E)) continue; var W = f.a === Infinity ? [{ a: 0, b: f.a }] : f.a === -Infinity ? [{ a: f.a, b: 0 }] : (f.c === 'd' ? [] : [{ a: f.a - 1, b: f.a }]).concat(f.c === 'g' ? [] : [{ a: f.a, b: f.a + 1 }]);
            var us = tous([SC[m].cste ? [] : [SC[m]]].concat(W.map(function (w) { return S.reduceRight(function (o, z) { if (o || z.f.t !== 'le' || !z.f.I) return o; var K = z.f.I, bord = w.b === f.a ? K.a < f.a && K.b >= f.a : K.b > f.a && K.a <= f.a; if (!bord) return null;
              var In = { a: Math.max(w.a, K.a), b: Math.min(w.b, K.b), ga: false, gb: false }; return In.a < In.b ? fctIneg({ t: 'le', A: s < 0 ? g.e : f.e, B: s < 0 ? f.e : g.e, s: false, I: In }, [z], E) : null; }, null); }))); if (us) return us; }
          return null;
        };
        if (T === 'comp') return bornes(f.v.n > 0 ? -1 : 1); return tous([bornes(-1), bornes(1)]);
      case 'cc':
        if (f.t !== 'lim' || !f.v) return null; var modele = []; for (i = 1; i < 7; i++) { if (f.a === Infinity) modele.push([['sur', ['exp', i]], Infinity]); if (f.a === -Infinity) modele.push([['fois', ['exp', i]], 0]); }
        for (i = 0; i < modele.length; i++) { var po = modele[i][0][1][1], di = modele[i][0][0] === 'sur'; if (fctVeq({ n: modele[i][1], s: modele[i][1] === 0 ? (po % 2 ? -1 : 1) : 0 }, f.v) && fctArbres(f.e, S, C, f.a, f.c).some(function (A) { return fctPres(f.a).every(function (z) { return fctPareil(E.ev(A.e, z), di ? Math.exp(z) / Math.pow(z, po) : Math.exp(z) * Math.pow(z, po)); }); })) return []; }
        return f.a === 0 && fctVeq({ n: 1, s: 0 }, f.v) && fctArbres(f.e, S, C, f.a, f.c).some(function (A) { return fctPres(0, f.c).every(function (z) { return fctProche(E.ev(A.e, z), (Math.exp(z) - 1) / z) || Math.abs(E.ev(A.e, z) - (Math.exp(z) - 1) / z) < 1e-9; }); }) ? [] : null;
      case 'asy':
        if (f.t === 'lim') { x = f.v && liste('ash', function (g) { return g.F === f.e && fctVeq({ n: g.y, s: 0 }, f.v) && f.a === (g.e === '+inf' ? Infinity : -Infinity); }).pop(); return x ? [x] : null; }
        if (f.t === 'ash') { x = liste('lim', function (g) { return fctEgal(g.e, f.F, fctPres(f.e === '+inf' ? Infinity : -Infinity), E) && g.a === (f.e === '+inf' ? Infinity : -Infinity) && g.v && fctProche(g.v.n, f.y); }).pop(); return x ? [x] : null; }
        if (f.t === 'asv') { x = liste('lim', function (g) { return g.a === f.a && g.v && !isFinite(g.v.n) && fctEgal(g.e, f.F, fctPres(f.a, g.c), E); }).pop(); return x ? [x] : null; }
        return null;
      case 'vari':
        if (f.t === 'ext') { if (!fctDans(f.a, f.I)) return null; a = f.k === 'm' ? 'd' : 'c'; x = [];
          if (f.I.a < f.a) x.push(mono(f.F, a, false, { a: f.I.a, b: f.a, ga: f.I.ga, gb: true })); if (f.I.b > f.a) x.push(mono(f.F, a === 'd' ? 'c' : 'd', false, { a: f.a, b: f.I.b, ga: true, gb: f.I.gb })); return tous(x); }
        return fctMinore(f, S, C, function (F, p, s, I) { var l = []; if (I.a < p) l.push(mono(F, s > 0 ? 'd' : 'c', false, { a: I.a, b: p, ga: I.ga, gb: true })); if (I.b > p) l.push(mono(F, s > 0 ? 'c' : 'd', false, { a: p, b: I.b, ga: true, gb: I.gb })); return tous(l); });
      case 'dext': return fctMinore(f, S, C, function (F, p, s, I) { x = liste('ext', function (g) { return g.F === F && g.a === p && g.k === (s > 0 ? 'm' : 'M') && fctInclus(I, g.I); }).pop(); return x ? [x] : null; });
      case 'cvd':
        var formes = function (F, k, I) { var F1 = FCT_DERIVEE[F], F2 = FCT_DERIVEE[F1], s = k === 'x' ? 1 : -1; return [{ t: 'cvx', F: F, k: k, I: I }].concat(F1 ? [{ t: 'mono', F: F1, d: s > 0 ? 'c' : 'd', s: false, I: I }] : [], F2 ? [fctSigne(F2, s, false, I)] : [], [{ t: 'tpos', F: F, k: s > 0 ? 'ht' : 'bt', I: I }]); };
        if (!f.I) return null;
        for (var F in { f: 1, g: 1 }) for (i = 0; i < 2; i++) { var fo = formes(F, i ? 'v' : 'x', f.I), but = fo.map(function (z) { return !!fctTrouver(f, [{ f: z }], C); }), nn = but.indexOf(true); if (nn < 0) continue; var tard = null, rg = function (l) { return Math.max.apply(null, l.map(function (z) { return z.k; }).concat(-1)); };
          for (j = 0; j < fo.length; j++) if (j !== nn) { x = su(fo[j]) || !fctMemeI(f.I, fctOuvert(f.I)) && contient(F, f.I) && su(formes(F, i ? 'v' : 'x', fctOuvert(f.I))[j]); if (x && (!tard || rg(x) > rg(tard))) tard = x; } if (tard) return tard; }      // l'hypothèse écrite en dernier
        if (f.t === 'le' && !f.s) for (i = S.length - 1; i >= 0; i--) { var tg = S[i].f; if (tg.t !== 'tang') continue; var est = function (y) { return y === tg.F || Array.isArray(y) && !!E.pieces[tg.F] && fctDefinie(y, f.I, E) && fctEgal(y, tg.F, fctPoints(f.I), E); }, sens = est(f.B) && fctEgal(f.A, tg.e, fctPoints(f.I), E) ? 1 : est(f.A) && fctEgal(f.B, tg.e, fctPoints(f.I), E) ? -1 : 0; if (!sens) continue;
          x = S.filter(function (z) { return z.f.I && z.f.F === tg.F && (z.f.t === 'cvx' && z.f.k === (sens > 0 ? 'x' : 'v') || z.f.t === 'tpos' && z.f.k === (sens > 0 ? 'ht' : 'bt')) && fctInclus(f.I, z.f.I) && fctDans(tg.a, z.f.I); }).pop(); if (x) return [S[i], x]; }
        return null;
      case 'usc':
        if (f.t !== 'cvx') return null; var trouve = null; [['x', ['puis', ['x', 'n:2']], -Infinity, Infinity], ['x', ['exp', ['x']], -Infinity, Infinity], ['v', ['rac', ['x']], 0, Infinity], ['x', ['sur', ['n:1', 'x']], 0, Infinity], ['v', ['sur', ['n:1', 'x']], -Infinity, 0]].forEach(function (m) {
          if (!trouve && m[0] === f.k && fctInclus(f.I, { a: m[2], b: m[3], ga: m[1][0] === 'rac', gb: false }) ) trouve = liste('eg', function (g) { return g.F === f.F && g.I && fctInclus(f.I, g.I) && fctEgal(g.e, m[1], fctPoints(f.I), E); }).pop(); }); return trouve ? [trouve] : null;
      case 'dcv':
        if (f.t === 'tpos' && (f.k === 'bc' || f.k === 'hc')) return su({ t: 'cvx', F: f.F, k: f.k === 'bc' ? 'x' : 'v', I: f.I }); return f.t === 'cvx' ? su({ t: 'tpos', F: f.F, k: f.k === 'x' ? 'bc' : 'hc', I: f.I }) : null;
      case 'pti':
        if (f.t !== 'infl') return null; var Fs = FCT_DERIVEE[FCT_DERIVEE[f.F]]; x = liste('chg', function (g) { return g.F === Fs && g.a === f.a; }); if (x.length) return [x.pop()];
        x = liste('cvx', function (g) { return g.F === f.F && g.I && g.I.b === f.a; }); y = liste('cvx', function (g) { return g.F === f.F && g.I && g.I.a === f.a; });
        for (i = 0; i < x.length; i++) for (j = 0; j < y.length; j++) if (x[i].f.k !== y[j].f.k) return [x[i], y[j]]; return Fs ? su({ t: 'chg', F: Fs, a: f.a }) : null;
      case 'tan':
        if (f.t !== 'tang' || f.a == null) return null; x = liste('img', function (g) { return g.F === f.F && g.a === f.a; }).pop(); y = liste('img', function (g) { return g.F === FCT_DERIVEE[f.F] && g.a === f.a; }).pop();
        return x && y && [-2.3, -0.7, 1.1, 3.4].every(function (z) { return fctProche(E.ev(f.e, z), y.f.b * (z - f.a) + x.f.b); }) ? [x, y] : null;
    }
    return null;
  }
  /* « m ⩽ F(x) sur I » (ou F(x) ⩽ m) à partir d'une image de F ; prouve(F, p, sens, I) : F est la plus petite (sens 1) ou la plus grande en p, sur I */
  function fctMinore(f, S, C, prouve) {
    if (f.t !== 'le') return null; var nomme = function (y) { if (!Array.isArray(y)) return y; for (var n in { f: 1, g: 1 }) if (C.E.pieces[n] && fctDefinie(y, f.I, C.E) && fctEgal(y, n, fctPoints(f.I), C.E)) return n; return y; };      // l'expression à la place de f(x)
    f = Object.assign({}, f, { A: nomme(f.A), B: nomme(f.B) }); var s = ateEstNb(f.A) && FCT_NOMS[f.B] ? 1 : ateEstNb(f.B) && FCT_NOMS[f.A] ? -1 : 0; if (!s) return null; var F = s > 0 ? f.B : f.A, c = ateNombre((s > 0 ? f.A : f.B).slice(2));
    for (var i = S.length - 1; i >= 0; i--) { var g = S[i].f; if (g.t !== 'img' || g.F !== F || s * (g.b - c) < 0 || f.s && g.b === c) continue; var l = prouve(F, g.a, s, f.I); if (l && l.length) return [S[i]].concat(l); }
    return null;
  }
  /* les écritures d'une expression : elle-même, la formule donnée par l'énoncé, celles écrites au-dessus (« pour tout x, f(x) = … ») */
  function fctVoisin(I, a, c) {                    // I contient-il tous les x assez proches de a (du côté c) ?
    return !!I && (!isFinite(a) ? (a > 0 ? I.b === a : I.a === a) : (c === 'd' || I.a < a && I.b >= a) && (c === 'g' || I.b > a && I.a <= a) && (c !== '' || I.a < a && I.b > a));
  }
  function fctArbres(e, S, C, a, c) {
    var o = [{ e: e, sert: [] }]; if (typeof e === 'string' && FCT_NOMS[e]) { S.forEach(function (z) { if (z.f.t === 'eg' && z.f.F === e && fctVoisin(z.f.I, a, c)) o.push({ e: z.f.e, sert: [z] }); }); (C.E.pieces[e] || []).forEach(function (p) { if (fctVoisin(p.I, a, c)) o.push({ e: p.e, sert: [] }); }); }
    return o;
  }
  function fctOps(f, S, C) {                       // limite par opérations, à partir des limites ÉCRITES → { v, sert } ou { fi } ou { zero } ou { manque }
    var E = C.E, pts = fctPres(f.a, f.c);
    function lu(e) { for (var i = S.length - 1; i >= 0; i--) { var g = S[i].f; if (g.t === 'lim' && g.v && g.a === f.a && (g.c === '' || g.c === f.c) && fctEgal(g.e, e, pts, E)) return { v: g.v, sert: [S[i]] }; } return null; }
    function calc(e, haut, fond) {
      fond = fond || 0; if (fond > 12) return { manque: e };
      if (ateEstNb(e)) return { v: { n: ateNombre(e.slice(2)), s: 0 }, sert: [] }; if (!/"(x|X|cos|sin|[fgh][12]?)"/.test(JSON.stringify(e))) return { v: { n: E.ev(e, 0), s: 0 }, sert: [] }; var x = haut ? null : lu(e); if (x) return x;
      if (typeof e === 'string') { var A = fctArbres(e, S, C, f.a, f.c).slice(1), mieux = null; A.forEach(function (t) { var r = calc(t.e, true, fond + 1); if (r.v) r = { v: r.v, sert: r.sert.concat(t.sert) }; if (!mieux || !mieux.v && (r.v || r.fi && !mieux.fi) || r.v && mieux.v && r.sert.length >= mieux.sert.length) mieux = r; });      /* l'écriture qui se sert du plus de limites déjà écrites */ return mieux || { manque: e }; }
      if (e[0] === 'exp' || e[0] === 'rac') return { manque: e };
      var a = calc(e[1][0], false, fond + 1), b = calc(e[1][1], false, fond + 1); if (!a.v) return a; if (!b.v) return b; var r = fctOperer(e[0], a.v, b.v); if (!r.v) return r; if (e[0] === 'puis' && r.v.n === 0 && !r.v.s && b.v.n % 2 === 0 && pts.every(function (z) { return E.ev(e[1][0], z) !== 0; })) r.v.s = 1;      /* un carré non nul est positif */ return { v: r.v, sert: a.sert.concat(b.sert.filter(function (z) { return a.sert.indexOf(z) < 0; })) };
    }
    function voisine(e) {                            // lim (f(x) − 2) = 0, donc lim f(x) = 2 ; lim 3/x = 0, donc lim −3/x = 0
      for (var i = S.length - 1; i >= 0; i--) { var g = S[i].f, d = null, m = null; if (g.t !== 'lim' || !g.v || g.a !== f.a || g.c !== '' && g.c !== f.c || fctEgal(g.e, e, pts, E)) continue;
        if (pts.every(function (z) { var p = E.ev(e, z), q = E.ev(g.e, z), u = p - q, w = p / q; if (!isFinite(p) || !isFinite(q)) return false; if (d == null) { d = u; m = w; } if (!fctProche(d, u) || Math.abs(d) < 1e-9 * (1 + Math.abs(p))) d = NaN; if (!isFinite(w) || !fctProche(m, w)) m = NaN; return isFinite(d) || isFinite(m); })) return { v: isFinite(m) ? { n: g.v.n * m || 0, s: g.v.n === 0 ? g.v.s * (m > 0 ? 1 : -1) || 0 : 0 } : { n: Math.abs(g.v.n + d) < 1e-9 ? 0 : g.v.n + d, s: 0 }, sert: [S[i]] };
      }
      return null;
    }
    var R = calc(f.e, true); return R.v ? R : voisine(f.e) || R;
  }
  function fctOperer(op, x, y) {
    var inf = function (z) { return !isFinite(z.n); }, sg = function (z) { return z.n > 0 ? 1 : z.n < 0 ? -1 : z.s; }, r;
    if (op === 'moins') { y = { n: -y.n || 0, s: -y.s || 0 }; op = 'plus'; }
    if (op === 'plus') { if (inf(x) && inf(y) && x.n !== y.n) return { fi: '\\(+\\infty-\\infty\\)' }; r = x.n + y.n; if (Math.abs(r) < 1e-12) r = 0; return { v: { n: r, s: r === 0 && x.n === 0 ? (x.s === y.s ? x.s : 0) : 0 } }; }
    if (op === 'fois') { if (inf(x) && y.n === 0 || inf(y) && x.n === 0) return { fi: '\\(0\\times\\infty\\)' }; r = x.n * y.n || 0; return { v: { n: r, s: r === 0 ? sg(x) * sg(y) || 0 : 0 } }; }
    if (op === 'sur') {
      if (inf(x) && inf(y)) return { fi: '\\(\\dfrac{\\infty}{\\infty}\\)' }; if (inf(y)) return { v: { n: 0, s: sg(x) * sg(y) || 0 } };
      if (y.n === 0) { if (x.n === 0) return { fi: '\\(\\dfrac{0}{0}\\)' }; return y.s ? { v: { n: sg(x) * y.s * Infinity, s: 0 } } : { zero: 1 }; }
      r = x.n / y.n || 0; return { v: { n: r, s: r === 0 ? sg(x) * sg(y) || 0 : 0 } };
    }
    if (op === 'puis') { if (y.n !== Math.round(y.n) || y.n < 1) return { manque: 1 }; r = Math.pow(x.n, y.n); return { v: { n: r, s: r === 0 ? (y.n % 2 ? x.s : x.s ? 1 : 0) : 0 } }; }
    return { manque: 1 };
  }

  /* ---- phrases : un bloc écrit comme sur une copie (HTML) ; cadre : le résultat demandé, encadré ---- */
  function fctMot(m, k) { var r = '…'; (FCT.menus[m] || []).forEach(function (o) { if (o[0] === k) r = o[1]; }); return r; }
  function fctPhrase(b, cadre, C) {
    var v = b[1] || [], T = function (k) { return fctTex(v[k]); }, F = function (k) { return '\\(' + fctTex(v[k], 0, true) + '\\)'; }, M = function (t) { return cadre ? '\\(\\boxed{' + t + '}\\)' : '\\(' + t + '\\)'; }, X = function (t) { return cadre ? '\\(\\boxed{\\text{' + t + '}}\\)' : t; };
    var sur = function (k) { return ' sur \\(' + T(k) + '\\)'; }, pt = function (k) { return 'pour tout \\(x\\in' + T(k) + '\\), '; }, R = { lt: '\\lt ', le: '\\leqslant ', gt: '\\gt ', ge: '\\geqslant ' }, w = function (k) { return JSON.stringify(v[k] == null ? '' : v[k]).indexOf('"X"') >= 0 ? 'X' : 'x'; };
    var lim = function (c) { var e = Array.isArray(v[0]) && (v[0][0] === 'plus' || v[0][0] === 'moins' || T(0).charAt(0) === '-') ? '\\left(' + T(0) + '\\right)' : T(0), a = T(1), z = w(0); return M((c ? '\\lim\\limits_{\\begin{smallmatrix}' + z + '\\to ' + a + '\\\\' + z + c + a + '\\end{smallmatrix}}' : '\\lim\\limits_{' + z + '\\to ' + a + '}') + e + '=' + T(2)); };
    switch (b[0]) {
      case 'sait': return 'Je sais que'; case 'donc': return 'Donc, d’après ' + (FCT.theoremes[v[0]] || ['…'])[0];
      case 'pose': return 'On pose, ' + pt(0) + M(T(1) + '=' + T(2));
      case 'nat': return 'sur \\(' + T(2) + '\\), ' + F(0) + ' est ' + fctMot('nat', v[1]);
      case 'cont': return F(0) + ' ' + X(fctMot('est', v[1])) + sur(2);
      case 'conta': return F(0) + ' ' + X(fctMot('est', v[1])) + ' en \\(' + T(2) + '\\)';
      case 'deriv': return F(0) + ' est dérivable' + sur(1); case 'deriv2': return F(0) + ' est ' + fctMot('der', v[1]) + sur(2);
      case 'le': return pt(0) + M(T(1) + (R[v[2]] || '\\ldots ') + T(3));
      case 'enc': var s = v[4] === 'ge' ? R.ge : R.le; return pt(0) + M(T(1) + s + T(2) + s + T(3));
      case 'monos': case 'mono': return F(0) + ' est ' + X(fctMot(b[0], v[1])) + sur(2);
      case 'img': return M(fctTex(v[0], 0, true) + '(' + T(1) + ')=' + T(2));
      case 'lim': return lim(''); case 'limc': return lim(v[3] === 'd' ? '\\gt ' : '\\lt ');
      case 'nolim': return F(0) + ' ' + X('n’a pas de limite') + ' en \\(' + T(1) + '\\)';
      case 'entre': return '\\(' + T(0) + '\\) est compris entre \\(' + T(1) + '\\) et \\(' + T(2) + '\\)';
      case 'app': return M(T(0) + '\\in' + T(1));
      case 'sol': return 'l’équation \\(' + T(0) + '=' + T(1) + '\\) admet ' + X(fctMot('nb', v[2])) + ' dans \\(' + T(3) + '\\)';
      case 'rec': return 'pour tout \\(n\\in\\mathbb{N}\\), \\(u_{n+1}=' + fctTex(v[0], 0, true) + '(u_n)\\)';
      case 'limu': return M('\\lim\\limits_{n\\to+\\infty}' + T(0) + '=' + T(1));
      case 'eqr': return M(T(0) + '=' + T(1));
      case 'cvx': return F(0) + ' est ' + X(fctMot('cvx', v[1])) + sur(2);
      case 'chg': return F(0) + ' s’annule en changeant de signe en \\(' + T(1) + '\\)';
      case 'ext': return 'sur \\(' + T(0) + '\\), ' + F(1) + ' admet un ' + (cadre ? '\\(\\boxed{\\text{' + fctMot('ext', v[2]) + ' en }' + T(3) + '}\\)' : fctMot('ext', v[2]) + ' en \\(' + T(3) + '\\)');
      case 'tang': return 'la tangente à la courbe de ' + F(0) + ' au point d’abscisse \\(' + T(1) + '\\) a pour équation ' + M('y=' + T(2));
      case 'tpos': return 'sur \\(' + T(2) + '\\), la courbe de ' + F(0) + ' est ' + X(fctMot('pos', v[1]));
      case 'infl': return 'le point d’abscisse \\(' + T(1) + '\\) de la courbe de ' + F(0) + ' est ' + X('un point d’inflexion');
      case 'ash': return 'la droite d’équation ' + M('y=' + T(1)) + ' est asymptote à la courbe de ' + F(0) + ' en \\(' + T(2) + '\\)';
      case 'asv': return 'la droite d’équation ' + M('x=' + T(1)) + ' est asymptote à la courbe de ' + F(0);
      case 'eg': return pt(0) + M(T(1) + '=' + T(2));
    }
    return '';
  }
  function fctPropre(b, q) {                       // réponse reçue d'ailleurs (rapport d'un quiz noté) : ne garde que ce que la palette sait écrire
    var P = fctPal(q), a = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); }; if (!P || !Array.isArray(b) || typeof b[0] !== 'string' || !a(P.blocs, b[0])) return null; var v = Array.isArray(b[1]) ? b[1] : [];
    return [b[0], P.blocs[b[0]].p.map(function (p, k) { var x = v[k]; if (p.m) return P.menus[p.m].some(function (o) { return o[0] === x; }) ? x : null; if (Array.isArray(x)) return fctPropre(x, q); if (typeof x !== 'string') return null;
      if (x.slice(0, 2) === 'i:') return p === 'i' && fctI(x) ? x.slice(0, 60) : null; return a(P.atomes, x) || ateEstNb(x) && x.length < 40 && ateNombre(x.slice(2)) != null ? x : null; }), (Array.isArray(b[2]) ? b[2] : []).slice(0, 40).map(function (x) { return fctPropre(x, q); }).filter(Boolean)];
  }

  /* ---- jugement ---- */
  function fctJuger(q, rep) {
    var C = { E: fctEnv(q), pal: q.palette, K: [] }, K = C.K, S = [], rang = -1, trou = -1, creux = -1, blocs = [], but = [], erreur = null, justes = 0, P = fctPal(q);
    var ou = Object.keys(q.def || {}).reduce(function (o, n) { return o.concat((C.E.pieces[n] || []).map(function (p) { return p.I; })); }, []); if (!ou.length) (q.donnees || []).forEach(function (b) { fctFaits(b).forEach(function (f) { if (f.I) ou.push(f.I); }); });
    function faits(b) {                              // « lim quand x → 0 » d'une fonction définie sur ]0 ; +∞[ : c'est la limite à droite
      return fctFaits(b).map(function (f) { if (f.t === 'lim' && f.c === '' && isFinite(f.a) && f.a != null && ou.length && JSON.stringify(f.e).indexOf('"X"') < 0) { if (ou.every(function (I) { return I.a >= f.a; })) { f.c = 'd'; f.deux = 1; } else if (ou.every(function (I) { return I.b <= f.a; })) { f.c = 'g'; f.deux = 1; } } return f; });
    }
    (q.donnees || []).forEach(function (b) { faits(b).forEach(function (f) { K.push({ f: f, k: -1 }); }); }); fctNature(C.E).forEach(function (x) { K.push(x); });
    (q.but || []).forEach(function (b) { but = but.concat(faits(b)); });
    if (!rep || !rep.length) return { vide: true };
    function plein(b) { var D = P.blocs[b[0]] || FCT.blocs[b[0]]; return D.p.every(function (p, i) { var x = (b[1] || [])[i]; return p.m === 'sens' || p.m === 'cote' || x != null && (Array.isArray(x) ? plein(x) : !ateEstNb(x) || ateNombre(x.slice(2)) != null); }); }
    /* « On pose, pour tout x ∈ I, g(x) = x² » : ensuite g(x) vaut x² dans les expressions des blocs qui SUIVENT */
    var noms = {}, quand = {}, alias = {}, dom = {}, connus = [q.donnees, q.but].reduce(function (o, l) { (l || []).forEach(function (b) { lettres(b, o); }); return o; }, {});
    ['f', 'g', 'h'].forEach(function (a) { if (connus[a] || (q.def || {})[a] || (q.lettres || '').indexOf(a) >= 0 || new RegExp('\\b' + a + '(?=[\'(]|\\\\\\))').test(q.enonce || '')) noms[a] = 1; });
    function lettres(x, o) { if (typeof x === 'string') { if (FCT_NOMS[x]) o[x.charAt(0)] = 1; } else if (Array.isArray(x)) { var d = (FCT.blocs[x[0]] || { p: [] }).p; (x[1] || []).forEach(function (y, k) { if (d[k] && !d[k].m) lettres(y, o); }); (x[2] || []).forEach(function (y) { lettres(y, o); }); } return o; }
    function mis(x, D) { if (Array.isArray(x)) { var d = FCT.blocs[x[0]]; return [x[0], (x[1] || []).map(function (y, k) { return mis(y, d.p[k]); })].concat(x.length > 2 ? [(x[2] || []).map(function (y) { return mis(y); })] : []); } return typeof x === 'string' && (D === 'E' || D === 'P') && Object.prototype.hasOwnProperty.call(alias, x) ? alias[x] : x; }
    rep = rep.map(function (b, i) {
      if (b[0] !== 'pose' || !plein(b)) { var M = mis(b); (b[2] || []).forEach(function (y, k) { M[2][k].poses = Object.keys(lettres(y, {})).filter(function (z) { return dom[z]; }); }); return M; }
      var a = b[1][1], l = lettres(b[1][2], {}), n = '\\(' + a + '\\)', R = ['pose', b[1], []]; R.sert = rep.slice(i + 1).some(function (c) { return lettres(c, {})[a]; });
      if (noms[a]) R.non = n + ' désigne déjà une fonction' + (noms.f && noms.g && noms.h ? '.' : ' : choisis une autre lettre.'); else if (l[a]) R.non = n + ' ne peut pas être définie avec elle-même.';
      else for (var y in l) if (!noms[y]) R.non = 'La fonction \\(' + y + '\\) n’est pas encore définie.';
      if (!R.non && !(l = fctI(b[1][0]))) R.non = 'Cet intervalle n’a pas de sens : vérifie ses bornes.'; else if (!R.non && !fctDefinie(mis(b[1][2], 'E'), l, C.E)) R.non = 'Cette expression n’est pas définie sur tout cet intervalle.';
      if (!R.non) { alias[a] = mis(b[1][2], 'E'); noms[a] = 1; quand[a] = i; dom[a] = l; dom[a].x = b[1][0]; } return R;
    });
    rep.forEach(function (b) {
      var B = { k: ++rang, b: b, e: [] }; blocs.push(B); if (trou < 0 && !plein(b)) trou = B.k; if (creux < 0 && b[0] !== 'pose' && !(b[2] || []).length) creux = B.k;
      (b[2] || []).forEach(function (x) { var e = { k: ++rang, b: x, f: faits(x) }; B.e.push(e); if (trou < 0 && !plein(x)) trou = e.k; });
    });
    var total = rang + 1; if (trou >= 0) return { trou: trou, total: total }; if (creux >= 0) return { creux: creux, total: total };
    var attendus = [], poses = {}; (q.solution || []).forEach(function (b) { if (b[0] === 'pose') poses[b[1][1]] = b[1][2]; (b[2] || []).forEach(function (x) { var garde = alias; alias = poses; x = mis(x); alias = garde; faits(x).forEach(function (f) { attendus.push({ f: f, k: -1 }); }); }); });
    function faux(k, msg) { erreur = { k: k, msg: msg }; }
    function sansNom(x, i) { var l = lettres(x, {}); for (var a in l) if (!noms[a] || quand[a] > i) return 'La fonction \\(' + a + '\\) n’est ' + (noms[a] ? 'pas encore définie.' : 'définie nulle part.');
      var h = (x.poses || []).filter(function (a) { return faits(x).some(function (f) { return f.t === 'lim' && f.a != null ? !fctVoisin(dom[a], f.a, f.c) : f.I ? !fctInclus(f.I, dom[a]) : false; }); })[0]; return h ? 'La fonction \\(' + h + '\\) n’est posée que sur \\(' + fctTexI(dom[h].x) + '\\) : vérifie l’intervalle.' : ''; }
    function vide(f) { return f.t === 'nul' || 'I' in f && !f.I || f.t === 'lim' && (!f.v || f.a == null) || f.t === 'entre' && !(f.p < f.q); }
    for (var i = 0; i < blocs.length && !erreur; i++) {
      var B = blocs[i], j, e, src;
      if (B.b[0] === 'pose') { if (B.b.non) faux(B.k, B.b.non); else justes++; }
      else if (B.b[0] === 'sait') {
        for (j = 0; j < B.e.length && !erreur; j++) {
          e = B.e[j]; src = []; e.f.forEach(function (f) { if (erreur) return; var r = sansNom(e.b, i) || vide(f) ? null : fctTrouver(f, K, C, true); if (!r) faux(e.k, sansNom(e.b, i) || inconnu(f)); else r.forEach(function (x) { src.push(x); }); });
          if (erreur) break; e.f.forEach(function (f) { S.push({ f: f, k: e.k, src: src }); }); justes++;
        }
        if (!erreur) justes++;
      } else {
        var T = B.b[1][0], neufs = [];
        for (j = 0; j < B.e.length && !erreur; j++) {
          e = B.e[j]; src = [];
          e.f.forEach(function (f) { if (erreur) return; var r = sansNom(e.b, i) || vide(f) ? null : fctConclut(T, f, S.concat(neufs), C) || (f.t === 'le' && neufs.length ? fctIneg(f, neufs, C.E) : null); if (!r) { faux(e.k, sansNom(e.b, i) || refus(T, f, i)); return; } r.forEach(function (x) { src.push(x); }); neufs.push({ f: f, k: e.k, src: src }); });
          if (!erreur) justes++;
        }
        if (!erreur) { justes++; S = S.concat(neufs); neufs.forEach(function (x) { K.push(x); }); }
      }
    }
    function nonsens(f) {
      if (f.t === 'nul') return 'Cette égalité n’a pas de sens : regarde ce que tu as mis de chaque côté.'; if ('I' in f && !f.I) return 'Cet intervalle n’a pas de sens : vérifie ses bornes.';
      if (f.t === 'entre') return 'Il faut deux bornes différentes.'; return 'Cette limite n’a pas de sens : vérifie ses places.';
    }
    function inconnu(f) {
      if (vide(f)) return nonsens(f);
      var suite = q.suite ? 'Cette information n’est pas la bonne : relis l’énoncé et tes réponses aux questions précédentes.' : '';
      if (but.some(function (g) { return fctTrouver(f, [{ f: g }], C); })) return 'C’est ce que l’on cherche à démontrer : on ne le sait pas encore.';
      if (f.t === 'cont' && f.o === 'o' || f.t === 'conta' && f.o === 'o') { if (K.concat(attendus).some(function (x) { return x.f.F === f.F && (x.f.t === 'nat' || x.f.t === 'deriv') && (f.t === 'conta' || fctInclus(f.I, x.f.I)); })) return 'La continuité se justifie : à démontrer dans un bloc « Donc ».'; }
      for (var n = 0; n < P.th.length; n++) if (P.th[n] !== 'cc' && fctConclut(P.th[n], f, K.concat(attendus.filter(function (x) { return fctTrouver(x.f, K, C, true); })), C)) return 'L’énoncé ne le dit pas : c’est une conclusion, à démontrer dans un bloc « Donc ».';
      if (P.th.indexOf('cc') >= 0 && fctConclut('cc', f, [], C)) return 'Cette limite vient d’un résultat du cours : cite-le dans un bloc « Donc ».';
      var memes = K.concat(attendus).filter(function (x) { return x.f.t === f.t && x.f.F === f.F; });
      if (f.t === 'img') return C.E.pieces[f.F] ? (isFinite(C.E.val(f.F, f.a)) ? 'Reprends le calcul de cette image.' : 'La fonction n’est pas définie en ce nombre.') : suite || 'L’énoncé ne donne pas cette image.';
      if (f.t === 'lim') { if (f.c === '' && C.pal === 'cont' && fctChange(f.e, f.a, C.E)) return 'La formule n’est pas la même des deux côtés de ce nombre : étudie chaque côté.'; if (f.c === '' && isFinite(f.a) && ['g', 'd'].some(function (c) { return fctTrouver({ t: 'lim', e: f.e, a: f.a, c: c, v: f.v }, K, C, true); })) return 'À gauche et à droite de ce nombre, la fonction ne se comporte pas de la même façon : précise le côté.';
        var r = fctRefLim(f.e, f.a, f.c, C.E); if (r) return r.n === 0 && f.v.n === 0 ? 'Regarde le signe de cette expression près de ce nombre.' : 'Cette limite n’est pas la bonne : reprends-la.'; if (K.some(function (x) { return x.f.t === 'lim' && x.f.a === f.a && fctEgal(x.f.e, f.e, fctPres(f.a, f.c), C.E); })) return 'Cette limite n’est pas la bonne : reprends-la.'; return suite || 'Cette limite n’est ni donnée par l’énoncé, ni une limite du cours : elle se démontre.'; }
      if (f.t === 'entre') return 'Ce nombre n’est pas compris entre ces deux bornes.'; if (f.t === 'app') return f.k === 'l' ? 'L’énoncé ne dit pas cela de \\(\\ell\\).' : 'Ce nombre n’est pas dans cet intervalle.';
      if (f.t === 'le') { if (fctTrouver({ t: 'le', A: f.B, B: f.A, s: false, I: f.I }, K, C)) return 'Relis l’énoncé : l’inégalité est dans l’autre sens.'; if (f.s && fctTrouver({ t: 'le', A: f.A, B: f.B, s: false, I: f.I }, K, C)) return 'L’inégalité est vraie, mais elle n’est pas stricte.'; var fI = f.I; if (K.some(function (x) { var g = x.f; if (g.t !== 'le' || !g.I) return false; return fctTrouver({ t: 'le', A: f.A, B: f.B, s: f.s, I: g.I }, [x], C) && !fctInclus(fI, g.I); })) return 'Vérifie l’intervalle : cette inégalité n’est pas vraie, ou pas donnée, sur tout cet intervalle.'; }
      if (f.t === 'eg') return fctDefinie(f.e, f.I, C.E) && fctDefinie(f.F, f.I, C.E) ? 'Cette égalité est fausse : développe pour vérifier.' : 'Vérifie l’intervalle : il y a une division par \\(0\\) ou un nombre où la fonction n’est pas définie.';
      if (f.t === 'mono') { if (memes.some(function (x) { return x.f.d !== f.d && fctInclus(f.I, x.f.I); })) return 'Ce n’est pas le bon sens de variation.'; if (memes.some(function (x) { return x.f.d === f.d; })) return 'Vérifie l’intervalle.'; }
      if (f.t === 'nat' && memes.some(function (x) { return x.f.k !== f.k && fctInclus(f.I, x.f.I); })) return 'Ce n’est pas la bonne sorte de fonction.';
      if (f.t === 'le') {                            // vraie, mais pas donnée : elle se démontre (ou s'écrit sur un autre intervalle)
        var connue = function (y) { return ateEstNb(y) || !/"[fgh][12]?"/.test(JSON.stringify(y)) || typeof y === 'string' && !!C.E.pieces[y]; }, dv = fctPoints(f.I).concat([f.I.a, f.I.b].filter(function (z) { return fctDans(z, f.I); })).map(function (z) { return C.E.ev(f.B, z) - C.E.ev(f.A, z); });
        if (connue(f.A) && connue(f.B) && dv.every(isFinite)) return dv.every(function (z) { return f.s ? z > 1e-9 : z >= -1e-9; }) ? 'Cette inégalité est vraie, mais l’énoncé ne la donne pas : elle se démontre.' : 'Cette inégalité est fausse sur cet intervalle.';
      }
      if (memes.some(function (x) { return x.f.I && f.I && !fctInclus(f.I, x.f.I); })) return 'Vérifie l’intervalle.';
      if (f.t === 'limu' || f.t === 'rec') return suite || 'Relis l’énoncé : ce n’est pas ce qu’il dit de cette suite.';
      if (memes.length) return suite || 'Relis l’énoncé : ce n’est pas ce qu’il dit de cette fonction.'; return suite || 'L’énoncé ne donne pas cette information.';
    }
    function refus(T, f, i) {
      if (vide(f)) return nonsens(f); var ind = T === 'ops' && f.t === 'lim' ? fctOps(f, S, C) : {};
      if (ind.fi) return '« ' + ind.fi + ' » est une forme indéterminée : on ne peut pas conclure.'; if (ind.zero) return 'Le dénominateur tend vers \\(0\\) : précise si c’est \\(0^+\\) ou \\(0^-\\).';
      if ((f.t === 'nolim' || f.t === 'conta' && f.o === 'n') && (T === 'lgd' || T === 'defc')) { var ga = f.t === 'conta' ? ateVal(f.a) : f.a, cg = S.filter(function (x) { return x.f.t === 'lim' && x.f.e === f.F && x.f.a === ga && x.f.v; }), lg = cg.filter(function (x) { return x.f.c === 'g'; }).pop(), ld = cg.filter(function (x) { return x.f.c === 'd'; }).pop();
        if (lg && ld && fctVeq(lg.f.v, { n: ld.f.v.n, s: 0 }) && (f.t === 'nolim' || !S.some(function (x) { return x.f.t === 'img' && x.f.F === f.F && x.f.a === ga; }))) return 'Ces deux limites sont égales.'; }
      if (f.t === 'cont' && f.o === 'o' && T === 'defc' && S.some(function (x) { return x.f.F === f.F && x.f.o === 'o'; })) return 'Les intervalles et les points écrits au-dessus ne recouvrent pas tout cet intervalle.';
      if (f.t === 'sol' && f.k != null && T !== 'tvi' || f.t === 'sol' && T === 'tvi' && f.n === 'a') {
        var bo = S.filter(function (x) { return x.f.t === 'img' && x.f.F === f.F || x.f.t === 'lim' && x.f.e === f.F; }).map(function (x) { return x.f.a; }), ouv = S.filter(function (x) { return x.f.t === 'cont' && x.f.F === f.F && x.f.o === 'o'; }).map(function (x) { return x.f.I; });
        if (f.n === 'u') { var autre = null; bo.forEach(function (p) { bo.forEach(function (d) { if (p < d && !autre) ['[]', '[[', ']]', ']['].forEach(function (c) { var J = { a: p, b: d, ga: c[0] === '[' && isFinite(p), gb: c[1] === ']' && isFinite(d) }; if (!autre && !fctMemeI(J, f.I) && fctInclus(J, f.I) && (T === 'xt' || J.ga && J.gb) && fctConclut(T, Object.assign({}, f, { I: J }), S, C)) autre = J; }); }); });
          if (autre && (T === 'xt' || f.I.ga && f.I.gb)) return 'Vérifie l’intervalle : ce théorème donne une unique solution entre les deux bornes dont on a écrit l’image ou la limite.'; }
        var Sf = S.map(function (x) { return x.f.t === 'cont' && x.f.F === f.F && x.f.o === 'o' ? { f: Object.assign({}, x.f, { I: { a: x.f.I.a, b: x.f.I.b, ga: isFinite(x.f.I.a), gb: isFinite(x.f.I.b) } }), k: x.k } : x; }); if (ouv.length && fctConclut(T, f, Sf, C)) return 'Vérifie les crochets : la continuité n’est pas écrite aux bornes de l’intervalle.';
      }
      var nom = FCT.theoremes[T], tout = K.concat(attendus), r = fctConclut(T, f, tout, C), t;
      if (r) {
        var m = r.filter(function (x) { return !fctTrouver(x.f, S, C); }), apres = []; blocs.slice(i + 1).forEach(function (b) { if (b.b[0] === 'sait') b.e.forEach(function (e) { e.f.forEach(function (g) { apres.push({ f: g }); }); }); });
        if (m.length && m.every(function (x) { return fctTrouver(x.f, apres, C); })) return 'Les hypothèses doivent être écrites AVANT la conclusion.'; if (m.some(function (x) { return x.f.t === 'le' && x.f.s && fctTrouver(Object.assign({}, x.f, { s: false }), S, C); })) return 'Il faut ici une inégalité stricte.'; if (m.length) return fctManque(T, m, S, f, C);
      }
      if (f.t === 'sol') {
        if (T === 'tvi' && f.n === 'u' && fctConclut('tvi', Object.assign({}, f, { n: 'a' }), S, C)) return 'Ce théorème donne l’existence d’une solution, il ne dit pas qu’elle est unique.';
        if ((T === 'tvi' || T === 'cor') && fctConclut('xt', f, S, C)) return 'Ce théorème demande un intervalle fermé \\([a\\,;b]\\) : ici, une borne n’est pas comprise.';
        var im = S.filter(function (x) { return x.f.F === f.F && x.f.t === 'img'; }); if (T !== 'xt' && im.length >= 2 && !S.some(function (x) { return x.f.t === 'entre' || x.f.t === 'app'; })) return nom[1] + ' demande plus d’hypothèses. Il manque la place du nombre entre les deux images.';
      }
      if (f.t === 'mono') { if (fctConclut(T, Object.assign({}, f, { d: f.d === 'c' ? 'd' : 'c' }), S, C)) return 'Ce n’est pas le bon sens de variation.'; if (f.s && fctConclut(T, Object.assign({}, f, { s: false }), S, C)) return 'Pour une fonction strictement monotone, il faut une inégalité stricte.'; }
      if (f.t === 'cvx' && fctConclut(T, Object.assign({}, f, { k: f.k === 'x' ? 'v' : 'x' }), S, C)) return 'Convexe ou concave ? Relis le théorème.';
      if (f.t === 'ext' && fctConclut(T, Object.assign({}, f, { k: f.k === 'm' ? 'M' : 'm' }), S, C)) return 'Maximum ou minimum ? Fais le tableau de variation.';
      if (f.t === 'le') { if (fctConclut(T, { t: 'le', A: f.B, B: f.A, s: f.s, I: f.I }, S, C)) return 'Les hypothèses conviennent, mais l’inégalité est dans l’autre sens.'; if (f.s && fctConclut(T, { t: 'le', A: f.A, B: f.B, s: false, I: f.I }, S, C)) return 'Les hypothèses conviennent, mais l’inégalité n’est pas stricte.'; }
      for (var n = 0; n < P.th.length; n++) { t = P.th[n]; if (t !== T && fctConclut(t, f, S, C)) return 'La conclusion est juste, mais elle ne vient pas ' + nom[2] + '.'; }
      if (T === 'ops' && f.t === 'lim') { var x = fctOps(f, S, C); if (x.fi) return '« ' + x.fi + ' » est une forme indéterminée : on ne peut pas conclure.'; if (x.zero) return 'Le dénominateur tend vers \\(0\\) : précise si c’est \\(0^+\\) ou \\(0^-\\).'; if (x.v) return 'Reprends le calcul : ce n’est pas la bonne limite.'; if (r === null && f.v && S.some(function (y) { return y.f.t === 'lim'; })) return 'Il manque la limite d’un morceau de l’expression, ou une autre écriture de la fonction.'; }
      if (f.t === 'lim' && f.v) { var vs = [{ n: Infinity, s: 0 }, { n: -Infinity, s: 0 }]; S.forEach(function (y) { if (y.f.t === 'lim' && y.f.v) vs.push({ n: y.f.v.n, s: 0 }); }); if (vs.some(function (y) { return !fctVeq(y, f.v) && fctConclut(T, Object.assign({}, f, { v: y }), S, C); })) return 'Les hypothèses conviennent, mais ce n’est pas la bonne limite.'; }
      if (f.I && fctConclut(T, f, tout, C) === null && S.some(function (y) { return y.f.I && y.f.F === f.F && !fctInclus(f.I, y.f.I) && fctConclut(T, Object.assign({}, f, { I: y.f.I }), S, C); })) return 'Vérifie l’intervalle : les hypothèses ne sont pas écrites sur tout cet intervalle.';
      return 'Ce qui est écrit au-dessus ne permet pas cette conclusion avec ce théorème. ' + nom[3];
    }
    if (erreur) return { erreur: erreur, justes: justes, total: total };
    var D = K.filter(function (x) { return x.k >= 0; }), fins = but.map(function (g) { return fctTrouver(g, D, C); });
    if (fins.some(function (x) { return !x || !x.length; })) return { incomplet: true, justes: justes, total: total };
    if (but.some(function (g) { return g.t === 'limu' && g.v.charAt(0) === '#' && !D.some(function (x) { return x.f.t === 'limu' && x.f.S === g.S && x.f.v.charAt(0) === '#'; }); })) return { incomplet: true, calcul: true, justes: justes, total: total };
    var utile = {}, file = []; fins.forEach(function (l) { file = file.concat(l); });
    while (file.length) { var x = file.pop(); if (x.k < 0 || utile[x.k]) continue; utile[x.k] = 1; file = file.concat(x.src || []); }
    var trop = [], neutre = function (e) { return e.f.every(function (f) { return f.t === 'deriv' || f.t === 'rec' || f.t === 'eg' || f.t === 'chg' || f.t === 'img' && f.b === 0 && f.F.length > 1 || f.t === 'le' && fctPur(f) || f.t === 'le' && [f.A, f.B].some(function (y) { return y === 'cos' || y === 'sin'; }) && [f.A, f.B].some(ateEstNb) || f.t === 'lim' && ateEstNb(f.e) || f.t === 'limu' && /^un1?$/.test(f.S); }); };      // « f est dérivable sur I » : toujours permis
    blocs.forEach(function (B) { if (B.b[0] === 'pose') { if (!B.b.sert) trop.push(B.k); return; } var l = B.e.filter(function (e) { return !utile[e.k] && !(B.b[0] === 'sait' && neutre(e)); }); if (l.length === B.e.length) trop.push(B.k); else l.forEach(function (e) { trop.push(e.k); }); });
    return { ok: true, trop: trop, justes: justes, total: total };
  }
  function fctManque(T, l, S, f, C) {               // hypothèses écrites nulle part : on dit leur nature, pas leur valeur
    var o = {}, t = []; l.forEach(function (x) { var n = x.f.t; if (n === 'le') n = (ateEstNb(x.f.A) && FCT_NOMS[x.f.B] || ateEstNb(x.f.B) && FCT_NOMS[x.f.A] || '').length > 1 ? ((FCT_NOMS[x.f.B] ? x.f.B : x.f.A).slice(-1) === '2' ? 'sg2' : 'sg1') : 'le'; o[n] = (o[n] || 0) + 1; });
    var mots = { nat: ['la nature de la fonction'], deriv: ['la dérivabilité de la fonction'], cont: ['la continuité de la fonction'], conta: ['la continuité de la fonction en ce point'], mono: [T === 'cor' || T === 'xt' ? 'la stricte monotonie de la fonction' : 'un sens de variation'], img: ['une image', 'des images'], lim: ['une limite', 'des limites'], nolim: ['l’étude de la limite'],
      entre: ['la place du nombre entre les deux valeurs'], app: ['l’intervalle auquel appartient ce nombre'], sg1: ['le signe de la dérivée'], sg2: ['le signe de la dérivée seconde'], le: ['une inégalité', 'les inégalités'], eg: ['l’expression de la fonction'], limu: ['la limite de la suite'], rec: ['la relation entre \\(u_{n+1}\\) et \\(u_n\\)'], cvx: ['la convexité de la fonction'], chg: ['le changement de signe de la dérivée seconde'], ext: ['l’extremum de la fonction'], tang: ['l’équation de la tangente'], tpos: ['la position de la courbe'] };
    for (var k in o) if (mots[k]) t.push(o[k] > 1 && mots[k][1] ? mots[k][1] : mots[k][0]); if (!t.length) return 'Ce qui est écrit au-dessus ne permet pas cette conclusion avec ce théorème. ' + FCT.theoremes[T][3];
    return FCT.theoremes[T][1] + (/s$/.test(T === 'ops' || T === 'cc' || T === 'vari' ? 's' : '') ? ' demandent' : ' demande') + ' plus d’hypothèses. Il manque ' + (t.length > 1 ? t.slice(0, -1).join(', ') + ' et ' + t[t.length - 1] : t[0]) + '.';
  }
  function fctRediger(q, cours) {                  // la correction, comme sur une copie (HTML)
    var fois = {}, out = q.avant || '', but = [], C = { E: fctEnv(q), pal: q.palette, K: [] }; (q.but || []).forEach(function (b) { but = but.concat(fctFaits(b)); });
    q.solution.forEach(function (b) {
      if (b[0] === 'sait') { out += '<p>Je sais que :</p>'; b[2].forEach(function (x, i) { out += '<p>• ' + fctPhrase(x) + (i === b[2].length - 1 ? '.' : ' ;') + '</p>'; }); return; }
      if (b[0] === 'pose') { out += '<p>' + fctPhrase(b) + '.</p>'; return; }
      var cap = (cours || {})[b[1][0]] || ''; if (Array.isArray(cap)) { fois[b[1][0]] = (fois[b[1][0]] || 0) + 1; cap = cap[Math.min(fois[b[1][0]], cap.length) - 1]; }      // une capture par « Donc »
      out += cap + '<p>Donc, d’après ' + FCT.theoremes[b[1][0]][0] + ', ' + b[2].map(function (x) { return fctPhrase(x, fctFaits(x).some(function (f) { return but.some(function (g) { return fctTrouver(g, [{ f: f }], C) && fctTrouver(f, [{ f: g }], C); }); })); }).join(' et ') + '.</p>';
    });
    return out;
  }
  /* </noyau-fonctions> */

  /* ----- l'écran : catégories, palette (toujours la même), atelier ; glisser-déposer à la souris, au doigt, au clavier ----- */
  function saisieAtelier(q, ctx) {
    var P = fctPal(q) || ATE, FO = P !== ATE;        // la palette du chapitre ; FO : fonctions (section 2 quinquies)
    function mot(m, k) { var r = '…'; P.menus[m].forEach(function (o) { if (o[0] === k) r = o[1]; }); return r; }
    function nomme(a) { return FO ? !!FCT_NOMS[a] || /^(x|X|cos|sin|un1?)$/.test(a) : /^[uvw]$/.test(a); }      // pastille colorée : une suite, une fonction
    function tex(a, kind) { return FO ? fctTex(a, 0, kind !== 'E' && kind !== 'P' && kind !== 'N') : ateTex(a); }      // f, ou f(x) dans une expression
    var uid = 0, pile = [], iles = [], apres = null, fige = false, choisi = null, dans = null, glisse = null, ouvert = null, vise = null, N = {};
    var box = el('div', 'qa'), cats = el('div', 'qa-cats'), palette = el('div', 'qa-palette'), zone = el('div', 'qa-zone'), pileEl = el('div', 'qa-pile');
    var chapeau = el('div', 'qa-chapeau', '<svg class="qs-fond" aria-hidden="true"><path/></svg><span><svg class="qa-fanion" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 18V3"/><path d="M4 3.5c3-2 6 2 12 0v8c-6 2-9-2-12 0z"/></svg>Début</span>');
    var outils = el('div', 'qa-outils'), aideEl = el('p', 'qa-aide'), vide = el('div', 'qa-vide'), ombre = el('div', 'qs-ombre');
    var bGo = el('button', 'qa-go', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 18V3"/><path d="M4 3.5c3-2 6 2 12 0v8c-6 2-9-2-12 0z"/></svg>'), bVider = el('button', 'qa-vider', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5.5h13M8 5V3.2h4V5M5.2 5.5l.9 11.3h7.8l.9-11.3M8.4 8.5v5.4m3.2-5.4v5.4"/></svg>');
    bGo.type = bVider.type = 'button'; bGo.title = 'Vérifier la démonstration'; bGo.setAttribute('aria-label', bGo.title); bVider.title = 'Tout retirer'; bVider.setAttribute('aria-label', bVider.title);
    aideEl.setAttribute('role', 'status'); aideEl.setAttribute('aria-live', 'polite');
    zone.setAttribute('role', 'group'); zone.setAttribute('aria-label', 'Démonstration en construction'); palette.setAttribute('role', 'group'); palette.setAttribute('aria-label', 'Palette de blocs');
    outils.appendChild(bGo); outils.appendChild(bVider); zone.appendChild(outils); zone.appendChild(chapeau); zone.appendChild(pileEl); zone.appendChild(aideEl);
    box.appendChild(cats); box.appendChild(palette); box.appendChild(zone);
    var suivi = window.ResizeObserver ? new ResizeObserver(function (l) { l.forEach(function (e) { if (e.target === chapeau) tracerChapeau(); else tracer(e.target); }); }) : null;

    /* ---- fabrication d'un bloc : dans la palette (modèle) ou dans l'atelier ---- */
    function forme(t, n) {
      var D = P.blocs[t], e = el('div', 'qa-bloc qa-' + D.cat + (D.haut != null ? ' qa-' + t : '') + (D.c ? ' qa-c' : '') + (D.rond ? ' qa-rond' : '')), l = el('div', 'qa-ligne');
      if (!D.rond) e.appendChild(el('span', 'qs-svg', '<svg class="qs-fond" aria-hidden="true"><path/></svg>'));
      var texte = el('div', 'qa-texte');
      morceauxModele(D.t).forEach(function (m, r) {
        if (r % 2) { var k = +m.slice(1, -1), pl = place(D.p[k], k, n); if (D.haut != null) pl.classList.toggle('qa-haut', k === D.haut); if (t === 'rac') pl.classList.add('qa-radicande'); texte.appendChild(pl); return; }
        if (D.lim && m.indexOf('{L}') >= 0) { texte.appendChild(sousLim(D, n)); m = m.replace('{L}', ''); }
        var s = el('span', '', m); while (s.firstChild) texte.appendChild(s.firstChild);
      });
      l.appendChild(texte); e.appendChild(l);
      if (D.c) { var c = el('div', 'qa-corps'); e.appendChild(c); e.appendChild(el('div', 'qa-bas')); if (n) n.corps = c; }
      e.tabIndex = 0; e.setAttribute('role', 'group'); e.setAttribute('aria-roledescription', 'bloc');
      if (n) { n.el = e; n.nom = titre(D); e.setAttribute('aria-label', n.nom); }
      return e;
    }
    function sousLim(D, n) {                         // « lim » et, dessous, x → [place] (et x < a ou x > a)
      var e = el('span', 'qa-lims', '<span class="qa-lims-h">lim</span>'), b = el('span', 'qa-lims-b', '<i class="qa-lims-x">x</i>\u00a0→\u00a0'); b.appendChild(place(D.p[D.lim[0]], D.lim[0], n)); e.appendChild(b);
      if (D.lim[1] != null) { b = el('span', 'qa-lims-b', '<i class="qa-lims-x">x</i>'); b.appendChild(place(D.p[D.lim[1]], D.lim[1], n)); b.appendChild(el('span', 'qa-lims-a', '…')); e.appendChild(b); }
      return e;
    }
    function varier() {                              // la variable s'appelle X quand l'expression est écrite avec X ; le nombre se recopie dans « x < a »
      if (FO) Array.prototype.forEach.call(zone.querySelectorAll('.qa-lims'), function (e) {
        var n = N[e.closest('.qa-bloc').dataset.u]; if (!n) return; var X = JSON.stringify(lire(n)).indexOf('"X"') >= 0 ? 'X' : 'x', c = e.querySelector('.qa-lims-a'), v = n.v[1];
        Array.prototype.forEach.call(e.querySelectorAll('.qa-lims-x'), function (i) { i.textContent = X; }); if (c && c.dataset.v !== String(v)) { c.dataset.v = String(v); c.innerHTML = v == null ? '…' : '\\(' + tex(v) + '\\)'; rendre(c); }
      });
    }
    function place(p, k, n) {
      var s;
      if (p.m === 'sens' || p.m === 'cote') {         // le signe d'une inégalité (ou « x < a », « x > a » sous une limite) : un clic la retourne
        s = el(n ? 'button' : 'span', 'qa-menu qa-sens', '<span class="qa-sens-v">\\(' + (p.m === 'cote' ? '\\lt' : '\\leqslant') + '\\)</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 4h8.5M7.6 1.6L10 4 7.6 6.4M10.5 8.6H2M4.4 6.2L2 8.6 4.4 11"/></svg>');
        if (n) { s.type = 'button'; s.title = p.m === 'cote' ? 'À gauche ou à droite' : 'Retourner l’inégalité'; s.addEventListener('click', function (ev) { ev.stopPropagation(); if (fige) return; fermer(); n.v[k] = p.m === 'cote' ? (n.v[k] === 'd' ? 'g' : 'd') : n.v[k] === 'ge' ? 'le' : 'ge'; choisi = racine(n).u; peindre(n, k); effacer(); maj(); }); }
      } else if (p.m) {
        s = el(n ? 'button' : 'span', 'qa-menu' + (p.m === 'rel' ? ' qa-rel' : ''), '<span class="qa-menu-v"></span><svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg>');
        if (n) { s.type = 'button'; s.setAttribute('aria-haspopup', 'listbox'); s.addEventListener('click', function (ev) { ev.stopPropagation(); if (!fige) ouvrirMenu(n, k, p.m); }); }
      } else {
        s = el('span', 'qa-trou qa-t-' + p);
        if (n) {
          s.setAttribute('role', 'button'); s.tabIndex = 0; s.setAttribute('aria-label', 'Place à remplir');
          s.addEventListener('click', function (ev) { if (fige || glisse) return; ev.stopPropagation(); ouvrirPlace(n, k); });
          s.addEventListener('keydown', function (ev) { if (ev.target === s && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.stopPropagation(); ouvrirPlace(n, k); } else if (ev.target === s && (ev.key === 'Delete' || ev.key === 'Backspace')) { ev.preventDefault(); ev.stopPropagation(); mettre(n, k, null); maj(); } });
        }
      }
      s.dataset.k = k; if (n) { if (p.m === 'sens' && n.places[k]) { n.places[k].jumeau = s; s.tabIndex = -1; } else n.places[k] = s; }      // encadrement : deux signes, un seul sens
      return s;
    }
    function titre(D) { return texteSimple(D.t.replace(/\{(\d)\}/g, function (_, k) { return D.p[k].m === 'sens' ? '\\(\\leqslant\\)' : '…'; }).replace('{L}', 'lim')); }
    function creer(t) {
      var n = { u: 'b' + (++uid), t: t, D: P.blocs[t], v: P.blocs[t].p.map(function (p) { return p.m === 'sens' ? 'le' : p.m === 'cote' ? 'g' : null; }), e: [], places: {}, pere: null };
      N[n.u] = n; forme(t, n); n.el.dataset.u = n.u; rendre(n.el);
      n.D.p.forEach(function (_, k) { peindre(n, k); });
      ecouter(n.el, function () { return { n: n }; });
      n.el.addEventListener('keydown', function (ev) { if (ev.target === n.el) clavier(ev, n); });
      if (suivi) suivi.observe(n.el);
      return n;
    }
    function atome(a, kind) {                        // pastille : suite, fonction, infini, ℓ ; ou nombre, intervalle tapé
      var nb = ateEstNb(a), e = el('span', 'qa-atome' + (nomme(a) ? ' qa-suite' : nb ? ' qa-nb' : ''), '\\(' + tex(a, kind) + '\\)'); e.dataset.a = a; return e;
    }
    function peindre(n, k) {
      var s = n.places[k], x = n.v[k], p = n.D.p[k];
      if (p.m === 'cote') { s.firstChild.innerHTML = mot('cote', x || 'g'); s.setAttribute('aria-label', (x === 'd' ? 'à droite' : 'à gauche') + ' ; changer de côté'); rendre(s.firstChild); return; }
      if (p.m === 'sens') { [s, s.jumeau].forEach(function (y) { if (!y) return; y.firstChild.innerHTML = mot('sens', x || 'le'); y.setAttribute('aria-label', (x === 'ge' ? 'supérieur' : 'inférieur') + ' ou égal ; retourner l’inégalité'); rendre(y.firstChild); }); return; }
      if (p.m) { s.classList.toggle('regle', x != null); s.firstChild.innerHTML = x == null ? (p.m === 'rel' ? '…' : FO && FCT.indices[p.m] || 'choisir') : mot(p.m, x); rendre(s.firstChild); return; }
      while (s.firstChild) s.removeChild(s.firstChild); s.classList.toggle('rempli', x != null);
      if (x == null) return;
      if (typeof x === 'string') { var a = atome(x, p); s.appendChild(a); rendre(s); ecouter(a, function () { return { a: x, de: { n: n, k: k } }; }); }
      else s.appendChild(x.el);
    }
    function mettre(n, k, x) { var a = n.v[k]; if (a && typeof a === 'object') a.pere = null; n.v[k] = x; if (x && typeof x === 'object') x.pere = { n: n, k: k }; peindre(n, k); effacer(); }
    function racine(n) { while (n.pere) n = n.pere.n; return n; }
    function va(kind, x) {                            // une place accepte-t-elle cette pastille ?
      if (typeof kind !== 'string') return false;
      if (FO) {
        if (typeof x === 'object') return x.t === 'ap' ? kind === 'S' || kind === 'r' : kind === 'E';
        if (x.slice(0, 2) === 'i:') return kind === 'i'; if (ateEstNb(x)) return /^(E|n|b|w|r|r1|t)$/.test(kind);
        if (FCT_NOMS[x]) return kind === 'F' || kind === 'E' || kind === 'P' || kind === 'N' && x.length === 1; if (/^(x|X|cos|sin)$/.test(x)) return kind === 'E';
        if (x === 'un' || x === 'un1') return kind === 'S' || kind === 't' && x === 'un'; if (x === 'l') return kind === 'r' || kind === 'r1' || kind === 't';
        if (x === '0+' || x === '0-') return kind === 'w'; return kind === 'b' || kind === 'w' || kind === 'inf';
      }
      if (typeof x === 'object') return kind === 's' || kind === 'o';
      if (kind === 'x') return /^[uvw]$/.test(x);
      if (/^[uvw]$/.test(x)) return kind === 's' || kind === 'o';
      if (x === 'l') return kind !== 's' && kind !== 'n';
      return kind === 'l';
    }

    /* ---- palette ---- */
    var secs = {}, actif = null, modele = !!(ctx && ctx.modele);
    if (modele) { box.classList.add('qa-modele'); box.removeChild(cats); box.removeChild(palette); zone.removeChild(outils); zone.removeAttribute('role'); zone.setAttribute('aria-label', 'Blocs attendus'); }
    else P.cats.forEach(function (c) {
      var b = el('button', 'qa-cat qa-' + c[0], '<i></i><span>' + c[1] + '</span>'); b.type = 'button'; b.addEventListener('click', function () { activer(c[0], true); }); cats.appendChild(b);
      var s = el('section', 'qa-sec'); s.dataset.c = c[0]; s.appendChild(el('h4', '', c[1])); secs[c[0]] = { b: b, s: s };
      var rang = el('div', 'qa-rang');
      c[2].forEach(function (t) {
        var e;
        if (P.blocs[t]) { e = forme(t, null); e.setAttribute('aria-label', 'Ajouter le bloc : ' + titre(P.blocs[t])); Array.prototype.forEach.call(e.querySelectorAll('.qa-menu-v'), function (v) { var m = FO && P.blocs[t].p[+v.parentNode.dataset.k]; v.textContent = m && FCT.indices[m.m] || ' '; }); }
        else { e = atome(t); e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', 'Pastille ' + texteSimple('\\(' + P.atomes[t] + '\\)')); }
        ecouter(e, function () { return P.blocs[t] ? { t: t } : { a: t }; });
        e.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toucherPalette(t); } });
        (P.blocs[t] && !P.blocs[t].rond ? s : rang).appendChild(e); if (suivi && P.blocs[t] && !P.blocs[t].rond) suivi.observe(e);
      });
      if (rang.firstChild) s.appendChild(rang);
      palette.appendChild(s);
    });
    function activer(c, aller) {
      actif = c; for (var k in secs) { secs[k].b.classList.toggle('actif', k === c); secs[k].b.setAttribute('aria-pressed', k === c ? 'true' : 'false'); secs[k].s.classList.toggle('actif', k === c); }
      if (aller) { if (empile()) palette.scrollTop = 0; else { sourd = Date.now() + 500; palette.scrollTo({ top: secs[c].s.offsetTop - 6, behavior: 'smooth' }); } }
    }
    var sourd = 0;
    palette.addEventListener('scroll', function () { if (empile() || Date.now() < sourd) return; var y = palette.scrollTop + 40, c = null; P.cats.forEach(function (x) { if (secs[x[0]].s.offsetTop <= y) c = x[0]; }); if (palette.scrollTop + palette.clientHeight > palette.scrollHeight - 4) c = P.cats[P.cats.length - 1][0]; if (c && c !== actif) activer(c); });

    /* ---- petites fenêtres : menu d'un bloc, valeur d'une place ---- */
    function fermer() { if (!ouvert) return; ouvert.l.remove(); if (ouvert.s) ouvert.s.classList.remove('vise'); ouvert = null; document.removeEventListener('pointerdown', dehors, true); }
    function dehors(ev) { if (ouvert && !ouvert.l.contains(ev.target)) { var s = ouvert.s; fermer(); if (s && s.contains(ev.target)) { ev.stopPropagation(); } } }
    function poserFenetre(l, s) {
      document.body.appendChild(l); rendre(l); var r = s.getBoundingClientRect(), h = l.offsetHeight, w = l.offsetWidth;
      l.style.left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2 + scrollX, scrollX + document.documentElement.clientWidth - w - 8)) + 'px';
      l.style.top = (r.bottom + h + 12 > innerHeight && r.top > h + 12 ? r.top - h - 9 : r.bottom + 9) + scrollY + 'px';
      ouvert = { l: l, s: s }; s.classList.add('vise'); setTimeout(function () { document.addEventListener('pointerdown', dehors, true); }, 0);
      l.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); fermer(); s.focus && s.focus({ preventScroll: true }); } });
    }
    function ouvrirMenu(n, k, m) {
      var s = n.places[k]; if (ouvert && ouvert.s === s) { fermer(); return; } fermer(); vise = null;
      var l = el('div', 'qs-options'); l.setAttribute('role', 'listbox');
      P.menus[m].forEach(function (o) {
        var b = el('button', 'qs-option', o[1]); b.type = 'button'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', n.v[k] === o[0] ? 'true' : 'false');
        b.addEventListener('click', function () { n.v[k] = o[0]; peindre(n, k); effacer(); fermer(); suivante(n); maj(); }); l.appendChild(b);
      });
      l.addEventListener('keydown', function (ev) { var os = Array.prototype.slice.call(l.children), i = os.indexOf(document.activeElement); if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); os[(i + (ev.key === 'ArrowDown' ? 1 : os.length - 1)) % os.length].focus(); } });
      poserFenetre(l, s); (l.querySelector('[aria-selected="true"]') || l.firstChild).focus({ preventScroll: true });
    }
    function ouvrirPlace(n, k) {                     // toucher une place vide : les pastilles possibles, et un pavé pour les nombres
      var s = n.places[k], kind = n.D.p[k]; if (ouvert && ouvert.s === s) { fermer(); return; } fermer();
      if (n.v[k] && typeof n.v[k] === 'object') return;
      if (kind === 'i') { ouvrirIntervalle(n, k); return; }
      var l = el('div', 'qa-saisie'), choix = (FO ? P.cats.reduce(function (o, c) { return o.concat(c[2].filter(function (a) { return !P.blocs[a]; })); }, []) : ['u', 'v', 'w', '+inf', '-inf', 'l']).filter(function (a) { return va(kind, a); });
      function donne(x) { mettre(n, k, x); fermer(); suivante(n); maj(); }
      if (choix.length) { var c = el('div', 'qa-choix'); choix.forEach(function (a) { var b = el('button', 'qa-choix-b' + (nomme(a) ? ' qa-suite' : ''), '\\(' + tex(a, kind) + '\\)'); b.type = 'button'; b.dataset.v = a; b.addEventListener('click', function () { donne(a); }); c.appendChild(b); }); l.appendChild(c); }
      if (FO ? va(kind, 'n:0') : kind !== 's' && kind !== 'x') {
        var t = el('div', 'qa-pave'), i = el('input', 'qa-champ'); i.type = 'text'; i.autocomplete = 'off'; i.setAttribute('aria-label', 'Nombre'); i.placeholder = 'nombre'; i.setAttribute('inputmode', 'none');
        if (ateEstNb(n.v[k])) i.value = n.v[k].slice(2).replace('.', ',');
        var ok = function () { if (ateNombre(i.value) == null) { i.classList.add('ko'); return; } donne('n:' + i.value.trim().replace(/−/g, '-').replace(/\s/g, '')); };
        i.addEventListener('input', function () { i.classList.remove('ko'); }); i.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); ok(); } });
        l.appendChild(i);
        ['7', '8', '9', '⌫', '4', '5', '6', '−', '1', '2', '3', '/', '0', ',', 'OK'].forEach(function (c) {
          var b = el('button', c === 'OK' ? 'qa-ok' : '', c); b.type = 'button'; b.tabIndex = -1; if (c === '⌫') b.setAttribute('aria-label', 'Effacer');
          b.addEventListener('click', function () { if (c === 'OK') { ok(); return; } i.classList.remove('ko'); i.value = c === '⌫' ? i.value.slice(0, -1) : i.value + c; i.focus({ preventScroll: true }); }); t.appendChild(b);
        });
        l.appendChild(t);
      }
      poserFenetre(l, s); vise = { n: n, k: k }; maj();
      var f = l.querySelector('input'); if (f) { f.focus({ preventScroll: true }); f.select(); } else l.querySelector('button').focus({ preventScroll: true });
    }
    /* un intervalle : ceux déjà écrits, ℝ, ou deux bornes et deux crochets (un clic sur un crochet le retourne) */
    function ouvrirIntervalle(n, k) {
      var s = n.places[k], l = el('div', 'qa-saisie qa-intervalle'), deja = [], actuel = /^i:([\[\]])([^;]+);([^;]+)([\[\]])$/.exec(n.v[k] || '') || [0, '[', '', '', ']'];
      function voir(m) { m.v.forEach(function (x) { if (typeof x === 'string' && x.slice(0, 2) === 'i:' && deja.indexOf(x) < 0) deja.push(x); }); m.e.forEach(voir); }
      pile.forEach(voir); iles.forEach(function (I) { if (!I.at) I.l.forEach(voir); }); deja = deja.filter(function (x) { return x !== n.v[k] && x !== 'i:]-inf;+inf['; }).slice(-4);
      function donne(x) { mettre(n, k, x); fermer(); suivante(n); maj(); }
      var c = el('div', 'qa-choix'); ['i:]-inf;+inf['].concat(deja).forEach(function (a) { var b = el('button', 'qa-choix-b', '\\(' + tex(a) + '\\)'); b.type = 'button'; b.dataset.v = a; b.addEventListener('click', function () { donne(a); }); c.appendChild(b); }); l.appendChild(c);
      var ligne = el('div', 'qa-bornes'), ch = [actuel[1], actuel[4]], cr = [0, 1].map(function (i) { var b = el('button', 'qa-crochet', ch[i]); b.type = 'button'; b.setAttribute('aria-label', 'Retourner le crochet'); b.addEventListener('click', function () { ch[i] = ch[i] === '[' ? ']' : '['; regler(); vu.focus({ preventScroll: true }); }); return b; });
      var ins = [actuel[2], actuel[3]].map(function (v, i) { var e = el('input', 'qa-champ'); e.type = 'text'; e.autocomplete = 'off'; e.setAttribute('inputmode', 'none'); e.setAttribute('aria-label', i ? 'Borne de droite' : 'Borne de gauche'); e.value = v.replace('+inf', '+∞').replace('-inf', '−∞').replace('-', '−'); e.addEventListener('focus', function () { vu = e; }); e.addEventListener('input', regler);
        e.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ';') { ev.preventDefault(); ev.stopPropagation(); if (e === ins[0]) { ins[1].focus({ preventScroll: true }); ins[1].select(); } else if (ev.key === 'Enter') ok(); } }); return e; }), vu = ins[0];
      function lu(e) { var t = e.value.replace(/−/g, '-').replace(/\s/g, ''); return /^-(∞|inf)/.test(t) ? '-inf' : /^\+?(∞|inf)/.test(t) ? '+inf' : t; }
      function regler() { ins.forEach(function (e) { e.classList.remove('ko'); }); if (lu(ins[0]) === '-inf') ch[0] = ']'; if (lu(ins[1]) === '+inf') ch[1] = '['; cr.forEach(function (b, i) { b.textContent = ch[i]; }); }
      function ok() { regler(); var a = lu(ins[0]), b = lu(ins[1]); if (fctBorne(a) == null || a === '+inf') { ins[0].classList.add('ko'); return; } var x = 'i:' + ch[0] + a + ';' + b + ch[1]; if (!fctI(x)) { ins[1].classList.add('ko'); return; } donne(x); }
      [cr[0], ins[0], el('span', '', ';'), ins[1], cr[1]].forEach(function (e) { ligne.appendChild(e); }); l.appendChild(ligne);
      var t = el('div', 'qa-pave'); ['7', '8', '9', '⌫', '4', '5', '6', '−', '1', '2', '3', '/', '0', ',', '−∞', '+∞', 'OK'].forEach(function (c) {
        var b = el('button', c === 'OK' ? 'qa-ok qa-large' : '', c); b.type = 'button'; b.tabIndex = -1; if (c === '⌫') b.setAttribute('aria-label', 'Effacer');
        b.addEventListener('click', function () {
          if (c === 'OK') { if (vu === ins[0] && !ins[1].value) { ins[1].focus({ preventScroll: true }); return; } ok(); return; }
          if (/∞/.test(c)) { var e = ins[c === '+∞' ? 1 : 0]; e.value = c; regler(); (e === ins[0] ? ins[1] : e).focus({ preventScroll: true }); return; }
          vu.value = c === '⌫' ? (/∞/.test(vu.value) ? '' : vu.value.slice(0, -1)) : /∞/.test(vu.value) ? c : vu.value + c; regler(); vu.focus({ preventScroll: true });
        }); t.appendChild(b);
      }); l.appendChild(t); regler();
      poserFenetre(l, s); vise = { n: n, k: k }; maj(); ins[0].focus({ preventScroll: true }); ins[0].select();
    }
    function trousDe(n) { var o = []; n.D.p.forEach(function (p, k) { if (p.m) return; if (n.v[k] == null) o.push({ n: n, k: k }); else if (typeof n.v[k] === 'object') o = o.concat(trousDe(n.v[k])); }); return o; }
    function suivante(n) { var r = racine(n), o = trousDe(r); vise = o.length ? o[0] : null; choisi = r.u; if (sorte(r) === 'S') { dans = contenant(r); apres = dans || apres; } if (vise) requestAnimationFrame(montrerVise); }

    /* ---- modèle : la pile sous « Début », et des groupes posés librement dans l'atelier (iles), comme dans Scratch (M. Colin, 24 déc. 2026).
       ile = { k: 'C' (Je sais que, Donc) | 'S' (hypothèses) | 'R' (expression ou pastille), l: [blocs], x, y, el } ; seule la pile est lue. ---- */
    function sorte(n) { return typeof n === 'string' || n.D.rond ? 'R' : n.D.c || n.D.h ? 'C' : 'S'; }
    function tousC() { return iles.reduce(function (o, I) { return I.k === 'C' ? o.concat(I.l) : o; }, pile); }
    function contenant(n) { return tousC().filter(function (c) { return c.e.indexOf(n) >= 0; })[0] || null; }
    function ileDe(n) { return iles.filter(function (I) { return I.l.indexOf(n) >= 0; })[0] || null; }
    function listeDe(n) { if (pile.indexOf(n) >= 0) return pile; var c = contenant(n), I = c ? null : ileDe(n); return c ? c.e : I ? I.l : null; }
    function suite(n) { var l = !n.D.rond && listeDe(n); return l ? l.slice(l.indexOf(n)) : [n]; }      // tirer un bloc emporte ceux qui sont accrochés dessous
    function detacher(n) {
      if (n.pere) { var p = n.pere; mettre(p.n, p.k, null); return; }
      var l = listeDe(n); if (l) l.splice(l.indexOf(n), 1);
    }
    function poserLibre(l, x, y) {                  // l : blocs d'une même sorte ; x, y : coin en haut à gauche, dans l'atelier
      var I = { k: sorte(l[0]), l: l, x: x, y: y, el: el('div', 'qa-ile') };
      if (typeof l[0] === 'string') { I.at = atome(l[0]); rendre(I.at); ecouter(I.at, function () { return { a: l[0], de: { ile: I } }; }); }
      iles.push(I); zone.appendChild(I.el); effacer(); return I;
    }
    function poserACote(n) { var b = 0; [chapeau].concat(pile.map(function (c) { return c.el; })).forEach(function (e) { b = Math.max(b, e.getBoundingClientRect().bottom); }); return poserLibre([n], 20, b - zone.getBoundingClientRect().top + 26); }
    function oterAtome(de) { if (de.ile) iles.splice(iles.indexOf(de.ile), 1)[0].el.remove(); else mettre(de.n, de.k, null); }
    function placerBloc(n, c, i) { if (c) { c.e.splice(i, 0, n); dans = c; } else { pile.splice(i, 0, n); dans = n.D.c ? n : null; apres = n; } choisi = n.u; var o = trousDe(n); vise = o.length ? o[0] : null; effacer(); }
    function dernier() { return pile.filter(function (c) { return c.D.c; }).pop() || null; }
    function oublier(l) { l.forEach(function (n) { if (dans === n) dans = dernier(); if (apres === n) apres = null; if (choisi === n.u) choisi = null; }); vise = null; effacer(); }
    function retirer(n) { detacher(n); oublier([n]); }
    function toucherPalette(t) {
      if (fige) return; fermer(); var D = P.blocs[t], n;
      if (D && (D.c || D.h)) { n = creer(t); var i = pile.indexOf(apres) >= 0 ? pile.indexOf(apres) + 1 : pile.length; placerBloc(n, null, i); maj(); montrer(n); return; }
      if (D && !D.rond) {
        if (!dans || tousC().indexOf(dans) < 0) dans = dernier();
        n = creer(t);
        if (!dans) { poserACote(n); suivante(n); maj(); montrer(n); return; }                    // pas encore de « Je sais que » : le bloc attend à côté
         var ch = choisi && N[choisi], j = ch && dans.e.indexOf(ch); placerBloc(n, dans, j != null && j >= 0 ? j + 1 : dans.e.length); maj(); montrer(n); return;
      }
      var x = D ? { objet: 1 } : t, v = vise && va(vise.n.D.p[vise.k], D ? { t: t } : t) ? vise : null;
      if (!v) { var o = []; tousC().forEach(function (c) { [c].concat(c.e).forEach(function (m) { o = o.concat(trousDe(m)); }); }); iles.forEach(function (I) { if (I.k === 'S' || I.k === 'R' && !I.at) I.l.forEach(function (m) { o = o.concat(trousDe(m)); }); }); v = o.filter(function (y) { return va(y.n.D.p[y.k], D ? { t: t } : t); })[0]; }
      if (!v) { n = poserACote(D ? creer(t) : t); maj(); if (D) montrer(n.l[0]); return; }
      if (D) { n = creer(t); mettre(v.n, v.k, n); suivante(n); } else { mettre(v.n, v.k, t); suivante(v.n); }
      maj();
    }
    function toucher(o, ev) {
      if (fige) return;
      if (o.t || (o.a && !o.de)) { toucherPalette(o.t || o.a); return; }
      if (o.a) { if (o.de.n) ouvrirPlace(o.de.n, o.de.k); return; }
      var r = racine(o.n); choisi = r.u; dans = r.D.c ? r : contenant(r) || dans; apres = sorte(r) === 'C' ? r : contenant(r) || apres; vise = null; maj();
    }
    function clavier(ev, n) {
      if (fige) return; var c = contenant(n), l = listeDe(n), I = c ? null : ileDe(n), i = l ? l.indexOf(n) : -1;
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toucher({ n: n }); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); ev.stopPropagation(); retirer(n); maj(); }
      else if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && i >= 0) {
        ev.preventDefault(); ev.stopPropagation(); var s = ev.key === 'ArrowUp' ? -1 : 1, j = i + s;
        if (j >= 0 && j < l.length) { l.splice(i, 1); l.splice(j, 0, n); }
        else if (I && s < 0 && I.k !== 'R') {                                                      // tout en haut d'un groupe libre : on l'accroche à la pile
          var p = pile[pile.length - 1]; if (I.k === 'C') { pile = pile.concat(I.l); if (n.D.c) dans = n; apres = n; } else if ((p = dernier())) { p.e = p.e.concat(I.l); dans = p; } else return; I.l = [];
        }
        else if (c) { var lc = listeDe(c), d = lc[lc.indexOf(c) + s]; while (d && !d.D.c) d = lc[lc.indexOf(d) + s]; if (d) { l.splice(i, 1); d.e.splice(s < 0 ? d.e.length : 0, 0, n); dans = d; } }
        choisi = n.u; effacer(); maj(); n.el.focus({ preventScroll: true });
      }
    }

    /* ---- affichage ---- */
    function tracer(e) {
      if (!e.classList || !e.classList.contains('qa-bloc') || e.classList.contains('qa-rond')) return;
      var w = e.offsetWidth, c = null, b = null, l = null; if (!w) return;
      Array.prototype.forEach.call(e.children, function (x) { if (x.classList.contains('qa-ligne')) l = x; else if (x.classList.contains('qa-corps')) c = x; else if (x.classList.contains('qa-bas')) b = x; });
      e.querySelector('.qs-fond').firstChild.setAttribute('d', scrChemin(w, l.offsetHeight, c ? c.offsetHeight : -1, b ? b.offsetHeight : 0, false));
    }
    function tracerChapeau() {
      var w = chapeau.offsetWidth, h = chapeau.offsetHeight, X = SCR.x, r = SCR.r; if (!w) return;
      chapeau.querySelector('.qs-fond path').setAttribute('d', 'M0 18C22 -4 74 -4 96 14H' + (w - r) + 'Q' + w + ' 14 ' + w + ' ' + (14 + r) + 'V' + (h - r) + 'Q' + w + ' ' + h + ' ' + (w - r) + ' ' + h + 'H' + (X + SCR_LE) + scrEncoche(-1) + 'H' + r + 'Q0 ' + h + ' 0 ' + (h - r) + 'Z');
    }
    function ranger(cont, els) { els.forEach(function (e, i) { if (cont.children[i] !== e) cont.insertBefore(e, cont.children[i] || null); }); while (cont.children.length > els.length) cont.removeChild(cont.lastChild); }
    function maj() {
      ranger(pileEl, pile.map(function (n) { return n.el; }));
      iles = iles.filter(function (I) { if (!I.l.length) I.el.remove(); return I.l.length; });
      iles.forEach(function (I) { ranger(I.el, I.at ? [I.at] : I.l.map(function (n) { return n.el; })); });
      tousC().forEach(function (c) { if (c.corps) ranger(c.corps, c.e.map(function (n) { return n.el; })); });
      vide.hidden = pile.length > 0; if (!pile.length) pileEl.appendChild(vide); bVider.disabled = fige || !pile.length && !iles.length;
      Array.prototype.forEach.call(zone.querySelectorAll('.choisi, .vise'), function (e) { if (!ouvert || ouvert.s !== e) e.classList.remove('choisi', 'vise'); });
      if (!fige && choisi && N[choisi] && N[choisi].el.isConnected) N[choisi].el.classList.add('choisi');
      if (!fige && vise && vise.n.places[vise.k]) vise.n.places[vise.k].classList.add('vise');
      tousC().forEach(function (c) { c.e.forEach(function (n) { tracer(n.el); }); tracer(c.el); }); iles.forEach(function (I) { if (I.k === 'S') I.l.forEach(function (n) { tracer(n.el); }); });
      varier(); caler(); aide('');
    }
    /* les groupes libres restent dans l'atelier et ne cachent ni la pile ni un autre groupe ; l'atelier s'agrandit vers le bas */
    function caler() {
      var L = zone.clientWidth, z = zone.getBoundingClientRect(), bas = 0, pris = []; if (!L) return;
      function cadre(e) { var b = e.getBoundingClientRect(); return { g: b.left - z.left, h: b.top - z.top, d: b.right - z.left, b: b.bottom - z.top }; }
      [chapeau].concat(pile.length ? pile.map(function (c) { return c.el; }) : [vide], [outils]).forEach(function (e) { var c = cadre(e); pris.push(c); bas = Math.max(bas, c.b); });
      iles.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (I) {
        var w = I.el.offsetWidth, h = I.el.offsetHeight, x = Math.max(6, Math.min(I.x, L - w - 8)), y = Math.max(6, I.y);
        for (var tour = 0; tour < 24; tour++) {
          var o = pris.filter(function (c) { return x < c.d + 8 && x + w > c.g - 8 && y < c.b + 8 && y + h > c.h - 8; })[0]; if (!o) break;
          var dx = o.d + 14 - x, dy = o.b + 14 - y; if (dx < dy && o.d + 14 + w <= L - 8) x = o.d + 14; else y = o.b + 14;
        }
        I.x = x; I.y = y; I.el.style.left = x + 'px'; I.el.style.top = y + 'px'; pris.push({ g: x, h: y, d: x + w, b: y + h }); bas = Math.max(bas, y + h);
      });
      zone.style.minHeight = Math.ceil(bas + (iles.length || pile.length ? 110 : 40)) + 'px';
    }
    function aide(t) { aideEl.textContent = t; aideEl.hidden = !t; }
    function effacer() { Array.prototype.forEach.call(box.querySelectorAll('.qs-faux, .qs-trop, .qs-trou-vide, .qa-lu'), function (e) { e.classList.remove('qs-faux', 'qs-trop', 'qs-trou-vide', 'qa-lu'); }); }
    function montrer(n) { var r = n.el.getBoundingClientRect(), bas = empile() ? cats.getBoundingClientRect().top : innerHeight; if (r.bottom > bas - 16) window.scrollBy({ top: r.bottom - bas + 40, behavior: 'smooth' }); }
    function montrerVise() {                         // téléphone : la prochaine place à remplir ne reste pas cachée sous la palette
      var e = vise && !fige && empile() && vise.n.places[vise.k]; if (!e || !e.isConnected) return; var r = e.getBoundingClientRect(), bas = cats.getBoundingClientRect().top; if (r.bottom > bas - 12 && r.top < innerHeight) window.scrollBy({ top: r.bottom - bas + 60, behavior: 'smooth' });
    }
    function empile() { return getComputedStyle(box).getPropertyValue('--qa-empile').trim() === '1'; }

    /* ---- glisser ---- */
    function ecouter(e, quoi) {
      e.addEventListener('pointerdown', function (ev) {
        if (fige || glisse || (ev.button != null && ev.button > 0)) return;
        if (ev.target.closest('.qa-bloc, .qa-atome') !== e) return;                              // le plus intérieur
        if (e.classList.contains('qa-bloc') && ev.target.closest('.qa-zone') && ev.target.closest('button.qa-menu, .qa-trou') && e.contains(ev.target.closest('button.qa-menu, .qa-trou')) && !(e.classList.contains('qa-rond') && ev.target.closest('.qa-trou').contains(e))) return;
        var o = quoi(); glisse = { e: e, o: o, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, doigt: ev.pointerType === 'touch', ev: ev };
        try { e.setPointerCapture(ev.pointerId); } catch (x) {}
        if (glisse.doigt && !(o.a || o.t && P.blocs[o.t].rond || o.n && o.n.D.rond)) glisse.attente = setTimeout(function () { if (glisse && !glisse.fantome) { if (navigator.vibrate) try { navigator.vibrate(12); } catch (x) {} partir(); } }, 190);
      });
      e.addEventListener('pointermove', function (ev) {
        var g = glisse; if (!g || g.e !== e || ev.pointerId !== g.id) return; g.x = ev.clientX; g.y = ev.clientY;
        if (!g.fantome) { var d = Math.hypot(g.x - g.x0, g.y - g.y0); if (g.attente != null) { if (d > 9) finir(false); return; } if (d < 5) return; partir(); }
        ev.preventDefault(); suivre();
      });
      e.addEventListener('pointerup', function (ev) {
        var g = glisse; if (!g || g.e !== e || ev.pointerId !== g.id) return;
        if (g.fantome) { finir(true); ev.stopPropagation(); return; }
        clearTimeout(g.attente); setTimeout(function () { glisse = null; }, 0); glisse = null; toucher(g.o, ev);
      });
      e.addEventListener('click', function (ev) { if (ev.target.closest('.qa-bloc, .qa-atome') === e && e.classList.contains('qa-atome')) ev.stopPropagation(); });
      e.addEventListener('pointercancel', function () { if (glisse && glisse.e === e) finir(false); });
      e.addEventListener('touchmove', function (ev) { if (glisse && glisse.fantome && ev.cancelable) ev.preventDefault(); }, { passive: false });
      e.addEventListener('contextmenu', function (ev) { if (glisse) ev.preventDefault(); });
    }
    function partir() {
      var g = glisse, o = g.o, r = g.e.getBoundingClientRect(); clearTimeout(g.attente); g.attente = null; fermer(); effacer(); vise = null; aide('');
      g.dx = g.x0 - r.left; g.dy = g.y0 - r.top; g.neuf = !!(o.t || o.a && !o.de);
      var D = o.t ? P.blocs[o.t] : o.n ? o.n.D : null; g.rond = !D || D.rond; g.C = D && (D.c || D.h); g.lot = o.n ? suite(o.n) : [];
      var els = g.lot.length ? g.lot.map(function (n) { return n.el; }) : [g.e], fin = els[els.length - 1].getBoundingClientRect(); g.els = els; g.w = r.width; g.h = fin.bottom - r.top;
      g.fantome = el('div', 'qs-fantome qa-fantome'); g.fantome.style.width = (Math.ceil(Math.max.apply(null, els.map(function (e) { return e.getBoundingClientRect().width; }))) + 1) + 'px'; g.fantome.style.fontSize = getComputedStyle(g.e).fontSize;
      els.forEach(function (e) { var c = e.cloneNode(true); c.classList.remove('choisi'); c.removeAttribute('tabindex'); g.fantome.appendChild(c); });
      box.classList.add('qa-glisse'); box.style.minHeight = box.offsetHeight + 'px'; if (!g.neuf) els.forEach(function (e) { e.classList.add(g.rond ? 'qs-pris' : 'qs-parti'); });
      document.body.appendChild(g.fantome); document.body.classList.add('qs-en-cours');
      if (!g.rond) {
        if (!g.neuf && pile.length && pile[0] === o.n) { pileEl.appendChild(vide); vide.hidden = false; }
        g.places = [];                               // où le groupe peut s'accrocher : sous « Début », dans un « Je sais que », ou à un groupe libre
        var ajoute = function (l, cont, C, I) {
          var rc = cont.getBoundingClientRect(), y = rc.top + 2, reste = l.filter(function (n) { return g.lot.indexOf(n) < 0; }); if (I && !reste.length) return;
          reste.forEach(function (n, i) { var b = n.el.getBoundingClientRect(); g.places.push({ l: l, c: C, i: i, x: rc.left + scrollX, y: (I && !i ? b.top - g.h : b.top) + scrollY, avant: n.el, cont: cont }); y = b.bottom; });
          g.places.push({ l: l, c: C, i: reste.length, x: rc.left + scrollX, y: y + scrollY, avant: null, cont: cont });
        };
        if (g.C) ajoute(pile, pileEl, null); else tousC().forEach(function (n) { if (n.corps && g.lot.indexOf(n) < 0) ajoute(n.e, n.corps, n); });
        iles.forEach(function (I) { if (I.k === (g.C ? 'C' : 'S')) ajoute(I.l, I.el, null, I); });
        ombre.style.setProperty('--qs-large', Math.max(90, Math.min(r.width, 420)) + 'px');
      }
      suivre();
    }
    function suivre() {
      var g = glisse; if (!g || !g.fantome) return; var o = g.o;
      g.fantome.style.transform = 'translate(' + (g.x - g.dx) + 'px,' + (g.y - g.dy) + 'px)';
      function sur(e, m) { var b = e.getBoundingClientRect(); m = m || 0; return b.width && g.x > b.left - m && g.x < b.right + m && g.y > b.top - m && g.y < b.bottom + m; }
      var a = zone.getBoundingClientRect(), surPal = sur(palette) || sur(bVider, 4); g.jeter = surPal; g.dedans = !surPal && !sur(cats) && sur(zone, 12);
      if (g.rond) {
        var mieux = null, md = 34, x = o.t ? { t: o.t } : o.n || o.a;
        Array.prototype.forEach.call(zone.querySelectorAll('.qa-trou'), function (t) {
          t.classList.remove('vise'); if (g.e.contains(t)) return; var h = N[t.closest('.qa-bloc').dataset.u]; if (!h || !va(h.D.p[+t.dataset.k], x)) return;
          var r = t.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - g.x, 0, g.x - r.right), Math.max(r.top - g.y, 0, g.y - r.bottom)) - (t.querySelector('.qa-trou') ? 0 : .5);
          if (d < md) { md = d; mieux = { n: h, k: +t.dataset.k, s: t }; }
        });
        g.trou = surPal ? null : mieux; if (g.trou) g.trou.s.classList.add('vise');
      } else {                                       // aimanté seulement près d'un emplacement ; ailleurs, le bloc reste où on le lâche
        var gx = g.x - g.dx, gy = g.y - g.dy, best = null, bd = Infinity;
        if (g.dedans) g.places.forEach(function (p) {
          var dy = Math.abs(gy - (p.y - scrollY)), dx = Math.abs(gx - (p.x - scrollX)), d = dy + .45 * dx, dessus = p.c ? sur(p.c.el) : p.l === pile && !vide.hidden && sur(vide);
          if ((dy <= 46 && dx <= 120 || dessus) && d < bd) { bd = d; best = p; }
        });
        if (best !== g.place) { g.place = best; if (best) best.cont.insertBefore(ombre, best.avant); else ombre.remove(); }
      }
      palette.classList.toggle('qa-corbeille', surPal && !g.neuf); bVider.classList.toggle('qa-jette', !g.neuf && sur(bVider, 4));
      var bas = empile() ? Math.min(innerHeight, cats.getBoundingClientRect().top) : innerHeight, v = 0;
      if (g.x > a.left && g.x < a.right) { if (g.y < 96 && a.top < 60) v = -9; else if (g.y > bas - 46 && g.y < bas + (empile() ? 0 : 60) && a.bottom > bas + 6) v = 9; }
      if (v && !g.defile) g.defile = setInterval(function () { if (!glisse || !glisse.v) return; window.scrollBy({ top: glisse.v, behavior: 'instant' }); suivre(); }, 16);
      g.v = v; if (!v && g.defile) { clearInterval(g.defile); g.defile = null; }
    }
    function finir(poser) {
      var g = glisse; if (!g) return; clearTimeout(g.attente); clearInterval(g.defile); glisse = null;
      if (!g.fantome) return;
      var f = g.fantome.getBoundingClientRect(), z = zone.getBoundingClientRect(), o = g.o, n = o.n, bouge = [], X = f.left - z.left - zone.clientLeft, Y = f.top - z.top - zone.clientTop;
      ombre.remove(); box.style.minHeight = ''; g.els.forEach(function (e) { e.classList.remove('qs-parti', 'qs-pris'); }); palette.classList.remove('qa-corbeille'); bVider.classList.remove('qa-jette'); document.body.classList.remove('qs-en-cours'); box.classList.remove('qa-glisse');
      if (poser && g.rond) {
        var x = o.t ? null : n || o.a, de = o.de || n && (n.pere || ileDe(n) && { ile: ileDe(n) }), I;
        if (g.trou) {
          var t = g.trou, avant = t.n.v[t.k]; if (!x) x = creer(o.t);
          if (!(de && de.n === t.n && de.k === t.k)) {
            if (de) oterAtome(de); if (avant != null) mettre(t.n, t.k, null); mettre(t.n, t.k, x);
            if (de && de.n && avant != null && va(de.n.D.p[de.k], avant)) mettre(de.n, de.k, avant); else if (avant && typeof avant === 'object') poserLibre([avant], X + 24, Y + 46);      // l'expression remplacée se pose à côté
          }
          suivante(t.n); bouge = [typeof x === 'object' ? x.el : t.s.firstChild];
        } else if (g.jeter) { if (de) { oterAtome(de); oublier(n ? [n] : []); } }
        else if (g.dedans) {
          if (de && de.ile) { I = de.ile; I.x = X; I.y = Y; } else { if (de) oterAtome(de); I = poserLibre([x || creer(o.t)], X, Y); }
          vise = null; choisi = I.at ? null : I.l[0].u; bouge = [I.at || I.l[0].el];
        }
      } else if (poser) {
        var lot = g.lot;
        if (g.place) {
          var p = g.place; if (g.neuf) lot = [creer(o.t)]; else lot.forEach(detacher);
          Array.prototype.splice.apply(p.l, [p.i, 0].concat(lot)); choisi = lot[0].u; dans = g.C ? lot.filter(function (m) { return m.D.c; }).pop() || dans : p.c; if (g.C) apres = lot[lot.length - 1]; var tr = trousDe(lot[0]); vise = tr[0] || null; effacer(); bouge = lot.map(function (m) { return m.el; });
        } else if (g.jeter) { if (!g.neuf) { lot.forEach(detacher); oublier(lot); } }
        else if (g.dedans) {
          var J = !g.neuf && ileDe(n); if (J && J.l[0] === n) { J.x = X; J.y = Y; effacer(); } else { if (g.neuf) lot = [creer(o.t)]; else lot.forEach(detacher); poserLibre(lot, X, Y); }
          choisi = lot[0].u; dans = g.C ? lot.filter(function (m) { return m.D.c; }).pop() || null : null; vise = trousDe(lot[0])[0] || null; bouge = lot.map(function (m) { return m.el; });
        }
      }
      maj(); g.fantome.remove(); var r = bouge[0] && bouge[0].getBoundingClientRect();
      if (r && r.width && bouge[0].animate && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) bouge.forEach(function (e) { e.animate([{ transform: 'translate(' + (f.left - r.left) + 'px,' + (f.top - r.top) + 'px)' }, { transform: 'none' }], { duration: 140, easing: 'cubic-bezier(.2,.9,.3,1.15)' }); });
    }

    /* ---- montage ---- */
    function batir(x) {                               // réponse → bloc
      var n = creer(x[0]); (x[1] || []).forEach(function (v, k) { if (v == null) return; if (n.D.p[k].m) { n.v[k] = v; peindre(n, k); } else mettre(n, k, Array.isArray(v) ? batir(v) : v); });
      n.e = (x[2] || []).map(batir); return n;
    }
    function lire(n) { var v = n.v.map(function (v) { return v && typeof v === 'object' ? lire(v).slice(0, 2) : v; }), p = n.D.p; if (p.length && p[p.length - 1].m === 'sens' && v[v.length - 1] === 'le') v.pop(); return [n.t, v, n.e.map(lire)]; }      // ⩽ : sens par défaut, non écrit
    function parRang() { var o = []; pile.forEach(function (c) { o.push(c); c.e.forEach(function (n) { o.push(n); }); }); return o; }
    function toutRetirer() { pile = []; iles.forEach(function (I) { I.el.remove(); }); iles = []; dans = apres = null; choisi = null; vise = null; effacer(); }
    bVider.addEventListener('click', function () { if (fige) return; fermer(); toutRetirer(); maj(); });
    bGo.addEventListener('click', function () { if (!fige && ctx && ctx.valider) { fermer(); ctx.valider(); } });
    if (suivi) { suivi.observe(chapeau); var large = 0; new ResizeObserver(function () { if (zone.clientWidth !== large) { large = zone.clientWidth; if (iles.length) caler(); } }).observe(zone); }
    rendre(palette); activer('rais'); if (q.depart) pile = q.depart.map(batir); dans = dernier(); maj();
    var bSol = null;
    return {
      el: box, lire: function () { fermer(); var l = pile.map(lire); if (iles.length) l.libres = iles.length; return l; }, poser: function (sol) { toutRetirer(); pile = (sol || []).map(batir); dans = dernier(); maj(); },
      marquer: function (r) {
        effacer(); var l = parRang();
        if (r.bloc != null && l[r.bloc]) {
          l.forEach(function (n, i) { if (i < r.bloc && !r.gris) { n.el.style.setProperty('--qs-i', i); n.el.classList.add('qa-lu'); } });
          var n = l[r.bloc]; n.el.style.setProperty('--qs-i', r.bloc); n.el.classList.add(r.gris ? 'qs-trou-vide' : 'qs-faux'); var b = n.el.getBoundingClientRect(); if (b.top < 80 || b.top > innerHeight - 120) n.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        (r.trop || []).forEach(function (k) { if (l[k]) l[k].el.classList.add('qs-trop'); });
        if (r.etat === 'juste') { box.classList.add('qa-reussi'); l.forEach(function (n, i) { n.el.style.setProperty('--qs-i', i); n.el.classList.add('qa-lu'); }); }
      },
      figer: function () { fige = true; choisi = vise = null; fermer(); box.classList.add('qa-fige'); maj(); },
      apresCorrection: function () {
        if (bSol || box.classList.contains('qa-reussi')) return;
        bSol = el('button', 'qs-lien qs-solution', 'Voir les blocs s’assembler'); bSol.type = 'button'; zone.appendChild(bSol);
        bSol.addEventListener('click', function () {
          if (box._film) return; toutRetirer(); maj(); var gel = fige, pas = []; fige = true;
          q.solution.forEach(function (c) { pas.push([c[0], c[1], []]); (c[2] || []).forEach(function (x) { pas.push(x); }); });
          (function tour() { if (!pas.length) { box._film = null; fige = gel; maj(); return; } var x = pas.shift(), n = batir(x); if (sorte(n) === 'C') pile.push(n); else pile[pile.length - 1].e.push(n); maj(); n.el.classList.add('qa-lu'); n.el.style.setProperty('--qs-i', 0); box._film = setTimeout(tour, 620); })();
        });
      }
    };
  }

  function saisiePour(q, ctx) {
    switch (q.type) {
      case 'qcm': return saisieQcm(q, ctx);
      case 'vf': return saisieVf(q, ctx);
      case 'associer': return saisieAssocier(q, ctx);
      case 'tableau': case 'arbre': return saisieGrille(q, ctx);
      case 'cases': return saisieCases(q, ctx);
      case 'exercice': return saisieExercice(q, ctx);
      case 'scratch': return saisieScratch(q, ctx);
      case 'atelier': return saisieAtelier(q, ctx);
      case 'signes': case 'variations': return saisieSV(q, ctx);
      default: return saisieExpr(q, ctx);
    }
  }

  /* ----- figures dessinées par le moteur : tableau à double entrée, arbre pondéré ----- */
  /* mode 'saisie' : cases MathLive (o.champ(k, aria)) ; 'lecture' : emplacement vide en pointillés ; 'correction' :
     emplacement en pointillés où la valeur o.valeur(k) s'écrira (en rouge) à son étape (o.slots[k] = { el, val }). */
  function contenuCase(v, mode, o, aria) {
    var k = caseDe(v);
    if (k < 0) return null;
    if (mode === 'saisie') return o.champ(k, aria);
    if (mode === 'rapport') return o.rapport(k, aria);   // notes.html (rapport détaillé d'un quiz noté)
    if (mode === 'correction') {
      var s = el('span', 'qz-slot'), val = el('span', 'qz-val qv-e', '\\(' + o.valeur(k) + '\\)');
      val.dataset.case = k; val.dataset.tex = o.valeur(k);
      s.appendChild(el('span', 'qz-slot-vide')); s.appendChild(val); o.slots[k] = { el: s, val: val };
      return s;
    }
    return el('span', 'qz-vide-slot');
  }
  function figuresLecture(q, cont, toutes) {   // arbre / tableau sous l'énoncé, en lecture seule (toutes : ceux à compléter aussi)
    if (q.arbre && (toutes || q.type !== 'arbre')) cont.appendChild(dessinerArbre(q.arbre, 'lecture').el);
    if (q.tableau && (toutes || q.type !== 'tableau')) cont.appendChild(dessinerTableau(q.tableau, 'lecture').el);
  }
  function dessinerTableau(t, mode, o) {
    o = o || {}; o.slots = o.slots || [];
    var cadre = el('div', 'qz-tab-cadre'), tab = el('table', 'qz-tab' + (t.totaux ? ' qz-avec-totaux' : '')), R = t.lignes.length;
    // 6 colonnes ou plus (tableau d'état d'un programme : k, u et 4 tours de boucle, quiz TERM CH02, 19 nov. 2026) : sur téléphone,
    // cases plus compactes (site.css) pour que le tableau tienne dans l'écran sans défiler
    if (Math.max.apply(null, t.lignes.map(function (l) { return l.length; })) >= 6) tab.classList.add('qz-tab-serre');
    t.lignes.forEach(function (ligne, i) {
      var tr = el('tr'), C = ligne.length;
      ligne.forEach(function (c, j) {
        var tete = i === 0 || j === 0, td = el(tete ? 'th' : 'td');
        if (tete) td.setAttribute('scope', i === 0 ? 'col' : 'row');
        if (i === 0 && j === 0 && !String(c).trim()) td.className = 'qz-coin';
        if (t.totaux && (i === R - 1 || j === C - 1)) td.classList.add('qz-total');
        var x = contenuCase(c, mode, o, 'Case ' + [texteSimple(ligne[0]), texteSimple(t.lignes[0][j])].filter(Boolean).join(', '));
        if (x) { td.appendChild(x); td.classList.add('qz-case'); } else td.innerHTML = celluleHTML(c);
        tr.appendChild(td);
      });
      tab.appendChild(tr);
    });
    cadre.appendChild(tab);
    return { el: cadre, slots: o.slots };
  }

  /* Arbre pondéré HORIZONTAL, comme dans le livret de M. Colin : racine (point noir) à gauche, nœuds dans des cercles,
     probabilité au milieu de la branche, au-dessus d'une branche qui monte, au-dessous d'une branche qui descend.
     Traits en SVG, étiquettes en HTML positionnées (cases MathLive comprises). La mise en page se refait quand une
     étiquette change de taille (saisie, polices) : écarts choisis pour qu'aucune étiquette ne touche une autre, un
     nœud ou une branche (une étiquette peut glisser le long de sa branche si le milieu est trop serré). */
  var POS_BRANCHE = [0.5, 0.42, 0.58, 0.34, 0.66, 0.74];
  function boite(l, t, r, b) { return { l: l, t: t, r: r, b: b }; }
  function chevauche(a, b) { return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b; }
  function segmentCoupe(p, q, b) {              // le segment [pq] rencontre-t-il la boîte b ? (Liang–Barsky)
    var t0 = 0, t1 = 1, dx = q.x - p.x, dy = q.y - p.y, P = [-dx, dx, -dy, dy], Q = [p.x - b.l, b.r - p.x, p.y - b.t, b.b - p.y];
    for (var i = 0; i < 4; i++) {
      if (P[i] === 0) { if (Q[i] < 0) return false; continue; }
      var r = Q[i] / P[i];
      if (P[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return true;
  }
  function dessinerArbre(a, mode, o) {
    o = o || {}; o.slots = o.slots || [];
    var cadre = el('div', 'qz-arbre-cadre'), zone = el('div', 'qz-arbre'), svg = svgEl('svg', { class: 'qz-arbre-traits', 'aria-hidden': 'true', focusable: 'false' });
    zone.setAttribute('role', 'group'); zone.setAttribute('aria-label', 'Arbre pondéré');
    zone.appendChild(svg); cadre.appendChild(zone);
    var racine = { prof: 0, enfants: [], racine: true }, noeuds = [], aretes = [], feuilles = [];
    (function construire(parent, bs, prof) {
      (bs || []).forEach(function (b) {
        var nd = { prof: prof, enfants: [], b: b, parent: parent, nom: texteSimple(b.nom) };
        parent.enfants.push(nd); noeuds.push(nd);
        if (b.branches && b.branches.length) construire(nd, b.branches, prof + 1); else feuilles.push(nd);
      });
    })(racine, a.branches, 1);
    var profMax = feuilles.reduce(function (m, f) { return Math.max(m, f.prof); }, 1);
    var point = el('span', 'qz-racine'); zone.appendChild(point);
    var file = racine.enfants.slice();            // ordre de lecture (et de tabulation) : niveau par niveau, de haut en bas
    while (file.length) {
      var nd = file.shift(), p = String(nd.b.p == null ? '' : nd.b.p).trim(), ar = { de: nd.parent, vers: nd, lab: null };
      var x = contenuCase(p, mode, o, 'Probabilité de la branche ' + (nd.parent.racine ? 'vers ' : 'de ' + nd.parent.nom + ' vers ') + nd.nom);
      if (x || p) { ar.lab = el('span', 'qz-proba' + (x ? ' qz-proba-case' : '')); if (x) ar.lab.appendChild(x); else ar.lab.innerHTML = '\\(' + p + '\\)'; zone.appendChild(ar.lab); }
      nd.el = el('span', 'qz-noeud'); nd.t = el('span', 'qz-noeud-t', '\\(' + nd.b.nom + '\\)'); nd.el.appendChild(nd.t); zone.appendChild(nd.el);
      aretes.push(ar);
      file = file.concat(nd.enfants);
    }
    if (a.chemins) feuilles.forEach(function (f, i) {
      var v = a.chemins[i]; if (v == null || !String(v).trim()) return;
      var e = el('span', 'qz-chemin'), nom = a.cheminsNoms && a.cheminsNoms[i];
      if (nom) e.appendChild(el('span', 'qz-chemin-nom', '\\(' + nom + '=\\)'));
      var c = contenuCase(v, mode, o, 'Probabilité du chemin ' + (nom ? texteSimple(nom) : 'n° ' + (i + 1)));
      e.appendChild(c || el('span', 'qz-chemin-val', '\\(' + v + '\\)'));
      f.chemin = e; zone.appendChild(e);
    });

    function taille(e) { var r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }
    function essai(R, dx, dy, smax, force) {
      feuilles.forEach(function (f, i) { f.y = i * dy; });
      (function posY(nd) { if (!nd.enfants.length) return; nd.enfants.forEach(posY); nd.y = (nd.enfants[0].y + nd.enfants[nd.enfants.length - 1].y) / 2; })(racine);
      var X = [0];                                // abscisses niveau par niveau : une branche ne monte (ou ne descend) pas plus que smax
      for (var d = 1; d <= profMax; d++) {
        var ecart = 0;
        noeuds.forEach(function (nd) { if (nd.prof === d) ecart = Math.max(ecart, Math.abs(nd.y - nd.parent.y)); });
        X[d] = X[d - 1] + Math.max(dx, Math.round(ecart / smax));
      }
      racine.x = 0; noeuds.forEach(function (nd) { nd.x = X[nd.prof]; });
      var col = X[profMax] + R + (smax > 1.2 ? 20 : smax > 0.8 ? 26 : 34), obst = [boite(-7, racine.y - 7, 7, racine.y + 7)], places = [];
      noeuds.forEach(function (nd) { obst.push(boite(nd.x - R - 1, nd.y - R - 1, nd.x + R + 1, nd.y + R + 1)); });
      var basChemin = -Infinity;
      for (var c = 0; c < feuilles.length; c++) {
        var f = feuilles[c]; if (!f.chemin) continue;
        if (!force && f.y - f.ch / 2 < basChemin + 4) return null;     // deux chemins voisins se touchent : plus d'écart
        obst.push(boite(col, f.y - f.ch / 2, col + f.cw, f.y + f.ch / 2)); basChemin = f.y + f.ch / 2;
      }
      aretes.forEach(function (ar) {
        var A = ar.de, B = ar.vers, ux = B.x - A.x, uy = B.y - A.y, l = Math.sqrt(ux * ux + uy * uy), r0 = A.racine ? 4.5 : R;
        ux /= l; uy /= l; ar.ux = ux; ar.uy = uy;
        ar.a = { x: A.x + ux * r0, y: A.y + uy * r0 }; ar.b = { x: B.x - ux * R, y: B.y - uy * R };
      });
      function libre(bx, ar) {
        var m = boite(bx.l - 2, bx.t - 2, bx.r + 2, bx.b + 2), j;
        for (j = 0; j < obst.length; j++) if (chevauche(m, obst[j])) return false;
        for (j = 0; j < places.length; j++) if (chevauche(m, places[j])) return false;
        for (j = 0; j < aretes.length; j++) if (aretes[j] !== ar && segmentCoupe(aretes[j].a, aretes[j].b, m)) return false;
        return true;
      }
      for (var i = 0; i < aretes.length; i++) {
        var ar = aretes[i]; if (!ar.lab) continue;
        var cotes = Math.abs(ar.uy) < 1e-6 ? [-1, 1] : [ar.uy < 0 ? -1 : 1], ok = false;   // -1 : au-dessus ; 1 : au-dessous
        for (var ci = 0; ci < cotes.length && !ok; ci++) for (var ti = 0; ti < POS_BRANCHE.length && !ok; ti++) {
          var t = POS_BRANCHE[ti], nx = cotes[ci] < 0 ? ar.uy : -ar.uy, ny = cotes[ci] < 0 ? -ar.ux : ar.ux;
          var mx = ar.a.x + (ar.b.x - ar.a.x) * t, my = ar.a.y + (ar.b.y - ar.a.y) * t;
          var d = ar.w / 2 * Math.abs(nx) + ar.h / 2 * Math.abs(ny) + 3, cx = mx + nx * d, cy = my + ny * d;
          var bx = boite(cx - ar.w / 2, cy - ar.h / 2, cx + ar.w / 2, cy + ar.h / 2);
          if (libre(bx, ar) || (force && ti === 0 && ci === 0)) { ar.cx = cx; ar.cy = cy; places.push(bx); ok = true; }
        }
        if (!ok) return null;
      }
      var x1 = X[profMax] + R + 5;
      aretes.forEach(function (ar) { if (ar.lab) x1 = Math.max(x1, ar.cx + ar.w / 2); });
      feuilles.forEach(function (f) { if (f.chemin) x1 = Math.max(x1, col + f.cw); });
      var x0 = -7;
      aretes.forEach(function (ar) { if (ar.lab) x0 = Math.min(x0, ar.cx - ar.w / 2); });
      return { R: R, col: col, dx: dx, dy: dy, smax: smax, largeur: x1 - x0 + 12 };
    }
    function appliquer(L) {
      var R = L.R, PAD = 6, x0 = -7, y0 = racine.y - 7, x1 = 7, y1 = racine.y + 7;
      function inclure(l, t, r, b) { x0 = Math.min(x0, l); y0 = Math.min(y0, t); x1 = Math.max(x1, r); y1 = Math.max(y1, b); }
      noeuds.forEach(function (nd) { inclure(nd.x - R - 2, nd.y - R - 2, nd.x + R + 5, nd.y + R + 6); });   // ombre portée comprise
      aretes.forEach(function (ar) { if (ar.lab) inclure(ar.cx - ar.w / 2, ar.cy - ar.h / 2, ar.cx + ar.w / 2, ar.cy + ar.h / 2); });
      feuilles.forEach(function (f) { if (f.chemin) inclure(L.col, f.y - f.ch / 2, L.col + f.cw, f.y + f.ch / 2); });
      var ox = PAD - x0, oy = PAD - y0, W = Math.ceil(x1 - x0 + 2 * PAD), H = Math.ceil(y1 - y0 + 2 * PAD);
      zone.style.width = W + 'px'; zone.style.height = H + 'px';
      svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      aretes.forEach(function (ar) { svg.appendChild(svgEl('line', { x1: ox + ar.a.x, y1: oy + ar.a.y, x2: ox + ar.b.x, y2: oy + ar.b.y, class: 'qz-trait' })); });
      feuilles.forEach(function (f) {                          // une petite flèche de la feuille vers son chemin
        if (!f.chemin) return;
        var xa = ox + f.x + R + 4, xb = ox + L.col - 5, y = oy + f.y;
        svg.appendChild(svgEl('path', { d: 'M' + xa + ' ' + y + 'H' + xb + 'M' + (xb - 5) + ' ' + (y - 3.5) + 'L' + xb + ' ' + y + 'L' + (xb - 5) + ' ' + (y + 3.5), class: 'qz-trait-chemin' }));
      });
      point.style.left = (ox - 4.5) + 'px'; point.style.top = (oy + racine.y - 4.5) + 'px';
      noeuds.forEach(function (nd) { var s = nd.el.style; s.left = (ox + nd.x - R) + 'px'; s.top = (oy + nd.y - R) + 'px'; s.width = s.height = 2 * R + 'px'; });
      aretes.forEach(function (ar) { if (ar.lab) { ar.lab.style.left = (ox + ar.cx - ar.w / 2) + 'px'; ar.lab.style.top = (oy + ar.cy - ar.h / 2) + 'px'; } });
      feuilles.forEach(function (f) { if (f.chemin) { f.chemin.style.left = (ox + L.col) + 'px'; f.chemin.style.top = (oy + f.y - f.ch / 2) + 'px'; } });
    }
    function mesurerChemins(empile) {             // empilé : le nom du chemin au-dessus de sa case (écran étroit)
      feuilles.forEach(function (f) { if (!f.chemin) return; f.chemin.classList.toggle('qz-chemin-empile', empile); var t = taille(f.chemin); f.cw = t.w; f.ch = t.h; });
    }
    function chercher(R, Hm, Wm, etroit, dispo) { // les paramètres de la mise en page retenue (sans chevauchement)
      var smax = etroit ? 1.05 : 0.72;            // téléphone : branches un peu plus pentues
      var dy0 = Math.max(2 * R + 12, Math.round(Hm) + 14), dx0 = Math.max(2 * R + (etroit ? 40 : 58), Math.round(2 * R + 0.8 * Math.min(Wm, 110) + (etroit ? 10 : 24))), L = null;
      for (var s = 0; s < 36 && !L; s++) for (var ix = 0; ix <= s && !L; ix++) L = essai(R, dx0 + 8 * ix, dy0 + 4 * (s - ix), smax);
      if (L && L.largeur > dispo) {               // trop large pour la place (téléphone, volet) : la plus étroite sans chevauchement,
        var serre = null;                         // branches plus courtes et plus pentues si besoin
        var dyMin = Math.max(2 * R + 6, Math.round(Hm) + 6);
        [smax, 1.35, 1.75, 2.2].forEach(function (sm) {
          if (serre && serre.largeur <= dispo) return;
          for (var dx = dx0; dx >= 2 * R + 20 && !(serre && serre.largeur <= dispo && serre.smax === sm); dx -= 6)
            for (var dy = dyMin; dy < dy0 + 56; dy += 4) {
              var M = essai(R, dx, dy, sm);
              if (M) { if (!serre || M.largeur < serre.largeur - 0.5 || (M.largeur <= dispo && serre.largeur > dispo)) serre = M; break; }
            }
        });
        if (serre && serre.largeur < L.largeur) L = serre;
      }
      return L || { R: R, dx: dx0 + 8 * 18, dy: dy0 + 4 * 18, smax: smax, largeur: Infinity, force: true };
    }
    function placer() {
      if (!zone.isConnected || !zone.getClientRects().length) return;
      var R = 16, Hm = 0, Wm = 0, vide = false, etroit = cadre.clientWidth < 520, dispo = cadre.clientWidth - 4;
      noeuds.forEach(function (nd) { var t = taille(nd.t); if (!t.w) vide = true; R = Math.max(R, Math.max(t.w, t.h) / 2 + 6); });
      aretes.forEach(function (ar) { if (!ar.lab) return; var t = taille(ar.lab); ar.w = t.w; ar.h = t.h; Hm = Math.max(Hm, t.h); Wm = Math.max(Wm, t.w); if (!t.w) vide = true; });
      if (vide) return;                           // pas encore affiché : on attendra
      R = Math.ceil(R);
      mesurerChemins(false);
      var L = chercher(R, Hm, Wm, etroit, dispo);
      if (L.largeur > dispo && feuilles.some(function (f) { return f.chemin && f.chemin.querySelector('.qz-chemin-nom'); })) {
        mesurerChemins(true);
        var L2 = chercher(R, Hm, Wm, etroit, dispo);
        if (L2.largeur < L.largeur - 1) L = L2; else mesurerChemins(false);
      }
      appliquer(essai(R, L.dx, L.dy, L.smax, L.force) || essai(R, L.dx, L.dy, L.smax, true));
      zone.classList.add('place');
    }
    var prevu = false;
    function planifier() { if (prevu) return; prevu = true; (window.requestAnimationFrame || setTimeout)(function () { prevu = false; placer(); }); }
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(planifier);
      noeuds.forEach(function (nd) { ro.observe(nd.t); });
      aretes.forEach(function (ar) { if (ar.lab) ro.observe(ar.lab); });
      feuilles.forEach(function (f) { if (f.chemin) ro.observe(f.chemin); });
    } else setTimeout(placer, 400);
    return { el: cadre, slots: o.slots, placer: placer };
  }

  /* ----- rappel de la question dans le volet (téléphone) : énoncé, figures, propositions ----- */
  function resumeChoix(q, s, cont) {
    if (q.type === 'qcm') {
      var ul = el('ul', 'qz-rappel-props'), ordre = (s && s.ordre) || q.propositions.map(function (_, i) { return i; });
      ordre.forEach(function (i, r) { ul.appendChild(el('li', '', '<b>' + LETTRES[r] + '.</b> ' + q.propositions[i])); });
      cont.appendChild(ul);
    } else if (q.type === 'associer') {
      var u2 = el('ul', 'qz-rappel-props'), od = (s && s.ordreD) || q.droite.map(function (_, j) { return j; });
      q.gauche.forEach(function (g) { u2.appendChild(el('li', '', g + ' → ?')); });
      cont.appendChild(u2); cont.appendChild(el('p', 'qz-rappel-choix', 'Choix : ' + od.map(function (j) { return q.droite[j]; }).join(' ; ')));
    } else if (q.type === 'vf') cont.appendChild(el('p', 'qz-rappel-choix', 'Vrai ou faux ?'));
  }
  function rappelQuestion(q, s) {                // dans l'ordre de la carte : énoncé, figure, arbre / tableau, suite de l'énoncé
    var z = el('div', 'qv-rappel-texte', q.enonce);
    if (q.figure) { var fi = el('figure', 'quiz-figure'), im = el('img'); im.src = srcFigure(q.figure); im.alt = q.figureAlt || 'Figure de la question'; fi.appendChild(im); z.appendChild(fi); }
    figuresLecture(q, z, true);
    if (q.enonceApres) z.appendChild(el('div', 'quiz-enonce-apres', q.enonceApres));
    resumeChoix(q, s, z);
    if (q.type === 'exercice') {
      var ol = el('ol', 'qz-rappel-parties');
      q.parties.forEach(function (pa, i) {
        var li = el('li', '', pa.enonce); figuresLecture(pa, li, true);
        if (pa.enonceApres) li.appendChild(el('div', 'quiz-enonce-apres', pa.enonceApres));
        resumeChoix(pa, s && s.parties && s.parties[i].s, li); ol.appendChild(li);
      });
      z.appendChild(ol);
    }
    return z;
  }

  /* ======================= 5 bis. Correction animée dans un volet ======================= */
  /* La correction d'une question (HTML : des <p> et des blocs \[\begin{aligned}…\end{aligned}\]) est découpée en ÉTAPES
     qui apparaissent une à une, comme dans les animations des corrections (charte § 3) : « A = » d'abord, l'expression
     au clic suivant ; chaque ligne d'un calcul aligné à son tour, les « = » restant alignés ; ce qui est du texte
     (l'énoncé, une phrase de raisonnement) s'affiche d'un coup. La figure de lecture, s'il y en a une, vient d'abord. */
  var REL = /^\s*(=|&lt;|&gt;|<|>|(?:\\leq?(?:slant)?|\\geq?(?:slant)?|\\approx|\\iff|\\Leftrightarrow|\\Longleftrightarrow|\\neq?)(?![a-zA-Z]))/;
  var MOTS = /c-à-d|[A-Za-zÀ-ÿ]{3,}|[,;:]\s*[A-Za-zÀ-ÿ]/;          // un morceau de texte qui ouvre une nouvelle étape (pas une unité « cm »)
  function couper(s, sep) {                     // découpe au niveau 0 des accolades ; « \{ », « \\ »… comptent pour une unité
    var morceaux = [], cur = '', d = 0;
    for (var i = 0; i < s.length; i++) {
      var u = s[i];
      if (u === '\\') {
        var cmd = /^\\(left|right|begin|end)(?![a-zA-Z])/.exec(s.substr(i, 7));
        if (cmd) { d += cmd[1] === 'left' || cmd[1] === 'begin' ? 1 : -1; cur += cmd[0]; i += cmd[0].length - 1; continue; }   // \left( … \right) : un seul bloc
        u = s.substr(i, 2); i++;
      }
      else if (u === '{') d++; else if (u === '}') d--;
      if (d === 0 && sep(u)) { morceaux.push(cur); cur = ''; } else cur += u;
    }
    morceaux.push(cur); return morceaux;
  }
  /* --- Couleurs : ce qui change d'un membre d'égalité au suivant (charte § 3 : surligner avant de transformer) ---
     Chaque membre est lu comme un arbre (somme, produit, fraction, résultat encadré, atome). On compare deux membres
     qui se suivent : la partie qui va changer est SURLIGNÉE à un clic à part (l'élève cherche), puis le membre suivant
     apparaît avec sa partie nouvelle surlignée de la même couleur ; les deux s'éteignent au clic d'après. Le signe
     devant un terme n'est jamais surligné. Si tout le membre change, rien n'est surligné (aucune information). */
  function jetonsTeX(s) {                       // jetons de niveau 0 : {…}, \left…\right…, \commande, caractère
    var r = [], i = 0;
    function finGroupe(j) { var d = 0; for (; j < s.length; j++) { if (s[j] === '\\') { j++; continue; } if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) return j + 1; } return s.length; }
    while (i < s.length) {
      var c = s[i], j, m;
      if (/\s/.test(c)) { i++; continue; }
      if (c === '{') { j = finGroupe(i); r.push({ t: s.slice(i, j), a: i, b: j }); i = j; continue; }
      if (c === '\\') {
        m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
        if (m[0] === '\\left') {
          var d = 0, re = /\\left|\\right/g, x; re.lastIndex = i; j = s.length;
          while ((x = re.exec(s))) { d += x[0] === '\\left' ? 1 : -1; if (d === 0) { var dl = /^\\right(\\[a-zA-Z]+|\\.|.)/.exec(s.slice(x.index)); j = x.index + (dl ? dl[0].length : 6); break; } }
          r.push({ t: s.slice(i, j), a: i, b: j }); i = j; continue;
        }
        r.push({ t: m[0], a: i, b: i + m[0].length }); i += m[0].length; continue;
      }
      r.push({ t: c, a: i, b: i + 1 }); i++;
    }
    return r;
  }
  var OPS = { '+': 1, '-': 1, '\\times': 1, '\\div': 1, '\\cdot': 1, '=': 1, '(': 1, '[': 1, '^': 1, '_': 1 };
  function sansAccolades(t) { return t[0] === '{' ? t.slice(1, -1) : t; }
  function arbreTeX(s) {
    var tx = s.trim(), j = jetonsTeX(tx), n = { tex: tx, cle: tx.replace(/\s+/g, ''), cls: null };
    if (!j.length) { n.k = 'atome'; return n; }
    function morceauxA(test) {                  // découpe aux jetons test() de niveau 0 (parenthèses comprises)
      var p = 0, parts = [], deb = 0, op = '', mal = false;
      j.forEach(function (x, i) {
        if (x.t === '(' || x.t === '[') p++; else if (x.t === ')' || x.t === ']') { p--; if (p < 0) mal = true; }
        if (p === 0 && test(x, i)) { parts.push({ op: op, s: tx.slice(deb, x.a) }); op = x.t; deb = x.b; }
      });
      if (mal || p !== 0) return null;
      parts.push({ op: op, s: tx.slice(deb) }); return parts;
    }
    var somme = morceauxA(function (x, i) { return (x.t === '+' || x.t === '-') && (i === 0 || !OPS[j[i - 1].t]); });
    if (somme && somme.length > 1) {
      if (!somme[0].s.trim()) somme.shift();    // signe en tête : il appartient au premier terme
      if (somme.length > 1 || somme[0].op) {
        n.k = 'somme'; n.items = somme.map(function (x) { return { signe: x.op, n: arbreTeX(x.s) }; });
        if (n.items.some(function (x) { return !x.n.cle; })) { n.k = 'atome'; delete n.items; }
        return n;
      }
    }
    var prod = morceauxA(function (x) { return x.t === '\\times' || x.t === '\\div' || x.t === '\\cdot'; });
    if (prod && prod.length > 1 && prod.every(function (x) { return x.s.trim(); })) { n.k = 'produit'; n.fac = prod.map(function (x) { return { op: x.op, n: arbreTeX(x.s) }; }); return n; }
    if (j.length === 3 && /^\\[dt]?frac$/.test(j[0].t)) { n.k = 'frac'; n.cmd = j[0].t; n.num = arbreTeX(sansAccolades(j[1].t)); n.den = arbreTeX(sansAccolades(j[2].t)); return n; }
    if (j.length === 2 && j[0].t === '\\boxed' && j[1].t[0] === '{') { n.k = 'boite'; n.c = arbreTeX(sansAccolades(j[1].t)); return n; }
    n.k = 'atome'; return n;
  }
  function texArbre(n) {
    var s;
    if (n.k === 'somme') s = n.items.map(function (x, i) { return (i || x.signe ? x.signe : '') + texArbre(x.n); }).join('');   // un « + » écrit en tête reste (« +∞ », 18 nov. 2026)
    else if (n.k === 'produit') s = n.fac.map(function (x, i) { return (i ? x.op + ' ' : '') + texArbre(x.n); }).join('');
    else if (n.k === 'frac') s = n.cmd + '{' + texArbre(n.num) + '}{' + texArbre(n.den) + '}';
    else if (n.k === 'boite') s = '\\boxed{' + texArbre(n.c) + '}';
    else s = n.tex;
    return n.cls ? '\\class{' + n.cls.join(' ') + '}{' + s + '}' : s;
  }
  function difference(a, b, o) {                // o.a : parties de a qui changent, o.b : ce qu'elles deviennent dans b
    if (a.cle === b.cle) return;
    if (a.k === 'boite' || b.k === 'boite') return difference(a.k === 'boite' ? a.c : a, b.k === 'boite' ? b.c : b, o);
    if (a.k === 'frac' && b.k === 'frac') { difference(a.num, b.num, o); difference(a.den, b.den, o); return; }
    if (a.k === 'produit' && b.k === 'produit' && a.fac.length === b.fac.length &&
        a.fac.every(function (x, i) { return x.op === b.fac[i].op; })) { a.fac.forEach(function (x, i) { difference(x.n, b.fac[i].n, o); }); return; }
    if (a.k === 'somme' && b.k === 'somme') {
      var cle = function (x) { return (x.signe === '-' ? '-' : '+') + x.n.cle; };
      var restA = a.items.slice(), restB = [];
      b.items.forEach(function (x) { var i = restA.map(cle).indexOf(cle(x)); if (i >= 0) restA.splice(i, 1); else restB.push(x); });
      if (restA.length === 1 && restB.length === 1) difference(restA[0].n, restB[0].n, o);
      else { restA.forEach(function (x) { o.a.push(x.n); }); restB.forEach(function (x) { o.b.push(x.n); }); }
      return;
    }
    o.a.push(a); o.b.push(b);
  }
  function racineUtile(n) { return n.k === 'boite' ? n.c : n; }
  function marquer(a, b, classe) {              // vrai si une partie seulement change : on la surligne
    var o = { a: [], b: [] }; difference(a, b, o);
    if (!o.a.length || !o.b.length) return false;
    var ra = racineUtile(a), rb = racineUtile(b);
    if (o.a.indexOf(ra) >= 0 || o.b.indexOf(rb) >= 0) return false;
    if (ra.k === 'somme' && ra.items.every(function (x) { return o.a.indexOf(x.n) >= 0; })) return false;
    o.a.concat(o.b).forEach(function (n) { (n.cls = n.cls || []).push('qv-c', classe); });
    return true;
  }
  /* Facteurs communs barrés d'une fraction (charte § 3 bis, M. Colin, 25 déc. 2026) : la décomposition s'écrit d'abord SANS les barres
     (l'élève cherche ce qui se simplifie), puis chaque clic trace en rouge UNE paire de barres, en haut et en bas, sur la même ligne (pas
     d'égalité en plus). Dans les banques : \\mathord{\\cancel{3}} (docs/quiz/simplifier.py) ; une barre écrite dans un \\textcolor (quiz de
     chapitre de Terminale) reste affichée avec sa ligne, comme avant. */
  function reBarre() { return /(\\textcolor\{[^{}]*\}\{\s*)?\\mathord\{\\cancel\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}\}/g; }
  function pairesBarres(tex) {                   // pour chaque facteur barré, dans l'ordre d'écriture : le numéro de sa paire
    var L = [], pile = [], attend = null, id = 0, i = 0, re = reBarre(), m = re.exec(tex), n = 0;
    if (!m) return null;
    while (i < tex.length) {
      if (m && i === m.index) {
        if (!m[1]) { for (var j = pile.length - 1; j >= 0 && !pile[j]; j--); L.push({ x: m[2], f: j >= 0 ? pile[j].id : 0, bas: j >= 0 && pile[j].bas, p: -1 }); }
        else pile.push(null);                     // l'accolade fermante du \\textcolor
        i += m[0].length; m = re.exec(tex); continue;
      }
      var c = /^\\([dt]?frac(?![a-zA-Z])|[a-zA-Z]+|.)/.exec(tex.substr(i, 24));
      if (c) { if (/frac$/.test(c[1])) attend = { id: ++id, bas: false }; i += c[0].length; continue; }
      if (tex[i] === '{') { pile.push(attend); attend = null; }
      else if (tex[i] === '}') { var f = pile.pop(); attend = f && !f.bas ? { id: f.id, bas: true } : null; }
      i++;
    }
    L.forEach(function (a, ia) {
      if (a.p >= 0) return;
      var libres = L.filter(function (b, ib) { return ib > ia && b.p < 0 && b.x === a.x; });
      var b = libres.filter(function (b) { return b.f === a.f && b.bas !== a.bas; })[0] || libres.filter(function (b) { return Math.abs(b.f - a.f) === 1 && b.bas !== a.bas || !a.f && !b.f; })[0];   // 3/2 × 4/3 : d'une fraction à la suivante ; hors fraction : x + 3 − 3
      if (b) { a.p = b.p = n; n++; }
    });
    var seuls = L.filter(function (a) { return a.p < 0; });         // vis-à-vis caché dans « ⋯ » : ensemble, au dernier clic
    seuls.forEach(function (a) { a.p = n; }); if (seuls.length) n++;
    return L.length ? { n: n, p: L.map(function (a) { return a.p; }) } : null;
  }
  function Chaine(ajouter, trans, majs) { this.aj = ajouter; this.trans = trans; this.majs = majs; this.prec = null; this.attente = null; this.membres = []; }
  Chaine.prototype.preparer = function (tex) {  // AVANT de prendre l'étape du membre : l'étape « on surligne » vient d'abord
    var n = arbreTeX(tex), t = null;
    if (this.prec && !this.prec.barres) {         // les barres ont déjà montré ce qui change
      var id = this.trans.length;
      if (marquer(this.prec.n, n, 'qv-t' + id)) { t = { id: id, pre: this.aj(), show: null }; this.trans.push(t); }
    }
    this.attente = { n: n, t: t };
  };
  Chaine.prototype.poser = function (span, avant, apres, k) {
    var a = this.attente; if (a.t) a.t.show = k;
    var m = { n: a.n, span: span, avant: avant || '', apres: apres || '' };
    this.membres.push(m); this.prec = m;
    var pb = this.majs ? pairesBarres(a.n.tex) : null;
    if (pb) {                                   // une paire de barres par clic, après la ligne
      var pas = []; for (var i = 0; i < pb.n; i++) pas.push(this.aj());
      m.barres = pb.p.map(function (p) { return pas[p]; });
      this.majs.push(function (e) {
        Array.prototype.forEach.call(span.querySelectorAll('.qv-b'), function (b) {
          var n = /\bqv-b(\d+)\b/.exec(b.getAttribute('class')); b.classList.toggle('vue', !!n && e >= +n[1]);
        });
      });
    }
  };
  Chaine.prototype.rompre = function () { this.prec = null; };
  Chaine.prototype.ecrire = function (D) {
    this.membres.forEach(function (m) {
      var t = texArbre(m.n), i = 0;
      if (m.barres) t = t.replace(reBarre(), function (tout, couleur, x) { return couleur ? tout : '\\class{qv-b qv-b' + m.barres[i++] + '}{' + x + '}'; });   // barre tracée par site.css : \\cancel laissait un blanc autour du nombre
      m.span.innerHTML = '\\(' + (D || '') + m.avant + t + m.apres + '\\)';
    });
  };
  function membresEgalite(m) {                  // « A=B=C » → [{tex:'A', apres:'=\;'}, …] ; un « = » en tête passe au membre suivant
    var t = couper(m, function (u) { return u === '='; }), r = [], report = '';
    t.forEach(function (x, i) {
      var der = i === t.length - 1;
      if (!x.trim() && !der) { report += '=\\;'; return; }
      r.push({ tex: x, avant: report, apres: der ? '' : '=\\;' }); report = '';
    });
    return r;
  }

  function morceau(parent, html, k, classe) {
    var s = el('span', 'qv-e' + (classe ? ' ' + classe : ''), html); s.dataset.e = k; parent.appendChild(s); return s;
  }
  function etapesParagraphe(html, ajouter, trans, majs) {
    var p = el('p', 'qv-p'), re = /\\\(([\s\S]*?)\\\)/g, m, dernier = 0, jetons = [];
    while ((m = re.exec(html))) { if (m.index > dernier) jetons.push({ t: html.slice(dernier, m.index) }); jetons.push({ m: m[1] }); dernier = re.lastIndex; }
    if (dernier < html.length) jetons.push({ t: html.slice(dernier) });
    // cur : le morceau de l'étape en cours ; suite : après une égalité, l'étape de son dernier membre (la phrase continue
    // dans un nouveau morceau de cette étape, HORS du conteneur insécable de l'égalité)
    var cur = null, suite = null, avecMaths = false, derniere = null;
    function nouvelle() { cur = morceau(p, '', ajouter()); suite = null; avecMaths = false; }
    function courante() { if (!cur) { if (suite != null) { cur = morceau(p, '', suite); suite = null; } else nouvelle(); } return cur; }
    jetons.forEach(function (j) {
      if (j.t != null) {
        var t = j.t, po = derniere && PONCT.exec(t);
        if (po) {                                    // la ponctuation reste avec la formule, dans la même étape (14 nov. 2026)
          var pt = document.createTextNode((po[1] ? ' ' : '') + po[2]);
          if (derniere.parentNode.classList.contains('qv-formule')) derniere.appendChild(pt);
          else { var w = el('span', 'qv-insec'); derniere.parentNode.insertBefore(w, derniere); w.appendChild(derniere); w.appendChild(pt); }
          t = t.slice(po[0].length);
        }
        derniere = null;
        if (!t) return;
        var cad = (cur || suite != null) && /^\s*c-à-d/.test(t);
        if (cad) p.appendChild(el('br'));            // une ligne « c-à-d » à la fois (charte § 3)
        if ((!cur && suite == null) || cad || (avecMaths && MOTS.test(t))) nouvelle();
        courante().insertAdjacentHTML('beforeend', cad ? t.replace(/^\s+/, '') : t);
      } else {
        var membres = membresEgalite(j.m), vrais = membres.filter(function (x) { return x.tex.trim(); }), ch = new Chaine(ajouter, trans, majs);
        if (vrais.length > 1) {
          // une égalité « P(B₁) = 0,45 » : ses membres restent ENSEMBLE sur la ligne (conteneur insécable, 14 nov. 2026),
          // chacun à son étape ; une égalité trop longue pour la ligne passe entière à la ligne suivante (réduite au besoin)
          var e0 = +courante().dataset.e, grp = el('span', 'qv-insec qv-formule'), k = e0;
          p.appendChild(grp); cur = null;
          vrais.forEach(function (x, i) {
            ch.preparer(x.tex);
            k = i === 0 ? e0 : ajouter();
            var sm = morceau(grp, '', k); ch.poser(sm, x.avant, x.apres, k); derniere = sm;
          });
          suite = k;
        } else if (vrais.length) {
          ch.preparer(vrais[0].tex);
          var sm = el('span'); courante().appendChild(sm); ch.poser(sm, vrais[0].avant, vrais[0].apres, +cur.dataset.e); derniere = sm;
        }
        ch.ecrire();
        // seul un CALCUL (égalité, résultat encadré) clôt l'étape ; un nom (« ABC », « B », « 5x ») reste dans la phrase
        if (membres.length > 1 || /\\boxed/.test(j.m)) avecMaths = true;
      }
    });
    return p;
  }
  /* Bloc aligné \[\begin{aligned} … \end{aligned}\] : une ligne par « \\ », colonnes « membre & =suite ».
     - « \iff membre &= … » : le « ⟺ » va dans sa propre colonne, à gauche (chaînes d'équivalences de Seconde, CH03) ;
     - « … && justification » : ce qu'on fait pour passer de la ligne précédente à celle-ci (« \times3 », « -5 »,
       « \div2 », « \text{on échange les membres} ») : écrit en ORANGE dans la marge de droite, ENTRE les deux lignes, avec
       une flèche courbe qui va de l'une à l'autre (charte § 4 et § 9, M. Colin 5 et 12 nov. 2026) ; elle apparaît à son
       propre clic, AVANT la ligne qu'elle justifie (l'élève cherche le résultat). */
  var PRE = /^\s*(\\iff|\\Leftrightarrow|\\Longleftrightarrow)(?![a-zA-Z])\s*/;
  function etapesAligne(tex, ajouter, trans, majs) {
    var g = el('div', 'qv-al'), ch = new Chaine(ajouter, trans, majs), D = '\\displaystyle ';
    var lignes = couper(tex, function (u) { return u === '\\\\'; }).map(function (ligne) {
      ligne = ligne.replace(/^\s*\[[^\]]*\]/, '');
      if (!ligne.trim()) return null;
      var cols = couper(ligne, function (u) { return u === '&'; }), just = null;
      if (cols.length >= 4 && !cols[2].trim()) { just = cols.slice(3).join(' ').trim(); cols = cols.slice(0, 2); }
      var lhs = cols.length > 1 ? cols[0] : '', pre = '';
      var mp = PRE.exec(lhs); if (mp) { pre = mp[1]; lhs = lhs.slice(mp[0].length); }
      return { cols: cols, lhs: lhs, pre: pre, just: just, rhs: cols.length > 1 ? cols.slice(1).join('\\quad ') : cols[0] };
    }).filter(Boolean);
    var avecPre = lignes.some(function (l) { return l.pre; }), justifs = [], prec = null;
    if (avecPre) g.classList.add('avec-pre');
    lignes.forEach(function (l) {
      var cellP = avecPre ? el('span', 'qv-pre') : null;
      var gauche = el('span', 'qv-g'), droite = el('span', 'qv-d' + (l.cols.length > 1 ? '' : ' plein'));
      if (cellP) g.appendChild(cellP);
      if (l.cols.length > 1) g.appendChild(gauche);
      g.appendChild(droite);
      if (l.just && prec) {                         // la justification d'abord, à son clic, puis la ligne
        var kj = ajouter(), lab = el('span', 'qv-just qv-e', justifHTML(l.just)), fl = el('span', 'qv-fl qv-e');
        lab.dataset.e = kj; fl.dataset.e = kj;
        fl.innerHTML = '<svg aria-hidden="true" focusable="false"><path/><path class="pointe"/></svg>';
        g.appendChild(fl); g.appendChild(lab);
        justifs.push({ lab: lab, fl: fl, de: prec, vers: droite, cells: [cellP, l.cols.length > 1 ? gauche : null, droite].filter(Boolean) });
      }
      var m = l.rhs.match(REL), rel = m ? m[1] : '', reste = m ? l.rhs.slice(m[0].length) : l.rhs, k = null, sp, sens = false;
      var ms = /^\s*\\sens\{([^{}]*)\}/.exec(l.rhs);   // \sens{<} : le symbole a changé de sens (en rouge)
      if (ms) { rel = ms[1]; reste = l.rhs.slice(ms[0].length); sens = true; }
      if (l.lhs.trim() || rel !== '=') ch.rompre();       // nouvelle expression, ou relation qui n'est pas une égalité
      if (l.lhs.trim()) {
        ch.preparer(l.lhs); k = ajouter(); sp = morceau(gauche, '', k); ch.poser(sp, '', '', k);
        if (l.pre) morceau(cellP, '\\(\\Leftrightarrow\\)', k);
      }
      var membres = membresEgalite(reste).filter(function (x) { return x.tex.trim(); });
      if (rel) {
        if (k == null) { if (membres.length) ch.preparer(membres[0].tex); k = ajouter(); if (l.pre) morceau(cellP, '\\(\\Leftrightarrow\\)', k); }
        morceau(droite, '\\(' + D + '\\;' + rel + '\\;\\)', k, 'qv-rel' + (sens ? ' qv-sens' : ''));
      }
      var suite = !l.lhs.trim() && k != null;           // « &= … » : le « = » vient avec ce qui le suit
      membres.forEach(function (x, i) {
        if (!(suite && i === 0)) { ch.preparer(x.tex); k = ajouter(); }
        sp = morceau(droite, '', k); ch.poser(sp, x.avant, x.apres, k);
      });
      prec = droite;
    });
    ch.ecrire(D);
    if (justifs.length) { g.classList.add('avec-just'); g._justifs = justifs; g._droites = Array.prototype.slice.call(g.querySelectorAll('.qv-d')); }
    return g;
  }
  function justifHTML(j) {                      // « \\div2\\text{ : le sens change} » : le texte peut aller à la ligne
    var out = '', re = /\\text\{([^{}]*)\}/g, m, d = 0;
    function maths(x) { x = x.trim().replace(/\\dfrac/g, '\\frac'); if (x) out += '\\(' + x + '\\)'; }   // fractions petites dans la marge
    while ((m = re.exec(j))) { maths(j.slice(d, m.index)); out += m[1].replace(/&/g, '&amp;').replace(/</g, '&lt;'); d = re.lastIndex; }
    maths(j.slice(d));
    return out;
  }
  function bordEcrit(d, R, g) {                 // bord droit de ce qui est ÉCRIT dans un membre (la cellule s'étire sur la colonne ;
    var mx = d.getBoundingClientRect().left;    // un radical ou un exposant peut dépasser la boîte de son morceau)
    Array.prototype.forEach.call(d.querySelectorAll('span'), function (e) {
      if (e.closest('.ML__sr-only')) return;
      var r = e.getBoundingClientRect(); if (r.width && r.height) mx = Math.max(mx, r.right);
    });
    return mx - R.left + g.scrollLeft;
  }
  /* Un calcul trop large pour le volet (téléphone) : ni défilement ni calcul coupé (charte § 2 : « baisser la taille du
     texte ») : la taille du bloc baisse jusqu'à ce qu'il tienne ; quand la marge de droite ne laisse pas assez de place aux
     justifications (« ×3 », « on échange les membres »), elles passent SOUS la ligne qu'elles précèdent (14 nov. 2026).
     Une formule d'une phrase plus large que le volet est réduite de même. */
  /* « Réduire les animations » (réglage du téléphone) : site.css donne alors à TOUT une transition de 0,01 ms ; la taille mesurée juste
     après un changement était l'ancienne, et un calcul un peu trop large tombait à la moitié de sa taille (23 déc. 2026). */
  (function () { var s = document.createElement('style'); s.textContent = '@media (prefers-reduced-motion: reduce) { .quiz-volet .qv-corps, .quiz-volet .qv-corps *, .qz-prop-txt, .qz-prop-txt *, .quiz-enonce *, .quiz-enonce-apres *, .qz-partie-enonce *, .qv-rappel-texte * { transition: none !important; } }'; document.head.appendChild(s); })();
  function ajusterLargeurs(racine, force) {
    Array.prototype.forEach.call(racine.querySelectorAll('.qv-al, .qv-disp'), function (g) {
      var W = g.clientWidth; if (!W || (g._ajuste === W && !force)) return;
      g.style.fontSize = ''; g.classList.remove('qv-dessous');
      if (g._justifs) g._justifs.forEach(function (j) {       // positions d'avant oubliées : elles fausseraient la mesure
        j.cells.forEach(function (c) { c.style.paddingTop = ''; });
        j.lab.style.left = j.fl.style.left = '0px'; j.lab.style.maxWidth = ''; j.lab.style.fontSize = ''; j.lab.style.width = '';
      });
      var f = 1;
      function deborde() { return g.scrollWidth > g.clientWidth + 1; }
      function reduire(min) { for (var i = 0; i < 4 && deborde() && f > min + 0.001; i++) { f = Math.max(min, f * g.clientWidth / g.scrollWidth * 0.985); g.style.fontSize = f.toFixed(3) + 'em'; } }
      function margeManque() {                    // une justification n'a pas la place dans la marge : 44 px au moins, et son
        var R = g.getBoundingClientRect();        // plus long mot (ou sa formule, qui ne se coupe pas) doit y tenir
        return g._justifs.some(function (j) {
          var m = g.clientWidth + g.scrollLeft - Math.max(bordEcrit(j.de, R, g), bordEcrit(j.vers, R, g)) - 46;
          j.lab.style.width = 'min-content'; var mot = j.lab.offsetWidth; j.lab.style.width = '';
          return m < Math.max(44, mot);
        });
      }
      reduire(g._justifs ? 0.8 : 0.5);
      if (g._justifs && (deborde() || margeManque())) { f = 1; g.style.fontSize = ''; g.classList.add('qv-dessous'); reduire(0.5); }
      g._ajuste = W;
    });
    // développement pas à pas (TERM CH02) : un morceau d'un seul tenant plus large que sa ligne (une fraction dont le
    // numérateur est développé) est réduit jusqu'à tenir ; les autres passent à la ligne entre deux morceaux
    Array.prototype.forEach.call(racine.querySelectorAll('.qv-dev'), function (g) {
      var W = g.clientWidth; if (!W || (g._ajuste === W && !force)) return;
      var ms = Array.prototype.slice.call(g.querySelectorAll('.qv-dp'));
      ms.forEach(function (x) { x.style.fontSize = ''; });
      ms.forEach(function (x) {
        if (x.classList.contains('qv-dj')) return;                 // les justifications ensuite : elles prennent la place qui reste
        var c = x.closest('.qv-dc'), cw = c && c.clientWidth, w = x.getBoundingClientRect().width;
        if (cw && w > cw) x.style.fontSize = Math.max(0.55, cw / w * 0.97).toFixed(3) + 'em';
      });
      // justification « car … » au bout d'une ligne (contre-relecture du 19 nov. 2026) : passée sous la ligne, elle restait dans la
      // colonne des membres de droite et pouvait déborder du volet sur téléphone ; dans une grille à membres de gauche, elle va alors
      // sous la ligne entière (toute la largeur, calée à droite) ; trop large, elle rétrécit (taille de base .82em, comme la marge)
      ms.forEach(function (x) {
        if (!x.classList.contains('qv-dj')) return;
        var c = x._cellule || x.closest('.qv-dc'), row = c && c.closest('.qv-dl'); if (!c || !row) return;
        x._cellule = c;
        if (x.parentNode !== c) c.appendChild(x);                 // remise au bout de sa ligne : la largeur a pu changer
        x.classList.remove('qv-dj-dessous');
        var av = x.previousElementSibling;
        if (av && x.getBoundingClientRect().top >= av.getBoundingClientRect().bottom - 2 && row.parentNode.classList.contains('qv-dev-g')) {
          row.appendChild(x); x.classList.add('qv-dj-dessous');
        }
        var box = (x.parentNode === row ? row : c).getBoundingClientRect(), w = x.scrollWidth;
        var dispo = x.parentNode === row ? box.width - 2 : box.right - x.getBoundingClientRect().left - 2;
        if (w > dispo + 1) x.style.fontSize = (Math.max(0.6, dispo / w) * 0.82).toFixed(3) + 'em';
      });
      g._ajuste = W;
    });
    Array.prototype.forEach.call(racine.querySelectorAll('.qv-p'), function (p) {
      var W = p.clientWidth; if (!W || (p._ajuste === W && !force)) return;
      Array.prototype.forEach.call(p.querySelectorAll('.qv-insec'), function (q) { q.style.fontSize = ''; });
      Array.prototype.forEach.call(p.querySelectorAll('.ML__sr-only'), function (sr) { sr.parentNode.style.fontSize = ''; });
      Array.prototype.forEach.call(p.querySelectorAll('.qv-insec'), function (q) {     // égalité insécable : réduite en entier
        if (q.parentNode.closest && q.parentNode.closest('.qv-insec')) return;
        var w = q.getBoundingClientRect().width; if (w > W) q.style.fontSize = Math.max(0.5, W / w * 0.98).toFixed(3) + 'em';
      });
      Array.prototype.forEach.call(p.querySelectorAll('.ML__sr-only'), function (sr) {
        var fo = sr.parentNode; if (fo.closest('.qv-insec')) return;
        var w = fo.getBoundingClientRect().width; if (w > W) fo.style.fontSize = Math.max(0.5, W / w * 0.98).toFixed(3) + 'em';
      });
      espacerFractions(p);
      p._ajuste = W;
    });
  }
  /* Une fraction empilée dans une phrase (« \(P(A)=\dfrac{1}{3}\) ») : MathLive ne réserve pas toute sa hauteur dans la
     ligne, si bien qu'elle chevaucherait la ligne du dessus ou du dessous. Sa formule devient un bloc en ligne, avec juste
     ce qu'il faut de marge pour couvrir son encre (+ 4 px) : seules les lignes qui portent une fraction s'écartent. */
  function espacerFractions(racine) {
    var vus = [];
    Array.prototype.forEach.call(racine.querySelectorAll('.ML__mfrac'), function (fr) {
      var lat = fr.closest('.ML__latex'), f = lat && lat.parentNode;
      if (!f || vus.indexOf(f) >= 0 || f.closest('.qz-arbre, .qz-tab, .qv-al, .qv-disp')) return; vus.push(f);   // figures et calculs : à part
      f.classList.add('qv-frac'); f.style.paddingTop = f.style.paddingBottom = '';
      var R = f.getBoundingClientRect(), t = Infinity, b = -Infinity, bloc = f.parentElement.closest('p, li, div, td, button');
      if (bloc && R.width > bloc.clientWidth) { f.classList.remove('qv-frac'); return; }   // plus large que la ligne : elle garde ses coupures
      Array.prototype.forEach.call(lat.querySelectorAll('*'), function (e) {
        if (e.children.length) return;
        var x = e.getBoundingClientRect(); if (!x.width || !x.height) return;
        t = Math.min(t, x.top); b = Math.max(b, x.bottom);
      });
      if (t === Infinity || !R.height) return;
      f.style.paddingTop = Math.max(0, Math.ceil(R.top - t + 4)) + 'px';
      f.style.paddingBottom = Math.max(0, Math.ceil(b - R.bottom + 4)) + 'px';
    });
  }
  function espacerCarte(c, force) {             // les fractions de l'énoncé d'une question affichée (une fois par largeur)
    var W = c.clientWidth; if (!W || (c._frac === W && !force)) return;
    c._frac = W; espacerFractions(c);
  }
  var espaceTour = 0;
  window.addEventListener('resize', function () {
    cancelAnimationFrame(espaceTour);
    espaceTour = requestAnimationFrame(function () { Array.prototype.forEach.call(document.querySelectorAll('.quiz-carte:not([hidden])'), function (c) { espacerCarte(c); }); });
  });
  function justifsDessous(g) {                  // la marge manque : sous la ligne précédente, une petite flèche vers la ligne suivante
    var R = g.getBoundingClientRect(), W = g.clientWidth;
    g._justifs.forEach(function (j) {           // le texte va à droite de la flèche s'il y tient, sinon à gauche, sinon du côté le plus large
      var b = j.vers.getBoundingClientRect(), x = b.left - R.left + g.scrollLeft, dr = W - (x + 22) - 2, ga = x - 6;
      j.lab.style.fontSize = ''; j.lab.style.transform = 'none'; j.lab.style.maxWidth = Math.max(60, W - 34) + 'px';
      var w = j.lab.offsetWidth, cote = w <= dr ? 'd' : w <= ga ? 'g' : (dr >= ga ? 'd' : 'g'), place = Math.max(60, cote === 'd' ? dr : ga);
      if (w > place) {
        j.lab.style.maxWidth = place + 'px';
        if (j.lab.scrollWidth > place + 1) j.lab.style.fontSize = (Math.max(0.6, place / j.lab.scrollWidth) * 0.82).toFixed(3) + 'em';
      }
      j._x = x; j._cote = cote;
      var hl = j.lab.offsetHeight;
      j.cells.forEach(function (c) { c.style.paddingTop = (hl + 8) + 'px'; });
    });
    R = g.getBoundingClientRect();
    g._justifs.forEach(function (j) {
      var a = j.de.getBoundingClientRect(), b = j.vers.getBoundingClientRect(), x = j._x;
      var y1 = a.bottom - R.top - 2, y2 = b.top - R.top + parseFloat(j.vers.style.paddingTop || 0) + 4, h = Math.max(14, y2 - y1), svg = j.fl.firstChild;
      j.fl.style.left = x + 'px'; j.fl.style.top = y1 + 'px'; j.fl.style.width = '18px'; j.fl.style.height = h + 'px';
      svg.setAttribute('width', 18); svg.setAttribute('height', h); svg.setAttribute('viewBox', '0 0 18 ' + h);
      svg.firstChild.setAttribute('d', 'M9 1 C 2 ' + (h * 0.35).toFixed(1) + ', 2 ' + (h * 0.65).toFixed(1) + ', 9 ' + h);
      svg.lastChild.setAttribute('d', 'M9 ' + h + ' l -6 -5 M9 ' + h + ' l 3.5 -7');
      j.lab.style.left = (j._cote === 'd' ? x + 22 : Math.max(0, x - 4 - j.lab.offsetWidth)) + 'px';
      j.lab.style.top = (b.top - R.top + 3) + 'px';
    });
  }
  function placerJustifs(racine) {              // flèches de la marge : après mise en page (positions réelles)
    Array.prototype.forEach.call(racine.querySelectorAll('.qv-al.avec-just'), function (g) {
      var R = g.getBoundingClientRect(); if (!R.width) return;
      if (g.classList.contains('qv-dessous')) { justifsDessous(g); return; }
      function bord(d) { return bordEcrit(d, R, g); }
      var bas = -Infinity;                       // une justification ne chevauche jamais la précédente
      g._justifs.forEach(function (j) {
        var x = Math.max(bord(j.de), bord(j.vers)) + 12;   // la flèche longe les deux lignes qu'elle relie
        var a = j.de.getBoundingClientRect(), b = j.vers.getBoundingClientRect();
        var y1 = (a.top + a.bottom) / 2 - R.top + 3, y2 = (b.top + b.bottom) / 2 - R.top - 3, h = Math.max(14, y2 - y1), bo = 20;
        var svg = j.fl.firstChild;
        j.fl.style.left = x + 'px'; j.fl.style.top = y1 + 'px'; j.fl.style.width = (bo + 6) + 'px'; j.fl.style.height = h + 'px';
        svg.setAttribute('width', bo + 6); svg.setAttribute('height', h); svg.setAttribute('viewBox', '0 0 ' + (bo + 6) + ' ' + h);
        svg.firstChild.setAttribute('d', 'M2 0 C ' + (bo + 2) + ' 2, ' + (bo + 2) + ' ' + (h - 2) + ', 4 ' + h);
        svg.lastChild.setAttribute('d', 'M4 ' + h + ' l 7 -6.5 M4 ' + h + ' l 9.5 1.5');
        j.lab.style.left = (x + bo + 10) + 'px'; j.lab.style.transform = '';
        var place = Math.max(44, g.clientWidth + g.scrollLeft - (x + bo + 10) - 4);   // reste dans la largeur visible
        j.lab.style.maxWidth = place + 'px'; j.lab.style.fontSize = '';
        if (j.lab.scrollWidth > place + 1)          // une formule qui ne se coupe pas (« 100 > 0 ») : on la rétrécit un peu
          j.lab.style.fontSize = (Math.max(0.6, place / j.lab.scrollWidth) * 0.82).toFixed(3) + 'em';
        var hl = j.lab.offsetHeight, c = y1 + h / 2;
        if (c - hl / 2 < bas + 4) c = bas + 4 + hl / 2;
        j.lab.style.top = c + 'px'; bas = c + hl / 2;
      });
    });
  }
  /* ---- Développement pas à pas (q.dev, écrit par l'atelier : generer.py) — M. Colin, 14 nov. 2026 ----
     Comme dans les corrections du site (charte § 3 et § 4) : l'expression de l'énoncé seule ; le post-it jaune « On
     utilise » de chaque identité remarquable à son propre clic, puis « avec a = … » et « et b = … » à leurs clics (a et b
     surlignés dans l'expression) ; le développement terme par terme ; un « − » (ou un facteur) distribué avec une flèche
     rouge par terme, le produit au clic suivant ; les termes semblables surlignés par groupe (x² violet, x vert,
     constantes orange), ceux qui s'annulent barrés en rouge ; le résultat encadré. Chaque terme est un morceau à part :
     une longue ligne passe à la ligne entre deux termes, rien ne déborde du volet.
     d = { l: [[{i, t}, …], …]  lignes (la première : l'expression de l'énoncé ; les suivantes commencent par « = ») ;
           n: [{i, apres, t, l: [html…], titre}]  post-it, posés sous la ligne « apres » (titre : « On utilise » par défaut,
              « On factorise par » pour une factorisation) ;
           s: [[action, …], …]  une entrée par clic : ['v', morceau…] fait apparaître ; ['n', note] ; ['nl', note, rang] ;
              ['h', marque, couleur] … ['hx', marque…] surlignage (c0 orange, c1 vert, c2 violet ; pastilles des
              factorisations : c3 bleu ciel pour le facteur commun, c4 rose et c5 pêche pour les autres facteurs) ; ['f', de, vers, 'bas'?]
              flèche, jusqu'à ['fx'] ; ['x', morceau…] barré en rouge ; ['c', ligne] cadre du résultat }
     Une marque est posée dans le TeX d'un morceau : \class{qv-c qv-m-<id>}{…} (le cœur d'un terme, jamais son signe).
     Morceau {i, t, g} : les morceaux de même groupe g (une parenthèse entière) ne sont jamais coupés par un retour à la
     ligne (15 nov. 2026). d.g = {ligne: {i, t}} : membre de gauche d'une ligne (« 9 = 3² donc b = 3 », « 2ab = … »),
     dans une colonne alignée, révélé par ['v', i] à son propre clic ; le « = » vient avec le premier morceau de droite.
     Ajouts du quiz TERM CH02 (18 nov. 2026, distributivité fléchée partout, charte § 11.2) :
     - SOUS-MORCEAU \class{qv-sub qv-s-<id>}{…} dans le TeX d'un morceau (un terme d'un NUMÉRATEUR, qui ne peut pas être
       un morceau à part) : ['v', <id>] le fait apparaître à son clic ; le morceau qui le porte (la fraction, son trait et
       son dénominateur) apparaît avec son premier sous-morceau ; ['x', <id>] le barre ;
     - morceau {i, t, j: 1} : justification de la ligne (« HR ») en orange au bout de la ligne, à son clic, avant la ligne ;
     - ['f', de, vers, 'haut2'] : flèche bleue PAR-DESSUS, plus haute (2ᵉ facteur dans un numérateur : par-dessous, elle
       couperait le trait de fraction) ;
     - ['c', ligne] sur une ligne sans membre de gauche d'un développement à membres de gauche : cadre à la taille de ce
       qui est écrit (la cellule de la grille s'étire sur toute la largeur). */
  function etapesDev(d, ajouter, trans, majs) {
    var g = el('div', 'qv-dev'), P = {}, N = {}, C = [], ouverts = {}, fl = [], barres = [], cadres = [], ligneDe = {}, SUB = {};
    var gauche = d.g || {}, avecG = Object.keys(gauche).length > 0;   // membres de gauche (lignes « 9 = 3² », « 2ab = … »)
    // mot de liaison devant un membre de gauche (quiz TERM CH02, 19 nov. 2026, hérédité selon la charte § 4 : « On a : uₖ₊₁ = … »,
    // « c-à-d (d’après HR) uₖ₊₁ = … », « c-à-d uₖ₊₁ = … ») : g[ligne].x, texte dans sa propre colonne, qui vient avec le membre
    var avecX = Object.keys(gauche).some(function (c) { return gauche[c].x; });
    if (avecG) g.classList.add('qv-dev-g');
    if (avecX) g.classList.add('qv-dev-x');
    d.l.forEach(function (L, i) {
      var aEg = i > 0 || !!gauche[i];
      var row = el('div', 'qv-dl' + (aEg ? '' : ' qv-dl0')), eg = el('span', 'qv-deg' + (aEg ? ' qv-e' : ''), aEg ? '\\(=\\)' : ''), c = el('span', 'qv-dc');
      if (avecG) {
        var lg = el('span', 'qv-dlg'), sx = null;
        if (avecX) { var lx = el('span', 'qv-dlx'); if (gauche[i] && gauche[i].x) { sx = el('span', 'qv-dpx qv-e', gauche[i].x); lx.appendChild(sx); } row.appendChild(lx); }
        if (gauche[i]) { var sl = el('span', 'qv-dp qv-e', '\\(' + gauche[i].t + '\\)'); sl.dataset.ligne = i; sl.dataset.gauche = '1'; sl._x = sx; P[gauche[i].i] = sl; lg.appendChild(sl); }
        row.appendChild(lg);
      }
      row.appendChild(eg); row.appendChild(c); g.appendChild(row); C.push({ row: row, eg: eg, c: c });
      var groupes = {}, jus = [];               // morceaux d'un même groupe (p.g) : jamais coupés par un retour à la ligne
      L.forEach(function (p, j) {
        if (p.j) { var sj = el('span', 'qv-dp qv-dj qv-e', p.t); sj.dataset.ligne = i; sj.dataset.just = '1'; P[p.i] = sj; jus.push(sj); return; }   // « HR » : posée après le garde-fou
        var ouvrant = j && /[([]\s*$/.test(L[j - 1].t);                             // juste après « ( » ou « [ » : un signe de début de terme, pas d'opération
        var t = p.t, sg = j && !ouvrant ? /^(\\class\{[^{}]*\}\{[+-]\}|[+=-])/.exec(t) : null;   // un signe (ou un « = ») entre deux morceaux : espacé
        if (sg) t = sg[1] + '\\:' + t.slice(sg[1].length);                              // comme une opération (morceaux séparés)
        var s = el('span', 'qv-dp qv-e' + (sg ? ' qv-dps' : ''), '\\(' + t + '\\)'); s.dataset.ligne = i; P[p.i] = s;
        var nu = p.t.replace(/\\class\{[^{}]*\}/g, '');                              // un terme « court » : ni somme entre parenthèses, ni texte
        if (!/\\text|\([^()]*[+-][^()]*\)/.test(nu)) s.dataset.court = '1';
        if (p.g) { if (!groupes[p.g]) { groupes[p.g] = el('span', 'qv-dgr'); c.appendChild(groupes[p.g]); } groupes[p.g].appendChild(s); }
        else c.appendChild(s);
        (p.t.match(/qv-m-[\w-]+/g) || []).forEach(function (m) { ligneDe[m.slice(5)] = i; });
        (p.t.match(/qv-s-[\w-]+/g) || []).forEach(function (m) { SUB[m.slice(5)] = { p: s, k: null }; });   // termes d'un numérateur
      });
      // garde-fou (15 nov. 2026) : le dernier morceau d'une ligne n'est jamais laissé seul à la ligne : collé au précédent
      var kids = c.children, der = kids[kids.length - 1], avant = kids[kids.length - 2];
      var seul = der && (der.classList.contains('qv-dgr') ? (der.children.length === 1 ? der.firstElementChild : null) : der);
      if (seul && avant && seul.dataset.court) {                                      // un terme court (« − 4 », « + 12 », « − 1² »)
        if (avant.classList.contains('qv-dgr')) avant.appendChild(seul);             // dans le groupe qui précède
        else { var colle = el('span', 'qv-dgr'); c.insertBefore(colle, avant); colle.appendChild(avant); colle.appendChild(seul); }
        if (der !== seul) c.removeChild(der);
      }
      jus.forEach(function (sj) { c.appendChild(sj); });
      var ns = (d.n || []).filter(function (x) { return x.apres === i; });
      if (ns.length) {
        var bloc = el('div', 'qv-notes');
        ns.forEach(function (x) {
          var o = el('div', 'qv-note qv-e', '<span class="qv-note-t">' + (x.titre || 'On utilise') + '</span><span class="qv-note-id">\\(' + x.t + '\\)</span>'), lg = [];
          (x.l || []).forEach(function (t) { var e = el('span', 'qv-note-l qv-e', t); o.appendChild(e); lg.push(e); });
          N[x.i] = { el: o, l: lg }; bloc.appendChild(o);
        });
        g.appendChild(bloc);
      }
    });
    d.s.forEach(function (acts) {
      var k = ajouter();
      acts.forEach(function (a) {
        var t = a[0], r = a.slice(1);
        if (t === 'v') r.forEach(function (id) {
          var p = P[id], sb = !p && SUB[id];
          if (sb) { sb.k = k; p = sb.p; if (p.dataset.e) return; }      // un terme d'un numérateur : la fraction vient avec le premier
          p.dataset.e = k; if (p._x) p._x.dataset.e = k; var L = C[+p.dataset.ligne];
          if (!p.dataset.gauche && !p.dataset.just && L.eg.classList.contains('qv-e') && !L.eg.dataset.e) L.eg.dataset.e = k;
        });
        else if (t === 'n') N[r[0]].el.dataset.e = k;
        else if (t === 'nx') N[r[0]].el.dataset.f = k;                     // le post-it s'en va (le suivant prend sa place)
        else if (t === 'nl') N[r[0]].l[r[1]].dataset.e = k;
        else if (t === 'h') { var o = { id: trans.length, sel: 'qv-m-' + r[0], c: r[1], pre: k, show: Infinity }; trans.push(o); ouverts[r[0]] = o; }
        else if (t === 'hx') r.forEach(function (id) { if (ouverts[id]) { ouverts[id].show = k - 1; delete ouverts[id]; } });
        else if (t === 'f') {                           // ['f', de, vers, sens, étiquette] : étiquette « ×10 » en rouge au sommet (19 nov. 2026)
          var lab = r[3] || null;
          fl.push({ de: r[0], vers: r[1], bas: r[2] === 'bas', haut2: r[2] === 'haut2' || (!!lab && r[2] !== 'bas'), lab: lab, k0: k, k1: Infinity });
          C[ligneDe[r[1]]].row.classList.add(r[2] === 'bas' ? (lab ? 'avec-fl-bas2' : 'avec-fl-bas') : r[2] === 'haut2' || lab ? 'avec-fl2' : 'avec-fl');   // de la place pour la flèche
        }
        else if (t === 'fx') fl.forEach(function (f) { if (f.k1 === Infinity) f.k1 = k - 1; });
        else if (t === 'x') r.forEach(function (id) { barres.push({ p: P[id], id: id, k0: k }); });
        // avec un membre de gauche : toute l'égalité encadrée ; une ligne sans membre de gauche d'une grille alignée : ce qui est écrit
        else if (t === 'c') {
          cadres.push(gauche[r[0]] ? { ligne: C[r[0]].row, k0: k } : avecG ? { ligne: C[r[0]].c, k0: k } : { c: C[r[0]].c, k0: k });
          C[r[0]].row.classList.add('qv-dl-cadre');     // place du cadre réservée dès le début : rien ne bouge quand il apparaît
        }
      });
    });
    var svg = svgEl('svg', { class: 'qv-dev-fl', 'aria-hidden': 'true', focusable: 'false' }); g.appendChild(svg);
    majs.push(function (k, anime) {
      var H = g.getBoundingClientRect(); if (!H.width) return;
      fl.forEach(function (f) {                   // flèches de distributivité : du cœur du facteur au cœur du terme
        if (k < f.k0 || k > f.k1) { if (f.el) { f.el.remove(); f.el = null; } return; }
        var a = g.querySelector('.qv-m-' + f.de), b = g.querySelector('.qv-m-' + f.vers), A = a && boiteEncre(a), B = b && boiteEncre(b);
        if (!A || !B) return;
        var x1 = (A.l + A.r) / 2 - H.left, x2 = (B.l + B.r) / 2 - H.left, s = f.bas ? 1 : -1;
        var y1 = (f.bas ? A.b + 3 : A.t - 3) - H.top, y2 = (f.bas ? B.b + 3 : B.t - 3) - H.top;
        var h = f.lab ? Math.min(34, 20 + Math.abs(x2 - x1) * 0.15) : f.haut2 ? Math.min(46, 24 + Math.abs(x2 - x1) * 0.22) : Math.min(30, 11 + Math.abs(x2 - x1) * 0.17), ym = (f.bas ? Math.max(y1, y2) : Math.min(y1, y2)) + s * h;
        var neuve = !f.el;
        if (neuve) {
          f.el = svgEl('g', { class: 'qv-dfl' + (f.lab ? ' fois' : f.bas ? ' bas' : f.haut2 ? ' bleu' : '') });
          f.el.appendChild(svgEl('path', { class: 'tige' })); f.el.appendChild(svgEl('path', { class: 'pointe' })); svg.appendChild(f.el);
          if (f.lab) { f.t = svgEl('text', { class: 'qv-dfl-lab', 'text-anchor': 'middle' }); f.t.textContent = f.lab; f.el.appendChild(f.t); }
        }
        var tige = f.el.firstChild, pointe = f.el.childNodes[1];
        tige.setAttribute('d', 'M' + x1 + ' ' + y1 + ' C' + x1 + ' ' + ym + ',' + x2 + ' ' + ym + ',' + x2 + ' ' + y2);
        pointe.setAttribute('d', 'M' + (x2 - 5) + ' ' + (y2 + s * 7) + ' L' + x2 + ' ' + y2 + ' L' + (x2 + 5) + ' ' + (y2 + s * 7));
        if (f.t) {                                    // l'étiquette au sommet de l'arc (sommet de la courbe de Bézier : t = 1/2)
          var ys = 0.125 * (y1 + y2) + 0.75 * ym;
          f.t.setAttribute('x', ((x1 + x2) / 2).toFixed(1)); f.t.setAttribute('y', (f.bas ? ys + 15 : ys - 5).toFixed(1));
        }
        if (neuve && anime && k === f.k0) {        // la flèche se TRACE du facteur vers le terme, la pointe à l'arrivée
          var L = tige.getTotalLength ? tige.getTotalLength() : 200;
          f.el.style.setProperty('--L', L.toFixed(1)); f.el.classList.add('trace');
        }
      });
      Object.keys(SUB).forEach(function (id) {   // termes d'un numérateur : chacun à son clic (place gardée : rien ne bouge)
        var sb = SUB[id], vu = sb.k != null && k >= sb.k;
        Array.prototype.forEach.call(g.querySelectorAll('.qv-s-' + id), function (x) {
          var avant = x.classList.contains('vu');
          x.classList.toggle('vu', vu);
          if (vu && !avant && anime && k === sb.k) { var o = calque(x, g, 'qv-eclair', 2); if (o) o.addEventListener('animationend', function () { o.remove(); }); }
        });
      });
      barres.forEach(function (b) {               // termes qui s'annulent : barrés en rouge
        if (k < b.k0) { if (b.o) { b.o.remove(); b.o = null; } return; }
        var e = b.p || g.querySelector('.qv-s-' + b.id); if (e) b.o = calque(e, g, 'qv-raye', 1, b.o);
      });
      cadres.forEach(function (c) {
        if (c.c) { c.c.classList.toggle('qv-cadre', k >= c.k0); return; }
        // égalité « gauche = droite » : cadre à la taille de ce qui est écrit (la ligne occupe toute la grille)
        if (k < c.k0) { if (c.o) { c.o.remove(); c.o = null; } return; }
        var u = null;                                // union de l'encre des morceaux (pas des cellules de la grille)
        Array.prototype.forEach.call(c.ligne.querySelectorAll('.qv-dp:not(.qv-dj), .qv-deg'), function (x) {
          var b = boiteEncre(x); if (!b) return;
          u = u ? { l: Math.min(u.l, b.l), t: Math.min(u.t, b.t), r: Math.max(u.r, b.r), b: Math.max(u.b, b.b) } : b;
        });
        if (!u) return;
        if (!c.o) { c.o = el('span', 'qv-cadre-calque'); g.appendChild(c.o); }
        c.o.style.left = (u.l - H.left - 6) + 'px'; c.o.style.top = (u.t - H.top - 5) + 'px';
        c.o.style.width = (u.r - u.l + 12) + 'px'; c.o.style.height = (u.b - u.t + 10) + 'px';
      });
    });
    return g;
  }
  /* Le tableau attendu, tracé pas à pas : la ligne des x (avec les intitulés), puis, s'il y en a, la ligne du signe (les
     traits, puis un signe par clic), la ligne des variations (l'image de départ, puis une flèche et son image par clic),
     et (q.convexite, quiz TERM CH05) la ligne « convexité de f » : un mot par clic, convexe en vert, concave en bleu,
     comme dans les tableaux de M. Colin. */
  /* Variable de la ligne des abscisses d'un tableau de signes / de variations (quiz TERM CH06, 9 déc. 2026 : « t » d'un sujet
     du bac) : q.labelX, une lettre (indice permis : « t », « x_0 ») ; toute autre écriture (paquet d'un quiz noté) : « x ». */
  function lettreX(q) { var v = q && q.labelX; return typeof v === 'string' && /^[a-zA-Z](?:_\{?[a-zA-Z0-9]{1,3}\}?)?$/.test(v) ? v : 'x'; }
  function tableauCorrection(q, ajouter) {
    var vari = q.type === 'variations', ls = vari ? q.ligneSigne : q.ligne, b = q.bornes || [-Infinity, Infinity], xs = [b[0]].concat(q.valeurs, [b[1]]), n = q.valeurs.length;
    var cadre = el('div', 'quiz-tab-cadre qv-tab-cadre'), t = el('div', 'quiz-tab qv-tab' + (vari ? ' quiz-var' : '') + (vari && ls ? ' quiz-var-signe' : '') + (q.convexite ? ' qv-avec-cvx' : ''));
    // une valeur de x en fraction (3π/2) : la ligne des x prend de la marge en haut et en bas (elle touchait le bord de la case)
    if (xs.some(function (x) { return /\\d?frac/.test(texTableau(x)); })) t.classList.add('qv-tab-xfrac');
    var cols = ['max-content'];
    for (var c = 0; c < 2 * n + 3; c++) cols.push(c % 2 === 0 ? 'auto' : 'minmax(1.8em, 1fr)');
    t.style.gridTemplateColumns = cols.join(' ');
    function cellule(cls, html, k, clsE) {
      var c = el('div', 'tcell ' + cls);
      if (html != null) { var e = el('span', 'qv-e' + (clsE ? ' ' + clsE : ''), html); e.dataset.e = k; c.appendChild(e); }
      t.appendChild(c); return c;
    }
    var k1 = ajouter(), i, k;
    cellule('tlab tx', '\\(' + lettreX(q) + '\\)', k1);
    xs.forEach(function (x, j) { cellule('tx tval', '\\(' + texTableau(x) + '\\)', k1); if (j < xs.length - 1) cellule('tx tint', null); });
    function ligneSignes(L, cls, label, note) {
      var lab = cellule('tlab' + cls + (note ? ' tnote' : ''), label, note ? ajouter() : k1);   // avec une justification : l'étiquette à son clic,
      if (note) { var e = el('span', 'qv-e qv-tnote', note); e.dataset.e = ajouter(); lab.appendChild(e); }   // puis la justification
      var kt = ajouter();                           // les traits (0, double barre) d'abord, puis un signe par clic
      cellule('tval tvide' + cls, null);
      for (var i2 = 0; i2 <= n; i2++) {
        var sg = L.signes[i2];                      // une case laissée vide (rapport d'un quiz noté) : « ? »
        cellule('tint' + cls, '\\(' + (sg === '−' || sg === '-' ? '-' : sg === '+' ? '+' : '?') + '\\)', ajouter(), 'qv-signe');
        if (i2 < n) {
          var tc = cellule('tval ttrait' + cls, null), tr = el('div', 'trait-choix qv-e', '<span>0</span>');
          tr.dataset.t = L.traits[i2]; tr.dataset.touche = '1'; tr.dataset.e = kt; tc.appendChild(tr);
        }
      }
      cellule('tval tvide' + cls, null);
    }
    // produit de facteurs affines (M. Colin, 18 nov. 2026) : un étage par facteur, signe justifié par son coefficient
    // directeur, puis l'étage du produit, justifié par la règle des signes. q.facteurs = [{tex, a, b}] pour ax + b.
    var fac = !vari && ls && q.facteurs;
    if (fac) q.facteurs.forEach(function (F) {
      var L = { signes: [], traits: [] }, fx = function (x) { return F.a * x + F.b; };
      for (var j = 0; j <= n; j++) {
        var lo = xs[j], hi = xs[j + 1];
        if (!isFinite(lo)) lo = isFinite(hi) ? hi - 1 : -1;
        if (!isFinite(hi)) hi = isFinite(lo) ? lo + 1 : 1;
        L.signes.push(fx((lo + hi) / 2) < 0 ? '−' : '+');
        if (j < n) L.traits.push(Math.abs(fx(q.valeurs[j])) < 1e-9 ? 'zero' : 'trait');
      }
      ligneSignes(L, ' tfac', 'signe de \\(' + F.tex + '\\)', 'coefficient directeur \\(' + nombreTeX(F.a) + (F.a > 0 ? '>' : '<') + '0\\)');
    });
    if (ls) ligneSignes(ls, vari ? ' tsg' : '', vari ? (ls.label || 'signe de \\(f\'(x)\\)') : ls.label, fac ? 'règle des signes' : null);
    if (vari) {
      cellule('tlab', q.label || 'variation de \\(f\\)', k1);
      var pos = function (j) { var L = q.fleches[j - 1], R = q.fleches[j]; return L === '↗' || R === '↘' ? 'haut' : L === '↘' || R === '↗' ? 'bas' : 'milieu'; };
      k = ajouter();                                // l'image de la première valeur, puis une flèche et son image par clic
      for (i = 0; i < xs.length; i++) {
        var im = q.images[i];
        cellule('tval timg', im == null ? null : '\\(' + texTableau(im) + '\\)', k).dataset.pos = pos(i);
        if (i < xs.length - 1) { k = ajouter(); cellule('tint', flecheLongue(q.fleches[i]), k, 'qv-fleche'); }
      }
    }
    if (q.convexite) {                              // ligne « convexité de f » (correction seulement)
      cellule('tlab tcv', q.labelConvexite || 'convexité de \\(f\\)', k1);
      cellule('tval tvide tcv', null);
      for (i = 0; i <= n; i++) {
        var mot = String(q.convexite[i] || '');
        cellule('tint tcv', mot, ajouter(), 'qv-cvx' + (/^convexe/.test(mot) ? ' qv-convexe' : /^concave/.test(mot) ? ' qv-concave' : ''));
        if (i < n) cellule('tval tcv', null);
      }
      cellule('tval tvide tcv', null);
    }
    cadre.appendChild(t); return cadre;
  }
  /* Rapport d'un quiz noté (25 nov. 2026) : un tableau de signes / de variations (réponse de l'élève ou attendue, format
     svRapport : tout en LaTeX) tracé comme dans la correction, tout visible. q : la question (type, ligneSigne, libellés). */
  function dessinerSV(q, r) {
    var vari = q.type === 'variations', lg = { traits: r.traits || [], signes: r.signes || [], label: q.ligneLabel || (q.ligne || q.ligneSigne || {}).label };
    var p = { type: q.type, bornes: [r.gauche || '?', r.droite || '?'], valeurs: (r.valeurs || []).map(function (v) { return v || '?'; }),
      fleches: r.fleches || [], images: r.images || [], label: q.label, labelX: q.labelX };
    if (vari) { if ((r.signes || []).length || q.ligneSigne) p.ligneSigne = lg; } else p.ligne = lg;
    var f = tableauCorrection(p, function () { return 0; });
    f.classList.add('nt-sv'); f.querySelectorAll('.qv-e').forEach(function (e) { e.classList.add('vu'); }); rendre(f);
    return f;
  }
  /* Quiz de chapitre (14 nov. 2026) : <!--cours:clé--> entre deux blocs = une étape qui montre la capture du cours
     (window.QUIZ_COURS[clé]) ; <!--v:k--> (ou <!--v:2,3-->) = la valeur de la case k s'écrit dans l'arbre / le tableau
     dessiné en tête de la correction, à la dernière étape construite avant le marqueur (une case sans marqueur : à la
     dernière étape) ; un exercice : les corrections de ses parties à la suite, sous « Question 1 », « Question 2 »… */
  function construireEtapes(q) {
    var racine = el('div', 'qv-etapes'), n = 0, trans = [], majs = [];
    var ctx = { ajouter: function () { return ++n; }, n: function () { return n; }, trans: trans, majs: majs, code: codeDe(q) };
    if (q.type === 'exercice') {
      etapesFigure(q, racine, ctx);
      ctx.devs = q.devs || null;                   // <!--dev:k--> de la correction commune
      etapesTexte(q.correction || '', racine, ctx, null);
      q.parties.forEach(function (pa, i) {
        var sec = el('section', 'qz-corr-partie'), t = el('h3', 'qz-corr-titre', 'Question ' + (i + 1));
        racine.appendChild(sec);
        // titre collé avec la figure ; une partie dont la correction COMMENCE par le programme (<!--code-->, TERM CH02) : le titre
        // vient dans le bloc du programme (collé en haut du volet, il cacherait sinon « Question k »)
        // une partie à figure qui se construit (figuresEtapes, 1ère CH04) : le titre entre dans le bloc collé de la figure
        if ((pa.type === 'arbre' && pa.arbre) || (pa.type === 'tableau' && pa.tableau) || /^\s*<!--\s*code\s*-->/.test(pa.correction || '') || (pa.figuresEtapes && pa.figuresEtapes.length)) etapesQuestion(pa, sec, ctx, t);
        else { t.classList.add('qv-e'); t.dataset.e = n + 1; sec.appendChild(t); etapesQuestion(pa, sec, ctx); }   // le titre vient avec la première étape
      });
    } else etapesQuestion(q, racine, ctx);
    rendre(racine);
    return { racine: racine, n: n, k: 0, trans: trans, majs: majs };
  }
  function etapesFigure(q, racine, ctx, titre) {       // la lecture se montre sur la figure (charte § 5)
    if (q.figuresEtapes && q.figuresEtapes.length) {   // figure qui se construit au fil de la correction (2nde CH01, 9 déc. 2026)
      var fe = el('figure', 'qv-fig qz-fig-corr qz-fig-etapes qv-e'), ie = el('img'), sources = q.figuresEtapes, liste = sources.map(function (f) { return srcFigure(f); }), marques = [], vue = -1;
      if (titre) fe.appendChild(titre);              // « Question k » d'un exercice : dans le bloc collé (sinon la figure le cacherait)
      ie.src = liste[0]; ie.alt = 'Figure de la correction'; ie.decoding = 'async';
      liste.forEach(function (u) { var pre = new Image(); pre.src = u; });          // pas de clignotement au changement
      fe.appendChild(ie); fe.dataset.e = ctx.ajouter(); racine.appendChild(fe);
      ctx.figEtapes = marques;
      ctx.majs.push(function (k) {
        var j = 0; marques.forEach(function (m) { if (m[0] <= k) j = m[1]; });
        j = Math.min(j, liste.length - 1); var u = liste[j];
        if (sources[j] && sources[j].tour) { if (vue !== j && fe.classList.contains('vu')) { ie.setAttribute('src', srcFigure(sources[j], true)); vue = j; } collerFigure(fe); return; }   // parcours du cercle : il repart du début
        vue = j;
        if (ie.getAttribute('src') !== u) ie.setAttribute('src', u);
        collerFigure(fe);
      });
      return;
    }
    if (!q.figureCorrection) return;
    var f = el('figure', 'qv-fig qv-e'), im = el('img'); im.src = srcFigure(q.figureCorrection); im.alt = 'Figure de la correction'; im.decoding = 'async';
    f.appendChild(im); f.dataset.e = ctx.ajouter(); racine.appendChild(f);
  }
  /* « Dans les corrections, il faut que tu mettes la suite de blocs qui était attendue » (M. Colin, 24 déc. 2026, 23 h 26) : après la
     rédaction, l'assemblage de q.solution sous « Début », tel qu'à l'écran, non modifiable. */
  function blocsAttendus(q, racine, ctx) {
    var b = el('div', 'qv-blocs qv-e', '<p>Les blocs attendus :</p>'), a = saisieAtelier(q, { modele: true });
    a.poser(q.solution); a.figer(); b.appendChild(a.el); b.dataset.e = ctx.ajouter(); racine.appendChild(b);
  }
  function etapesQuestion(q, racine, ctx, titre) {
    var aComp = (q.type === 'arbre' && q.arbre) || (q.type === 'tableau' && q.tableau);
    ctx.devs = q.devs || null;                     // développements fléchés de CETTE question (une partie d'exercice : les siens)
    if (!aComp) { etapesFigure(q, racine, ctx, titre); if (q.figuresEtapes && q.figuresEtapes.length) titre = null; }
    var src = /<!--\s*code\s*-->/.test(q.correction || '') ? (codeDe(q) || ctx.code) : '';   // le programme de l'énoncé (TERM CH02)
    var prog = src ? programmeCorrection(src, ctx) : null, progPose = false;
    var fig = aComp ? figureACompleter(q, racine, ctx, titre, prog) : null;
    if (prog && aComp) progPose = true;
    var code = prog ? { poser: function () {
      if (progPose) return; progPose = true;
      var b = el('div', 'qz-fig-corr qz-code-etape qv-e');
      if (titre && !aComp) b.appendChild(titre);    // partie d'exercice : « Question k » au-dessus du programme, dans le bloc collé
      b.appendChild(prog.el); b.dataset.e = ctx.ajouter(); racine.appendChild(b);
      ctx.majs.push(function () { collerFigure(b); });
    }, ligne: prog.ligne } : null;
    // graphique de conclusion (TERM CH02, charte § 4 : un calcul de limite se conclut par un graphique) : à la fin, ou au marqueur <!--graphique-->
    var grFait = false, gr = q.figureConclusion ? function () {
      if (grFait) return; grFait = true;
      var f = el('figure', 'qv-fig qv-fig-fin qv-e'), im = el('img');
      im.src = q.figureConclusion; im.alt = q.figureConclusionAlt || 'Graphique de la conclusion'; im.decoding = 'async';
      f.appendChild(im); f.dataset.e = ctx.ajouter(); racine.appendChild(f);
    } : null;
    if (aComp) etapesFigure(q, racine, ctx);       // tableau à compléter ET figure de lecture (TERM CH05) : le tableau en tête, collé en haut
    // « trace le tableau » (M. Colin, 12 nov. 2026) : à la fin, ou à l'étape du marqueur <!--tableau--> (16 nov. 2026)
    // q.tableauCorrection (quiz TERM CH05) : le tableau de signes / de variations d'une question d'un autre type (lecture
    // graphique, intervalles…), tracé de même ({type: 'signes' | 'variations', valeurs, ligne | ligneSigne, fleches, images, convexite})
    var srcT = q.tableauCorrection || ((q.type === 'variations' && q.fleches) || (q.type === 'signes' && q.ligne) ? q : null);
    var pose = false, tab = srcT ? function () { if (!pose) { pose = true; racine.appendChild(tableauCorrection(srcT, ctx.ajouter)); } } : null;
    etapesTexte(q.dev ? '' : q.correction || '', racine, ctx, fig, tab, gr, code);
    if (q.type === 'atelier' && q.solution) blocsAttendus(q, racine, ctx);
    if (q.dev) racine.appendChild(etapesDev(q.dev, ctx.ajouter, ctx.trans, ctx.majs));   // développement pas à pas (M. Colin, 14 nov. 2026)
    if (tab) tab();
    if (fig) fig.finir(ctx.n());
    if (gr) gr();
  }
  /* Programme Python dans la correction (quiz TERM CH02, 18 nov. 2026 ; charte § 3 : « une seule flèche qui glisse de ligne
     en ligne et remonte sur la boucle à chaque fin de tour ») : <!--code--> recopie le programme de l'énoncé (le premier
     <pre class="qz-code">, celui de l'énoncé commun pour une partie d'exercice) dans le volet, collé en haut tant que la
     hauteur le permet ; dans une question « tableau » (tableau d'état), il est posé au-dessus du tableau. <!--py:k--> : à
     la PREMIÈRE étape du dernier bloc construit avant le marqueur (le paragraphe ou le calcul qui parle de cette ligne), la
     flèche se pose sur la ligne k (1 = première ; 0 : plus de flèche) ; elle GLISSE d'une ligne à l'autre et la ligne lue
     est surlignée. */
  var RE_CODE = /<pre class="qz-code"[\s\S]*?<\/pre>/;
  function codeDe(q) { var m = RE_CODE.exec(String((q && q.enonce) || '')); return m ? m[0] : ''; }
  function programmeCorrection(html, ctx) {
    var b = el('div', 'qz-code-corr'), marques = [];
    b.innerHTML = html;
    var bande = el('span', 'qz-py-bande'), fl = el('span', 'qz-py-fleche');
    bande.setAttribute('aria-hidden', 'true'); fl.setAttribute('aria-hidden', 'true');
    b.appendChild(bande); b.appendChild(fl);
    ctx.majs.push(function (k) {
      var L = 0; marques.forEach(function (m) { if (m[0] <= k) L = m[1]; });
      var x = L > 0 ? b.querySelectorAll('.qz-py-ligne')[L - 1] : null, e = b.closest('.qv-e');
      var vis = !!x && !!e && e.classList.contains('vu');
      b.classList.toggle('qz-py-actif', vis);
      if (!vis) return;
      var R = b.getBoundingClientRect(), r = x.getBoundingClientRect(), y = r.top - R.top;
      fl.style.transform = 'translateY(' + (y + r.height / 2).toFixed(1) + 'px)';
      bande.style.transform = 'translateY(' + y.toFixed(1) + 'px)'; bande.style.height = r.height.toFixed(1) + 'px';
    });
    return { el: b, ligne: function (k, L) { marques.push([k, L]); } };
  }
  var RE_ETAPES = /<p>([\s\S]*?)<\/p>|\\\[([\s\S]*?)\\\]|<!--\s*(cours|v|tableau|graphique|code|py|dev|fig)\s*(?::\s*([\s\S]*?))?\s*-->/g;
  var RE_MARQUEUR = /<!--\s*(?:(?:cours|v|py|dev|fig)\s*:|(?:tableau|graphique|code)\s*-->)/;
  function etapesTexte(html, racine, ctx, fig, tab, gr, code) {
    if (RE_MARQUEUR.test(html))                   // un marqueur glissé DANS un paragraphe le coupe en deux
      html = html.replace(/<p>([\s\S]*?)<\/p>/g, function (tout, c) {
        return RE_MARQUEUR.test(c) ? '<p>' + c.replace(/\s*(<!--\s*(?:cours|v|py|dev|fig)\s*:[\s\S]*?-->|<!--\s*(?:tableau|graphique|code)\s*-->)\s*/g, '</p>$1<p>') + '</p>' : tout;
      }).replace(/<p>\s*<\/p>/g, '');
    // debut : première étape du dernier bloc construit (paragraphe, calcul) ; <!--py:k--> écrit APRÈS un bloc pose la flèche
    // sur la ligne k dès la PREMIÈRE étape de ce bloc (« Ligne 3 : … » : la flèche y est quand la phrase commence)
    var re = new RegExp(RE_ETAPES.source, 'g'), m, dernier = 0, debut = 0;
    function bloc0() { var d = ctx.n() + 1; return function () { if (ctx.n() >= d) debut = d; }; }
    function libre(t) { t = t.trim(); if (t) { var f0 = bloc0(), b = el('div', 'qv-p'); morceau(b, t, ctx.ajouter()); racine.appendChild(b); f0(); } }
    while ((m = re.exec(html))) {
      libre(html.slice(dernier, m.index));
      var f1 = bloc0();
      if (m[1] != null) { racine.appendChild(etapesParagraphe(m[1], ctx.ajouter, ctx.trans, ctx.majs)); f1(); }
      else if (m[2] != null) {
        var a = m[2].match(/^\s*\\begin\{aligned\}([\s\S]*)\\end\{aligned\}\s*$/);
        if (a) racine.appendChild(etapesAligne(a[1], ctx.ajouter, ctx.trans, ctx.majs));
        else { var b = el('div', 'qv-disp'); morceau(b, '\\[' + m[2] + '\\]', ctx.ajouter()); racine.appendChild(b); }
        f1();
      }
      else if (m[3] === 'cours') captureCours(m[4], racine, ctx);
      else if (m[3] === 'fig') { if (ctx.figEtapes) ctx.figEtapes.push([ctx.n() + 1, parseInt(m[4], 10) || 0]); }   // l'image k dès l'étape suivante
      else if (m[3] === 'tableau') { if (tab) tab(); }
      else if (m[3] === 'graphique') { if (gr) gr(); }
      else if (m[3] === 'code') { if (code) code.poser(); }
      else if (m[3] === 'py') { if (code) code.ligne(Math.max(1, debut || ctx.n()), parseInt(m[4], 10) || 0); }
      else if (m[3] === 'dev') {                   // <!--dev:k--> : le développement q.devs[k], fléché, au milieu de la correction (TERM CH02)
        var dv = (ctx.devs || [])[parseInt(m[4], 10)];
        if (dv) { racine.appendChild(etapesDev(dv, ctx.ajouter, ctx.trans, ctx.majs)); f1(); }
      }
      else if (fig) fig.ecrire(m[4].split(',').map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x >= 0; }), Math.max(1, ctx.n()));
      dernier = re.lastIndex;
    }
    libre(html.slice(dernier));
  }
  function figureACompleter(q, racine, ctx, titre, prog) {   // l'arbre / le tableau dessiné EN TÊTE, emplacements vides en pointillés
    var o = { slots: [], valeur: function (k) { return (q.cases[k] || {}).attendu || ''; } };
    var fig = q.type === 'arbre' ? dessinerArbre(q.arbre, 'correction', o) : dessinerTableau(q.tableau, 'correction', o);
    var bloc = el('div', 'qz-fig-corr qv-e');
    if (titre) bloc.appendChild(titre);           // exercice : « Question k » reste visible au-dessus de la figure collée
    if (prog) bloc.appendChild(prog.el);          // tableau d'état d'un programme (TERM CH02) : le programme au-dessus
    bloc.appendChild(fig.el); bloc.dataset.e = ctx.ajouter(); racine.appendChild(bloc);
    ctx.majs.push(function () { collerFigure(bloc); });
    function poser(ks, k) { ks.forEach(function (j) { var s = o.slots[j]; if (s && !s.val.dataset.e) s.val.dataset.e = k; }); }
    return { ecrire: poser, finir: function (k) { poser(o.slots.map(function (_, j) { return j; }), k); } };
  }
  function collerFigure(b) {                    // collée en haut du volet pendant qu'on la complète, si la hauteur le permet
    var corps = b.closest('.qv-corps'); if (!corps) return;
    // figure de LECTURE qui se construit (q.figuresEtapes ; 1ère CH04, 19 déc. 2026 : « figure collée en haut du volet, entière,
    // assez haute, sur téléphone aussi ») : toujours collée et ENTIÈRE, réduite s'il le faut à la moitié du volet ; sur téléphone,
    // la feuille monte d'abord plus haut (qv-grand) quand l'image ne tiendrait pas dans la moitié de la feuille ordinaire
    var imgE = b.classList.contains('qz-fig-etapes') ? b.querySelector('img') : null;
    if (imgE) {
      if (!imgE.complete && !imgE._attente) { imgE._attente = true; imgE.addEventListener('load', function () { imgE._attente = false; collerFigure(b); }, { once: true }); }
      var volE = b.closest('.quiz-volet'), natE = imgE.naturalWidth ? imgE.naturalHeight * Math.min(1, b.clientWidth / imgE.naturalWidth) : 0;
      if (natE > corps.clientHeight * 0.46 && volE && !volE.classList.contains('qv-grand') && window.matchMedia && window.matchMedia('(max-width: 999px)').matches) volE.classList.add('qv-grand');
      // le reste du bloc (titre « Question k » d'une partie d'exercice, marges) est COMPTÉ : le bloc entier tient dans la moitié du
      // volet, donc il reste collé (relecture n° 3 du 1ère CH04, 20 déc. 2026 : la figure d'une partie d'exercice sortait de la vue)
      var autour = Math.max(0, b.offsetHeight - (imgE.offsetHeight || 0));
      imgE.style.maxHeight = Math.max(110, Math.floor(corps.clientHeight * 0.5) - 12 - autour) + 'px';
    }
    var w = b._fen, y0 = w ? w.scrollTop : 0;
    if (w) w.style.maxHeight = '';                // une figure en fenêtre (plus bas) est mesurée entière
    // un programme (TERM CH02), seul ou au-dessus de son tableau d'état, reste collé jusqu'à 62 % de la hauteur ; programme
    // et tableau trop hauts ensemble (téléphone) : le bloc est collé avec un haut NÉGATIF, le programme défile hors de vue
    // et le tableau qui se remplit reste visible (relecture du 19 nov. 2026)
    var prog = b.querySelector('.qz-code-corr'), tab = prog && b.querySelector('.qz-tab-cadre');
    function mesure(H) {
      var h = b.offsetHeight, lim = imgE ? 0.62 : prog && !b.querySelector('svg, img') ? 0.62 : 0.46, cache = 0;
      if (tab && h > H * lim) {
        cache = Math.max(0, Math.round(tab.getBoundingClientRect().top - b.getBoundingClientRect().top) - 2);   // dans la marge entre les deux
        h -= cache; lim = 0.46;
      }
      return { h: h, cache: cache, colle: h > 0 && h <= H * lim };
    }
    var H = corps.clientHeight, m = mesure(H);
    // TABLEAU à compléter ou PROGRAMME encore trop haut pour rester collé (quiz TERM CH06, 9 déc. 2026 : sur iPhone 13, 269 px de
    // correction ; tableaux de la dichotomie de 232 à 504 px, valeurs écrites hors de vue) : sur téléphone, la feuille monte plus
    // haut (qv-grand) ; s'il le faut encore, la figure est collée dans une FENÊTRE (la moitié du volet) qui défile d'elle-même
    // jusqu'à la valeur écrite à l'étape, ou jusqu'à la ligne lue du programme (suivreFenetre). Jamais un arbre ni une image.
    var apte = m.h > 0 && !b.querySelector('.qz-arbre-cadre, img') && !!b.querySelector('.qz-tab, .qz-code-corr');
    var vol = b.closest('.quiz-volet');
    if (!m.colle && apte && vol && !vol.classList.contains('qv-grand') && window.matchMedia && window.matchMedia('(max-width: 999px)').matches) {
      vol.classList.add('qv-grand'); H = corps.clientHeight; m = mesure(H);
    }
    var fen = !m.colle && apte;
    if (fen && !w) { w = el('div', 'qz-fenetre-int'); while (b.firstChild) w.appendChild(b.firstChild); b.appendChild(w); b._fen = w; }
    if (w) { w.style.maxHeight = fen ? Math.max(110, Math.round(H * 0.5)) + 'px' : ''; w.scrollTop = y0; }
    var colle = m.colle || fen, cache = fen ? 0 : m.cache;
    b.classList.toggle('qz-fenetre', fen);
    b.style.top = colle && cache ? -cache + 'px' : '';
    b.style.setProperty('--qz-cache', (colle && cache ? cache : 0) + 'px');   // le cache de la marge du haut passe au-dessus du tableau
    b.classList.toggle('colle-haut', colle && cache > 0);
    b.classList.toggle('colle', colle);
  }
  function suivreFenetre(f, k) {                // figure en fenêtre : la valeur écrite à l'étape k (sinon la ligne lue du programme) en vue
    var w = f._fen; if (!w) return;
    var cible = null;
    Array.prototype.forEach.call(w.querySelectorAll('.qv-e.vu'), function (x) { if (+x.dataset.e === k && x.getBoundingClientRect().height) cible = x; });
    if (!cible) cible = w.querySelector('.qz-code-corr.qz-py-actif .qz-py-bande');
    if (!cible) return;
    var W = w.getBoundingClientRect(), r = cible.getBoundingClientRect();
    if (r.top >= W.top + 2 && r.bottom <= W.bottom - 2) return;
    w.scrollTop = Math.max(0, w.scrollTop + (r.top + r.height / 2) - (W.top + W.height / 2));   // sans animation : le reste du volet se mesure ensuite
  }
  /* Intitulé d'une capture du cours (texte de remplacement, titre de l'agrandissement) : window.QUIZ_COURS_NOMS[clé]
     quand la page le donne (« Remarque : incompatibles et indépendants (p. 51) ») ; sinon déduit de la clé : « Définition 1 »,
     « Propriété 1 »… ; les remarques ne sont pas numérotées dans le livret : « Remarque du cours ». */
  function nomCours(cle) {
    var donne = window.QUIZ_COURS_NOMS && window.QUIZ_COURS_NOMS[cle];
    if (donne) return String(donne);
    var m = /^(def|prop|th|meth|rq|ex)(\d*)$/.exec(cle), N = { def: 'Définition', prop: 'Propriété', th: 'Théorème', meth: 'Méthode', ex: 'Exemple' };
    if (m && m[1] === 'rq') return 'Remarque du cours';
    return m ? N[m[1]] + (m[2] ? ' ' + m[2] : '') : 'Extrait du cours';
  }
  function captureCours(cle, racine, ctx) {     // capture du cadre du cours, en PLEINE largeur du volet, ombre portée ; clé absente : rien
    cle = String(cle).trim();
    var src = window.QUIZ_COURS && window.QUIZ_COURS[cle];
    if (!src) return;
    var f = el('figure', 'qz-cours qv-e'), b = el('button', 'qz-cours-b'), im = el('img'), nom = nomCours(cle);
    im.alt = nom; im.decoding = 'async';
    /* Échelle UNIFORME (TERM CH05, 17 nov. 2026) : avec window.QUIZ_COURS_REF (largeur en pixels d'une capture pleine
       largeur), une capture plus étroite (cadre d'une demi-page du livret) garde la même échelle au lieu d'être agrandie. */
    var ref = +window.QUIZ_COURS_REF || 0;
    if (ref) { im.onload = function () { if (im.naturalWidth && im.naturalWidth < ref) { im.style.width = (100 * im.naturalWidth / ref).toFixed(2) + '%'; f.classList.add('qz-cours-etroit'); } }; }
    im.src = src;
    b.type = 'button'; b.title = 'Agrandir'; b.setAttribute('aria-label', 'Agrandir : ' + nom);
    b.appendChild(im);                           // l'invitation à agrandir est SOUS la capture : rien par-dessus le texte du cours
    b.appendChild(el('span', 'qz-cours-loupe', '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M10.5 8v5M8 10.5h5"/></svg><span>Agrandir</span>'));
    b.addEventListener('click', function () { loupe(src, nom, b); });
    f.dataset.cours = cle; f.appendChild(b); f.dataset.e = ctx.ajouter(); racine.appendChild(f);
  }
  /* La capture en grand, plein écran : à la plus grande taille qui tient dans l'écran (jusqu'à 1,25 fois sa taille).
     Téléphone tenu droit et capture large : elle est tournée d'un quart de tour (on tourne le téléphone pour la lire),
     ce qui la rend environ deux fois plus grande ; si l'écran se met à l'horizontale, elle se redresse. Un toucher, Échap,
     Entrée, Espace ou la croix la referment. */
  function loupe(src, nom, retour) {
    var o = el('div', 'qz-loupe'), cadre = el('div', 'qz-loupe-cadre'), im = el('img'), b = el('button', 'qz-loupe-fermer', '<span aria-hidden="true">×</span>');
    var tete = el('div', 'qz-loupe-tete'), titre = el('p', 'qz-loupe-titre'), aide = el('p', 'qz-loupe-aide');
    titre.textContent = nom;
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', nom);
    im.src = src; im.alt = nom; b.type = 'button'; b.setAttribute('aria-label', 'Fermer');
    tete.appendChild(titre); tete.appendChild(aide);
    cadre.appendChild(im); o.appendChild(cadre); o.appendChild(tete); o.appendChild(b);
    function poser() {                           // en haut : l'intitulé, l'aide et la croix ; la capture dessous, au plus grand
      var W = window.innerWidth, H = window.innerHeight, w = im.naturalWidth || 1000, h = im.naturalHeight || 300, m = 14, bas = 16;
      function essai(rot) {
        o.classList.toggle('tourne', rot);
        aide.textContent = rot ? 'Tourne le téléphone pour lire. Touche l’écran pour fermer.' : 'Touche l’écran pour fermer.';
        var haut = Math.max(64, Math.ceil(tete.getBoundingClientRect().bottom) + 12), L = H - haut - bas;
        return { haut: haut, sc: rot ? Math.min(L / w, (W - 2 * m) / h, 1.25) : Math.min((W - 2 * m) / w, L / h, 1.25) };
      }
      var d = essai(false), t = W < H ? essai(true) : null, rot = !!t && t.sc > d.sc * 1.3, r = rot ? t : d;
      if (t && !rot) essai(false);                 // essayée tournée, mais pas plus grande : on la remet droite
      var lw = Math.round(w * r.sc), lh = Math.round(h * r.sc);
      im.style.width = lw + 'px'; im.style.height = lh + 'px';
      cadre.style.width = (rot ? lh : lw) + 'px'; cadre.style.height = (rot ? lw : lh) + 'px';
      cadre.style.marginTop = (r.haut - bas) + 'px';   // centrée entre l'en-tête et le bas de l'écran
    }
    function fermer() {
      o.remove(); document.removeEventListener('keydown', cle, true); window.removeEventListener('resize', poser);
      try { retour.focus({ preventScroll: true }); } catch (e) {}
    }
    function cle(ev) { if (ev.key === 'Escape' || ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); fermer(); } }
    o.addEventListener('click', fermer);
    document.addEventListener('keydown', cle, true);
    window.addEventListener('resize', poser);
    document.body.appendChild(o);
    poser(); if (!(im.complete && im.naturalWidth)) im.addEventListener('load', poser);
    try { b.focus({ preventScroll: true }); } catch (e) {}
  }

  var volet = null;
  function voletOuvert() { return !!(volet && volet.el.classList.contains('ouvert')); }
  function bouton(classe, html, aria) { var b = el('button', classe, html); b.type = 'button'; if (aria) b.setAttribute('aria-label', aria); return b; }
  function creerVolet() {
    if (volet) return volet;
    var v = volet = { quiz: null, n: -1, e: null, minuteur: null };
    v.el = el('aside', 'quiz-volet'); v.el.setAttribute('aria-label', 'Correction animée'); v.el.setAttribute('aria-hidden', 'true'); v.el.inert = true;
    var tete = el('div', 'qv-tete');
    v.titre = el('p', 'qv-titre', 'Correction');
    var fermer = bouton('qv-fermer', '<span aria-hidden="true">×</span>', 'Fermer la correction');
    fermer.addEventListener('click', fermerVolet);
    v.compte = el('span', 'qv-compte');
    tete.appendChild(v.titre); tete.appendChild(v.compte); tete.appendChild(fermer);
    v.barre = el('div', 'qv-barre', '<span></span>');
    v.corps = el('div', 'qv-corps');
    var pied = el('div', 'qv-pied');
    v.prec = bouton('qv-rond', '<span aria-hidden="true">‹</span>', 'Étape précédente');
    v.lecture = bouton('qv-rond', '<span aria-hidden="true">▶</span>', 'Lecture automatique');
    var vide = el('span', 'qv-vide');
    v.tout = bouton('bouton secondaire petit', 'Tout afficher');
    v.suiv = bouton('bouton petit qv-suivant', 'Étape suivante <span aria-hidden="true">›</span>');
    v.prec.addEventListener('click', function () { arreterAuto(v); montrer(v, v.e.k - 1, false); });
    v.lecture.addEventListener('click', function () { if (v.minuteur) arreterAuto(v); else lancerAuto(v); });
    v.tout.addEventListener('click', function () { arreterAuto(v); montrer(v, v.e.n, true); });
    v.suiv.addEventListener('click', function () { arreterAuto(v); avancer(v, true); });
    [v.prec, v.lecture, vide, v.tout, v.suiv].forEach(function (x) { pied.appendChild(x); });
    v.el.appendChild(tete); v.el.appendChild(v.barre); v.el.appendChild(v.corps); v.el.appendChild(pied);
    document.body.appendChild(v.el);
    // l'onglet sur le côté : rouvre la correction de la question en cours une fois le volet fermé
    v.languette = bouton('quiz-languette', '<span>Correction</span>', 'Rouvrir la correction'); v.languette.hidden = true;
    v.languette.addEventListener('click', function () { var q = v.languetteQuiz; if (q) ouvrirVolet(q, q.i); });
    document.body.appendChild(v.languette);
    document.addEventListener('keydown', function (ev) {
      if (!v.el.classList.contains('ouvert')) return;
      var t = ev.target, tag = t && t.tagName;
      if (tag === 'MATH-FIELD' || tag === 'INPUT' || tag === 'TEXTAREA' || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (ev.key === 'Escape') { ev.preventDefault(); fermerVolet(); }
      else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || (ev.key === ' ' && tag !== 'BUTTON')) { ev.preventDefault(); arreterAuto(v); avancer(v, false); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') { ev.preventDefault(); arreterAuto(v); montrer(v, v.e.k - 1, false); }
    });
    window.addEventListener('resize', function () { if (v.e && v.el.classList.contains('ouvert')) { ajusterLargeurs(v.e.racine, true); placerJustifs(v.e.racine); surligner(v.e.racine); (v.e.majs || []).forEach(function (f) { f(v.e.k, false); }); } });
    // quitter le quiz (« ‹ Première », changement d'onglet) ferme le volet et range l'onglet
    document.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('[data-retour], [role=tab]')) { fermerVolet(); v.languette.hidden = true; }
    });
    return v;
  }
  /* Surlignage dessiné SOUS l'encre : MathLive donne à une fraction (surtout dans une fraction) une boîte plus petite que
     ce qui est écrit, et un fond posé sur la boîte tombe à côté (M. Colin, 13 nov. 2026 : « surlignage mal ajusté »).
     On mesure donc ce qui est réellement tracé (union des morceaux visibles) et on pose un calque derrière. */
  function boiteEncre(e) {
    var b = null;
    [e].concat(Array.prototype.slice.call(e.querySelectorAll('span'))).forEach(function (s) {
      if (s.closest('.ML__sr-only') || /ML__strut|ML__pstrut/.test(s.className)) return;
      var r = s.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (!b) b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
      else { b.l = Math.min(b.l, r.left); b.t = Math.min(b.t, r.top); b.r = Math.max(b.r, r.right); b.b = Math.max(b.b, r.bottom); }
    });
    return b;
  }
  function calque(e, racine, classe, marge, o) {   // o : un calque déjà posé, qu'on recale seulement
    var b = boiteEncre(e); if (!b) return null;
    var hote = e.closest('.qv-al, .qv-dev') || racine, H = hote.getBoundingClientRect();
    o = o || el('span', classe);
    o.style.left = (b.l - H.left + hote.scrollLeft - marge) + 'px'; o.style.top = (b.t - H.top + hote.scrollTop - marge) + 'px';
    o.style.width = (b.r - b.l + 2 * marge) + 'px'; o.style.height = (b.b - b.t + 2 * marge) + 'px';
    if (!o.parentNode) hote.appendChild(o);
    return o;
  }
  function surligner(racine) {
    var gardes = [];
    Array.prototype.forEach.call(racine.querySelectorAll('.qv-c.allume'), function (e) {
      if (e.parentElement && e.parentElement.closest('.qv-c.allume')) return;   // déjà couvert par un surlignage qui l'englobe
      var pas = e.closest('.qv-e'); if (pas && !pas.classList.contains('vu')) return;   // ligne pas encore écrite : rien à surligner
      var c = (e.className.match(/\bc[0-5]\b/) || ['c0'])[0];
      var o = e._surl && e._surl.isConnected && e._surl.classList.contains(c) ? e._surl : null;   // reste allumé : on ne le refait pas clignoter
      e._surl = calque(e, racine, 'qv-surl ' + c, 3, o);
      if (e._surl) gardes.push(e._surl);
    });
    Array.prototype.forEach.call(racine.querySelectorAll('.qv-surl'), function (x) { if (gardes.indexOf(x) < 0) x.remove(); });
  }
  function montrer(v, k, anime) {               // affiche les étapes 1…k (jamais moins d'une)
    var et = v.e; et.k = Math.max(Math.min(1, et.n), Math.min(et.n, k));
    ajusterLargeurs(et.racine);                    // un calcul trop large pour le volet : plus petit (une fois par largeur)
    placerJustifs(et.racine);                      // les polices des formules ont pu finir de charger : on recale les flèches
    var neufs = [];
    Array.prototype.forEach.call(et.racine.querySelectorAll('.qv-e'), function (x) {
      var i = +x.dataset.e;
      var parti = x.dataset.f && et.k >= +x.dataset.f;              // ['nx', note] : un post-it qui a servi s'en va
      x.classList.toggle('vu', i <= et.k && !parti);
      x.classList.toggle('qv-parti', !!parti);
      x.classList.remove('neuf');
      if (anime && i === et.k) neufs.push(x);
    });
    Array.prototype.forEach.call(et.racine.querySelectorAll('.qv-eclair'), function (x) { x.remove(); });
    neufs.forEach(function (x) {
      if (x.closest('.qv-al, .qv-dev')) { var o = calque(x, et.racine, 'qv-eclair', 2); if (o) o.addEventListener('animationend', function () { o.remove(); }); }   // formule : l'éclair suit l'encre
      else { void x.offsetWidth; x.classList.add('neuf'); }                       // phrase : le fond suit les lignes du texte
    });
    // surlignages : allumés de l'étape « on surligne » jusqu'à l'apparition du résultat, éteints ensuite ; à la DERNIÈRE
    // étape, rien ne reste surligné (14 nov. 2026), sauf un surlignage voulu jusqu'au bout (développement pas à pas, show ∞)
    Array.prototype.forEach.call(et.racine.querySelectorAll('.qv-c'), function (x) { x.classList.remove('allume', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5'); });
    (et.trans || []).forEach(function (t) {
      if (et.k < t.pre || et.k > t.show || (et.k === et.n && t.show === et.n)) return;
      var c = t.c || 'c' + (t.id % 3);             // t.sel, t.c : surlignages choisis par le développement pas à pas
      Array.prototype.forEach.call(et.racine.querySelectorAll('.' + (t.sel || 'qv-t' + t.id)), function (x) { x.classList.add('allume', c); });
    });
    surligner(et.racine);
    (et.majs || []).forEach(function (f) { f(et.k, anime); });   // flèches, barres, cadre du développement pas à pas
    Array.prototype.forEach.call(et.racine.querySelectorAll('.qz-fig-corr.qz-fenetre'), function (f) { suivreFenetre(f, et.k); });
    var der = neufs[neufs.length - 1];
    if (der) {                                    // garder la dernière étape à l'écran, sans faire défiler la page
      var r = der.getBoundingClientRect(), c = v.corps.getBoundingClientRect(), haut = c.top, colles = [];
      Array.prototype.forEach.call(v.corps.querySelectorAll('.qz-fig-corr.colle'), function (f) {   // figure collée en haut du volet
        if (f.contains(der)) return; var fr = f.getBoundingClientRect(); if (fr.top <= c.top + 2) { haut = Math.max(haut, fr.bottom); colles.push(f); }
      });
      var t = r.top;                               // une valeur écrite dans la figure à la même étape : visible aussi, si la place suffit
      neufs.forEach(function (x) {
        if (colles.some(function (f) { return f.contains(x); })) return;
        var q = x.getBoundingClientRect(); if (q.height && r.bottom - Math.min(t, q.top) <= c.bottom - 40 - haut) t = Math.min(t, q.top);
      });
      // une étape plus haute que la place visible (figure de conclusion sur téléphone) : son HAUT reste visible, sous la barre
      // du volet (relecture du quiz TERM CH02, 19 nov. 2026) ; sinon, son bas est amené au-dessus du pied du volet
      if (r.bottom > c.bottom - 12 && r.height + 36 > c.bottom - haut) v.corps.scrollBy({ top: r.top - haut - 8, behavior: 'smooth' });
      else if (r.bottom > c.bottom - 12) v.corps.scrollBy({ top: r.bottom - c.bottom + 28, behavior: 'smooth' });
      else if (t < haut) v.corps.scrollBy({ top: t - haut - 16, behavior: 'smooth' });
    }
    majPied(v);
  }
  function majPied(v) {
    var et = v.e, fini = et.k >= et.n, total = v.quiz.cartes.length;
    v.barre.firstChild.style.width = (et.n ? 100 * et.k / et.n : 100) + '%';
    v.compte.textContent = 'Étape ' + et.k + ' / ' + et.n;
    v.prec.disabled = et.k <= 1;
    v.tout.hidden = fini; v.lecture.hidden = fini;
    v.suiv.innerHTML = fini ? (v.n + 1 < total ? 'Question suivante' : 'Voir le bilan') + ' <span aria-hidden="true">›</span>' : 'Étape suivante <span aria-hidden="true">›</span>';
    v.suiv.classList.toggle('fin', fini);
    v.lecture.innerHTML = v.minuteur ? '<span aria-hidden="true">❚❚</span>' : '<span aria-hidden="true">▶</span>';
    v.lecture.setAttribute('aria-label', v.minuteur ? 'Mettre en pause' : 'Lecture automatique');
  }
  function avancer(v, auBout) {
    if (v.e.k < v.e.n) { montrer(v, v.e.k + 1, true); return; }
    if (!auBout) return;                          // le bouton seul passe à la question suivante
    var q = v.quiz, n = v.n; fermerVolet(); q.suivante(n);
  }
  function lancerAuto(v) {
    if (v.e.k >= v.e.n) return;
    v.minuteur = setInterval(function () { if (v.e.k < v.e.n) montrer(v, v.e.k + 1, true); if (v.e.k >= v.e.n) arreterAuto(v); }, 1700);
    montrer(v, v.e.k + 1, true);
    if (v.e.k >= v.e.n) arreterAuto(v);
  }
  function arreterAuto(v) { if (v.minuteur) { clearInterval(v.minuteur); v.minuteur = null; if (v.e) majPied(v); } }
  function ouvrirVolet(quiz, n) {
    var v = creerVolet(), c = quiz.cartes[n], q = c._q;
    arreterAuto(v);
    if (!c._etapes) c._etapes = construireEtapes(q);
    if (!c._rappel) {                             // rappel de la question (affiché sur téléphone, où le volet la recouvre)
      var d = el('details', 'qv-rappel'), s = el('summary', '', 'Rappel de la question'), z = rappelQuestion(q, c._saisie);
      d.appendChild(s); d.appendChild(z); rendre(z); ajusterFormules(z); c._rappel = d;
      d.addEventListener('toggle', function () { if (d.open) espacerFractions(z); });
    }
    v.quiz = quiz; v.n = n; v.e = c._etapes;
    v.titre.innerHTML = 'Correction <span class="qv-num">· question ' + (n + 1) + '</span>';
    v.el.classList.remove('qv-grand');              // la feuille du téléphone reprend sa hauteur (collerFigure la remonte s'il le faut)
    v.corps.innerHTML = ''; v.corps.appendChild(c._rappel); v.corps.appendChild(v.e.racine); v.corps.scrollTop = 0;
    v.el.classList.add('ouvert'); v.el.setAttribute('aria-hidden', 'false'); v.el.inert = false;
    document.body.classList.add('volet-ouvert');
    v.languette.hidden = true;
    if (window.mathVirtualKeyboard) try { window.mathVirtualKeyboard.hide(); } catch (e) {}
    ajusterLargeurs(v.e.racine); placerJustifs(v.e.racine);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (v.e && v.e.racine.isConnected) { ajusterLargeurs(v.e.racine, true); placerJustifs(v.e.racine); surligner(v.e.racine); (v.e.majs || []).forEach(function (f) { f(v.e.k, false); }); } });
    if (v.e.k === 0) montrer(v, 1, true); else montrer(v, v.e.k, false);
    if (window.matchMedia && window.matchMedia('(max-width: 999px)').matches) {
      // téléphone : la feuille monte par le bas ; on remonte la question juste sous les barres collées en haut
      var haut = 0;
      Array.prototype.forEach.call(document.querySelectorAll('#nav, .outils'), function (b) {
        var st = getComputedStyle(b).position; if (st === 'sticky' || st === 'fixed') haut = Math.max(haut, b.getBoundingClientRect().bottom);
      });
      var cible = c.querySelector('.quiz-num') || c;
      setTimeout(function () { window.scrollTo({ top: window.scrollY + cible.getBoundingClientRect().top - haut - 10, behavior: 'smooth' }); }, 30);
    }
    setTimeout(function () { try { v.suiv.focus({ preventScroll: true }); } catch (e) {} }, 60);
  }
  function fermerVolet() {
    if (!volet || !volet.el.classList.contains('ouvert')) return;
    arreterAuto(volet);
    var dedans = volet.el.contains(document.activeElement);
    volet.el.classList.remove('ouvert'); volet.el.setAttribute('aria-hidden', 'true'); volet.el.inert = true;
    document.body.classList.remove('volet-ouvert');
    if (volet.quiz) {
      majLanguette(volet.quiz);
      var c = volet.quiz.cartes[volet.n];
      if (dedans && c && !c.hidden) try { (c._bn.hidden ? c._bv : c._bn).focus({ preventScroll: true }); } catch (e) {}
    }
  }
  function majLanguette(quiz) {
    if (!volet) return;                           // l'onglet n'existe qu'après une première correction
    var c = quiz.cartes[quiz.i];
    var ok = quiz.fin.hidden && c && !c.hidden && quiz.etat[quiz.i].vue && !volet.el.classList.contains('ouvert') && quiz.racine.getClientRects().length > 0;
    volet.languette.hidden = !ok; volet.languetteQuiz = quiz;
  }

  /* ======================= 5 ter. Réglages d'un quiz à thèmes ======================= */
  /* window.QUIZ_CONFIG[id] = { etiquette, titre, sousTitre, themes: [id de QUIZ…], choix: [10, 20…], defaut: 20 }.
     Écran de départ : nombre de questions, thèmes (tous cochés par défaut), bouton « Lancer le quiz ». */

  /* ----- QUIZ NOTÉ (M. Colin, 15 nov. 2026) : pseudo donné en classe, tirage imposé, une seule réponse par question,
     note sur 20 et corrections à la fin, résultat chiffré pour le professeur (clé publique ECDH P-256) et envoyé à
     /api/quiz-notes (Worker Cloudflare + D1). Réglage : QUIZ_CONFIG[id].note = {n, cle (JWK publique), envoi}. ----- */
  /* RAPPORT DÉTAILLÉ (M. Colin, 17 nov. 2026 : « avoir accès à un rapport détaillé avec les questions eues par les élèves
     et les réponses données ») : chaque question du paquet chiffré porte l'énoncé tel que l'élève l'a vu (texte + LaTeX
     de la banque, variante générée comprise ; tableau, arbre, propositions dans l'ordre affiché, parties d'un exercice ;
     ni correction, ni image), sa réponse (LaTeX tapé, case par case, proposition cochée…), la bonne réponse, le détail
     case par case / question par question et le message de l'erreur repérée. notes.html le relit (clé privée). */
  var CHAMPS_RAPPORT = ['type', 'label', 'labelX', 'enonce', 'enonceApres', 'prefixe', 'suffixe', 'gauche', 'droite', 'tableau', 'arbre', 'modele', 'propositions', 'figureAlt', 'ens', 'palette'];
  /* Figures du rapport (M. Colin, 25 nov. 2026 : « voir les éléments de la question comme les tableaux ou les courbes ») :
     une image n'est toujours pas envoyée, mais son EMPREINTE l'est (« [figure:clé] », q.figure = clé) ; notes.js retrouve
     l'image dans assets/notes-figures/<quiz>.bin (chiffré pour le professeur, écrit par docs/quiz/notes/figures_notes.py,
     même empreinte : longueur en base 36, « - », FNV-1a 32 bits sur les unités UTF-16). */
  function empreinteFig(src) {
    src = String(src); var h = 0x811c9dc5;
    for (var k = 0; k < src.length; k++) { h ^= src.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
    return src.length.toString(36) + '-' + h.toString(36);
  }
  var RE_IMG_SRC = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/i;
  function marqueImage(t) { if (/\bqz-ecran-etroit\b/.test(t)) return '';   // version téléphone d'une figure : la version large suffit
    var m = RE_IMG_SRC.exec(t), src = m ? (m[1] != null ? m[1] : m[2]) : ''; return /^data:image\//.test(src) ? '[figure:' + empreinteFig(src) + ']' : '[figure]'; }
  function sansImage(x) {                       // une image (data URI) n'est jamais envoyée : « [figure:empreinte] » à sa place
    if (typeof x === 'string') return x.replace(/<img\b[^>]*>/gi, marqueImage).split(/(<pre\b[\s\S]*?<\/pre>)/i)   // espaces insécables gardés ;
      .map(function (t, i) { return i % 2 ? t : t.replace(/[ \t\r\n]+/g, ' '); }).join('');                     // programme (<pre>) tel quel
    if (Array.isArray(x)) return x.map(sansImage);
    if (x && typeof x === 'object') { var o = {}; for (var k in x) o[k] = sansImage(x[k]); return o; }
    return x;
  }
  function questionRapport(q, s) {
    var o = {};
    CHAMPS_RAPPORT.forEach(function (k) { if (q[k] != null && q[k] !== '') o[k] = sansImage(q[k]); });
    if (q.ligne || q.ligneSigne) o.ligneLabel = sansImage((q.ligne || q.ligneSigne).label || '');   // libellé de la ligne des signes
    if (q.type === 'scratch') {                              // blocs : ce qui s'affiche, jamais la logique (besoins, faits)
      o.pieces = q.pieces.map(function (p) { var x = { id: p.id, t: p.t, g: p.g }; if (p.ferme) x.ferme = p.ferme; if (p.trous) x.trous = p.trous; return x; });
      if (q.jetons) o.jetons = q.jetons;
    }
    if (q.figure) o.figure = /^data:image\//.test(String(q.figure)) ? empreinteFig(q.figure) : true;
    if (s && s.ordre) o.ordre = s.ordre.slice();            // QCM : ordre des propositions vu par l'élève (lettres A, B…)
    if (s && s.ordreD) o.ordreD = s.ordreD.slice();         // associer : ordre des pastilles
    if (q.parties) o.parties = q.parties.map(function (pa, i) { return questionRapport(pa, s && s.parties && s.parties[i] && s.parties[i].s); });
    return o;
  }
  function svRapport(x) {                       // tableau de signes / de variations (élève ou attendu) : tout en LaTeX
    var t = x.tex || {}, n = function (v, l) { return l != null && String(l).trim() ? String(l).slice(0, 60) : v == null || (typeof v === 'number' && isNaN(v)) ? '' : texTableau(v); };
    return { sv: 1, vide: !!x.vide, gauche: n(x.gauche, t.gauche), droite: n(x.droite, t.droite),
      valeurs: (x.valeurs || []).slice(0, 30).map(function (v, i) { return n(v, (t.valeurs || [])[i]); }),
      traits: (x.traits || []).slice(0, 30).map(String), signes: (x.signes || []).slice(0, 31).map(function (v) { return v ? String(v) : ''; }),
      fleches: (x.fleches || []).slice(0, 31).map(function (v) { return v ? String(v) : ''; }),
      images: (x.images || []).slice(0, 32).map(function (v, i) { return v === null && !(t.images || [])[i] ? null : n(v, (t.images || [])[i]); }) };
  }
  function reponseRapport(x) {                  // réponse compacte : textes de 300 caractères au plus (paquet borné)
    if (x == null) return null;
    if (typeof x === 'object' && !Array.isArray(x) && Array.isArray(x.valeurs)) return x.sv === 1 ? x : svRapport(x);
    if (typeof x === 'string') return x.length > 300 ? x.slice(0, 300) + '…' : x;
    if (typeof x === 'number' || typeof x === 'boolean') return x;
    if (Array.isArray(x)) return x.slice(0, 60).map(reponseRapport);
    return null;
  }
  function detailRapport(q, rep, r) {           // case par case (1 / 0) ; exercice : points, cases et message de chaque question
    switch (q.type) {
      case 'cases': return detailCases(q, rep || []).map(Number);
      case 'tableau': case 'arbre': return detailGrille(q, rep || []).map(Number);
      case 'exercice': return q.parties.map(function (pa, i) {
        var ri = r && r.parties && r.parties[i], x = (rep || [])[i], o = { p: Math.round(pointsReponse(pa, x, ri) * 1e6) / 1e6 };
        var c = detailRapport(pa, x, ri); if (c) o.c = c;
        if (ri && (ri.etat === 'faux' || ri.etat === 'rate') && ri.msg) o.m = reponseRapport(ri.msg);
        return o;
      });
      default: return null;
    }
  }
  function attenduRapport(q, rep) {               // bonne réponse du rapport : avec des variantes (blocs), la plus proche de la réponse
    if (q.type === 'signes' || q.type === 'variations') {   // écritures de la banque (\frac{5}{3}, 2\mathrm{e}), pas leurs valeurs
      var b = q.bornes || [-Infinity, Infinity], lg = q.ligne || q.ligneSigne;
      return { sv: 1, gauche: texTableau(b[0]), droite: texTableau(b[1]), valeurs: q.valeurs.map(texTableau), traits: lg ? lg.traits.slice() : [],
        signes: lg ? lg.signes.slice() : [], fleches: (q.fleches || []).slice(), images: (q.images || []).map(function (v) { return v == null ? null : texTableau(v); }) };
    }
    if (q.type === 'exercice') return q.parties.map(function (pa, i) { return attenduRapport(pa, rep && rep[i]); });
    return q.type === 'associer' && q.variantes && rep ? attenduAssocier(q, rep) : reponseAttendue(q);
  }
  function rapportQuestion(d, q, e, s) {
    if (q.famille) d.famille = q.famille;
    d.q = questionRapport(q, s);
    d.a = reponseRapport(attenduRapport(q, e.repondue ? e.brute : null));   // bonne réponse
    if (!e.repondue) return;
    d.r = reponseRapport(e.brute);                          // réponse de l'élève
    var c = detailRapport(q, e.brute, e.res); if (c) d.c = c;
    if (q.type !== 'exercice' && e.res && e.res.etat === 'faux' && e.res.msg) d.m = reponseRapport(e.res.msg);   // erreur repérée (piège) ; exercice : par question
  }
  /* Le paquet est compressé (deflate-raw, octet 0 en tête) quand le navigateur sait le faire : ~10 Ko au lieu de ~45 Ko
     pour le pire tirage (rapport de sortie envoyé par sendBeacon, limité à 64 Ko) ; sinon, JSON tel quel (« { » en tête). */
  function compresser(u) {
    try {
      if (!window.CompressionStream || !window.Response || !window.Blob) return Promise.resolve(null);
      var flux = new Blob([u]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return new Response(flux).arrayBuffer().then(function (b) { var z = new Uint8Array(b.byteLength + 1); z.set(new Uint8Array(b), 1); return z; }, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  function b64(u) { u = new Uint8Array(u); var t = ''; for (var k = 0; k < u.length; k++) t += String.fromCharCode(u[k]); return btoa(t); }
  function chiffrerPourProf(jwk, obj) {
    var S = crypto.subtle, pub, eph;
    return S.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      .then(function (k) { pub = k; return S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']); })
      .then(function (k) { eph = k; return S.deriveKey({ name: 'ECDH', public: pub }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']); })
      .then(function (cle) {
        var iv = crypto.getRandomValues(new Uint8Array(12)), brut = new TextEncoder().encode(JSON.stringify(obj));
        return compresser(brut).then(function (z) { return S.encrypt({ name: 'AES-GCM', iv: iv }, cle, z || brut); }).then(function (ct) {
          return S.exportKey('jwk', eph.publicKey).then(function (e) { return { epk: { x: e.x, y: e.y }, iv: b64(iv), ct: b64(ct) }; });
        });
      });
  }
  /* Paquet d'un quiz noté : jamais plus de 60 000 caractères (sendBeacon et fetch keepalive, qui portent le rapport de
     sortie, refusent au-delà de 64 Kio ; le Worker accepte 90 000) ; s'il le fallait (réponses démesurées, navigateur sans
     compression), le rapport est allégé : sans les énoncés (allege: 1, l'ordre des lettres d'un QCM gardé), puis sans
     détail (allege: 2) ; la note et les points restent. */
  var MAX_PAQUET = 60000;
  function allege(obj, niveau) {
    var o = {}, k; for (k in obj) o[k] = obj[k];
    var garde = ['ref', 'theme', 'type', 'points', 'repondue', 'famille'];
    o.questions = (obj.questions || []).map(function (d) {
      var x = {}; for (var c in d) if (niveau === 1 ? c !== 'q' : garde.indexOf(c) >= 0) x[c] = d[c];
      if (niveau === 1 && d.q && d.q.ordre) x.ordre = d.q.ordre;   // réponse d'un QCM lisible (« B. ») sans l'énoncé
      return x; });
    o.allege = niveau; return o;
  }
  function chiffrerNote(jwk, obj) {
    var taille = function (p) { return JSON.stringify(p).length + 40; };
    return chiffrerPourProf(jwk, obj).then(function (p) {
      if (taille(p) <= MAX_PAQUET) return p;
      return chiffrerPourProf(jwk, allege(obj, 1)).then(function (p1) { return taille(p1) <= MAX_PAQUET ? p1 : chiffrerPourProf(jwk, allege(obj, 2)); });
    });
  }
  var ATTENTE = 'colineaire.notes.attente';
  function lireAttente() { try { return JSON.parse(localStorage.getItem(ATTENTE) || '[]'); } catch (e) { return []; } }
  function ecrireAttente(l) { try { localStorage.setItem(ATTENTE, JSON.stringify(l)); } catch (e) {} }
  function poster(url, paquet) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(paquet) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return true; });
  }
  function renvoyerAttente(url) {                 // résultats restés en attente (pas de réseau) : renvoyés à la visite suivante
    var l = lireAttente(); if (!l.length) return;
    var reste = [];
    l.reduce(function (p, paquet) { return p.then(function () { return poster(url, paquet).catch(function () { reste.push(paquet); }); }); }, Promise.resolve())
      .then(function () { ecrireAttente(reste); });
  }
  /* Sortie du quiz (M. Colin, 15 nov. 2026) : le rapport de la tentative en cours (réponses déjà données, les autres à 0)
     est chiffré d'avance après chaque réponse ; si l'élève quitte la page (onglet fermé, rechargement, autre page,
     application fermée), il part tout seul (sendBeacon) et la tentative est close : en revenant, l'élève repart d'un
     nouveau tirage. Les paquets d'une même tentative portent le même numéro : notes.html n'en garde que le dernier. */
  var ENCOURS = 'colineaire.notes.encours';
  function envoyerSortie(url, paquet) {
    var corps = JSON.stringify(paquet);
    try { if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([corps], { type: 'application/json' }))) return true; } catch (e) {}
    try { fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps, keepalive: true }); return true; } catch (e) {}
    return false;
  }
  function renvoyerEncours(url) {                 // rapport d'une tentative quittée qui n'a pas pu partir : envoyé à la visite suivante
    var p = null; try { p = JSON.parse(localStorage.getItem(ENCOURS) || 'null'); } catch (e) {}
    if (!p) return;
    poster(url, p).then(function () { try { localStorage.removeItem(ENCOURS); } catch (e) {} }, function () {});
  }
  /* Plein écran (demandé au début, message dès qu'on en sort) ; copier, couper, coller, clic droit, sélection : bloqués
     sur la page du quiz noté (sauf la case du pseudo). */
  function pleinEcranPossible() { var d = document.documentElement; return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(d.requestFullscreen || d.webkitRequestFullscreen); }
  function enPleinEcran() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function demanderPleinEcran() {
    var d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
    try { var r = f.call(d, { navigationUI: 'hide' }); return r && r.then ? r : Promise.resolve(); } catch (e) { return Promise.reject(e); }
  }
  function quitterPleinEcran() { var f = document.exitFullscreen || document.webkitExitFullscreen; if (f && enPleinEcran()) try { var r = f.call(document); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
  var antiCopieInstalle = false;
  function antiCopie() {
    if (antiCopieInstalle) return; antiCopieInstalle = true;
    document.documentElement.classList.add('qn-protege');
    var libre = function (ev) { var t = ev.target; return t && t.classList && t.classList.contains('qn-pseudo'); };
    var bloque = function (ev) { if (libre(ev)) return; ev.preventDefault(); ev.stopImmediatePropagation(); };
    ['copy', 'cut', 'paste', 'contextmenu', 'dragstart', 'drop'].forEach(function (t) { document.addEventListener(t, bloque, true); });
    document.addEventListener('selectstart', function (ev) {
      var p = ev.composedPath ? ev.composedPath() : [];
      for (var k = 0; k < p.length; k++) if (p[k].tagName === 'MATH-FIELD' || p[k].tagName === 'INPUT') return;
      ev.preventDefault();
    }, true);
    document.addEventListener('keydown', function (ev) {            // raccourcis copier / couper / coller / tout sélectionner
      if (!(ev.ctrlKey || ev.metaKey) || libre(ev)) return;
      var k = (ev.key || '').toLowerCase();
      if (k === 'c' || k === 'x' || k === 'v' || k === 'insert' || (k === 'a' && !(ev.target && ev.target.tagName === 'MATH-FIELD'))) { ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
  }
  function QuizNote(racine, cfg) {
    var self = this;
    this.racine = racine; this.cfg = cfg; this.pseudo = '';
    try { this.pseudo = sessionStorage.getItem('colineaire.pseudo') || ''; } catch (e) {}
    this.url = cfg.note.envoi || '/api/quiz-notes';
    renvoyerAttente(this.url); renvoyerEncours(this.url);
    antiCopie();
    var sortie = function () { self.sortir(); };
    window.addEventListener('pagehide', sortie);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') self.sortir(true); });
    window.addEventListener('pageshow', function (ev) { if (ev.persisted && self.close) self.afficher(true); });   // retour arrière : pas de reprise
    window.addEventListener('beforeunload', function (ev) { if (self.enCours()) { ev.preventDefault(); ev.returnValue = ''; } });
    document.addEventListener('fullscreenchange', function () { self.majPleinEcran(); });
    document.addEventListener('webkitfullscreenchange', function () { self.majPleinEcran(); });
    this.afficher();
  }
  QuizNote.prototype.enCours = function () { return !!(this.quiz && !this.quiz.noteFinie && !this.close); };
  QuizNote.prototype.preparer = function (bilan) {   // rapport de sortie chiffré d'avance (la page qui se ferme n'attend pas)
    var self = this, cfg = this.cfg, k = (this.version = (this.version || 0) + 1), t = new Date();
    var obj = { quiz: cfg.id, tentative: this.tentative, statut: 'quitté', pseudo: this.pseudo, debut: this.debut.toISOString(), fin: t.toISOString(),
                duree: Math.round((t - this.debut) / 1000), note: bilan.note, points: bilan.points, total: bilan.total, repondues: bilan.repondues,
                questions: bilan.details };
    chiffrerNote(cfg.note.cle, obj).then(function (paquet) {
      if (k !== self.version || !self.enCours()) return;
      paquet.quiz = cfg.id; self.partiel = paquet; self.partielEnvoye = false;
      try { localStorage.setItem(ENCOURS, JSON.stringify(paquet)); } catch (e) {}
    }).catch(function () {});
  };
  QuizNote.prototype.sortir = function (cache) {
    if (!this.enCours() || !this.partiel) return;
    if (!this.partielEnvoye && envoyerSortie(this.url, this.partiel)) {
      this.partielEnvoye = true; try { localStorage.removeItem(ENCOURS); } catch (e) {}
    }
    if (!cache) this.close = true;                   // page quittée : la tentative est finie
  };
  QuizNote.prototype.majPleinEcran = function () {
    var v = this.voile;
    if (!this.pleinEcran || !this.enCours() || enPleinEcran()) { if (v) v.hidden = true; return; }
    if (!v) {
      v = this.voile = el('div', 'qn-voile');
      v.setAttribute('role', 'alertdialog'); v.setAttribute('aria-modal', 'true');
      var b = el('div', 'qn-voile-boite',
        '<p class="qn-voile-titre">Tu as quitté le plein écran</p>' +
        '<p>Le quiz noté se fait en plein écran. Reviens-y pour continuer : tes réponses sont gardées.</p>');
      var bt = el('button', 'bouton', 'Revenir en plein écran'); bt.type = 'button';
      bt.addEventListener('click', function () { demanderPleinEcran().catch(function () {}); });
      b.appendChild(bt); v.appendChild(b); document.body.appendChild(v);
    }
    v.hidden = false;
    setTimeout(function () { try { v.querySelector('button').focus({ preventScroll: true }); } catch (e) {} }, 30);
  };
  QuizNote.prototype.afficher = function (quitte) {
    var self = this, cfg = this.cfg, r = this.racine, N = cfg.note.n || 20;
    this.quiz = null; this.close = false; this.partiel = null; this.pleinEcran = false;
    if (this.voile) this.voile.hidden = true;
    fermerVolet(); if (volet) volet.languette.hidden = true;
    r.innerHTML = '';
    var tete = el('div', 'quiz-tete');
    tete.appendChild(el('div', 'quiz-titres', '<span class="quiz-etiquette">' + cfg.etiquette + '</span><h2>' + cfg.titre + '</h2>' +
      '<p class="quiz-sous-titre">Quiz noté : ' + N + ' questions tirées au hasard dans tout le chapitre.</p>'));
    r.appendChild(tete);
    var carte = el('section', 'quiz-carte quiz-reglages qn-accueil');
    var f = el('form', 'qn-form'); f.setAttribute('autocomplete', 'off');
    f.appendChild(el('label', 'qn-label', 'Écris le pseudo donné en classe'));
    var i = el('input', 'qn-pseudo'); i.type = 'text'; i.maxLength = 40; i.value = this.pseudo;
    i.setAttribute('autocapitalize', 'off'); i.setAttribute('spellcheck', 'false'); i.id = 'qn-pseudo-' + (cfg.id || 'quiz');
    f.firstChild.setAttribute('for', i.id);
    f.appendChild(i);
    var regles = el('ul', 'qn-regles',
      '<li>Une seule réponse par question : réfléchis bien avant de valider. Il faut répondre pour passer à la suivante.</li>' +
      '<li>Ta note sur 20 et les corrections s’affichent à la fin.</li>' +
      '<li>Ton résultat est envoyé à M. Colin avec ton pseudo.</li>' +
      '<li>Si tu quittes la page avant la fin, ta tentative s’arrête là : elle est envoyée telle quelle (questions sans réponse à 0) et tu ne pourras pas la reprendre.</li>' +
      '<li>Copier et coller sont désactivés.</li>' +
      (pleinEcranPossible() ? '<li><strong>Le quiz se fait en plein écran</strong> : il s’ouvre en plein écran quand tu commences ; si tu en sors, un message te demande d’y revenir.</li>' : ''));
    f.appendChild(regles);
    var m = el('p', 'quiz-message'); m.setAttribute('role', 'alert'); f.appendChild(m);
    if (quitte) { m.className = 'quiz-message info'; m.textContent = 'Tu as quitté le quiz : ta tentative a été envoyée à M. Colin telle quelle. Tu peux en commencer une nouvelle.'; }
    var a = el('div', 'quiz-actions');
    var go = el('button', 'bouton qn-commencer', 'Commencer le quiz noté <span aria-hidden="true">›</span>'); go.type = 'submit';
    a.appendChild(go); f.appendChild(a);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var p = i.value.replace(/\s+/g, ' ').trim();
      if (p.length < 2) { m.className = 'quiz-message ko'; m.textContent = 'Écris ton pseudo (celui donné en classe).'; i.focus(); return; }
      self.pseudo = p; try { sessionStorage.setItem('colineaire.pseudo', p); } catch (e) {}
      if (pleinEcranPossible()) demanderPleinEcran().then(function () { self.pleinEcran = enPleinEcran(); }, function () {});   // dans le clic : seul moment permis
      self.lancer();
    });
    carte.appendChild(f); r.appendChild(carte);
    setTimeout(function () { try { i.focus({ preventScroll: true }); } catch (e) {} }, 50);
  };
  QuizNote.prototype.lancer = function () {
    var self = this, cfg = this.cfg;
    var source = { etiquette: cfg.etiquette, titre: cfg.titre, sousTitre: 'Quiz noté · pseudo : ' + echapper(this.pseudo), questions: [],
                   tirage: { depuis: cfg.themes.slice(), n: cfg.note.n || 20, equilibre: !!cfg.equilibre } };   // equilibre : sous-banques en proportion (Seconde CH03)
    var revueForme = !!cfg.revueForme;
    this.debut = new Date();
    this.tentative = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    this.racine._quiz = this;
    this.quiz = new Quiz(this.racine, source, { note: {
      revueForme: revueForme,
      maj: function (b) { self.preparer(b); },
      fin: function (res) { self.version = (self.version || 0) + 1; self.partiel = null; try { localStorage.removeItem(ENCOURS); } catch (e) {}
                            if (self.voile) self.voile.hidden = true; quitterPleinEcran(); return self.envoyer(res); },
      recommencer: function () { self.afficher(); self.racine.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    } });  this.preparer(this.quiz.bilanNote());               // quitter avant la première réponse : 0 / 20, envoyé aussi
  };
  QuizNote.prototype.envoyer = function (res) {
    var cfg = this.cfg, fin = new Date();
    var obj = { quiz: cfg.id, tentative: this.tentative, statut: 'terminé', pseudo: this.pseudo, debut: this.debut.toISOString(), fin: fin.toISOString(),
                duree: Math.round((fin - this.debut) / 1000), note: res.note, points: res.points, total: res.total, repondues: res.repondues, questions: res.details };
    var url = this.url;
    return chiffrerNote(cfg.note.cle, obj).then(function (paquet) {
      paquet.quiz = cfg.id;
      return poster(url, paquet).catch(function (e) { var l = lireAttente(); l.push(paquet); ecrireAttente(l); throw e; });
    });
  };
  function echapper(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pointsTexte(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }
  /* points d'une question : « 0,5 point », « 0,75 point », « 2/3 de point », « 3/5 de point », « 7/12 de point » (charte
     § 11.2 septies, 16 nov. 2026) : demis et quarts en décimal, toute autre part en fraction IRRÉDUCTIBLE (le plus petit
     dénominateur qui convient) ; au-delà de 240, décimal à deux chiffres */
  function fractionPoints(x) {
    for (var d = 1; d <= 240; d++) {
      var k = Math.round(x * d);
      if (Math.abs(x - k / d) < 1e-9) return d === 1 || d === 2 || d === 4 ? pointsTexte(k / d) : k + '/' + d;
    }
    return pointsTexte(x);
  }
  function pointQuestion(x) { var t = fractionPoints(x); return t + (t.indexOf('/') >= 0 ? ' de point' : ' point'); }
  function noterBlocs(q, r) {                    // démonstration en blocs, quiz noté : inachevée, elle compte pour sa part ; un bloc inutile n'enlève rien
    if (enBlocs(q)) return r.incomplet ? { etat: 'faux', msg: r.msg, part: r.part } : r.trop ? { etat: 'juste' } : r;
    if (q.type !== 'exercice' || !r.parties) return r;
    var ps = r.parties.map(function (x, i) { return noterBlocs(q.parties[i], x); });
    return ps.some(function (x, i) { return x !== r.parties[i]; }) ? bilanExercice(ps) : r;
  }
  Quiz.prototype.validerNote = function (n) {
    var c = this.cartes[n], e = this.etat[n], q = c._q;
    if (this.noteFinie || e.repondue) return;
    var rep = c._saisie ? c._saisie.lire() : null;
    var r = c._saisie ? verifierReponse(q, rep) : c._lire();   // sans marquer les cases : rien ne trahit la réponse
    c._msg.className = 'quiz-message';
    r = noterBlocs(q, r);
    if (q.type === 'exercice' && r.reste && r.reste.length) {
      var aCompleter = r.reste.filter(function (i) { return r.parties[i] && r.parties[i].etat === 'lecture' && r.parties[i].msg; });   // commencée, pas finie
      ecrireMsg(c._msg, 'Réponds à toutes les questions de l’exercice (il reste ' + (r.reste.length > 1 ? 'les questions ' : 'la question ') + numeros(r.reste) + ').'
        + aCompleter.map(function (i) { return ' Question ' + (i + 1) + ' : ' + r.parties[i].msg; }).join(''));
      c._msg.classList.add('info'); return;
    }
    if (r.etat === 'lecture') { ecrireMsg(c._msg, r.msg); c._msg.classList.add('info'); return; }
    e.repondue = true; e.res = r; e.rep = rep;
    e.brute = c._saisie ? rep : (c._lire && c._lire.valeurs ? c._lire.valeurs() : null);   // rapport détaillé (17 nov. 2026)
    // au prorata (M. Colin, 16 nov. 2026) : « compléter » (cases justes), tableau et arbre (cases justes), exercice (moyenne
    // de ses questions, chacune au prorata de ses cases) ; 1 ou 0 pour les autres types
    e.points = r.etat === 'juste' ? 1 : c._saisie ? pointsReponse(q, rep, r)
      : (q.type === 'cases' && typeof r.prorata === 'number' ? r.prorata : 0);
    c._fini = true;
    c._msg.textContent = 'Réponse enregistrée.'; c._msg.classList.add('info');
    c._bv.hidden = true; c._bs.hidden = true; c._bn.hidden = false; c._bn.className = 'bouton';
    c.querySelectorAll('.quiz-zone math-field').forEach(function (s) { s.readOnly = true; s.blur(); });
    c.querySelectorAll('.quiz-zone button').forEach(function (s) { s.disabled = true; });
    if (c._saisie) c._saisie.figer();
    window.mathVirtualKeyboard && window.mathVirtualKeyboard.hide();
    this.majPoints();
    if (this.opts.note.maj) this.opts.note.maj(this.bilanNote());   // rapport tenu prêt, au cas où l'élève quitte le quiz
    setTimeout(function () { try { c._bn.focus({ preventScroll: true }); } catch (x) {} }, 50);
  };
  Quiz.prototype.bilanNote = function () {        // note du moment : une question sans réponse compte 0
    var etat = this.etat, cartes = this.cartes || [], total = etat.length, pts = 0, rep = 0;
    etat.forEach(function (e) { pts += e.points || 0; if (e.repondue) rep++; });
    return { note: Math.round(pts / total * 20 * 100) / 100, points: Math.round(pts * 100) / 100, total: total, repondues: rep,
      details: this.def.questions.map(function (q, j) {
        var d = { ref: q.ref || '', theme: q.theme || '', type: q.type, points: Math.round((etat[j].points || 0) * 1e6) / 1e6, repondue: !!etat[j].repondue };
        try { rapportQuestion(d, q, etat[j], cartes[j] && cartes[j]._saisie); } catch (x) {}   // rapport détaillé : jamais bloquant
        return d; }) };
  };
  Quiz.prototype.terminerNote = function (force) {
    var self = this, etat = this.etat, total = etat.length;
    fermerVolet(); this.cartes.forEach(function (c) { c.hidden = true; });
    this.fin.innerHTML = '';
    var sans = []; etat.forEach(function (e, j) { if (!e.repondue) sans.push(j); });
    if (sans.length && !force && !this.noteFinie) {
      this.fin.appendChild(el('p', 'quiz-num', 'Avant de terminer'));
      this.fin.appendChild(el('p', 'quiz-detail', sans.length > 1 ? 'Il reste ' + sans.length + ' questions sans réponse (' + numeros(sans) + ') : elles compteront 0.'
        : 'Il reste une question sans réponse (' + numeros(sans) + ') : elle comptera 0.'));
      var a0 = el('div', 'quiz-actions');
      var rv = el('button', 'bouton', 'Revenir aux questions'); rv.type = 'button'; rv.addEventListener('click', function () { self.aller(sans[0]); });
      var tq = el('button', 'bouton secondaire', 'Terminer quand même'); tq.type = 'button'; tq.addEventListener('click', function () { self.terminerNote(true); });
      a0.appendChild(rv); a0.appendChild(tq); this.fin.appendChild(a0);
      this.fin.hidden = false; this.majPoints(); majLanguette(this);
      this.fin.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    var premiere = !this.noteFinie;
    this.noteFinie = true;
    var bn = this.bilanNote(), note = bn.note;
    if (premiere) {
      this.cartes.forEach(function (c, j) {                  // relecture : chaque carte dit ce qu'elle a rapporté, correction ouverte
        var e = etat[j], q = c._q;
        c._fini = true; c._bv.hidden = true; c._bs.hidden = false; c._bn.hidden = false; c._bn.className = 'bouton secondaire';
        c._bn.innerHTML = j + 1 < total ? 'Question suivante' : 'Revoir la note';
        c.querySelectorAll('.quiz-zone math-field').forEach(function (s) { s.readOnly = true; });
        c.querySelectorAll('.quiz-zone button').forEach(function (s) { s.disabled = true; });
        if (c._saisie) {
          c._saisie.figer();
          if (e.res && e.repondue && c._saisie.marquerFin) try { c._saisie.marquerFin(e.rep, e.res); } catch (x) {}   // tableau, arbre, exercice : chaque case / question marquée
          else if (e.res && q.type !== 'exercice') try { c._saisie.marquer(e.res); } catch (x) {}
        }
        var partiel = e.points > 0 && e.points < 1;
        if (q.type === 'cases' && e.repondue && c._lire && c._lire.marquerCases) try { c._lire.marquerCases(); } catch (x) {}
        c.classList.toggle('reussie', e.points === 1); c.classList.toggle('partielle', partiel); c.classList.toggle('ratee', !(e.points > 0));
        c._msg.className = 'quiz-message ' + (e.points === 1 ? 'ok' : partiel ? 'partiel' : 'ko');
        c._msg.textContent = !e.repondue ? 'Pas de réponse : 0 point.' : e.points === 1 ? 'Juste : 1 point.'
          : (partiel ? 'En partie juste : ' + pointQuestion(e.points) + '.' : 'Faux : 0 point.');
        /* option revueForme du quiz (Seconde CH03, M. Colin, 21 nov. 2026 : des élèves factorisaient sans réduire les facteurs et
           ne comprenaient pas pourquoi ils n'avaient pas le point) : une réponse ÉGALE mais mal écrite dit pourquoi, à la fin
           seulement (« Faux : 0 point. C'est bien factorisé, mais chaque facteur doit être réduit… ») */
        if (self.opts.note.revueForme && e.repondue && !(e.points > 0) && e.res && e.res.forme && e.res.msg)
          ecrireMsg(c._msg, 'Faux : 0 point. ' + e.res.msg);
      });
      this.envoi = this.opts.note.fin(bn);
    }
    this.fin.appendChild(el('p', 'quiz-num', 'Note'));
    this.fin.appendChild(el('p', 'quiz-score qn-note', '<strong>' + pointsTexte(note) + ' / 20</strong>'));
    var justes = etat.filter(function (e) { return e.points === 1; }).length;
    this.fin.appendChild(el('p', 'quiz-detail', justes + ' question' + (justes > 1 ? 's' : '') + ' juste' + (justes > 1 ? 's' : '') + ' sur ' + total +
      ' · touche un numéro pour revoir une question et sa correction.'));
    var st = el('p', 'quiz-message info qn-envoi', 'Envoi du résultat à M. Colin…'); st.setAttribute('role', 'status'); this.fin.appendChild(st);
    var a = el('div', 'quiz-actions');
    var nt = el('button', 'bouton', 'Nouvelle tentative'); nt.type = 'button'; nt.addEventListener('click', function () { self.opts.note.recommencer(); });
    a.appendChild(nt); this.fin.appendChild(a);
    (this.envoi || Promise.resolve()).then(function () { st.className = 'quiz-message ok qn-envoi'; st.textContent = 'Résultat envoyé à M. Colin.'; },
      function () { st.className = 'quiz-message ko qn-envoi'; st.textContent = 'Le résultat n’a pas pu être envoyé (pas de connexion ?) : il est gardé sur cet appareil et partira à ta prochaine visite de ce quiz.'; });
    this.fin.hidden = false;
    this.majPoints(); majLanguette(this);
    this.fin.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  /* Nombre de questions de chaque thème : pour le PROFESSEUR seulement (M. Colin, 24 déc. 2026, tous les quiz). Même
     reconnaissance que l'espace élèves : connecté dans l'Espace professeur sur cet appareil, et pas en « vue élève ».
     Simple affichage, pas un secret (les banques de l'accès libre sont publiques). */
  function vueProf() {
    try {
      return !!JSON.parse(localStorage.getItem('colineaire.admin') || sessionStorage.getItem('colineaire.admin') || 'null')
        && sessionStorage.getItem('colineaire.vue') !== 'eleve';
    } catch (e) { return false; }
  }
  function Reglages(racine, cfg) {
    this.racine = racine; this.cfg = cfg; this.prof = vueProf();
    this.n = cfg.defaut || 20;
    this.coches = {}; var self = this;
    cfg.themes.forEach(function (id) { self.coches[id] = true; });
    this.afficher();
  }
  Reglages.prototype.banque = function (id) { var d = (window.QUIZ || {})[id]; return d ? d.questions.length : 0; };
  /* Nombre de questions qu'un tirage peut vraiment servir (TERM CH05, relecture du 17 nov. 2026) : une seule question
     par famille (q.famille) ; sans familles (Automatismes), c'est la taille des banques. */
  Reglages.prototype.servables = function (ch) {
    var vues = {}, n = 0;
    ch.forEach(function (id) { var d = (window.QUIZ || {})[id]; if (d) d.questions.forEach(function (q) { if (!q.famille) n++; else if (!vues[q.famille]) { vues[q.famille] = 1; n++; } }); });
    return n;
  };
  Reglages.prototype.afficher = function () {
    var self = this, cfg = this.cfg, r = this.racine;
    fermerVolet(); if (volet) volet.languette.hidden = true;
    r.innerHTML = '';
    var tete = el('div', 'quiz-tete');
    tete.appendChild(el('div', 'quiz-titres', '<span class="quiz-etiquette">' + cfg.etiquette + '</span><h2>' + cfg.titre + '</h2>' +
      '<p class="quiz-sous-titre">' + (cfg.sousTitre || 'Choisis le nombre de questions et les thèmes, puis lance le quiz.') + '</p>'));
    r.appendChild(tete);
    var carte = el('section', 'quiz-carte quiz-reglages');
    // nombre de questions
    var f1 = el('fieldset', 'qr-bloc'); f1.appendChild(el('legend', '', 'Nombre de questions'));
    var nb = el('div', 'qr-nombres');
    (cfg.choix || [10, 20, 30, 40]).forEach(function (k) {
      var l = el('label', 'qr-nombre'), i = el('input'); i.type = 'radio'; i.name = 'qr-n-' + (cfg.id || 'quiz'); i.value = k; i.checked = k === self.n;
      i.addEventListener('change', function () { self.n = k; self.maj(); });
      l.appendChild(i); l.appendChild(el('span', '', String(k))); nb.appendChild(l);
    });
    f1.appendChild(nb); carte.appendChild(f1);
    // niveaux de difficulté (cfg.niveaux = [{ titre, detail, themes }], 2nde calcul, 22 déc. 2026) : une case coche ou décoche
    // ce niveau dans TOUS les thèmes ; elle suit les sous-types cochés dessous (« en partie » : tiret)
    this.casesNiveaux = [];
    if (cfg.niveaux) {
      var f0 = el('fieldset', 'qr-bloc'); f0.appendChild(el('legend', '', 'Niveau de difficulté'));
      var ln = el('div', 'qr-themes qr-niveaux');
      cfg.niveaux.forEach(function (g) {
        var l = el('label', 'qr-theme'), i = el('input'); i.type = 'checkbox'; l.appendChild(i);
        l.appendChild(el('span', 'qr-case', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>'));
        l.appendChild(el('span', 'qr-nom', g.titre)); l.appendChild(el('span', 'qr-taille', g.detail || ''));
        i.addEventListener('change', function () { g.themes.forEach(function (id) { self.coches[id] = i.checked; }); self.cases.forEach(function (x) { x.checked = !!self.coches[x.value]; }); self.maj(); });
        self.casesNiveaux.push({ input: i, g: g }); ln.appendChild(l);
      });
      f0.appendChild(ln); carte.appendChild(f0);
    }
    // thèmes
    var f2 = el('fieldset', 'qr-bloc'); var lg = el('legend', 'qr-legende', '<span>Thèmes abordés</span>'); f2.appendChild(lg);
    this.bTout = bouton('qr-tout', 'Tout décocher');
    this.bTout.addEventListener('click', function () {
      var tous = cfg.themes.every(function (id) { return self.coches[id]; });
      cfg.themes.forEach(function (id) { self.coches[id] = !tous; });
      self.cases.forEach(function (x) { x.checked = !tous; });
      self.maj();
    });
    lg.appendChild(this.bTout);
    var liste = el('div', 'qr-themes' + (cfg.groupes ? ' qr-groupes' : '') + (cfg.niveaux ? ' qr-par-niveau' : '')); this.cases = []; this.casesGroupes = [];
    function caseTheme(id, parent) {
      var d = (window.QUIZ || {})[id]; if (!d) return null;
      var l = el('label', 'qr-theme'), i = el('input'); i.type = 'checkbox'; i.checked = !!self.coches[id]; i.value = id;
      i.addEventListener('change', function () { self.coches[id] = i.checked; self.maj(); });
      l.appendChild(i);
      l.appendChild(el('span', 'qr-case', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>'));
      l.appendChild(el('span', 'qr-nom', (cfg.noms && cfg.noms[id]) || d.titre));
      if (self.prof) l.appendChild(el('span', 'qr-taille', self.banque(id) + ' questions'));
      parent.appendChild(l); self.cases.push(i);
      return i;
    }
    if (cfg.groupes) {                            // un thème = un groupe de sous-types (2nde CH01, M. Colin 9 déc. 2026)
      cfg.groupes.forEach(function (g) {
        var bloc = el('div', 'qr-groupe'), tg = el('label', 'qr-theme qr-groupe-titre'), ig = el('input');
        ig.type = 'checkbox'; tg.appendChild(ig);
        tg.appendChild(el('span', 'qr-case', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>'));
        tg.appendChild(el('span', 'qr-nom', g.titre));
        var tt = self.prof ? el('span', 'qr-taille') : null; if (tt) tg.appendChild(tt);
        bloc.appendChild(tg);
        var sous = el('div', 'qr-sous'); bloc.appendChild(sous);
        g.themes.forEach(function (id) { caseTheme(id, sous); });
        ig.addEventListener('change', function () { g.themes.forEach(function (id) { self.coches[id] = ig.checked; }); self.cases.forEach(function (x) { x.checked = !!self.coches[x.value]; }); self.maj(); });
        self.casesGroupes.push({ input: ig, g: g, taille: tt });
        liste.appendChild(bloc);
      });
    } else cfg.themes.forEach(function (id) { caseTheme(id, liste); });
    f2.appendChild(liste); carte.appendChild(f2);
    this.resume = el('p', 'qr-resume'); this.resume.setAttribute('aria-live', 'polite'); carte.appendChild(this.resume);
    var a = el('div', 'quiz-actions');
    this.bLancer = bouton('bouton qr-lancer', 'Lancer le quiz <span aria-hidden="true">›</span>');
    this.bLancer.addEventListener('click', function () { self.lancer(); });
    a.appendChild(this.bLancer); carte.appendChild(a);
    r.appendChild(carte);
    this.maj();
  };
  Reglages.prototype.choisis = function () { var self = this; return this.cfg.themes.filter(function (id) { return self.coches[id] && (window.QUIZ || {})[id]; }); };
  Reglages.prototype.maj = function () {
    var self = this, ch = this.choisis(), dispo = ch.reduce(function (s, id) { return s + self.banque(id); }, 0), serv = this.servables(ch);
    var tous = ch.length === this.cfg.themes.length;
    this.bTout.textContent = tous ? 'Tout décocher' : 'Tout cocher';
    (this.casesGroupes || []).forEach(function (cg) {        // case d'un groupe : cochée, vide ou « en partie » (tiret)
      var n = cg.g.themes.filter(function (id) { return self.coches[id]; }).length;
      cg.input.checked = n === cg.g.themes.length; cg.input.indeterminate = n > 0 && n < cg.g.themes.length;
      if (cg.taille) cg.taille.textContent = cg.g.themes.reduce(function (t, id) { return t + self.banque(id); }, 0) + ' questions';
    });
    (this.casesNiveaux || []).forEach(function (cn) {
      var n = cn.g.themes.filter(function (id) { return self.coches[id]; }).length;
      cn.input.checked = n === cn.g.themes.length; cn.input.indeterminate = n > 0 && n < cn.g.themes.length;
    });
    this.bLancer.disabled = !ch.length;
    this.resume.classList.toggle('alerte', !ch.length);
    var ou = tous ? 'dans tous les thèmes.' : 'dans ' + (ch.length === 1 ? 'le thème choisi.' : this.cfg.niveaux ? 'les thèmes et les niveaux choisis.' : 'les ' + ch.length + ' thèmes choisis.');
    // élève : ni la taille des banques, ni le nombre exact quand il n'y en a pas assez (« 40 questions au plus »)
    this.resume.innerHTML = !ch.length ? 'Coche au moins un thème.'
      : !this.prof ? '<strong>' + this.n + ' questions' + (this.n > serv ? ' au plus' : '') + '</strong>, tirées au hasard ' + ou
      : '<strong>' + Math.min(this.n, serv) + ' questions</strong> tirées au hasard parmi ' + dispo + ', ' + ou +
        (this.n > serv ? (serv < dispo ? ' (Pas davantage : deux questions trop proches ne sont jamais posées ensemble.)' : ' (Il n’y en a pas davantage.)') : '') + ' Vue du professeur : les élèves ne voient pas ces nombres.';
  };
  Reglages.prototype.lancer = function () {
    var self = this, ch = this.choisis(); if (!ch.length) return;
    var n = Math.min(this.n, this.servables(ch));
    var tous = ch.length === this.cfg.themes.length;
    var def = { etiquette: this.cfg.etiquette, titre: this.cfg.titre,
      sousTitre: n + ' questions tirées au hasard' + (tous ? ' dans tous les thèmes' : ch.length === 1 && !this.cfg.niveaux ? ' : ' + ((this.cfg.noms && this.cfg.noms[ch[0]]) || window.QUIZ[ch[0]].titre).toLowerCase() : (this.cfg.niveaux ? ' dans les thèmes et les niveaux choisis' : ' dans ' + ch.length + ' thèmes')) + ', nouveau tirage à chaque essai.',
      tirage: { depuis: ch, n: n, equilibre: !!this.cfg.equilibre }, questions: [] };   // ordre au hasard, thèmes mélangés (M. Colin, 13 nov. 2026 : le calcul ne vient plus toujours en premier)
    this.quiz = new Quiz(this.racine, def, { reglages: function () { self.afficher(); self.racine.scrollIntoView({ block: 'start', behavior: 'smooth' }); } });
    this.racine.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  /* ======================= 6. Démarrage ======================= */
  function compter(def) {                     // taille de la banque d'un quiz (avec tirage : toutes les questions possibles)
    if (!def.tirage || !def.tirage.depuis) return def.questions.length;
    return def.tirage.depuis.reduce(function (n, id) { var d = (window.QUIZ || {})[id]; return n + (d ? d.questions.length : 0); }, 0);
  }
  function majTuiles() {                       // calculé, jamais écrit à la main ; taille de la banque : professeur seulement (M. Colin, 24 déc. 2026)
    var prof = vueProf();
    Array.prototype.forEach.call(document.querySelectorAll('.ch-tuile[data-ouvre]'), function (t) {
      var bloc = document.getElementById(t.dataset.ouvre), c = t.querySelector('.ch-tuile-compte');
      var rc = bloc && bloc.querySelector('.quiz[data-quiz-config]'), cfg = rc && (window.QUIZ_CONFIG || {})[rc.dataset.quizConfig];
      if (cfg && c) {                            // quiz à thèmes : taille totale de la banque
        var tot = cfg.themes.reduce(function (s, id) { var d = (window.QUIZ || {})[id]; return s + (d ? d.questions.length : 0); }, 0);
        c.textContent = (prof ? tot + ' questions · ' : '') + (cfg.niveaux ? cfg.groupes.length + ' thèmes, ' + cfg.niveaux.length + ' niveaux' : cfg.themes.length + ' thèmes');
        return;
      }
      var r = bloc && bloc.querySelector('.quiz[data-quiz]');
      var def = r && (window.QUIZ || {})[r.dataset.quiz];
      if (!def || !c) return;
      var n = compter(def);
      c.textContent = def.tirage ? Math.min(def.tirage.n || 20, n) + ' questions au hasard' + (prof ? ' parmi ' + n : '') : n + ' questions';
    });
  }
  function demarrer() {
    majTuiles();
    var quiz = document.querySelectorAll('.quiz[data-quiz], .quiz[data-quiz-config]');
    if (!quiz.length) return;
    Promise.all([preparerMathLive(), MODES]).then(function (res) {
      var notes = res[1];
      // un champ MathLive créé dans un bloc masqué ne prend pas le focus : on construit le quiz quand il devient visible
      Array.prototype.forEach.call(quiz, function (r) {
        var cfg = r.dataset.quizConfig && (window.QUIZ_CONFIG || {})[r.dataset.quizConfig];
        var def = !cfg && (window.QUIZ || {})[r.dataset.quiz];
        if (!def && !cfg) return;
        if (cfg) cfg.id = r.dataset.quizConfig;
        function lancer() { if (r._quiz) return; r._quiz = cfg ? (cfg.note ? new QuizNote(r, cfg) : new Reglages(r, cfg)) : new Quiz(r, def); }
        function attendre() {
          if (r.getClientRects().length) { lancer(); return; }
          if (!window.ResizeObserver) { lancer(); return; }
          var ro = new ResizeObserver(function () { if (r.getClientRects().length) { ro.disconnect(); lancer(); } });
          ro.observe(r);
        }
        if (!cfg || !PAGE_QUIZ) { attendre(); return; }
        reglerMode(cfg, notes).then(function (mode) {           // quiz de chapitre : mode lu dans notes-modes.json
          r.dataset.quizMode = mode; r.dataset.quizModeSource = notes ? 'notes-modes' : 'page';
          if (mode !== 'indisponible') { attendre(); return; }
          r.innerHTML = '';
          r.appendChild(el('p', 'quiz-message ko', 'Le quiz noté n’a pas pu se charger. Vérifie ta connexion, puis recharge la page.'));
        });
      });
    });
  }
  window.ColineaireQuiz = {
    analyser: analyser, evaluer: evaluer, verifierExpr: verifierExpr, verifierCases: verifierCases, verifierEnsemble: verifierEnsemble,
    verifierIntervalles: verifierIntervalles, verifierComparer: verifierComparer, verifierTableau: verifierTableau, verifierRepere: verifierRepere,
    lireIntervalles: lireIntervalles, FORMES: FORMES, verifierCoords: verifierCoords,
    verifierCercle: verifierCercle, cercleSVG: cercleSVG,                                  // Première CH08 (23 déc. 2026)
    verifierDroite: verifierDroite, verifierInegalite: verifierInegalite, lireInegalite: lireInegalite,   // 2nde CH01 (9 déc. 2026)
    // TOUS les types (quiz de chapitre, 14 nov. 2026) : réponse au format de reponseAttendue(q), voir la section 2 bis
    verifierReponse: verifierReponse, reponseAttendue: reponseAttendue, verifierScratch: verifierScratch, scrJuger: scrJuger, ateJuger: ateJuger, atePhrase: atePhrase, atePropre: atePropre, ATE: ATE, FCT: FCT,
    // pour les tests : monter un quiz sans tuile, découper une correction en étapes
    monter: function (r, def, opts) { return (r._quiz = new Quiz(r, def, opts)); }, etapes: construireEtapes, tirageEquilibre: tirageEquilibre, pointsCases: pointsCases, pointQuestion: pointQuestion,
    pointsGrille: pointsGrille, detailGrille: detailGrille, pointsReponse: pointsReponse, attenduRapport: attenduRapport,
    // rapport détaillé des quiz notés (notes.html, 17 nov. 2026) : mêmes tableaux, arbres et formules que le quiz
    dessinerTableau: dessinerTableau, dessinerArbre: dessinerArbre, dessinerSV: dessinerSV, empreinteFig: empreinteFig, reponseRapport: reponseRapport, rendre: rendre, questionRapport: questionRapport, variables: variables, chiffrerNote: chiffrerNote
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer); else demarrer();
})();
