// Paper: size and the line patterns (same spacing and colours as the Android app).

export const A4_W = 210, A4_H = 297;

export const PAPERS = [
  ['lined', 'Lined'], ['grid', 'Squared'], ['dots', 'Dotted'], ['blank', 'Blank'],
];

const COLORS = {
  light: { paper: '#FFFFFF', rule: '#C9D3E3', dot: '#B7BFCC', desk: '#E9EBEF' },
  dark:  { paper: '#000000', rule: '#3A4150', dot: '#3A4150', desk: '#16181C' },
};

export function colors(dark) { return dark ? COLORS.dark : COLORS.light; }

/**
 * Draws the pattern of [bg] over [area] = [x0, y0, x1, y1] (mm; ctx already in mm).
 * @param top first line of lined paper (24 mm on a page, 0 on canvas / infinite notebook)
 */
export function drawPattern(ctx, bg, area, pxPerMm, dark, top) {
  if (bg === 'blank') return;
  const c = colors(dark);
  const [x0, y0, x1, y1] = area;
  const step = bg === 'lined' ? 8 : 5;
  if (step * pxPerMm < 4) return; // far zoomed out: too dense to be useful
  const hair = 1.1 / pxPerMm;
  if (bg === 'dots') {
    ctx.fillStyle = c.dot;
    const r = Math.max(1.3 / pxPerMm, 0.22);
    ctx.beginPath();
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step)
      for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
    ctx.fill();
    return;
  }
  ctx.strokeStyle = c.rule; ctx.lineWidth = hair;
  ctx.beginPath();
  const first = bg === 'lined' ? Math.max(top, top + Math.ceil((y0 - top) / step) * step) : Math.ceil(y0 / step) * step;
  for (let y = first; y <= y1; y += step) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  if (bg === 'grid') for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  ctx.stroke();
}
