/** Identifiant lisible tiré d'un nom : sans accents, minuscules, tirets, 34 signes au plus, unique parmi `existants`. */
export function nouvelId(nom: string, existants: string[], repli: string): string {
  const base = nom
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 34).replace(/-+$/, "") || repli;
  if (!existants.includes(base)) return base;
  let n = 2;
  while (existants.includes(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
