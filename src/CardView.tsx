import { memo, useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import { loadImage } from './images';
import { A4, cardPosition, isEmpty, type Card, type CardSize } from './model';
import { drawCard } from './render';

interface Props {
  card: Card;
  index: number;
  slot: number;
  size: CardSize;
  src: string | null;
  selected: boolean;
  onSelect: (index: number) => void;
  onPick: (index: number) => void;
  onMove: (index: number, dx: number, dy: number) => void;
  onDropFiles: (index: number, files: File[]) => void;
}

export const CardView = memo(function CardView(p: Props) {
  const { card, index, size, src, selected } = p;
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const empty = isEmpty(card);

  useEffect(() => {
    let stale = false;
    const draw = (img: HTMLImageElement | null) => {
      if (!stale && canvas.current) drawCard(canvas.current, card, img, 480);
    };
    if (src) loadImage(src).then(draw, () => draw(null));
    else draw(null);
    return () => {
      stale = true;
    };
  }, [card, src]);

  const { x, y } = cardPosition(size, p.slot);
  const movable = selected && !!src;

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (!movable || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (!last.current) return;
    const w = e.currentTarget.clientWidth;
    p.onMove(index, (e.clientX - last.current.x) / w, (e.clientY - last.current.y) / w);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const up = () => {
    last.current = null;
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    p.onDropFiles(index, [...e.dataTransfer.files]);
  };

  return (
    <button
      type="button"
      className={`card${selected ? ' selected' : ''}${over ? ' over' : ''}${movable ? ' movable' : ''}`}
      style={{
        left: `${(x / A4.width) * 100}%`,
        top: `${(y / A4.height) * 100}%`,
        width: `${(size / A4.width) * 100}%`,
      }}
      aria-label={`カード${index + 1}${empty ? '(空)' : card.text ? ` ${card.text}` : ''}`}
      aria-pressed={selected}
      onClick={() => (selected && empty ? p.onPick(index) : p.onSelect(index))}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <canvas ref={canvas} />
      {empty && <span className="plus">{selected ? '画像を選ぶ' : '＋'}</span>}
    </button>
  );
});
