/* SFX(3호 효과음) + BGM(5호 BGM 루프) 재생. 오디오 파일은 public/assets/sfx · bgm. */

export class AudioMan {
  constructor(root = 'public/assets/') {
    this.root = root;
    this.ctx = null;
    this.buffers = new Map();
    this.pending = new Map();
    this.muted = false;
    this.sfxVol = 0.55;
    this.bgmVol = 0.32;
    this.bgmEl = null;
    this.bgmName = null;
    this.unlocked = false;
  }

  /** 첫 사용자 입력에서 호출 (브라우저 자동재생 정책) */
  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
    }
    if (this.bgmEl && this.bgmEl.paused) this.bgmEl.play().catch(() => {});
  }

  async loadBuffer(name) {
    if (this.buffers.has(name)) return this.buffers.get(name);
    if (this.pending.has(name)) return this.pending.get(name);
    const p = fetch(`${this.root}sfx/${name}.ogg`)
      .then((r) => {
        if (!r.ok) throw new Error(`sfx ${name} HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => {
        if (!this.ctx) throw new Error('no audio context');
        return new Promise((resolve, reject) => {
          this.ctx.decodeAudioData(buf, (decoded) => { this.buffers.set(name, decoded); resolve(decoded); }, reject);
        });
      })
      .catch(() => { this.pending.delete(name); return null; });
    this.pending.set(name, p);
    return p;
  }

  play(name, { volume = 1, rate = 1 } = {}) {
    if (this.muted || !this.ctx) return;
    const start = (buffer) => {
      if (!buffer || this.muted) return;
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate;
        const gain = this.ctx.createGain();
        gain.gain.value = this.sfxVol * volume;
        src.connect(gain).connect(this.ctx.destination);
        src.start();
        // 동시에 재생되는 소스 수 제한
        this.active = (this.active || 0) + 1;
        src.onended = () => { this.active -= 1; };
      } catch (e) { /* ignore */ }
    };
    if (this.buffers.has(name)) {
      start(this.buffers.get(name));
    } else if (this.unlocked) {
      this.loadBuffer(name).then(start);
    }
  }

  /** BGM 트랙 교체 (같은 트랙이면 유지) */
  bgm(track) {
    if (this.bgmName === track) {
      if (this.bgmEl && this.unlocked && this.bgmEl.paused && !this.muted) this.bgmEl.play().catch(() => {});
      return;
    }
    this.bgmName = track;
    if (!this.bgmEl) {
      this.bgmEl = new Audio();
      this.bgmEl.loop = true;
      this.bgmEl.preload = 'auto';
    }
    this.bgmEl.src = `${this.root}bgm/${track}.ogg`;
    this.bgmEl.volume = this.bgmVol;
    this.bgmEl.muted = this.muted;
    if (this.unlocked) this.bgmEl.play().catch(() => {});
  }

  stopBgm() {
    if (this.bgmEl) { this.bgmEl.pause(); }
    this.bgmName = null;
  }

  setMuted(m) {
    this.muted = m;
    if (this.bgmEl) this.bgmEl.muted = m;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }
}
