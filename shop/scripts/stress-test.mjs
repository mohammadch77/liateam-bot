#!/usr/bin/env node
/**
 * Comprehensive multi-route stress test for the Avina storefront, blog, search, live-chat, and health endpoints.
 *
 * Usage:
 *   node scripts/stress-test.mjs [base-url] [--phases=10:8,30:10,60:12,100:12]
 *
 * Defaults:
 *   base-url = http://127.0.0.1:3861
 *   phases   = 10:8,30:10,60:12,100:12  (concurrency:durationSeconds)
 */
const baseUrl = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'http://127.0.0.1:3861').replace(/\/$/, '');
const phasesArg = process.argv.find((a) => a.startsWith('--phases='))?.slice('--phases='.length) || '10:8,30:10,60:12,100:12';
const phases = phasesArg.split(',').map((p) => {
  const [c, s] = p.split(':').map(Number);
  return { concurrency: c || 10, seconds: s || 8 };
});

async function discoverPaths() {
  const paths = [
    { name: 'home', path: '/', weight: 18 },
    { name: 'shop', path: '/shop', weight: 15 },
    { name: 'shop_price', path: '/shop?sort=price_asc', weight: 10 },
    { name: 'packs', path: '/shop/packs', weight: 8 },
    { name: 'search', path: '/shop/search?q=%D8%AA%D8%B1%D8%A7%D8%B3%D8%AA', weight: 10 },
    { name: 'blog', path: '/blog', weight: 10 },
    { name: 'api_suggest', path: '/api/search/suggest?q=%D8%AA%D8%B1%D8%A7%D8%B3%D8%AA', weight: 12 },
    { name: 'api_chat_cfg', path: '/api/live-chat/config', weight: 10 },
    { name: 'health', path: '/health', weight: 5 },
  ];

  // Auto-discover a live product URL and blog article URL so we stress real detail pages too.
  try {
    const shopHtml = await fetch(`${baseUrl}/shop`).then((r) => r.text());
    const prodMatch = shopHtml.match(/href="(\/shop\/product\/[^"?#]+)"/);
    if (prodMatch) paths.push({ name: 'product', path: prodMatch[1], weight: 16 });
  } catch {}

  try {
    const blogHtml = await fetch(`${baseUrl}/blog`).then((r) => r.text());
    const blogMatch = blogHtml.match(/href="(\/blog\/(?!category)[^"?#/]+)"/);
    if (blogMatch) paths.push({ name: 'blog_post', path: blogMatch[1], weight: 8 });
  } catch {}

  return paths;
}

function buildWeightedPool(routes) {
  const pool = [];
  for (const r of routes) {
    for (let i = 0; i < r.weight; i++) pool.push(r);
  }
  return pool;
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

async function runPhase(pool, concurrency, seconds) {
  const endAt = performance.now() + seconds * 1000;
  const stats = new Map();
  let totalOk = 0;
  let totalFail = 0;
  const allMs = [];
  const statusCounts = new Map();

  const record = (name, ms, status, err) => {
    let s = stats.get(name);
    if (!s) {
      s = { ms: [], ok: 0, fail: 0, errors: new Map() };
      stats.set(name, s);
    }
    s.ms.push(ms);
    allMs.push(ms);
    const codeKey = err ? `ERR:${err}` : String(status);
    statusCounts.set(codeKey, (statusCounts.get(codeKey) ?? 0) + 1);
    if (!err && status >= 200 && status < 400) {
      s.ok++;
      totalOk++;
    } else {
      s.fail++;
      totalFail++;
      s.errors.set(codeKey, (s.errors.get(codeKey) ?? 0) + 1);
    }
  };

  let cursor = 0;
  const worker = async () => {
    while (performance.now() < endAt) {
      const route = pool[cursor++ % pool.length];
      const t0 = performance.now();
      try {
        const res = await fetch(`${baseUrl}${route.path}`, {
          redirect: 'manual',
          signal: AbortSignal.timeout(15_000),
        });
        await res.arrayBuffer();
        record(route.name, performance.now() - t0, res.status, null);
      } catch (e) {
        record(route.name, performance.now() - t0, 0, e?.cause?.code || e?.name || 'fetch_err');
      }
    }
  };

  const tStart = performance.now();
  await Promise.all(Array.from({ length: concurrency }, worker));
  const elapsedSec = (performance.now() - tStart) / 1000;

  allMs.sort((a, b) => a - b);
  const total = totalOk + totalFail;
  const rps = total / elapsedSec;
  const errPct = total ? (totalFail / total) * 100 : 0;

  console.log(`\n=== PHASE: ${concurrency} concurrent users · ${elapsedSec.toFixed(1)}s ===`);
  console.log(
    `Total: ${total} reqs · ${rps.toFixed(1)} req/s · OK: ${totalOk} · Fail: ${totalFail} (${errPct.toFixed(2)}%) · ` +
      `p50=${Math.round(percentile(allMs, 0.5))}ms · p95=${Math.round(percentile(allMs, 0.95))}ms · p99=${Math.round(percentile(allMs, 0.99))}ms · max=${Math.round(allMs.at(-1) ?? 0)}ms`,
  );
  console.log(`Statuses: ${[...statusCounts.entries()].map(([k, v]) => `${k}=${v}`).join('  ')}`);
  console.log('Route         | Reqs  | Fail |  p50ms |  p95ms |  p99ms |  maxms');
  console.log('--------------+-------+------+--------+--------+--------+-------');
  for (const [name, s] of [...stats.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    s.ms.sort((a, b) => a - b);
    console.log(
      `${name.padEnd(13)} | ${String(s.ok + s.fail).padStart(5)} | ${String(s.fail).padStart(4)} | ` +
        `${String(Math.round(percentile(s.ms, 0.5))).padStart(6)} | ` +
        `${String(Math.round(percentile(s.ms, 0.95))).padStart(6)} | ` +
        `${String(Math.round(percentile(s.ms, 0.99))).padStart(6)} | ` +
        `${String(Math.round(s.ms.at(-1) ?? 0)).padStart(6)}`,
    );
  }
  return { concurrency, total, totalOk, totalFail, rps, p50: percentile(allMs, 0.5), p95: percentile(allMs, 0.95), p99: percentile(allMs, 0.99) };
}

const routes = await discoverPaths();
console.log(`Target: ${baseUrl}`);
console.log(`Routes (${routes.length}): ${routes.map((r) => `${r.name}(${r.path})`).join(', ')}`);
const pool = buildWeightedPool(routes);

const summary = [];
for (const ph of phases) {
  summary.push(await runPhase(pool, ph.concurrency, ph.seconds));
}

console.log('\n=== SUMMARY ===');
for (const s of summary) {
  console.log(
    `c=${String(s.concurrency).padStart(3)} | rps=${s.rps.toFixed(1).padStart(6)} | reqs=${String(s.total).padStart(5)} | fail=${String(s.totalFail).padStart(4)} | ` +
      `p50=${Math.round(s.p50)}ms | p95=${Math.round(s.p95)}ms | p99=${Math.round(s.p99)}ms`,
  );
}
if (summary.some((s) => s.totalFail > 0)) process.exitCode = 1;
