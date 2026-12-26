/* Colinéaire : bibliothèque de l'Espace professeur (26 déc. 2026).
   Le catalogue (window.BIBLIO, assets/biblio-catalogue.js) est chiffré avec le mot de passe professeur (PBKDF2-SHA256,
   AES-256-GCM, comme le reste du site). Il donne, pour chaque document, son fichier prive/<id>.bin et la clé AES qui lui
   est propre : « MCBIB1 » (6 octets), IV (12), document chiffré. Tout est déchiffré dans le navigateur, aucun serveur.
   Fabriqué par colineaire-atelier/docs/bibliotheque/construire_bibliotheque.py. */
(function () {
  'use strict';
  var CLE_PROF = 'colineaire.prof', CLE_ADMIN = 'colineaire.admin', CLE_RUB = 'colineaire.biblio.rub';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('formulaire'), msg = $('message'), btn = $('entrer');
  var CAT = null, PAR_ID = {}, RUB = null, OUVERT = null, URLS = [];
  var TACTILE = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  window.addEventListener('scroll', function () { $('nav').classList.toggle('defile', window.scrollY > 8); }, { passive: true });

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' '); }
  function octets(b64) { var t = atob(b64), u = new Uint8Array(t.length); for (var k = 0; k < t.length; k++) u[k] = t.charCodeAt(k); return u; }
  function taille(o) { return o >= 1e6 ? (o / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(o / 1e3)) + ' ko'; }
  function lireMemo() { try { return localStorage.getItem(CLE_PROF) || sessionStorage.getItem(CLE_PROF); } catch (e) { return null; } }

  async function ouvrirCatalogue(m) {
    var P = window.BIBLIO;
    if (!P) throw new Error('Catalogue absent du site.');
    var base = await crypto.subtle.importKey('raw', new TextEncoder().encode(m), 'PBKDF2', false, ['deriveKey']);
    var cle = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: octets(P.s), iterations: P.n, hash: 'SHA-256' }, base,
      { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    var clair;
    try { clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(P.i) }, cle, octets(P.c)); }
    catch (e) { throw new Error('Mot de passe incorrect.'); }
    return JSON.parse(new TextDecoder().decode(clair));
  }
  async function document_(it) {   // -> ArrayBuffer du document en clair
    var r = await fetch('prive/' + it.id + '.bin', { cache: 'no-cache' });
    if (!r.ok) throw new Error('absent');
    var b = new Uint8Array(await r.arrayBuffer());
    if (new TextDecoder().decode(b.slice(0, 6)) !== 'MCBIB1') throw new Error('format');
    var cle = await crypto.subtle.importKey('raw', octets(it.k), 'AES-GCM', false, ['decrypt']);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(6, 18) }, cle, b.slice(18));
  }

  // ---------- liste ----------
  var ICO_FILM = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7-4.5z" fill="currentColor"/></svg>';
  var ICO_PAGE = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5 8h6M5 10.8h4M5 5.2h6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  var ICO_PDF = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.8h5.2L12.5 5v9.2H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 2v3.3h3.3" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

  function tuile(it, rub) {
    var film = it.type === 'html' && rub.t === 'Films';
    var b = el('button', 'bi-doc' + (film ? ' film' : '')); b.type = 'button';
    var ico = el('span', 'bi-ico'); ico.innerHTML = it.type === 'pdf' ? ICO_PDF : film ? ICO_FILM : ICO_PAGE;
    b.appendChild(ico);
    b.appendChild(el('span', 'bi-t', it.t));
    if (it.s) b.appendChild(el('span', 'bi-s', it.s));
    b.appendChild(el('span', 'bi-m', it.type === 'pdf' ? 'PDF · ' + taille(it.o) : film ? 'Film animé' : 'Page interactive'));
    b.addEventListener('click', function () { ouvrir(it, b); });
    return b;
  }
  function construire() {
    var q = norm($('recherche').value.trim()), liste = $('liste'), n = 0;
    liste.textContent = '';
    CAT.rubriques.forEach(function (rub) {
      if (!q && rub.t !== RUB) return;
      var bloc = el('section', 'bi-rub'), vu = 0;
      if (q) bloc.appendChild(el('h2', '', rub.t));
      if (rub.note && !q) bloc.appendChild(el('p', 'bi-note', rub.note));
      rub.groupes.forEach(function (g) {
        var items = g.items.filter(function (it) { return !q || norm(it.t + ' ' + it.s + ' ' + g.t + ' ' + rub.t).indexOf(q) >= 0; });
        if (!items.length) return;
        var grille = el('div', 'bi-grille');
        items.forEach(function (it) { grille.appendChild(tuile(it, rub)); });
        var long = items.length > 32 && !q, gb;
        if (long) {
          gb = el('details', 'bi-groupe');
          var su = el('summary'); su.appendChild(el('span', '', g.t)); su.appendChild(el('span', 'bi-nb', items.length + ' documents'));
          gb.appendChild(su);
        } else {
          gb = el('div', 'bi-groupe');
          if (g.t) gb.appendChild(el('h3', '', g.t));
        }
        gb.appendChild(grille); bloc.appendChild(gb);
        vu += items.length;
      });
      if (vu) { liste.appendChild(bloc); n += vu; }
    });
    if (!n) liste.appendChild(el('p', 'bi-vide', q ? 'Aucun document ne correspond à cette recherche.' : 'Rubrique vide.'));
    Array.prototype.forEach.call($('segments').children, function (b) { b.setAttribute('aria-pressed', String(!q && b.textContent === RUB)); });
  }
  function afficher() {
    $('titre').textContent = CAT.titre; $('resume').textContent = CAT.sous;
    var seg = $('segments'); seg.textContent = '';
    CAT.rubriques.forEach(function (rub) {
      var b = el('button', '', rub.t); b.type = 'button';
      b.addEventListener('click', function () {
        RUB = rub.t; $('recherche').value = '';
        try { sessionStorage.setItem(CLE_RUB, RUB); } catch (e) {}
        construire();
      });
      seg.appendChild(b);
      rub.groupes.forEach(function (g) { g.items.forEach(function (it) { PAR_ID[it.id] = { it: it, rub: rub }; }); });
    });
    var memo = null; try { memo = sessionStorage.getItem(CLE_RUB); } catch (e) {}
    RUB = CAT.rubriques.some(function (r) { return r.t === memo; }) ? memo : CAT.rubriques[0].t;
    construire();
    $('porte').hidden = true; $('tableau').hidden = false; $('sortir').hidden = false;
    var h = /#voir=([0-9a-f]+)/.exec(location.hash);
    if (h && PAR_ID[h[1]]) ouvrir(PAR_ID[h[1]].it, null, true);
  }
  $('recherche').addEventListener('input', construire);

  // ---------- lecteur ----------
  // un cadre NEUF par document, rempli avant d'être posé dans la page : sinon chaque changement de contenu du cadre
  // ajoute une étape à l'historique, et « ‹ Bibliothèque » (ou le bouton Retour) reculait dans le cadre au lieu de fermer
  function poserCadre(remplir) {
    var f = document.createElement('iframe');
    f.title = 'Document'; f.setAttribute('allow', 'fullscreen'); f.setAttribute('allowfullscreen', '');
    remplir(f);
    f.addEventListener('load', function () { $('attente').hidden = true; try { f.contentWindow.focus(); } catch (e) {} });
    $('scene').textContent = ''; $('scene').appendChild(f);
  }
  function fermerLecteur() {
    OUVERT = null;
    $('lecteur').hidden = true; document.body.classList.remove('bi-lit');
    $('scene').textContent = '';
    URLS.forEach(function (u) { URL.revokeObjectURL(u); }); URLS = [];
    document.title = 'Bibliothèque, Colinéaire';
  }
  function telecharger(buf, nom) {
    var url = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }));
    var a = el('a'); a.href = url; a.download = nom || 'document.pdf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  async function ouvrir(it, bouton, depuisAdresse) {
    // PDF sur téléphone ou tablette : téléchargement (les lecteurs PDF intégrés n'y affichent souvent que la 1re page)
    if (it.type === 'pdf' && TACTILE) {
      var m = bouton && bouton.querySelector('.bi-m'), avant = m && m.textContent;
      if (bouton) { bouton.disabled = true; if (m) m.textContent = 'Préparation…'; }
      try { telecharger(await document_(it), it.nom); if (m) m.textContent = avant; }
      catch (e) { if (m) { m.textContent = 'Indisponible'; setTimeout(function () { m.textContent = avant; }, 2500); } }
      if (bouton) bouton.disabled = false;
      return;
    }
    OUVERT = it;
    if (!depuisAdresse) history.pushState({ voir: it.id }, '', '#voir=' + it.id);
    $('lec-titre').textContent = it.t; $('lec-pdf').hidden = it.type !== 'pdf';
    $('attente').hidden = false; $('attente').textContent = 'Ouverture…';
    $('scene').textContent = '';
    $('lecteur').hidden = false; document.body.classList.add('bi-lit');
    document.title = it.t;
    var buf;
    try { buf = await document_(it); }
    catch (e) { $('attente').textContent = 'Document indisponible.'; return; }
    if (OUVERT !== it) return;
    if (it.type === 'pdf') {
      var url = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' })); URLS.push(url);
      poserCadre(function (f) { f.src = url; });
      $('lec-pdf').onclick = function () { telecharger(buf, it.nom); };
    } else {
      var page = new TextDecoder().decode(buf);
      poserCadre(function (f) { f.srcdoc = page; });
    }
    setTimeout(function () { if (OUVERT === it) $('attente').hidden = true; }, 4000);
  }
  $('retour').addEventListener('click', function () {
    if (history.state && history.state.voir) history.back();
    else { history.replaceState(null, '', location.pathname); fermerLecteur(); }
  });
  window.addEventListener('popstate', function () {
    var h = /#voir=([0-9a-f]+)/.exec(location.hash);
    if (h && PAR_ID[h[1]]) { if (!OUVERT || OUVERT.id !== h[1]) ouvrir(PAR_ID[h[1]].it, null, true); }
    else if (OUVERT) fermerLecteur();
  });

  // ---------- connexion ----------
  async function entrer(m, garder) {
    CAT = await ouvrirCatalogue(m);
    try {
      if (garder) localStorage.setItem(CLE_PROF, m); else { localStorage.removeItem(CLE_PROF); sessionStorage.setItem(CLE_PROF, m); }
    } catch (e) {}
    afficher();
  }
  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (!window.crypto || !crypto.subtle) { msg.className = 'message erreur'; msg.textContent = 'Ce navigateur ne permet pas l’ouverture.'; return; }
    btn.disabled = true; msg.className = 'message'; msg.textContent = 'Ouverture…';
    try { await entrer($('mdp').value, $('souvenir').checked); msg.textContent = ''; }
    catch (e) { msg.className = 'message erreur'; msg.textContent = e.message; }
    btn.disabled = false;
  });
  $('sortir').addEventListener('click', function () {
    try { [localStorage, sessionStorage].forEach(function (st) { st.removeItem(CLE_PROF); st.removeItem(CLE_ADMIN); }); } catch (e) {}
    location.replace(location.pathname);
  });

  var memo = lireMemo();
  if (memo && window.crypto && crypto.subtle) {
    msg.textContent = 'Ouverture…';
    var garder = false; try { garder = !!localStorage.getItem(CLE_PROF); } catch (e) {}
    entrer(memo, garder).then(function () { msg.textContent = ''; }).catch(function () { msg.textContent = ''; });
  }
})();
