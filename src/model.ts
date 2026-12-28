export const A4 = { width: 210, height: 297 };
export const GAP = 5;

export const SIZES = {
  45: { name: '大', note: 'はじめての方におすすめの大きさです。', cols: 4, rows: 5 },
  35: { name: '中', note: '大と小の中間の大きさです。', cols: 5, rows: 7 },
  25: { name: '小', note: '小さい絵に慣れた方向けの大きさです。', cols: 6, rows: 9 },
} as const;
export type CardSize = keyof typeof SIZES;
const DEFAULT_SIZE: CardSize = 45;

/** 以前の版のサイズで保存されたデータを、対応する大・中・小に置き換える */
const OLD_SIZES: Record<number, CardSize> = { 60: 45, 50: 35, 40: 25 };

export const BORDER_COLORS = [
  { name: '黒', value: '#333333' },
  { name: '赤', value: '#d6322f' },
  { name: '橙', value: '#ee8322' },
  { name: '黄', value: '#efc21a' },
  { name: '緑', value: '#3a9b50' },
  { name: '青', value: '#2f74c8' },
  { name: '桃', value: '#e573a4' },
] as const;

export interface Card {
  imageId: string | null;
  /** 1 = 画像全体が収まる大きさ */
  zoom: number;
  /** 中心からのずれ(カードの一辺に対する割合) */
  offsetX: number;
  offsetY: number;
  text: string;
  showText: boolean;
  textPosition: 'top' | 'bottom';
  /** カードの一辺に対する割合 */
  textSize: number;
  borderColor: string;
}

export interface Project {
  version: 1;
  size: CardSize;
  printEmpty: boolean;
  /** 長さは常に「1ページの枚数 × ページ数」 */
  cards: Card[];
  images: Record<string, string>;
}

export const ZOOM = { min: 0.3, max: 5 };
export const TEXT_SIZE = { min: 0.08, max: 0.3 };

export const newCard = (): Card => ({
  imageId: null,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  text: '',
  showText: true,
  textPosition: 'bottom',
  textSize: 0.14,
  borderColor: BORDER_COLORS[0].value,
});

export const perPage = (size: CardSize) => SIZES[size].cols * SIZES[size].rows;
export const isEmpty = (c: Card) => !c.imageId && !c.text.trim();

export const newProject = (): Project => ({
  version: 1,
  size: DEFAULT_SIZE,
  printEmpty: true,
  cards: Array.from({ length: perPage(DEFAULT_SIZE) }, newCard),
  images: {},
});

/** 用紙の左上を原点とした、カードの位置(mm) */
export function cardPosition(size: CardSize, slot: number) {
  const { cols, rows } = SIZES[size];
  const left = (A4.width - cols * size - (cols - 1) * GAP) / 2;
  const top = (A4.height - rows * size - (rows - 1) * GAP) / 2;
  return {
    x: left + (slot % cols) * (size + GAP),
    y: top + Math.floor(slot / cols) * (size + GAP),
  };
}

/** 末尾の空カードを整理し、ページ単位の枚数にそろえる */
export function fitPages(cards: Card[], size: CardSize, minCount = 1): Card[] {
  const n = perPage(size);
  const used = cards.findLastIndex((c) => !isEmpty(c)) + 1;
  const length = Math.max(1, Math.ceil(Math.max(used, minCount) / n)) * n;
  return Array.from({ length }, (_, i) => cards[i] ?? newCard());
}

/** start以降の空カードへ順に入れる。足りなければページを増やす */
export function placeCards(project: Project, start: number, items: Partial<Card>[]) {
  const cards = [...project.cards];
  const placed: number[] = [];
  let i = start;
  for (const item of items) {
    while (i < cards.length && !isEmpty(cards[i])) i++;
    cards[i] = { ...(cards[i] ?? newCard()), ...item };
    placed.push(i++);
  }
  return { cards: fitPages(cards, project.size, cards.length), placed };
}

export function withoutUnusedImages(p: Project): Project {
  const used = new Set(p.cards.map((c) => c.imageId));
  return { ...p, images: Object.fromEntries(Object.entries(p.images).filter(([id]) => used.has(id))) };
}

const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

/** 保存データを検証する。形式が違えば例外を投げる */
export function parseProject(data: unknown): Project {
  const d = data as Partial<Project> | null;
  const oldSize = OLD_SIZES[Number(d?.size)];
  const size = oldSize ?? (Number(d?.size) as CardSize);
  if (!d || d.version !== 1 || !Array.isArray(d.cards) || !Object.hasOwn(SIZES, size)) {
    throw new Error('絵カードの作業データではありません。');
  }
  const images = Object.fromEntries(
    Object.entries(d.images ?? {}).filter(([, v]) => typeof v === 'string' && v.startsWith('data:image/')),
  );
  const cards = d.cards.map((raw): Card => {
    const c = (raw ?? {}) as Partial<Card>;
    const base = newCard();
    return {
      imageId: typeof c.imageId === 'string' && Object.hasOwn(images, c.imageId) ? c.imageId : null,
      zoom: num(c.zoom, base.zoom, ZOOM.min, ZOOM.max),
      offsetX: num(c.offsetX, 0, -3, 3),
      offsetY: num(c.offsetY, 0, -3, 3),
      text: typeof c.text === 'string' ? c.text : '',
      showText: c.showText !== false,
      textPosition: c.textPosition === 'top' ? 'top' : 'bottom',
      textSize: num(c.textSize, base.textSize, TEXT_SIZE.min, TEXT_SIZE.max),
      borderColor: BORDER_COLORS.some((b) => b.value === c.borderColor) ? c.borderColor! : base.borderColor,
    };
  });
  return { version: 1, size, printEmpty: d.printEmpty !== false, cards: fitPages(cards, size, oldSize ? 1 : cards.length), images };
}
