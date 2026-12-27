/* 에셋 로더 — public/assets 의 매니페스트와 이미지를 불러온다. */

export const ASSET_ROOT = 'public/assets/';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`이미지를 불러오지 못했습니다: ${src}`));
    img.src = src;
  });
}

export class Assets {
  constructor(root = ASSET_ROOT) {
    this.root = root;
    this.heroesMeta = null;
    this.vfxMeta = null;
    this.images = new Map();
    this.tintCache = new Map();
    this.loadedBytes = 0;
  }

  url(rel) { return this.root + rel; }

  async load(onProgress) {
    const [heroesMeta, vfxMeta] = await Promise.all([
      fetch(this.url('heroes/heroes.json')).then((r) => r.json()),
      fetch(this.url('vfx/vfx.json')).then((r) => r.json()),
    ]);
    this.heroesMeta = heroesMeta;
    this.vfxMeta = vfxMeta;

    const list = [];
    for (const id of Object.keys(heroesMeta.heroes)) {
      list.push(heroesMeta.heroes[id].file);
      list.push(heroesMeta.heroes[id].portrait);
    }
    for (const id of Object.keys(vfxMeta)) list.push(vfxMeta[id].file);
    // 자주 쓰는 아이콘
    for (const icon of ['fireball', 'lightning', 'sword', 'staremblem', 'chip', 'balloon', 'gamepad', 'map', 'heart', 'wingboots']) {
      list.push(`icons/${icon}.png`);
    }
    let done = 0;
    await Promise.all(list.map(async (rel) => {
      try {
        const img = await loadImage(this.url(rel));
        this.images.set(rel, img);
      } catch (e) {
        console.warn(e);
      }
      done += 1;
      if (onProgress) onProgress(done / list.length);
    }));
    return this;
  }

  img(rel) {
    if (!this.images.has(rel)) {
      const img = new Image();
      img.src = this.url(rel);
      this.images.set(rel, img);
    }
    return this.images.get(rel);
  }

  /**
   * 수호자용: 히어로 시트를 명도 기준으로 다시 칠한 오프스크린 캔버스.
   * 원본 색(파랑·보라 등)을 지우고 tint 색 계열의 단색 램프(그림자 → tint → 하이라이트)로 매핑해
   * 탑의 '수호자'가 한 팔레트(진홍·호박·금)로 통일되게 보이도록 한다.
   */
  tintedHero(heroId, tint, strength = 0.85) {
    const key = `${heroId}|${tint}|${strength}`;
    if (this.tintCache.has(key)) return this.tintCache.get(key);
    const img = this.img(this.heroesMeta.heroes[heroId].file);
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    try {
      const image = g.getImageData(0, 0, w, h);
      const d = image.data;
      const tr = parseInt(tint.slice(1, 3), 16), tg = parseInt(tint.slice(3, 5), 16), tb = parseInt(tint.slice(5, 7), 16);
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
        let r, gg, b;
        if (lum < 0.58) {
          const k = 0.30 + (lum / 0.58) * 0.70;
          r = tr * k; gg = tg * k; b = tb * k;
        } else {
          const k = ((lum - 0.58) / 0.42) * strength;
          r = tr + (255 - tr) * k * 0.72;
          gg = tg + (232 - tg) * k * 0.72;
          b = tb + (196 - tb) * k * 0.72;
        }
        d[i] = r; d[i + 1] = gg; d[i + 2] = b;
      }
      g.putImageData(image, 0, 0);
    } catch (e) { /* getImageData 실패 시 원본 유지 */ }
    this.tintCache.set(key, c);
    return c;
  }
}
