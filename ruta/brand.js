// Roadbook · la marca dibujada en el lienzo (sin imágenes externas): cuadrado violeta, carretera blanca en S y chincheta amarilla.
export const BRAND = { name: 'Roadbook', accent: '#5b3df5', yellow: '#ffd23f', ink: '#17181b' };
export function drawMark(ctx, x, y, s) {
  const k = s / 100, X = (v) => x + v * k, Y = (v) => y + v * k;
  ctx.save();
  ctx.fillStyle = BRAND.accent; ctx.beginPath(); ctx.roundRect(x, y, s, s, 22 * k); ctx.fill();
  ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 12 * k; ctx.beginPath(); ctx.moveTo(X(27), Y(76)); ctx.bezierCurveTo(X(74), Y(69), X(22), Y(45), X(68), Y(35)); ctx.stroke();
  ctx.setLineDash([5 * k, 6 * k]); ctx.strokeStyle = BRAND.accent; ctx.lineWidth = 2 * k; ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = BRAND.ink; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(X(27), Y(76), 5.5 * k, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = BRAND.yellow; ctx.beginPath(); ctx.moveTo(X(68), Y(36)); ctx.lineTo(X(59), Y(22)); ctx.arc(X(68), Y(19), 10.5 * k, 2.57, 0.57, false); ctx.closePath(); ctx.fill();
  ctx.fillStyle = BRAND.accent; ctx.beginPath(); ctx.arc(X(68), Y(19), 3.6 * k, 0, 7); ctx.fill();
  ctx.restore();
}
