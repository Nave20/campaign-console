// Plan Vault ouvert : recherche dans la vault Obsidian, liste des résultats à gauche, note à droite
// (portrait, fiche de PNJ, texte rendu). Tout texte venu d'une note est échappé ; le corps passe par rendreMarkdown.
import { convertFileSrc, invoke, type InvokeArgs } from "@tauri-apps/api/core";
import { construireFiche, type Ligne } from "../domaine/fiche";
import type { Magasin } from "../magasin";
import { esc } from "../outils";
import { rendreMarkdown } from "../outils/markdown";
import type { NoteComplete, Resultat } from "../types";
import "./vault.css";

export type Appel = (cmd: string, args?: object) => Promise<unknown>;

export interface OutilsVault {
  /** Copie l'image d'adresse `src` dans le presse-papiers (PNG). */
  copier?: (src: string) => Promise<void>;
}

const appelTauri: Appel = (cmd, args) => invoke(cmd, args as InvokeArgs);

/** Délai de la recherche pendant la frappe. */
const DELAI = 150;
/** Au-delà, les points deviennent illisibles : seul le chiffre reste. */
const POINTS_MAX = 10;

/** Message d'une erreur : Tauri rejette avec une simple chaîne. */
function message(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}

const normaliser = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

/** Copie par défaut : image → canvas → PNG → presse-papiers. */
async function copierImage(src: string): Promise<void> {
  if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
    throw new Error("le presse-papiers n'accepte pas les images ici");
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode().catch(() => { throw new Error("l'image n'a pas pu être lue"); });
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("le dessin de l'image est impossible");
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("la conversion en PNG a échoué");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

/** Valeur d'une ligne de fiche : points ●○ et chiffre quand il y a un maximum, sinon le texte. */
function valeurLigne(l: Ligne): string {
  if (typeof l.valeur !== "number" || l.max === undefined) return esc(l.valeur);
  const max = Number.isFinite(l.max) ? Math.floor(l.max) : 0;
  const n = Number.isFinite(l.valeur) ? Math.floor(l.valeur) : 0;
  const chiffre = `<span class="chiffre">${esc(l.valeur)}</span>`;
  if (max < 1 || max > POINTS_MAX) return `${chiffre}${max >= 1 ? `<span class="doux"> / ${esc(max)}</span>` : ""}`;
  const plein = Math.min(Math.max(n, 0), max);
  return `<span class="points" aria-hidden="true">${"●".repeat(plein)}${"○".repeat(max - plein)}</span> ${chiffre}`;
}

const lignes = (ls: Ligne[]) =>
  `<dl>${ls.map((l) => `<div class="ligne-fiche"><dt>${esc(l.nom)}</dt><dd>${valeurLigne(l)}</dd></div>`).join("")}</dl>`;

export function ouvrirVault(zone: HTMLElement, m: Magasin, appel: Appel = appelTauri, outils: OutilsVault = {}): () => void {
  const copier = outils.copier ?? copierImage;
  let resultats: Resultat[] = [];
  let choisi = -1;
  let ouverte: NoteComplete | null = null;
  let minuterie: ReturnType<typeof setTimeout> | null = null;
  let numRecherche = 0;
  let numNote = 0;
  let fini = false;

  zone.innerHTML = `<div class="vault">
    <div class="barre-vault">
      <input id="recherche-vault" type="search" autocomplete="off" spellcheck="false"
        placeholder="Chercher une note (↑ ↓ pour choisir, Entrée pour ouvrir)" aria-label="Chercher dans la vault"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="resultats-vault">
      <button type="button" class="relire">Relire la vault</button>
    </div>
    <div role="status" aria-live="polite" class="message-vault"></div>
    <div class="corps-vault">
      <ul id="resultats-vault" class="resultats-vault" role="listbox" aria-label="Résultats de la recherche"></ul>
      <article class="note-vault" aria-label="Note ouverte"><p class="doux">Choisis une note dans la liste.</p></article>
    </div>
  </div>`;

  const q = <T extends Element>(s: string) => zone.querySelector<T>(s)!;
  const champ = q<HTMLInputElement>("#recherche-vault");
  const relire = q<HTMLButtonElement>(".relire");
  const statut = q<HTMLElement>("[role=status]");
  const liste = q<HTMLElement>(".resultats-vault");
  const panneauNote = q<HTMLElement>(".note-vault");

  const dire = (t: string) => { if (!fini) statut.textContent = t; };

  const rendreResultats = () => {
    champ.setAttribute("aria-expanded", String(resultats.length > 0));
    liste.innerHTML = resultats.map((r, i) => `<li role="option" id="resultat-vault-${i}" data-i="${i}" aria-selected="${i === choisi}"
        class="${i === choisi ? "choisi" : ""}${ouverte?.chemin === r.chemin ? " ouverte" : ""}"${ouverte?.chemin === r.chemin ? ` aria-current="true"` : ""}>
        <span class="titre-res">${esc(r.titre)}</span>${ouverte?.chemin === r.chemin ? `<span class="marque-ouverte doux">• ouverte</span>` : ""}${r.prioritaire ? `<span class="puce campagne">★ campagne</span>` : ""}
        ${r.sous_titre ? `<span class="sous-titre doux">${esc(r.sous_titre)}</span>` : ""}</li>`).join("")
      || `<li class="doux vide" role="presentation">Aucune note trouvée.</li>`;
    if (choisi >= 0) {
      champ.setAttribute("aria-activedescendant", `resultat-vault-${choisi}`);
      liste.querySelector<HTMLElement>(`[data-i="${choisi}"]`)?.scrollIntoView?.({ block: "nearest" });
    } else {
      champ.removeAttribute("aria-activedescendant");
    }
  };

  /** Recherche partie et pas encore revenue (la dernière lancée). */
  let enVol: Promise<Resultat[] | null> | null = null;

  const chercher = (requete: string): Promise<Resultat[] | null> => {
    const p = lancerRecherche(requete);
    enVol = p;
    void p.finally(() => { if (enVol === p) enVol = null; });
    return p;
  };

  /** Vrai si la liste affichée ne correspond pas encore à la frappe (délai en cours ou réponse attendue). */
  const perimee = () => minuterie !== null || enVol !== null;

  /** Résultats de la frappe en cours : lance tout de suite la recherche en attente, ou attend celle en vol. */
  const resultatsAJour = (): Promise<Resultat[] | null> => {
    if (minuterie !== null) {
      clearTimeout(minuterie);
      minuterie = null;
      return chercher(champ.value.trim());
    }
    return enVol ?? Promise.resolve(resultats);
  };

  const lancerRecherche = async (requete: string): Promise<Resultat[] | null> => {
    const n = ++numRecherche;
    try {
      const r = (await appel("vault_chercher", { requete })) as Resultat[];
      if (fini || n !== numRecherche) return null;
      resultats = r;
      choisi = -1;
      rendreResultats();
      return r;
    } catch (e) {
      if (!fini && n === numRecherche) dire(`Recherche impossible : ${message(e)}`);
      return null;
    }
  };

  const rendreNote = (nc: NoteComplete) => {
    const { note, portrait } = nc;
    const fiche = construireFiche(Object.fromEntries(note.proprietes));
    const src = portrait ? convertFileSrc(portrait) : null;
    const blocs = [...fiche.blocs, ...(fiche.autres.length ? [{ titre: "Autres", lignes: fiche.autres }] : [])];
    panneauNote.innerHTML = `<header class="tete-note">
        <div class="portrait">${src
          ? `<img src="${esc(src)}" alt="Portrait de ${esc(note.titre)}">
             <div class="actions"><button type="button" class="montrer">Montrer dans Foundry</button>
               <button type="button" class="copier">Copier</button></div>`
          : `<p class="sans-portrait doux">Pas de portrait</p>`}</div>
        <div class="identite"><h3>${esc(note.titre)}</h3>
          ${fiche.entete.length ? lignes(fiche.entete) : ""}
          ${note.yaml_illisible ? `<p class="yaml-illisible">⚠ Propriétés illisibles : l'en-tête de la note n'a pas pu être lu.</p>` : ""}</div>
      </header>
      ${blocs.length ? `<div class="fiche">${blocs.map((b) => `<section class="bloc-fiche"><h4>${esc(b.titre)}</h4>${lignes(b.lignes)}</section>`).join("")}</div>` : ""}
      <div class="texte-note">${rendreMarkdown(note.corps) || `<p class="doux">Note sans texte.</p>`}</div>`;
    panneauNote.dataset.source = src ?? "";
    panneauNote.scrollTop = 0;
  };

  const ouvrirNote = async (chemin: string) => {
    const n = ++numNote;
    dire("");
    try {
      const nc = (await appel("vault_note", { chemin })) as NoteComplete;
      if (fini || n !== numNote) return;
      ouverte = nc;
      rendreNote(nc);
      rendreResultats();
    } catch (e) {
      if (!fini && n === numNote) dire(`Note illisible : ${message(e)}`);
    }
  };

  const suivreLien = async (titre: string) => {
    if (minuterie !== null) clearTimeout(minuterie);
    minuterie = null;
    champ.value = titre;
    const r = await chercher(titre);
    if (!r) return;
    const cible = normaliser(titre);
    const exact = r.find((x) => normaliser(x.titre) === cible);
    if (exact) await ouvrirNote(exact.chemin);
    else dire(`Aucune note nommée « ${titre} » dans la vault.`);
  };

  const relireVault = async () => {
    relire.disabled = true;
    relire.setAttribute("aria-busy", "true");
    dire("Lecture de la vault…");
    try {
      const { notes } = (await appel("vault_rafraichir")) as { notes: number };
      if (fini) return;
      m.appliquerNotesVault(notes);
      dire(`${notes} note${notes > 1 ? "s" : ""} dans la vault.`);
      await chercher(champ.value.trim());
    } catch (e) {
      dire(`Lecture de la vault impossible : ${message(e)}`);
    } finally {
      if (!fini) {
        relire.disabled = false;
        relire.removeAttribute("aria-busy");
      }
    }
  };

  const occupe = async (b: HTMLButtonElement, action: () => Promise<void>, succes: string, echec: string) => {
    b.disabled = true;
    b.setAttribute("aria-busy", "true");
    dire("");
    try {
      await action();
      dire(succes);
    } catch (e) {
      dire(`${echec}${message(e)}`);
    } finally {
      b.disabled = false;
      b.removeAttribute("aria-busy");
    }
  };

  const surFrappe = () => {
    if (minuterie !== null) clearTimeout(minuterie);
    minuterie = setTimeout(() => {
      minuterie = null;
      void chercher(champ.value.trim());
    }, DELAI);
  };

  const surTouche = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      // Liste périmée : on n'y choisit rien ; la recherche en attente part sans attendre le délai.
      if (perimee()) return void resultatsAJour();
      if (!resultats.length) return;
      const pas = e.key === "ArrowDown" ? 1 : -1;
      choisi = choisi < 0 ? (pas > 0 ? 0 : resultats.length - 1) : (choisi + pas + resultats.length) % resultats.length;
      rendreResultats();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (perimee()) {
        // Entrée avant la réponse : on ouvre le premier résultat de la frappe en cours, pas celui de l'ancienne liste.
        void resultatsAJour().then((r) => { if (r?.[0] && !fini) void ouvrirNote(r[0].chemin); });
        return;
      }
      const r = resultats[choisi >= 0 ? choisi : 0];
      if (r) void ouvrirNote(r.chemin);
    }
  };

  const surClic = (e: MouseEvent) => {
    const cible = e.target as HTMLElement;
    const option = cible.closest<HTMLElement>("[role=option]");
    if (option && liste.contains(option)) {
      choisi = Number(option.dataset.i);
      const r = resultats[choisi];
      if (r) void ouvrirNote(r.chemin);
      return;
    }
    const b = cible.closest<HTMLButtonElement>("button");
    if (!b || !zone.contains(b)) return;
    if (b === relire) return void relireVault();
    if (b.classList.contains("lien-note")) {
      const titre = b.dataset.note;
      if (titre) void suivreLien(titre);
      return;
    }
    const note = ouverte;
    const src = panneauNote.dataset.source;
    if (!note || !src) return;
    if (b.classList.contains("montrer")) {
      void occupe(b, async () => { await appel("vault_montrer", { chemin: note.chemin }); },
        "Portrait montré dans Foundry.", "Impossible de montrer le portrait : ");
    } else if (b.classList.contains("copier")) {
      void occupe(b, () => copier(src), "Portrait copié", "Copie impossible : ");
    }
  };

  champ.addEventListener("input", surFrappe);
  champ.addEventListener("keydown", surTouche);
  zone.addEventListener("click", surClic);
  void relireVault();

  return () => {
    fini = true;
    if (minuterie !== null) clearTimeout(minuterie);
    zone.removeEventListener("click", surClic);
    zone.replaceChildren();
  };
}
