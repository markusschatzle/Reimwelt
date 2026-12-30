// Client-side calls go to relative /api/*, proxied to FastAPI by next.config.js
// rewrites (dev) / nginx (prod). Server-side code uses src/server-api.js instead.
const API_BASE = "";

export async function searchRhymes(params) {
  const res = await fetch(`${API_BASE}/api/rhymes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function searchEndings(params) {
  const res = await fetch(`${API_BASE}/api/endings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

// Syllables, stress and rhyme part for a batch of words (poem editor).
export async function analyzeWords(words, fallbackLang = null) {
  const res = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ words, fallback_lang: fallbackLang }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()).words;
}

// Words that look misspelled, with suggestions: { "Zeitt": ["Zeit"] }.
export async function suggestWords(words, lang) {
  const res = await fetch(`${API_BASE}/api/suggest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ words, lang }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()).suggestions;
}

// German synonyms grouped by meaning (poem editor).
export async function fetchSynonyms(word) {
  const res = await fetch(`${API_BASE}/api/synonyms/${encodeURIComponent(word)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchWordDetail(word, lang) {
  const res = await fetch(
    `${API_BASE}/api/word/${encodeURIComponent(word)}?lang=${encodeURIComponent(lang)}`,
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}
