// Plan Fronts ouvert : date en jeu, réglages de chauffe, fronts à traiter, tous les fronts en jauges de chaleur
// avec la frise des 14 derniers jours, et la fiche du front choisi.
import { defautApi, ErreurServeur, type Api } from "../api";
import { ajouterJours, borner, DATE_MAX, DATE_MIN, dateLongue, joursEntre, moisOuDate } from "../domaine/dates";
import {
  acteDe, aTraiter, chaleurDe, frontsTries, interventions, JOURS_FRISE, LIBELLES, marquesFrise, MOTS_PALIER, palier,
  presageEnAttente, reglagesDe, type MarqueFrise,
} from "../domaine/fronts";
import type { Magasin } from "../magasin";
import { cleFocus, esc, rendreFocus } from "../outils";
import type { Campagne, Front, GroupeFront, Presage, ReglagesChauffe, StatutFront, Vitesse } from "../types";
import "./fronts.css";

const GROUPES: GroupeFront[] = ["Urgent", "Stratégique", "De fond", "Joker"];
const STATUTS: Record<StatutFront, string> = { actif: "Actif", maitrise: "Sous contrôle", resolu: "Résolu", perdu: "Perdu" };
const VITESSES: Record<Vitesse, string> = { arret: "À l'arrêt", lente: "Lente", normale: "Normale", rapide: "Rapide" };
const REGLAGES: Array<[keyof ReglagesChauffe, string]> = [
  ["jours_plein", "De froid à plein, en jours (vitesse normale)"],
  ["baisse_decision", "Baisse d'une décision"],
  ["baisse_presage", "Baisse d'un présage déclenché"],
  ["pas", "Pas des boutons Chauffer et Baisser"],
];
/** Le serveur refuse 0 pour la durée et le pas. */
const MIN_REGLAGE: Record<keyof ReglagesChauffe, number> = { jours_plein: 1, baisse_decision: 0, baisse_presage: 0, pas: 1 };
/** Interventions montrées dans la fiche. */
const INTERVENTIONS_MONTREES = 5;

type Etat = "declenche" | "bloque" | "attente" | "avenir";
const MOTS_ETAT: Record<Etat, string> = { declenche: "déclenché", bloque: "bloqué", attente: "en attente", avenir: "à venir" };

function etatPresage(p: Presage, i: number, attente: number | undefined): Etat {
  return p.fait ? "declenche" : p.bloque ? "bloque" : i === attente ? "attente" : "avenir";
}

/** Jauge de chaleur : barre et mot du palier, annoncée comme un compteur. */
function jauge(f: Front, h: number): string {
  const n = palier(h), entier = Math.floor(h), mot = MOTS_PALIER[n];
  return `<div class="jauge n-${n}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${entier}" aria-label="Chaleur de ${esc(f.code)} : ${mot}, ${entier} %">
    <div class="barre"><i style="width:${Math.max(0, Math.min(100, h))}%"></i></div>
    <span class="mot">${mot}${f.statut === "maitrise" ? ` <span class="a-la-main">figée</span>` : f.vitesse === "arret" ? ` <span class="a-la-main">à la main</span>` : ""}</span></div>`;
}

const FORMES: Record<MarqueFrise["type"], string> = { decision: "◆", declenche: "", bloque: "" };

export function ouvrirFronts(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  let choisi: string | null = null;
  let reglagesOuverts = false;
  let erreur = "";
  let vuVersion: number | null = null;
  let vuErreur: string | null = null;
  /** Présage qui vient d'être déclenché (`front:indice`) : sa marque pulse une fois, puis la marque est levée. */
  let vientDeTomber: string | null = null;

  const rendre = () => {
    const c = m.campagne;
    vuVersion = c?.version ?? null;
    vuErreur = m.erreur;
    if (!c) {
      zone.innerHTML = `<p class="doux">${esc(m.erreur ?? "En attente du serveur")}</p>`;
      return;
    }
    if (choisi && !c.fronts[choisi]) choisi = null;
    const defile = zone.scrollTop;
    const focus = cleFocus(zone);
    zone.innerHTML = `<div class="fronts">${bandeau(c)}${reglagesOuverts ? reglages(c) : ""}<div role="alert" class="erreur">${esc(erreur)}</div>${dernier(c)}${traiter(c)}${tous(c)}</div>`;
    rendreFocus(zone, focus);
    zone.scrollTop = defile;
  };

  /** Notification du magasin : rien à refaire si la campagne n'a pas changé (une unité ou la carte a bougé). */
  const surMagasin = () => {
    if ((m.campagne?.version ?? null) !== vuVersion || m.erreur !== vuErreur) rendre();
  };

  const bandeau = (c: Campagne) => {
    const a = acteDe(c.date_jeu);
    return `<div class="bandeau-date">
      <button type="button" data-jours="-1">−1 jour</button>
      <button type="button" data-jours="1">+1 jour</button>
      <button type="button" data-jours="7">+1 semaine</button>
      <input type="date" data-date-jeu aria-label="Date en jeu (Entrée pour valider)" value="${esc(c.date_jeu)}" min="${DATE_MIN}" max="${DATE_MAX}">
      <span class="date-longue">${esc(dateLongue(c.date_jeu))}</span>
      <span class="mono doux">Acte ${esc(a.numero)} · ${esc(a.titre)}</span>
      <button type="button" class="roue" data-reglages aria-expanded="${reglagesOuverts}">⚙ Réglages de chauffe</button></div>`;
  };

  const reglages = (c: Campagne) => `<div class="reglages-chauffe">${REGLAGES.map(([cle, libelle]) =>
    `<label>${libelle} <input type="number" min="${MIN_REGLAGE[cle]}" step="1" data-reglage="${cle}" value="${esc(reglagesDe(c)[cle])}"></label>`).join("")}
    <button type="button" data-enregistrer-reglages>Enregistrer</button></div>`;

  const lienFront = (id: string, f: Front, ou: string) =>
    `<button type="button" class="lien" data-sel="${esc(id)}" data-ou="${ou}">${esc(f.code)} · ${esc(f.titre)}</button>`;

  const dernier = (c: Campagne) => {
    const d = c.dernier;
    const f = d?.front ? c.fronts[d.front] : undefined;
    return `<div class="dernier doux">Dernier événement : ${d
      ? `<span class="texte">${esc(d.texte)}</span>${f ? " · " + lienFront(d.front, f, "dernier") : ""} · ${esc(dateLongue(d.date))}`
      : "rien pour l'instant"}</div>`;
  };

  const derniereIntervention = (c: Campagne, id: string) => {
    const x = interventions(c, id)[0];
    return x ? `Dernière intervention : ${esc(x.texte)} (${esc(dateLongue(x.date))})` : "Aucune intervention";
  };

  const boutonsChaleur = (id: string, f: Front, ou: string) =>
    `<button type="button" class="petit" data-chauffer="${esc(id)}" data-ou="${ou}" aria-label="Chauffer ${esc(f.code)}">Chauffer</button>
     <button type="button" class="petit" data-baisser="${esc(id)}" data-ou="${ou}" aria-label="Baisser ${esc(f.code)}">Baisser</button>`;

  const traiter = (c: Campagne) => {
    const liste = aTraiter(c);
    const blocs = liste.map(({ id, front: f, chaleur }) => {
      const a = presageEnAttente(f);
      return `<div class="bloc-traiter n-${palier(chaleur)}">
        <div>${lienFront(id, f, "traiter")}<div class="doux mono">${esc(f.groupe)}</div></div>
        ${jauge(f, chaleur)}
        <div><div>${a ? `<span class="doux">Présage en attente :</span> ${esc(a.presage.t)}` : `<span class="doux">Plus de présage en attente</span>`}</div>
          <div class="doux intervention">${derniereIntervention(c, id)}</div></div>
        <div class="actions">${a ? `<button type="button" class="petit" data-declencher="${a.index}" data-front="${esc(id)}" data-ou="traiter" aria-label="Déclencher ${esc(f.code)}">Déclencher</button>` : ""}
          ${boutonsChaleur(id, f, "traiter")}</div></div>`;
    }).join("");
    return `<section class="a-traiter"><div class="etiquette">À traiter · brûlant ou plein</div>${blocs || `<p class="doux">Rien ne brûle.</p>`}</section>`;
  };

  const tous = (c: Campagne) => {
    const debut = ajouterJours(c.date_jeu, -(JOURS_FRISE - 1));
    const tries = frontsTries(c);
    const groupes = GROUPES.map((g) => {
      const lignes = tries.filter(([, f]) => f.groupe === g);
      if (!lignes.length) return "";
      return `<div class="groupe">${esc(g)}</div>` + lignes.map(([id, f]) => ligneFront(c, id, f, debut)).join("");
    }).join("");
    return `<section class="tous"><div class="etiquette">Tous les fronts</div>
      <div class="ligne-front entete-frise"><div>Front</div><div>Chaleur</div><div>Présage en attente</div>
        <div class="piste"><span class="jour premier">${esc(dateLongue(debut))}</span><span class="jour libelle-auj">auj.</span></div></div>
      ${groupes}
      <div class="legende doux"><span><span class="m decision">◆</span> décision du Conseil (le chiffre : plusieurs le même jour)</span>
        <span><span class="m declenche"></span> présage déclenché</span><span><span class="m bloque"></span> présage bloqué</span></div></section>`;
  };

  /** `partage` : une décision et un présage tombent le même jour, la décision monte d'un cran. */
  const marque = (id: string, f: Front, x: MarqueFrise, debut: string, partage: boolean) => {
    const date = dateLongue(ajouterJours(debut, x.jour));
    const nature = x.type === "decision" && x.titres.length > 1 ? "Décisions" : LIBELLES[x.type];
    const texte = `${date} · ${nature} : ${x.titres.join(" ; ")}`;
    let classes = `marque m ${x.type}`;
    if (partage && x.type === "decision") classes += " partage";
    if (x.type === "declenche" && vientDeTomber?.startsWith(`${id}:`)) {
      const p = f.presages[Number(vientDeTomber.slice(id.length + 1))];
      if (p?.fait && p.date && joursEntre(debut, p.date) === x.jour) classes += " vient";
    }
    return `<span class="${classes}" role="img" style="left:${((x.jour + 0.5) / JOURS_FRISE) * 100}%" title="${esc(texte)}" aria-label="${esc(texte)}">${FORMES[x.type]}${x.titres.length > 1 ? `<sup>${x.titres.length}</sup>` : ""}</span>`;
  };

  const ligneFront = (c: Campagne, id: string, f: Front, debut: string) => {
    const h = chaleurDe(c, id);
    const a = presageEnAttente(f);
    const ouvert = choisi === id;
    const liste = marquesFrise(c, id);
    const joursPresage = new Set(liste.filter((x) => x.type !== "decision").map((x) => x.jour));
    const marques = liste.map((x) => marque(id, f, x, debut, joursPresage.has(x.jour))).join("");
    return `<div class="ligne-front${h !== null ? ` n-${palier(h)}` : " sans-jauge"}${ouvert ? " choisi" : ""}" data-ligne="${esc(id)}">
      <div class="nom"><button type="button" class="lien" data-sel="${esc(id)}" data-ou="ligne" aria-expanded="${ouvert}"><b>${esc(f.code)}</b> ${esc(f.titre)}</button></div>
      ${h !== null ? jauge(f, h) : `<div><span class="statut">${esc(STATUTS[f.statut])}</span></div>`}
      <div class="suite doux">${a ? esc(a.presage.t) : "Plus de présage en attente"}</div>
      <div class="piste">${marques}<span class="auj" aria-hidden="true"></span></div></div>
      ${ouvert ? fiche(c, id, f, h) : ""}`;
  };

  const fiche = (c: Campagne, id: string, f: Front, h: number | null) => {
    const attente = presageEnAttente(f)?.index;
    const liste = (titre: string, items: string[]) => items.length ? `<div><h4>${titre}</h4><ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : "";
    const recentes = interventions(c, id).slice(0, INTERVENTIONS_MONTREES);
    const chaleur = h === null ? "" : `<div class="reglage-chaleur">
        <input type="range" min="0" max="100" step="1" value="${Math.floor(h)}" data-curseur="${esc(id)}" aria-label="Chaleur de ${esc(f.code)}">
        <div class="boutons">${boutonsChaleur(id, f, "fiche")}
          <select data-vitesse="${esc(id)}" aria-label="Vitesse de chauffe de ${esc(f.code)}">${Object.entries(VITESSES).map(([k, v]) => `<option value="${k}"${f.vitesse === k ? " selected" : ""}>${v}</option>`).join("")}</select></div></div>`;
    return `<div class="fiche-front panneau${h !== null ? ` n-${palier(h)}` : ""}">
      <div>
        <label>Statut <select data-statut="${esc(id)}">${Object.entries(STATUTS).map(([k, v]) => `<option value="${k}"${f.statut === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
        ${chaleur}
        <h4>Présages</h4><ol class="presages">${f.presages.map((p, i) => {
          const e = etatPresage(p, i, attente);
          const nom = (verbe: string) => `aria-label="${verbe} ${esc(f.code)} : ${esc(p.t)}"`;
          return `<li class="${e}"><span class="mot-etat">${MOTS_ETAT[e]}</span> ${esc(p.t)}${p.prevu ? ` <span class="doux">(repère d'origine : ${esc(moisOuDate(p.prevu))})</span>` : ""}
            <button type="button" class="petit" data-declencher="${i}" data-front="${esc(id)}" data-ou="fiche" ${nom(p.fait ? "Annuler" : "Déclencher")}>${p.fait ? "Annuler" : "Déclencher"}</button>
            <button type="button" class="petit" data-bloquer="${i}" data-front="${esc(id)}" data-ou="fiche" ${nom(p.bloque ? "Débloquer" : "Bloquer")}>${p.bloque ? "Débloquer" : "Bloquer"}</button></li>`;
        }).join("")}</ol>
      </div>
      <div>
        <h4>Dernières interventions</h4>${recentes.length
          ? `<ul class="interventions">${recentes.map((x) => `<li><span class="doux mono">${esc(dateLongue(x.date))}</span> ${esc(x.texte)}</li>`).join("")}</ul>`
          : `<p class="doux">Aucune intervention</p>`}
        ${f.resume ? `<p>${esc(f.resume)}</p>` : ""}
        <div class="colonnes">${liste("Missions", f.missions)}${liste("Voies", f.voies)}${f.echec ? `<div><h4>Échec</h4><p>${esc(f.echec)}</p></div>` : ""}</div>
      </div></div>`;
  };

  const montrerErreur = (e: unknown) => {
    erreur = e instanceof ErreurServeur ? e.message : String(e);
    rendre();
  };

  /** Écrit le front, puis le dernier événement. Part toujours de la copie la plus récente du magasin. */
  const ecrireFront = async (id: string, modifier: (f: Front) => string | null) => {
    const c = m.campagne;
    if (!c?.fronts[id]) return;
    const f: Front = structuredClone(c.fronts[id]);
    const texte = modifier(f);
    if (texte === null) return;
    erreur = "";
    try {
      m.appliquer(await api.ecrireDocument("fronts", id, f));
      m.appliquer(await api.ecrireEtat({ dernier: { front: id, texte, date: c.date_jeu } }));
      rendre();
      vientDeTomber = null; // les rendus de l'écriture ont porté la marque ; le dernier la laisse jouer jusqu'au bout
    } catch (e) {
      vientDeTomber = null;
      montrerErreur(e);
    }
  };

  /** Chaleur et réglages : le serveur renvoie la campagne entière ; pas de « dernier événement ». */
  const ecrireChaleur = async (ecrire: () => Promise<Campagne>) => {
    erreur = "";
    try {
      m.appliquer(await ecrire());
      rendre();
    } catch (e) {
      montrerErreur(e);
    }
  };

  const changerDate = async (d: string) => {
    if (!d) return;
    erreur = "";
    try {
      m.appliquer(await api.ecrireEtat({ date_jeu: borner(d) }));
    } catch (e) {
      montrerErreur(e);
    }
  };

  const enregistrerReglages = () => {
    const champs = {} as ReglagesChauffe;
    for (const [cle, libelle] of REGLAGES) {
      const texte = zone.querySelector<HTMLInputElement>(`[data-reglage="${cle}"]`)?.value.trim() ?? "";
      const n = Number(texte);
      // Number("") vaut 0 : un champ vidé couperait la baisse sans le dire.
      if (!texte || !Number.isFinite(n)) {
        erreur = `${libelle} : indique un nombre.`;
        return rendre();
      }
      champs[cle] = n;
    }
    return void ecrireChaleur(() => api.reglerChauffe(champs));
  };

  const surClic = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b || !zone.contains(b)) return;
    const c = m.campagne;
    if (!c) return;
    if (b.dataset.jours) return void changerDate(ajouterJours(c.date_jeu, Number(b.dataset.jours)));
    if (b.dataset.reglages !== undefined) {
      reglagesOuverts = !reglagesOuverts;
      return rendre();
    }
    if (b.dataset.enregistrerReglages !== undefined) return enregistrerReglages();
    if (b.dataset.sel) {
      choisi = choisi === b.dataset.sel ? null : b.dataset.sel;
      return rendre();
    }
    const pas = reglagesDe(c).pas;
    if (b.dataset.chauffer) return void ecrireChaleur(() => api.reglerChaleur(b.dataset.chauffer!, { delta: pas }));
    if (b.dataset.baisser) return void ecrireChaleur(() => api.reglerChaleur(b.dataset.baisser!, { delta: -pas }));
    const id = b.dataset.front;
    if (!id) return;
    if (b.dataset.declencher !== undefined) {
      const i = Number(b.dataset.declencher);
      return void ecrireFront(id, (f) => {
        const p = f.presages[i];
        if (p.bloque) {
          erreur = "Ce présage est bloqué : débloque-le d'abord.";
          rendre();
          return null;
        }
        p.fait = !p.fait;
        p.date = p.fait ? c.date_jeu : "";
        vientDeTomber = p.fait ? `${id}:${i}` : null;
        return `${p.fait ? "Présage déclenché" : "Présage annulé"} : ${p.t}`;
      });
    }
    if (b.dataset.bloquer !== undefined) {
      const i = Number(b.dataset.bloquer);
      return void ecrireFront(id, (f) => {
        const p = f.presages[i];
        p.bloque = !p.bloque;
        p.fait = false;
        p.date = p.bloque ? c.date_jeu : "";
        return `${p.bloque ? "Présage bloqué par les PJ" : "Présage débloqué"} : ${p.t}`;
      });
    }
  };

  const surChangement = (e: Event) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLSelectElement && el.dataset.statut) {
      const statut = el.value as StatutFront;
      return void ecrireFront(el.dataset.statut, (f) => {
        f.statut = statut;
        return `Statut : ${STATUTS[statut]}`;
      });
    }
    if (el instanceof HTMLSelectElement && el.dataset.vitesse) {
      const vitesse = el.value as Vitesse;
      return void ecrireChaleur(() => api.reglerChaleur(el.dataset.vitesse!, { vitesse }));
    }
    if (el instanceof HTMLInputElement && el.dataset.curseur) {
      const valeur = Number(el.value);
      return void ecrireChaleur(() => api.reglerChaleur(el.dataset.curseur!, { valeur }));
    }
  };

  /** La date précise ne s'écrit qu'à la validation (Entrée ou sortie du champ) : le navigateur envoie
   *  « change » à chaque segment tapé, ce qui écrirait des dates intermédiaires. */
  const validerDate = (el: EventTarget | null) => {
    if (el instanceof HTMLInputElement && el.type === "date" && el.value && el.value !== m.campagne?.date_jeu) void changerDate(el.value);
  };
  const surTouche = (e: KeyboardEvent) => {
    if (e.key === "Enter") validerDate(e.target);
  };
  const surSortie = (e: FocusEvent) => validerDate(e.target);

  zone.addEventListener("click", surClic);
  zone.addEventListener("change", surChangement);
  zone.addEventListener("keydown", surTouche);
  zone.addEventListener("focusout", surSortie);
  const fin = m.abonner(surMagasin);
  rendre();
  return () => {
    fin();
    zone.removeEventListener("click", surClic);
    zone.removeEventListener("change", surChangement);
    zone.removeEventListener("keydown", surTouche);
    zone.removeEventListener("focusout", surSortie);
    zone.replaceChildren();
  };
}
