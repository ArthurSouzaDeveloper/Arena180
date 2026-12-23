import { CSSProperties } from "react";

/** The arena's public-page brand, as the API sends it. */
export interface ArenaBrand {
  logoUrl: string | null;
  coverUrl: string | null;
  color: string | null;
  about: string | null;
  address: string | null;
  instagram: string | null;
}

type Rgb = [number, number, number];

function parse(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: Rgb) {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: Rgb = [255, 255, 255];
const mix = (c: Rgb, to: Rgb, t: number): Rgb => c.map((v, i) => Math.round(v + (to[i] - v) * t)) as Rgb;
const triplet = (c: Rgb) => c.join(" ");

/**
 * Turns the arena's colour into the page's brand tokens. Buttons, links and
 * selected chips use it with white text, so a light colour (a yellow, say) is
 * darkened until white text on it, and it on white, reach 4.5:1. The header
 * keeps the exact colour and picks white or dark text for it.
 */
export function brandTheme(hex: string | null | undefined): { style: CSSProperties; header: { background: string; color: string; muted: string } } | null {
  const color = hex ? parse(hex) : null;
  if (!color) return null;
  let ui = color;
  for (let i = 0; i < 20 && contrast(ui, WHITE) < 4.5; i++) ui = mix(ui, [0, 0, 0], 0.08);
  const darkText = contrast(color, WHITE) < 4.5;
  return {
    style: {
      "--c-brand": triplet(ui),
      "--c-brand-hover": triplet(mix(ui, [0, 0, 0], 0.15)),
      "--c-brand-soft": triplet(mix(ui, WHITE, 0.9)),
      "--c-brand-ring": triplet(mix(ui, WHITE, 0.35)),
      "--c-on-brand": "255 255 255",
    } as CSSProperties,
    header: {
      background: `rgb(${triplet(color)})`,
      color: darkText ? "#0B1A30" : "#FFFFFF",
      muted: darkText ? "rgba(11,26,48,0.72)" : "rgba(255,255,255,0.78)",
    },
  };
}

/** True when white text on this colour would be hard to read (the header switches to dark text). */
export function isLightColor(hex: string) {
  const c = parse(hex);
  return c ? contrast(c, WHITE) < 4.5 : false;
}

export const BRAND_PRESETS = ["#1E4FD8", "#0F766E", "#15803D", "#B45309", "#C2410C", "#B91C1C", "#9D174D", "#6D28D9"];
