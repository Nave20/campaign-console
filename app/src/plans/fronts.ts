// Plan Fronts ouvert : date en jeu, « Maintenant », frise d'avril 2019 à avril 2020, horloges et présages.
// Comportement repris de l'artefact « Rolling in the Deep » (renderNow, toggle, block).
import { defautApi, ErreurServeur, type Api } from "../api";
import { ajouterJours, borner, DATE_MAX, DATE_MIN, dateLongue, joursEntre, moisOuDate } from "../domaine/dates";
import { ACTES, aDeclencher, acteDe, enRetard, frontsTries, MOIS_FRISE, positionFrise, prochainPresage } from "../domaine/fronts";
import type { Magasin } from "../magasin";
import { cleFocus, esc, rendreFocus } from "../outils";
import type { Campagne, Front, GroupeFront, Presage, StatutFront } from "../types";
import "./fronts.css";

const GROUPES: GroupeFront[] = ["Urgent", "Stratégique", "De fond", "Joker"];
const STATUTS: Record<StatutFront, string> = { actif: "Actif", maitrise: "Sous contrôle", resolu: "Résolu", perdu: "Perdu" };
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
/** Nombre de présages en retard montrés dans « À déclencher maintenant ». */
const RETARDS_MONTRES = 5;

type Etat = "declenche" | "bloque" | "retard" | "avenir";

function etatPresage(f: Front, p: Presage, date: string): Etat {
  return p.fait ? "declenche" : p.bloque ? "bloque" : enRetard(f, p, date) ? "retard" : "avenir";
}

const MOTS_ETAT: Record<Etat, string> = { declenche: "déclenché", bloque: "bloqué", retard: "en retard", avenir: "à venir" };

/** Horloge à N segments, un par présage. */
function horloge(f: Front, date: string): string {
  const n = f.presages.length;
  if (!n) return "";
  const r = 11, c = 13;
  const parts = f.presages.map((p, i) => {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
    const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
    const grand = a1 - a0 > Math.PI ? 1 : 0;
    const d = n === 1 ? `M ${c} ${c - r} A ${r} ${r} 0 1 1 ${c - 0.01} ${c - r} Z` : `M ${c} ${c} L ${x0} ${y0} A ${r} ${r} 0 ${grand} 1 ${x1} ${y1} Z`;
    return `<path d="${d}" class="seg ${etatPresage(f, p, date)}"/>`;
  });
  return `<svg class="horloge" viewBox="0 0 26 26" aria-hidden="true">${parts.join("")}</svg>`;
}

export function ouvrirFronts(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  let choisi: string | null = null;
  let erreur = "";
  let vuVersion: number | null = null;
  let vuErreur: string | null = null;
  /** Présage qui vient d'être déclenché (`front:indice`) : son repère pulse une fois, puis la marque est levée. */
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
    zone.innerHTML = `<div class="fronts">${bandeau(c)}<div role="alert" class="erreur">${esc(erreur)}</div>${maintenant(c)}${frise(c)}</div>`;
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
      <span class="mono doux">Acte ${esc(a.numero)} · ${esc(a.titre)}</span></div>`;
  };

  const lienFront = (id: string, f: Front) => `<button type="button" class="lien" data-sel="${esc(id)}">${esc(f.code)} · ${esc(f.titre)}</button>`;

  const maintenant = (c: Campagne) => {
    const d = c.dernier;
    const retards = aDeclencher(c);
    const nx = prochainPresage(c);
    const frontDernier = d?.front ? c.fronts[d.front] : undefined;
    return `<div class="maintenant">
      <div><div class="etiquette">Dernier événement</div>${d
        ? `<div class="fort">${esc(d.texte)}</div><div class="doux">${frontDernier ? lienFront(d.front, frontDernier) + " · " : ""}${esc(dateLongue(d.date))}</div>`
        : `<div class="fort">Rien pour l'instant</div>`}</div>
      <div><div class="etiquette">À déclencher maintenant</div>${retards.length
        ? `<ul class="liste-retards">${retards.slice(0, RETARDS_MONTRES).map((x) => `<li><span class="marque-retard">⚠ en retard</span> ${lienFront(x.id, x.front)} : ${esc(x.presage.t)} <span class="doux">(prévu ${esc(moisOuDate(x.presage.prevu))})</span></li>`).join("")}</ul>${retards.length > RETARDS_MONTRES ? `<div class="doux">et ${retards.length - RETARDS_MONTRES} autre(s)</div>` : ""}`
        : `<div class="fort">Rien</div><div class="doux">Aucun présage en retard au ${esc(dateLongue(c.date_jeu))}.</div>`}</div>
      <div><div class="etiquette">Prochain présage si rien n'est fait</div>${nx
        ? `<div class="fort">${esc(nx.presage.t)}</div><div class="doux">${lienFront(nx.id, nx.front)} · le ${esc(moisOuDate(nx.presage.prevu))}, dans ${joursEntre(c.date_jeu, nx.presage.prevu)} jour(s)</div>`
        : `<div class="fort">Plus rien de prévu</div>`}</div></div>`;
  };

  const frise = (c: Campagne) => {
    const mois = Array.from({ length: MOIS_FRISE }, (_, i) => {
      const m0 = (3 + i) % 12, a = 2019 + Math.floor((3 + i) / 12);
      return `<span>${MOIS_COURTS[m0]} ${String(a).slice(2)}</span>`;
    }).join("");
    const actes = ACTES.slice(1).map((a) => `<span class="acte-repere" style="left:${positionFrise(a.debut)}%">Acte ${a.numero}</span>`).join("");
    const losanges = Object.values(c.decisions).map((d) => {
      const x = positionFrise(d.date);
      return x === null ? "" : `<span class="losange" style="left:${x}%" title="${esc(dateLongue(d.date) + " : " + d.titre)}" aria-label="Décision du ${esc(dateLongue(d.date))} : ${esc(d.titre)}">◆</span>`;
    }).join("");
    const jour = positionFrise(c.date_jeu);
    const tries = frontsTries(c);
    const groupes = GROUPES.map((g) => {
      const lignes = tries.filter(([, f]) => f.groupe === g);
      if (!lignes.length) return "";
      return `<div class="groupe">${esc(g)}</div>` + lignes.map(([id, f]) => ligneFront(c, id, f, jour)).join("");
    }).join("");
    return `<div class="frise">
      <div class="ligne-frise entete-frise"><div></div><div class="piste"><div class="mois">${mois}</div>${actes}</div></div>
      <div class="ligne-frise"><div class="doux">Décisions</div><div class="piste">${losanges}</div></div>
      ${groupes}</div>`;
  };

  const ligneFront = (c: Campagne, id: string, f: Front, jour: number | null) => {
    const n = f.presages.length, faits = f.presages.filter((p) => p.fait).length;
    const retard = f.presages.filter((p) => enRetard(f, p, c.date_jeu)).length;
    const reperes = f.presages.map((p, i) => {
      const x = positionFrise(p.prevu);
      if (x === null) return "";
      const e = etatPresage(f, p, c.date_jeu);
      const vient = p.fait && vientDeTomber === `${id}:${i}` ? " vient" : "";
      return `<button type="button" class="repere ${e}${p.fin ? " fin" : ""}${vient}" style="left:${x}%" data-sel="${esc(id)}"
        title="${esc(`Présage ${i + 1} (${moisOuDate(p.prevu)}) : ${p.t}`)}" aria-label="Présage ${i + 1}, ${MOTS_ETAT[e]} : ${esc(p.t)}">${i + 1}</button>`;
    }).join("");
    const ouvert = choisi === id;
    return `<div class="ligne-frise front${ouvert ? " choisi" : ""}">
      <div class="nom">${horloge(f, c.date_jeu)}<button type="button" class="lien" data-sel="${esc(id)}" aria-expanded="${ouvert}">${esc(f.code)} · ${esc(f.titre)}</button>
        <span class="mono doux">${faits}/${n}</span>${retard ? `<span class="marque-retard">${retard} en retard</span>` : ""}
        ${f.statut !== "actif" ? `<span class="statut">${esc(STATUTS[f.statut])}</span>` : ""}</div>
      <div class="piste">${jour !== null ? `<span class="aujourdhui" style="left:${jour}%" aria-hidden="true"></span>` : ""}${reperes}</div></div>
      ${ouvert ? detail(c, id, f) : ""}`;
  };

  const detail = (c: Campagne, id: string, f: Front) => {
    const suivant = f.presages.findIndex((p) => !p.fait && !p.bloque);
    const liste = (titre: string, items: string[]) => items.length ? `<div><h4>${titre}</h4><ul>${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : "";
    return `<div class="detail panneau">
      <label>Statut <select data-statut="${esc(id)}">${Object.entries(STATUTS).map(([k, v]) => `<option value="${k}"${f.statut === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      ${f.resume ? `<p>${esc(f.resume)}</p>` : ""}
      <h4>Présages</h4><ol class="presages">${f.presages.map((p, i) => {
        const e = etatPresage(f, p, c.date_jeu);
        return `<li class="${e}"><span class="mot-etat">${MOTS_ETAT[e]}</span> ${esc(p.t)} <span class="doux">(${esc(moisOuDate(p.prevu))})</span>
          <button type="button" class="petit" data-declencher="${i}" data-front="${esc(id)}">${p.fait ? "Annuler" : "Déclencher"}</button>
          <button type="button" class="petit" data-bloquer="${i}" data-front="${esc(id)}">${p.bloque ? "Débloquer" : "Bloquer"}</button></li>`;
      }).join("")}</ol>
      ${suivant >= 0 ? `<p class="si-rien"><b>Si rien n'est fait :</b> présage ${suivant + 1}, ${esc(f.presages[suivant].t)}</p>` : ""}
      <div class="colonnes">${liste("Missions", f.missions)}${liste("Voies", f.voies)}${f.echec ? `<div><h4>Échec</h4><p>${esc(f.echec)}</p></div>` : ""}</div></div>`;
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

  const changerDate = async (d: string) => {
    if (!d) return;
    erreur = "";
    try {
      m.appliquer(await api.ecrireEtat({ date_jeu: borner(d) }));
    } catch (e) {
      montrerErreur(e);
    }
  };

  const surClic = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b || !zone.contains(b)) return;
    const c = m.campagne;
    if (!c) return;
    if (b.dataset.jours) return void changerDate(ajouterJours(c.date_jeu, Number(b.dataset.jours)));
    if (b.dataset.sel) {
      choisi = choisi === b.dataset.sel ? null : b.dataset.sel;
      return rendre();
    }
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
