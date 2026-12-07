/*! Copyright (c) 2016 Tony Kuzub. All rights reserved. Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). Distribution and reuse, in part or in any form, is strictly frowned upon; usage and permissions: 1@like.audio */
/** CM-7 ASSAY: the spectral centroid, the flatness and the crest factor */
import { F_LO, type Win } from './engine';
import { Z, clamp, LABEL, fx, type G } from './kit';

/** CM-7: the song assay over time (newest at the top): the spectral centroid as a line on the log frequency scale,
 *  the flatness (tonal … noise) red, the crest factor as a bar from the left */
export function drawAssay(g: G, rows: Win[]): void {
  const { ctx, w, h } = g;
  const top = 12;
  ctx.font = LABEL; ctx.textAlign = 'left'; ctx.fillStyle = g.ink; ctx.fillText('CENTROID', 2, 9);
  ctx.textAlign = 'right'; ctx.fillStyle = g.red; ctx.fillText('FLAT', w - 2, 9);
  for (const hz of [100, 1000, 10000]) { ctx.fillStyle = g.dim; ctx.fillRect(Math.round(fx(hz) * w), top, 1, h - top); }
  rows.forEach((r, k) => {
    const y = top + k * Z.row;
    if (y > h || r.crest <= 0) return;
    ctx.fillStyle = g.mark; ctx.globalAlpha = 0.18;
    ctx.fillRect(0, y, Math.min(1, r.crest / 24) * w, Math.max(1, Z.row));
    ctx.globalAlpha = 1;
  });
  const line = (val: (r: Win) => number, col: string) => {
    ctx.beginPath(); let pen = false;
    rows.forEach((r, k) => {
      const y = top + k * Z.row + Z.row / 2;
      if (y > h) return;
      if (r.crest <= 0) { pen = false; return; }
      const x = val(r) * w;
      if (pen) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      pen = true;
    });
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.stroke();
  };
  line((r) => clamp(fx(Math.max(F_LO, r.centroid)), 0, 1), g.mark);
  line((r) => clamp(Math.sqrt(r.flatness), 0, 1), g.red); // √: music sits low on the flatness
}
