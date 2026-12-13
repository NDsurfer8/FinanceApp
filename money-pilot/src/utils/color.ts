/**
 * A colour made a little see-through: `alpha` from 0 (clear) to 1 (solid).
 * Takes the theme's hex colours (#rgb or #rrggbb); any other colour (one
 * that is already rgba, say) is returned as it is.
 */
export const seeThrough = (color: string, alpha: number): string => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return color;
  const full = hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  const a = Math.min(Math.max(alpha, 0), 1);
  return `rgba(${r},${g},${b},${a})`;
};
