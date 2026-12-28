import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { loadImage } from './images';
import { A4, cardPosition, isEmpty, type Card, type CardSize } from './model';
import { drawCard, textBand } from './render';

interface Props {
  card: Card;
  index: number;
  slot: number;
  size: CardSize;
  src: string | null;
  selected: boolean;
  /** 空でも文字の入力欄を出す */
  textMode: boolean;
  /** スマートフォンなどの狭い画面。編集は下のパネルで行う */
  compact: boolean;
  /** 0以外の新しい値になったとき、文字の入力欄へカーソルを移す */
  focusToken: number;
  onSelect: (index: number, focusText?: boolean) => void;
  onPick: (index: number) => void;
  onText: (index: number, text: string) => void;
  onTab: (index: number, step: 1 | -1) => boolean;
  onMove: (index: number, dx: number, dy: number) => void;
  onDropFiles: (index: number, files: File[]) => void;
}

export const CardView = memo(function CardView(p: Props) {
  const { card, index, size, src, selected, compact, focusToken } = p;
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState(false);
  const blank = isEmpty(card) && !p.textMode;
  const editing = selected && !compact && !blank && card.showText;
  const movable = selected && !!src;

  useEffect(() => {
    if (blank) return;
    let stale = false;
    const draw = (img: HTMLImageElement | null) => {
      if (!stale && canvas.current) drawCard(canvas.current, card, img, 480);
    };
    if (src) loadImage(src).then(draw, () => draw(null));
    else draw(null);
    return () => {
      stale = true;
    };
  }, [card, src, blank]);

  useEffect(() => {
    const el = input.current;
    if (!focusToken || !el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [focusToken, editing]);

  const band = useMemo(() => (editing ? textBand(card) : null), [editing, card]);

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
  const keyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Tab' && p.onTab(index, e.shiftKey ? -1 : 1)) e.preventDefault();
    if (e.key === 'Escape') e.currentTarget.blur();
  };

  const { x, y } = cardPosition(size, p.slot);
  const pct = (v: number) => `${v * 100}%`;

  return (
    <div
      className={['card', blank && 'blank', selected && 'selected', over && 'over'].filter(Boolean).join(' ')}
      style={{ left: pct(x / A4.width), top: pct(y / A4.height), width: pct(size / A4.width) }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      {blank ? (
        <>
          <button
            type="button"
            className="face"
            data-card={index}
            aria-label={`カード${index + 1}(空) 画像を選ぶ`}
            onClick={() => (compact ? p.onSelect(index) : p.onPick(index))}
          >
            <span className="plus" aria-hidden="true" />
            {!compact && <span className="reveal">画像を選ぶ</span>}
          </button>
          {!compact && (
            <button type="button" className="text-only reveal" onClick={() => p.onSelect(index, true)}>
              文字だけで作る
            </button>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            className={`face${movable ? ' movable' : ''}`}
            data-card={index}
            aria-label={`カード${index + 1}${card.text ? ` ${card.text}` : ''}`}
            aria-pressed={selected}
            onClick={(e) => {
              if (selected) return;
              // 文字の部分を押したときは、そのまま入力を始める
              const box = e.currentTarget.getBoundingClientRect();
              const at = (e.clientY - box.top) / box.height;
              const b = card.showText ? textBand(card) : null;
              p.onSelect(index, !!b && e.detail > 0 && at >= b.y && at <= b.y + b.h);
            }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
          >
            <canvas ref={canvas} />
          </button>
          {band && (
            <textarea
              ref={input}
              className="inline-text"
              aria-label={`カード${index + 1}の文字`}
              placeholder="文字を入力"
              value={card.text}
              rows={1}
              spellCheck={false}
              style={{
                left: pct(band.x),
                top: pct(band.y),
                width: pct(band.w),
                height: pct(band.h),
                fontSize: `${band.font * 100}cqw`,
              }}
              onChange={(e) => p.onText(index, e.target.value)}
              onKeyDown={keyDown}
            />
          )}
        </>
      )}
    </div>
  );
});
