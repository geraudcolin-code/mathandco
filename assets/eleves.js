/* Colinéaire : espace élèves. Le catalogue est chiffré (AES-256-GCM, clé tirée du mot de passe) : il ne se lit qu'avec
   le mot de passe des corrections, qui est ensuite gardé sur l'appareil pour ouvrir les corrections directement. */
(function () {
  'use strict';
  var CLE = 'mathandco.mdp';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('formulaire'), champ = $('mdp'), msg = $('message'), btn = $('entrer');
  var nav = $('nav');
  window.addEventListener('scroll', function () { nav.classList.toggle('defile', window.scrollY > 8); }, { passive: true });

  function lire() {
    try { return localStorage.getItem(CLE) || sessionStorage.getItem(CLE); } catch (e) { return null; }
  }
  function garder(m, longtemps) {
    try {
      localStorage.removeItem(CLE); sessionStorage.removeItem(CLE);
      (longtemps ? localStorage : sessionStorage).setItem(CLE, m);
    } catch (e) { /* stockage indisponible : il faudra resaisir le mot de passe dans chaque correction */ }
  }
  function oublier() { try { localStorage.removeItem(CLE); sessionStorage.removeItem(CLE); } catch (e) {} }

  function octets(b64) { var t = atob(b64), u = new Uint8Array(t.length); for (var k = 0; k < t.length; k++) u[k] = t.charCodeAt(k); return u; }
  async function dechiffrer(m) {
    var P = window.CATALOGUE;
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(m), 'PBKDF2', false, ['deriveKey']);
    var cle = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: octets(P.s), iterations: P.n, hash: 'SHA-256' }, base,
      { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    var clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(P.i) }, cle, octets(P.c));
    return JSON.parse(new TextDecoder().decode(clair));
  }

  // ---------- corrigé PDF : chiffré dans le dépôt (public), déchiffré ici au téléchargement ----------
  // format du .pdf.bin : « MCPDF1 », itérations PBKDF2 (4 octets), sel (16), IV (12), PDF chiffré (AES-256-GCM)
  var MDP = null;
  async function pdfClair(adresse, m) {
    var r = await fetch(adresse, { cache: 'no-cache' });
    if (!r.ok) throw new Error('absent');
    var b = new Uint8Array(await r.arrayBuffer());
    if (new TextDecoder().decode(b.slice(0, 6)) !== 'MCPDF1') throw new Error('format');
    var n = new DataView(b.buffer, b.byteOffset).getUint32(6);
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(m), 'PBKDF2', false, ['deriveKey']);
    var cle = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b.slice(10, 26), iterations: n, hash: 'SHA-256' }, base,
      { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(26, 38) }, cle, b.slice(38));
  }
  // quoi : 'corrige' (corrigé PDF, chiffré comme la correction), 'enonce' ou 'sujet' (énoncé de l'exercice, sujet complet :
  // toujours chiffrés avec le mot de passe des élèves, disponibles même quand la correction est fermée — 24 nov. 2026)
  async function telecharger(it, bouton, quoi) {
    quoi = quoi || 'corrige';
    var lib = bouton.querySelector('.lib'), avant = lib.textContent;
    if (bouton.disabled) return;
    bouton.disabled = true; lib.textContent = 'Préparation…';
    try {
      // correction fermée vue par le professeur : son corrigé PDF est chiffré avec le mot de passe du professeur
      var prof = null; try { prof = localStorage.getItem('colineaire.prof') || sessionStorage.getItem('colineaire.prof'); } catch (e) {}
      // évaluation fermée vue par le professeur : énoncé et sujet sont eux aussi chiffrés avec son mot de passe
      var suit = quoi === 'corrige' || it.type === 'evaluation';
      var m = (suit && PROF && !ouverte(it) && prof) ? prof : (MDP || lire());
      var chemin = quoi === 'enonce' ? it.enonce : quoi === 'sujet' ? it.sujetpdf : it.pdf;
      var nom = quoi === 'enonce' ? it.enoncenom : quoi === 'sujet' ? it.sujetnom : it.pdfnom;
      var url = URL.createObjectURL(new Blob([await pdfClair(chemin, m)], { type: 'application/pdf' }));
      var a = document.createElement('a'); a.href = url; a.download = nom || (quoi === 'corrige' ? 'corrige.pdf' : 'enonce.pdf');
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      lib.textContent = avant;
    } catch (e) {
      lib.textContent = 'Indisponible'; setTimeout(function () { lib.textContent = avant; }, 2500);
    }
    bouton.disabled = false;
  }

  var ICONE_PDF = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8m0 0-3-3m3 3 3-3M3 13h10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function boutonPdf(it, quoi, libelle, aria) {
    var b = el('button', 'action pdf' + (quoi === 'corrige' ? '' : ' pdf-' + quoi)); b.type = 'button';
    b.setAttribute('aria-label', aria);
    b.innerHTML = ICONE_PDF + '<span class="lib"></span>'; b.querySelector('.lib').textContent = libelle;
    b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); telecharger(it, b, quoi); });
    b.addEventListener('keydown', function (ev) { ev.stopPropagation(); });
    return b;
  }
  function libEx(it) { return it.numero ? ' de l\'exercice ' + it.numero : ''; }

  // ---------- accès : une correction n'est ouverte aux élèves qu'après sa correction en classe ----------
  // acces.json (publié par la page « Espace professeur ») liste les corrections ouvertes ; les autres sont grisées.
  // Le professeur (jeton enregistré sur l'appareil par admin.html) voit tout, avec la mention « Fermée aux élèves ».
  var ACCES = null, ADMIN = false, PROF = false;
  try {
    PROF = !!JSON.parse(localStorage.getItem('colineaire.admin') || sessionStorage.getItem('colineaire.admin') || 'null');
    ADMIN = PROF && sessionStorage.getItem('colineaire.vue') !== 'eleve';
  } catch (e) {}
  function chargerAcces() {
    return fetch('acces.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('acces'); return r.json(); })
      .then(function (j) { var o = {}; (j.ouvertes || []).forEach(function (s) { o[s] = true; }); return o; })
      .catch(function () { return null; });
  }
  function identifiant(it) { return decodeURIComponent(it.href.split('/').pop()).replace(/\.html$/, ''); }
  function ouverte(it) { return !!(ACCES && ACCES[identifiant(it)]); }

  // ---------- affichage du catalogue ----------
  var DONNEES = null, filtre = 'toutes', texteRecherche = '';
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  function fiche(it, chap, classe, dansDossier) {
    // la fiche entière ouvre l'animation ; « Corrigé PDF » (s'il existe) télécharge le corrigé
    var f = el('div', 'fiche'), a = el('a', 'fiche-lien'); a.href = it.href; f.appendChild(a);
    var ferme = !ouverte(it);
    var num = el('div', 'num');
    if (it.type === 'evaluation' && it.bacblanc && !it.numero) {      // bac blanc : la partie « Automatismes » (24 nov. 2026)
      num.appendChild(el('small', null, 'QCM'));
      num.appendChild(document.createTextNode('Automatismes'));
      num.classList.add('num-mot');
    } else if (it.type === 'exercice' || it.type === 'evaluation' || it.type === 'dm') {
      num.appendChild(el('small', null, it.type === 'evaluation' && !dansDossier ? 'Évaluation, ex.' : 'Exercice'));
      num.appendChild(document.createTextNode(it.numero));
    } else {
      f.classList.add('speciale');
      num.textContent = it.type === 'poly' ? 'Poly à trous' : it.type === 'flash' ? 'Questions flash' : it.type === 'histoire' ? 'Repères historiques' : it.type === 'quiz' ? 'Quiz' : (it.titre || it.nom);
    }
    a.appendChild(num);
    var titre = it.type === 'poly' ? 'Le cours du chapitre, complété clic par clic' : it.titre;
    if (titre) a.appendChild(el('div', 'titre', titre));
    var actions = el('div', 'fiche-actions');
    if (ferme && !ADMIN) {
      // grisée : ni animation ni corrigé ; un clic ne fait que rappeler pourquoi
      f.classList.add('ferme');
      a.removeAttribute('href'); a.setAttribute('role', 'link'); a.setAttribute('aria-disabled', 'true'); a.tabIndex = 0;
      a.setAttribute('aria-label', (it.type === 'exercice' || it.type === 'dm' ? 'Exercice ' + it.numero : it.type === 'quiz' ? 'Quiz ' + (it.titre || '') : (it.titre || it.nom)) + (it.type === 'quiz' ? ' : bientôt disponible' : ' : disponible après la correction en classe'));
      var refus = function (ev) { ev.preventDefault(); f.classList.remove('secoue'); void f.offsetWidth; f.classList.add('secoue'); };
      a.addEventListener('click', refus);
      a.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') refus(ev); });
      actions.appendChild(el('span', 'action verrou', it.type === 'quiz' ? 'Bientôt disponible' : 'Après la correction en classe'));
      if (it.enonce && it.type !== 'evaluation') { f.classList.add('avec-enonce'); actions.appendChild(boutonPdf(it, 'enonce', 'Énoncé PDF', 'Télécharger l\'énoncé' + libEx(it))); }
      f.appendChild(actions);
      f.dataset.cherche = norm([classe.nom, (dansDossier && it.type === 'evaluation' ? (it.bacblanc ? (classe.id === 'terminale' ? 'bac blanc epreuve de specialite ' : 'bac blanc epreuve anticipee automatismes ') : 'dossier ds devoir surveille ') : dansDossier && it.type === 'dm' ? 'dossier dm devoir maison ' : '') + 'chapitre ' + chap.numero, chap.titre, it.type, 'exercice ' + it.numero, it.titre, it.consigne].join(' '));
      return f;
    }
    if (ferme) f.appendChild(el('span', 'badge-ferme', 'Fermée aux élèves'));
    actions.appendChild(el('span', 'action anim', it.type === 'quiz' ? 'Lancer le quiz' : 'Animation'));
    if (it.enonce) actions.appendChild(boutonPdf(it, 'enonce', 'Énoncé PDF', 'Télécharger l\'énoncé' + libEx(it)));
    if (it.pdf) actions.appendChild(boutonPdf(it, 'corrige', 'Corrigé PDF', 'Télécharger le corrigé PDF' + libEx(it)));
    f.appendChild(actions);
    f.dataset.cherche = norm([classe.nom, (dansDossier && it.type === 'evaluation' ? (it.bacblanc ? (classe.id === 'terminale' ? 'bac blanc epreuve de specialite ' : 'bac blanc epreuve anticipee automatismes ') : 'dossier ds devoir surveille ') : dansDossier && it.type === 'dm' ? 'dossier dm devoir maison ' : '') + 'chapitre ' + chap.numero, chap.titre, it.type, 'exercice ' + it.numero, it.titre, it.consigne, it.pdf ? 'pdf corrige' : '', it.enonce ? 'enonce sujet' : ''].join(' '));
    return f;
  }

  // ---------- rangement : un bloc par chapitre ; un clic sur le bloc affiche ses corrections ----------
  // adresse : #seconde (une classe), #seconde/3 (le chapitre 3 de Seconde ouvert) — le bouton Retour du navigateur
  // ramène aux blocs, et revenir d'une correction rouvre le même chapitre.
  var ouvert = null;          // clé « classe/numéro » du chapitre ouvert, ou null
  var pousse = false;         // le chapitre ouvert a ajouté une entrée à l'historique (le bouton « ‹ » fait alors Retour)
  function cle(c, ch) { return c.id + '/' + ch.numero; }
  function nomCh(ch) { return ch.libelle || 'Chapitre ' + ch.numero; }      // « Épreuve anticipée » : bac blanc (chapitre 0)
  function tousItems(ch, sansDS) { return (ch.dossiers || []).reduce(function (a, d) { return sansDS && d.id === 'ds' ? a : a.concat(d.items); }, ch.items.slice()); }
  function lireAdresse() {
    var h = decodeURIComponent((location.hash || '').slice(1)), p = h.split('/');
    var c = DONNEES && DONNEES.classes.filter(function (x) { return x.id === p[0]; })[0];
    if (!c) { filtre = 'toutes'; ouvert = null; return; }
    var ch = p[1] && c.chapitres.filter(function (x) { return String(x.numero) === String(+p[1]) || String(x.numero) === p[1]; })[0];
    filtre = c.id;
    ouvert = ch ? cle(c, ch) : null;
  }
  function ecrireAdresse(h, nouvelle) {
    try {
      var url = h ? '#' + h : location.pathname + location.search;
      if (nouvelle) history.pushState(null, '', url); else history.replaceState(null, '', url);
    } catch (e) {}
  }
  function transition(fn) {
    var calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (document.startViewTransition && !calme) document.startViewTransition(fn); else fn();
  }
  function ouvrirChapitre(k, depuisClic) {
    transition(function () {
      ouvert = k; ecrireAdresse(k, depuisClic); pousse = !!depuisClic; appliquer();
      var l = $('liste'); var y = l.getBoundingClientRect().top + window.scrollY - 70;
      if (window.scrollY > y) window.scrollTo(0, y);
    });
  }
  function fermerChapitre() {
    transition(function () {
      var c = ouvert ? ouvert.split('/')[0] : null;
      ouvert = null; pousse = false; ecrireAdresse(filtre !== 'toutes' ? filtre : (c || ''), false); appliquer();
    });
  }

  // style Classique : le modèle en plâtre du chapitre (chargé seulement par theme-cabinet.css)
  function modele(nom) { return 'url("' + new URL('assets/cabinet/' + nom + '.webp', document.baseURI).href + '")'; }

  function tuile(c, ch) {
    var tout = tousItems(ch, true), total = tout.length, dispo = tout.filter(ouverte).length;   // les DS ne comptent pas : ils restent fermés jusqu'à leur correction
    var b = el('button', 'ch-tuile'); b.type = 'button'; b.dataset.cle = cle(c, ch);
    if (!ADMIN && dispo === 0) b.classList.add('vide-tuile');
    var cv = window.COUVERTURE ? window.COUVERTURE(c, ch) : null;       // tuile « couverture » (1er déc. 2026)
    if (cv && ch.numero) {
      b.classList.add('ch-couv'); b.style.setProperty('--h', cv.teinte);
      if (cv.objet) b.style.setProperty('--objet', modele(cv.objet));
      if (cv.motif) { var mo = el('span', 'ch-couv-motif'); mo.innerHTML = cv.motif; b.appendChild(mo); }
    }
    if (!ch.numero) b.style.setProperty('--objet', modele('riem'));      // bacs blancs
    b.appendChild(el('span', 'ch-tuile-n', nomCh(ch)));
    b.appendChild(el('span', 'ch-tuile-titre', ch.titre || nomCh(ch)));
    var pied = el('span', 'ch-tuile-pied');
    var lib = ADMIN ? dispo + ' ouvert' + (dispo > 1 ? 's' : '') + ' sur ' + total
      : dispo === 0 ? 'Bientôt disponible'
        : dispo === total ? total + ' fichier' + (total > 1 ? 's' : '')
          : dispo + ' disponible' + (dispo > 1 ? 's' : '') + ' sur ' + total;
    pied.appendChild(el('span', 'ch-tuile-compte', lib));
    pied.appendChild(el('span', 'ch-tuile-fleche', '›'));
    b.appendChild(pied);
    var barre = el('span', 'ch-tuile-barre'), plein = el('span');
    plein.style.width = (total ? Math.round(100 * dispo / total) : 0) + '%';
    barre.appendChild(plein); b.appendChild(barre);
    b.setAttribute('aria-label', nomCh(ch) + ' : ' + (ch.titre || '') + ' — ' + lib);
    b.addEventListener('click', function () { ouvrirChapitre(cle(c, ch), true); });
    return b;
  }

  // blocs du chapitre (poly à trous : vert ; exercices : bleu marine ; quiz : sarcelle ; devoirs surveillés : orange mat, rangés par sujet) ; un clic déplie
  var CADENAS = '<svg viewBox="0 0 11 13" aria-hidden="true" width="14" height="16"><path fill="currentColor" d="M2.5 5.5V4a3 3 0 0 1 6 0v1.5h.5a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1zm1.5 0h3V4a1.5 1.5 0 0 0-3 0z"/></svg>';
  function secouer(e) { e.classList.remove('secoue'); void e.offsetWidth; e.classList.add('secoue'); }

  function dossier(d, ch, c) {
    var ds = d.id === 'ds';
    // devoirs surveillés : tant qu'aucune correction n'est ouverte, le bloc est fermé pour les élèves — ni nombre
    // d'exercices ni titres (le catalogue des élèves n'en contient d'ailleurs aucun)
    var items = ds && !ADMIN ? d.items.filter(ouverte) : d.items;
    var bloc = el('div', 'dossier-bloc d-' + d.id), dispo = d.items.filter(ouverte).length, n = d.items.length;
    var tete = el('button', 'dossier-tete'); tete.type = 'button';
    tete.appendChild(el('span', 'dossier-titre', d.titre));
    var avecEnonces = items.some(function (it) { return it.type !== 'evaluation' && (it.enonce || it.sujetpdf); });
    if (ds && !ADMIN && dispo === 0 && !avecEnonces) {
      bloc.classList.add('verrouille');
      tete.setAttribute('aria-disabled', 'true');
      tete.setAttribute('aria-label', d.titre + ' : disponible après la correction en classe');
      tete.appendChild(el('span', 'dossier-compte', 'Après la correction en classe'));
      var cad = el('span', 'dossier-fleche dossier-cadenas'); cad.innerHTML = CADENAS; tete.appendChild(cad);
      tete.addEventListener('click', function () { secouer(bloc); });
      bloc.appendChild(tete);
      return bloc;
    }
    tete.setAttribute('aria-expanded', 'false');
    tete.appendChild(el('span', 'dossier-compte', ADMIN ? dispo + ' ouvert' + (dispo > 1 ? 's' : '') + ' sur ' + n
      : ds ? dispo + ' correction' + (dispo > 1 ? 's' : '') + ' disponible' + (dispo > 1 ? 's' : '')
      : dispo === 0 ? 'Bientôt disponible' : dispo === n ? n + ' fichier' + (n > 1 ? 's' : '') : dispo + ' sur ' + n));
    tete.appendChild(el('span', 'dossier-fleche', '›'));
    var corps = el('div', 'dossier-corps'); corps.hidden = true;
    if (ds) {
      // deux sections pleine largeur, « Sujet A » et « Sujet B » (une par couple devoir / sujet)
      var groupes = [], index = {}, nbDS = {};
      items.forEach(function (it) {
        var k = (it.ds || 0) + '/' + (it.sujet || '') + '/' + (it.interro || '') + '/' + (it.bacblanc || '');
        if (!index[k]) { index[k] = { ds: it.ds, sujet: it.sujet, interro: it.interro, bacblanc: it.bacblanc, items: [] }; groupes.push(index[k]); nbDS[it.ds || 0] = true; }
        index[k].items.push(it);
      });
      groupes.forEach(function (gr) {
        var sec = el('section', 'sujet');
        // sujet complet d'une évaluation : seulement quand un exercice du sujet est ouvert (ou pour le professeur)
        var avecSujet = gr.items.filter(function (it) { return it.sujetpdf && ouverte(it); })[0] ||
          (ADMIN ? gr.items.filter(function (it) { return it.sujetpdf; })[0] : null);
        var h4 = el('h4', null, (Object.keys(nbDS).length > 1 && gr.ds ? 'DS n° ' + gr.ds + ' · ' : '') + (gr.bacblanc ? 'Bac blanc ' + gr.bacblanc.replace('-', '–') : gr.interro ? 'Interrogation flash ' + gr.interro : gr.sujet ? 'Sujet ' + gr.sujet : 'Devoir surveillé'));
        if (avecSujet) {
          var ligne = el('div', 'sujet-tete'); ligne.appendChild(h4);
          ligne.appendChild(boutonPdf(avecSujet, 'sujet', 'Sujet complet PDF', 'Télécharger le sujet complet : ' + h4.textContent));
          sec.appendChild(ligne);
        } else sec.appendChild(h4);
        var g = el('div', 'grille');
        gr.items.forEach(function (it) { g.appendChild(fiche(it, ch, c, true)); });
        sec.appendChild(g); corps.appendChild(sec);
      });
    } else {
      var avecSujet2 = items.filter(function (it) { return it.sujetpdf; })[0];
      if (avecSujet2) {
        var l2 = el('div', 'sujet-tete');
        l2.appendChild(boutonPdf(avecSujet2, 'sujet', 'Sujet complet PDF', 'Télécharger le sujet complet : ' + d.titre));
        corps.appendChild(l2);
      }
      var g2 = el('div', 'grille');
      items.forEach(function (it) { g2.appendChild(fiche(it, ch, c, true)); });
      corps.appendChild(g2);
    }
    tete.addEventListener('click', function () {
      var o = bloc.classList.toggle('ouvert'); tete.setAttribute('aria-expanded', o ? 'true' : 'false'); appliquer();
    });
    bloc.appendChild(tete); bloc.appendChild(corps);
    return bloc;
  }

  function construire() {
    var liste = $('liste'); liste.innerHTML = '';
    DONNEES.classes.forEach(function (c) {
      var bloc = el('section', 'classe-bloc'); bloc.id = 'classe-' + c.id; bloc.dataset.classe = c.id;
      bloc.appendChild(el('h2', null, c.nom));
      var tuiles = el('div', 'ch-tuiles');
      c.chapitres.forEach(function (ch) { tuiles.appendChild(tuile(c, ch)); });
      bloc.appendChild(tuiles);
      c.chapitres.forEach(function (ch) {
        var s = el('div', 'chapitre'); s.dataset.cle = cle(c, ch);
        var retour = el('button', 'ch-retour'); retour.type = 'button';
        retour.innerHTML = '<span aria-hidden="true">‹</span> ' + c.nom;
        retour.addEventListener('click', function () {
          if (pousse) { pousse = false; history.back(); } else fermerChapitre();
        });
        s.appendChild(retour);
        var t = el('div', 'chapitre-tete'), cvt = window.COUVERTURE && ch.numero ? window.COUVERTURE(c, ch) : null;
        if (cvt && cvt.objet) t.style.setProperty('--objet', modele(cvt.objet));
        t.appendChild(el('span', 'n', nomCh(ch)));
        t.appendChild(el('h3', null, ch.titre));
        s.appendChild(t);
        var g = el('div', 'grille');
        ch.items.forEach(function (it) { g.appendChild(fiche(it, ch, c)); });
        (ch.dossiers || []).forEach(function (d) { s.appendChild(dossier(d, ch, c)); });   // les blocs précèdent les fiches libres
        if (ch.items.length) s.appendChild(g);
        bloc.appendChild(s);
      });
      liste.appendChild(bloc);
    });
    liste.appendChild(el('p', 'vide', 'Aucune correction ne correspond à cette recherche.'));
    // segments
    var seg = $('segments'); seg.innerHTML = '';
    [{ id: 'toutes', nom: 'Toutes' }].concat(DONNEES.classes.map(function (c) { return { id: c.id, nom: c.nom }; }))
      .forEach(function (o) {
        var b = el('button', null, o.nom); b.type = 'button'; b.dataset.id = o.id;
        b.addEventListener('click', function () {
          transition(function () {
            filtre = o.id; ouvert = null; ecrireAdresse(o.id === 'toutes' ? '' : o.id, false); appliquer();
          });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        seg.appendChild(b);
      });
    var tous = [];
    DONNEES.classes.forEach(function (c) { c.chapitres.forEach(function (ch) { tous = tous.concat(tousItems(ch)); }); });
    tous = tous.filter(function (it) { return it.type !== 'quiz'; });     // un quiz n'est pas une « correction » (15 nov. 2026)
    var dispo = tous.filter(ouverte).length;
    $('resume').textContent = ACCES === null
      ? 'Impossible de vérifier quelles corrections sont ouvertes : rechargez la page dans un instant.'
      : ADMIN
        ? 'Vue du professeur : ' + dispo + ' corrections ouvertes aux élèves sur ' + tous.length + '. Les corrections fermées portent la mention « Fermée aux élèves ».'
        : '';   // plus de compteur ni de phrase d'accueil pour les élèves (1er déc. 2026)
    if (PROF && !document.getElementById('vue-prof')) {
      var bv = el('button', 'bouton petit secondaire'); bv.id = 'vue-prof'; bv.type = 'button';
      bv.textContent = ADMIN ? 'Voir comme un élève' : 'Revenir à la vue du professeur';
      bv.addEventListener('click', function () {
        try { if (ADMIN) sessionStorage.setItem('colineaire.vue', 'eleve'); else sessionStorage.removeItem('colineaire.vue'); } catch (e) {}
        location.reload();
      });
      $('resume').parentNode.appendChild(bv);
      if (!ADMIN) $('resume').textContent = 'Vue élève (vous êtes professeur) : ' + $('resume').textContent;
    }
    $('resume').hidden = !$('resume').textContent;
    lireAdresse();
    appliquer();
  }

  function appliquer() {
    Array.prototype.forEach.call($('segments').children, function (b) { b.setAttribute('aria-pressed', b.dataset.id === filtre ? 'true' : 'false'); });
    var q = norm(texteRecherche).trim().split(/\s+/).filter(Boolean), visibles = 0, cherche = q.length > 0;
    var liste = $('liste');
    liste.classList.toggle('mode-blocs', !cherche && !ouvert);
    liste.classList.toggle('mode-chapitre', !cherche && !!ouvert);
    liste.classList.toggle('mode-recherche', cherche);
    Array.prototype.forEach.call(document.querySelectorAll('.classe-bloc'), function (bloc) {
      var okClasse = filtre === 'toutes' || bloc.dataset.classe === filtre, nb = 0;
      if (!cherche && ouvert) okClasse = ouvert.split('/')[0] === bloc.dataset.classe;
      bloc.querySelector('.ch-tuiles').hidden = cherche || !!ouvert;
      Array.prototype.forEach.call(bloc.querySelectorAll('.chapitre'), function (ch) {
        var n = 0;
        var montre = cherche || ch.dataset.cle === ouvert;
        Array.prototype.forEach.call(ch.querySelectorAll('.fiche'), function (f) {
          var ok = okClasse && montre && q.every(function (m) { return f.dataset.cherche.indexOf(m) >= 0; });
          f.hidden = !ok; if (ok) n++;
        });
        Array.prototype.forEach.call(ch.querySelectorAll('.dossier-bloc'), function (d) {
          if (d.classList.contains('verrouille')) {      // bloc fermé : visible sauf pendant une recherche
            d.hidden = cherche;
            if (!cherche && okClasse && montre) n++;
            return;
          }
          Array.prototype.forEach.call(d.querySelectorAll('.sujet'), function (sec) { sec.hidden = !sec.querySelector('.fiche:not([hidden])'); });
          var total = d.querySelectorAll('.fiche:not([hidden])').length;
          d.hidden = total === 0;
          d.querySelector('.dossier-corps').hidden = !(cherche || d.classList.contains('ouvert'));
        });
        ch.hidden = n === 0; nb += n;
        ch.querySelector('.ch-retour').hidden = cherche;
      });
      if (!cherche && !ouvert) nb = okClasse ? bloc.querySelectorAll('.ch-tuile').length : 0;
      bloc.hidden = nb === 0; visibles += nb;
      bloc.querySelector('h2').hidden = !cherche && !!ouvert;
    });
    document.querySelector('.vide').hidden = visibles > 0 || (!cherche && !ouvert);
  }
  $('recherche').addEventListener('input', function (e) { texteRecherche = e.target.value; appliquer(); });
  function suivreAdresse() { if (!DONNEES) return; pousse = false; transition(function () { lireAdresse(); appliquer(); }); }
  window.addEventListener('hashchange', suivreAdresse);
  window.addEventListener('popstate', suivreAdresse);

  function ouvrir(d) {
    DONNEES = d;
    return chargerAcces().then(function (a) {
      ACCES = a;
      $('porte').hidden = true; $('biblio').hidden = false; $('sortir').hidden = false;
      construire();
    });
  }

  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (!window.crypto || !crypto.subtle) { msg.className = 'message erreur'; msg.textContent = 'Ce navigateur ne peut pas ouvrir l\'espace élèves. Essayez avec Chrome, Firefox, Safari ou Edge à jour.'; return; }
    btn.disabled = true; msg.className = 'message'; msg.textContent = 'Vérification…';
    try {
      var d = await dechiffrer(champ.value);
      MDP = champ.value;
      garder(champ.value, $('souvenir').checked);
      msg.textContent = '';
      ouvrir(d);
    } catch (e) {
      btn.disabled = false; msg.className = 'message erreur'; msg.textContent = 'Mot de passe incorrect. Vérifiez les majuscules et réessayez.';
      form.classList.remove('secoue'); void form.offsetWidth; form.classList.add('secoue'); champ.select();
    }
  });

  $('sortir').addEventListener('click', function () {
    oublier(); DONNEES = null; MDP = null; champ.value = ''; btn.disabled = false;
    $('biblio').hidden = true; $('porte').hidden = false; $('sortir').hidden = true; champ.focus();
  });

  // déjà connecté sur cet appareil : on ouvre directement
  var memo = lire();
  if (memo && window.crypto && crypto.subtle) {
    msg.textContent = 'Ouverture…';
    dechiffrer(memo).then(function (d) { MDP = memo; ouvrir(d); }).catch(function () { oublier(); msg.textContent = ''; });
  } else { champ.focus(); }
})();
