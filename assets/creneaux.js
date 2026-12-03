/* Inscription aux créneaux de préparation au bac blanc (M. Colin, 4 déc. 2026).
   L'élève choisit un ou plusieurs créneaux (ou aucun) et écrit ce dont il a besoin. Son envoi est chiffré dans son
   navigateur avec la clé publique du professeur (assets/notes-cle.json) puis rangé par /api/creneaux : seul
   creneaux-resultats.html, avec le mot de passe professeur, le rend lisible. Aucune donnée d'élève dans le dépôt.
   POUR CHANGER LES CRÉNEAUX : modifier CRENEAUX ci-dessous ET la même liste dans assets/creneaux-resultats.js. */
(function () {
  'use strict';
  var CRENEAUX = [
    { id: 'mer-9h-11h',    jour: 'Mercredi', heures: '9h – 11h' },
    { id: 'jeu-9h-10h30',  jour: 'Jeudi',    heures: '9h – 10h30' },
    { id: 'jeu-10h30-12h', jour: 'Jeudi',    heures: '10h30 – 12h' }
  ];
  var IDEES = ['Automatismes', 'Second degré', 'Suites', 'Probabilités', 'Dérivation', 'Géométrie'];
  var S = crypto.subtle;
  var $ = function (id) { return document.getElementById(id); };
  var liste = $('creneaux'), aucun = $('aucun'), besoin = $('besoin'), msg = $('msg'), form = $('formulaire');

  CRENEAUX.forEach(function (c) {
    var l = document.createElement('label'); l.className = 'cx-carte';
    l.innerHTML = '<input type="checkbox" name="cx" value="' + c.id + '"><span class="cx-coche" aria-hidden="true"></span>' +
      '<span class="cx-texte"><strong>' + c.jour + '</strong><span>' + c.heures + '</span></span>';
    liste.appendChild(l);
  });
  IDEES.forEach(function (t) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'cx-idee'; b.textContent = '+ ' + t;
    b.addEventListener('click', function () {
      var v = besoin.value.replace(/\s+$/, '');
      besoin.value = (v ? v + (/[.,;:]$/.test(v) ? ' ' : ', ') : '') + 'exercice type bac blanc ' + t.toLowerCase();
      if (t === 'Automatismes') besoin.value = besoin.value.replace(/exercice type bac blanc automatismes$/, 'automatismes');
      besoin.focus();
    });
    $('idees').appendChild(b);
  });

  function cases() { return [].slice.call(form.querySelectorAll('input[name=cx]')); }
  cases().forEach(function (c) { c.addEventListener('change', function () { if (c.checked) aucun.checked = false; maj(); }); });
  aucun.addEventListener('change', function () { if (aucun.checked) cases().forEach(function (c) { c.checked = false; }); maj(); });
  function maj() {
    var n = cases().filter(function (c) { return c.checked; }).length;
    $('bloc-besoin').hidden = !n;
    besoin.required = false;
  }
  maj();

  function b64(u) { u = new Uint8Array(u); var t = ''; for (var k = 0; k < u.length; k++) t += String.fromCharCode(u[k]); return btoa(t); }
  function chiffrer(jwk, obj) {
    var pub, eph;
    return S.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      .then(function (k) { pub = k; return S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']); })
      .then(function (k) { eph = k; return S.deriveKey({ name: 'ECDH', public: pub }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']); })
      .then(function (cle) {
        var iv = crypto.getRandomValues(new Uint8Array(12));
        return S.encrypt({ name: 'AES-GCM', iv: iv }, cle, new TextEncoder().encode(JSON.stringify(obj))).then(function (ct) {
          return S.exportKey('jwk', eph.publicKey).then(function (e) { return { epk: { x: e.x, y: e.y }, iv: b64(iv), ct: b64(ct) }; });
        });
      });
  }
  function erreur(t) { msg.textContent = t; msg.className = 'cx-msg cx-err'; msg.hidden = false; }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if ($('site').value) return;                                   // piège à robots
    var choisis = cases().filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
    if (!choisis.length && !aucun.checked) { erreur('Choisis un créneau, ou coche « Je ne viendrai pas ».'); return; }
    var o = { v: 1, prenom: $('prenom').value.trim().slice(0, 60), nom: $('nom').value.trim().slice(0, 60),
              classe: $('classe').value.trim().slice(0, 30), creneaux: choisis, aucun: !choisis.length,
              besoin: besoin.value.trim().slice(0, 1200), envoye: new Date().toISOString() };
    if (!o.prenom || !o.nom) { erreur('Indique ton prénom et ton nom.'); return; }
    var bouton = $('envoyer'); bouton.disabled = true; msg.hidden = true;
    fetch('assets/notes-cle.json', { cache: 'no-store' }).then(function (r) { return r.json(); })
      .then(function (d) { return chiffrer(d.pub, o); })
      .then(function (p) {
        return fetch('/api/creneaux', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
      })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function () {
        form.hidden = true;
        var rec = $('merci'); rec.hidden = false;
        $('merci-texte').textContent = choisis.length
          ? 'Ton inscription est enregistrée : ' + choisis.map(function (id) { var c = CRENEAUX.filter(function (x) { return x.id === id; })[0]; return c.jour.toLowerCase() + ' ' + c.heures; }).join(' et ') + '.'
          : 'C’est noté : tu ne viendras pas. Tu peux changer d’avis en te réinscrivant.';
      })
      .catch(function () { bouton.disabled = false; erreur('L’envoi a échoué. Vérifie ta connexion et réessaie.'); });
  });
  $('refaire').addEventListener('click', function () { $('merci').hidden = true; form.hidden = false; $('envoyer').disabled = false; });
})();
