import type { Card } from './model';

const FONT =
  '"BIZ UDPGothic", "BIZ UDPゴシック", "Hiragino Sans", "Noto Sans JP", "Noto Sans CJK JP", "Yu Gothic", Meiryo, sans-serif';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 画像領域に対する「全体表示」と「枠いっぱい」の倍率 */
export function fillZoom(img: HTMLImageElement, area: Rect) {
  const sx = area.w / img.naturalWidth;
  const sy = area.h / img.naturalHeight;
  return Math.max(sx, sy) / Math.min(sx, sy);
}

function layout(ctx: CanvasRenderingContext2D, card: Card, s: number) {
  const border = s * 0.02;
  const pad = border + s * 0.02;
  const inner: Rect = { x: pad, y: pad, w: s - pad * 2, h: s - pad * 2 };
  const text = card.showText ? card.text.trim() : '';
  if (!text) return { border, area: inner, lines: [] as string[], font: 0, lineHeight: 0, band: null };

  const lines = text.split('\n');
  const maxHeight = card.imageId ? inner.h * 0.5 : inner.h;
  let font = card.textSize * s;
  ctx.font = `bold ${font}px ${FONT}`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  font *= Math.min(1, (inner.w * 0.96) / widest, maxHeight / (lines.length * font * 1.3));
  const lineHeight = font * 1.3;
  const h = lineHeight * lines.length;
  if (!card.imageId) return { border, area: inner, lines, font, lineHeight, band: { ...inner, y: (s - h) / 2, h } };

  const top = card.textPosition === 'top';
  const space = s * 0.01;
  return {
    border,
    lines,
    font,
    lineHeight,
    band: { ...inner, y: top ? inner.y : inner.y + inner.h - h, h },
    area: { ...inner, y: top ? inner.y + h + space : inner.y, h: inner.h - h - space },
  };
}

export function imageArea(card: Card): Rect {
  return layout(document.createElement('canvas').getContext('2d')!, card, 1000).area;
}

/** カード上の文字入力欄の位置と文字の大きさ(カードの一辺に対する割合) */
export function textBand(card: Card) {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const text = card.text.trim() ? card.text : '文字';
  const { band, font } = layout(ctx, { ...card, text, showText: true }, 1000);
  return { x: band!.x / 1000, y: band!.y / 1000, w: band!.w / 1000, h: band!.h / 1000, font: font / 1000 };
}

/** 画面プレビューとPDFの両方で使う、カード1枚の描画 */
export function drawCard(canvas: HTMLCanvasElement, card: Card, img: HTMLImageElement | null, s: number) {
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, s, s);
  const { border, area, lines, font, lineHeight, band } = layout(ctx, card, s);

  if (img) {
    const scale = Math.min(area.w / img.naturalWidth, area.h / img.naturalHeight) * card.zoom;
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.w, area.h);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      area.x + (area.w - w) / 2 + card.offsetX * s,
      area.y + (area.h - h) / 2 + card.offsetY * s,
      w,
      h,
    );
    ctx.restore();
  }
  if (band) {
    ctx.fillStyle = '#111';
    ctx.font = `bold ${font}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, s / 2, band.y + lineHeight * (i + 0.5)));
  }
  ctx.strokeStyle = card.borderColor;
  ctx.lineWidth = border;
  ctx.strokeRect(border / 2, border / 2, s - border, s - border);
}
