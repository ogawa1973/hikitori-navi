/**
 * Gemini API クライアント（モデルの自動フォールバック＆最新バージョン自動検出付き）
 *
 * 1. 指定モデル / ローリングエイリアス（gemini-flash-latest 等）を順に試行
 * 2. 404（廃止・未提供）になった場合は ListModels API から利用可能な最新 Flash モデルを自動検出して再試行
 */

let cachedWorkingModel = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function parseVersionScore(name) {
  const m = name.match(/gemini-(\d+)(?:\.(\d+))?/i);
  if (!m) return 0;
  const major = Number(m[1] || 0);
  const minor = Number(m[2] || 0);
  return major * 100 + minor;
}

async function discoverFlashModels(apiKey) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}&pageSize=100`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return [];

  const data = await res.json();
  const models = Array.isArray(data.models) ? data.models : [];

  return models
    .filter((m) => {
      const id = (m.name || '').replace(/^models\//, '');
      const methods = m.supportedGenerationMethods || [];
      if (!methods.includes('generateContent')) return false;
      if (!/flash/i.test(id)) return false;
      if (/(tts|image|audio|live|robotics|embedding|vision|banana)/i.test(id)) return false;
      return true;
    })
    .map((m) => (m.name || '').replace(/^models\//, ''))
    .sort((a, b) => {
      const va = parseVersionScore(a);
      const vb = parseVersionScore(b);
      if (vb !== va) return vb - va;
      const aStable = !/(exp|preview)/i.test(a);
      const bStable = !/(exp|preview)/i.test(b);
      if (aStable !== bStable) return bStable ? 1 : -1;
      const aLite = /lite/i.test(a);
      const bLite = /lite/i.test(b);
      if (aLite !== bLite) return bLite ? 1 : -1;
      return a.localeCompare(b);
    });
}

async function requestGenerateContent(apiKey, model, prompt, { temperature, jsonMode }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      maxOutputTokens: 8192,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };
  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
}

function parseJsonSafe(raw) {
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1));
    }
    throw new SyntaxError('Malformed JSON response from Gemini');
  }
}

export async function callGemini(
  apiKey,
  prompt,
  { model = process.env.GEMINI_MODEL, temperature = 0.2, jsonMode = true } = {}
) {
  const initialCandidates = [
    cachedWorkingModel,
    model,
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
    'gemini-3.5-flash-lite',
  ].filter(Boolean);

  const tried = new Set();
  const candidates = [...new Set(initialCandidates)];
  let lastError = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    if (tried.has(candidate)) continue;
    tried.add(candidate);

    const maxAttempts = 3;
    let shouldTryNextModel = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let res;
      try {
        res = await requestGenerateContent(apiKey, candidate, prompt, { temperature, jsonMode });
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < maxAttempts) {
          const waitMs = attempt * 3000;
          console.warn(`[Gemini] Network error on ${candidate} (attempt ${attempt}/${maxAttempts}). Retrying in ${waitMs}ms...`);
          await sleep(waitMs);
          continue;
        }
        shouldTryNextModel = true;
        break;
      }

      if (res.ok) {
        if (cachedWorkingModel !== candidate) {
          cachedWorkingModel = candidate;
          console.log(`[Gemini] Using model: ${candidate}`);
        }
        const data = await res.json();
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        if (!jsonMode) return raw;
        try {
          return parseJsonSafe(raw);
        } catch (parseErr) {
          lastError = parseErr instanceof Error ? parseErr : new Error(String(parseErr));
          if (attempt < maxAttempts) {
            const waitMs = attempt * 3000;
            console.warn(`[Gemini] Invalid JSON from ${candidate} (attempt ${attempt}/${maxAttempts}). Retrying in ${waitMs}ms...`);
            await sleep(waitMs);
            continue;
          }
          console.warn(`[Gemini] Invalid JSON from ${candidate} after ${maxAttempts} attempts. Trying fallback model...`);
          shouldTryNextModel = true;
          break;
        }
      }

      const errText = await res.text();
      lastError = new Error(`Gemini API error ${res.status} (${candidate}): ${errText}`);

      if (RETRYABLE_STATUSES.has(res.status)) {
        if (attempt < maxAttempts) {
          const waitMs = attempt * 4000;
          console.warn(`[Gemini] ${candidate} returned ${res.status} (attempt ${attempt}/${maxAttempts}). Retrying in ${waitMs}ms...`);
          await sleep(waitMs);
          continue;
        }
        console.warn(`[Gemini] ${candidate} still returned ${res.status} after ${maxAttempts} attempts. Trying fallback model...`);
        shouldTryNextModel = true;
        break;
      }

      // 404（モデル廃止・未提供）のときは次候補や動的探索へ進む
      if (res.status === 404) {
        console.warn(`[Gemini] Model ${candidate} returned 404. Trying fallback...`);
        shouldTryNextModel = true;
        break;
      }

      // その他の4xxエラー（400/401/403等）は即時終了
      throw lastError;
    }

    if (shouldTryNextModel && i === candidates.length - 1) {
      const discovered = await discoverFlashModels(apiKey);
      for (const d of discovered) {
        if (!tried.has(d)) candidates.push(d);
      }
    }
  }

  throw lastError ?? new Error('Gemini API call failed: no available Flash model found.');
}
