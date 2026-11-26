"""Forces (factions, cercles, maisons…) et occupants de leurs places : validateurs et opérations atomiques.

Une force a des places par sous-groupe et par rang ; un occupant tient une place d'un rang donné.
Les opérations modifient le dictionnaire de données `d` sur place, après avoir tout vérifié : si elles lèvent
ValueError (message en français nommant le champ), `d` n'a pas été touché.
"""
import re
import secrets

from campagne import MAX_ORDRE, _choix, _liste, _textes
from validation import champs_connus, entier, texte

RANG_MAX = 13
EFFECTIF_MAX = 999
NATURES = ("pnj", "pj", "redempteur")
PLACES = ("liberer", "supprimer")
MODES = ("promotion", "en_plus")
CLE_RANG = re.compile(r"[0-9]{1,2}")  # chiffres ASCII seulement (\d accepte « ３ »)
POSITION = ("force", "sous_groupe", "rang")


def nom_rang(force: dict, rang: int) -> str:
    """Nom affiché d'un rang : « Arété 4 », ou le nom que la force lui donne (« Génération 10 et plus »)."""
    noms = force.get("noms_rangs") or {}  # absent des forces enregistrées avant ce champ
    return f"{force['rang_nom']} {noms.get(str(rang), rang)}"


def _rang_de(cle: str, force: dict, v) -> int:
    rang = entier(cle, v, force["rang_base"], RANG_MAX)
    noms = force.get("noms_rangs") or {}
    if noms and str(rang) not in noms:
        permis = ", ".join(f"{r} ({nom_rang(force, int(r))})" for r in sorted(noms, key=int))
        raise ValueError(f"{cle} : ce rang n'a pas de nom dans {force['nom']}, attendu : {permis}")
    return rang


def _sous_groupe_de(cle: str, force: dict, v) -> str:
    v = texte(cle, v, 60)
    valides = force["sous_groupes"] or [""]
    if v not in valides:
        attendu = "chaîne vide (cette force n'a pas de sous-groupes)" if not force["sous_groupes"] \
            else ", ".join(valides)
        raise ValueError(f"{cle} : sous-groupe inconnu ({v!r}), attendu : {attendu}")
    return v


def valider_force(doc: dict) -> dict:
    doc = champs_connus("force", doc, {"nom", "groupe", "rang_nom", "rang_base", "sous_groupes", "places",
                                       "alias", "a_part", "ordre", "noms_rangs"})
    base = entier("rang_base", doc.get("rang_base"), 1, RANG_MAX)
    sous_groupes = _textes("sous_groupes", doc.get("sous_groupes"), 20, 60)
    if len(set(sous_groupes)) != len(sous_groupes):
        raise ValueError("sous_groupes : pas de doublon")
    places = doc.get("places")
    places = {} if places is None else places
    if not isinstance(places, dict):
        raise ValueError("places : objet attendu")
    permis = set(sous_groupes) if sous_groupes else {""}
    propres = {}
    for sg, rangs in places.items():
        if sg not in permis:
            raise ValueError(f"places : sous-groupe inconnu ({sg!r})" if sous_groupes
                             else "places : une seule clé \"\" quand il n'y a pas de sous-groupes")
        if not isinstance(rangs, dict):
            raise ValueError(f"places[{sg}] : objet attendu")
        propres[sg] = {}
        for r, n in rangs.items():
            if not isinstance(r, str) or not CLE_RANG.fullmatch(r) or not base <= int(r) <= RANG_MAX:
                raise ValueError(f"places[{sg}] : rang de {base} à {RANG_MAX} (clé entière en texte), reçu {r!r}")
            if str(int(r)) in propres[sg]:
                raise ValueError(f"places[{sg}] : rang {int(r)} en double ({r!r})")
            propres[sg][str(int(r))] = entier(f"places[{sg}][{r}]", n, 0, EFFECTIF_MAX)
    noms = doc.get("noms_rangs")
    noms = {} if noms is None else noms
    if not isinstance(noms, dict):
        raise ValueError("noms_rangs : objet attendu { rang: nom }")
    noms_propres = {}
    for r, nom in noms.items():
        if not isinstance(r, str) or not CLE_RANG.fullmatch(r) or not base <= int(r) <= RANG_MAX:
            raise ValueError(f"noms_rangs : rang de {base} à {RANG_MAX} (clé entière en texte), reçu {r!r}")
        if str(int(r)) in noms_propres:
            raise ValueError(f"noms_rangs : rang {int(r)} en double ({r!r})")
        noms_propres[str(int(r))] = texte(f"noms_rangs[{r}]", nom, 30, vide=False)
    if noms_propres:
        sans_nom = sorted({int(r) for rangs in propres.values() for r in rangs} | {base}, key=int)
        sans_nom = [r for r in sans_nom if str(r) not in noms_propres]
        if sans_nom:
            raise ValueError("noms_rangs : chaque rang utilisé doit avoir un nom, il manque : " + ", ".join(map(str, sans_nom)))
    a_part = [champs_connus(f"a_part[{i}]", p, {"nom", "note"})
              for i, p in enumerate(_liste("a_part", doc.get("a_part"), 20))]
    return {
        "nom": texte("nom", doc.get("nom"), 120, vide=False),
        "groupe": texte("groupe", doc.get("groupe"), 60, vide=False),
        "rang_nom": texte("rang_nom", doc.get("rang_nom"), 30, vide=False),
        "rang_base": base,
        "sous_groupes": sous_groupes,
        "places": propres,
        "alias": _textes("alias", doc.get("alias"), 20, 120),
        "a_part": [{"nom": texte(f"a_part[{i}].nom", p.get("nom"), 120, vide=False),
                    "note": texte(f"a_part[{i}].note", p.get("note"), 300)} for i, p in enumerate(a_part)],
        "ordre": entier("ordre", doc.get("ordre", 0), 0, MAX_ORDRE),
        "noms_rangs": noms_propres,
    }


def _note(v) -> str:
    v = texte("note", v, 400)
    if v and (not v.endswith(".md") or ".." in v or "\\" in v or v.startswith("/")):
        raise ValueError("note : vide, ou un chemin relatif finissant par .md (sans .., sans \\, sans / au début)")
    return v


def valider_occupant(doc: dict, forces: dict) -> dict:
    doc = champs_connus("occupant", doc, {"force", "sous_groupe", "rang", "nom", "nature", "role", "cabale", "note"})
    fid = texte("force", doc.get("force"), 64, vide=False)
    if fid not in forces:
        raise ValueError(f"force : force inconnue ({fid})")
    force = forces[fid]
    nature = _choix("nature", doc.get("nature", "pnj"), NATURES)
    return {
        "force": fid,
        "sous_groupe": _sous_groupe_de("sous_groupe", force, doc.get("sous_groupe")),
        "rang": _rang_de("rang", force, doc.get("rang")),
        "nom": texte("nom", doc.get("nom"), 120, vide=nature == "redempteur"),
        "nature": nature,
        "role": texte("role", doc.get("role"), 120),
        "cabale": texte("cabale", doc.get("cabale"), 80),
        "note": _note(doc.get("note")),
    }


def verifier_note_libre(d: dict, note: str, sauf: str | None = None) -> None:
    """Refuse une fiche de la vault déjà liée à un autre occupant (elle serait comptée deux fois)."""
    if not note:
        return
    for k, o in d["occupants"].items():
        if k != sauf and o.get("note") == note:
            raise ValueError(f"note : fiche déjà liée à {o.get('nom') or 'Rédempteur'} ({k})")


def _places(d: dict, fid: str, sg: str) -> dict:
    return d["forces"][fid]["places"].setdefault(sg, {})


def _occupes(d: dict, fid: str, sg: str, rang: int) -> int:
    return sum(1 for o in d["occupants"].values()
               if o["force"] == fid and o["sous_groupe"] == sg and o["rang"] == rang)


def _libres(d: dict, fid: str, sg: str, rang: int) -> int:
    return _places(d, fid, sg).get(str(rang), 0) - _occupes(d, fid, sg, rang)


def _ajuster(places: dict, rang: int, delta: int, cle: str):
    n = places.get(str(rang), 0) + delta
    if n > EFFECTIF_MAX:
        raise ValueError(f"{cle} : au plus {EFFECTIF_MAX} places au rang {rang}")
    places[str(rang)] = max(0, n)


def _plafond(places: dict, rang: int):
    if places.get(str(rang), 0) + 1 > EFFECTIF_MAX:
        raise ValueError(f"rang : au plus {EFFECTIF_MAX} places au rang {rang}")


def verifier_occupants(d: dict, fid: str, force: dict) -> None:
    """Refuse une force réécrite qui laisserait des occupants hors de ses sous-groupes ou sous son rang de base."""
    mes = [o for o in d["occupants"].values() if o["force"] == fid]
    valides = force["sous_groupes"] or [""]
    for sg in sorted({o["sous_groupe"] for o in mes if o["sous_groupe"] not in valides}):
        n = sum(1 for o in mes if o["sous_groupe"] == sg)
        raise ValueError(f"sous_groupes : {sg or 'l’absence de sous-groupe'} a encore {n} occupant(s)")
    n = sum(1 for o in mes if o["rang"] < force["rang_base"])
    if n:
        raise ValueError(f"rang_base : {n} occupant(s) sous ce rang")
    noms = force.get("noms_rangs") or {}
    n = sum(1 for o in mes if noms and str(o["rang"]) not in noms)
    if n:
        raise ValueError(f"noms_rangs : {n} occupant(s) à un rang sans nom")


def _nouvel_id(d: dict) -> str:
    while True:
        oid = "o-" + "".join(secrets.choice("abcdefghijklmnopqrstuvwxyz0123456789") for _ in range(6))
        if oid not in d["occupants"]:
            return oid


def placer(d: dict, occupant: dict, mode: str) -> str:
    """Place un occupant. « promotion » : il prend une place libre de son rang s'il y en a une, sinon une place
    libre du rang de base, qui monte à son rang ; « en_plus » : une place est créée à son rang. Renvoie son identifiant."""
    _choix("mode", mode, MODES)
    occ = valider_occupant(occupant, d["forces"])
    verifier_note_libre(d, occ["note"])
    force = d["forces"][occ["force"]]
    fid, sg, rang, base = occ["force"], occ["sous_groupe"], occ["rang"], force["rang_base"]
    places = _places(d, fid, sg)
    if mode == "en_plus":
        _ajuster(places, rang, 1, "rang")
    elif rang != base and _libres(d, fid, sg, rang) >= 1:
        pass  # une place libre l'attend déjà à son rang
    else:
        if _libres(d, fid, sg, base) < 1:
            raise ValueError(f"aucune place libre de {nom_rang(force, base)} ({force['nom']}, {sg or 'sans sous-groupe'})"
                             " : choisis « place en plus »")
        if rang != base:
            _plafond(places, rang)
            _ajuster(places, base, -1, "rang")
            _ajuster(places, rang, 1, "rang")
    oid = _nouvel_id(d)
    d["occupants"][oid] = occ
    return oid


def _occupant(d: dict, oid: str) -> dict:
    if oid not in d["occupants"]:
        raise ValueError(f"occupant : inconnu ({oid})")
    return d["occupants"][oid]


def retirer(d: dict, oid: str, place: str) -> None:
    """Retire un occupant. « liberer » : sa place reste (au rang de base si elle était plus haute) ;
    « supprimer » : la place disparaît avec lui."""
    _choix("place", place, PLACES)
    occ = _occupant(d, oid)
    force = d["forces"].get(occ["force"])
    if force is not None:
        places = _places(d, occ["force"], occ["sous_groupe"])
        if place == "supprimer":
            _ajuster(places, occ["rang"], -1, "rang")
        elif occ["rang"] > force["rang_base"] and places.get(str(occ["rang"]), 0) > 0:
            # sans place à son rang (occupant en trop), il part sans rien créer au rang de base
            _plafond(places, force["rang_base"])
            _ajuster(places, occ["rang"], -1, "rang")
            _ajuster(places, force["rang_base"], 1, "rang")
    del d["occupants"][oid]


def deplacer(d: dict, oid: str, rang: int, sous_groupe: str) -> None:
    """Déplace un occupant vers un autre rang ou sous-groupe : sa place le suit."""
    occ = _occupant(d, oid)
    nouveau = valider_occupant({**occ, "rang": rang, "sous_groupe": sous_groupe}, d["forces"])
    if (nouveau["rang"], nouveau["sous_groupe"]) == (occ["rang"], occ["sous_groupe"]):
        return
    ancien = _places(d, occ["force"], occ["sous_groupe"])
    # sans place à son rang (occupant en trop), il arrive en trop : le total ne gagne pas une place
    if ancien.get(str(occ["rang"]), 0) > 0:
        cible = _places(d, nouveau["force"], nouveau["sous_groupe"])
        _plafond(cible, nouveau["rang"])
        _ajuster(ancien, occ["rang"], -1, "rang")
        _ajuster(cible, nouveau["rang"], 1, "rang")
    d["occupants"][oid] = nouveau


def modifier_occupant(d: dict, oid: str, champs: dict) -> None:
    """Modifie les champs d'un occupant sans toucher aux places (force, sous_groupe et rang : deplacer)."""
    actuel = _occupant(d, oid)
    if not isinstance(champs, dict):
        raise ValueError("occupant : objet attendu")
    if set(POSITION) & set(champs):
        raise ValueError("force, sous_groupe, rang : utilise deplacer_occupant (modifier_occupant ne touche pas aux places)")
    nouveau = valider_occupant({**actuel, **champs}, d["forces"])
    verifier_note_libre(d, nouveau["note"], oid)
    d["occupants"][oid] = nouveau


def remplacer_occupant(d: dict, oid: str, doc: dict) -> None:
    """Écriture générique (PUT) d'un occupant existant : force, sous_groupe et rang ne peuvent pas changer
    (la place ne suivrait pas) ; les autres champs sont remplacés."""
    if oid not in d["occupants"]:
        raise ValueError("occupants : id inconnu — utilise POST /campagne/occupants (placer)")
    if not isinstance(doc, dict):
        raise ValueError("occupant : objet attendu")
    actuel = d["occupants"][oid]
    for k in POSITION:
        if k in doc and doc[k] != actuel[k]:
            raise ValueError(f"{k} : changement refusé — utilise deplacer (POST /campagne/occupants/{oid}/deplacer)")
    nouveau = valider_occupant({**doc, **{k: actuel[k] for k in POSITION}}, d["forces"])
    verifier_note_libre(d, nouveau["note"], oid)
    d["occupants"][oid] = nouveau


def modifier_places(d: dict, force_id: str, sous_groupe: str, rang: int, delta: int) -> None:
    """Ajoute delta (de -99 à 99) aux places d'une case ; un résultat inférieur à 0 est refusé."""
    if force_id not in d["forces"]:
        raise ValueError(f"force : force inconnue ({force_id})")
    force = d["forces"][force_id]
    sg = _sous_groupe_de("sous_groupe", force, sous_groupe)
    rang = _rang_de("rang", force, rang)
    delta = entier("delta", delta, -99, 99)
    actuel = force["places"].get(sg, {}).get(str(rang), 0)
    if not 0 <= actuel + delta <= EFFECTIF_MAX:
        raise ValueError(f"delta : le résultat ({actuel + delta}) doit rester de 0 à {EFFECTIF_MAX}")
    force["places"].setdefault(sg, {})[str(rang)] = actuel + delta


def cases(d: dict) -> list[dict]:
    """Toutes les cases (force, sous-groupe, rang) avec places, occupés et libres (négatif si trop plein)."""
    resultat = []
    for fid in sorted(d["forces"]):
        force = d["forces"][fid]
        for sg in force["sous_groupes"] or [""]:
            places = force["places"].get(sg, {})
            rangs = {int(r) for r in places} | {force["rang_base"]}
            rangs |= {o["rang"] for o in d["occupants"].values() if o["force"] == fid and o["sous_groupe"] == sg}
            for rang in sorted(rangs, reverse=True):
                n = places.get(str(rang), 0)
                occupes = _occupes(d, fid, sg, rang)
                resultat.append({"force": fid, "sous_groupe": sg, "rang": rang,
                                 "places": n, "occupes": occupes, "libres": n - occupes})
    return resultat
