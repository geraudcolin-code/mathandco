#!/usr/bin/env python3
"""Site Colinéaire : ajout des corrections HTML et reconstruction du catalogue de l'espace élèves.

Usage
  python3 outils/construire.py ajouter <page.html|corrige.pdf> [...]   ajoute (ou remplace) des corrections et leurs PDF
  python3 outils/construire.py catalogue                                reconstruit seulement le catalogue
  python3 outils/construire.py ouvrir <motif> [...]                     ouvre des corrections aux élèves (acces.json)
  python3 outils/construire.py fermer <motif> [...]                     les referme
     motif : nom de fichier sans .html, éventuellement avec * (ex. 1ere-ch03-exercice-5, 2nde-ch03-*)
  python3 outils/construire.py cle                                      réécrit assets/cle.js
  python3 outils/construire.py noter <motif> [...]                      passe des quiz de chapitre en QUIZ NOTÉ (notes-modes.json)
  python3 outils/construire.py entrainer <motif> [...]                  les repasse en quiz d'entraînement
     (noter / entrainer : sans mot de passe, le mode est une information publique)

DEUX MOTS DE PASSE (27 octobre), jamais écrits dans le dépôt (il est public) :
- celui des ÉLÈVES (variable MATHANDCO_MDP, sinon demandé au clavier) chiffre les corrections OUVERTES et le catalogue ;
- celui du PROFESSEUR (variable MATHANDCO_MDP_PROF, sinon demandé au clavier) chiffre les corrections FERMÉES et leurs
  PDF : un élève qui connaît le mot de passe des élèves ne peut donc PAS lire une correction fermée, même en contournant
  la page. Ouvrir une correction = la rechiffrer avec le mot de passe des élèves (fermer : l'inverse) ; l'Espace
  professeur le fait dans le navigateur, « ouvrir » / « fermer » ci-dessous aussi.
- assets/cle.js contient le mot de passe des élèves chiffré par celui du professeur : le professeur ne tape que le sien
  dans l'Espace professeur.

Ce que fait le script
- « ajouter » : lit le <title> de la page ([1ère]CH03_Correction_Exercice5…), en déduit l'adresse
  corrections/1ere-ch03-exercice-5.html, ajoute à la fin de la page le petit script assets/deverrou.js
  (ouverture automatique quand l'élève a déjà saisi le mot de passe dans l'espace élèves), puis reconstruit.
  ÉNONCÉ PDF (24 nov. 2026) : outils/enonces.py tire l'énoncé de chaque correction (exercice, DM, évaluation) ->
  corrections/<page>.enonce.pdf.bin, et le sujet complet d'un DS / interrogation / DM / bac blanc -> <groupe>.sujet.pdf.bin
  (original posé dans colineaire-atelier/docs/sujets/<groupe>.pdf s'il existe) ; chiffrés avec le mot de passe des ÉLÈVES
  (disponibles même quand la correction est fermée), SAUF les évaluations (DS, interrogations, bac blanc) : fermées
  comme leur correction, rechiffrées à l'ouverture (ouvrir / fermer, Espace professeur) ; « ajouter » les produit pour les pages ajoutées.
  CORRIGÉ PDF (18 octobre) : un fichier .pdf nommé comme la correction ([1ère]CH03_Correction_Exercice5.pdf, donné
  sur la ligne de commande, ou posé à côté de la page .html) est CHIFFRÉ avec le mot de passe (le dépôt est public :
  un PDF en clair serait lisible par tous) dans corrections/1ere-ch03-exercice-5.pdf.bin ; l'espace élèves et la
  correction elle-même proposent alors « Corrigé PDF », déchiffré dans le navigateur au téléchargement.
  Format du .pdf.bin : « MCPDF1 » (6 octets), nombre d'itérations PBKDF2 (4 octets, gros-boutiste), sel (16),
  IV (12), puis le PDF chiffré (AES-256-GCM).
- ACCÈS (18 octobre) : acces.json, à la racine, liste les corrections OUVERTES aux élèves ({"ouvertes": [noms de
  fichiers sans .html]}). Une correction absente de la liste est grisée dans l'espace élèves et sa page refuse de
  s'ouvrir ; une correction AJOUTÉE arrive donc FERMÉE. M. Colin ouvre / ferme depuis admin.html (Espace professeur :
  enregistrement par l'API GitHub avec sa clé personnelle) ; Claude peut aussi le faire avec « ouvrir » / « fermer ».
- BAC BLANC (24 nov. 2026) : [1ère]BacBlanc_2025-2026_Correction_Automatismes, …_Exercice1… -> « chapitre » 0
  (« Épreuve anticipée · Bac blanc »), bloc « Bac blanc » rangé par année, adresse 1ere-bac-blanc-2025-2026-exercice-1.html.
- NOMS (1er nov. 2026) : [CLASSE]CHxx_Quiz_Sujet (14 nov. 2026) = quiz réservé aux élèves (bloc « Quiz », sarcelle ;
  adresse 2nde-ch03-quiz-sujet.html ; la page chiffrée donne son intitulé dans sa charge, clé « titre ») ;
  [CLASSE]CHxx_Correction_ExerciceN = exercice ; [CLASSE]CHxx_DM_Correction_ExerciceN (ou DM1_,
  DM2_…) = devoir maison, rangé dans le bloc « Devoirs maison » (prune) du chapitre ; [CLASSE]CHxx_DS…_Correction_ExerciceN
  = devoir surveillé.
- MODE DES QUIZ DE CHAPITRE (M. Colin, 19 nov. 2026) : notes-modes.json, à la racine, PUBLIC, dit quels quiz de
  chapitre sont NOTÉS ({"notes": [noms de pages sans .html], "quiz": {page: {"id": clé de QUIZ_CONFIG, "titre":
  « Seconde · Chapitre 3 · Développer et factoriser »}}}). La page du quiz le lit (assets/quiz.js) : présent dans
  « notes » → quiz noté (20 questions, clé publique de assets/notes-cle.json), absent → entraînement ; fichier absent ou
  illisible → ce que dit la page chiffrée (config « note »). M. Colin bascule depuis admin.html (interrupteur
  « Entraînement / Noté ») ; Claude avec « noter » / « entrainer ». notes.html lit « quiz » pour proposer chaque quiz.
  « ajouter » d'un quiz l'inscrit dans « quiz » ; à sa PREMIÈRE inscription seulement, il entre dans « notes » si sa page
  porte une config « note » (constante NOTE de construire_page.py) : ensuite, seul l'interrupteur décide.
- « catalogue » : déchiffre chaque correction avec le mot de passe pour lire son titre (« Exercice 7 Sens de
  variation »), range tout par classe puis chapitre, chiffre ce catalogue (AES-256-GCM, même procédé que les
  corrections) dans assets/catalogue.js et met à jour les cartes « classes » de la page d'accueil.
"""
import base64
import getpass
import html as H
import json
import os
import re
import sys
import unicodedata
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOSSIER = os.path.join(RACINE, 'corrections')
ITER = 600_000
BALISE = '<script src="../assets/deverrou.js?v=3" data-mathandco></script>'
BALISE_POLY = '<script src="../assets/cours-croix.js?v=1"></script>'   # polys : croix ✕ de la règle du cours

# Classes, dans l'ordre d'affichage : préfixe du nom de fichier -> (identifiant, nom affiché)
# Noms affichés (21 oct., M. Colin) : « Première spécialité », « Première spécifique », « Terminale spécialité » ;
# les boutons de classe de l'espace élèves et de l'Espace professeur reprennent ces noms en entier.
CLASSES = {
    '2nd': ('seconde', 'Seconde'),
    '1ère': ('premiere', 'Première spécialité'),
    '1èreNonSpe': ('premiere-ms', 'Première spécifique'),
    'TERM': ('terminale', 'Terminale spécialité'),
}
ORDRE = ['seconde', 'premiere', 'premiere-ms', 'terminale']
SLUG_CLASSE = {'seconde': '2nde', 'premiere': '1ere', 'premiere-ms': '1ere-ms', 'terminale': 'term'}

# Titres des chapitres (à compléter au fil de l'année ; sinon le titre est lu dans la page)
CHAPITRES = {
    ('seconde', 1): 'Nombres et calcul',
    ('seconde', 2): 'Vecteurs',
    ('seconde', 3): 'Calcul littéral, équations et inéquations',
    ('seconde', 4): 'Repère et coordonnées',
    ('seconde', 5): 'Équations de droites',
    ('premiere', 1): 'Second degré',
    ('premiere', 2): 'Suites numériques',
    ('premiere', 3): 'Probabilités conditionnelles et indépendance',
    ('premiere', 4): 'Dérivation locale',
    ('premiere', 5): 'Dérivation globale',
    ('premiere', 6): 'Suites arithmétiques et géométriques',
    ('premiere', 7): 'Fonction exponentielle',
    ('premiere', 8): 'Trigonométrie',
    ('premiere', 9): 'Produit scalaire',
    ('premiere', 10): 'Variables aléatoires',
    ('premiere', 11): 'Géométrie repérée',
    ('premiere-ms', 1): 'Suites numériques',
    ('premiere-ms', 2): 'Probabilités conditionnelles et indépendance',
    ('premiere-ms', 3): 'Suites arithmétiques et géométriques',
    ('terminale', 1): 'Suites et récurrence',
    ('terminale', 2): 'Limites de suites',
    ('terminale', 3): 'Limites de fonctions',
    ('terminale', 4): 'Vecteurs, droites et plans de l’espace',
    ('terminale', 5): 'Compléments sur la dérivation',
    ('terminale', 6): 'Continuité des fonctions',
    ('terminale', 7): 'Produit scalaire dans l’espace, orthogonalité, distances',
    ('terminale', 8): 'Fonction logarithme népérien',
    ('terminale', 9): 'Représentations paramétriques et équations cartésiennes',
    ('terminale', 10): 'Combinatoire et dénombrement',
    ('terminale', 11): 'Primitives et équations différentielles',
    ('terminale', 12): 'Succession d’épreuves indépendantes, schéma de Bernoulli',
    ('terminale', 13): 'Calcul intégral',
    ('terminale', 14): 'Sommes de variables aléatoires',
    ('terminale', 15): 'Concentration et loi des grands nombres',
    ('terminale', 16): 'Fonctions trigonométriques',
}


# Intitulés imposés par M. Colin pour des pages dont le titre n'est pas lisible dans la page elle-même (fichier -> titre)
TITRES_IMPOSES = {
    '1ere-ch04-animation-secante-tangente.html': 'Coefficient directeur de la corde AH',
    'term-ch04-comment-construire-une-dimension.html': 'Comment construire une dimension',
    'term-ch06-animation-dichotomie.html': 'Animation : L’algorithme de dichotomie',
    'term-ch04-histoire-vecteurs-droites-plans.html': 'Éléments historiques : vecteurs, droites et plans',
    'term-ch02-histoire-limites-de-suites.html': 'Éléments historiques : limites de suites',
    'term-ch03-histoire-limites-de-fonctions.html': 'Éléments historiques : limites de fonctions',
    'term-ch01-histoire-suites-recurrence.html': 'Éléments historiques : suites et récurrence',
    'term-ch05-histoire-complements-sur-la-derivation.html': 'Éléments historiques : compléments sur la dérivation',
    'term-ch06-histoire-continuite-des-fonctions.html': 'Éléments historiques : continuité des fonctions',
    'term-ch07-histoire-produit-scalaire-orthogonalite-distances.html': 'Éléments historiques : produit scalaire dans l’espace',
    'term-ch08-histoire-fonction-logarithme-neperien.html': 'Éléments historiques : fonction logarithme népérien',
    'term-ch09-histoire-representations-parametriques-equations-cartesiennes.html': 'Éléments historiques : représentations paramétriques et équations cartésiennes',
    'term-ch10-histoire-combinatoire-et-denombrement.html': 'Éléments historiques : combinatoire et dénombrement',
    'term-ch11-histoire-primitives-equations-differentielles.html': 'Éléments historiques : primitives et équations différentielles',
    'term-ch12-histoire-epreuves-independantes-schema-de-bernoulli.html': 'Éléments historiques : schéma de Bernoulli',
    'term-ch13-histoire-calcul-integral.html': 'Éléments historiques : calcul intégral',
    'term-ch14-histoire-sommes-de-variables-aleatoires.html': 'Éléments historiques : sommes de variables aléatoires',
    'term-ch15-histoire-concentration-loi-des-grands-nombres.html': 'Éléments historiques : concentration et loi des grands nombres',
    'term-ch16-histoire-fonctions-trigonometriques.html': 'Éléments historiques : fonctions trigonométriques',
    '1ere-ch01-histoire-second-degre-et-fonctions.html': 'Éléments historiques : second degré et fonctions',
    '1ere-ch02-histoire-suites-numeriques.html': 'Éléments historiques : suites numériques',
    '1ere-ch04-histoire-derivation-locale.html': 'Éléments historiques : dérivation locale',
    '1ere-ch05-histoire-derivation-globale.html': 'Éléments historiques : dérivation globale',
    '1ere-ch06-histoire-suites-arithmetiques-et-geometriques.html': 'Éléments historiques : suites arithmétiques et géométriques',
    '1ere-ch07-histoire-fonction-exponentielle.html': 'Éléments historiques : fonction exponentielle',
    '1ere-ch08-histoire-trigonometrie.html': 'Éléments historiques : trigonométrie',
    '1ere-ch09-histoire-produit-scalaire.html': 'Éléments historiques : produit scalaire',
    '1ere-ch10-histoire-variables-aleatoires.html': 'Éléments historiques : variables aléatoires',
    '1ere-ch11-histoire-geometrie-reperee.html': 'Éléments historiques : géométrie repérée',
    '1ere-ch03-histoire-probabilites-conditionnelles-independance.html': 'Éléments historiques : probabilités conditionnelles et indépendance',
    '1ere-ch04-nombre-derive-et-vitesse.html': 'Animation : Nombre dérivé et vitesse',
    '2nde-ch02-exercice-1.html': 'Représentants de vecteurs sur un quadrillage',
    '2nde-ch02-exercice-2.html': 'Somme de deux vecteurs',
    '2nde-ch02-exercice-3.html': 'Construire M, N et R sur un quadrillage',
    '2nde-ch02-exercice-4.html': 'Construire E, F, G et H',
    '2nde-ch02-exercice-5.html': 'Construction sans quadrillage',
    '2nde-ch02-exercice-6.html': 'Relation de Chasles',
    '2nde-ch02-exercice-7.html': 'Compléter et simplifier avec Chasles',
    '2nde-ch02-exercice-8.html': 'Vecteurs d’un hexagone régulier',
    '2nde-ch02-exercice-9.html': 'Coefficients sur une droite graduée',
    '2nde-ch02-exercice-10.html': 'Égalité de vecteurs et longueur LK',
    '2nde-ch02-exercice-11.html': 'Milieu d’un segment et combinaisons de vecteurs',
    '2nde-ch02-exercice-12.html': 'Point défini par une égalité vectorielle',
    '2nde-ch02-exercice-13.html': 'Parallélogramme et points alignés',
    '2nde-ch02-exercice-14.html': 'Points alignés dans un triangle',
    '2nde-ch02-exercice-15.html': 'Alignement et relation vectorielle',
    '2nde-ch02-exercice-16.html': 'Quatre démonstrations d’alignement',
    '2nde-ch02-exercice-17.html': 'Alignement dans un parallélogramme',
    '2nde-ch02-exercice-18.html': 'Droites parallèles dans un triangle',
    '2nde-ch02-questions-flash-combinaisons-vecteurs.html': 'Combinaisons de vecteurs',
    'term-ch04-poly-a-trous.html': 'Vecteurs, droites et plans de l’espace',
}


def mot_de_passe():
    m = os.environ.get('MATHANDCO_MDP')
    return m if m else getpass.getpass('Mot de passe des élèves : ')


def mot_de_passe_prof():
    m = os.environ.get('MATHANDCO_MDP_PROF')
    return m if m else getpass.getpass('Mot de passe du professeur : ')


PAT_P = re.compile(r"const P = \{s:'([^']+)', i:'([^']+)', n:(\d+), c:'([^']+)'\}")


def _cle(mdp, sel, n):
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=sel, iterations=n).derive(mdp.encode())


def rechiffrer_page(chemin, mdps, vers):
    """contenu chiffré de la page : déchiffré avec l'un des mots de passe `mdps`, rechiffré avec `vers` (rien n'est
    réécrit s'il l'est déjà avec `vers`)"""
    t = open(chemin, encoding='utf-8').read()
    m = PAT_P.search(t)
    if not m:
        return False
    s, i, n, c = m.groups()
    n = int(n)
    for k in [vers] + [x for x in mdps if x != vers]:
        try:
            clair = AESGCM(_cle(k, base64.b64decode(s), n)).decrypt(base64.b64decode(i), base64.b64decode(c), None)
        except Exception:
            continue
        if k == vers:
            return False
        sel, iv = os.urandom(16), os.urandom(12)
        b = lambda x: base64.b64encode(x).decode()
        nv = f"const P = {{s:'{b(sel)}', i:'{b(iv)}', n:{n}, c:'{b(AESGCM(_cle(vers, sel, n)).encrypt(iv, clair, None))}'}}"
        open(chemin, 'w', encoding='utf-8').write(t[:m.start()] + nv + t[m.end():])
        return True
    raise SystemExit(f'Aucun des mots de passe n\'ouvre « {os.path.basename(chemin)} ».')


def rechiffrer_pdf(chemin, mdps, vers):
    b = open(chemin, 'rb').read()
    if b[:6] != b'MCPDF1':
        raise SystemExit(f'Format inconnu : {chemin}')
    n = int.from_bytes(b[6:10], 'big')
    for k in [vers] + [x for x in mdps if x != vers]:
        try:
            clair = AESGCM(_cle(k, b[10:26], n)).decrypt(b[26:38], b[38:], None)
        except Exception:
            continue
        if k == vers:
            return False
        sel, iv = os.urandom(16), os.urandom(12)
        open(chemin, 'wb').write(b'MCPDF1' + n.to_bytes(4, 'big') + sel + iv + AESGCM(_cle(vers, sel, n)).encrypt(iv, clair, None))
        return True
    raise SystemExit(f'Aucun des mots de passe n\'ouvre « {os.path.basename(chemin)} ».')


def ecrire_cle(mdp, mdp_prof, details=None):
    """assets/cle.js : le mot de passe des élèves, chiffré avec celui du professeur (pour l'Espace professeur), avec les
    intitulés des devoirs surveillés (titre, consigne), que le catalogue des élèves ne contient volontairement pas"""
    js = ('/* Clé de l\'Espace professeur (générée par outils/construire.py, ne pas modifier). */\n'
          'window.CLE_PROF = ' + json.dumps(chiffrer({'mdp': mdp, 'ds': details or {}}, mdp_prof)) + ';\n')
    open(os.path.join(RACINE, 'assets', 'cle.js'), 'w', encoding='utf-8').write(js)
    import hashlib
    ad = os.path.join(RACINE, 'admin.html')
    if os.path.exists(ad):
        pa = open(ad, encoding='utf-8').read()
        pa = re.sub(r'assets/cle\.js(\?v=[\w]*)?"', 'assets/cle.js?v=' + hashlib.sha1(js.encode()).hexdigest()[:10] + '"', pa)
        open(ad, 'w', encoding='utf-8').write(pa)


def sans_accents(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


# BAC BLANC (24 nov. 2026, M. Colin : correction animée du bac blanc de Première, réservée aux élèves) :
# [1ère]BacBlanc_2025-2026_Correction_Automatismes / _Exercice1 / _Exercice2 -> « chapitre » 0 de la classe, affiché
# « Épreuve anticipée · Bac blanc » (premier bloc), bloc « Bac blanc » rangé par année comme les devoirs surveillés
# (type « evaluation » : fermé et sans titres pour les élèves tant qu'il n'est pas ouvert)
LIBELLE_CH0 = {'terminale': 'Épreuve de spécialité'}   # les autres classes : « Épreuve anticipée » (Terminale : 22 déc. 2026)
TITRE_CH0 = 'Bac blanc'


def analyser_nom(titre):
    """[1ère]CH03_Correction_Exercice5 -> dict(classe, chapitre, type, numero, nom_fichier)."""
    bb = re.match(r'\[([^\]]+)\]\s*BacBlanc_(\d{4}-\d{4})_Correction_(Automatismes|Exercice(\d+))$', titre.strip())
    if bb and bb.group(1) in CLASSES:
        cid = CLASSES[bb.group(1)][0]
        n = int(bb.group(4)) if bb.group(4) else 0
        slug = f'{SLUG_CLASSE[cid]}-bac-blanc-{bb.group(2)}-' + (f'exercice-{n}' if n else 'automatismes')
        return dict(classe=cid, chapitre=0, type='evaluation', numero=n, fichier=slug + '.html', nom=titre.strip(),
                    bacblanc=bb.group(2))
    m = re.match(r'\[([^\]]+)\]\s*CH(\d+)_(.+)$', titre.strip())
    if not m or m.group(1) not in CLASSES:
        raise SystemExit(f'Nom non reconnu : « {titre} » (attendu : [CLASSE]CHxx_…)')
    cle, chap, reste = m.group(1), int(m.group(2)), m.group(3)
    cid = CLASSES[cle][0]
    base = f'{SLUG_CLASSE[cid]}-ch{chap:02d}'
    e = re.search(r'Exercice(\d+)$', reste)
    if reste.startswith('PolyATrou'):
        t, n, slug = 'poly', 0, f'{base}-poly-a-trous'
    elif reste.startswith('QuestionsFlash'):
        sujet = reste.split('_', 1)[1] if '_' in reste else ''
        t, n = 'flash', 0
        slug = f'{base}-questions-flash' + ('-' + re.sub(r'(?<!^)(?=[A-Z])', '-', sujet).lower() if sujet else '')
    elif e:
        t, n = 'exercice', int(e.group(1))
        prefixe = reste[: e.start()].replace('Correction_', '').strip('_')
        slug = f'{base}-' + (sans_accents(prefixe).lower().replace('_', '-') + '-' if prefixe else '') + f'exercice-{n}'
        if prefixe:
            t = 'dm' if re.fullmatch(r'dm\d*', prefixe, re.I) else 'evaluation'     # devoir maison (1er nov. 2026) / devoir surveillé
    elif reste.startswith('Quiz'):                       # quiz réservé aux élèves (14 nov. 2026) : bloc « Quiz » du chapitre
        sujet = reste.split('_', 1)[1] if '_' in reste else ''
        t, n = 'quiz', 0
        slug = f'{base}-quiz' + ('-' + re.sub(r'(?<!^)(?=[A-Z])', '-', sans_accents(sujet)).lower() if sujet else '')
    elif re.match(r'(Histoire|Elements?_?historiques?)', sans_accents(reste), re.I):     # repères historiques (8 nov. 2026) : bloc à part
        t, n, slug = 'histoire', 0, f'{base}-' + sans_accents(reste).lower().replace('_', '-')
    else:
        t, n, slug = 'autre', 0, f'{base}-' + sans_accents(reste).lower().replace('_', '-')
    return dict(classe=cid, chapitre=chap, type=t, numero=n, fichier=slug + '.html', nom=titre.strip())


def lire_titre(page):
    m = re.search(r'<title>(.*?)</title>', page, re.S)
    return H.unescape(m.group(1)).strip() if m else ''


def dechiffrer(page, mdp):
    m = re.search(r"const P = \{s:'([^']+)', i:'([^']+)', n:(\d+), c:'([^']+)'\}", page)
    if not m:
        return None
    s, i, n, c = m.groups()
    cle = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=base64.b64decode(s), iterations=int(n)).derive(mdp.encode())
    return json.loads(AESGCM(cle).decrypt(base64.b64decode(i), base64.b64decode(c), None))


def texte(fragment):
    if 'katex' in fragment or '<svg' in fragment or '<math' in fragment:
        return ''
    return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', fragment))).strip()


def infos_page(page, mdp, nom, mdp_prof=None):
    """Titre et consigne lus dans la correction déchiffrée ; repli sur le sous-titre en clair."""
    sous = re.search(r'class="sous">([^<]*)<', page)
    sous = H.unescape(sous.group(1)).strip() if sous else ''
    titre, consigne = '', ''
    d = None
    for k in [x for x in (mdp, mdp_prof) if x]:
        try:
            d = dechiffrer(page, k)
            break
        except Exception:
            continue
    else:
        raise SystemExit(f'Mot de passe refusé pour « {nom} ».')
    if d and d.get('titre'):          # page qui donne elle-même son intitulé (quiz, 14 nov. 2026)
        titre, consigne = d['titre'], d.get('consigne', '')
    elif d:
        b = d['body']
        m = re.search(r'<div class="ex">(.*?)</div>', b, re.S)
        if m:
            span = re.search(r'<span[^>]*>(.*?)</span>', m.group(1), re.S)
            titre = texte(span.group(1)) if span else ''
            if not titre:
                titre = texte(re.sub(r'^\s*(Exercice\s*\d+|Questions flash)\s*', '', texte(m.group(1))))
        c = re.search(r'<div class="cons">(.*?)</div>', b, re.S)
        consigne = texte(c.group(1)) if c else ''
        if consigne.startswith(('1ère spécialité', 'Seconde', 'Première', 'Terminale')):
            consigne = ''
    if not titre:
        p = re.search(r'\(([^)]+)\)\s*$', sous)
        titre = p.group(1)[:1].upper() + p.group(1)[1:] if p else ''
    return titre, consigne, sous


def chapitre_depuis_sous(sous):
    m = re.search(r'chapitre\s*\d+\s*:\s*([^—]+)', sous)
    if not m:
        return ''
    t = m.group(1).strip()
    t = re.sub(r'\s*—.*$', '', t)
    return t[:1].upper() + t[1:]


def groupe_de(fichier):
    """énoncés PDF (24 nov. 2026) : corrections/<groupe>-exercice-N.html d'un sujet à plusieurs exercices (devoir
    surveillé, interrogation, devoir maison, bac blanc) -> <groupe> (son « sujet complet » : <groupe>.sujet.pdf.bin)"""
    base = fichier[:-5] if fichier.endswith('.html') else fichier
    if re.search(r'-(ds\d*|interro|interrogation-flash|dm|bac-blanc)', base):
        return re.sub(r'-(exercice-\d+|automatismes)$', '', base)
    return None


def fiches_enonce(e):
    """champs du catalogue pour l'énoncé PDF de la correction et le sujet complet (toujours chiffrés avec le mot de passe
    des élèves : l'énoncé est disponible même quand la correction est fermée, choix de M. Colin du 24 nov. 2026)"""
    out, base = {}, e['fichier'][:-5]
    if os.path.exists(os.path.join(DOSSIER, base + '.enonce.pdf.bin')):
        out['enonce'] = 'corrections/' + base + '.enonce.pdf.bin'
        out['enoncenom'] = e['nom'].replace('_Correction_', '_Enonce_') + '.pdf'
    g = groupe_de(e['fichier'])
    if g and os.path.exists(os.path.join(DOSSIER, g + '.sujet.pdf.bin')):
        out['sujetpdf'] = 'corrections/' + g + '.sujet.pdf.bin'
        out['sujetnom'] = re.sub(r'_(Exercice\d+|Automatismes)$', '', e['nom']).replace('_Correction_', '_').replace('_Correction', '') + '_Sujet.pdf'
    return out


def chiffrer_pdf(chemin, nom, mdp):
    """corrigé PDF chiffré -> corrections/<adresse>.pdf.bin (voir le format en tête du fichier)"""
    info = analyser_nom(nom)
    sel, iv = os.urandom(16), os.urandom(12)
    cle = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=sel, iterations=ITER).derive(mdp.encode())
    donnees = open(chemin, 'rb').read()
    if not donnees.startswith(b'%PDF'):
        raise SystemExit(f'« {chemin} » n\'est pas un PDF.')
    sortie = info['fichier'][:-5] + '.pdf.bin'
    with open(os.path.join(DOSSIER, sortie), 'wb') as f:
        f.write(b'MCPDF1' + ITER.to_bytes(4, 'big') + sel + iv + AESGCM(cle).encrypt(iv, donnees, None))
    print('PDF chiffré :', os.path.basename(chemin), '->', 'corrections/' + sortie)


def ajouter(chemins, mdp, mdp_prof):
    """une correction fermée (pas dans acces.json : c'est le cas de toute NOUVELLE correction) est chiffrée avec le mot
    de passe du professeur, page et PDF ; une correction ouverte, avec celui des élèves"""
    os.makedirs(DOSSIER, exist_ok=True)
    ouv = set(lire_acces())
    vers = lambda nom: mdp if analyser_nom(nom)['fichier'][:-5] in ouv else mdp_prof
    pdfs = [c for c in chemins if c.lower().endswith('.pdf')]
    ajoutees = []
    for ch in pdfs:
        nom = os.path.splitext(os.path.basename(ch))[0]
        chiffrer_pdf(ch, nom, vers(nom))
    for ch in chemins:
        if ch in pdfs:
            continue
        page = open(ch, encoding='utf-8').read()
        titre = lire_titre(page)
        info = analyser_nom(titre)
        if 'data-mathandco' not in page:
            i = page.rfind('</body>')
            page = page[:i] + BALISE + page[i:] if i >= 0 else page + BALISE
        if info['fichier'].endswith('-poly-a-trous.html') and 'cours-croix.js' not in page:   # croix de la règle du cours
            i = page.rfind('</body>')                                                      # (M. Colin, 17 nov. 2026)
            page = page[:i] + BALISE_POLY + page[i:] if i >= 0 else page + BALISE_POLY
        cible = os.path.join(DOSSIER, info['fichier'])
        open(cible, 'w', encoding='utf-8').write(page)
        rechiffrer_page(cible, [mdp, mdp_prof], vers(titre))
        if info['type'] == 'quiz':
            inscrire_quiz(cible, info, [mdp, mdp_prof])
        print('ajouté :', titre, '->', 'corrections/' + info['fichier'], '(ouverte)' if vers(titre) == mdp else '(fermée)')
        voisin = os.path.splitext(ch)[0] + '.pdf'               # corrigé PDF posé à côté de la page, de même nom
        if os.path.exists(voisin) and voisin not in pdfs and os.path.splitext(os.path.basename(voisin))[0] == titre:
            chiffrer_pdf(voisin, titre, vers(titre))
        ajoutees.append(info['fichier'][:-5])
    if ajoutees:                                                # énoncé PDF (et sujet complet) des pages ajoutées
        try:
            import enonces
            enonces.traiter(ajoutees, mdp, mdp_prof)
        except ImportError as err:
            print('énoncés PDF non produits (module manquant :', err, ') : lancer outils/enonces.py')


def chiffrer(obj, mdp):
    sel, iv = os.urandom(16), os.urandom(12)
    cle = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=sel, iterations=ITER).derive(mdp.encode())
    c = AESGCM(cle).encrypt(iv, json.dumps(obj, ensure_ascii=False).encode(), None)
    b = lambda x: base64.b64encode(x).decode()
    return {'s': b(sel), 'i': b(iv), 'n': ITER, 'c': b(c)}


def catalogue(mdp, mdp_prof=None):
    entrees = []
    for f in sorted(os.listdir(DOSSIER)):
        if not f.endswith('.html'):
            continue
        page = open(os.path.join(DOSSIER, f), encoding='utf-8').read()
        nom = lire_titre(page)
        info = analyser_nom(nom)
        titre, consigne, sous = infos_page(page, mdp, nom, mdp_prof)
        titre = TITRES_IMPOSES.get(f, titre)
        info.update(titre=titre, consigne=consigne, sous=sous, fichier=f)
        entrees.append(info)
        print(f'  {nom:52s} {titre}')

    classes = []
    details = {}
    for cid in ORDRE:
        items = [e for e in entrees if e['classe'] == cid]
        if not items:
            continue
        nom_classe = next(v[1] for v in CLASSES.values() if v[0] == cid)
        chaps = []
        def fiche_cat(e):
            # devoir surveillé : ni titre ni consigne dans le catalogue des élèves (lisible avec leur mot de passe) ;
            # ils ne figurent que dans la clé du professeur (cle.js) ; la page ne garde que le sujet (A, B, C…)
            ds = e['type'] == 'evaluation'
            if ds:
                details[e['fichier'][:-5]] = {'titre': e['titre'], 'consigne': e['consigne']}
                m = re.search(r'-ch\d+-ds(\d+)-?(?:sujet)?([a-z])-exercice-\d+\.html$', e['fichier'])
                extra = {'ds': int(m.group(1)), 'sujet': m.group(2).upper()} if m else {}
                ms = re.search(r'-ch\d+-interro-sujet([a-z])-exercice-\d+\.html$', e['fichier'])   # interrogation écrite à plusieurs sujets (9 nov. 2026) : une section par sujet
                if ms:
                    extra = {'sujet': ms.group(1).upper()}
                mb = re.search(r'-bac-blanc-(\d{4}-\d{4})-', e['fichier'])     # bac blanc (24 nov. 2026) : une section par année
                if mb:
                    extra = {'bacblanc': mb.group(1)}
                mi = re.search(r'-ch\d+-interrogation-flash-([a-z])-exercice-\d+\.html$', e['fichier'])   # interrogation flash : section propre dans le bloc des devoirs surveillés
                if mi:
                    extra = {'interro': mi.group(1).upper()}
            return dict({'type': e['type'], 'numero': e['numero'], **({} if ds else {'titre': e['titre'], 'consigne': e['consigne']}),
                         'href': 'corrections/' + e['fichier'], 'nom': e['nom'], **(extra if ds else {})},
                        **({'pdf': 'corrections/' + e['fichier'][:-5] + '.pdf.bin', 'pdfnom': e['nom'] + '.pdf'}
                           if os.path.exists(os.path.join(DOSSIER, e['fichier'][:-5] + '.pdf.bin')) else {}),
                        **fiches_enonce(e))
        for num in sorted({e['chapitre'] for e in items}):
            lot = [e for e in items if e['chapitre'] == num]
            rang = {'poly': 0, 'exercice': 1, 'dm': 2, 'evaluation': 3, 'flash': 4, 'autre': 5, 'histoire': 6, 'quiz': 7}
            lot.sort(key=lambda e: (rang[e['type']], e['numero'], e['fichier']))
            # bac blanc : l'année dans le nom de la tuile (M. Colin, 25 nov. 2026 : « Bac blanc 2025-2026 »)
            annees = sorted({e['bacblanc'] for e in lot if e.get('bacblanc')}, reverse=True) if num == 0 else []
            titre_ch = (TITRE_CH0 + (' ' + ' · '.join(annees) if annees else '') if num == 0 else None) or CHAPITRES.get((cid, num)) or next((chapitre_depuis_sous(e['sous']) for e in lot if chapitre_depuis_sous(e['sous'])), '')
            # chaque chapitre range ses pages en blocs repliables de couleur : cours (vert : poly à trous puis
            # animations du chapitre, p. ex. combinaisons de vecteurs, nombre dérivé et vitesse), correction des exercices
            # (bleu marine), devoirs maison (prune), devoirs surveillés (orange mat), puis questions flash (jaune moutarde) en dernier ;
            # « Éléments historiques » (sépia, 8 nov. 2026) juste après le cours ; « Quiz » (sarcelle, 14 nov. 2026 : quiz
            # réservés aux élèves, pages chiffrées comme les corrections) juste après les exercices
            def bloc(ident, titre, types, cle=lambda e: (e['numero'], e['fichier'])):
                lst = sorted((e for e in lot if e['type'] in types), key=cle)
                return {'id': ident, 'titre': titre, 'items': [fiche_cat(e) for e in lst]} if lst else None
            blocs = [bloc('poly', 'Cours et animations', ('poly', 'autre'), lambda e: (rang[e['type']], e['numero'], e['fichier'])),
                     bloc('histoire', 'Éléments historiques', ('histoire',)),
                     bloc('exercices', 'Correction des exercices', ('exercice',)),
                     bloc('quiz', 'Quiz', ('quiz',)),
                     bloc('dm', 'Devoirs maison', ('dm',),
                          lambda e: (e['fichier'].rsplit('-exercice-', 1)[0], e['numero'])),
                     bloc('ds', 'Bac blanc' if num == 0 else 'Devoirs surveillés', ('evaluation',),
                          (lambda e: (e.get('bacblanc', ''), e['numero'])) if num == 0 else       # automatismes, puis exercices
                          (lambda e: (e['fichier'].rsplit('-exercice-', 1)[0], e['numero']))),
                     bloc('flash', 'Questions flash', ('flash',))]
            chap = {'numero': num, 'titre': titre_ch, 'items': []}
            if num == 0:
                chap['libelle'] = LIBELLE_CH0.get(cid, 'Épreuve anticipée')
            chap['dossiers'] = [x for x in blocs if x]
            chaps.append(chap)
        classes.append({'id': cid, 'nom': nom_classe, 'chapitres': chaps})

    js = '/* Catalogue chiffré de l\'espace élèves (généré par outils/construire.py, ne pas modifier). */\n'
    js += 'window.CATALOGUE = ' + json.dumps(chiffrer({'classes': classes}, mdp)) + ';\n'
    open(os.path.join(RACINE, 'assets', 'catalogue.js'), 'w', encoding='utf-8').write(js)
    if mdp_prof:
        ecrire_cle(mdp, mdp_prof, details)
    # l'espace élèves charge « catalogue.js?v=… » : la version change avec le catalogue (pas d'ancien catalogue en cache)
    import hashlib
    ev = os.path.join(RACINE, 'eleves.html')
    for ev in (os.path.join(RACINE, 'eleves.html'), os.path.join(RACINE, 'admin.html')):
        if not os.path.exists(ev):
            continue
        pe = open(ev, encoding='utf-8').read()
        pe = re.sub(r'assets/catalogue\.js(\?v=[\w]*)?"', 'assets/catalogue.js?v=' + hashlib.sha1(js.encode()).hexdigest()[:10] + '"', pe)
        open(ev, 'w', encoding='utf-8').write(pe)
    if not os.path.exists(FICHIER_ACCES):
        ecrire_acces([])

    # cartes « classes » de la page d'accueil (titres des chapitres et nombre de corrections, en clair)
    cartes = []
    # « Chapitre » à part : le style Classique (Cabinet de surfaces) n'affiche que le numéro
    num_accueil = lambda ch: (f'<span class="ch-num long">{H.escape(ch["libelle"])}</span>' if ch.get('libelle')
                              else f'<span class="ch-num"><span class="mot">Chapitre </span>{ch["numero"]}</span>')
    # un quiz n'est pas une « correction » : il n'entre pas dans les compteurs (15 nov. 2026)
    ncorr = lambda its: sum(1 for it in its if it.get('type') != 'quiz')
    for c in classes:
        n = sum(ncorr(ch['items']) + sum(ncorr(d['items']) for d in ch.get('dossiers', [])) for ch in c['chapitres'])
        lignes = ''.join(f'<li>{num_accueil(ch)} {H.escape(ch["titre"])}</li>' for ch in c['chapitres'])
        cartes.append(
            f'<a class="classe" href="eleves.html#{c["id"]}">\n'
            f'  <h3>{H.escape(c["nom"])}</h3>\n'
            f'  <ul>{lignes}</ul>\n'
            f'  <span class="classe-lien">Ouvrir les corrections</span>\n</a>')
    acc = os.path.join(RACINE, 'index.html')
    page = open(acc, encoding='utf-8').read()
    page = re.sub(r'(<!-- debut:classes -->).*?(<!-- fin:classes -->)',
                  lambda m: m.group(1) + '\n' + '\n'.join(cartes) + '\n' + m.group(2), page, flags=re.S)
    total = sum(ncorr(ch['items']) + sum(ncorr(d['items']) for d in ch.get('dossiers', [])) for c in classes for ch in c['chapitres'])
    page = re.sub(r'(<!-- debut:total -->).*?(<!-- fin:total -->)', lambda m: m.group(1) + str(total) + m.group(2), page, flags=re.S)
    open(acc, 'w', encoding='utf-8').write(page)
    npdf = sum(1 for c in classes for ch in c['chapitres'] for dd in [ch] + ch.get('dossiers', []) for it in dd['items'] if 'pdf' in it)
    print(f'catalogue : {total} pages ({npdf} avec leur corrigé PDF), {len(classes)} classes')


FICHIER_ACCES = os.path.join(RACINE, 'acces.json')
FICHIER_MODES = os.path.join(RACINE, 'notes-modes.json')


def lire_modes():
    if not os.path.exists(FICHIER_MODES):
        return [], {}
    d = json.load(open(FICHIER_MODES, encoding='utf-8'))
    return list(d.get('notes', [])), dict(d.get('quiz', {}))


def ecrire_modes(notes, quiz):
    """même forme que assets/admin.js (corpsModes)"""
    import datetime
    d = {'maj': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'notes': sorted(set(notes)),
         'quiz': {k: {'id': quiz[k]['id'], 'titre': quiz[k]['titre']} for k in sorted(quiz)}}
    open(FICHIER_MODES, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=1) + '\n')


def inscrire_quiz(chemin, info, mdps):
    """quiz de chapitre ajouté : identifiant (clé de QUIZ_CONFIG) et intitulé dans notes-modes.json ; mode initial
    (première inscription seulement) = celui de la page (config « note » présente : noté)"""
    page = open(chemin, encoding='utf-8').read()
    d = None
    for k in [x for x in mdps if x]:
        try:
            d = dechiffrer(page, k)
            break
        except Exception:
            continue
    if not d:
        raise SystemExit(f'Quiz illisible : {os.path.basename(chemin)}')
    config = (d.get('data') or {}).get('config') or {}
    m = re.search(r'data-quiz-config="([a-z0-9-]+)"', d.get('body', ''))
    qid = m.group(1) if m else next(iter(config), None)
    if not qid:
        return
    nom_classe = next(n for c, (i, n) in CLASSES.items() if i == info['classe'])
    titre = ' · '.join(x for x in (nom_classe, f"Chapitre {info['chapitre']}", d.get('titre', '')) if x)
    notes, quiz = lire_modes()
    page_id = info['fichier'][:-5]
    if page_id not in quiz and (config.get(qid) or {}).get('note'):
        notes.append(page_id)
    quiz[page_id] = {'id': qid, 'titre': titre}
    ecrire_modes(notes, quiz)
    print(f'quiz : {page_id} ({qid}) —', 'NOTÉ' if page_id in notes else 'entraînement', '(notes-modes.json)')


def basculer_mode(motifs, noter):
    import fnmatch
    noms = sorted(f[:-5] for f in os.listdir(DOSSIER) if f.endswith('.html') and '-quiz' in f)
    notes, quiz = lire_modes()
    ens = set(notes)
    for m in motifs:
        m = m[:-5] if m.endswith('.html') else m
        vus = [n for n in noms if fnmatch.fnmatch(n, m)]
        if not vus:
            raise SystemExit(f'Aucun quiz ne correspond à « {m} ».')
        for n in vus:
            (ens.add if noter else ens.discard)(n)
            print(('noté : ' if noter else 'entraînement : ') + n + ('' if n in quiz else ' (absent de « quiz » : notes.html ne le proposera pas ; refaire « ajouter »)'))
    ecrire_modes(ens, quiz)


def lire_acces():
    if not os.path.exists(FICHIER_ACCES):
        return []
    return json.load(open(FICHIER_ACCES, encoding='utf-8')).get('ouvertes', [])


def ecrire_acces(ouvertes):
    import datetime
    d = {'maj': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'ouvertes': sorted(set(ouvertes))}
    open(FICHIER_ACCES, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=1) + '\n')


def basculer(motifs, ouvrir_, mdp, mdp_prof):
    """ouvrir : page et PDF rechiffrés avec le mot de passe des élèves ; fermer : avec celui du professeur"""
    import fnmatch
    noms = sorted(f[:-5] for f in os.listdir(DOSSIER) if f.endswith('.html'))
    ens = set(lire_acces())
    for m in motifs:
        m = m[:-5] if m.endswith('.html') else m
        vus = [n for n in noms if fnmatch.fnmatch(n, m)]
        if not vus:
            raise SystemExit(f'Aucune correction ne correspond à « {m} ».')
        for n in vus:
            (ens.add if ouvrir_ else ens.discard)(n)
            vers = mdp if ouvrir_ else mdp_prof
            rechiffrer_page(os.path.join(DOSSIER, n + '.html'), [mdp, mdp_prof], vers)
            if os.path.exists(os.path.join(DOSSIER, n + '.pdf.bin')):
                rechiffrer_pdf(os.path.join(DOSSIER, n + '.pdf.bin'), [mdp, mdp_prof], vers)
            print(('ouverte : ' if ouvrir_ else 'fermée : ') + n)
    ecrire_acces(ens)
    try:                                   # énoncés et sujets des évaluations : suivent la correction (24 nov. 2026)
        import enonces
        enonces.synchroniser(mdp, mdp_prof)
    except ImportError:
        pass


if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in ('ajouter', 'catalogue', 'ouvrir', 'fermer', 'cle', 'noter', 'entrainer'):
        print(__doc__)
        sys.exit(1)
    if sys.argv[1] in ('noter', 'entrainer'):          # aucun mot de passe : le mode d'un quiz est public
        basculer_mode(sys.argv[2:], sys.argv[1] == 'noter')
        sys.exit(0)
    mdp, mdp_prof = mot_de_passe(), mot_de_passe_prof()
    if mdp == mdp_prof:
        raise SystemExit('Les deux mots de passe doivent être différents.')
    if sys.argv[1] in ('ouvrir', 'fermer'):
        basculer(sys.argv[2:], sys.argv[1] == 'ouvrir', mdp, mdp_prof)
        sys.exit(0)
    if sys.argv[1] == 'cle':      # la clé contient aussi les intitulés des DS : elle se refait avec le catalogue
        catalogue(mdp, mdp_prof)
        sys.exit(0)
    if sys.argv[1] == 'ajouter':
        ajouter(sys.argv[2:], mdp, mdp_prof)
    catalogue(mdp, mdp_prof)
