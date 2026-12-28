import { useCallback, useEffect, useRef, useState } from 'react';
import { CardView } from './CardView';
import { importImage, loadImage } from './images';
import {
  BORDER_COLORS,
  fitPages,
  isEmpty,
  newCard,
  newProject,
  parseProject,
  perPage,
  placeCards,
  SIZES,
  TEXT_SIZE,
  withoutUnusedImages,
  ZOOM,
  type Card,
  type CardSize,
  type Project,
} from './model';
import { fillZoom, imageArea } from './render';
import { acquireEditor, dateStamp, download, loadSaved, save } from './storage';

const HISTORY_LIMIT = 50;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function App() {
  const [project, setProject] = useState<Project>(newProject);
  const [selected, setSelected] = useState(0);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  /** 自動保存を止めている理由。保存済みの作業を上書きしないために使う */
  const [blocked, setBlockedState] = useState<'' | 'otherTab' | 'loadFailed'>('');
  const blockedRef = useRef(blocked);
  const setBlocked = (reason: typeof blocked) => {
    blockedRef.current = reason;
    setBlockedState(reason);
  };
  const history = useRef<Project[]>([]);
  const lastEdit = useRef({ key: '', time: 0 });
  const [canUndo, setCanUndo] = useState(false);
  const latest = useRef(project);
  latest.current = project;
  const dirty = useRef(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const dataInput = useRef<HTMLInputElement>(null);
  const pickTarget = useRef<{ index: number; replace: boolean }>({ index: 0, replace: true });

  // 前回の作業を復元してから、自動保存を始める
  useEffect(() => {
    const restore = () =>
      loadSaved()
        .then((saved) => saved && setProject(saved))
        .catch(() => setBlocked('loadFailed'))
        .finally(() => setReady(true));
    acquireEditor(
      () => {
        // 別タブの使用中にこのタブも編集していたら、別タブの作業を上書きしないよう止めたままにする
        if (dirty.current) return false;
        setBlocked('');
        void restore();
        return true;
      },
      () => {
        setBlocked('otherTab');
        void restore();
      },
    );
  }, []);

  const flush = useCallback(() => {
    if (!dirty.current || blockedRef.current) return;
    dirty.current = false;
    save(latest.current).then(
      () => setSaveError(false),
      () => setSaveError(true),
    );
  }, []);

  const apply = useCallback((next: Project) => {
    dirty.current = true;
    latest.current = next;
    setProject(next);
  }, []);

  /** keyが同じ変更が続く間(文字入力やドラッグ)は、まとめて1回分として元に戻せるようにする */
  const update = useCallback(
    (fn: (p: Project) => Project, key = '') => {
      const now = Date.now();
      const continued = key && key === lastEdit.current.key && now - lastEdit.current.time < 1000;
      if (!continued) {
        history.current = [...history.current, latest.current].slice(-HISTORY_LIMIT);
        setCanUndo(true);
      }
      lastEdit.current = { key, time: now };
      apply(fn(latest.current));
    },
    [apply],
  );

  const undo = useCallback(() => {
    const previous = history.current.pop();
    if (!previous) return;
    lastEdit.current = { key: '', time: 0 };
    setCanUndo(history.current.length > 0);
    setSelected((s) => Math.min(s, previous.cards.length - 1));
    setMessage('');
    apply(previous);
  }, [apply]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      if (e.target instanceof HTMLTextAreaElement) return; // 文字入力中はブラウザの取り消しに任せる
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  useEffect(() => {
    const timer = setTimeout(flush, 400);
    return () => clearTimeout(timer);
  }, [project, flush]);

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
    };
  }, [flush]);

  const updateCard = useCallback(
    (index: number, fn: (c: Card) => Partial<Card>, key = '') =>
      update(
        (p) => ({ ...p, cards: p.cards.map((c, i) => (i === index ? { ...c, ...fn(c) } : c)) }),
        key && `${key}-${index}`,
      ),
    [update],
  );

  /** replaceなら1枚目は指定のカードへ入れ、残りは以降の空きへ順に入れる */
  const addFiles = useCallback(
    async (index: number, files: File[], replace: boolean) => {
      if (!files.length) return;
      setBusy('画像を読み込んでいます…');
      setMessage('');
      const added: { id: string; url: string }[] = [];
      const failed: string[] = [];
      for (const file of files) {
        try {
          added.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, url: await importImage(file) });
        } catch {
          failed.push(file.name);
        }
      }
      setBusy('');
      if (failed.length) {
        setMessage(`読み込めない画像がありました: ${failed.join('、')}。JPEGかPNGに変換してお試しください。`);
      }
      if (!added.length) return;
      update((p) => {
        const items = added.map(({ id }) => ({ imageId: id, zoom: 1, offsetX: 0, offsetY: 0 }));
        const images = { ...p.images, ...Object.fromEntries(added.map(({ id, url }) => [id, url])) };
        let base = p;
        let start = index;
        if (replace && p.cards[index]) {
          base = { ...p, cards: p.cards.map((c, i) => (i === index ? { ...c, ...items[0] } : c)) };
          items.shift();
          start = index + 1;
        }
        return { ...p, images, cards: placeCards(base, start, items).cards };
      });
      if (replace) setSelected(index);
    },
    [update],
  );

  const pick = useCallback((index: number, replace = true) => {
    pickTarget.current = { index, replace };
    imageInput.current?.click();
  }, []);
  const pickFor = useCallback((index: number) => pick(index), [pick]);
  const moveImage = useCallback(
    (index: number, dx: number, dy: number) =>
      updateCard(
        index,
        (c) => ({
          offsetX: clamp(c.offsetX + dx, -3, 3),
          offsetY: clamp(c.offsetY + dy, -3, 3),
        }),
        'move',
      ),
    [updateCard],
  );
  const dropFiles = useCallback((index: number, files: File[]) => void addFiles(index, files, true), [addFiles]);

  const n = perPage(project.size);
  const pageCount = project.cards.length / n;
  const card = project.cards[selected] ?? project.cards[0];
  const set = (patch: Partial<Card>, key = '') => updateCard(selected, () => patch, key);

  const changeSize = (size: CardSize) => {
    const cards = fitPages(project.cards, size);
    update((p) => ({ ...p, size, cards }));
    setSelected((s) => Math.min(s, cards.length - 1));
  };

  const duplicate = () => {
    const { cards, placed } = placeCards(project, 0, [card]);
    update((p) => ({ ...p, cards }));
    setMessage(`カード${placed[0] + 1}に複製しました。`);
  };

  const removePage = (page: number) => {
    const inPage = (i: number) => Math.floor(i / n) === page;
    if (project.cards.some((c, i) => inPage(i) && !isEmpty(c)) && !confirm(`${page + 1}ページ目のカードを削除しますか?`)) return;
    const cards = project.cards.filter((_, i) => !inPage(i));
    update((p) => ({ ...p, cards }));
    setSelected((s) => Math.min(s, cards.length - 1));
  };

  const fill = async () => {
    if (!card.imageId) return;
    const img = await loadImage(project.images[card.imageId]);
    set({ zoom: clamp(fillZoom(img, imageArea(card)), ZOOM.min, ZOOM.max), offsetX: 0, offsetY: 0 });
  };

  const exportPdf = async () => {
    if (!project.printEmpty && project.cards.every(isEmpty)) {
      setMessage('印刷するカードがありません。画像か文字を入れてください。');
      return;
    }
    setBusy('PDFを作成しています…');
    setMessage('');
    try {
      const { createPdf } = await import('./pdf');
      download(await createPdf(project), `絵カード_${dateStamp()}.pdf`);
      setMessage('PDFを保存しました。印刷するときは「実際のサイズ(100%)」を選んでください。');
    } catch (e) {
      console.error(e);
      setMessage('PDFを作成できませんでした。ページを再読み込みして、もう一度お試しください。');
    } finally {
      setBusy('');
    }
  };

  const exportData = () =>
    download(
      new Blob([JSON.stringify(withoutUnusedImages(project))], { type: 'application/json' }),
      `絵カード作業データ_${dateStamp()}.json`,
    );

  const importData = async (file: File) => {
    try {
      const next = parseProject(JSON.parse(await file.text()));
      if (!project.cards.every(isEmpty) && !confirm('今の作業内容を、読み込むデータに置き換えますか?')) return;
      update(() => next);
      setSelected(0);
      setMessage('作業データを読み込みました。');
    } catch {
      setMessage('このファイルは読み込めません。このアプリで書き出した作業データを選んでください。');
    }
  };

  const discardSaved = () => {
    if (!confirm('前回の作業データを破棄して、今の画面の内容で自動保存を始めますか?')) return;
    setBlocked('');
    update((p) => ({ ...p }));
  };

  const reset = () => {
    if (!confirm('すべてのカードを消して、最初から始めますか?')) return;
    update(newProject);
    setSelected(0);
  };

  if (!ready) return null;

  return (
    <div className="app" onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
      <header>
        <h1>絵カードメーカー</h1>
        <div className="actions">
          <button type="button" onClick={undo} disabled={!canUndo}>
            元に戻す
          </button>
          <button type="button" onClick={() => pick(0, false)}>
            画像をまとめて追加
          </button>
          <button type="button" className="primary" onClick={exportPdf} disabled={!!busy}>
            PDFを保存
          </button>
        </div>
      </header>

      <div className="status" role="status">
        {(busy || message) && <p>{busy || message}</p>}
        {blocked === 'otherTab' && (
          <p className="warn">
            別のタブで開いているため、このタブの変更は自動保存されません。先に開いたタブで作業してください。
          </p>
        )}
        {blocked === 'loadFailed' && (
          <p className="warn">
            前回の作業を読み込めませんでした。上書きを防ぐため、自動保存を止めています。ページを再読み込みしてください。
            <button type="button" className="link" onClick={discardSaved}>
              前回の作業を破棄して続ける
            </button>
          </p>
        )}
        {saveError && <p className="warn">自動保存ができません。「作業データを書き出す」で保存してください。</p>}
      </div>

      <main>
        {Array.from({ length: pageCount }, (_, page) => (
          <section key={page} aria-label={`${page + 1}ページ目`}>
            <div className="page-head">
              <span>
                {page + 1} / {pageCount} ページ
              </span>
              {pageCount > 1 && (
                <button type="button" className="link" onClick={() => removePage(page)}>
                  このページを削除
                </button>
              )}
            </div>
            <div className="sheet">
              {project.cards.slice(page * n, (page + 1) * n).map((c, slot) => {
                const index = page * n + slot;
                return (
                  <CardView
                    key={index}
                    card={c}
                    index={index}
                    slot={slot}
                    size={project.size}
                    src={c.imageId ? project.images[c.imageId] : null}
                    selected={index === selected}
                    onSelect={setSelected}
                    onPick={pickFor}
                    onMove={moveImage}
                    onDropFiles={dropFiles}
                  />
                );
              })}
            </div>
          </section>
        ))}
        <button
          type="button"
          className="add-page"
          onClick={() => update((p) => ({ ...p, cards: [...p.cards, ...Array.from({ length: n }, newCard)] }))}
        >
          ページを追加
        </button>
      </main>

      <aside>
        <h2>カード{selected + 1}</h2>
        <div className="row">
          <button type="button" onClick={() => pick(selected)}>
            {card.imageId ? '画像を変更' : '画像を選ぶ'}
          </button>
          {card.imageId && (
            <button type="button" onClick={() => set({ imageId: null })}>
              画像を外す
            </button>
          )}
        </div>
        {card.imageId && (
          <>
            <label>
              画像の大きさ
              <input
                type="range"
                min={ZOOM.min}
                max={ZOOM.max}
                step={0.01}
                value={card.zoom}
                onChange={(e) => set({ zoom: Number(e.target.value) }, 'zoom')}
              />
            </label>
            <div className="row">
              <button type="button" onClick={() => set({ zoom: 1, offsetX: 0, offsetY: 0 })}>
                全体を表示
              </button>
              <button type="button" onClick={fill}>
                枠いっぱい
              </button>
            </div>
            <p className="hint">カードの上でドラッグすると、画像の位置を動かせます。</p>
          </>
        )}

        <p className="hint">1枚に1つの物を。写真は、実際に渡す物を写すと伝わりやすくなります。</p>

        <label>
          文字
          <textarea
            rows={2}
            value={card.text}
            placeholder="例: りんご"
            onChange={(e) => set({ text: e.target.value }, 'text')}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={card.showText} onChange={(e) => set({ showText: e.target.checked })} />
          文字をカードに表示する
        </label>
        <label>
          文字の大きさ
          <input
            type="range"
            min={TEXT_SIZE.min}
            max={TEXT_SIZE.max}
            step={0.01}
            value={card.textSize}
            onChange={(e) => set({ textSize: Number(e.target.value) }, 'textSize')}
          />
        </label>
        <fieldset>
          <legend>文字の位置</legend>
          {(['top', 'bottom'] as const).map((pos) => (
            <label key={pos} className="check">
              <input
                type="radio"
                name="text-position"
                checked={card.textPosition === pos}
                onChange={() => set({ textPosition: pos })}
              />
              {pos === 'top' ? '画像の上' : '画像の下'}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>枠の色</legend>
          {BORDER_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              className="swatch"
              style={{ background: c.value }}
              aria-label={c.name}
              title={c.name}
              aria-pressed={card.borderColor === c.value}
              onClick={() => set({ borderColor: c.value })}
            />
          ))}
        </fieldset>
        <div className="row">
          <button type="button" onClick={duplicate} disabled={isEmpty(card)}>
            カードを複製
          </button>
          <button type="button" onClick={() => updateCard(selected, newCard)} disabled={isEmpty(card)}>
            カードを空にする
          </button>
        </div>

        <h2>用紙</h2>
        <label>
          カードの大きさ
          <select value={project.size} onChange={(e) => changeSize(Number(e.target.value) as CardSize)}>
            {([45, 35, 25] as const).map((s) => (
              <option key={s} value={s}>
                {SIZES[s].name} {s}mm角(1ページ{perPage(s)}枚)
              </option>
            ))}
          </select>
        </label>
        <p className="hint">{SIZES[project.size].note}</p>
        <label className="check">
          <input
            type="checkbox"
            checked={project.printEmpty}
            onChange={(e) => {
              const printEmpty = e.target.checked;
              update((p) => ({ ...p, printEmpty }));
            }}
          />
          空の枠もPDFに入れる
        </label>

        <details>
          <summary>印刷したあとの作り方</summary>
          <ol>
            <li>「実際のサイズ(100%)」で印刷する</li>
            <li>枠の外側で1枚ずつ切る</li>
            <li>間を1cm以上空けて並べ、ラミネートする</li>
            <li>周りに5mmほど余白を残して切り、けがを防ぐため角を丸くする</li>
            <li>裏に面ファスナーを付ける</li>
          </ol>
          <p className="hint">余白の分だけ仕上がりは大きくなります。お使いのブックに合うか、先に1枚で試してください。</p>
        </details>

        <h2>作業データ</h2>
        <p className="hint">
          作業内容はこのブラウザに自動保存されますが、ブラウザの設定や履歴の削除で消えることがあります。大事なカードは書き出して控えを残してください。別のPCでも読み込めます。
        </p>
        <div className="row">
          <button type="button" onClick={exportData}>
            作業データを書き出す
          </button>
          <button type="button" onClick={() => dataInput.current?.click()}>
            読み込む
          </button>
          <button type="button" onClick={reset}>
            最初から作る
          </button>
        </div>

        <p className="note">
          画像はこの端末の中だけで処理し、外部には送信しません。写真はこのブラウザと、書き出したファイルに残ります。共用のPCでは、終わったら「最初から作る」で消し、タブを閉じてください。
        </p>
      </aside>

      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="images"
        onChange={(e) => {
          const { index, replace } = pickTarget.current;
          void addFiles(index, [...(e.target.files ?? [])], replace);
          e.target.value = '';
        }}
      />
      <input
        ref={dataInput}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="data"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importData(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}
