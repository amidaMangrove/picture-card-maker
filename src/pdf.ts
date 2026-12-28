import { PDFDocument, PrintScaling, type PDFImage } from 'pdf-lib';
import { loadImage } from './images';
import { A4, cardPosition, isEmpty, perPage, type Project } from './model';
import { drawCard } from './render';

const pt = (mm: number) => (mm * 72) / 25.4;
const DPI = 300;

export async function createPdf(project: Project): Promise<Blob> {
  const { size, cards, images } = project;
  const doc = await PDFDocument.create();
  doc.setTitle('絵カード');
  // 対応する閲覧ソフトでは、印刷時に「実際のサイズ」が初期値になる
  doc.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);

  const px = Math.round((size / 25.4) * DPI);
  const canvas = document.createElement('canvas');
  const embedded = new Map<string, PDFImage>(); // 複製したカードの画像は1つにまとめる
  const n = perPage(size);

  for (let start = 0; start < cards.length; start += n) {
    const pageCards = cards.slice(start, start + n);
    if (!project.printEmpty && pageCards.every(isEmpty)) continue;
    const page = doc.addPage([pt(A4.width), pt(A4.height)]);
    for (const [slot, card] of pageCards.entries()) {
      if (!project.printEmpty && isEmpty(card)) continue;
      const key = JSON.stringify(card);
      let image = embedded.get(key);
      if (!image) {
        drawCard(canvas, card, card.imageId ? await loadImage(images[card.imageId]) : null, px);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.95));
        if (!blob) throw new Error('カードの画像を作成できませんでした。');
        image = await doc.embedJpg(await blob.arrayBuffer());
        embedded.set(key, image);
      }
      const { x, y } = cardPosition(size, slot);
      page.drawImage(image, { x: pt(x), y: pt(A4.height - y - size), width: pt(size), height: pt(size) });
    }
  }
  return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}
