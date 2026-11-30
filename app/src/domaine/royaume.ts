// Ellipse du royaume : englobe le siège du Conseil, ses portes et les lieux liés (algorithme de la v1).
import type { Carte } from "../types";
import { versXY } from "./carte";

export const ID_ROYAUME = "siege-conseil";
export const DANS_ROYAUME = ["node-primordial-montmartre"];
export interface Ellipse { cx: number; cy: number; rx: number; ry: number }

const MARGE = 9;

/** null sans lieu ID_ROYAUME dans k ; sinon englobe les portes et DANS_ROYAUME présents dans k (le siège seul si moins de 2 points), marge 9. */
export function ellipseRoyaume(k: Carte): Ellipse | null {
  const siege = k.lieux?.[ID_ROYAUME];
  if (!siege) return null;
  const pos = (l: { lon: number; lat: number }) => versXY(l.lon, l.lat);
  let pts = [pos(siege)];
  for (const [id, l] of Object.entries(k.lieux)) {
    if (id !== ID_ROYAUME && (l.type === "porte" || DANS_ROYAUME.includes(id))) pts.push(pos(l));
  }
  if (pts.length < 2) pts = [pos(siege)];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const a = Math.max(6, (Math.max(...xs) - Math.min(...xs)) / 2), b = Math.max(6, (Math.max(...ys) - Math.min(...ys)) / 2);
  const s = Math.max(1, ...pts.map(([x, y]) => Math.hypot((x - cx) / a, (y - cy) / b)));
  return { cx, cy, rx: a * s + MARGE, ry: b * s + MARGE };
}
