/* 순위탑 UI 레이어 — 타이틀/탑 입구/데이터 스냅샷/유물 3택1/결과 화면의 DOM 렌더링 */

import { HEROES, HERO_ORDER } from './game.js';
import {
  RUNES, formatWeek, formatScore, sampleInfo, towerTextSummary, relicChoicesForFloor,
} from './data-adapter.js';

export const $ = (id) => document.getElementById(id);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const pct = (v) => `${(Math.round(v * 1000) / 10).toFixed(1)}%`;
const mmss = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const asset = (rel) => `public/assets/${rel}`;

/* ---------------------------------------------------------------- 한국어 조사 헬퍼 */
// 받침 유무에 따라 조사를 고릅니다. (을/를, 은/는, 이/가, 와/과, 으로/로)
// 한글 음절은 종성(받침)으로 판정하고, 숫자·라틴 문자로 끝나는 이름은 한국어 읽기 끝소리로 판정합니다.
//   '이 이름' → 받침 ㅁ(있음), '낙뢰' → 없음, '화염' → ㅁ(있음), '검풍' → ㅇ(있음)
//   'Naver AI Briefing' → ng(ㅇ, 있음), 'Naver AI Tab' → b(ㅂ, 있음), 'GPT-6 Luna' → a(없음), 'Claude' → e(드, 없음)
export function hasBatchim(word) {
  const t = String(word ?? '').trim().replace(/[)\]"'”’]+$/, '');
  if (!t) return false;
  const last = t[t.length - 1];
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0; // 한글 음절
  if (/[0-9]/.test(last)) return '013678'.includes(last); // 영·일·삼·육·칠·팔
  const m = t.toLowerCase().match(/([a-z]+)$/);
  if (m) {
    const w = m[1];
    // 한국어 표기에서 받침으로 끝나는 라틴 어미: -ng(ㅇ) -m(ㅁ) -b(ㅂ) -l(ㄹ) -n(ㄴ)
    return /(ng|m|b|l|n)$/.test(w);
  }
  return false;
}
// 받침이 있으면 withBatchim, 없으면 withoutBatchim
// 예: particle('이 이름', '을', '를') → '을', particle('낙뢰', '을', '를') → '를'
export function particle(word, withBatchim, withoutBatchim) {
  return hasBatchim(word) ? withBatchim : withoutBatchim;
}
// 으로/로 — 받침이 없거나 ㄹ 받침이면 '로', 그 밖의 받침이면 '으로'
export function roParticle(word) {
  const t = String(word ?? '').trim().replace(/[)\]"'”’]+$/, '');
  if (!hasBatchim(t)) return '로';
  const last = t[t.length - 1];
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 8) return '로'; // ㄹ 받침
  return '으로';
}

/* ---------------------------------------------------------------- 타이틀 */
export function renderTitle(snapshot, cards) {
  const info = sampleInfo(snapshot);
  const chip = $('title-sample');
  if (chip) {
    chip.textContent = info.label || 'GenRank.com API v2 실데이터';
    chip.classList.toggle('hidden', !info.sample);
  }
  const week = formatWeek(snapshot.week_start);
  $('title-week').textContent = `${week}${snapshot.methodology_version ? ` · 방법론 v${snapshot.methodology_version}` : ''}`;
  $('title-week-foot').textContent = week;
  const src = $('title-source');
  const base = (snapshot.source && snapshot.source.siteBase) || 'https://www.genrank.com/ko-kr';
  src.href = base;
  const disc = $('title-disclaimer');
  disc.textContent = 'GenRank 순위를 게임 규칙으로 변환한 자체 설계이며 GenRank.com의 결론이 아닙니다. AI 추천 순위는 품질·판매 순위가 아닙니다.';
  $('title-source').textContent = (snapshot.source && snapshot.source.attribution) || '출처: GenRank.com';

  const grid = $('cat-grid');
  const widths = [86, 72, 60, 52, 44]; // 바닥 → 꼭대기
  grid.innerHTML = cards.map((c, i) => {
    let deltaHtml = '';
    if (c.delta !== null && c.delta !== undefined) {
      if (c.delta >= 2) deltaHtml = `<span class="cat-delta up">▲${c.delta}</span>`;
      else if (c.delta <= -1) deltaHtml = `<span class="cat-delta down">▼${Math.abs(c.delta)}</span>`;
      else deltaHtml = '<span class="cat-delta">–</span>';
    }
    const leader = c.leader ? `<strong>${esc(c.leader.name)}</strong><span class="cat-score">${formatScore(c.leader.score)}</span>${deltaHtml}` : '<strong>측정 준비 중</strong>';
    const tower = widths.map((w, idx) => `<span style="width:${w}%"><i></i></span>`).join('');
    return `<button class="cat-card" data-key="${esc(c.key)}" data-accent="${i % 3}" type="button" aria-label="${esc(c.name)} 탑 열기">
      <div class="cat-top">
        <div class="cat-emblem"><img src="${asset(c.icon)}" alt=""></div>
        <div>
          <div class="cat-rank-tag">추천 탑 0${i + 1}</div>
          <h3 class="cat-name">${esc(c.name)}</h3>
          <div class="cat-en">${esc(c.nameEn)}</div>
        </div>
      </div>
      <div class="cat-leader"><span class="cat-leader-label">이번 주 1위</span>${leader}</div>
      <div class="cat-meta">질문 ${c.questions || '—'} · 브랜드 ${c.brands || '—'} · 5층${c.sample ? ' · <span class="sample-mini">샘플</span>' : ''}</div>
      <div class="cat-tower" aria-hidden="true">${tower}</div>
      <div class="cat-cta">탑 열기 <span>→</span></div>
    </button>`;
  }).join('');
}

/* ---------------------------------------------------------------- 탑 입구 */
export function renderEntry(tower, selectedHero) {
  $('entry-kicker').textContent = `${tower.name} · 탑 입구`;
  $('entry-title').textContent = `${tower.name} — 순위탑`;
  $('entry-week').textContent = formatWeek(tower.weekStart);
  const sEl = $('entry-sample');
  sEl.textContent = tower.sampleLabel || '';
  sEl.classList.toggle('hidden', !tower.sample);
  const srcEl = $('entry-source');
  srcEl.href = tower.urls.site;
  srcEl.textContent = tower.attribution;

  const slice = $('tower-slice');
  const floors = tower.floors.slice().reverse(); // 위층부터
  slice.innerHTML = floors.map((f) => {
    const rune = RUNES[f.warden.weaknessRune];
    const weakHtml = f.isBoss
      ? `<span class="weak-mini masked">약점 룬 3단 회전</span>`
      : `<span class="weak-mini"><img src="${asset(rune.icon)}" alt="">${rune.name} 약점</span>`;
    return `<div class="floor-row ${f.isBoss ? 'boss' : ''} ${f.movement.id}">
      <div class="floor-no">${f.floor}층<small>${f.rank}위</small></div>
      <div class="floor-info">
        <div class="floor-name">${f.isBoss ? '???' : esc(f.entity.name)}<span class="rk">${f.isBoss ? '1위 · 정상의 수호자' : `${f.rank}위`}</span><span class="mv ${f.movement.id}">${esc(f.movement.tag)}</span></div>
        <div class="floor-q">“${esc(f.title)}”</div>
      </div>
      <div class="floor-tags"><span class="sc">${formatScore(f.entity.score)}</span>${weakHtml}</div>
    </div>`;
  }).join('');

  renderHeroPick(selectedHero);
}

export function renderHeroPick(selectedHero) {
  const wrap = $('hero-pick');
  wrap.innerHTML = HERO_ORDER.map((id) => {
    const h = HEROES[id];
    return `<button class="hero-opt" data-hero="${id}" type="button" aria-pressed="${id === selectedHero}">
      <img src="${asset(`heroes/portraits/${id}.png`)}" alt="${esc(h.name)}">
      <strong>${esc(h.name)}</strong>
      <span class="hero-title">${esc(h.title)}</span>
      <span class="hero-desc">${esc(h.desc)}</span>
    </button>`;
  }).join('');
}

/* ---------------------------------------------------------------- HUD */
const hudCache = {};
function setText(id, text) {
  if (hudCache[id] === text) return;
  hudCache[id] = text;
  const el = $(id);
  if (el) el.textContent = text;
}
function setScale(id, v) {
  const el = $(id);
  if (!el) return;
  el.style.setProperty('--w', String(Math.max(0, Math.min(1, v))));
}

let lastRelicKey = null;
export function resetHud() {
  for (const k of Object.keys(hudCache)) delete hudCache[k];
  lastRelicKey = null;
  const bar = $('relic-bar');
  if (bar) bar.innerHTML = '';
}

export function updateHud(h) {
  if (!h) return;
  // 플레이어
  const hero = HEROES[h.player.heroId];
  setText('hud-hero-name', hero.name);
  setText('hud-hero-title', hero.title);
  const portrait = $('hud-portrait');
  const pSrc = asset(`heroes/portraits/${h.player.heroId}.png`);
  if (portrait.dataset.src !== pSrc) { portrait.src = pSrc; portrait.dataset.src = pSrc; }
  setScale('hp-fill', h.player.hp / h.player.maxHp);
  setText('hp-text', `${h.player.hp} / ${h.player.maxHp}`);
  setScale('mp-fill', h.player.mp / h.player.maxMp);
  setText('mp-text', `${h.player.mp} / ${h.player.maxMp}`);

  // 층
  const f = h.floor;
  setText('hud-floor-no', `${f.floor}층`);
  setText('hud-floor-rank', `${f.rank}위`);
  setText('hud-floor-name', f.isBoss ? '???' : f.name);
  setText('hud-floor-q', `“${f.question}”`);
  const tag = $('hud-move-tag');
  if (tag && hudCache.tag !== f.movement.id + f.movement.tag) {
    hudCache.tag = f.movement.id + f.movement.tag;
    tag.textContent = f.movement.tag;
    tag.className = `tag ${f.movement.id}`;
  }
  const sampleEl = $('hud-sample');
  const sText = f.sampleLabel || '';
  if (hudCache.sample !== sText) {
    hudCache.sample = sText;
    sampleEl.textContent = sText;
    sampleEl.classList.toggle('hidden', !sText);
  }
  setText('hud-week', formatWeek(f.weekStart));
  const srcLink = $('hud-source');
  if (srcLink.dataset.href !== f.categoryUrl) {
    srcLink.href = f.categoryUrl || 'https://www.genrank.com/ko-kr';
    srcLink.target = '_blank'; srcLink.rel = 'noopener';
    srcLink.dataset.href = f.categoryUrl || '';
    srcLink.textContent = f.attribution || '출처: GenRank.com';
  }

  // 수호자
  const w = h.warden;
  setText('hud-warden-name', w.name);
  setText('hud-warden-pattern', w.patternName);
  const ph = $('hud-warden-phase');
  if (w.isBoss) {
    const pt = `제 ${w.phase} 페이즈`;
    setText('hud-warden-phase', pt);
    ph.classList.remove('hidden');
  } else if (!ph.classList.contains('hidden')) {
    ph.classList.add('hidden');
  }
  setScale('warden-hp-fill', w.hp / w.maxHp);
  setText('warden-hp-text', `${Math.ceil(w.hp)} / ${w.maxHp}`);
  setScale('warden-shield-fill', w.shield / w.maxShield);
  const weakKey = `${w.weakRune}|${w.weakSurface ? w.weakSurface.name : ''}|${w.shield > 0}`;
  if (hudCache.weak !== weakKey) {
    hudCache.weak = weakKey;
    const rune = RUNES[w.weakRune];
    $('hud-weak-icon').src = asset(rune.icon);
    $('hud-weak-text').textContent = w.shield > 0
      ? `약점 룬: ${rune.name}${w.weakSurface ? ` · ${w.weakSurface.name}` : ''}`
      : `실드 파괴됨 — 무방비`;
  }

  // 스킬 버튼
  for (const btn of document.querySelectorAll('.skill-btn')) {
    const id = btn.dataset.skill;
    const sk = h.skills[id];
    if (!sk) continue;
    const cdRatio = sk.cdMax > 0 ? Math.min(1, sk.cd / sk.cdMax) : 0;
    const prev = btn.dataset.cd;
    const cdStr = cdRatio.toFixed(2);
    if (prev !== cdStr) { btn.style.setProperty('--cd', cdStr); btn.dataset.cd = cdStr; }
    btn.classList.toggle('not-ready', !sk.ready);
    btn.classList.toggle('is-ready', sk.ready);
  }

  // 유물 바
  const key = h.relics.map((r) => r.id).join(',');
  if (key !== lastRelicKey) {
    lastRelicKey = key;
    $('relic-bar').innerHTML = h.relics.map((r) =>
      `<div class="relic-mini" style="background-image:url('${asset(r.slot)}')" title="${esc(r.name)} — ${esc(r.effect.text)}"><img src="${asset(r.icon)}" alt="${esc(r.name)}"></div>`
    ).join('');
  }
}

/* ---------------------------------------------------------------- 데이터 스냅샷 */
function historySvg(history) {
  const pts = history.map((h, i) => ({ ...h, i }));
  const valid = pts.filter((p) => p.rank !== null && p.rank !== undefined);
  if (!valid.length) return '<div class="hist-empty">이전 측정 주 기록이 아직 없습니다 (이번 주 처음 순위권).</div>';
  // padR: 마지막 주 날짜 라벨(예: 12.27)이 가운데 정렬 기준으로 SVG 오른쪽 밖에서 잘리지 않도록 여유를 둡니다.
  // top: 1위 점의 '1위' 라벨(점 위 8px)이 SVG 위쪽 밖으로 잘리지 않게 여유를 둡니다. padL: 왼쪽 축 '1위'와 첫 점 라벨이 겹치지 않게.
  const W = 300, H = 88, padL = 30, padR = 20, top = 24, bottom = 62;
  const maxRank = Math.max(8, ...valid.map((p) => p.rank));
  const n = pts.length;
  const xOf = (i) => padL + (i / Math.max(1, n - 1)) * (W - padL - padR);
  const yOf = (r) => top + ((r - 1) / Math.max(1, maxRank - 1)) * (bottom - top);
  let line = '';
  let prev = null;
  for (const p of valid) {
    if (prev && prev.i === p.i - 1) line += ` ${xOf(prev.i)},${yOf(prev.rank)} ${xOf(p.i)},${yOf(p.rank)}`;
    prev = p;
  }
  let dots = '';
  for (const p of valid) {
    const x = xOf(p.i), y = yOf(p.rank);
    dots += `<circle cx="${x}" cy="${y}" r="4" fill="#f3d98f" stroke="#7a151c" stroke-width="1.5"/>
      <text x="${x}" y="${y - 8}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#f3d98f">${p.rank}위</text>`;
  }
  let labels = '';
  pts.forEach((p, i) => {
    const mmdd = String(p.weekStart || '').slice(5).replace('-', '.');
    labels += `<text x="${xOf(i)}" y="${H - 14}" text-anchor="middle" font-size="9.5" fill="#b9a98a">${mmdd}</text>`;
  });
  return `<svg class="hist-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="최근 5개 측정 주 순위 추이">
    <line x1="${padL}" y1="${top}" x2="${W - padR}" y2="${top}" stroke="rgba(203,162,75,0.22)" stroke-width="1"/>
    <line x1="${padL}" y1="${bottom}" x2="${W - padR}" y2="${bottom}" stroke="rgba(203,162,75,0.22)" stroke-width="1"/>
    <text x="6" y="${top + 3}" font-size="9.5" fill="#8a7a63">1위</text>
    <text x="4" y="${bottom + 3}" font-size="9.5" fill="#8a7a63">${maxRank}위</text>
    <polyline points="${line.trim()}" fill="none" stroke="#e8535e" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}${labels}
  </svg>`;
}

export function showDataModal({ tower, floorModel, info }) {
  const f = floorModel;
  $('data-kicker').textContent = `${f.floor}층${f.isBoss ? ' 보스' : ''} 격파 · 데이터 스냅샷${f.isBoss ? ' · 1위 공개' : ''}`;
  $('data-title').textContent = `${f.rank}위 ${f.entity.name}${f.isBoss ? ' — 정상의 수호자' : ''}`;
  $('data-score').textContent = formatScore(f.entity.score);
  const mv = f.movement;
  const histNote = f.entity.previous_rank === null || f.entity.previous_rank === undefined
    ? '이번 주 신규 진입 (직전 주 순위 없음)'
    : `직전 주 ${f.entity.previous_rank}위 → 이번 주 ${f.rank}위 · ${mv.name}`;

  // AI별 언급
  const stats = f.surfaceStats || [];
  const weak = f.warden.weakest, dom = f.warden.dominant;
  const rows = stats.map((s) => {
    const rune = RUNES[s.rune];
    const isWeak = weak && s.model_id === weak.model_id;
    const isDom = dom && s.model_id === dom.model_id;
    const p = s.trials ? s.mentions / s.trials : 0;
    return `<div class="ai-row ${isWeak ? 'weak' : ''} ${isDom ? 'dominant' : ''}">
      <span class="ai-name"><img src="${asset(rune.icon)}" alt="">${esc(s.name)}</span>
      <span class="ai-bar"><span class="ai-bar-fill" style="width:${Math.round(p * 100)}%;background:${rune.color}"></span></span>
      <span class="ai-stat">${s.mentions}/${s.trials} · ${pct(p)}</span>
      <span class="ai-tag ${isWeak ? 'weak' : (isDom ? 'dom' : '')}">${isWeak ? '약점' : (isDom ? '지배' : '')}</span>
    </div>`;
  }).join('');
  let legend = '';
  if (weak) {
    legend = `<b>${esc(weak.name)}</b>${particle(weak.name, '은', '는')} 이 카테고리 답변 ${weak.trials}번 중 ${weak.mentions}번(${pct(weak.ratio)})만 이 이름을 불렀습니다 → 약점 룬 <b>${RUNES[weak.rune].name}</b>.`
      + (dom ? ` 가장 많이 부른 곳은 <b>${esc(dom.name)}</b> (${pct(dom.ratio)})이며, 공격 패턴 '${esc(f.warden.patternName)}'의 근거입니다.` : '');
  } else {
    legend = '이 층의 AI별 언급 행렬(matrix) 데이터가 아직 없어 기본 약점 룬으로 진행했습니다.';
  }
  // 원래 서페이스 순서 유지, 행렬 창 표기
  const win = tower.matrixWindow ? `${tower.matrixWindow.from_week} ~ ${tower.matrixWindow.to_week} (4주)` : '4주 창';
  $('data-ai-rows').innerHTML = (rows || '<div class="hist-empty">이 카테고리의 matrix 응답이 비어 있습니다.</div>')
    + `<div class="ai-legend">${legend}<br><span style="color:#8a7a63">창: ${esc(win)} · <span class="sample-mini">${esc(tower.sampleLabel || '')}</span></span></div>`;

  // 순위 추이
  $('data-history').innerHTML = `<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 8px;font-size:11.5px;color:#b9a98a;margin-bottom:4px"><span>${esc(histNote)}</span><span>점수 ${formatScore(f.entity.score)} · 간격 ${f.scoreGap}</span></div>${historySvg(f.history || [])}`;

  // 인용 출처
  const cites = f.topCitations || [];
  $('data-citations').innerHTML = cites.length ? cites.map((r) => {
    const u = r.urls && r.urls[0];
    return `<div class="cite-item">
      <div class="cite-top"><span class="cite-domain">${esc(r.domain)}</span><span class="cite-type">${esc(r.typeLabel)}</span><span class="cite-num">인용 응답 ${r.responses}건 · AI ${r.models}곳</span></div>
      ${u ? `<a class="cite-url" href="${esc(u.url)}" target="_blank" rel="noopener" title="${tower.sample ? '샘플 주소 — 실데이터 연결 시 실제 인용 페이지' : '대표 인용 페이지'}">${esc(u.title || u.url)} — ${esc(u.url)}</a>` : ''}
    </div>`;
  }).join('') : '<div class="hist-empty">이 주의 인용 출처(citations) 데이터가 아직 없습니다.</div>';

  // 원문 링크
  const links = [];
  links.push(`<a class="link-pill primary" href="${esc(f.urls.entity)}" target="_blank" rel="noopener">GenRank에서 ${esc(f.entity.name)} 보기 →</a>`);
  if (f.urls.question) links.push(`<a class="link-pill" href="${esc(f.urls.question)}" target="_blank" rel="noopener">질문 원문 보기 →</a>`);
  links.push(`<a class="link-pill" href="${esc(tower.urls.category)}" target="_blank" rel="noopener">${esc(tower.name)} 전체 순위 →</a>`);
  $('data-links').innerHTML = links.join('');

  $('data-note').innerHTML = `측정 주 ${formatWeek(tower.weekStart)} · 방법론 v${esc(tower.methodologyVersion || '—')} · <a href="${esc(tower.urls.site)}" target="_blank" rel="noopener">출처: GenRank.com</a>`
    + `<br>점수는 같은 카테고리·같은 주 안에서만 비교합니다. 게임 규칙 변환은 자체 설계이며 GenRank.com의 결론이 아닙니다.`;

  const onContinue = () => {
    hideDataModal();
    if (info && info.onContinue) info.onContinue();
  };
  const btn = $('data-continue');
  btn.onclick = onContinue;
  btn.textContent = info && info.continueLabel ? info.continueLabel : '유물 선택 →';
  $('overlay-data').classList.remove('hidden');
}

export function hideDataModal() { $('overlay-data').classList.add('hidden'); }

/* ---------------------------------------------------------------- 유물 3택1 */
export function showRelics({ tower, choices, floor, onPick }) {
  $('relic-kicker').textContent = `${floor}층 클리어 보상 · 인용 출처(citations)`;
  $('relic-title').textContent = choices.length ? '인용 출처에서 유물을 고르세요' : '층을 올랐습니다';
  $('relic-count').textContent = choices.length ? `${choices.length}택1` : '';
  const wrap = $('relic-cards');
  wrap.innerHTML = choices.map((r, i) => {
    const u = r.urls && r.urls[0];
    return `<div class="relic-card" role="button" tabindex="0" data-relic="${esc(r.id)}" data-index="${i}" aria-label="${esc(r.name)}: ${esc(r.effect.text)}">
      <span class="relic-key"><kbd>${i + 1}</kbd></span>
      <div class="relic-top">
        <div class="relic-slot" style="background-image:url('${asset(r.slot)}')"><img src="${asset(r.icon)}" alt=""></div>
        <div>
          <div class="relic-rarity" style="color:${r.rarity.color}">${esc(r.rarity.label)} · ${esc(r.typeLabel)}</div>
          <div class="relic-name">${esc(r.name)}</div>
          <div class="relic-type">인용 응답 ${r.responses}건 · 질문 ${r.questions}개 · AI ${r.models}곳</div>
        </div>
      </div>
      <div class="relic-effect">${esc(r.effect.text)}</div>
      <div class="relic-evidence">이 카테고리 답변이 실제로 인용한 출처 도메인 “${esc(r.domain)}”${tower.sample ? ' (샘플)' : ''}</div>
      <div class="relic-src">대표 페이지: ${u ? `<a href="${esc(u.url)}" target="_blank" rel="noopener" title="${tower.sample ? '샘플 주소' : '대표 인용 페이지'}">${esc((u.url || '').replace(/^https?:\/\//, ''))}</a>` : '—'}</div>
    </div>`;
  }).join('') || '<div class="hist-empty">보상으로 고를 유물이 남아 있지 않습니다. 다음 층으로 이어갑니다.</div>';

  const keyHandler = (ev) => {
    const idx = ['1', '2', '3'].indexOf(ev.key);
    if (idx >= 0 && choices[idx]) { ev.preventDefault(); pick(choices[idx]); }
    if (ev.key === 'Enter' && choices.length === 0) { ev.preventDefault(); finish(); }
  };
  const finish = () => {
    window.removeEventListener('keydown', keyHandler);
    $('overlay-relics').classList.add('hidden');
    onPick(null);
  };
  const pick = (r) => {
    if (!r) { finish(); return; }
    window.removeEventListener('keydown', keyHandler);
    $('overlay-relics').classList.add('hidden');
    onPick(r);
  };
  wrap.onclick = (ev) => {
    if (ev.target.closest('a')) return;
    const card = ev.target.closest('.relic-card');
    if (!card) return;
    const r = choices.find((c) => c.id === card.dataset.relic);
    if (r) pick(r);
  };
  wrap.onkeydown = (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const card = ev.target.closest('.relic-card');
    if (!card) return;
    ev.preventDefault();
    const r = choices.find((c) => c.id === card.dataset.relic);
    if (r) pick(r);
  };
  window.addEventListener('keydown', keyHandler);
  $('overlay-relics').classList.remove('hidden');
}

/* ---------------------------------------------------------------- 결과 */
export function showResult({ victory, tower, run, heroId, time, floorIndex, cleared, relics, bossFloor, bossInfo, record }) {
  const hero = HEROES[heroId];
  $('result-kicker').textContent = victory ? '탑 정복 · RUN COMPLETE' : '등반 실패 · RUN OVER';
  $('result-title').textContent = victory ? '탑을 정복했습니다' : `${floorIndex + 1}층에서 쓰러졌습니다`;
  const recText = record ? ` ${record.isNew ? '새 최고 기록' : '최고 기록'} ${mmss(record.bestTime || time)}.` : '';
  $('result-line').innerHTML = (victory
    ? `${esc(tower.name)} 순위탑의 ${tower.floorCount}층을 모두 넘었습니다. 이번 주 AI가 고른 이름들의 근거를 모두 되찾았습니다.`
    : `${esc(tower.name)} 순위탑 ${floorIndex + 1}층 수호자에게 막혔습니다. 같은 카테고리로 바로 다시 오를 수 있습니다.`)
    + ` 파편 ${run.kills}개 격파.${esc(recText)}`;

  const stats = [
    { label: '오른 층', value: `${cleared ? cleared.length : 0}<small>/ ${tower.floorCount}층</small>` },
    { label: '소요 시간', value: mmss(time) },
    { label: '격파한 수호자', value: `${cleared ? cleared.length : 0}<small>명</small>` },
    { label: '획득 유물', value: `${relics.length}<small>개</small>` },
  ];
  $('result-stats').innerHTML = stats.map((s) => `<div class="rs-item"><div class="rs-label">${s.label}</div><div class="rs-value">${s.value}</div></div>`).join('');

  $('result-relics').innerHTML = relics.map((r) =>
    `<div class="relic-mini" style="background-image:url('${asset(r.slot)}')" title="${esc(r.name)} — ${esc(r.effect.text)}"><img src="${asset(r.icon)}" alt="${esc(r.name)}"></div>`
  ).join('');

  const bossEl = $('result-boss');
  if (victory && bossFloor) {
    const b = bossFloor;
    const weak = b.warden.weakest, dom = b.warden.dominant;
    bossEl.innerHTML = `<b>꼭대기 1위 — ${esc(b.entity.name)}</b> (${formatScore(b.entity.score)}점)${b.isBoss ? ' · 정상의 수호자' : ''}<br>`
      + (weak ? `${esc(weak.name)}${particle(weak.name, '은', '는')} ${weak.trials}번 중 ${weak.mentions}번(${pct(weak.ratio)})만 이 이름을 불렀고, ${dom ? `${esc(dom.name)}${particle(dom.name, '은', '는')} ${dom.trials}번 중 ${dom.mentions}번(${pct(dom.ratio)})` : ''} 불렀습니다.`
        : 'AI별 언급 데이터가 없는 카테고리였습니다.')
      + `<br><a href="${esc(b.urls.entity)}" target="_blank" rel="noopener">GenRank에서 ${esc(b.entity.name)} 보기 →</a>`;
    bossEl.classList.remove('hidden');
  } else if (!victory && bossFloor && bossFloor.isBoss) {
    bossEl.innerHTML = `<b>꼭대기의 정체</b> — 이번 주 1위의 이름은 아직 ???입니다. 탑을 다시 올라 직접 확인하세요.`;
    bossEl.classList.remove('hidden');
  } else {
    bossEl.classList.add('hidden');
    bossEl.innerHTML = '';
  }

  const links = [];
  links.push(`<a class="link-pill primary" href="${esc(tower.urls.category)}" target="_blank" rel="noopener">${esc(tower.name)} 전체 순위 보기 →</a>`);
  const lastQ = (victory ? tower.floors[tower.floors.length - 1] : tower.floors[Math.min(floorIndex, tower.floors.length - 1)]);
  if (lastQ && lastQ.urls.question) links.push(`<a class="link-pill" href="${esc(lastQ.urls.question)}" target="_blank" rel="noopener">도전한 질문 보기 →</a>`);
  links.push(`<a class="link-pill" href="${esc(tower.urls.site)}" target="_blank" rel="noopener">GenRank.com 열기 →</a>`);
  $('result-links').innerHTML = links.join('');

  $('result-week').textContent = formatWeek(tower.weekStart);
  const rs = $('result-source');
  rs.href = tower.urls.site;
  rs.textContent = tower.attribution;
  $('result-note').innerHTML = `${tower.sampleLabel ? `<span class="sample-mini">${esc(tower.sampleLabel)}</span> · ` : ''}게임 규칙 변환은 자체 설계이며 GenRank.com의 결론이 아닙니다.`;
  $('result-retry').textContent = victory ? '한 번 더 오르기' : '즉시 다시 오르기';
  $('screen-result').classList.remove('hidden');
}

export function hideResult() { $('screen-result').classList.add('hidden'); }

/* ---------------------------------------------------------------- 보스 페이즈 배너·토스트 */
let phaseTimer = null;
export function showPhaseBanner({ phase, total, rune, patternName, surface, bossName }) {
  const pb = $('phase-banner');
  const r = RUNES[rune] || RUNES.steel;
  $('pb-title').textContent = `제 ${phase} 페이즈 · 약점 룬: ${r.name}`;
  let text = '';
  if (surface) {
    const bossLabel = bossName || '이 이름';
    text = `이 카테고리에서 <b>${esc(surface.name)}</b>${particle(surface.name, '은', '는')} ${surface.trials}번 중 ${surface.mentions}번(${pct(surface.ratio)})만 <b>${esc(bossLabel)}</b>${particle(bossLabel, '을', '를')} 불렀습니다. 약점 룬 <b>${r.name}</b>${roParticle(r.name)} 실드를 깨고, 새 공격 패턴 <b>${esc(patternName)}</b>${particle(patternName, '을', '를')} 피하세요.`;
  } else {
    text = `약점 룬 <b>${r.name}</b> · 공격 패턴 <b>${esc(patternName)}</b>`;
  }
  $('pb-text').innerHTML = text;
  pb.classList.remove('hidden');
  clearTimeout(phaseTimer);
  phaseTimer = setTimeout(() => pb.classList.add('hidden'), 3400);
}
export function hidePhaseBanner() { clearTimeout(phaseTimer); const pb = $('phase-banner'); if (pb) pb.classList.add('hidden'); }

let toastTimer = null;
export function toast(msg, ms = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

export { mmss, pct };
