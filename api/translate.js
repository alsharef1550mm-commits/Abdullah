// api/translate.js — Vercel Serverless Function
// Engine priority: Groq AI → MyMemory → Google

const GROQ_API_KEY = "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";

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Content-Type", "application/json");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { text, source = "auto", target = "ar", engine } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: "Missing text" });

  const trimmed = text.trim();
  const errors = [];

  async function fetchT(url, options = {}, ms = 8000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { ...options, signal: ctrl.signal });
      clearTimeout(timer);
      return r;
    } catch (e) { clearTimeout(timer); throw e; }
  }

  async function tryGroq() {
    if (!GROQ_API_KEY) throw new Error("Groq: API key not configured");
    const srcLang = source === "auto" ? "English" : source;
    const tgtLang = target === "ar" ? "Arabic" : target;
    const prompt = `Translate the following text from ${srcLang} to ${tgtLang}. Only return the translation, nothing else. Do not add any explanation or notes.\n\nText: ${trimmed}`;
    const r = await fetchT("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({ model: "llama-3.3-70b-versatile", messages: [{ role: "user", content: prompt }], temperature: 0.1, max_tokens: 1024 })
    }, 15000);
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(`Groq HTTP ${r.status}: ${d.error?.message || "unknown"}`); }
    const data = await r.json();
    const t = data.choices?.[0]?.message?.content?.trim();
    if (!t) throw new Error("Groq: empty result");
    return t;
  }

  async function tryMyMemory() {
    const src = source === "auto" ? "en" : source;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=${encodeURIComponent(src + "|" + target)}`;
    const r = await fetchT(url, { method: "GET" });
    if (!r.ok) throw new Error(`MyMemory HTTP ${r.status}`);
    const data = await r.json();
    if (data.responseStatus !== 200 && data.responseStatus !== "200") throw new Error(`MyMemory: ${data.responseDetails || data.responseStatus}`);
    const t = data.responseData?.translatedText;
    if (!t) throw new Error("MyMemory: empty result");
    return t;
  }

  async function tryGoogle() {
    const src = source === "auto" ? "auto" : source;
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${src}&tl=${target}&dt=t&q=${encodeURIComponent(trimmed)}`;
    const r = await fetchT(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json, text/plain, */*" } });
    if (!r.ok) throw new Error(`Google HTTP ${r.status}`);
    const data = await r.json();
    const t = (data[0] || []).map(p => p[0] || "").join("").trim();
    if (!t) throw new Error("Google: empty result");
    return t;
  }

  let runners;
  if (engine === "google") runners = [{ name: "Google", fn: tryGoogle }, { name: "Groq AI", fn: tryGroq }, { name: "MyMemory", fn: tryMyMemory }];
  else if (engine === "mymemory") runners = [{ name: "MyMemory", fn: tryMyMemory }, { name: "Groq AI", fn: tryGroq }, { name: "Google", fn: tryGoogle }];
  else runners = [{ name: "Groq AI", fn: tryGroq }, { name: "MyMemory", fn: tryMyMemory }, { name: "Google", fn: tryGoogle }];

  for (const { name, fn } of runners) {
    try {
      const translatedText = await fn();
      return res.status(200).json({ translatedText, engine: name });
    } catch (err) { errors.push(`${name}: ${err.message}`); }
  }

  return res.status(502).json({ error: "All engines failed", details: errors });
};
