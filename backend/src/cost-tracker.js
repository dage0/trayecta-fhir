// Reuso directo de escudo-financiero/backend/src/cost-tracker.js — misma
// tabla de precios, mismo formato de stats (total + byModel).

const PRICES = {
  'claude-haiku-4-5': { input: 1.00, output: 5.00,  cache_write: 1.25, cache_read: 0.10 },
  'claude-sonnet-4-6': { input: 3.00, output: 15.00, cache_write: 3.75, cache_read: 0.30 },
  'claude-opus-4-7': { input: 5.00, output: 25.00, cache_write: 6.25, cache_read: 0.50 },
};

function initialModelState() {
  return {
    calls: 0, totalCostUSD: 0, cacheHits: 0, cacheMisses: 0,
    tokens: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 }
  };
}

let stats = { total: initialModelState(), byModel: {}, skipped: 0 };

export function recordUsage(model, usage) {
  const prices = PRICES[model] || PRICES['claude-haiku-4-5'];
  const input      = usage.input_tokens || 0;
  const output     = usage.output_tokens || 0;
  const cacheRead  = usage.cache_read_input_tokens || 0;
  const cacheWrite = usage.cache_creation_input_tokens || 0;

  const cost = (
    input * prices.input + output * prices.output +
    cacheWrite * prices.cache_write + cacheRead * prices.cache_read
  ) / 1_000_000;

  const isHit = cacheRead > 0;

  if (!stats.byModel[model]) stats.byModel[model] = initialModelState();
  const m = stats.byModel[model];
  m.calls++;
  m.totalCostUSD += cost;
  m.tokens.input      += input;
  m.tokens.output     += output;
  m.tokens.cacheRead  += cacheRead;
  m.tokens.cacheWrite += cacheWrite;
  if (isHit) m.cacheHits++; else m.cacheMisses++;

  stats.total.calls++;
  stats.total.totalCostUSD += cost;
  stats.total.tokens.input      += input;
  stats.total.tokens.output     += output;
  stats.total.tokens.cacheRead  += cacheRead;
  stats.total.tokens.cacheWrite += cacheWrite;
  if (isHit) stats.total.cacheHits++; else stats.total.cacheMisses++;
}

export function recordSkip() { stats.skipped++; }

function formatModel(m) {
  const total = m.cacheHits + m.cacheMisses;
  return {
    ...m,
    totalCostUSD: parseFloat(m.totalCostUSD.toFixed(6)),
    cacheHitRate: total > 0 ? Math.round((m.cacheHits / total) * 100) : 0,
    avgCostPerCall: m.calls > 0 ? parseFloat((m.totalCostUSD / m.calls).toFixed(6)) : 0
  };
}

export function getStats() {
  const byModel = {};
  for (const [k, v] of Object.entries(stats.byModel)) byModel[k] = formatModel(v);
  return { ...formatModel(stats.total), skipped: stats.skipped, byModel };
}

export function resetStats() {
  stats = { total: initialModelState(), byModel: {}, skipped: 0 };
}
