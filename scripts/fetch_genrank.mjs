#!/usr/bin/env node
/**
 * 순위탑: Rank Spire — GenRank API v2 주간 스냅샷 갱신 스크립트
 * ============================================================================
 *  - 서버(또는 GitHub Actions)에서만 실행합니다. API 키는 브라우저로 가지 않습니다.
 *  - 출력: data/genrank-snapshot.json — data-adapter.js 가 읽는 것과 같은 형식
 *          (샘플 스냅샷과 스키마가 같아서, 이 파일을 덮어쓰면 게임 코드 수정 0줄로 반영)
 *
 *  사용법:
 *    GENRANK_API_KEY=grk_... node scripts/fetch_genrank.mjs
 *    GENRANK_API_KEY=... node scripts/fetch_genrank.mjs --dry-run   (호출·검증만, 파일 쓰기 없음)
 *
 *  환경 변수:
 *    GENRANK_API_KEY         (필수) GitHub Actions Secret — 저장소 파일에 넣지 마세요
 *    GENRANK_FEATURED_KEYS   (선택) 'key1,key2,key3' — 없으면 직전 스냅샷의 featured 사용
 *    GENRANK_MAX_FEATURED    (선택, 기본 3) 첫 화면 탑 개수
 *    GENRANK_THROTTLE_MS     (선택, 기본 2200ms) 요청 간격 — 개발 트랙 30 req/min 안전
 *    GENRANK_LANGUAGE        (선택, 기본 ko)
 *
 *  호출 경로 (카테고리 1개당 6회, 총 ~21회):
 *    GET /runs?language=ko&weeks=4                      → 최신 완료 측정 주 확인
 *    GET /models?language=ko                            → AI 6개 서페이스(가중치)   ※ 선택(없으면 matrix.surfaces로 대체)
 *    GET /categories?language=ko&limit=1000             → 카테고리 요약(leaders)
 *    GET /categories/{key}?language=ko                  → 카테고리 상세·rollup
 *    GET /categories/{key}/rankings?language=ko&limit=10
 *    GET /categories/{key}/matrix?language=ko&limit=10
 *    GET /categories/{key}/citations?language=ko&limit=20&urls=3
 *    GET /categories/{key}/history?language=ko&weeks=8&top=10
 *    GET /categories/{key}/questions?language=ko&limit=20
 *
 *  한도 대응: ETag/If-None-Match(304 시 캐시 본문 재사용), 429 Retry-After 대기 후 재시도,
 *            503 Retry-After 백오프, 부분 실패 시 직전 스냅샷 값으로 채우고 errors[] 에 기록.
 *  일요일(KST)은 측정일이라 일 한도가 기본값 → 주간 갱신은 월요일 09:00 KST에 실행합니다.
 */

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SNAPSHOT_PATH = path.join(ROOT, 'data', 'genrank-snapshot.json');
const ETAG_CACHE_PATH = path.join(ROOT, 'data', '.etag-cache.json');

const API_BASE = (process.env.GENRANK_API_BASE || 'https://www.genrank.com/api/v2').replace(/\/$/, '');
const LANGUAGE = process.env.GENRANK_LANGUAGE || 'ko';
const SITE_BASE = process.env.GENRANK_SITE_BASE || {
  ko: 'https://www.genrank.com/ko-kr',
  en: 'https://www.genrank.com/en-us',
  ja: 'https://www.genrank.com/ja-jp',
}[LANGUAGE] || 'https://www.genrank.com/ko-kr';
const API_KEY = process.env.GENRANK_API_KEY || '';
const THROTTLE_MS = Number(process.env.GENRANK_THROTTLE_MS ?? 2200);
const MAX_FEATURED = Number(process.env.GENRANK_MAX_FEATURED ?? 3);
const DRY_RUN = process.argv.includes('--dry-run');
// 실제 GenRank API v2 /categories 의 카테고리 키 (2026-12-27 기준 657개 중 기본 3개)
const DEFAULT_FEATURED = ['software-ai-assistants', 'places-travel', 'content-gaming-indie'];
const CATEGORY_ICONS = { 'software-ai-assistants': 'chip', 'places-travel': 'balloon', 'content-gaming-indie': 'gamepad', 'software-ai': 'chip', 'content-gaming': 'gamepad' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class ApiError extends Error {
  constructor(status, code, message, retryAfter = null) {
    super(message);
    this.status = status; this.code = code; this.retryAfter = retryAfter;
  }
}

let lastRequestAt = 0;
let etagCache = {};
let requestCount = 0;

async function loadEtagCache() {
  try { etagCache = JSON.parse(await readFile(ETAG_CACHE_PATH, 'utf8')); } catch { etagCache = {}; }
}
async function saveEtagCache() {
  try { await writeFile(ETAG_CACHE_PATH, JSON.stringify(etagCache)); } catch { /* ignore */ }
}

/** GenRank API v2 GET 한 번 (스로틀·ETag·429/503 재시도 포함) */
async function apiGet(route, params = {}, attempt = 1) {
  const qs = new URLSearchParams({ language: LANGUAGE, ...params });
  const url = `${API_BASE}${route}?${qs.toString()}`;
  const cached = etagCache[url];
  // 분당 한도(개발 트랙 30/min)를 넘지 않도록 요청 간격 유지
  const wait = THROTTLE_MS - (Date.now() - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  requestCount += 1;

  const headers = { Authorization: `Bearer ${API_KEY}`, Accept: 'application/json' };
  if (cached && cached.etag) headers['If-None-Match'] = cached.etag;

  let res;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    if (attempt <= 3) { await sleep(3000 * attempt); return apiGet(route, params, attempt + 1); }
    throw new ApiError(0, 'NETWORK', `network error: ${err.message}`);
  }

  if (res.status === 304 && cached) {
    console.log(`  304 ${route} (ETag 캐시 재사용)`);
    return cached.body;
  }
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }

  const rate = res.headers.get('x-ratelimit-remaining');
  const quota = res.headers.get('x-quota-remaining');
  const quotaMonth = res.headers.get('x-quota-month-remaining');

  if (res.status === 429 || res.status === 503) {
    if (attempt <= 3) {
      const retry = Number(res.headers.get('retry-after')) || body?.retry_after_seconds || (res.status === 429 ? 30 : 5);
      console.warn(`  ${res.status} ${body?.code || ''} — ${retry}s 대기 후 재시도 (${attempt}/3)`);
      await sleep((retry + 1) * 1000);
      return apiGet(route, params, attempt + 1);
    }
    throw new ApiError(res.status, body?.code || 'UNAVAILABLE', body?.error || `HTTP ${res.status}`, Number(res.headers.get('retry-after')) || null);
  }
  if (!res.ok) {
    throw new ApiError(res.status, body?.code || 'ERROR', body?.error || `HTTP ${res.status}`);
  }
  const etag = res.headers.get('etag');
  if (etag && body) etagCache[url] = { etag, body };
  console.log(`  200 ${route} (rate left ${rate ?? '?'}, day ${quota ?? '?'}, month ${quotaMonth ?? '?'})`);
  return body;
}

async function readPreviousSnapshot() {
  try { return JSON.parse(await readFile(SNAPSHOT_PATH, 'utf8')); } catch { return null; }
}

function pickSummary(categoriesResp, key) {
  const list = categoriesResp?.categories || [];
  return list.find((c) => c.key === key) || null;
}

async function fetchCategory(key, prevSnap, errors) {
  const prev = prevSnap?.categories?.[key] || null;
  const out = {
    summary: prev?.summary || null, detail: prev?.detail || null,
    rankings: prev?.rankings || null, matrix: prev?.matrix || null,
    citations: prev?.citations || null, history: prev?.history || null,
    questions: prev?.questions || null,
    icon: prev?.icon || CATEGORY_ICONS[key] || 'star',
  };
  const calls = [
    ['detail', `/categories/${encodeURIComponent(key)}`, {}, (r) => ({ meta: r.meta, category: r.category, ancestors: r.ancestors || [], children: r.children || [], rollup: r.rollup || null })],
    ['rankings', `/categories/${encodeURIComponent(key)}/rankings`, { limit: 10, offset: 0 }, (r) => r],
    ['matrix', `/categories/${encodeURIComponent(key)}/matrix`, { limit: 10 }, (r) => r],
    ['citations', `/categories/${encodeURIComponent(key)}/citations`, { limit: 20, urls: 3 }, (r) => r],
    ['history', `/categories/${encodeURIComponent(key)}/history`, { weeks: 8, top: 10 }, (r) => r],
    ['questions', `/categories/${encodeURIComponent(key)}/questions`, { limit: 20, offset: 0 }, (r) => r],
  ];
  for (const [field, route, params, shape] of calls) {
    try {
      const resp = await apiGet(route, params);
      out[field] = shape(resp);
    } catch (err) {
      errors.push({ category: key, field, route, status: err.status, code: err.code, message: err.message, at: new Date().toISOString() });
      console.warn(`  ! ${key}/${field} 실패: ${err.code} ${err.message}${out[field] ? ' (직전 스냅샷 값 유지)' : ''}`);
    }
  }
  return out;
}

async function main() {
  if (!API_KEY) {
    console.error('GENRANK_API_KEY 환경 변수가 없습니다. GitHub Actions Secret 또는 셸 환경에만 넣어 주세요.');
    process.exit(1);
  }
  if (!/^grk_/.test(API_KEY)) console.warn('경고: GENRANK_API_KEY 가 grk_ 로 시작하지 않습니다. 키 형식을 확인하세요.');
  await loadEtagCache();
  const prevSnap = await readPreviousSnapshot();

  console.log('1) /runs — 최신 완료 측정 주 확인');
  const runs = await apiGet('/runs', { weeks: 4, scope: 'national' });
  const completed = (runs?.runs || [])
    .filter((r) => r.scope === 'national' && (!r.language || r.language === LANGUAGE) && r.status === 'completed')
    .sort((a, b) => (a.week_start < b.week_start ? 1 : -1));
  if (!completed.length) {
    console.error('완료된 국내 측정 주(runs.status=completed)가 없습니다. 직전 스냅샷을 그대로 둡니다.');
    process.exit(2);
  }
  const latest = completed[0];
  const weekStart = latest.week_start;
  // 같은 주에 완료 run 이 여러 개일 수 있으므로 '서로 다른 측정 주' 기준으로 직전 주를 고릅니다.
  const distinctWeeks = [...new Set(completed.map((r) => r.week_start))].sort().reverse();
  const previousWeek = distinctWeeks[1] || prevSnap?.previous_week || null;
  const methodologyVersion = runs?.meta?.methodology_version || prevSnap?.methodology_version || '7.3';
  console.log(`   최신 완료 주: ${weekStart} (직전 ${previousWeek})`);

  console.log('2) /models, /categories');
  const errors = [];
  let models = null;
  try { models = await apiGet('/models', {}); } catch (err) {
    errors.push({ field: 'models', route: '/models', status: err.status, code: err.code, message: err.message });
    models = prevSnap?.models || { meta: {}, models: [], retired: [] };
  }
  const categoriesResp = await apiGet('/categories', { limit: 1000 });
  const allCats = categoriesResp?.categories || [];
  console.log(`   카테고리 ${allCats.length}개, 서페이스 ${(models?.models || []).length}곳`);

  // 샘플 스냅샷의 featured(가상 키)는 쓰지 않고, 실데이터 스냅샷의 featured만 이어 씁니다.
  const prevFeatured = Array.isArray(prevSnap?.featured) && !prevSnap?.sample ? prevSnap.featured : [];
  const wanted = (process.env.GENRANK_FEATURED_KEYS
    ? process.env.GENRANK_FEATURED_KEYS.split(',').map((s) => s.trim()).filter(Boolean)
    : (prevFeatured.length ? prevFeatured : DEFAULT_FEATURED)
  ).slice(0, MAX_FEATURED);

  const featured = [];
  const collected = {};
  for (const key of wanted) {
    const summary = pickSummary(categoriesResp, key);
    if (!summary && !prevSnap?.categories?.[key]?.summary) {
      console.warn(`   건너뜀: 카테고리 '${key}' 가 /categories 에 없습니다.`);
      continue;
    }
    console.log(`3) 카테고리 '${key}' — 6개 응답 수집`);
    const cat = await fetchCategory(key, prevSnap, errors);
    cat.summary = summary
      ? { key: summary.key, name_ko: summary.name_ko, name_en: summary.name_en, name_ja: summary.name_ja ?? null,
          level: summary.level, geo_mode: summary.geo_mode, parent_key: summary.parent_key,
          questions: summary.questions, regional_questions: summary.regional_questions, brands: summary.brands,
          leaders: summary.leaders || [], match: summary.match || null }
      : cat.summary;
    if (!cat.rankings || !Array.isArray(cat.rankings.rankings) || cat.rankings.rankings.length === 0) {
      console.warn(`   '${key}' 순위 응답이 비어 있어 featured 에서 제외합니다.`);
      errors.push({ category: key, field: 'rankings', code: 'EMPTY', message: 'no rankings' });
      continue;
    }
    // 실패한 필드는 직전 스냅샷 값 유지 (fetchCategory 가 prev 로 채워 둠)
    collected[key] = cat;
    featured.push(key);
  }

  if (!featured.length) {
    console.error('갱신 가능한 카테고리가 없습니다. 직전 스냅샷을 유지합니다.');
    process.exit(3);
  }

  // 직전 스냅샷(실데이터)의 featured 였다가 이번에 빠진 카테고리만 유지합니다.
  // 샘플 스냅샷의 가상 카테고리(ai-search-tools 등)는 절대 끌고 오지 않습니다.
  const categories = {};
  if (prevSnap?.categories && !prevSnap?.sample) {
    for (const k of prevFeatured) {
      if (!featured.includes(k) && prevSnap.categories[k]) categories[k] = prevSnap.categories[k];
    }
  }
  for (const key of featured) categories[key] = collected[key];

  const snapshot = {
    snapshotVersion: '1.0.0',
    kind: 'genrank-snapshot',
    sample: false,
    sampleLabel: '',
    sampleNote: '',
    source: {
      name: 'GenRank.com', attribution: '출처: GenRank.com', apiBase: API_BASE, language: LANGUAGE, siteBase: SITE_BASE,
      licenseNote: 'GenRank.com Data는 출처 표기(출처: GenRank.com) 조건으로 자체 제품에 사용할 수 있습니다. 이 게임의 규칙 변환은 서비스 자체 설계이며 GenRank.com의 결론이 아닙니다.',
    },
    generatedAt: new Date().toISOString(),
    week_start: weekStart,
    previous_week: previousWeek,
    methodology_version: methodologyVersion,
    featured,
    runs,
    models,
    categories,
    errors,
  };
  return snapshot;
}

main().then(async (snapshot) => {
  await saveEtagCache();
  if (!snapshot) return;
  if (DRY_RUN) {
    console.log(`dry-run 완료: featured=${snapshot.featured.join(',')} week=${snapshot.week_start} 요청 ${requestCount}회 errors=${snapshot.errors.length}`);
    return;
  }
  await mkdir(path.dirname(SNAPSHOT_PATH), { recursive: true });
  const tmp = `${SNAPSHOT_PATH}.tmp`;
  await writeFile(tmp, JSON.stringify(snapshot, null, 1), 'utf8');
  await rename(tmp, SNAPSHOT_PATH);
  console.log(`저장 완료: ${SNAPSHOT_PATH} — featured ${snapshot.featured.length}개, 주 ${snapshot.week_start}, 요청 ${requestCount}회, errors ${snapshot.errors.length}`);
}).catch((err) => {
  console.error('스냅샷 갱신 실패:', err.code || '', err.message);
  process.exit(1);
});
