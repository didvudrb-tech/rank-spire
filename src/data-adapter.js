/*
 * 순위탑: Rank Spire — GenRank API v2 데이터 어댑터
 * ---------------------------------------------------------------
 * 입력: data/genrank-snapshot.json (GenRank API v2 응답 구조를 그대로 담은 스냅샷)
 *   - categories[key].rankings  ← GET /categories/{key}/rankings
 *   - categories[key].matrix    ← GET /categories/{key}/matrix
 *   - categories[key].citations ← GET /categories/{key}/citations
 *   - categories[key].history   ← GET /categories/{key}/history
 *   - categories[key].questions ← GET /categories/{key}/questions
 *   - models / runs / detail    ← GET /models, /runs, /categories/{key}
 * 출력: 게임이 바로 쓸 수 있는 "탑" 모델 (층·수호자·약점 룬·유물·층 제목·원문 링크)
 *
 * 이 파일이 게임 규칙 변환의 전부입니다. API 키는 이 파일에 없고, 브라우저는
 * GenRank.com 을 직접 호출하지 않습니다(서버 측 scripts/fetch_genrank.mjs 가 스냅샷을 갱신).
 */

export const ADAPTER_VERSION = '1.0.0';
export const PROTOTYPE_FLOORS = 5; // 프로토타입: 상위 5개 이름 = 1~5층 (1위가 5층 보스)
export const ATTRIBUTION = '출처: GenRank.com';
export const DISCLAIMER =
  'GenRank 순위를 게임 규칙으로 변환한 자체 설계이며 GenRank.com의 결론이 아닙니다. AI 추천 순위는 품질·판매 순위가 아니며, 점수는 같은 카테고리·같은 측정 주 안에서만 비교합니다.';

/* ------------------------------------------------------------------ 룬(속성) */
export const RUNES = {
  fire: {
    id: 'fire', name: '화염', icon: 'icons/fireball.png', color: '#ff7a3c', glow: 'rgba(255,122,60,0.55)',
    skill: '파이어볼', keyHint: 'K', vfx: 'fireball',
  },
  lightning: {
    id: 'lightning', name: '낙뢰', icon: 'icons/lightning.png', color: '#ffd84d', glow: 'rgba(255,216,77,0.55)',
    skill: '낙뢰', keyHint: 'L', vfx: 'lightning_strike',
  },
  steel: {
    id: 'steel', name: '검풍', icon: 'icons/sword.png', color: '#cfd6e6', glow: 'rgba(207,214,230,0.55)',
    skill: '검풍', keyHint: 'J', vfx: 'slash_horizontal',
  },
  holy: {
    id: 'holy', name: '성광', icon: 'icons/staremblem.png', color: '#ffe9a8', glow: 'rgba(255,233,168,0.55)',
    skill: '성광', keyHint: 'I', vfx: 'holy_light_pillar',
  },
};
export const RUNE_ORDER = ['fire', 'lightning', 'steel', 'holy'];

/* AI 서페이스 → 룬 고정 매핑 (게임 자체 설계).
   실제 /models 응답의 model_id 로 먼저 찾고, 없으면 표시 이름으로 찾고,
   그래도 모르는 새 서페이스는 model_id 해시로 4개 룬 중 하나에 배정한다. */
export const SURFACE_RUNE_BY_MODEL = {
  'openai/chatgpt': 'fire',
  'anthropic/claude': 'steel',
  'google/gemini': 'lightning',
  'naver/ai-briefing': 'fire',
  'naver/ai-tab': 'steel',
  'google/ai-overviews': 'holy',
};
export const SURFACE_RUNE_BY_NAME = {
  'ChatGPT': 'fire',
  'Claude': 'steel',
  'Gemini': 'lightning',
  '네이버 AI 브리핑': 'fire',
  '네이버 AI탭': 'steel',
  '구글 AI 개요': 'holy',
};

export function runeForSurface(surface) {
  if (!surface) return 'steel';
  const byId = SURFACE_RUNE_BY_MODEL[surface.model_id];
  if (byId) return byId;
  const byName = SURFACE_RUNE_BY_NAME[surface.name];
  if (byName) return byName;
  let h = 0;
  const s = String(surface.model_id || surface.name || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return RUNE_ORDER[h % RUNE_ORDER.length];
}

/* 지배 서페이스(가장 많이 부른 AI) → 수호자의 공격 패턴 */
export const PATTERNS = {
  fire: { id: 'fire', name: '불꽃 돌진', desc: '직선으로 돌진하며 불길을 남깁니다' },
  lightning: { id: 'lightning', name: '연쇄 뇌격', desc: '거리를 두고 발밑에 낙뢰를 떨어뜨립니다' },
  steel: { id: 'steel', name: '연속 검풍', desc: '달려들어 3연속 베기를 퍼붓습니다' },
  holy: { id: 'holy', name: '심판의 빛', desc: '발밑에 빛기둥을 예고한 뒤 내리꽂습니다' },
};

/* 직전 주 순위 변동 → 수호자 변형 */
export function movementFor(entity) {
  const prev = entity.previous_rank;
  const rank = entity.rank;
  if (prev === null || prev === undefined) {
    return { id: 'new', name: '새 얼굴', tag: 'NEW', note: '이번 주 처음 순위권에 든 이름',
      hpMul: 0.95, speedMul: 1.05, dmgMul: 1.0, shieldMul: 1.0 };
  }
  const diff = prev - rank; // +면 상승
  if (diff >= 2) {
    return { id: 'surge', name: '돌풍 정예', tag: `▲${diff}`, note: `지난주 ${prev}위 → 이번 주 ${rank}위 (+${diff})`,
      hpMul: 0.94, speedMul: 1.18, dmgMul: 1.12, shieldMul: 0.95 };
  }
  if (diff <= -1) {
    return { id: 'wobble', name: '흔들리는 자', tag: `▼${-diff}`, note: `지난주 ${prev}위 → 이번 주 ${rank}위 (−${-diff})`,
      hpMul: 1.22, speedMul: 0.94, dmgMul: 1.0, shieldMul: 1.3 };
  }
  return { id: 'steady', name: '자리 지킨 자', tag: '–', note: `지난주 ${prev}위 → 이번 주 ${rank}위 (변동 없음)`,
    hpMul: 1.0, speedMul: 1.0, dmgMul: 1.0, shieldMul: 1.0 };
}

/* 인용 출처 유형 → 유물 계열과 효과 (게임 자체 설계) */
export const CITATION_TYPES = {
  media:     { label: '언론·미디어', effectKey: 'steelDmg',    effectText: '검풍(J) 피해 +25%',          icons: ['oraclebook', 'sealedscroll'], icon: 'oraclebook' },
  community: { label: '커뮤니티',    effectKey: 'dashCd',      effectText: '대시 재사용 대기 −30%',      icons: ['rune', 'amulet'], icon: 'rune' },
  reference: { label: '레퍼런스',    effectKey: 'skillDmg',    effectText: '스킬 피해 +25%',             icons: ['grimoire', 'chalice'], icon: 'grimoire' },
  directory: { label: '디렉터리',    effectKey: 'maxHp',       effectText: '최대 체력 +25 (즉시 회복)',  icons: ['runestone', 'map'], icon: 'runestone' },
  shopping:  { label: '쇼핑',        effectKey: 'lifesteal',   effectText: '적 격파 시 체력 +8',         icons: ['goldmedal', 'crown'], icon: 'goldmedal' },
  social:    { label: '소셜',        effectKey: 'moveSpeed',   effectText: '이동 속도 +12%',            icons: ['wingboots', 'compass'], icon: 'wingboots' },
  portal:    { label: '포털',        effectKey: 'mpRegen',     effectText: '마나 재생 +50%',            icons: ['sapphire', 'hourglass'], icon: 'hourglass' },
  public:    { label: '공공',        effectKey: 'damageTaken', effectText: '받는 피해 −15%',            icons: ['sunstone', 'sigil'], icon: 'sunstone' },
  other:     { label: '기타',        effectKey: 'attackSpeed', effectText: '공격 속도 +15%',            icons: ['gem', 'pocketwatch'], icon: 'pocketwatch' },
};

export const RARITIES = [
  { id: 'mythic',     label: '신화', min: 36, color: '#ff5f82', slot: 'slot_mythic' },
  { id: 'legendary',  label: '전설', min: 28, color: '#f9ad30', slot: 'slot_legendary' },
  { id: 'epic',       label: '영웅', min: 22, color: '#c88bf7', slot: 'slot_epic' },
  { id: 'rare',       label: '희귀', min: 16, color: '#6fb1ff', slot: 'slot_rare' },
  { id: 'uncommon',   label: '고급', min: 10, color: '#5ec973', slot: 'slot_uncommon' },
  { id: 'common',     label: '일반', min: 0,  color: '#a3a9b8', slot: 'slot_common' },
];

export function rarityFor(responses) {
  return RARITIES.find((r) => responses >= r.min) || RARITIES[RARITIES.length - 1];
}

/* --------------------------------------------------------------- URL 헬퍼 */
export function siteBase(snapshot) {
  return (snapshot && snapshot.source && snapshot.source.siteBase) || 'https://www.genrank.com/ko-kr';
}
export function genrankUrls(snapshot, { categoryKey, entitySlug, questionSlug } = {}) {
  const base = siteBase(snapshot);
  const urls = { site: base, category: null, entity: null, question: null };
  if (categoryKey) urls.category = `${base}/c/${encodeURIComponent(categoryKey)}`;
  if (entitySlug) urls.entity = `${base}/e/${encodeURIComponent(entitySlug)}`;
  if (questionSlug) urls.question = `${base}/q/${encodeURIComponent(questionSlug)}`;
  return urls;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** '2026-12-27' → '2026.12.27 (일) 측정 주' */
export function formatWeek(weekStart) {
  if (!weekStart) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(weekStart);
  if (!m) return String(weekStart);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${m[1]}.${m[2]}.${m[3]} (${WEEKDAYS[d.getUTCDay()]}) 측정 주`;
}

export function formatScore(score) {
  if (score === null || score === undefined || Number.isNaN(+score)) return '—';
  return (+score).toFixed(1);
}

export function sampleInfo(snapshot) {
  const isSample = !!(snapshot && snapshot.sample);
  return {
    sample: isSample,
    label: isSample ? (snapshot.sampleLabel || '[샘플 데이터 · API 연결 전]') : '',
    notice: isSample ? (snapshot.sampleNote || '') : '',
  };
}

/* ------------------------------------------------------------- 스냅샷 로드 */
export async function loadSnapshot(url = 'data/genrank-snapshot.json') {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`스냅샷을 불러오지 못했습니다 (HTTP ${res.status})`);
  const snap = await res.json();
  if (!snap || snap.kind !== 'genrank-snapshot' || !snap.categories) {
    throw new Error('스냅샷 형식이 올바르지 않습니다 (kind: genrank-snapshot 필요)');
  }
  return snap;
}

/* ------------------------------------------------- 시작 화면: 카테고리 카드 */
export function listCategoryCards(snapshot) {
  const keys = (snapshot.featured && snapshot.featured.length)
    ? snapshot.featured
    : Object.keys(snapshot.categories);
  return keys.map((key) => {
    const c = snapshot.categories[key];
    if (!c) return null;
    const summary = c.summary || (c.detail && c.detail.category) || { key, name_ko: key };
    const rankings = (c.rankings && c.rankings.rankings) || [];
    const top = rankings[0] || (summary.leaders && summary.leaders[0]) || null;
    const second = rankings[1] || null;
    let delta = null;
    if (top && top.previous_rank !== undefined && top.previous_rank !== null && top.rank !== undefined) {
      delta = top.previous_rank - top.rank;
    }
    return {
      key,
      name: summary.name_ko || key,
      nameEn: summary.name_en || '',
      icon: `icons/${c.icon || 'star'}.png`,
      leader: top ? { name: top.name || top.name_ko, score: top.score } : null,
      second: second ? { name: second.name, score: second.score } : null,
      delta,
      brands: summary.brands ?? rankings.length,
      questions: summary.questions ?? 0,
      weekStart: (c.rankings && c.rankings.week_start) || snapshot.week_start,
      sample: !!snapshot.sample,
    };
  }).filter(Boolean);
}

/* -------------------------------------------- 카테고리 응답 → 탑(던전) 모델 */
function ratioOf(cell) {
  if (!cell || !cell.trials) return 0;
  return cell.mentions / cell.trials;
}

function buildRelicFromDomain(domain, index) {
  const typeDef = CITATION_TYPES[domain.type] || CITATION_TYPES.other;
  const rar = rarityFor(domain.responses || 0);
  const iconId = (typeDef.icons && typeDef.icons[index % typeDef.icons.length]) || typeDef.icon;
  const urls = Array.isArray(domain.urls) ? domain.urls.filter((u) => u && u.url) : [];
  const rep = urls[0] || null;
  return {
    id: `relic:${domain.domain}`,
    domain: domain.domain,
    name: `${domain.domain}의 인장`,
    type: domain.type,
    typeLabel: typeDef.label,
    responses: domain.responses || 0,
    questions: domain.questions || 0,
    models: domain.models || 0,
    rarity: rar,
    slot: `ui/dark_fantasy/slots/${rar.slot}.png`,
    icon: `icons/${iconId}.png`,
    effect: { key: typeDef.effectKey, text: typeDef.effectText },
    urls,
    sourceUrl: rep ? rep.url : null,
    sourceTitle: rep ? (rep.title || rep.url) : null,
    sourceResponses: rep ? rep.responses : null,
  };
}

export function buildTower(snapshot, categoryKey) {
  const cat = snapshot.categories && snapshot.categories[categoryKey];
  if (!cat) {
    const err = new Error(`카테고리 '${categoryKey}' 스냅샷이 없습니다`);
    err.code = 'EMPTY_CATEGORY';
    throw err;
  }
  const rankingsResp = cat.rankings || {};
  const allRankings = (rankingsResp.rankings || []).slice().sort((a, b) => a.rank - b.rank);
  if (!allRankings.length) {
    const err = new Error('이 카테고리는 아직 측정된 순위가 없습니다');
    err.code = 'EMPTY_RANKINGS';
    throw err;
  }
  const summary = cat.summary || (cat.detail && cat.detail.category) || { key: categoryKey, name_ko: categoryKey };
  const weekStart = rankingsResp.week_start || snapshot.week_start;
  const previousWeek = rankingsResp.previous_week || snapshot.previous_week || null;
  const surfaces = (cat.matrix && cat.matrix.surfaces) || [];
  const matrixRows = new Map();
  for (const row of ((cat.matrix && cat.matrix.rows) || [])) {
    if (row && row.slug) matrixRows.set(row.slug, row);
    if (row && row.id) matrixRows.set(row.id, row);
  }
  const matrixWindow = (cat.matrix && cat.matrix.window) || null;
  const questions = (cat.questions && cat.questions.questions) || [];
  const historyWeeks = ((cat.history && cat.history.weeks) || []).map((w) => w.week_start);
  const historyPoints = (cat.history && cat.history.points) || [];
  const citations = ((cat.citations && cat.citations.domains) || []).slice()
    .sort((a, b) => (b.responses || 0) - (a.responses || 0));
  const relics = citations.map((d, i) => buildRelicFromDomain(d, i));
  const baseUrls = genrankUrls(snapshot, { categoryKey });

  // 층 구성: 상위 N개를 뒤집어 1층 = N위 ... 꼭대기 층 = 1위(보스)
  const floorCount = Math.min(PROTOTYPE_FLOORS, allRankings.length);
  const chosen = allRankings.slice(0, floorCount).reverse();
  const floors = chosen.map((entity, idx) => {
    const floor = idx + 1;
    const isBoss = floor === floorCount;
    const movement = movementFor(entity);
    const row = matrixRows.get(entity.slug) || matrixRows.get(entity.id) || null;

    // 서페이스별 멘션 비율 → 약점(가장 낮은 지지) / 지배(가장 높은 지지)
    let surfaceStats = [];
    if (row && Array.isArray(row.cells)) {
      surfaceStats = row.cells.map((cell, i) => {
        const surf = surfaces.find((s) => s.model_id === cell.model_id) || surfaces[i] || { model_id: cell.model_id, name: cell.model_id };
        const rune = runeForSurface(surf);
        return {
          model_id: cell.model_id, name: surf.name || cell.model_id, role: surf.role || 'scored',
          weight: surf.weight ?? null, trials: cell.trials || 0, mentions: cell.mentions || 0,
          ratio: ratioOf(cell), ratioPct: Math.round(ratioOf(cell) * 1000) / 10, rune,
        };
      });
    }
    const ascending = surfaceStats.slice().sort((a, b) => a.ratio - b.ratio || a.mentions - b.mentions);
    const descending = surfaceStats.slice().sort((a, b) => b.ratio - a.ratio || b.mentions - a.mentions);
    const weakest = ascending[0] || null;
    const strongest = descending[0] || null;
    const patternRune = strongest ? strongest.rune : 'steel';
    const pattern = PATTERNS[patternRune] || PATTERNS.steel;

    // 보스(꼭대기 층) 3페이즈: 지지가 낮은 서페이스부터 룬 중복 없이 3개
    const phaseRunes = [];
    for (const s of ascending) {
      if (!phaseRunes.find((p) => p.rune === s.rune)) phaseRunes.push({ rune: s.rune, surface: s });
      if (phaseRunes.length === 3) break;
    }

    // 점수 간격 = 다음 순위와의 점수 차 (수호자 위력 보정)
    const nextEntity = allRankings.find((r) => r.rank === entity.rank + 1);
    const gap = nextEntity ? Math.max(0.5, entity.score - nextEntity.score) : Math.max(0.5, entity.score * 0.08);

    const question = questions.length ? questions[(floor - 1) % questions.length] : null;
    const eid = row ? (row.id || entity.id) : entity.id;
    const history = historyWeeks.map((w) => {
      const pt = historyPoints.find((p) => p.week_start === w && (p.entity_id === eid || p.entity_id === entity.id));
      return { weekStart: w, rank: pt ? pt.rank : null, score: pt ? pt.score : null };
    });

    // 이 층에 쓸 인용 출처(상위 2개 도메인) + 유물 후보
    return {
      floor,
      isBoss,
      rank: entity.rank,
      entity: {
        id: entity.id, slug: entity.slug, name: entity.name, score: entity.score,
        rank: entity.rank, previous_rank: entity.previous_rank ?? null,
        delta: entity.previous_rank != null ? entity.previous_rank - entity.rank : null,
        url: genrankUrls(snapshot, { entitySlug: entity.slug }).entity,
      },
      movement,
      scoreGap: Math.round(gap * 10) / 10,
      title: question ? question.text : `${entity.rank}위 ${entity.name}`,
      question: question ? {
        slug: question.slug, text: question.text, intent: question.intent,
        url: genrankUrls(snapshot, { questionSlug: question.slug }).question,
      } : null,
      warden: {
        patternId: pattern.id, patternName: pattern.name, patternDesc: pattern.desc,
        dominant: strongest, weakest,
        weaknessRune: weakest ? weakest.rune : 'steel',
        weaknessKnown: !!weakest,
        hasShield: true,
        phases: isBoss ? phaseRunes.map((p, i) => ({
          phase: i + 1, rune: p.rune, surface: p.surface,
        })) : [],
      },
      surfaceStats,
      matrixRow: row,
      history,
      // 데이터 스냅샷 팝업용 인용 출처 상위 3개
      topCitations: relics.slice(0, 3),
      urls: {
        entity: genrankUrls(snapshot, { entitySlug: entity.slug }).entity,
        question: question ? genrankUrls(snapshot, { questionSlug: question.slug }).question : null,
        category: baseUrls.category,
      },
    };
  });

  return {
    adapterVersion: ADAPTER_VERSION,
    key: categoryKey,
    name: summary.name_ko || categoryKey,
    nameEn: summary.name_en || '',
    icon: `icons/${cat.icon || 'star'}.png`,
    weekStart,
    previousWeek,
    methodologyVersion: rankingsResp.methodology_version || snapshot.methodology_version || null,
    brands: summary.brands ?? allRankings.length,
    questionCount: summary.questions ?? questions.length,
    matrixWindow,
    surfaces,
    sample: !!snapshot.sample,
    sampleLabel: snapshot.sample ? (snapshot.sampleLabel || '[샘플 데이터 · API 연결 전]') : '',
    attribution: (snapshot.source && snapshot.source.attribution) || ATTRIBUTION,
    source: snapshot.source || null,
    generatedAt: snapshot.generatedAt || null,
    urls: { category: baseUrls.category, site: baseUrls.site },
    floors,
    floorCount,
    relics,
    // 전체 순위 정보(텍스트 표·검증용) — 상위 10개까지만 스냅샷에 존재
    rankingSnapshot: allRankings.slice(0, 10),
  };
}

/* ---------------------------------------------- 층 클리어 보상: 유물 3택1 */
export function relicChoicesForFloor(tower, floor, ownedIds = []) {
  const owned = new Set(ownedIds);
  const pool = tower.relics.filter((r) => !owned.has(r.id));
  if (pool.length === 0) return [];
  const take = Math.min(3, pool.length);
  const start = ((Math.max(1, floor) - 1) * 2) % pool.length;
  const out = [];
  for (let i = 0; i < take; i++) out.push(pool[(start + i) % pool.length]);
  return out;
}

/* 유물 효과 합산 (game.js 가 사용) */
export function summarizeRelics(relics) {
  const totals = { steelDmg: 0, skillDmg: 0, dashCd: 0, maxHp: 0, lifesteal: 0, moveSpeed: 0, mpRegen: 0, damageTaken: 0, attackSpeed: 0 };
  for (const r of relics) {
    const k = r.effect && r.effect.key;
    if (k in totals) totals[k] += 1;
  }
  return {
    steelDmgMul: 1 + 0.25 * totals.steelDmg,
    skillDmgMul: 1 + 0.25 * totals.skillDmg,
    dashCdMul: Math.max(0.35, 1 - 0.30 * totals.dashCd),
    bonusMaxHp: 25 * totals.maxHp,
    lifestealPerKill: 8 * totals.lifesteal,
    moveSpeedMul: 1 + 0.12 * totals.moveSpeed,
    mpRegenMul: 1 + 0.50 * totals.mpRegen,
    damageTakenMul: Math.max(0.4, 1 - 0.15 * totals.damageTaken),
    attackSpeedMul: 1 + 0.15 * totals.attackSpeed,
  };
}

/* 스크린리더·검색엔진용 텍스트 요약 (같은 데이터의 시맨틱 표현) */
export function towerTextSummary(tower) {
  return {
    heading: `${tower.name} 순위탑 — ${formatWeek(tower.weekStart)}`,
    rows: tower.floors.map((f) => ({
      floor: f.floor,
      name: f.entity.name,
      rank: f.rank,
      score: formatScore(f.entity.score),
      prev: f.entity.previous_rank,
      movement: f.movement.name,
      weakness: f.warden.weakest ? `${f.warden.weakest.name} (${f.warden.weakest.mentions}/${f.warden.weakest.trials}) → ${RUNES[f.warden.weaknessRune].name} 룬` : '—',
      question: f.title,
      link: f.urls.entity,
    })),
  };
}
