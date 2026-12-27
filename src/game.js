/*
 * 순위탑: Rank Spire — Canvas 2D 액션 로그라이트 엔진
 *  - 층(수호자) 1개 = 한 화면 아레나. 5층(보스)까지 오른다.
 *  - 조작: WASD/방향키 이동 · Space 대시 · J/좌클릭 검풍 · K 파이어볼 · L 낙뢰 · I 성광
 *          모바일: 왼쪽 가상 스틱 + 오른쪽 스킬 버튼
 *  - 약점 룬: 그 수호자를 가장 적게 부른 AI 서페이스의 룬(matrix 변환). 실드에 약점 룬으로
 *    맞히면 실드가 2.4배 빠르게 깨지고, 실드가 깨지면 1.5초간 무방비(피해 1.5배).
 */

import { RUNES, summarizeRelics } from './data-adapter.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
const norm = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };

export const HEROES = {
  knight: {
    id: 'knight', name: '기사', title: '굳건한 방벽', desc: '최대 체력 +15%, 받는 피해 −10%',
    maxHp: 130, maxMp: 100, mpRegen: 7.0, speed: 232, dashCd: 1.15,
    steelMul: 1.15, skillMul: 1.0, dmgTakenMul: 0.90, attackSpeed: 1.0,
  },
  wuxia: {
    id: 'wuxia', name: '협객', title: '바람의 발놀림', desc: '이동 속도 +12%, 대시 재사용 대기 −25%',
    maxHp: 112, maxMp: 100, mpRegen: 7.5, speed: 262, dashCd: 0.85,
    steelMul: 1.0, skillMul: 1.0, dmgTakenMul: 1.0, attackSpeed: 1.05,
  },
  cheonma: {
    id: 'cheonma', name: '천마', title: '타오르는 술식', desc: '스킬 피해 +20%, 마나 재생 +25%',
    maxHp: 108, maxMp: 120, mpRegen: 9.2, speed: 238, dashCd: 1.05,
    steelMul: 1.0, skillMul: 1.2, dmgTakenMul: 1.0, attackSpeed: 1.0,
  },
};
export const HERO_ORDER = ['knight', 'wuxia', 'cheonma'];

/* 스킬 정의 (밸런스 수치는 게임 자체 규칙) */
export const SKILLS = {
  slash: { id: 'slash', key: 'J', name: '검풍', cost: 0, cd: 0.30 },
  fire: { id: 'fire', key: 'K', name: '파이어볼', cost: 18, cd: 0.55 },
  bolt: { id: 'bolt', key: 'L', name: '낙뢰', cost: 32, cd: 2.0 },
  holy: { id: 'holy', key: 'I', name: '성광', cost: 20, cd: 2.8 },
  dash: { id: 'dash', key: 'Space', name: '대시', cost: 0, cd: 1.15 },
};

const WARDEN_TINTS = ['#b3362f', '#a3612a', '#8c1f3a', '#9c5a22'];

export class Game {
  constructor({ canvas, backdrop, assets, audio, hooks = {} }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.backdrop = backdrop;
    this.bctx = backdrop ? backdrop.getContext('2d') : null;
    this.assets = assets;
    this.audio = audio;
    this.hooks = hooks;

    this.screen = 'title'; // 'title' | 'play'
    this.paused = false;
    this.time = 0;
    this.run = null;
    this.floor = null;
    this.lastTs = 0;

    this.vfx = [];
    this.floaters = [];
    this.hazards = [];
    this.projectiles = [];
    this.shards = [];
    this.decor = { embers: [], dust: [] };
    this.shake = 0;
    this.hitStop = 0;
    this.flash = 0;

    this.input = {
      keys: new Set(),
      joy: { active: false, x: 0, y: 0 },
      pointer: { x: 0, y: 0, active: false, lastMove: -99, down: false },
    };
    this.touchMode = false;

    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.bindInput();
    this.initBackdropDecor();
  }

  /* ================================================================ 레이아웃 */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.W = w; this.H = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.backdrop) {
      this.backdrop.width = Math.round(w * dpr);
      this.backdrop.height = Math.round(h * dpr);
      this.backdrop.style.width = `${w}px`;
      this.backdrop.style.height = `${h}px`;
      this.bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    this.mobile = w < 700;
    this.unit = clamp(Math.min(w, h) / 640, 0.66, 1.2);
    this.bounds = this.mobile
      ? { x0: 8, y0: 198, x1: w - 8, y1: h - 236 }
      : { x0: 44, y0: 148, x1: w - 44, y1: h - 104 };
    if (this.bounds.y1 - this.bounds.y0 < 220) this.bounds.y1 = this.bounds.y0 + 220;
    this.buildArenaBg();
    this.buildBackdropStatic();
    this.initArenaDecor();
    // 화면 크기가 바뀌면 플레이어·수호자를 아레나 안으로 재배치
    if (this.player && this.floor) this.keepInBounds(this.player);
    if (this.warden) this.keepInBounds(this.warden);
  }

  initBackdropDecor() {
    this.decor.embers = Array.from({ length: 46 }, () => ({
      x: Math.random(), y: Math.random(), s: rand(1, 3), v: rand(0.012, 0.045), p: rand(0, TAU), drift: rand(-0.012, 0.012),
    }));
  }

  /* ================================================================ 아레나 배경 */
  buildArenaBg() {
    const { W, H, bounds: b } = this;
    const c = document.createElement('canvas');
    c.width = Math.round(W * this.dpr); c.height = Math.round(H * this.dpr);
    const g = c.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = '#080605';
    g.fillRect(0, 0, W, H);
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const cx = b.x0 + w / 2, cy = b.y0 + h / 2;
    // 바닥: 따뜻한 흑갈색
    const grad = g.createRadialGradient(cx, cy - h * 0.05, 10, cx, cy, Math.max(w, h) * 0.62);
    grad.addColorStop(0, '#3c2a1c');
    grad.addColorStop(0.55, '#261a12');
    grad.addColorStop(1, '#140d09');
    g.fillStyle = grad;
    this.roundRect(g, b.x0, b.y0, w, h, 22 * this.unit);
    g.fill();
    // 석판 격자
    g.save();
    this.roundRect(g, b.x0, b.y0, w, h, 22 * this.unit);
    g.clip();
    g.strokeStyle = 'rgba(203,162,75,0.10)';
    g.lineWidth = 1;
    const tile = 72 * this.unit;
    for (let x = b.x0 - h; x < b.x1 + h; x += tile) {
      g.beginPath(); g.moveTo(x, b.y0); g.lineTo(x + h, b.y1); g.stroke();
      g.beginPath(); g.moveTo(x + h, b.y0); g.lineTo(x, b.y1); g.stroke();
    }
    // 중앙 원형 제단
    g.strokeStyle = 'rgba(203,162,75,0.28)';
    g.lineWidth = 2;
    for (const r of [0.34, 0.37, 0.50]) {
      g.beginPath(); g.arc(cx, cy, Math.min(w, h) * r, 0, TAU); g.stroke();
    }
    // 가장자리 어둠
    const vg = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.35, cx, cy, Math.max(w, h) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(4,3,2,0.72)');
    g.fillStyle = vg;
    g.fillRect(b.x0, b.y0, w, h);
    g.restore();
    // 테두리 (진홍 + 금)
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(179,36,44,0.55)';
    this.roundRect(g, b.x0 + 1.5, b.y0 + 1.5, w - 3, h - 3, 22 * this.unit); g.stroke();
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(203,162,75,0.75)';
    this.roundRect(g, b.x0 + 7, b.y0 + 7, w - 14, h - 14, 18 * this.unit); g.stroke();
    // 모서리 장식
    g.fillStyle = 'rgba(203,162,75,0.85)';
    const cs = 9 * this.unit;
    for (const [px, py] of [[b.x0 + 16, b.y0 + 16], [b.x1 - 16, b.y0 + 16], [b.x0 + 16, b.y1 - 16], [b.x1 - 16, b.y1 - 16]]) {
      g.save(); g.translate(px, py); g.rotate(Math.PI / 4); g.fillRect(-cs / 2, -cs / 2, cs, cs); g.restore();
    }
    this.arenaBg = c;
  }

  initArenaDecor() {
    if (!this.bounds) return;
    const b = this.bounds;
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    // 네 모서리 횃불 위치
    this.torches = [
      { x: b.x0 + 34 * this.unit, y: b.y0 + 34 * this.unit, p: 0.3 },
      { x: b.x1 - 34 * this.unit, y: b.y0 + 34 * this.unit, p: 1.7 },
      { x: b.x0 + 34 * this.unit, y: b.y1 - 34 * this.unit, p: 3.1 },
      { x: b.x1 - 34 * this.unit, y: b.y1 - 34 * this.unit, p: 4.4 },
    ];
    this.centerPt = { x: b.x0 + w / 2, y: b.y0 + h / 2 };
    if (!this.decor.dust.length) {
      this.decor.dust = Array.from({ length: 24 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.8, 2), v: rand(0.004, 0.012), p: rand(0, TAU) }));
    }
  }

  roundRect(g, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
  }

  /* ================================================================ 타이틀 배경 */
  buildBackdropStatic() {
    if (!this.backdrop) return;
    const { W, H } = this;
    const c = document.createElement('canvas');
    c.width = Math.round(W * this.dpr); c.height = Math.round(H * this.dpr);
    const g = c.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // 하늘: 짙은 재에서 아궁이 빛으로
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0b0706');
    sky.addColorStop(0.55, '#1a100c');
    sky.addColorStop(1, '#2a1710');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // 별
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W, y = rnd() * H * 0.6, r = rnd() * 1.3 + 0.2;
      g.fillStyle = `rgba(243,217,143,${0.15 + rnd() * 0.5})`;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    // 붉은 달
    const mx = W * 0.76, my = H * 0.20, mr = Math.max(46, Math.min(W, H) * 0.105);
    const halo = g.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 2.6);
    halo.addColorStop(0, 'rgba(232,83,94,0.30)');
    halo.addColorStop(0.5, 'rgba(232,83,94,0.08)');
    halo.addColorStop(1, 'rgba(232,83,94,0)');
    g.fillStyle = halo; g.beginPath(); g.arc(mx, my, mr * 2.6, 0, TAU); g.fill();
    const moon = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
    moon.addColorStop(0, '#f6e2b6'); moon.addColorStop(0.7, '#d99a6b'); moon.addColorStop(1, '#a8473f');
    g.fillStyle = moon; g.beginPath(); g.arc(mx, my, mr, 0, TAU); g.fill();
    g.fillStyle = 'rgba(120,50,40,0.25)';
    for (const [ox, oy, rr] of [[-0.3, -0.15, 0.22], [0.25, 0.2, 0.16], [0.05, -0.4, 0.1]]) {
      g.beginPath(); g.arc(mx + ox * mr, my + oy * mr, rr * mr, 0, TAU); g.fill();
    }
    // 탑 실루엣 (뒤 → 앞)
    const baseY = H * 0.93;
    const drawSpire = (cx, topY, widthBottom, widthTop, color, windowAlpha) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(cx - widthBottom / 2, baseY);
      g.lineTo(cx - widthTop / 2, topY + widthTop * 0.4);
      g.lineTo(cx - widthTop * 0.62, topY + widthTop * 0.4);
      g.lineTo(cx - widthTop * 0.62, topY + widthTop * 0.15); // 성곽
      g.lineTo(cx - widthTop * 0.36, topY + widthTop * 0.15);
      g.lineTo(cx - widthTop * 0.36, topY);
      g.lineTo(cx + widthTop * 0.36, topY);
      g.lineTo(cx + widthTop * 0.36, topY + widthTop * 0.15);
      g.lineTo(cx + widthTop * 0.62, topY + widthTop * 0.15);
      g.lineTo(cx + widthTop * 0.62, topY + widthTop * 0.4);
      g.lineTo(cx + widthTop / 2, topY + widthTop * 0.4);
      g.lineTo(cx + widthBottom / 2, baseY);
      g.closePath(); g.fill();
      // 창문
      const rows = Math.floor((baseY - topY) / (widthTop * 0.8));
      for (let i = 1; i < rows; i++) {
        const y = baseY - i * (baseY - topY) / rows - widthTop * 0.2;
        const frac = i / rows;
        const ww = widthTop + (widthBottom - widthTop) * frac;
        const cols = Math.max(1, Math.floor(ww / (widthTop * 0.55)));
        for (let k = 0; k < cols; k++) {
          if (rnd() < 0.42) {
            const wx = cx - ww / 2 + (k + 0.5) * ww / cols;
            g.fillStyle = `rgba(255,160,70,${windowAlpha * (0.45 + rnd() * 0.55)})`;
            g.fillRect(wx - 2.5, y - 5, 5, 9);
          }
        }
      }
    };
    drawSpire(W * 0.14, H * 0.42, W * 0.26, W * 0.10, '#140d0a', 0.5);
    drawSpire(W * 0.90, H * 0.36, W * 0.30, W * 0.12, '#130c09', 0.45);
    // 안개 띠
    g.fillStyle = 'rgba(200,120,80,0.05)';
    for (let i = 0; i < 4; i++) g.fillRect(0, H * (0.6 + i * 0.08), W, H * 0.035);
    // 중앙 대탑
    const spireX = W * 0.5;
    drawSpire(spireX, H * 0.10, W * 0.34, W * 0.115, '#0d0807', 0.85);
    // 대탑의 아치형 대문 (진홍빛)
    g.fillStyle = 'rgba(179,36,44,0.65)';
    const dw = W * 0.05, dh = H * 0.11;
    g.beginPath();
    g.moveTo(spireX - dw / 2, baseY - dh * 0.6);
    g.lineTo(spireX - dw / 2, baseY - dh);
    g.quadraticCurveTo(spireX, baseY - dh * 1.55, spireX + dw / 2, baseY - dh);
    g.lineTo(spireX + dw / 2, baseY - dh * 0.6);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(203,162,75,0.8)'; g.lineWidth = 3; g.stroke();
    // 앞쪽 언덕
    g.fillStyle = '#050403';
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, H * 0.90);
    g.quadraticCurveTo(W * 0.25, H * 0.86, W * 0.5, H * 0.92);
    g.quadraticCurveTo(W * 0.75, H * 0.87, W, H * 0.90);
    g.lineTo(W, H);
    g.closePath(); g.fill();
    // 좌우 어둠
    const edge = g.createLinearGradient(0, 0, W, 0);
    edge.addColorStop(0, 'rgba(5,4,3,0.85)'); edge.addColorStop(0.25, 'rgba(5,4,3,0)');
    edge.addColorStop(0.75, 'rgba(5,4,3,0)'); edge.addColorStop(1, 'rgba(5,4,3,0.85)');
    g.fillStyle = edge; g.fillRect(0, 0, W, H);
    this.bdStatic = c;
  }

  renderBackdrop(dt) {
    if (!this.bctx || !this.bdStatic) return;
    const { W, H, bctx: g } = this;
    g.clearRect(0, 0, W, H);
    g.drawImage(this.bdStatic, 0, 0, W, H);
    // 흔들리는 불씨
    for (const e of this.decor.embers) {
      e.y -= e.v * dt; e.x += Math.sin(this.time * 0.7 + e.p) * e.drift * dt * 10;
      if (e.y < -0.02) { e.y = 1.02; e.x = Math.random(); }
      const px = e.x * W, py = e.y * H;
      const a = 0.35 + 0.35 * Math.sin(this.time * 3 + e.p);
      g.fillStyle = `rgba(255,150,70,${Math.max(0, a)})`;
      g.beginPath(); g.arc(px, py, e.s, 0, TAU); g.fill();
    }
    // 달 주위 연기
    g.fillStyle = `rgba(200,110,70,${0.045 + 0.02 * Math.sin(this.time * 0.6)})`;
    g.beginPath(); g.ellipse(W * 0.72 + Math.sin(this.time * 0.1) * 30, H * 0.24, W * 0.2, H * 0.03, 0, 0, TAU); g.fill();
  }

  /* ================================================================ 입력 */
  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
        return;
      }
      const c = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(c)) e.preventDefault();
      this.input.keys.add(c);
      if (this.screen !== 'play' || this.paused) return;
      if (c === 'KeyJ' || c === 'KeyZ') this.trySlash();
      else if (c === 'KeyK' || c === 'KeyX') this.tryFire();
      else if (c === 'KeyL' || c === 'KeyC') this.tryBolt();
      else if (c === 'KeyI' || c === 'KeyV') this.tryHoly();
      else if (c === 'Space') this.tryDash();
    });
    window.addEventListener('keyup', (e) => this.input.keys.delete(e.code));
    window.addEventListener('blur', () => this.input.keys.clear());

    const onMove = (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.input.pointer.x = e.clientX - r.left;
      this.input.pointer.y = e.clientY - r.top;
      this.input.pointer.active = true;
      this.input.pointer.lastMove = this.time;
    };
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { this.touchMode = true; return; }
      onMove(e);
      this.input.pointer.down = true;
      if (this.screen === 'play' && !this.paused) this.trySlash();
    });
    this.canvas.addEventListener('pointerup', () => { this.input.pointer.down = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** DOM 버튼·터치 컨트롤에서 호출 */
  pressSkill(id) {
    if (this.screen !== 'play' || this.paused) return;
    if (id === 'slash') this.trySlash();
    else if (id === 'fire') this.tryFire();
    else if (id === 'bolt') this.tryBolt();
    else if (id === 'holy') this.tryHoly();
    else if (id === 'dash') this.tryDash();
  }

  setJoystick(active, dx = 0, dy = 0) {
    this.input.joy.active = active;
    if (active) { this.input.joy.x = dx; this.input.joy.y = dy; }
    else { this.input.joy.x = 0; this.input.joy.y = 0; }
  }

  moveVector() {
    const k = this.input.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (this.input.joy.active) { x += this.input.joy.x; y += this.input.joy.y; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y, len: Math.min(1, len) };
  }

  pointerAimActive() {
    return !this.touchMode && this.input.pointer.active && (this.time - this.input.pointer.lastMove) < 5;
  }

  aimDirection() {
    const p = this.player;
    if (!p) return { x: 1, y: 0 };
    if (this.pointerAimActive()) {
      const dx = this.input.pointer.x - p.x, dy = this.input.pointer.y - (p.y - 50 * this.unit);
      if (Math.hypot(dx, dy) > 6) return norm(dx, dy);
    }
    const near = this.nearestEnemy(p.x, p.y);
    if ((this.touchMode || this.input.joy.active) && near) {
      const dx = near.x - p.x, dy = near.y - (p.y - 40 * this.unit);
      if (Math.hypot(dx, dy) > 4) return norm(dx, dy);
    }
    const mv = this.moveVector();
    if (mv.len > 0.2) return norm(mv.x, mv.y);
    return p.face || { x: 1, y: 0 };
  }

  /* ================================================================ 런 시작 */
  startRun(tower, heroId) {
    this.tower = tower;
    this.heroId = HEROES[heroId] ? heroId : 'knight';
    this.player = null; this.warden = null; this.floor = null;
    this.vfx = []; this.floaters = []; this.hazards = []; this.projectiles = []; this.shards = [];
    this.relicStats = null;
    this.run = {
      tower, heroId: this.heroId, floorIndex: 0, relics: [], time: 0, kills: 0,
      cleared: [], startedAt: performance.now(), victory: false,
    };
    this.screen = 'play';
    this.paused = false;
  }

  startFloor(index) {
    const tower = this.tower;
    const run = this.run;
    const model = tower.floors[index];
    if (!model) return;
    run.floorIndex = index;
    const hero = HEROES[this.heroId];
    const stats = summarizeRelics(run.relics);
    this.relicStats = stats;

    const b = this.bounds;
    const cx = (b.x0 + b.x1) / 2, cy = b.y0 + (b.y1 - b.y0) * 0.5;

    // 플레이어 (층마다 체력 일부 회복, 마나 절반 이상 충전)
    if (!this.player) {
      const maxHp = hero.maxHp + stats.bonusMaxHp;
      this.player = {
        x: cx, y: b.y1 - 70 * this.unit, r: 18 * this.unit,
        hp: maxHp, maxHp, mp: hero.maxMp, maxMp: hero.maxMp,
        face: { x: 0, y: -1 }, dirIdx: 2,
        dashT: 0, dashCd: 0, dashDir: { x: 0, y: -1 }, invulnT: 0,
        attackCd: 0, fireCd: 0, boltCd: 0, holyCd: 0,
        combo: 0, comboT: 0, atkAnim: 0, castAnim: 0, hitAnim: 0,
        animName: 'idle', animT: 0, dead: false, deadT: 0, hurtFlash: 0,
      };
    } else {
      this.player.maxHp = hero.maxHp + stats.bonusMaxHp;
      if (index > 0) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.player.maxHp * 0.30);
        this.player.mp = Math.min(this.player.maxMp, this.player.mp + this.player.maxMp * 0.5);
      }
      this.player.x = cx; this.player.y = b.y1 - 70 * this.unit;
      this.player.dead = false; this.player.deadT = 0; this.player.dashT = 0; this.player.invulnT = 0.8;
      this.player.atkAnim = 0; this.player.castAnim = 0; this.player.hitAnim = 0;
    }

    // 수호자
    const fm = model;
    const mv = fm.movement;
    const wd = fm.warden;
    let maxHp;
    if (fm.isBoss) maxHp = Math.round((1100 + 26 * fm.scoreGap) * mv.hpMul);
    else maxHp = Math.round((340 + 16 * fm.scoreGap) * mv.hpMul * (1 + 0.06 * index));
    const shieldMax = fm.isBoss ? 110 : Math.round(62 * mv.shieldMul);
    const statsSortedDesc = fm.surfaceStats.slice().sort((a, c) => c.ratio - a.ratio);
    const bossRunes = [];
    for (const s of statsSortedDesc) if (!bossRunes.includes(s.rune)) bossRunes.push(s.rune);
    const bossPatterns = [bossRunes[0] || wd.patternId, bossRunes[1] || bossRunes[0] || wd.patternId, bossRunes[2] || bossRunes[0] || wd.patternId];
    const heroSheetId = ['knight', 'wuxia', 'cheonma'][index % 3];

    this.warden = {
      kind: 'warden', model: fm,
      sheetId: heroSheetId, tint: WARDEN_TINTS[index % WARDEN_TINTS.length],
      x: cx, y: Math.max(b.y0 + (b.y1 - b.y0) * 0.30, b.y0 + (fm.isBoss ? 150 : 112) * this.unit + 60 * this.unit), r: (fm.isBoss ? 30 : 24) * this.unit,
      scaleMul: fm.isBoss ? 1.62 : 1.28,
      hp: maxHp, maxHp,
      shield: shieldMax, maxShield: shieldMax,
      weakRune: fm.isBoss ? (wd.phases[0] ? wd.phases[0].rune : wd.weaknessRune) : wd.weaknessRune,
      patternId: fm.isBoss ? bossPatterns[0] : wd.patternId,
      bossPatterns,
      phase: 1, isBoss: !!fm.isBoss,
      mode: 'intro', modeT: 1.15, cd: 1.0, strafeDir: Math.random() < 0.5 ? 1 : -1,
      face: { x: 0, y: 1 }, dirIdx: 0, animName: 'idle', animT: 0,
      atkAnim: 0, castAnim: 0, hitAnim: 0, hitFlash: 0, hurtCd: 0,
      dead: false, deadT: 0, burnT: 0, burnTick: 0, emberCd: 2.4, spawnCd: 6.5,
      moveSpeed: 118 * mv.speedMul, dmgMul: mv.dmgMul * (fm.isBoss ? 0.9 : 1),
    };

    this.floor = {
      model: fm, index, isBoss: !!fm.isBoss,
      time: 0, introT: 1.6, cleared: false, clearT: 0, failed: false, failT: 0,
      maxShards: [0, 1, 2, 2, 0][Math.min(index, 4)] || 0, respawnT: 8,
    };
    this.vfx = []; this.floaters = []; this.hazards = []; this.projectiles = []; this.shards = [];
    this.shake = 0; this.hitStop = 0; this.flash = 0;
    if (this.floor.maxShards > 0) {
      for (let i = 0; i < this.floor.maxShards; i++) this.spawnShard();
    }
    this.audio.bgm(fm.isBoss ? 'boss' : 'floor');
    this.audio.play(fm.isBoss ? 'bossroar' : 'portalwarp', { volume: 0.55 });
    this.spawnVfx('portal_swirl', this.warden.x, this.warden.y - 40 * this.unit, { scale: 1.5, life: 1.0 });
    this.spawnVfx('golden_buff_rings', this.player.x, this.player.y - 46 * this.unit, { scale: 1.1, life: 0.8 });
  }

  applyRelics() {
    if (!this.run || !this.player) return;
    const hero = HEROES[this.heroId];
    const stats = summarizeRelics(this.run.relics);
    this.relicStats = stats;
    const prevMax = this.player.maxHp;
    this.player.maxHp = hero.maxHp + stats.bonusMaxHp;
    if (this.player.maxHp > prevMax) this.player.hp += this.player.maxHp - prevMax;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp);
  }

  /* ================================================================ 스킬 */
  nearestEnemy(x, y) {
    let best = null, bd = Infinity;
    const cands = [];
    if (this.warden && !this.warden.dead) cands.push(this.warden);
    for (const s of this.shards) if (!s.dead) cands.push(s);
    for (const e of cands) {
      const d = dist2(x, y, e.x, e.y - 40 * this.unit);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  manaWarn(p) {
    // 마나가 부족할 때: 안내 문구·소리는 0.9초에 한 번만
    if (this.time - (p.manaWarnT ?? -9) < 1.5) return;
    p.manaWarnT = this.time;
    this.audio.play('error', { volume: 0.22 });
    this.floater(p.x, p.y - 124 * this.unit, '마나 부족', '#9f8f7a', 13);
  }

  setFacing(aim) {
    const p = this.player;
    p.face = aim;
    p.dirIdx = dirFromVec(aim.x, aim.y);
  }

  trySlash() {
    const p = this.player;
    if (!p || p.dead || this.floor.cleared || this.paused) return false;
    if (p.attackCd > 0 || p.dashT > 0) return false;
    const hero = HEROES[this.heroId];
    const st = this.relicStats;
    const aim = this.aimDirection();
    this.setFacing(aim);
    if (p.comboT > 0) p.combo = (p.combo + 1) % 3; else p.combo = 0;
    p.comboT = 1.0;
    p.attackCd = SKILLS.slash.cd / (hero.attackSpeed * st.attackSpeedMul);
    p.atkAnim = 0.36;
    const heavy = p.combo === 2;
    const range = (heavy ? 114 : 94) * this.unit;
    const half = heavy ? 1.42 : 1.12;
    const dmg = 17 * (heavy ? 1.55 : 1) * hero.steelMul * st.steelDmgMul;
    const angle = Math.atan2(aim.y, aim.x);
    const vfxId = heavy ? 'slash_cross' : (p.combo === 1 ? 'slash_diagonal' : 'slash_horizontal');
    this.spawnVfx(vfxId, p.x + aim.x * 50 * this.unit, p.y - 52 * this.unit + aim.y * 34 * this.unit, {
      rot: angle, flipY: Math.cos(angle) < 0, scale: (heavy ? 1.55 : 1.3) * (heavy ? 1.15 : 1), life: 0.34,
    });
    this.audio.play('swing', { volume: 0.6, rate: rand(0.92, 1.12) });
    const hitAny = this.damageEnemiesInArc(p.x, p.y - 40 * this.unit, aim, range, half, dmg, 'steel', { knock: 130 * this.unit });
    if (hitAny) this.hitStop = Math.max(this.hitStop, 0.03);
    return true;
  }

  tryFire() {
    const p = this.player;
    if (!p || p.dead || this.floor.cleared) return false;
    if (p.fireCd > 0 || p.dashT > 0) return false;
    if (p.mp < SKILLS.fire.cost) { this.manaWarn(p); return false; }
    const hero = HEROES[this.heroId];
    const st = this.relicStats;
    const aim = this.aimDirection();
    this.setFacing(aim);
    p.mp -= SKILLS.fire.cost;
    p.fireCd = SKILLS.fire.cd;
    p.castAnim = 0.4;
    this.projectiles.push({
      team: 'player', kind: 'fireball', x: p.x + aim.x * 36 * this.unit, y: p.y - 46 * this.unit + aim.y * 16 * this.unit,
      vx: aim.x * 560 * this.unit, vy: aim.y * 560 * this.unit, r: 15 * this.unit,
      dmg: 26 * hero.skillMul * st.skillDmgMul, rune: 'fire', life: 1.5, t: 0,
      rot: Math.atan2(aim.y, aim.x),
    });
    this.audio.play('flamestorm', { volume: 0.45, rate: 1.25 });
    return true;
  }

  tryBolt() {
    const p = this.player;
    if (!p || p.dead || this.floor.cleared) return false;
    if (p.boltCd > 0 || p.dashT > 0) return false;
    if (p.mp < SKILLS.bolt.cost) { this.manaWarn(p); return false; }
    const hero = HEROES[this.heroId];
    const st = this.relicStats;
    p.mp -= SKILLS.bolt.cost;
    p.boltCd = SKILLS.bolt.cd;
    p.castAnim = 0.45;
    let tx, ty;
    if (this.pointerAimActive()) { tx = this.input.pointer.x; ty = this.input.pointer.y; }
    else { const e = this.nearestEnemy(p.x, p.y); if (e) { tx = e.x; ty = e.y; } else { tx = p.x; ty = p.y - 100 * this.unit; } }
    tx = clamp(tx, this.bounds.x0 + 20, this.bounds.x1 - 20);
    ty = clamp(ty, this.bounds.y0 + 20, this.bounds.y1 - 20);
    const aim = norm(tx - p.x, ty - (p.y - 40 * this.unit));
    this.setFacing(aim);
    this.hazards.push({
      kind: 'circle', team: 'player', x: tx, y: ty, r: 82 * this.unit, warn: 0.22, t: 0, done: false,
      dmg: 40 * hero.skillMul * st.skillDmgMul, rune: 'lightning', vfx: 'lightning_strike', vfxScale: 1.55,
      sfx: 'thunderstrike', chain: true,
    });
    this.audio.play('lightning', { volume: 0.5 });
    return true;
  }

  tryHoly() {
    const p = this.player;
    if (!p || p.dead || this.floor.cleared) return false;
    if (p.holyCd > 0 || p.dashT > 0) return false;
    if (p.mp < SKILLS.holy.cost) { this.manaWarn(p); return false; }
    const hero = HEROES[this.heroId];
    const st = this.relicStats;
    p.mp -= SKILLS.holy.cost;
    p.holyCd = SKILLS.holy.cd;
    p.castAnim = 0.5;
    this.hazards.push({
      kind: 'circle', team: 'player', x: p.x, y: p.y - 30 * this.unit, r: 104 * this.unit, warn: 0.12, t: 0, done: false,
      dmg: 24 * hero.skillMul * st.skillDmgMul, rune: 'holy', vfx: 'holy_light_pillar', vfxScale: 1.6,
      sfx: 'purifybell', heal: 14, knock: 150 * this.unit,
    });
    return true;
  }

  tryDash() {
    const p = this.player;
    if (!p || p.dead || this.floor.cleared) return false;
    if (p.dashCd > 0 || p.dashT > 0) return false;
    const hero = HEROES[this.heroId];
    const st = this.relicStats;
    const mv = this.moveVector();
    let dir = mv.len > 0.25 ? norm(mv.x, mv.y) : p.face;
    if (!dir) dir = { x: 0, y: -1 };
    p.dashDir = dir;
    p.dashT = 0.16;
    p.dashCd = SKILLS.dash.cd * hero.dashCd * st.dashCdMul;
    p.invulnT = Math.max(p.invulnT, 0.34);
    this.setFacing(dir);
    this.spawnVfx('smoke_cloud', p.x, p.y - 40 * this.unit, { scale: 0.85, life: 0.4 });
    this.audio.play('dash', { volume: 0.6 });
    return true;
  }

  /* ================================================================ 전투 계산 */
  damageEnemiesInArc(x, y, aim, range, half, dmg, rune, opts = {}) {
    let hit = false;
    const ang = Math.atan2(aim.y, aim.x);
    const targets = [];
    if (this.warden && !this.warden.dead) targets.push(this.warden);
    for (const s of this.shards) if (!s.dead) targets.push(s);
    for (const e of targets) {
      const ex = e.x, ey = e.y - (e.kind === 'warden' ? 46 * this.unit : 20 * this.unit);
      const d = Math.hypot(ex - x, ey - y);
      if (d > range + e.r) continue;
      const a = Math.atan2(ey - y, ex - x);
      if (Math.abs(angDiff(a, ang)) > half + Math.min(0.4, e.r / Math.max(40, d))) continue;
      // 근접 판정 시 실제 거리(발 위치)도 여유 있게
      hit = true;
      if (e.kind === 'warden') this.hitWarden(dmg, rune, opts);
      else this.hitShard(e, dmg);
      if (opts.knock) { const k = norm(e.x - this.player.x, e.y - this.player.y); e.kx = k.x; e.ky = k.y; e.knockT = 0.12; }
    }
    return hit;
  }

  damageEnemiesInCircle(x, y, r, dmg, rune, opts = {}) {
    let hit = false;
    if (this.warden && !this.warden.dead) {
      const d = Math.hypot(this.warden.x - x, (this.warden.y - 46 * this.unit) - y);
      if (d <= r + this.warden.r) { hit = true; this.hitWarden(dmg, rune, opts); }
    }
    for (const s of this.shards) {
      if (s.dead) continue;
      const d = Math.hypot(s.x - x, (s.y - 20 * this.unit) - y);
      if (d <= r + s.r) { hit = true; this.hitShard(s, dmg); }
    }
    return hit;
  }

  hitShard(s, dmg) {
    if (s.dead) return;
    s.hp -= dmg;
    s.hitFlash = 0.1;
    this.floater(s.x, s.y - 52 * this.unit, String(Math.round(dmg)), '#e9d7a8', 14);
    this.spawnVfx('red_spark_burst', s.x, s.y - 26 * this.unit, { scale: 0.55, life: 0.3 });
    this.audio.play('hit', { volume: 0.35, rate: 1.2 });
    if (s.hp <= 0) this.killShard(s);
  }

  killShard(s) {
    if (s.dead) return;
    s.dead = true;
    this.run.kills += 1;
    this.spawnVfx('red_spark_burst', s.x, s.y - 26 * this.unit, { scale: 0.7, life: 0.35 });
    this.spawnVfx('smoke_cloud', s.x, s.y - 20 * this.unit, { scale: 0.5, life: 0.35, alpha: 0.7 });
    const heal = this.relicStats.lifestealPerKill;
    if (heal > 0 && this.player.hp > 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.floater(this.player.x, this.player.y - 120 * this.unit, `+${heal}`, '#7fe08b', 15);
    }
  }

  hitWarden(dmg, rune, opts = {}) {
    const w = this.warden;
    if (!w || w.dead) return;
    if (w.mode === 'phaseShift' || w.mode === 'intro') {
      this.floater(w.x, w.y - 150 * this.unit, '무적', '#9f8f7a', 14);
      return;
    }
    const weakRune = w.weakRune;
    const isWeak = rune === weakRune;
    let final = dmg;
    let shieldHit = false;
    let shieldBefore = w.shield;
    if (w.shield > 0) {
      shieldHit = true;
      if (isWeak) {
        w.shield -= dmg * 2.4;
        final = dmg * 0.85;
      } else {
        w.shield -= dmg * 0.75;
        final = dmg * 0.55;
      }
      if (w.shield <= 0) { w.shield = 0; }
    } else {
      final = dmg * (isWeak ? 1.2 : 1) * (w.mode === 'stagger' ? 1.5 : 1);
    }
    if (opts.isDot) final = dmg;
    final = Math.max(1, final);
    w.hp -= final;
    w.hitFlash = 0.12;
    w.hitAnim = opts.isDot ? w.hitAnim : 0.22;

    const text = String(Math.round(final));
    if (shieldHit && isWeak) {
      this.floater(w.x + rand(-18, 18), w.y - 150 * this.unit, text, '#ffd84d', 24);
      this.floater(w.x + rand(-30, 30), w.y - 186 * this.unit, '약점!', RUNES[weakRune].color, 15);
      this.audio.play('crit', { volume: 0.55, rate: rand(0.95, 1.08) });
      this.hooks.onEvent && this.hooks.onEvent('weakHit', { rune, dmg: final });
    } else if (shieldHit) {
      this.floater(w.x + rand(-18, 18), w.y - 150 * this.unit, text, '#b8b0a4', 17);
      this.audio.play('shield', { volume: 0.35, rate: rand(0.95, 1.1) });
    } else {
      this.floater(w.x + rand(-18, 18), w.y - 150 * this.unit, text, w.mode === 'stagger' ? '#ffe9a8' : '#f2e6c8', w.mode === 'stagger' ? 24 : 19);
      this.audio.play('hit', { volume: 0.5, rate: rand(0.9, 1.12) });
    }
    if (shieldBefore > 0 && w.shield <= 0) this.breakShield(w);
    this.shake = Math.max(this.shake, shieldHit && isWeak ? 5 : 2.5);

    if (w.hp <= 0) {
      w.hp = 0;
      this.killWarden();
    } else if (w.isBoss) {
      this.checkBossPhase();
    }
  }

  breakShield(w) {
    w.mode = 'stagger';
    w.modeT = w.isBoss ? 1.25 : 1.6;
    w.cd = 0.9;
    w.atkAnim = 0; w.castAnim = 0;
    this.hazards = this.hazards.filter((h) => h.team !== 'enemy' || h.ko);
    this.spawnVfx('stun_spark', w.x, w.y - 60 * this.unit, { scale: 1.4, life: 0.5 });
    this.spawnVfx('golden_buff_rings', w.x, w.y - 40 * this.unit, { scale: 1.2, life: 0.5 });
    this.floater(w.x, w.y - 205 * this.unit, '실드 브레이크!', '#ffd84d', 26);
    this.audio.play('guardbreak', { volume: 0.8 });
    this.shake = Math.max(this.shake, 11);
    this.hitStop = Math.max(this.hitStop, 0.055);
    this.flash = Math.max(this.flash, 0.22);
    this.hooks.onEvent && this.hooks.onEvent('shieldBreak', { weakRune: w.weakRune });
  }

  checkBossPhase() {
    const w = this.warden;
    if (!w.isBoss || w.mode === 'dying') return;
    const frac = w.hp / w.maxHp;
    let next = w.phase;
    if (w.phase === 1 && frac <= 0.66) next = 2;
    else if (w.phase === 2 && frac <= 0.33) next = 3;
    if (next === w.phase) return;
    w.phase = next;
    const phases = w.model.warden.phases;
    const ph = phases[Math.min(next - 1, phases.length - 1)];
    w.weakRune = ph ? ph.rune : w.weakRune;
    w.patternId = w.bossPatterns[next - 1] || w.patternId;
    w.shield = w.maxShield;
    w.mode = 'phaseShift';
    w.modeT = 1.25;
    w.cd = 0.8;
    w.emberCd = 1.5;
    this.hazards = this.hazards.filter((h) => h.team !== 'enemy' || h.ko);
    this.projectiles = this.projectiles.filter((p) => p.team !== 'enemy');
    this.spawnVfx('rock_debris', w.x, w.y - 30 * this.unit, { scale: 2.1, life: 0.7 });
    this.spawnVfx('red_spark_burst', w.x, w.y - 80 * this.unit, { scale: 1.9, life: 0.6 });
    this.audio.play('bossroar', { volume: 0.85 });
    this.audio.play('shockwave', { volume: 0.6 });
    this.shake = Math.max(this.shake, 14);
    this.flash = Math.max(this.flash, 0.3);
    // 페이즈 격파 보상: 체력 8% 회복 + 밀쳐내기 (피해 없음)
    const p = this.player;
    if (!p.dead) {
      const h = Math.round(p.maxHp * 0.08);
      p.hp = Math.min(p.maxHp, p.hp + h);
      this.floater(p.x, p.y - 130 * this.unit, `+${h}`, '#7fe08b', 16);
    }
    const d = norm(p.x - w.x, p.y - w.y);
    p.x = clamp(p.x + d.x * 90 * this.unit, this.bounds.x0 + p.r, this.bounds.x1 - p.r);
    p.y = clamp(p.y + d.y * 90 * this.unit, this.bounds.y0 + p.r, this.bounds.y1 - p.r);
    for (let i = 0; i < 2; i++) this.spawnShard();
    this.hooks.onBossPhase && this.hooks.onBossPhase({
      phase: next, rune: w.weakRune, patternId: w.patternId,
      surface: ph ? ph.surface : null, totalPhases: phases.length || 3,
    });
  }

  killWarden() {
    const w = this.warden;
    if (!w || w.dead) return;
    w.dead = true;
    w.mode = 'dying';
    w.modeT = 1.25;
    w.atkAnim = 0; w.castAnim = 0;
    this.hazards = this.hazards.filter((h) => h.team !== 'enemy' || h.ko);
    this.projectiles = this.projectiles.filter((p) => p.team !== 'enemy');
    for (const s of this.shards) if (!s.dead) { s.dead = true; this.spawnVfx('smoke_cloud', s.x, s.y - 20 * this.unit, { scale: 0.5, life: 0.35 }); }
    this.spawnVfx('chest_sparkle', w.x, w.y - 60 * this.unit, { scale: 2.0, life: 0.9 });
    this.spawnVfx('levelup_burst', w.x, w.y - 40 * this.unit, { scale: 2.2, life: 0.8 });
    this.audio.play('levelup', { volume: 0.7 });
    this.flash = Math.max(this.flash, 0.4);
    this.shake = Math.max(this.shake, 12);
    this.hitStop = Math.max(this.hitStop, 0.09);
  }

  hurtPlayer(amount) {
    const p = this.player;
    if (!p || p.dead || p.invulnT > 0 || this.floor.cleared) return;
    const hero = HEROES[this.heroId];
    const st = this.relicStats;
    const dmg = Math.max(1, Math.round(amount * hero.dmgTakenMul * st.damageTakenMul));
    p.hp -= dmg;
    p.hurtFlash = 0.3;
    p.invulnT = 0.9;
    p.hitAnim = 0.32;
    this.floater(p.x, p.y - 130 * this.unit, `−${dmg}`, '#ff6b74', 22);
    this.audio.play('hit', { volume: 0.65, rate: 0.78 });
    this.shake = Math.max(this.shake, 8);
    this.flash = Math.max(this.flash, 0.28);
    this.hooks.onEvent && this.hooks.onEvent('playerHurt', { dmg });
    if (p.hp <= 0) {
      p.hp = 0; p.dead = true; p.deadT = 1.5;
      this.audio.play('enhancefail', { volume: 0.8 });
      this.audio.bgm('gameover');
      this.flash = Math.max(this.flash, 0.5);
    }
  }

  spawnShard() {
    if (this.shards.filter((s) => !s.dead).length >= 4) return;
    const b = this.bounds;
    const w = this.warden;
    let x = rand(b.x0 + 30, b.x1 - 30), y = rand(b.y0 + 30, b.y1 - 30);
    if (w) {
      const a = rand(0, TAU);
      x = clamp(w.x + Math.cos(a) * 70 * this.unit, b.x0 + 24, b.x1 - 24);
      y = clamp(w.y + Math.sin(a) * 70 * this.unit, b.y0 + 24, b.y1 - 24);
    }
    this.shards.push({
      kind: 'shard', x, y, r: 16 * this.unit, hp: 18, maxHp: 18, speed: 92 * this.unit,
      atkCd: 0, t: rand(0, 6), dead: false, hitFlash: 0, kx: 0, ky: 0, knockT: 0,
    });
    this.spawnVfx('red_spark_burst', x, y - 20 * this.unit, { scale: 0.5, life: 0.35 });
  }

  /* ================================================================ 위험지대·투사체 */
  spawnEnemyCircle(x, y, r, delay, dmg, color, vfxId = 'rock_debris', sfxId = 'bossslam', vfxScale = 0.95) {
    this.hazards.push({
      kind: 'circle', team: 'enemy', x: clamp(x, this.bounds.x0 + 10, this.bounds.x1 - 10),
      y: clamp(y, this.bounds.y0 + 10, this.bounds.y1 - 10), r, warn: delay, t: 0, done: false,
      dmg, vfx: vfxId, vfxScale, sfx: sfxId, color: color || '#e8535e', ko: false,
    });
  }

  spawnPool(x, y, r, dmg) {
    this.hazards.push({
      kind: 'pool', team: 'enemy', x, y, r, warn: 0.25, t: 0, done: false, life: 3.4, tick: 0,
      dmg, ko: false, color: '#ff7a3c',
    });
  }

  resolveHazard(h) {
    const p = this.player;
    if (h.team === 'player') {
      const hit = this.damageEnemiesInCircle(h.x, h.y, h.r, h.dmg, h.rune, {});
      if (h.vfx) this.spawnVfx(h.vfx, h.x, h.y, { scale: h.vfxScale || 1.4, life: 0.6 });
      if (h.sfx) this.audio.play(h.sfx, { volume: 0.6 });
      if (h.chain) {
        const w = this.warden;
        let second = null;
        if (w && !w.dead && Math.hypot(w.x - h.x, w.y - h.y) > h.r) second = w;
        for (const s of this.shards) if (!s.dead && Math.hypot(s.x - h.x, s.y - h.y) > h.r && Math.hypot(s.x - h.x, s.y - h.y) < 240 * this.unit) { second = s; break; }
        if (second) {
          this.spawnVfx('chain_lightning', second.x, second.y - 40 * this.unit, { scale: 1.0, life: 0.4 });
          if (second.kind === 'warden') this.hitWarden(h.dmg * 0.45, 'lightning', {}); else this.hitShard(second, h.dmg * 0.45);
        }
      }
      if (h.heal && p && !p.dead) {
        p.hp = Math.min(p.maxHp, p.hp + h.heal);
        this.floater(p.x, p.y - 120 * this.unit, `+${h.heal}`, '#7fe08b', 16);
      }
      this.shake = Math.max(this.shake, hit ? 6 : 2);
      return;
    }
    // 적 위험지대 → 플레이어 타격
    if (Math.hypot(p.x - h.x, (p.y - 24 * this.unit) - h.y) <= h.r + p.r * 0.4) {
      this.hurtPlayer(h.dmg * (this.warden ? this.warden.dmgMul : 1));
    }
    if (h.kind === 'circle') {
      this.spawnVfx(h.vfx || 'rock_debris', h.x, h.y, { scale: h.vfxScale || 0.9, life: 0.55 });
      this.audio.play(h.sfx || 'bossslam', { volume: 0.4 });
    }
    this.shake = Math.max(this.shake, h.kind === 'circle' ? 5 : 1.5);
  }

  /* ================================================================ 업데이트 */
  tick(now) {
    if (!this.lastTs) this.lastTs = now;
    let dt = (now - this.lastTs) / 1000;
    this.lastTs = now;
    dt = clamp(dt, 0, 0.05);
    this.time += dt;

    if (this.screen === 'title') {
      this.renderBackdrop(dt);
      return;
    }
    if (this.screen === 'play' && this.floor) {
      if (!this.paused) this.update(dt);
      this.render();
      if (this.hooks.onHud) this.hooks.onHud(this.hudState());
    }
  }

  update(dt) {
    const p = this.player, w = this.warden, fl = this.floor;
    if (!p || !w || !fl) return;
    if (this.hitStop > 0) { this.hitStop -= dt; dt *= 0.2; }
    if (!fl.cleared && !fl.failed) this.run.time += dt;
    fl.time += dt;
    if (fl.introT > 0) fl.introT -= dt;
    this.shake = Math.max(0, this.shake - dt * 40);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    if (fl.cleared) {
      fl.clearT -= dt;
      this.updateFx(dt);
      if (fl.clearT <= 0 && !fl.reported) {
        fl.reported = true;
        this.paused = true;
        this.hooks.onFloorClear && this.hooks.onFloorClear(fl.model, { time: fl.time, boss: fl.isBoss });
      }
      return;
    }
    if (fl.failed) {
      fl.failT -= dt;
      this.updateFx(dt);
      if (fl.failT <= 0 && !fl.reported) {
        fl.reported = true;
        this.paused = true;
        this.hooks.onRunEnd && this.hooks.onRunEnd({ victory: false, floorIndex: fl.index, time: this.run.time });
      }
      return;
    }

    this.updatePlayer(dt);
    this.updateWarden(dt);
    this.updateShards(dt);
    this.updateProjectiles(dt);
    this.updateHazards(dt);
    this.updateFx(dt);
    this.separatePlayer(dt);

    // 층 클리어/실패 판정
    if (w.dead) {
      w.deadT -= dt;
      if (w.deadT <= 0 && !fl.cleared) {
        fl.cleared = true; fl.clearT = 0.55;
        this.run.cleared.push({ floor: fl.index + 1, rank: fl.model.rank, name: fl.model.entity.name, time: fl.time });
      }
    }
    if (p.dead) {
      p.deadT -= dt;
      if (p.deadT <= 0 && !fl.failed) {
        fl.failed = true; fl.failT = 0.25; fl.reported = false;
      }
    }
  }

  keepInBounds(e) {
    const b = this.bounds;
    const r = e.r || 16;
    // 수호자는 키가 커서 HUD 아래로 완전히 들어오지 않도록 위쪽 여유를 더 둔다
    const topExtra = e.kind === 'warden' ? (e.isBoss ? 150 : 112) * this.unit : 0;
    e.x = clamp(e.x, b.x0 + r + 4, b.x1 - r - 4);
    e.y = clamp(e.y, b.y0 + r + 20 + topExtra, b.y1 - r - 2);
  }

  separatePlayer(dt) {
    const p = this.player, w = this.warden;
    if (!p || !w || w.dead) return;
    // 수호자 몸체와 겹치지 않게 부드럽게 밀어냄
    const dx = p.x - w.x, dy = p.y - w.y;
    const min = w.r + p.r * 0.9;
    const d = Math.hypot(dx, dy);
    if (d < min && d > 0.01) {
      const push = (min - d);
      p.x += (dx / d) * push * 0.6;
      p.y += (dy / d) * push * 0.6;
      this.keepInBounds(p);
    }
  }

  updatePlayer(dt) {
    const p = this.player, hero = HEROES[this.heroId], st = this.relicStats;
    const b = this.bounds;
    // 쿨다운
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.fireCd = Math.max(0, p.fireCd - dt);
    p.boltCd = Math.max(0, p.boltCd - dt);
    p.holyCd = Math.max(0, p.holyCd - dt);
    p.comboT = Math.max(0, p.comboT - dt);
    p.atkAnim = Math.max(0, p.atkAnim - dt);
    p.castAnim = Math.max(0, p.castAnim - dt);
    p.hitAnim = Math.max(0, p.hitAnim - dt);
    p.invulnT = Math.max(0, p.invulnT - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    if (!p.dead) p.mp = Math.min(p.maxMp, p.mp + hero.mpRegen * st.mpRegenMul * dt);

    if (p.dead) {
      p.animName = 'death'; p.animT += dt;
      return;
    }
    if (p.dashT > 0) {
      p.dashT -= dt;
      const sp = 900 * this.unit;
      p.x += p.dashDir.x * sp * dt;
      p.y += p.dashDir.y * sp * dt;
      p.animName = 'run'; p.animT += dt;
      if (Math.random() < 0.6) this.spawnVfx('smoke_cloud', p.x, p.y - 36 * this.unit, { scale: 0.45, life: 0.25, alpha: 0.5 });
      this.keepInBounds(p);
      return;
    }
    const mv = this.moveVector();
    const speed = hero.speed * st.moveSpeedMul * this.unit * (p.atkAnim > 0 ? 0.86 : 1);
    if (mv.len > 0.05) {
      p.x += mv.x * speed * dt;
      p.y += mv.y * speed * dt;
      if (!this.pointerAimActive() && this.touchMode === false) {
        const ndir = norm(mv.x, mv.y);
        if (Math.abs(mv.x) > 0.25 || Math.abs(mv.y) > 0.25) { p.face = ndir; p.dirIdx = dirFromVec(ndir.x, ndir.y); }
      } else if (this.touchMode) {
        p.dirIdx = dirFromVec(mv.x, mv.y);
      }
    }
    this.keepInBounds(p);
    if (this.pointerAimActive()) {
      const ax = this.input.pointer.x - p.x, ay = this.input.pointer.y - (p.y - 50 * this.unit);
      if (Math.hypot(ax, ay) > 12) p.dirIdx = dirFromVec(ax, ay);
    }
    // 애니메이션 상태
    let anim = 'idle';
    if (p.hitAnim > 0) anim = 'hit';
    else if (p.atkAnim > 0) anim = 'attack';
    else if (p.castAnim > 0) anim = 'cast';
    else if (mv.len > 0.1) anim = 'run';
    if (p.animName !== anim) { p.animName = anim; p.animT = 0; } else p.animT += dt;
  }

  /* ---------------------------------------------------------------- 수호자 AI */
  updateWarden(dt) {
    const w = this.warden, p = this.player, fl = this.floor;
    w.animT += dt;
    w.hitFlash = Math.max(0, w.hitFlash - dt);
    w.hitAnim = Math.max(0, w.hitAnim - dt);
    w.atkAnim = Math.max(0, w.atkAnim - dt);
    w.castAnim = Math.max(0, w.castAnim - dt);
    if (w.dead) {
      w.animName = 'death'; w.animT += dt;
      return;
    }
    // 화상 도트
    if (w.burnT > 0) {
      w.burnT -= dt; w.burnTick -= dt;
      if (w.burnTick <= 0) {
        w.burnTick = 0.5;
        this.hitWarden(3.5, 'fire', { isDot: true });
        this.spawnVfx('red_spark_burst', w.x + rand(-20, 20), w.y - 60 * this.unit, { scale: 0.4, life: 0.25 });
      }
    }
    if (w.mode === 'dying') return;
    const dx = p.x - w.x, dy = p.y - w.y;
    const dist = Math.hypot(dx, dy) || 1;
    const dirP = { x: dx / dist, y: dy / dist };
    const u = this.unit;

    if (w.mode === 'intro') {
      w.modeT -= dt; w.animName = 'idle';
      w.dirIdx = dirFromVec(dirP.x, dirP.y);
      if (w.modeT <= 0) { w.mode = 'chase'; w.cd = 0.9; }
      return;
    }
    if (w.mode === 'phaseShift') {
      w.modeT -= dt; w.animName = 'cast';
      if (w.modeT <= 0) { w.mode = 'chase'; w.cd = 0.7; }
      return;
    }
    if (w.mode === 'stagger') {
      w.modeT -= dt; w.animName = 'hit';
      if (w.modeT <= 0) { w.mode = 'chase'; w.cd = 0.55; }
      return;
    }

    const pat = w.patternId;
    const spd = w.moveSpeed * u * (w.isBoss ? 1.08 + (w.phase - 1) * 0.07 : 1);
    const enraged = w.isBoss && w.phase === 3;

    // 공격 실행 중(돌진 등) 처리
    if (w.mode === 'attack') {
      w.modeT -= dt;
      if (w.atk && w.atk.kind === 'fireDash') {
        const a = w.atk;
        w.x += a.dir.x * 760 * u * dt; w.y += a.dir.y * 760 * u * dt;
        this.keepInBounds(w);
        w.animName = 'run';
        if (a.poolT <= 0) { a.poolT = 0.1; this.spawnPool(w.x, w.y, 52 * u, 8); }
        a.poolT -= dt;
        // 접촉 피해
        if (dist < w.r + p.r + 8 * u) this.hurtPlayer(18);
      }
      if (w.modeT <= 0) { w.mode = 'recover'; w.modeT = pat === 'steel' ? 0.85 : (enraged ? 0.45 : 0.65); w.atk = null; }
      return;
    }
    if (w.mode === 'recover') {
      w.modeT -= dt; w.animName = 'idle';
      if (w.modeT <= 0) { w.mode = 'chase'; }
      return;
    }

    // chase: 패턴별 이동
    let mx = 0, my = 0;
    if (pat === 'lightning') {
      if (dist < 250 * u) { mx = -dirP.x; my = -dirP.y; }
      else if (dist > 430 * u) { mx = dirP.x; my = dirP.y; }
      else { mx = -dirP.y * w.strafeDir; my = dirP.x * w.strafeDir; }
    } else if (pat === 'holy') {
      if (dist < 240 * u) { mx = -dirP.x; my = -dirP.y; }
      else if (dist > 430 * u) { mx = dirP.x; my = dirP.y; }
      else { mx = -dirP.y * w.strafeDir * 0.8; my = dirP.x * w.strafeDir * 0.8; }
    } else {
      mx = dirP.x; my = dirP.y;
    }
    if (mx || my) {
      const m = norm(mx, my);
      w.x += m.x * spd * dt; w.y += m.y * spd * dt;
      this.keepInBounds(w);
      if (w.mode !== 'windup') w.animName = 'run';
    } else if (w.mode !== 'windup') w.animName = 'idle';
    w.dirIdx = dirFromVec(dirP.x, dirP.y);

    // 접촉 피해
    if (dist < w.r + p.r + 2 * u) this.hurtPlayer(10);

    // 근접 공격 예고 중
    if (w.mode === 'windup') {
      w.modeT -= dt;
      w.animName = 'attack'; w.atkAnim = 0.3;
      if (w.modeT <= 0) this.executeWindup(w, pat, dirP, dist);
      return;
    }

    // 쿨다운 → 공격 시작
    w.cd -= dt;
    if (w.cd > 0) {
      if (pat === 'fire') {
        w.emberCd -= dt;
        if (w.emberCd <= 0 && dist > 120 * u) {
          w.emberCd = enraged ? 1.9 : 2.9;
          this.projectiles.push({
            team: 'enemy', kind: 'ember', x: w.x, y: w.y - 50 * u, vx: dirP.x * 280 * u, vy: dirP.y * 280 * u,
            r: 11 * u, dmg: 10, life: 3.2, t: 0, rot: Math.atan2(dirP.y, dirP.x),
          });
          this.audio.play('flamestorm', { volume: 0.25, rate: 0.8 });
        }
      }
      if (pat === 'holy') {
        w.spawnCd -= dt;
        if (w.spawnCd <= 0) { w.spawnCd = 8; this.spawnShard(); }
      }
      return;
    }

    // 공격 조건
    let ready = false;
    if (pat === 'fire') ready = dist < 400 * u;
    else if (pat === 'lightning') ready = dist < 560 * u;
    else if (pat === 'steel') ready = dist < 230 * u;
    else if (pat === 'holy') ready = dist < 520 * u;
    if (!ready) return;

    const speedCd = enraged ? 0.86 : 1;
    if (pat === 'steel') {
      // 짧게 파고들며 3연타
      w.mode = 'windup'; w.windupKind = 'steel'; w.modeT = 0.32; w.cd = 1.5 * speedCd;
      w.lockDir = { ...dirP };
      this.floater(w.x, w.y - 170 * u, '!', '#e8535e', 30);
      this.audio.play('drawblade', { volume: 0.4 });
    } else if (pat === 'fire') {
      // 돌진 예고선
      const len = 330 * u, width = 78 * u;
      this.hazards.push({
        kind: 'line', team: 'enemy', x: w.x, y: w.y - 30 * u, angle: Math.atan2(dirP.y, dirP.x), len, width,
        warn: 0.62, t: 0, done: false, dmg: 0, ko: true, color: '#ff7a3c', telegraphOnly: true,
      });
      w.mode = 'windup'; w.windupKind = 'fire'; w.modeT = 0.62; w.cd = (enraged ? 1.6 : 2.2) * speedCd;
      w.lockDir = { ...dirP };
      this.audio.play('charge', { volume: 0.2 });
    } else if (pat === 'lightning') {
      w.mode = 'windup'; w.windupKind = 'lightning'; w.modeT = 0.45; w.cd = (enraged ? 1.7 : 2.3) * speedCd;
      w.castAnim = 0.5; w.animName = 'cast';
      this.audio.play('charge', { volume: 0.25 });
    } else if (pat === 'holy') {
      w.mode = 'windup'; w.windupKind = 'holy'; w.modeT = 0.55; w.cd = (enraged ? 1.9 : 2.6) * speedCd;
      w.castAnim = 0.5; w.animName = 'cast';
      this.audio.play('charge', { volume: 0.25 });
    }
  }

  executeWindup(w, pat, dirP, dist) {
    const p = this.player, u = this.unit;
    const enraged = w.isBoss && w.phase === 3;
    if (w.windupKind === 'steel') {
      w.mode = 'attack'; w.modeT = 0.62; w.atk = { kind: 'steelFlurry', hits: 0, tick: 0.05 };
      w.atkAnim = 0.5;
      this.audio.play('swordclash', { volume: 0.5 });
    } else if (w.windupKind === 'fire') {
      w.mode = 'attack'; w.modeT = 0.34; w.atk = { kind: 'fireDash', dir: w.lockDir, poolT: 0 };
      w.atkAnim = 0.4;
      this.audio.play('flamestorm', { volume: 0.6, rate: 0.85 });
    } else if (w.windupKind === 'lightning') {
      w.mode = 'recover'; w.modeT = 0.45;
      const n = enraged ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const ox = i === 0 ? 0 : rand(-70, 70) * u, oy = i === 0 ? 0 : rand(-70, 70) * u;
        this.spawnEnemyCircle(p.x + ox, p.y + oy, 58 * u, 0.65 + i * 0.12, 14, '#ffd84d', 'lightning_strike', 'thunderstrike', 1.25);
      }
      this.audio.play('lightning', { volume: 0.4 });
    } else if (w.windupKind === 'holy') {
      w.mode = 'recover'; w.modeT = 0.5;
      const n = enraged ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const ox = i === 0 ? 0 : rand(-95, 95) * u, oy = i === 0 ? 0 : rand(-95, 95) * u;
        this.spawnEnemyCircle(p.x + ox, p.y + oy, 64 * u, 0.95, 15, '#ffe9a8', 'holy_light_pillar', 'purifybell', 1.15);
      }
      this.audio.play('purifybell', { volume: 0.35, rate: 0.8 });
    }
  }

  updateShards(dt) {
    const p = this.player, u = this.unit, fl = this.floor;
    for (const s of this.shards) {
      if (s.dead) continue;
      s.t += dt; s.atkCd = Math.max(0, s.atkCd - dt); s.hitFlash = Math.max(0, s.hitFlash - dt);
      if (s.knockT > 0) {
        s.knockT -= dt;
        s.x += (s.kx || 0) * 260 * u * dt; s.y += (s.ky || 0) * 260 * u * dt;
      } else if (!p.dead) {
        const dx = p.x - s.x, dy = p.y - s.y; const d = Math.hypot(dx, dy) || 1;
        s.x += (dx / d) * s.speed * dt; s.y += (dy / d) * s.speed * dt;
      }
      this.keepInBounds(s);
      if (!p.dead && Math.hypot(p.x - s.x, p.y - s.y) < s.r + p.r && s.atkCd <= 0) {
        s.atkCd = 1.0;
        this.hurtPlayer(5);
      }
    }
    // 파편 재소환 (보스전 아닌 층)
    if (!fl.isBoss && fl.maxShards > 0 && !this.warden.dead) {
      fl.respawnT -= dt;
      if (fl.respawnT <= 0) {
        fl.respawnT = 7;
        if (this.shards.filter((s) => !s.dead).length < fl.maxShards) this.spawnShard();
      }
    }
  }

  updateProjectiles(dt) {
    const u = this.unit;
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      pr.t += dt; pr.life -= dt;
      pr.x += pr.vx * dt; pr.y += pr.vy * dt;
      const b = this.bounds;
      if (pr.life <= 0 || pr.x < b.x0 - 20 || pr.x > b.x1 + 20 || pr.y < b.y0 - 20 || pr.y > b.y1 + 20) {
        pr.dead = true;
        if (pr.team === 'player' && pr.kind === 'fireball') this.explodeFireball(pr);
        continue;
      }
      if (pr.team === 'player') {
        const w = this.warden;
        let hit = false;
        if (w && !w.dead && Math.hypot(pr.x - w.x, pr.y - (w.y - 44 * u)) < pr.r + w.r) hit = true;
        if (!hit) for (const s of this.shards) if (!s.dead && Math.hypot(pr.x - s.x, pr.y - (s.y - 20 * u)) < pr.r + s.r) { hit = true; break; }
        if (hit) { pr.dead = true; this.explodeFireball(pr); }
      } else {
        const p = this.player;
        if (!p.dead && Math.hypot(pr.x - p.x, pr.y - (p.y - 30 * u)) < pr.r + p.r) {
          pr.dead = true;
          this.hurtPlayer(pr.dmg);
          this.spawnVfx('red_spark_burst', pr.x, pr.y, { scale: 0.6, life: 0.3 });
        }
      }
    }
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
  }

  explodeFireball(pr) {
    const u = this.unit;
    const r = 74 * u;
    this.spawnVfx('flame_explosion', pr.x, pr.y, { scale: 1.15, life: 0.5 });
    this.audio.play('hit', { volume: 0.45, rate: 0.8 });
    const w = this.warden;
    let hitMain = false;
    if (w && !w.dead && Math.hypot(w.x - pr.x, (w.y - 44 * u) - pr.y) < r + w.r) {
      this.hitWarden(pr.dmg, 'fire', {});
      if (w.burnT <= 0 || true) { w.burnT = Math.max(w.burnT, 3.0); }
      hitMain = true;
    }
    for (const s of this.shards) if (!s.dead && Math.hypot(s.x - pr.x, (s.y - 20 * u) - pr.y) < r + s.r) this.hitShard(s, pr.dmg);
    this.shake = Math.max(this.shake, hitMain ? 5 : 2);
  }

  updateHazards(dt) {
    const p = this.player, u = this.unit, w = this.warden;
    for (const h of this.hazards) {
      if (h.done && h.kind !== 'pool') continue;
      h.t += dt;
      if (h.kind === 'pool') {
        if (h.t < h.warn) continue;
        h.life -= dt; h.tick -= dt;
        if (h.life <= 0) { h.done = true; continue; }
        if (h.tick <= 0 && !p.dead) {
          h.tick = 0.55;
          if (Math.hypot(p.x - h.x, p.y - h.y) < h.r + p.r * 0.3) this.hurtPlayer(h.dmg);
        }
        continue;
      }
      if (h.done) continue;
      if (h.kind === 'line' && h.telegraphOnly) {
        // 예고선 (실제 판정은 돌진 중 접촉)
        if (h.t >= h.warn + 0.34) h.done = true;
        continue;
      }
      if (h.kind === 'cone') {
        if (h.t >= h.warn) {
          h.done = true;
          const d = Math.hypot(w.x - p.x, w.y - p.y);
          const a = Math.atan2(p.y - w.y, p.x - w.x);
          if (d < h.range + p.r && Math.abs(angDiff(a, h.angle)) < h.half) this.hurtPlayer(h.dmg * w.dmgMul);
          this.spawnVfx(h.vfx || 'slash_cross', w.x + Math.cos(h.angle) * 50 * u, w.y - 40 * u + Math.sin(h.angle) * 50 * u, { rot: h.angle, scale: 1.3, life: 0.35 });
        }
        continue;
      }
      if (h.t >= h.warn) {
        h.done = true;
        h.ko = true;
        this.resolveHazard(h);
      }
    }
    // steel Flurry 처리 (수호자 공격 중 3연타)
    if (w && !w.dead && w.mode === 'attack' && w.atk && w.atk.kind === 'steelFlurry') {
      const a = w.atk;
      a.tick -= dt;
      if (a.tick <= 0 && a.hits < 3) {
        a.tick = 0.2; a.hits += 1;
        const ang = Math.atan2(p.y - w.y, p.x - w.x);
        const range = 108 * u, half = 1.2;
        const d = Math.hypot(p.x - w.x, p.y - w.y);
        const dirSign = a.hits % 2 === 0 ? -1 : 1;
        this.spawnVfx(a.hits === 2 ? 'slash_cross' : (a.hits === 1 ? 'slash_diagonal' : 'slash_horizontal'),
          w.x + Math.cos(ang) * 46 * u, w.y - 44 * u + Math.sin(ang) * 30 * u, { rot: ang + dirSign * 0.3, flipY: Math.cos(ang) < 0, scale: 1.15, life: 0.3 });
        this.audio.play('swing', { volume: 0.35, rate: 0.7 });
        if (d < range + p.r && Math.abs(angDiff(ang, ang + dirSign * 0.3)) < half + 0.35) this.hurtPlayer(9 * w.dmgMul);
      }
      if (a.hits >= 3 && w.modeT <= 0.01) { /* recover set in updateWarden */ }
    }
    this.hazards = this.hazards.filter((h) => !(h.done && h.kind !== 'pool') && !(h.kind === 'pool' && h.life <= 0));
  }

  updateFx(dt) {
    for (const v of this.vfx) v.t += dt;
    this.vfx = this.vfx.filter((v) => v.t < v.life);
    for (const f of this.floaters) { f.t += dt; f.y -= f.vy * dt; }
    this.floaters = this.floaters.filter((f) => f.t < f.life);
  }

  spawnVfx(id, x, y, opts = {}) {
    const spec = this.assets.vfxMeta[id];
    if (!spec) return;
    const life = opts.life || (spec.loop ? 0.5 : spec.frames / spec.fps + 0.04);
    this.vfx.push({ id, x, y, t: 0, life, scale: opts.scale ?? 1, rot: opts.rot || 0, flipY: !!opts.flipY, alpha: opts.alpha ?? 1 });
  }

  floater(x, y, text, color = '#f2e6c8', size = 16) {
    this.floaters.push({ x: x + rand(-8, 8), y, text, color, size: size * Math.max(0.82, this.unit), t: 0, life: 0.85, vy: 46 * this.unit });
  }

  /* ================================================================ 렌더 */
  render() {
    const g = this.ctx, { W, H, bounds: b, unit: u } = this;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#070504';
    g.fillRect(0, 0, W, H);
    if (this.arenaBg) g.drawImage(this.arenaBg, 0, 0, W, H);

    const shx = this.shake > 0 ? rand(-1, 1) * this.shake : 0;
    const shy = this.shake > 0 ? rand(-1, 1) * this.shake : 0;
    g.save();
    g.translate(shx, shy);

    const w = this.warden, p = this.player, fl = this.floor;
    this.drawArenaAmbient(g);

    // 아래 깔리는 것들: 장판·예고 표시
    this.drawHazards(g, false);
    this.drawHazards(g, true);

    // 그림자 + 파편
    for (const s of this.shards) if (!s.dead) this.drawShard(g, s);
    if (w) this.drawWarden(g, w);
    if (p) this.drawPlayer(g, p);

    // 투사체
    for (const pr of this.projectiles) this.drawProjectile(g, pr);
    // VFX
    this.drawVfx(g);
    // 떠다니는 숫자
    for (const f of this.floaters) this.drawFloater(g, f);

    g.restore();

    // 피격 붉은 플래시
    if (this.flash > 0.01) {
      g.fillStyle = `rgba(232,60,70,${Math.min(0.45, this.flash * 0.9)})`;
      g.fillRect(0, 0, W, H);
    }
    // 층 시작 배너
    if (fl && fl.introT > 0 && !fl.cleared) this.drawIntroBanner(g);
    // 보스 페이즈 표시는 HUD DOM 이 담당
    // 아레나 밖 비네트
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }

  drawArenaAmbient(g) {
    const u = this.unit, t = this.time;
    // 중앙 룬 원 (약점 룬 색)
    const c = this.centerPt;
    const rune = this.warden ? this.warden.weakRune : 'steel';
    const col = RUNES[rune].color;
    const R = Math.min(this.bounds.x1 - this.bounds.x0, this.bounds.y1 - this.bounds.y0) * 0.30;
    g.save();
    g.translate(c.x, c.y);
    g.rotate(t * 0.12);
    g.strokeStyle = col; g.globalAlpha = 0.14; g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU;
      const x = Math.cos(a) * R, y = Math.sin(a) * R * 0.62;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath(); g.stroke();
    g.beginPath(); g.arc(0, 0, R * 0.8, 0, TAU); g.stroke();
    g.restore();
    g.globalAlpha = 1;
    // 횃불
    if (this.torches) {
      for (const tr of this.torches) {
        const fl = 0.75 + 0.25 * Math.sin(t * 9 + tr.p) + 0.08 * Math.sin(t * 23 + tr.p * 2);
        const rad = 95 * u * fl;
        const gr = g.createRadialGradient(tr.x, tr.y, 2, tr.x, tr.y, rad);
        gr.addColorStop(0, 'rgba(255,190,90,0.34)');
        gr.addColorStop(0.4, 'rgba(255,120,50,0.12)');
        gr.addColorStop(1, 'rgba(255,120,50,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(tr.x, tr.y, rad, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,210,130,0.9)';
        g.beginPath(); g.ellipse(tr.x, tr.y, 3.2 * u, 5.5 * u * fl, 0, 0, TAU); g.fill();
      }
    }
  }

  dirFromVec(x, y) { return dirFromVec(x, y); }

  drawShadow(g, x, y, rx, ry, alpha = 0.45) {
    g.fillStyle = `rgba(0,0,0,${alpha})`;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
  }

  drawHero(g, sheet, sheetId, x, y, dirIdx, animName, animT, scaleMul, opts = {}) {
    const meta = this.assets.heroesMeta;
    const C = meta.cell, cols = meta.cols;
    const motion = meta.motions[animName] || meta.motions.idle;
    let f = Math.floor(animT * motion.fps);
    if (motion.loop) f = f % motion.frames; else f = Math.min(motion.frames - 1, f);
    const idx = motion.start + f;
    const col = idx % cols;
    const row = dirIdx * meta.rowsPerDir + Math.floor(idx / cols);
    const d = 188 * this.unit * scaleMul;
    const ax = (meta.anchor.x / C) * d, ay = (meta.anchor.y / C) * d;
    if (opts.tintFlash) {
      // 피격 시 밝은 실루엣
      g.save();
      g.globalAlpha = 0.55;
      g.filter = 'brightness(2.4)';
      g.drawImage(sheet, col * C, row * C, C, C, x - ax, y - ay, d, d);
      g.restore();
    }
    g.drawImage(sheet, col * C, row * C, C, C, x - ax, y - ay, d, d);
  }

  drawPlayer(g, p) {
    const u = this.unit;
    const sheet = this.assets.img(this.assets.heroesMeta.heroes[this.heroId].file);
    const bob = p.animName === 'idle' ? Math.sin(this.time * 2.2) * 1.2 * u : 0;
    this.drawShadow(g, p.x, p.y, 26 * u, 9 * u, 0.5);
    // 무적 깜빡임
    const blink = p.invulnT > 0 && p.dashT <= 0 && Math.floor(this.time * 18) % 2 === 0;
    g.save();
    if (blink) g.globalAlpha = 0.55;
    this.drawHero(g, sheet, this.heroId, p.x, p.y + bob, p.dirIdx, p.animName, p.animT, 1.0, { tintFlash: p.hurtFlash > 0.18 });
    g.restore();
    // 대시 잔상
    if (p.dashT > 0) {
      g.strokeStyle = 'rgba(243,217,143,0.55)'; g.lineWidth = 3 * u;
      g.beginPath(); g.moveTo(p.x, p.y - 40 * u); g.lineTo(p.x - p.dashDir.x * 46 * u, p.y - 40 * u - p.dashDir.y * 46 * u); g.stroke();
    }
    // 조준선 (데스크톱 마우스)
    if (this.pointerAimActive() && !p.dead) {
      g.strokeStyle = 'rgba(243,217,143,0.35)'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(this.input.pointer.x, this.input.pointer.y, 9 * u, 0, TAU); g.stroke();
    }
  }

  drawWarden(g, w) {
    const u = this.unit;
    const meta = this.assets.heroesMeta;
    const baseHero = meta.heroes[w.sheetId];
    const tinted = this.assets.tintedHero(w.sheetId, w.tint, 0.85);
    const runeCol = RUNES[w.weakRune].color;
    // 바닥 오라
    g.save();
    const gr = g.createRadialGradient(w.x, w.y, 4, w.x, w.y, w.r * 3.2);
    gr.addColorStop(0, w.shield > 0 ? 'rgba(203,162,75,0.30)' : 'rgba(232,83,94,0.22)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(w.x, w.y, w.r * 3.2, w.r * 1.5, 0, 0, TAU); g.fill();
    g.restore();
    this.drawShadow(g, w.x, w.y, 30 * u * (w.scaleMul / 1.28), 11 * u * (w.scaleMul / 1.28), 0.55);
    // 실드 고리
    if (w.shield > 0 && !w.dead && w.mode !== 'intro') {
      g.save();
      g.translate(w.x, w.y - 64 * u * (w.scaleMul / 1.28));
      g.strokeStyle = runeCol; g.globalAlpha = 0.5 + 0.2 * Math.sin(this.time * 4); g.lineWidth = 2.5 * u;
      g.beginPath(); g.ellipse(0, 0, 46 * u * (w.scaleMul / 1.28), 62 * u * (w.scaleMul / 1.28), 0, 0, TAU); g.stroke();
      g.restore();
    }
    // 스프라이트
    const alpha = w.mode === 'intro' ? clamp(1 - w.modeT / 1.15, 0, 1) : (w.dead ? 1 : 1);
    g.save();
    g.globalAlpha = alpha;
    if (w.mode === 'stagger' && Math.floor(this.time * 14) % 2 === 0) g.globalAlpha = 0.7;
    this.drawHero(g, tinted, w.sheetId, w.x, w.y, w.dirIdx, w.animName, w.animT, w.scaleMul, { tintFlash: w.hitFlash > 0.06 });
    g.restore();
    // 페이즈 표식 (보스)
    if (w.isBoss && !w.dead) {
      g.save();
      g.font = `700 ${Math.round(13 * Math.max(0.85, u))}px "Noto Sans KR","Noto Sans CJK KR",sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = '#f3d98f';
      g.fillText(`제 ${w.phase} 페이즈`, w.x, w.y - 186 * u * (w.scaleMul / 1.28));
      g.restore();
    }
  }

  drawShard(g, s) {
    const u = this.unit;
    const bob = Math.sin(this.time * 5 + s.t * 2) * 3 * u;
    this.drawShadow(g, s.x, s.y, 13 * u, 5 * u, 0.4);
    g.save();
    g.translate(s.x, s.y - 26 * u + bob);
    g.rotate(this.time * 2 + s.t);
    g.fillStyle = s.hitFlash > 0 ? '#fff3d6' : '#2a1116';
    g.strokeStyle = '#e8535e';
    g.lineWidth = 2.2 * u;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU;
      const r = (i % 2 === 0 ? 15 : 11) * u;
      if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r); else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ff8a74';
    g.beginPath(); g.arc(0, 0, 3.5 * u, 0, TAU); g.fill();
    g.restore();
  }

  drawProjectile(g, pr) {
    const u = this.unit;
    if (pr.team === 'player' && pr.kind === 'fireball') {
      const spec = this.assets.vfxMeta.fireball;
      const img = this.assets.img(spec.file);
      const frame = Math.floor(pr.t * spec.fps) % spec.frames;
      const sx = (frame % spec.cols) * spec.cell, sy = Math.floor(frame / spec.cols) * spec.cell;
      const size = 120 * u;
      g.save();
      g.translate(pr.x, pr.y);
      g.rotate(pr.rot);
      g.globalCompositeOperation = 'lighter';
      g.drawImage(img, sx, sy, spec.cell, spec.cell, -size / 2, -size / 2, size, size);
      g.restore();
    } else {
      g.save();
      const gr = g.createRadialGradient(pr.x, pr.y, 1, pr.x, pr.y, pr.r * 2.4);
      gr.addColorStop(0, '#ffd9a0'); gr.addColorStop(0.4, '#ff7a3c'); gr.addColorStop(1, 'rgba(255,80,40,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(pr.x, pr.y, pr.r * 2.4, 0, TAU); g.fill();
      g.restore();
    }
  }

  drawHazards(g, foreground) {
    const u = this.unit, t = this.time;
    for (const h of this.hazards) {
      if (h.kind === 'pool') {
        if (!foreground) continue;
        const a = h.t < h.warn ? h.t / h.warn : Math.min(1, h.life / 0.6);
        const flick = 0.85 + 0.15 * Math.sin(t * 10 + h.x);
        const gr = g.createRadialGradient(h.x, h.y, 2, h.x, h.y, h.r);
        gr.addColorStop(0, `rgba(255,150,60,${0.5 * a * flick})`);
        gr.addColorStop(0.6, `rgba(200,60,30,${0.32 * a})`);
        gr.addColorStop(1, 'rgba(120,20,10,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.fill();
        g.strokeStyle = `rgba(255,170,80,${0.55 * a})`; g.lineWidth = 1.5;
        g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke();
        continue;
      }
      if (h.kind === 'circle') {
        const prog = clamp(h.t / h.warn, 0, 1);
        const doneA = h.done ? clamp(1 - (h.t - h.warn) / 0.25, 0, 1) : 1;
        const col = h.team === 'player' ? (h.rune ? RUNES[h.rune].color : '#f3d98f') : (h.color || '#e8535e');
        if (!foreground) {
          // 바깥 예고 원
          g.save();
          g.globalAlpha = 0.85 * doneA;
          g.strokeStyle = col; g.lineWidth = 2.2 * u;
          if (h.team === 'enemy') g.setLineDash([7 * u, 5 * u]);
          g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke();
          g.restore();
          // 차오르는 내부
          g.save();
          g.globalAlpha = (h.team === 'player' ? 0.22 : (h.done ? 0.5 : 0.26)) * doneA;
          g.fillStyle = col;
          g.beginPath(); g.arc(h.x, h.y, h.r * prog, 0, TAU); g.fill();
          g.restore();
        }
        continue;
      }
      if (h.kind === 'line') {
        if (foreground) continue;
        const prog = clamp(h.t / h.warn, 0, 1);
        const fade = h.t > h.warn ? clamp(1 - (h.t - h.warn) / 0.34, 0, 1) : 1;
        g.save();
        g.translate(h.x, h.y);
        g.rotate(h.angle);
        g.globalAlpha = 0.7 * fade;
        g.fillStyle = 'rgba(255,122,60,0.16)';
        g.fillRect(0, -h.width / 2, h.len, h.width);
        g.fillStyle = 'rgba(255,122,60,0.28)';
        g.fillRect(0, -h.width / 2, h.len * prog, h.width);
        g.strokeStyle = h.color || '#ff7a3c'; g.lineWidth = 2 * u;
        g.strokeRect(0, -h.width / 2, h.len, h.width);
        g.restore();
      }
    }
  }

  drawVfx(g) {
    for (const v of this.vfx) {
      const spec = this.assets.vfxMeta[v.id];
      if (!spec) continue;
      const img = this.assets.img(spec.file);
      const fRaw = Math.floor(v.t * spec.fps);
      const frame = spec.loop ? fRaw % spec.frames : Math.min(spec.frames - 1, fRaw);
      const sx = (frame % spec.cols) * spec.cell;
      const sy = Math.floor(frame / spec.cols) * spec.cell;
      const size = spec.cell * v.scale * this.unit;
      const fade = clamp((v.life - v.t) / 0.12, 0, 1);
      g.save();
      g.translate(v.x, v.y);
      g.rotate(v.rot);
      if (v.flipY) g.scale(1, -1);
      g.globalCompositeOperation = spec.blend === 'additive' ? 'lighter' : 'source-over';
      g.globalAlpha = clamp(v.alpha * fade, 0, 1);
      g.drawImage(img, sx, sy, spec.cell, spec.cell, -size / 2, -size / 2, size, size);
      g.restore();
    }
  }

  drawFloater(g, f) {
    const a = clamp(1 - f.t / f.life, 0, 1);
    g.save();
    g.globalAlpha = Math.min(1, a * 1.6);
    g.font = `800 ${Math.round(f.size)}px "Noto Sans KR","Noto Sans CJK KR",sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 4; g.strokeStyle = 'rgba(10,7,5,0.85)';
    g.strokeText(f.text, f.x, f.y);
    g.fillStyle = f.color;
    g.fillText(f.text, f.x, f.y);
    g.restore();
  }

  drawIntroBanner(g) {
    const fl = this.floor, fm = fl.model, u = this.unit;
    const total = 1.6, t = fl.introT;
    const a = t > total - 0.3 ? (total - t) / 0.3 : Math.min(1, t / 0.4);
    const { W, H } = this;
    g.save();
    g.globalAlpha = clamp(a, 0, 1);
    const cy = H * (this.mobile ? 0.40 : 0.36);
    g.fillStyle = 'rgba(8,6,5,0.78)';
    g.fillRect(0, cy - 54 * u, W, 108 * u);
    g.fillStyle = '#cba24b'; g.fillRect(0, cy - 56 * u, W, 2);
    g.fillStyle = '#b3242c'; g.fillRect(0, cy + 54 * u, W, 2);
    g.textAlign = 'center';
    g.fillStyle = '#f3d98f';
    g.font = `900 ${Math.round(30 * Math.max(0.85, u))}px "Noto Serif KR","Noto Serif CJK KR",serif`;
    const name = fm.isBoss ? '???' : fm.entity.name;
    g.fillText(`${fm.floor}층 · ${fm.rank}위 ${name}`, W / 2, cy - 6 * u);
    g.fillStyle = '#f2e6c8';
    g.font = `600 ${Math.round(15 * Math.max(0.85, u))}px "Noto Sans KR","Noto Sans CJK KR",sans-serif`;
    const sub = fm.isBoss ? '탑의 꼭대기 — 정상의 수호자' : `${fm.movement.name} · ${fm.warden.patternName}`;
    g.fillText(`“${fm.title}”  —  ${sub}`, W / 2, cy + 24 * u);
    g.restore();
  }

  /* ================================================================ HUD용 상태 */
  hudState() {
    if (!this.floor || !this.player || !this.warden) return null;
    const p = this.player, w = this.warden, fl = this.floor, fm = fl.model, hero = HEROES[this.heroId];
    return {
      floor: {
        index: fl.index, floor: fm.floor, total: this.tower.floorCount, isBoss: fl.isBoss,
        rank: fm.rank, name: fl.isBoss ? '???' : fm.entity.name, question: fm.title,
        movement: fm.movement, weekStart: this.tower.weekStart, sampleLabel: this.tower.sampleLabel,
        attribution: this.tower.attribution, categoryKey: this.tower.key, categoryUrl: this.tower.urls.category,
        cleared: fl.cleared, failed: fl.failed, introT: fl.introT,
      },
      player: {
        heroId: this.heroId, name: hero.name, hp: Math.max(0, Math.round(p.hp)), maxHp: Math.round(p.maxHp),
        mp: Math.round(p.mp), maxMp: hero.maxMp, dead: p.dead,
        dashCd: p.dashCd, dashCdMax: SKILLS.dash.cd * hero.dashCd * (this.relicStats ? this.relicStats.dashCdMul : 1),
        invuln: p.invulnT > 0,
      },
      warden: {
        name: fm.isBoss ? '???' : fm.entity.name, realName: fm.entity.name,
        hp: Math.max(0, w.hp), maxHp: w.maxHp, shield: Math.max(0, w.shield), maxShield: w.maxShield,
        weakRune: w.weakRune,
        weakSurface: (w.isBoss && w.model.warden.phases && w.model.warden.phases.length)
          ? (w.model.warden.phases[Math.min(w.phase - 1, w.model.warden.phases.length - 1)].surface || w.model.warden.weakest)
          : w.model.warden.weakest,
        patternId: w.patternId, patternName: (fm.isBoss ? this.bossPatternName(w.patternId) : fm.warden.patternName),
        phase: w.phase, phases: fm.warden.phases, mode: w.mode, dead: w.dead, isBoss: w.isBoss,
        burnT: w.burnT,
      },
      skills: {
        slash: { cd: p.attackCd, cdMax: SKILLS.slash.cd / hero.attackSpeed, cost: 0, ready: p.attackCd <= 0 },
        fire: { cd: p.fireCd, cdMax: SKILLS.fire.cd, cost: SKILLS.fire.cost, ready: p.fireCd <= 0 && p.mp >= SKILLS.fire.cost },
        bolt: { cd: p.boltCd, cdMax: SKILLS.bolt.cd, cost: SKILLS.bolt.cost, ready: p.boltCd <= 0 && p.mp >= SKILLS.bolt.cost },
        holy: { cd: p.holyCd, cdMax: SKILLS.holy.cd, cost: SKILLS.holy.cost, ready: p.holyCd <= 0 && p.mp >= SKILLS.holy.cost },
        dash: { cd: p.dashCd, cdMax: SKILLS.dash.cd * hero.dashCd * (this.relicStats ? this.relicStats.dashCdMul : 1), cost: 0, ready: p.dashCd <= 0 },
      },
      relics: this.run.relics,
      time: fl.time,
      runTime: this.run.time,
      combo: p.combo,
    };
  }

  bossPatternName(patternId) {
    // 패턴 이름은 어댑터의 PATTERNS 와 동일(순환 import 없이 표시용)
    const names = { fire: '불꽃 돌진', lightning: '연쇄 뇌격', steel: '연속 검풍', holy: '심판의 빛' };
    return names[patternId] || '';
  }
}

export function dirFromVec(x, y) {
  if (Math.abs(x) > Math.abs(y) * 1.1) return x > 0 ? 3 : 1; // 3 right, 1 left
  return y < 0 ? 2 : 0; // 2 back, 0 front
}
