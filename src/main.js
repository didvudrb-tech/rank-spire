/*
 * 순위탑: Rank Spire — 진입점
 *  타이틀(카테고리 3종) → 탑 입구(층 단면도·영웅 선택) → 전투 → 데이터 스냅샷 → 유물 3택1 → … → 결과
 */

import {
  loadSnapshot, listCategoryCards, buildTower, relicChoicesForFloor, sampleInfo,
  RUNES, PATTERNS, formatWeek, summarizeRelics, towerTextSummary,
} from './data-adapter.js';
import { Assets } from './assets.js';
import { AudioMan } from './audio.js';
import { Game, HEROES, HERO_ORDER, SKILLS } from './game.js';
import * as UI from './ui.js';

const $ = UI.$;

const state = {
  snapshot: null,
  cards: [],
  tower: null,
  selectedHero: 'knight',
  screen: 'loading',
  run: { relics: [], time: 0, cleared: [], kills: 0 },
};
let game = null;
let audio = null;
let assets = null;

const CHARACTER_NAMES = { knight: '기사', wuxia: '협객', cheonma: '천마' };

/* ---------------------------------------------------------------- 화면 전환 */
function showScreen(name) {
  state.screen = name;
  document.body.dataset.screen = name;
  $('screen-title').classList.toggle('hidden', name !== 'title');
  $('screen-entry').classList.toggle('hidden', name !== 'entry');
  $('screen-result').classList.toggle('hidden', name !== 'result');
  $('hud').classList.toggle('hidden', name !== 'play');
  $('backdrop').style.visibility = (name === 'title' || name === 'entry') ? 'visible' : 'hidden';
  if (name === 'title') $('backdrop').style.display = '';
}

/* ---------------------------------------------------------------- 타이틀 → 탑 입구 */
function openEntry(key) {
  let tower;
  try {
    tower = buildTower(state.snapshot, key);
  } catch (err) {
    UI.toast(`${err.message} — GenRank.com에서 확인해 주세요`, 3200);
    return;
  }
  state.tower = tower;
  if (!HEROES[state.selectedHero]) state.selectedHero = 'knight';
  UI.renderEntry(tower, state.selectedHero);
  game.screen = 'title'; // 배경(탑 실루엣) 렌더 유지
  game.paused = true;
  showScreen('entry');
  audio.play('winopen', { volume: 0.5 });
  audio.bgm('title');
}

function backToTitle() {
  game.screen = 'title';
  game.floor = null; game.player = null; game.warden = null;
  UI.hidePhaseBanner();
  showScreen('title');
  audio.bgm('title');
  audio.play('click', { volume: 0.4 });
}

/* ---------------------------------------------------------------- 전투 시작 */
function startRun() {
  if (!state.tower) return;
  UI.hideResult(); UI.hideDataModal(); UI.hidePhaseBanner(); UI.resetHud();
  state.run = { relics: [], time: 0, cleared: [], kills: 0 };
  game.screen = 'play';
  game.startRun(state.tower, state.selectedHero);
  showScreen('play');
  game.startFloor(0);
  audio.play('questaccept', { volume: 0.55 });
}

/* ---------------------------------------------------------------- 층 클리어 → 데이터 → 유물 */
function onFloorClear(floorModel) {
  state.run.cleared = game.run.cleared.slice();
  state.run.kills = game.run.kills;
  state.run.time = game.run.time;
  const isLast = floorModel.floor >= state.tower.floorCount;
  audio.play('pageflip', { volume: 0.5 });
  UI.showDataModal({
    tower: state.tower,
    floorModel,
    info: {
      continueLabel: isLast ? '결과 보기 →' : '유물 선택 →',
      onContinue: () => {
        if (isLast) finishRun(true);
        else offerRelics(floorModel);
      },
    },
  });
}

function offerRelics(floorModel) {
  const owned = state.run.relics.map((r) => r.id);
  const choices = relicChoicesForFloor(state.tower, floorModel.floor, owned);
  UI.showRelics({
    tower: state.tower,
    choices,
    floor: floorModel.floor,
    onPick: (relic) => {
      if (relic) {
        state.run.relics.push(relic);
        game.run.relics.push(relic);
        game.applyRelics();
        audio.play('gem', { volume: 0.65 });
        audio.play('chime', { volume: 0.45 });
        UI.toast(`유물 획득 — ${relic.name} · ${relic.effect.text}`, 2400);
      }
      game.paused = false;
      UI.resetHud();
      game.startFloor(floorModel.floor); // 다음 층 (0-based index = 현재 층 번호)
      audio.play('portalwarp', { volume: 0.45 });
    },
  });
}

/* ---------------------------------------------------------------- 결과 */
function finishRun(victory, floorIndexOverride) {
  const tower = state.tower;
  if (!tower) return;
  const floorIndex = floorIndexOverride ?? (game.floor ? game.floor.index : 0);
  const cleared = (game.run && game.run.cleared) ? game.run.cleared.slice() : state.run.cleared;
  const relics = state.run.relics.slice();
  const time = game.run ? game.run.time : state.run.time;
  const kills = game.run ? game.run.kills : state.run.kills;

  // 로컬 기록
  let record = null;
  try {
    const key = `rankspire:best:${tower.key}`;
    const prev = JSON.parse(localStorage.getItem(key) || 'null') || { bestTime: null, bestFloor: 0, clears: 0 };
    let isNew = false;
    if (victory) {
      if (!prev.bestTime || time < prev.bestTime) { prev.bestTime = time; isNew = true; }
      prev.clears = (prev.clears || 0) + 1;
    }
    if (cleared.length > (prev.bestFloor || 0)) prev.bestFloor = cleared.length;
    localStorage.setItem(key, JSON.stringify(prev));
    if (prev.bestTime) record = { isNew, bestTime: prev.bestTime };
  } catch (e) { /* localStorage 사용 불가 환경 무시 */ }

  audio.stopBgm();
  audio.bgm(victory ? 'victory' : 'gameover');
  audio.play(victory ? 'challengecomplete' : 'enhancefail', { volume: 0.75 });

  UI.showResult({
    victory, tower, run: { kills }, heroId: game.heroId, time, floorIndex,
    cleared, relics, bossFloor: tower.floors[tower.floors.length - 1], record,
  });
  showScreen('result');
}

/* ---------------------------------------------------------------- 입력 연결 */
function bindGlobalEvents() {
  // 카테고리 카드
  $('cat-grid').addEventListener('click', (e) => {
    const card = e.target.closest('.cat-card');
    if (!card) return;
    audio.unlock(); audio.bgm('title');
    audio.play('click', { volume: 0.45 });
    openEntry(card.dataset.key);
  });

  // 탑 입구
  $('entry-back').addEventListener('click', backToTitle);
  $('entry-start').addEventListener('click', () => {
    audio.unlock();
    audio.play('click', { volume: 0.5 });
    startRun();
  });
  $('hero-pick').addEventListener('click', (e) => {
    const opt = e.target.closest('.hero-opt');
    if (!opt) return;
    state.selectedHero = opt.dataset.hero;
    UI.renderHeroPick(state.selectedHero);
    audio.play('click', { volume: 0.4 });
  });

  // 스킬 버튼 (포인터다운으로 즉시 반응; 데스크톱 클릭·모바일 터치 모두)
  for (const btn of document.querySelectorAll('.skill-btn')) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.unlock();
      game.touchMode = game.touchMode || e.pointerType === 'touch';
      game.pressSkill(btn.dataset.skill);
      btn.classList.add('pressed');
      setTimeout(() => btn.classList.remove('pressed'), 110);
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // 결과 화면 버튼
  $('result-retry').addEventListener('click', () => {
    audio.play('click', { volume: 0.5 });
    startRun();
  });
  $('result-home').addEventListener('click', () => {
    UI.hideResult();
    game.run = null;
    backToTitle();
  });

  // 소리 토글
  $('hud-mute').addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    const muted = audio.toggleMute();
    $('hud-mute').classList.toggle('muted', muted);
    $('hud-mute-img').src = muted ? 'public/assets/ui/dark_fantasy/icons/icon_mute.png' : 'public/assets/ui/dark_fantasy/icons/icon_sound.png';
  });

  // 첫 조작에서 오디오 잠금 해제
  const unlockOnce = () => {
    audio.unlock();
    if (state.screen === 'title' || state.screen === 'entry') audio.bgm('title');
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce);

  // 결과 화면 키보드: R 재시작, Escape 홈
  window.addEventListener('keydown', (e) => {
    if (state.screen !== 'result') return;
    if (e.code === 'KeyR') { e.preventDefault(); startRun(); }
    else if (e.code === 'Escape') { UI.hideResult(); game.run = null; backToTitle(); }
  });

  // 모바일 가상 스틱 (왼쪽 아래 영역에서 터치 시작)
  const joy = { id: null, ox: 0, oy: 0, active: false };
  const joyEl = $('joystick'), knob = $('joy-knob');
  const joyStart = (e) => {
    if (e.pointerType !== 'touch') return;
    game.touchMode = true;
    if (state.screen !== 'play' || game.paused) return;
    if (e.target.closest('button, a, .overlay, .screen, .modal, .skill-btn')) return;
    if (e.clientX > window.innerWidth * 0.58 || e.clientY < window.innerHeight * 0.42) return;
    joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.active = true;
    joyEl.style.left = `${e.clientX}px`; joyEl.style.top = `${e.clientY}px`;
    joyEl.classList.remove('hidden');
    knob.style.transform = 'translate(0px, 0px)';
    game.setJoystick(true, 0, 0);
  };
  const joyMove = (e) => {
    if (e.pointerType !== 'touch') return;
    game.touchMode = true;
    if (!joy.active || e.pointerId !== joy.id) return;
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
    const max = 50, len = Math.hypot(dx, dy);
    if (len > max) { dx = dx / len * max; dy = dy / len * max; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    game.setJoystick(true, dx / max, dy / max);
  };
  const joyEnd = (e) => {
    if (e.pointerId !== joy.id) return;
    joy.active = false; joy.id = null;
    joyEl.classList.add('hidden');
    knob.style.transform = 'translate(0px, 0px)';
    game.setJoystick(false);
  };
  window.addEventListener('pointerdown', joyStart, { passive: true });
  window.addEventListener('pointermove', joyMove, { passive: true });
  window.addEventListener('pointerup', joyEnd, { passive: true });
  window.addEventListener('pointercancel', joyEnd, { passive: true });
}

/* ---------------------------------------------------------------- 부트 */
async function boot() {
  const loading = $('loading');
  try {
    $('loading-text').textContent = 'GenRank 스냅샷을 읽는 중…';
    const snapshot = await loadSnapshot('data/genrank-snapshot.json');
    state.snapshot = snapshot;
    state.cards = listCategoryCards(snapshot);

    assets = new Assets('public/assets/');
    await assets.load((p) => { $('loading-fill').style.width = `${Math.round(p * 70)}%`; });

    audio = new AudioMan('public/assets/');
    $('loading-fill').style.width = '85%';

    game = new Game({
      canvas: $('game-canvas'),
      backdrop: $('backdrop'),
      assets,
      audio,
      hooks: {
        onHud: (h) => { if (state.screen === 'play') UI.updateHud(h); },
        onFloorClear: (floorModel) => onFloorClear(floorModel),
        onRunEnd: ({ floorIndex, time }) => {
          state.run.time = time;
          finishRun(false, floorIndex);
        },
        onBossPhase: ({ phase, rune, patternId, surface, totalPhases }) => {
          UI.showPhaseBanner({ phase, total: totalPhases, rune, patternName: (PATTERNS[patternId] || {}).name || patternId, surface });
        },
      },
    });

    UI.renderTitle(snapshot, state.cards);
    // 스킬 버튼의 마나 비용 표기를 SKILLS 정의와 한 곳에서 맞춘다
    for (const btn of document.querySelectorAll('.skill-btn')) {
      const sk = SKILLS[btn.dataset.skill];
      const costEl = btn.querySelector('.skill-cost');
      if (sk && costEl) {
        costEl.textContent = String(sk.cost);
        costEl.classList.toggle('zero', !sk.cost);
      }
    }
    bindGlobalEvents();
    showScreen('title');
    game.screen = 'title';
    $('loading-fill').style.width = '100%';
    loading.classList.add('done');
    setTimeout(() => loading.classList.add('hidden'), 420);
    requestAnimationFrame(loop);
    window.__rankspireReady = true;
  } catch (err) {
    console.error(err);
    loading.classList.add('error');
    $('loading-text').textContent = `초기화 오류: ${err.message}\nindex.html 을 로컬 HTTP 서버(python3 -m http.server)로 열어 주세요.`;
    window.__rankspireError = String(err && err.stack || err);
  }
}

function loop(ts) {
  game.tick(ts);
  requestAnimationFrame(loop);
}

/* ---------------------------------------------------------------- 검증·디버그 훅 */
window.__rankspire = {
  version: '1.0.0',
  get snapshot() { return state.snapshot; },
  get cards() { return state.cards; },
  get tower() { return state.tower; },
  openEntry,
  startRun,
  getState() {
    const run = game && game.run ? {
      towerKey: game.tower.key, heroId: game.heroId,
      floorIndex: game.floor ? game.floor.index : -1, floorCount: game.tower.floorCount,
      time: Math.round(game.run.time * 100) / 100,
      relics: game.run.relics.map((r) => r.id),
      cleared: game.run.cleared.map((c) => c.floor), kills: game.run.kills,
    } : null;
    const g = (game && game.floor) ? {
      unit: game.unit, bounds: game.bounds,
      player: { x: Math.round(game.player.x), y: Math.round(game.player.y), hp: Math.round(game.player.hp), maxHp: game.player.maxHp, mp: Math.round(game.player.mp), dead: game.player.dead, dashCd: +game.player.dashCd.toFixed(2) },
      warden: { x: Math.round(game.warden.x), y: Math.round(game.warden.y), hp: Math.round(game.warden.hp), maxHp: game.warden.maxHp, shield: Math.round(game.warden.shield), maxShield: game.warden.maxShield, weakRune: game.warden.weakRune, patternId: game.warden.patternId, phase: game.warden.phase, mode: game.warden.mode, dead: game.warden.dead, name: game.floor.model.isBoss && !game.floor.cleared ? '???' : game.floor.model.entity.name },
      shards: game.shards.filter((s) => !s.dead).length,
      hazards: game.hazards.length, projectiles: game.projectiles.length, vfx: game.vfx.length,
      floor: { index: game.floor.index, isBoss: game.floor.isBoss, introT: +Math.max(0, game.floor.introT).toFixed(2), cleared: game.floor.cleared, failed: game.floor.failed, time: +game.floor.time.toFixed(2) },
      paused: game.paused,
    } : null;
    return {
      screen: state.screen,
      paused: game ? game.paused : true,
      selectedHero: state.selectedHero,
      run, game: g,
      ui: {
        dataOpen: !$('overlay-data').classList.contains('hidden'),
        relicsOpen: !$('overlay-relics').classList.contains('hidden'),
        resultOpen: !$('screen-result').classList.contains('hidden'),
        entryOpen: !$('screen-entry').classList.contains('hidden'),
        titleOpen: !$('screen-title').classList.contains('hidden'),
        phaseBanner: !$('phase-banner').classList.contains('hidden'),
      },
    };
  },
  towerText() { return state.tower ? towerTextSummary(state.tower) : null; },
  summarizeRelics,
};

boot();
