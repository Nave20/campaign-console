// Coffre du Conseil : mise en forme et calculs d'affichage (aucun accès au serveur, aucun HTML).
import type { AvanceCoffre, Coffre, MouvementCoffre, PaiementCoffre, Teinte } from "../types";
import { dateLongue, joursEntre, pluriel } from "./dates";

const ESPACE = " ";

/** 123456 -> « 123 456 » (espace insécable). */
export function nombre(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ESPACE);
}

export interface ColonneTeinte {
  famille: string;
  coefMin: number;
  coefMax: number;
  unites: number;
  valeur: number;
  teintes: [string, Teinte][];
}

/** Une colonne par famille, dans l'ordre de `c.familles` (même vide) ; teintes par quantité décroissante, puis par nom. */
export function colonnesTeintes(c: Coffre): ColonneTeinte[] {
  return c.familles.map((famille) => {
    const teintes = Object.entries(c.teintes)
      .filter(([, t]) => t.famille === famille)
      .sort((a, b) => b[1].quantite - a[1].quantite || a[1].nom.localeCompare(b[1].nom, "fr"));
    const coefs = teintes.map(([, t]) => t.coef);
    return {
      famille,
      coefMin: coefs.length ? Math.min(...coefs) : 0,
      coefMax: coefs.length ? Math.max(...coefs) : 0,
      unites: teintes.reduce((s, [, t]) => s + t.quantite, 0),
      valeur: teintes.reduce((s, [, t]) => s + t.quantite * t.coef, 0),
      teintes,
    };
  });
}

/**
 * Mouvements d'une réserve, du dernier saisi au premier : l'ordre de saisie, jamais la date.
 * Le solde `apres` du serveur suit l'ordre de saisie ; un mouvement antidaté reste donc à sa place de saisie.
 */
export function mouvementsDe(c: Coffre, reserve: "tass" | "artefacts" | "teinte"): MouvementCoffre[] {
  return c.mouvements.filter((m) => m.reserve === reserve).reverse();
}

export function echeance(p: PaiementCoffre, dateJeu: string): { retard: boolean; texte: string } {
  if (p.rythme === "fois") return { retard: false, texte: "payé une fois" };
  const j = joursEntre(dateJeu, p.jusquau);
  if (j > 0) return { retard: false, texte: `encore ${pluriel(j, "jour", "jours")}` };
  if (j === 0) return { retard: false, texte: "dernier jour payé" };
  return { retard: true, texte: `à renouveler depuis ${pluriel(-j, "jour", "jours")}` };
}

const ETATS: Record<string, string> = { aise: "À l'aise", serre: "Serré", sec: "À sec", vide: "Vide" };

export function texteAvance(a: AvanceCoffre): { etat: string; phrase: string; cases: number } {
  const etat = (a.etat && ETATS[a.etat]) || "";
  if (a.cas === "sans_charge") return { etat, phrase: "Aucune charge régulière", cases: 0 };
  if (a.cas === "couvert") return { etat, phrase: "Les entrées couvrent les charges", cases: 12 };
  const mois = Math.max(0, Math.floor(a.mois ?? 0));
  return { etat, phrase: `${mois} mois d'avance`, cases: Math.min(12, mois) };
}

function jourMois(d: string): string {
  return dateLongue(d).split(" ").slice(0, 2).join(" ");
}

const centaine = (n: number) => nombre(Math.round(n / 100) * 100);

/** Signature du relevé. */
const GREFFIER = "Le greffier du Conseil.";

/** Texte à donner aux joueurs : soldes arrondis, charges et recettes du mois, trois dernières sorties de tass. */
export function releve(c: Coffre, dateJeu: string): string {
  const lignes = [
    `**Relevé du coffre, ${dateLongue(dateJeu)}.** *${GREFFIER}*`,
    `En caisse : environ ${centaine(c.tass.solde)} tass.`,
    `Réserve d'artefacts : environ ${centaine(c.artefacts.reste)} tass de valeur.`,
    `Tass teinté : ${nombre(c.teinte_unites)} unités en ${pluriel(Object.keys(c.teintes).length, "teinte", "teintes")}.`,
  ];
  const actives = Object.values(c.lignes).filter((l) => l.active);
  if (actives.length) {
    const liste = (ls: typeof actives) => ls.map((l) => `${nombre(l.montant)} tass : ${l.nom}`).join(", ");
    const charges = actives.filter((l) => l.sens === "sort");
    const recettes = actives.filter((l) => l.sens === "entre");
    const morceaux = [charges.length ? liste(charges) : "aucune charge", recettes.length ? liste(recettes) : "aucune recette"];
    lignes.push(`Chaque mois : ${morceaux.join(" ; ")}.`);
  }
  const sorties = mouvementsDe(c, "tass").filter((m) => m.sens === "retrait").slice(0, 3).reverse();
  if (sorties.length) {
    lignes.push(`Dernières sorties : ${sorties.map((m) => `${nombre(m.quantite)} : ${m.texte} (${jourMois(m.date)})`).join(", ")}.`);
  }
  return lignes.join("\n");
}
