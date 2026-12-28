const MAX_SIDE = 1600;
const cache = new Map<string, Promise<HTMLImageElement>>();

function load(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth ? resolve(img) : reject(new Error('画像の大きさがわかりません。')));
    img.onerror = () => reject(new Error('画像を読み込めません。'));
    img.src = src;
  });
}

export function loadImage(dataUrl: string) {
  let promise = cache.get(dataUrl);
  if (!promise) {
    promise = load(dataUrl);
    cache.set(dataUrl, promise);
  }
  return promise;
}

/** 印刷に十分な大きさへ縮小し、保存用のデータURLにする */
export async function importImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const vector = file.type === 'image/svg+xml';
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = vector ? MAX_SIDE / longest : Math.min(1, MAX_SIDE / longest);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    // 写真はJPEG、透過の可能性がある画像はPNGで保持する
    return file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.92) : canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
