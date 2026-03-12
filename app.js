
// ═══════════════════════════════════════════════════════
//  UTILS
// ═══════════════════════════════════════════════════════
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

function showToast(msg, duration = 2800) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), duration);
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString('ar-SA', {
    year: 'numeric', month: 'short', day: 'numeric'
  });
}

function detectLTR(text) {
  const arabicCount = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latinCount  = (text.match(/[a-zA-Z]/g) || []).length;
  return latinCount > arabicCount;
}

// ═══════════════════════════════════════════════════════
//  LIBRARY (localStorage)
// ═══════════════════════════════════════════════════════
const STORE_KEY = 'reading_library_v1';

function loadLibrary() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || []; }
  catch { return []; }
}

function saveLibrary(lib) {
  localStorage.setItem(STORE_KEY, JSON.stringify(lib));
}

function getLibrary() { return loadLibrary(); }

function addBook(title, body, audio) {
  const lib = loadLibrary();
  lib.unshift({ id: generateId(), title, body, audio, createdAt: Date.now() });
  saveLibrary(lib);
}

function deleteBook(id) {
  const lib = loadLibrary().filter(b => b.id !== id);
  saveLibrary(lib);
}

function findBook(id) {
  return loadLibrary().find(b => b.id === id);
}

// ═══════════════════════════════════════════════════════
//  RENDER LIBRARY
// ═══════════════════════════════════════════════════════
function renderLibrary() {
  const lib = getLibrary();
  const container = $('#library-list');

  if (!lib.length) {
    container.innerHTML = `
      <div class="library-empty">
        <div class="empty-icon">📚</div>
        <div>المكتبة فارغة<br/><small style="font-size:12px;opacity:0.7;">أضف مقالة أولى من أعلى</small></div>
      </div>`;
    return;
  }

  container.innerHTML = lib.map(book => `
    <div class="book-card" data-id="${book.id}">
      <div class="book-card-info">
        <div class="book-card-title">${escapeHtml(book.title)}</div>
        <div class="book-card-meta">
          ${formatDate(book.createdAt)}
          ${book.audio ? ' &nbsp;·&nbsp; 🎵' : ''}
          &nbsp;·&nbsp; ${wordCount(book.body)} كلمة
        </div>
      </div>
      <div class="book-card-actions">
        <button class="btn btn-open" data-action="open" data-id="${book.id}">فتح</button>
        <button class="btn btn-danger" data-action="delete" data-id="${book.id}">حذف</button>
      </div>
    </div>
  `).join('');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function wordCount(text) {
  return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

// ═══════════════════════════════════════════════════════
//  NAVIGATION
// ═══════════════════════════════════════════════════════
function showScreen(id) {
  $$('.screen').forEach(s => s.classList.remove('active'));
  $(`#${id}`).classList.add('active');
  window.scrollTo(0,0);
}

// ═══════════════════════════════════════════════════════
//  READING BOARD — word wrapping
// ═══════════════════════════════════════════════════════
// Escape HTML entities
function escHtml(s) {
  return s.replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
}

// Wrap a single line of text into clickable word spans
function wrapLine(line) {
  const tokens = line.split(/(\s+)/);
  return tokens.map(tok => {
    if (!tok || /^\s+$/.test(tok)) return ' ';
    const clean = escHtml(tok);
    return `<span class="word" data-word="${clean}">${clean}</span>`;
  }).join('').trim();
}

function wrapWords(rawText) {
  // Normalize line endings, collapse 3+ blank lines → 2
  const text = rawText
    .replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Split into blocks separated by blank lines
  const blocks = text.split(/\n{2,}/);
  const html = [];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    // Ornamental separators (═══, ───, ***) → horizontal rule style
    if (/^[═─*•✦❧\-]{3,}$/.test(trimmed.replace(/\s/g,''))) {
      html.push('<p class="para-ornament">✦ ✦ ✦</p>');
      continue;
    }

    // Split block into lines; each line in a block is part of same paragraph
    const lines = trimmed.split('\n').map(l => l.trim()).filter(Boolean);

    for (const line of lines) {
      // Heading detection: starts with numbered prefix OR common Arabic section starters
      const isHeading =
        /^(أولاً|ثانياً|ثالثاً|رابعاً|خامساً|سادساً|سابعاً|ثامناً|تاسعاً|عاشراً)[\s:—\-]/.test(line) ||
        /^[\d١٢٣٤٥٦٧٨٩][.)\-:]\s/.test(line) ||
        /^[أ-ي]\)\s/.test(line) ||
        (line.length < 70 && /[:—]$/.test(line) && !/[.،؟!]/.test(line.slice(0,-1)));

      if (isHeading) {
        html.push(`<p class="para-heading">${wrapLine(line)}</p>`);
      } else {
        html.push(`<p class="para">${wrapLine(line)}</p>`);
      }
    }
  }

  return html.join('');
}

let currentBook = null;

function openBook(id) {
  const book = findBook(id);
  if (!book) return;
  currentBook = { ...book, body: stripRepeatedTitleFromBody(book.title, book.body) };

  // Title
  const titleEl = $('#article-title-display');
  titleEl.textContent = book.title;

  // Direction detection
  const safeBody = stripRepeatedTitleFromBody(book.title, book.body);
  const isLTR = detectLTR(safeBody);
  const textEl = $('#article-text');
  textEl.innerHTML = wrapWords(safeBody);
  if (isLTR) {
    textEl.classList.add('ltr-content');
    textEl.dir = 'ltr';
  } else {
    textEl.classList.remove('ltr-content');
    textEl.dir = 'rtl';
  }

  // Audio
  const audioBar = $('#audio-bar');
  const audioPlayer = $('#audio-player');
  if (book.audio && book.audio.trim()) {
    audioPlayer.src = book.audio.trim();
    audioBar.classList.add('visible');
  } else {
    audioPlayer.src = '';
    audioBar.classList.remove('visible');
  }

  // Reset scroll
  $('#read-scroll').scrollTop = 0;
  hideTooltip();
  showScreen('screen-read');
}

// ═══════════════════════════════════════════════════════
//  API ROUTING
// ═══════════════════════════════════════════════════════
function resolveApiUrl(name) {
  const host = (location.hostname || '').toLowerCase();
  if (host.includes('netlify.app')) return `/.netlify/functions/${name}`;
  return `/api/${name}`;
}

// ═══════════════════════════════════════════════════════
//  TRANSLATION
// ═══════════════════════════════════════════════════════
function getEngine() {
  return $('#mirror-select').value; // "mymemory" | "lingva" | "google"
}

async function translate(text) {
  const res = await fetch(resolveApiUrl('translate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: text.trim(),
      source: 'auto',
      target: 'ar',
      engine: getEngine()
    })
  });
  const data = await res.json();
  if (!res.ok) {
    const detail = data.details ? data.details.slice(0,2).join(' | ') : '';
    throw new Error((data.error || 'فشل في الاتصال') + (detail ? ': ' + detail : ''));
  }
  return data.translatedText;
}

// ═══════════════════════════════════════════════════════
//  TOOLTIP
// ═══════════════════════════════════════════════════════
const tooltip  = $('#tooltip');
const tipOrig  = $('#tooltip-original');
const tipTrans = $('#tooltip-translation');

let tooltipVisible = false;
let _currentSpeakText = '';
let _currentTranslation = '';

// ═══════════════════════════════════════════════════════
//  TTS — Web Speech API (works on iPad Safari)
// ═══════════════════════════════════════════════════════
function detectLang(text) {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const total = text.trim().length;
  return arabicChars / total > 0.4 ? 'ar' : 'en';
}

function getBestVoice(lang) {
  const voices = speechSynthesis.getVoices();
  // Prefer enhanced/premium voices
  const pref = voices.find(v => v.lang.startsWith(lang) && v.localService);
  return pref || voices.find(v => v.lang.startsWith(lang)) || null;
}

let _wordAudio = null;
async function speakText(text, lang, btnEl) {
  // Stop any current word audio
  if (_wordAudio) { _wordAudio.pause(); _wordAudio.src = ''; _wordAudio = null; }
  speechSynthesis.cancel();

  if (btnEl) btnEl.classList.add('speaking');

  try {
    const voice = lang === 'ar' ? 'ar-SA-ZariyahNeural' : 'en-US-AriaNeural';
    const res = await fetch(resolveApiUrl('tts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice })
    });
    if (!res.ok) throw new Error('TTS failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    _wordAudio = new Audio(url);
    _wordAudio.onended = _wordAudio.onerror = () => {
      URL.revokeObjectURL(url);
      if (btnEl) btnEl.classList.remove('speaking');
      _wordAudio = null;
    };
    await _wordAudio.play();
  } catch (e) {
    // Fallback to Web Speech API
    if ('speechSynthesis' in window) {
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
      utt.rate = 0.88;
      const v = getBestVoice(utt.lang.split('-')[0]);
      if (v) utt.voice = v;
      if (btnEl) utt.onend = utt.onerror = () => btnEl.classList.remove('speaking');
      speechSynthesis.speak(utt);
    } else {
      if (btnEl) btnEl.classList.remove('speaking');
    }
  }
}

// Simple IPA-style phonetic hint for common English patterns (client-side, no API)
function buildPhonetic(text, lang) {
  if (lang === 'ar') return ''; // Arabic script is already phonetic enough
  const word = text.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!word || word.length > 18) return '';

  // Very lightweight phoneme hints for common endings/patterns
  const rules = [
    [/tion$/, 'ʃən'], [/sion$/, 'ʒən'], [/ous$/, 'əs'],
    [/ing$/, 'ɪŋ'], [/ed$/, 'd'], [/er$/, 'ər'], [/est$/, 'ɪst'],
    [/ly$/, 'li'], [/ful$/, 'fʊl'], [/less$/, 'ləs'],
    [/ness$/, 'nəs'], [/ment$/, 'mənt'], [/ity$/, 'ɪti'],
    [/ive$/, 'ɪv'], [/ize$/, 'aɪz'], [/ise$/, 'aɪz'],
    [/ph/, 'f'], [/gh$/, ''], [/ght$/, 't'],
    [/ck$/, 'k'], [/^kn/, 'n'], [/^wr/, 'r'],
    [/qu/, 'kw'], [/^ps/, 's'], [/^pt/, 't'],
  ];

  let phonetic = word;
  for (const [re, rep] of rules) phonetic = phonetic.replace(re, rep);

  // Syllable count estimate
  const vowelGroups = word.match(/[aeiouy]+/gi) || [];
  const syllables = Math.max(1, vowelGroups.length);

  if (phonetic === word) return `(${syllables} مقطع)`; // nothing changed, just show syllables
  return `/${phonetic}/`;
}

function showTooltipAt(anchorRect, originalText, translationPromise) {
  _currentSpeakText = originalText;
  _currentTranslation = '';

  tipOrig.textContent = originalText.length > 60
    ? originalText.slice(0,57) + '…'
    : originalText;
  tipTrans.innerHTML = '<span class="tooltip-loading">⏳ جارٍ الترجمة…</span>';

  // Pronunciation row — show immediately
  const pronounceRow = $('#tooltip-pronounce-row');
  const phonEl = $('#phonetic-text');
  const btnSpeakOrig = $('#btn-speak-orig');
  const btnSpeakAr = $('#btn-speak-ar');
  const speakLabel = $('#speak-orig-label');

  const origLang = detectLang(originalText);
  speakLabel.textContent = origLang === 'ar' ? 'نطق عربي' : 'نطق';
  phonEl.textContent = buildPhonetic(originalText, origLang);
  btnSpeakAr.style.display = 'none';
  pronounceRow.style.display = 'flex';

  tooltip.classList.remove('above','below');
  tooltip.classList.add('visible');
  tooltipVisible = true;

  positionTooltip(anchorRect);

  translationPromise.then(result => {
    _currentTranslation = result;
    tipTrans.textContent = result;
    // Show Arabic TTS button only if original is not Arabic
    if (origLang !== 'ar') btnSpeakAr.style.display = 'flex';
    positionTooltip(anchorRect);
  }).catch(err => {
    tipTrans.innerHTML = `<span style="color:#e88;">⚠️ ${err.message || 'خطأ في الترجمة'}</span>`;
  });
}

function positionTooltip(anchorRect) {
  tooltip.style.left = '-9999px';
  tooltip.style.top  = '-9999px';

  const TW = tooltip.offsetWidth  || 280;
  const TH = tooltip.offsetHeight || 80;
  const VP_W = window.innerWidth;
  const VP_H = window.innerHeight;
  const MARGIN = 10;

  // Preferred: below anchor
  let top  = anchorRect.bottom + 10;
  let left = anchorRect.left + (anchorRect.width - TW) / 2;
  let placement = 'below';

  if (top + TH + MARGIN > VP_H) {
    // Place above
    top = anchorRect.top - TH - 10;
    placement = 'above';
  }
  if (top < MARGIN) top = MARGIN;

  // Horizontal clamp
  if (left + TW + MARGIN > VP_W) left = VP_W - TW - MARGIN;
  if (left < MARGIN) left = MARGIN;

  tooltip.classList.toggle('above', placement === 'above');
  tooltip.classList.toggle('below', placement === 'below');
  tooltip.style.top  = top  + 'px';
  tooltip.style.left = left + 'px';
}

function hideTooltip() {
  tooltip.classList.remove('visible','above','below');
  tooltipVisible = false;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  const pronounceRow = $('#tooltip-pronounce-row');
  if (pronounceRow) pronounceRow.style.display = 'none';
}

$('#tooltip-close').addEventListener('click', () => {
  speechSynthesis && speechSynthesis.cancel();
  hideTooltip();
});

// Speak original text
$('#btn-speak-orig').addEventListener('click', function(e) {
  e.stopPropagation();
  const lang = detectLang(_currentSpeakText);
  speakText(_currentSpeakText, lang, this);
});
$('#btn-speak-orig').addEventListener('touchend', function(e) {
  e.preventDefault(); e.stopPropagation();
  const lang = detectLang(_currentSpeakText);
  speakText(_currentSpeakText, lang, this);
}, { passive: false });

// Speak Arabic translation
$('#btn-speak-ar').addEventListener('click', function(e) {
  e.stopPropagation();
  if (_currentTranslation) speakText(_currentTranslation, 'ar', this);
});
$('#btn-speak-ar').addEventListener('touchend', function(e) {
  e.preventDefault(); e.stopPropagation();
  if (_currentTranslation) speakText(_currentTranslation, 'ar', this);
}, { passive: false });

// ═══════════════════════════════════════════════════════
//  FULL ARTICLE TTS — Edge TTS + Word Tracking + Progress Bar
// ═══════════════════════════════════════════════════════
(function() {
  const ttsPlayBtn = $('#tts-play');
  const ttsPauseBtn = $('#tts-pause');
  const ttsStopBtn = $('#tts-stop');
  const ttsPlayIcon = $('#tts-play-icon');
  const ttsPlayLabel = $('#tts-play-label');
  const progressRow = $('#tts-progress-row');
  const progressBar = $('#tts-progress-bar');
  const progressInput = $('#tts-progress-input');
  const ttsPct = $('#tts-pct');
  const ttsCurrentWord = $('#tts-current-word');

  let ttsActive = false;
  let ttsPaused = false;
  let ttsSpeed = 0.9;
  let originalHTML = '';
  let currentAudio = null;
  let highlightTimer = null;
  let allWords = [];
  let wordTimings = [];

  // Split text into chunks (max ~500 chars, break at sentence boundaries)
  function splitTextIntoChunks(text, maxLen = 500) {
    const sentences = text.match(/[^.!?。؟!]+[.!?。؟!]*/g) || [text];
    const chunks = [];
    let current = '';
    for (const s of sentences) {
      if ((current + s).length > maxLen && current.length > 0) {
        chunks.push(current.trim());
        current = s;
      } else {
        current += s;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks.length ? chunks : [text];
  }

  // Fetch audio from Edge TTS (single chunk)
  async function fetchTTSChunk(text, voice) {
    const res = await fetch(resolveApiUrl('tts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice })
    });
    if (!res.ok) throw new Error('TTS request failed');
    return await res.blob();
  }

  // Fetch all chunks and combine into one audio blob
  async function fetchTTSAudio(text, voice) {
    const chunks = splitTextIntoChunks(text);
    if (chunks.length === 1) {
      const blob = await fetchTTSChunk(chunks[0], voice);
      return URL.createObjectURL(blob);
    }
    const blobs = [];
    for (const chunk of chunks) {
      const blob = await fetchTTSChunk(chunk, voice);
      blobs.push(blob);
    }
    const combined = new Blob(blobs, { type: 'audio/mpeg' });
    return URL.createObjectURL(combined);
  }

  function wrapWords(articleEl) {
    const weightedSteps = [];
    let wordIdx = 0;

    const estimateWordWeight = (token) => {
      const clean = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      const len = clean.length || token.length || 1;
      let weight = 0.9 + Math.min(len, 14) * 0.16;

      if (/[,،؛:]$/.test(token)) weight += 0.75;
      if (/[.!?؟…]$/.test(token)) weight += 1.65;
      if (/[-—]$/.test(token)) weight += 0.35;
      if (/['")\]”]$/.test(token) && /[.!?؟…]['")\]”]?$/.test(token)) weight += 0.25;

      return weight;
    };

    const paragraphs = Array.from(articleEl.querySelectorAll('p'));
    allWords = [];

    paragraphs.forEach((paragraph, paragraphIndex) => {
      const words = Array.from(paragraph.querySelectorAll('.word'));
      words.forEach(wordEl => {
        wordEl.classList.add('tts-word');
        wordEl.dataset.wordIdx = String(wordIdx);
        allWords.push(wordEl);
        weightedSteps.push(estimateWordWeight(wordEl.textContent || ''));
        wordIdx++;
      });

      if (words.length) {
        const lineBreaks = paragraph.querySelectorAll('br').length;
        if (lineBreaks) weightedSteps[weightedSteps.length - 1] += lineBreaks * 0.95;
        if (paragraphIndex < paragraphs.length - 1) weightedSteps[weightedSteps.length - 1] += 1.45;
      }
    });

    const totalWeight = weightedSteps.reduce((sum, weight) => sum + weight, 0) || 1;
    let cumulative = 0;
    wordTimings = weightedSteps.map(weight => {
      cumulative += weight / totalWeight;
      return Math.min(cumulative, 1);
    });
  }

  function prepareNarrationText(text) {

    return String(text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\n\s*\n+/g, ' ... ')
      .replace(/\n+/g, ' ')
      .replace(/([.!?؟])(["')\]\u201D\u2019]*)\s*/g, '$1$2  ')
      .replace(/([،,:;؛])\s*/g, '$1 ')
      .replace(/\s{3,}/g, '  ')
      .trim();
  }

  function highlightWordAt(progress) {
    let idx = wordTimings.findIndex(t => progress < t);
    if (idx === -1) idx = allWords.length - 1;

    allWords.forEach((w, i) => {
      w.classList.remove('tts-word-active');
      if (i < idx) w.classList.add('tts-word-spoken');
      else w.classList.remove('tts-word-spoken');
    });

    if (allWords[idx]) {
      allWords[idx].classList.add('tts-word-active');
      allWords[idx].classList.remove('tts-word-spoken');
      ttsCurrentWord.textContent = allWords[idx].textContent;
      const rect = allWords[idx].getBoundingClientRect();
      const scrollArea = $('#read-scroll');
      const scrollRect = scrollArea.getBoundingClientRect();
      if (rect.bottom > scrollRect.bottom - 60 || rect.top < scrollRect.top + 60) {
        allWords[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  function startTracking(audio) {
    function tick() {
      if (!ttsActive || !audio) return;
      if (!audio.paused && audio.duration) {
        const progress = audio.currentTime / audio.duration;
        highlightWordAt(progress);
        const pct = Math.min(progress * 100, 100);
        progressBar.style.width = pct + '%';
        progressInput.value = pct;
        ttsPct.textContent = Math.round(pct) + '%';
      }
      highlightTimer = requestAnimationFrame(tick);
    }
    highlightTimer = requestAnimationFrame(tick);
  }

  async function startTTS() {
    const articleEl = $('#article-text');
    const rawText = (articleEl.innerText || articleEl.textContent || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!rawText) { showToast('لا يوجد نص للقراءة'); return; }

    originalHTML = articleEl.innerHTML;

    ttsPlayBtn.classList.add('speaking');
    ttsPlayIcon.textContent = '⏳';
    ttsPlayLabel.textContent = 'جارٍ تحميل الصوت...';
    ttsPlayBtn.disabled = true;

    try {
      const ttsText = prepareNarrationText(rawText);

      const lang = detectLang(rawText);
      const voice = lang === 'ar' ? 'ar-SA-ZariyahNeural' : 'en-US-AriaNeural';

      wrapWords(articleEl);
      const audioUrl = await fetchTTSAudio(ttsText, voice);

      ttsActive = true;
      ttsPaused = false;

      currentAudio = new Audio(audioUrl);
      currentAudio.playbackRate = ttsSpeed;

      currentAudio.onended = () => {
        URL.revokeObjectURL(audioUrl);
        allWords.forEach(w => { w.classList.add('tts-word-spoken'); w.classList.remove('tts-word-active'); });
        progressBar.style.width = '100%';
        ttsPct.textContent = '100%';
        setTimeout(() => stopTTS(), 500);
      };
      currentAudio.onerror = () => {
        URL.revokeObjectURL(audioUrl);
        showToast('خطأ في تشغيل الصوت');
        stopTTS();
      };

      ttsPlayBtn.disabled = false;
      ttsPlayIcon.textContent = '';
      ttsPlayLabel.innerHTML = '<span class="tts-equalizer"><span class="tts-eq-bar"></span><span class="tts-eq-bar"></span><span class="tts-eq-bar"></span><span class="tts-eq-bar"></span></span> قراءة متزامنة مع...';
      ttsPauseBtn.style.display = 'inline-flex';
      ttsStopBtn.style.display = 'inline-flex';
      progressRow.style.display = 'flex';

      await currentAudio.play();
      startTracking(currentAudio);

    } catch (err) {
      showToast('خطأ: ' + (err.message || 'حاول مرة أخرى'));
      if (originalHTML) { articleEl.innerHTML = originalHTML; originalHTML = ''; }
      resetUI();
    }
  }

  function resetUI() {
    ttsPlayBtn.disabled = false;
    ttsPlayBtn.classList.remove('speaking');
    ttsPlayIcon.textContent = '▶';
    ttsPlayLabel.textContent = 'قراءة المقال';
    ttsPauseBtn.style.display = 'none';
    ttsStopBtn.style.display = 'none';
    progressRow.style.display = 'none';
    progressBar.style.width = '0%';
    progressInput.value = 0;
    ttsPct.textContent = '0%';
    ttsCurrentWord.textContent = '';
  }

  function pauseTTS() {
    if (!ttsActive) return;
    if (ttsPaused) {
      ttsPaused = false;
      ttsPauseBtn.innerHTML = '⏸ إيقاف مؤقت';
      if (currentAudio && currentAudio.paused) {
        currentAudio.play();
        startTracking(currentAudio);
      }
    } else {
      ttsPaused = true;
      ttsPauseBtn.innerHTML = '▶ استئناف';
      if (highlightTimer) cancelAnimationFrame(highlightTimer);
      if (currentAudio && !currentAudio.paused) currentAudio.pause();
    }
  }

  function stopTTS() {
    ttsActive = false;
    ttsPaused = false;
    if (highlightTimer) cancelAnimationFrame(highlightTimer);
    if (currentAudio) { currentAudio.pause(); currentAudio.src = ''; currentAudio = null; }
    allWords.forEach(w => { w.classList.remove('tts-word-active', 'tts-word-spoken'); });

    if (originalHTML) {
      const articleEl = $('#article-text');
      articleEl.innerHTML = originalHTML;
      originalHTML = '';
    } else if (currentBook) {
      const articleEl = $('#article-text');
      articleEl.innerHTML = wrapWords(currentBook.body || '');
    }

    resetUI();
    ttsPauseBtn.innerHTML = '⏸ إيقاف مؤقت';
  }

  // Progress bar seeking
  progressInput.addEventListener('input', () => {
    if (!currentAudio || !currentAudio.duration) return;
    const pct = parseFloat(progressInput.value);
    currentAudio.currentTime = (pct / 100) * currentAudio.duration;
    progressBar.style.width = pct + '%';
    ttsPct.textContent = Math.round(pct) + '%';
    highlightWordAt(pct / 100);
  });

  ttsPlayBtn.addEventListener('click', () => {
    if (ttsActive) stopTTS();
    else startTTS();
  });
  ttsPauseBtn.addEventListener('click', pauseTTS);
  ttsStopBtn.addEventListener('click', stopTTS);

  // Speed buttons
  $$('.tts-speed-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      ttsSpeed = parseFloat(btn.dataset.speed);
      $$('.tts-speed-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (currentAudio) currentAudio.playbackRate = ttsSpeed;
    });
  });

  $('#btn-back').addEventListener('click', stopTTS);
})();

// ═══════════════════════════════════════════════════════
//  TOUCH INTERACTION — word tap + drag-select (iOS-safe)
// ═══════════════════════════════════════════════════════

const selBtn = $('#sel-translate-btn');
let selBtnText = '';
let selBtnRect = null;

// ── Floating selection button: position & show ─────────
function showSelBtn(selectedText, rect) {
  selBtnText = selectedText;
  selBtnRect = rect;

  const MARGIN = 10;
  const btnW   = 120; // approx width
  const btnH   = 44;

  // Prefer above the selection, fallback below
  let top  = rect.top - btnH - 12;
  if (top < MARGIN) top = rect.bottom + 10;

  let left = rect.left + (rect.width - btnW) / 2;
  if (left < MARGIN) left = MARGIN;
  if (left + btnW + MARGIN > window.innerWidth) left = window.innerWidth - btnW - MARGIN;

  selBtn.style.top  = top  + 'px';
  selBtn.style.left = left + 'px';
  selBtn.classList.add('show');
}

function hideSelBtn() {
  selBtn.classList.remove('show');
  selBtnText = '';
  selBtnRect = null;
}

// ── selectionchange — fires reliably on iOS Safari ─────
// This is the key fix: we do NOT rely on touchend timing.
// iOS Safari fires selectionchange after the user finishes
// dragging the selection handles and lifts their finger.
let selChangeTimer = null;

document.addEventListener('selectionchange', () => {
  // Only act when reading screen is active
  if (!$('#screen-read').classList.contains('active')) return;

  clearTimeout(selChangeTimer);
  selChangeTimer = setTimeout(() => {
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : '';

    if (text.length > 1) {
      // Check the selection is inside the article
      try {
        const range = sel.getRangeAt(0);
        const articleEl = $('#article-text');
        if (!articleEl.contains(range.commonAncestorContainer)) {
          hideSelBtn();
          return;
        }
        const rect = range.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) { hideSelBtn(); return; }
        showSelBtn(text, rect);
        // لا نمسح التحديد هنا؛ مسحه كان يخفي زر ترجمة الجملة مباشرة على iOS.
        // سنترك التحديد قائمًا حتى يضغط المستخدم زر الترجمة البني.
      } catch { hideSelBtn(); }
    } else {
      hideSelBtn();
    }
  }, 80); // 80ms debounce — enough for iOS to stabilize selection rect
});

// ── Floating button tap → translate ───────────────────
selBtn.addEventListener('touchend', function(e) {
  e.preventDefault();
  e.stopPropagation();
  if (!selBtnText) return;
  const text = selBtnText;
  const rect = selBtnRect;
  hideSelBtn();
  // Clear browser selection so it doesn't interfere with tooltip
  try { window.getSelection().removeAllRanges(); } catch {}
  showTooltipAt(rect, text, translate(text));
}, { passive: false });

selBtn.addEventListener('click', function(e) {
  e.stopPropagation();
  if (!selBtnText) return;
  const text = selBtnText;
  const rect = selBtnRect;
  hideSelBtn();
  try { window.getSelection().removeAllRanges(); } catch {}
  showTooltipAt(rect, text, translate(text));
});

// ── Word tap (single tap on a .word span) ─────────────
let tapStartX = 0, tapStartY = 0, tapStartTime = 0, tapMoved = false;
const TAP_MOVE_LIMIT = 8;
const TAP_MS = 400;

$('#article-text').addEventListener('touchstart', e => {
  const t = e.touches[0];
  tapStartX = t.clientX;
  tapStartY = t.clientY;
  tapStartTime = Date.now();
  tapMoved = false;
}, { passive: true });

$('#article-text').addEventListener('touchmove', e => {
  const t = e.touches[0];
  if (Math.abs(t.clientX - tapStartX) > TAP_MOVE_LIMIT ||
      Math.abs(t.clientY - tapStartY) > TAP_MOVE_LIMIT) {
    tapMoved = true;
  }
}, { passive: true });

$('#article-text').addEventListener('touchend', function(e) {
  // If a selection is building, let selectionchange handle it
  const sel = window.getSelection();
  const selText = sel ? sel.toString().trim() : '';
  if (selText.length > 1) return; // selection in progress — do nothing

  if (tapMoved) return; // was a scroll
  if (Date.now() - tapStartTime > TAP_MS) return; // too slow = long-press for selection

  const t = e.changedTouches[0];

  // Hide floating button if visible
  if (selBtn.classList.contains('show')) {
    hideSelBtn();
    try { window.getSelection().removeAllRanges(); } catch {}
    return;
  }

  // Hide tooltip if visible
  if (tooltipVisible) {
    hideTooltip();
    return;
  }

  // Find tapped word
  setTimeout(() => {
    const el = document.elementFromPoint(t.clientX, t.clientY);
    if (!el) return;
    const wordEl = el.closest ? el.closest('.word') : null;
    if (wordEl) {
      $$('.word.tapped').forEach(w => w.classList.remove('tapped'));
      wordEl.classList.add('tapped');
      const rect = wordEl.getBoundingClientRect();
      const word = wordEl.dataset.word || wordEl.textContent.trim();
      showTooltipAt(rect, word, translate(word));
    }
  }, 50);
}, { passive: true });

// ── Desktop mouse click (for testing) ─────────────────
$('#article-text').addEventListener('click', function(e) {
  if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;

  const sel = window.getSelection();
  const selected = sel ? sel.toString().trim() : '';
  if (selected.length > 1) {
    try {
      const range = sel.getRangeAt(0);
      const rect  = range.getBoundingClientRect();
      sel.removeAllRanges();
      showTooltipAt(rect, selected, translate(selected));
    } catch {}
    return;
  }

  const el = e.target.closest('.word');
  if (el) {
    $$('.word.tapped').forEach(w => w.classList.remove('tapped'));
    el.classList.add('tapped');
    const rect = el.getBoundingClientRect();
    const word = el.dataset.word || el.textContent.trim();
    showTooltipAt(rect, word, translate(word));
  } else if (tooltipVisible) {
    hideTooltip();
  }
});

// Hide selBtn on scroll
$('#read-scroll').addEventListener('scroll', () => {
  hideSelBtn();
}, { passive: true });

// ═══════════════════════════════════════════════════════
//  TITLE TAP
// ═══════════════════════════════════════════════════════
$('#title-tap-area').addEventListener('click', function() {
  if (!currentBook) return;
  const title = currentBook.title;
  const rect = $('#article-title-display').getBoundingClientRect();
  showTooltipAt(rect, title, translate(title));
});

$('#title-tap-area').addEventListener('touchend', function(e) {
  if (isDragging) return;
  e.preventDefault();
  if (!currentBook) return;
  const title = currentBook.title;
  const rect = $('#article-title-display').getBoundingClientRect();
  showTooltipAt(rect, title, translate(title));
}, { passive: false });

// ═══════════════════════════════════════════════════════
//  FORM — SAVE BOOK
// ═══════════════════════════════════════════════════════
function normalizeComparableLine(text) {
  return String(text || '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/["'“”‘’`]+/g, '')
    .replace(/[.،,:;؛!?؟…]+$/g, '')
    .replace(/^[-–—•*#\d.\)\]]+\s*/, '')
    .replace(/[|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractTitleAndBody(rawBody) {
  const normalized = String(rawBody || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return { title: '', body: '' };

  const lines = normalized.split('\n');
  const firstNonEmptyIndex = lines.findIndex(line => line.trim());
  if (firstNonEmptyIndex === -1) return { title: '', body: normalized };

  const rawTitle = lines[firstNonEmptyIndex]
    .replace(/^[-–—•*#\d.\)\]]+\s*/, '')
    .replace(/[|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const comparableTitle = normalizeComparableLine(rawTitle);
  const bodyLines = lines.slice(firstNonEmptyIndex + 1);

  while (bodyLines.length && !bodyLines[0].trim()) bodyLines.shift();
  while (bodyLines.length && normalizeComparableLine(bodyLines[0]) === comparableTitle) {
    bodyLines.shift();
    while (bodyLines.length && !bodyLines[0].trim()) bodyLines.shift();
  }

  const body = bodyLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const title = rawTitle.length > 120 ? rawTitle.slice(0, 120).trim() + '…' : rawTitle;

  return { title, body };
}

function stripRepeatedTitleFromBody(title, body) {
  const parsed = extractTitleAndBody([title || '', body || ''].filter(Boolean).join('\n'));
  return parsed.body || String(body || '').trim();
}

function buildAutoTitleFromBody(body) {
  return extractTitleAndBody(body).title;
}

function handleSaveBook() {
  const rawBody = $('#inp-body').value.trim();
  const audio = $('#inp-audio').value.trim();

  if (!rawBody)  { showToast('⚠️ أدخل نص المقالة'); return; }

  const parsed = extractTitleAndBody(rawBody);
  const title = parsed.title || 'مقالة بدون عنوان';
  const body = stripRepeatedTitleFromBody(parsed.title, parsed.body || rawBody);
  $('#inp-title').value = title;

  if (!body) { showToast('⚠️ لا يمكن حفظ عنوان فقط بدون محتوى'); return; }

  addBook(title, body, audio);
  $('#inp-title').value = '';
  $('#inp-body').value  = '';
  $('#inp-audio').value = '';
  renderLibrary();
  showToast('✅ تم الحفظ في المكتبة');
}

$('#btn-save').addEventListener('click', handleSaveBook);
$('#btn-save').addEventListener('touchend', function(e) {
  e.preventDefault();
  handleSaveBook();
}, { passive: false });

// ═══════════════════════════════════════════════════════
//  LIBRARY — delegate open/delete
// ═══════════════════════════════════════════════════════
$('#library-list').addEventListener('click', e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;

  if (action === 'open') {
    openBook(id);
  } else if (action === 'delete') {
    if (confirm('هل تريد حذف هذه المقالة نهائياً؟')) {
      deleteBook(id);
      renderLibrary();
      showToast('🗑️ تم الحذف');
    }
  }
});

// ═══════════════════════════════════════════════════════
//  BACK BUTTON
// ═══════════════════════════════════════════════════════
$('#btn-back').addEventListener('click', () => {
  hideTooltip();
  showScreen('screen-table');
  renderLibrary();
});

// ═══════════════════════════════════════════════════════
//  TEST CONNECTION
// ═══════════════════════════════════════════════════════
$('#btn-test').addEventListener('click', async () => {
  const btn = $('#btn-test');
  const result = $('#test-result');
  btn.disabled = true;
  result.className = 'test-result loading';
  result.textContent = '⏳ جارٍ الاختبار…';

  try {
    const res = await fetch(resolveApiUrl('translate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'hello',
        source: 'en',
        target: 'ar',
        engine: getEngine()
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    result.className = 'test-result success';
    result.textContent = `✅ hello → ${data.translatedText}`;
  } catch (err) {
    result.className = 'test-result error';
    result.textContent = `❌ ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

// ═══════════════════════════════════════════════════════
//  HIDE TOOLTIP ON SCROLL
// ═══════════════════════════════════════════════════════
$('#read-scroll').addEventListener('scroll', () => {
  if (tooltipVisible) hideTooltip();
}, { passive: true });

// ═══════════════════════════════════════════════════════
//  SERVICE WORKER
// ═══════════════════════════════════════════════════════
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(console.warn);
  });
}



// ═══════════════════════════════════════════════════════
//  RESPONSIVE VIEWPORT STABILITY
// ═══════════════════════════════════════════════════════
(function setupResponsiveViewport() {
  let rafId = 0;

  function applyKeyboardHeight() {
    rafId = 0;
    const vv = window.visualViewport;
    if (!vv) return;

    // ارتفاع الكيبورد = الفرق بين layout viewport وvisual viewport
    const layoutH  = window.innerHeight;
    const visualH  = Math.round(vv.height);
    const kbHeight = Math.max(0, layoutH - visualH - Math.round(vv.offsetTop || 0));

    document.documentElement.style.setProperty('--kb-h', kbHeight + 'px');

    // إذا في كيبورد: scroll للـ focused element عشان يظهر فوقه
    if (kbHeight > 50) {
      requestAnimationFrame(() => {
        const el = document.activeElement;
        if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }
  }

  function scheduleKeyboardHeight() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(applyKeyboardHeight);
  }

  function updateKeyboardState() {
    const active = document.activeElement;
    const keyboardField = active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName);
    document.body.classList.toggle('keyboard-open', !!keyboardField);
    document.documentElement.classList.toggle('keyboard-open', !!keyboardField);
  }

  document.addEventListener('focusin', () => {
    updateKeyboardState();
    // تأخير صغير عشان الكيبورد يكون ظهر قبل ما نحسب ارتفاعه
    setTimeout(scheduleKeyboardHeight, 100);
    setTimeout(scheduleKeyboardHeight, 350);
  }, true);

  document.addEventListener('focusout', () => {
    setTimeout(() => {
      updateKeyboardState();
      document.documentElement.style.setProperty('--kb-h', '0px');
      window.scrollTo(0, 0);
      document.querySelectorAll('.scroll-area').forEach(el => {
        el.style.paddingBottom = '';
      });
    }, 150);
    setTimeout(() => {
      document.documentElement.style.setProperty('--kb-h', '0px');
      window.scrollTo(0, 0);
    }, 420);
  }, true);

  // fallback لـ browsers بدون visualViewport
  if (!window.visualViewport) {
    window.addEventListener('resize', () => {
      document.documentElement.style.setProperty('--kb-h', '0px');
    }, { passive: true });
    return;
  }

  window.visualViewport.addEventListener('resize',  scheduleKeyboardHeight, { passive: true });
  window.visualViewport.addEventListener('scroll',  scheduleKeyboardHeight, { passive: true });
  window.addEventListener('orientationchange', () => {
    document.documentElement.style.setProperty('--kb-h', '0px');
    setTimeout(scheduleKeyboardHeight, 200);
  }, { passive: true });

  applyKeyboardHeight();
})();

// ═══════════════════════════════════════════════════════
//  INIT
// ═══════════════════════════════════════════════════════
renderLibrary();

// Persist engine selection
const engineSel = $('#mirror-select');
const savedEngine = localStorage.getItem('preferred_engine');
if (savedEngine) {
  const opt = engineSel.querySelector(`option[value="${savedEngine}"]`);
  if (opt) engineSel.value = savedEngine;
}
engineSel.addEventListener('change', () => {
  localStorage.setItem('preferred_engine', engineSel.value);
});

