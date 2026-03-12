// netlify/functions/translate.js
// Node 18+ — uses built-in fetch, no extra dependencies
//
// Engine priority:
//   1. Groq AI   (smart contextual translation, free)
//   2. MyMemory  (free, no API key, fallback)
//   3. Google    (unofficial endpoint, last resort)

const GROQ_API_KEY = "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";

exports.handler = async function (event) {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  let body;
  try { body = JSON.parse(event.body); }
  catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Invalid JSON" }) };
  }

  const { text, source = "auto", target = "ar", engine } = body;
  if (!text || !text.trim()) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Missing text" }) };
  }

  const trimmed = text.trim();
  const errors = [];

  // ── Helper: fetch with timeout ─────────────────────────
  async function fetchT(url, options = {}, ms = 8000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { ...options, signal: ctrl.signal });
      clearTimeout(timer);
      return res;
    } catch (e) {
      clearTimeout(timer);
      throw e;
    }
  }

  // ── Engine 1: Groq AI ──────────────────────────────────
  async function tryGroq() {
    if (!GROQ_API_KEY) throw new Error("Groq: API key not configured");

    const srcLang = source === "auto" ? "English" : source;
    const tgtLang = target === "ar" ? "Arabic" : target;

    const prompt = `Translate the following text from ${srcLang} to ${tgtLang}. Only return the translation, nothing else. Do not add any explanation or notes.\n\nText: ${trimmed}`;

    const res = await fetchT("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.1,
        max_tokens: 1024,
      })
    }, 15000);

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(`Groq HTTP ${res.status}: ${errData.error?.message || "unknown"}`);
    }

    const data = await res.json();
    const t = data.choices?.[0]?.message?.content?.trim();
    if (!t) throw new Error("Groq: empty result");
    return t;
  }

  // ── Engine 2: MyMemory ─────────────────────────────────
  async function tryMyMemory() {
    const src = (source === "auto") ? "en" : source;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=${encodeURIComponent(src + "|" + target)}`;
    const res = await fetchT(url, { method: "GET" });
    if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
    const data = await res.json();
    if (data.responseStatus !== 200 && data.responseStatus !== "200")
      throw new Error(`MyMemory: ${data.responseDetails || data.responseStatus}`);
    const t = data.responseData?.translatedText;
    if (!t) throw new Error("MyMemory: empty result");
    return t;
  }

  // ── Engine 3: Google unofficial ───────────────────────
  async function tryGoogle() {
    const src = (source === "auto") ? "auto" : source;
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src}&tl=${target}&dt=t&q=${encodeURIComponent(trimmed)}`;
    const res = await fetchT(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        "Accept": "application/json, text/plain, */*",
      }
    });
    if (!res.ok) throw new Error(`Google HTTP ${res.status}`);
    const data = await res.json();
    const t = (data[0] || []).map(p => p[0] || "").join("").trim();
    if (!t) throw new Error("Google: empty result");
    return t;
  }

  // ── Build runner list based on requested engine ────────
  let runners;
  if (engine === "google") {
    runners = [
      { name: "Google",   fn: tryGoogle },
      { name: "Groq AI",  fn: tryGroq },
      { name: "MyMemory", fn: tryMyMemory },
    ];
  } else if (engine === "mymemory") {
    runners = [
      { name: "MyMemory", fn: tryMyMemory },
      { name: "Groq AI",  fn: tryGroq },
      { name: "Google",   fn: tryGoogle },
    ];
  } else {
    // Default: Groq first
    runners = [
      { name: "Groq AI",  fn: tryGroq },
      { name: "MyMemory", fn: tryMyMemory },
      { name: "Google",   fn: tryGoogle },
    ];
  }

  for (const { name, fn } of runners) {
    try {
      const translatedText = await fn();
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ translatedText, engine: name }),
      };
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }

  return {
    statusCode: 502,
    headers,
    body: JSON.stringify({ error: "All engines failed", details: errors }),
  };
};
