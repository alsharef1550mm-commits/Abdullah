// api/tts.js — Vercel Serverless Function
// Edge TTS — free, natural-sounding AI voices (no API key needed)

const { Communicate } = require('edge-tts-universal');

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const { text, voice = "ar-SA-ZariyahNeural" } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: "Missing text" });

  try {
    const communicate = new Communicate(text.trim(), voice);
    const chunks = [];

    for await (const chunk of communicate.stream()) {
      if (chunk.type === 'audio') chunks.push(chunk.data);
    }

    const audioBuffer = Buffer.concat(chunks);

    res.setHeader("Content-Type", "audio/mpeg");
    return res.status(200).send(audioBuffer);
  } catch (err) {
    return res.status(500).json({ error: "TTS failed: " + err.message });
  }
};
