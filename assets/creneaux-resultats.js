/* Inscriptions aux créneaux du bac blanc (M. Colin, 4 déc. 2026) : lit /api/creneaux (paquets chiffrés par les pages des
   élèves) et les déchiffre ici avec la clé privée, elle-même chiffrée par le mot de passe professeur
   (assets/notes-cle.json). Tout texte d'élève entre dans la page par textContent uniquement. */
(function () {
  'use strict';
  var CRENEAUX = [   // même liste que assets/creneaux.js
    { id: 'mer-9h-11h',    titre: 'Mercredi 9h – 11h' },
    { id: 'jeu-9h-10h30',  titre: 'Jeudi 9h – 10h30' },
    { id: 'jeu-10h30-12h', titre: 'Jeudi 10h30 – 12h' }
  ];
  var S = crypto.subtle, $ = function (id) { return document.getElementById(id); }, inscrits = [];
  function octets(b) { var t = atob(b), u = new Uint8Array(t.length); for (var k = 0; k < t.length; k++) u[k] = t.charCodeAt(k); return u; }
  function ouvrirCle(mdp) {
    return fetch('assets/notes-cle.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (doc) {
      var P = doc.priv;
      return S.importKey('raw', new TextEncoder().encode(mdp), 'PBKDF2', false, ['deriveKey'])
        .then(function (b) { return S.deriveKey({ name: 'PBKDF2', salt: octets(P.s), iterations: P.n, hash: 'SHA-256' }, b, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); })
        .then(function (k) { return S.decrypt({ name: 'AES-GCM', iv: octets(P.i) }, k, octets(P.c)); })
        .then(function (c) { return S.importKey('jwk', JSON.parse(new TextDecoder().decode(c)), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']); });
    });
  }
  function lire(cle, p) {
    return S.importKey('jwk', { kty: 'EC', crv: 'P-256', x: p.paquet.epk.x, y: p.paquet.epk.y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      .then(function (pub) { return S.deriveKey({ name: 'ECDH', public: pub }, cle, { name: 'AES-GCM', length: 256 }, false, ['decrypt']); })
      .then(function (k) { return S.decrypt({ name: 'AES-GCM', iv: octets(p.paquet.iv) }, k, octets(p.paquet.ct)); })
      .then(function (c) {
        var o = JSON.parse(new TextDecoder().decode(c));
        if (!o || typeof o !== 'object') return null;
        var ids = Array.isArray(o.creneaux) ? o.creneaux.filter(function (x) { return typeof x === 'string'; }) : [];
        return { prenom: String(o.prenom || '').slice(0, 60), nom: String(o.nom || '').slice(0, 60), classe: String(o.classe || '').slice(0, 30),
                 creneaux: ids, besoin: String(o.besoin || '').slice(0, 1200), recu: p.recu };
      }).catch(function () { return null; });
  }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function nomComplet(i) { return [i.prenom, i.nom].filter(Boolean).join(' ') + (i.classe ? ' (' + i.classe + ')' : ''); }

  function afficher() {
    var corps = $('corps'); corps.textContent = '';
    $('resume').textContent = inscrits.length + ' élève' + (inscrits.length > 1 ? 's' : '') + ' ayant répondu (dernier envoi de chacun).';
    var cols = CRENEAUX.map(function (c) { return { titre: c.titre, liste: inscrits.filter(function (i) { return i.creneaux.indexOf(c.id) >= 0; }) }; });
    cols.push({ titre: 'Ne viendront pas', liste: inscrits.filter(function (i) { return !i.creneaux.length; }), non: true });
    cols.forEach(function (c) {
      var carte = el('section', 'cr-carte' + (c.non ? ' cr-non' : ''));
      var h = el('h2', null, c.titre); h.appendChild(el('span', 'cr-n', String(c.liste.length))); carte.appendChild(h);
      if (!c.liste.length) carte.appendChild(el('p', 'cr-vide', 'Personne pour l’instant.'));
      c.liste.forEach(function (i) {
        var l = el('div', 'cr-eleve'); l.appendChild(el('strong', null, nomComplet(i)));
        if (!c.non && i.besoin) l.appendChild(el('p', 'cr-besoin', i.besoin));
        carte.appendChild(l);
      });
      corps.appendChild(carte);
    });
  }
  function csv() {
    var q = function (s) { s = String(s).replace(/"/g, '""'); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s + '"'; };
    var lignes = [['Prénom', 'Nom', 'Classe'].concat(CRENEAUX.map(function (c) { return c.titre; }), ['Besoin', 'Reçu']).map(q).join(';')];
    inscrits.forEach(function (i) {
      lignes.push([i.prenom, i.nom, i.classe].concat(CRENEAUX.map(function (c) { return i.creneaux.indexOf(c.id) >= 0 ? 'oui' : ''; }), [i.besoin, i.recu]).map(q).join(';'));
    });
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lignes.join('\r\n')], { type: 'text/csv' }));
    a.download = 'inscriptions-bac-blanc.csv'; a.click();
  }
  function charger(cle) {
    return fetch('/api/creneaux', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (liste) {
      return Promise.all(liste.map(function (p) { return lire(cle, p); })).then(function (tous) {
        var dernier = {};                       // un élève qui se réinscrit remplace son envoi précédent
        tous.filter(Boolean).forEach(function (i) { dernier[(i.prenom + '|' + i.nom).toLowerCase().replace(/\s+/g, ' ')] = i; });
        inscrits = Object.keys(dernier).map(function (k) { return dernier[k]; }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'); });
        afficher();
      });
    });
  }
  var cleOuverte = null;
  $('formulaire').addEventListener('submit', function (e) {
    e.preventDefault(); $('erreur').hidden = true;
    ouvrirCle($('mdp').value).then(function (k) { cleOuverte = k; return charger(k); }).then(function () {
      $('porte').hidden = true; $('contenu').hidden = false;
    }).catch(function () { $('erreur').hidden = false; });
  });
  $('actualiser').addEventListener('click', function () { if (cleOuverte) charger(cleOuverte); });
  $('exporter').addEventListener('click', csv);
})();
