const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "from", "this", "there", "their", "about", "which", "have", "were", "been", "would", "could", "should", "into", "your", "you", "they", "them", "our", "his", "her", "she", "him", "its", "are", "was", "is", "to", "of", "in", "on", "at", "by", "it", "as", "an", "a", "or", "if", "but", "than", "then", "very", "more", "most", "also"
]);

const sessions = new Map();
const SESSION_TTL_MS = 1000 * 60 * 60;

function cleanupSessions() {
  const now = Date.now();
  for (const [sessionId, session] of sessions.entries()) {
    if (now - session.createdAt > SESSION_TTL_MS) {
      sessions.delete(sessionId);
    }
  }
}

setInterval(cleanupSessions, 1000 * 60 * 10);

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      return null;
    }
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function generateSessionId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function encodeAnswerKey(payload) {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeAnswerKey(answerKey) {
  try {
    const decoded = Buffer.from(String(answerKey), "base64url").toString("utf8");
    const parsed = JSON.parse(decoded);

    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    if (!Array.isArray(parsed.answers) || typeof parsed.exerciseType !== "string") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function mutateToFakeWord(baseWord) {
  const letters = String(baseWord).toLowerCase().replace(/[^a-z]/g, "");
  if (letters.length < 4) {
    return `${letters}x`;
  }

  const alphabet = "abcdefghijklmnopqrstuvwxyz";
  const operations = ["replace", "insert", "swap", "suffix", "double"];
  const op = operations[Math.floor(Math.random() * operations.length)];
  const chars = letters.split("");

  if (op === "replace") {
    // Trap style: replace one character with a close-looking English letter.
    const index = Math.floor(Math.random() * chars.length);
    const closeMap = {
      a: ["e", "o"],
      e: ["a", "i"],
      i: ["e", "y"],
      o: ["a", "u"],
      u: ["o", "a"],
      c: ["k", "s"],
      s: ["c", "z"],
      t: ["d", "c"],
      d: ["t", "b"],
      g: ["j", "q"],
      p: ["b", "f"],
      b: ["p", "d"],
      m: ["n", "w"],
      n: ["m", "r"],
      l: ["r", "i"],
      r: ["l", "n"]
    };
    const options = closeMap[chars[index]] || [alphabet[Math.floor(Math.random() * alphabet.length)]];
    const replacement = options[Math.floor(Math.random() * options.length)];
    chars[index] = replacement;
    return chars.join("");
  }

  if (op === "insert") {
    const index = Math.floor(Math.random() * (chars.length - 1)) + 1;
    const vowels = ["a", "e", "i", "o", "u"];
    const addition = vowels[Math.floor(Math.random() * vowels.length)];
    chars.splice(index, 0, addition);
    return chars.join("");
  }

  if (op === "suffix") {
    const fakeSuffixes = ["ive", "ent", "ance", "ency", "ial", "ary", "ment"];
    const chosen = fakeSuffixes[Math.floor(Math.random() * fakeSuffixes.length)];
    const truncated = letters.length > 8 ? letters.slice(0, letters.length - 2) : letters;
    return `${truncated}${chosen}`;
  }

  if (op === "double") {
    const index = Math.floor(Math.random() * chars.length);
    chars.splice(index, 0, chars[index]);
    return chars.join("");
  }

  const index = Math.floor(Math.random() * (chars.length - 1));
  [chars[index], chars[index + 1]] = [chars[index + 1], chars[index]];
  return chars.join("");
}

function clampDifficulty(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 3;
  }

  return Math.max(1, Math.min(5, Math.round(num)));
}

function getDifficultyConfig(levelInput) {
  const level = clampDifficulty(levelInput);
  const configs = {
    1: {
      label: "Facile",
      cefr: "B1-B2",
      wordMin: 60,
      wordMax: 85,
      minLongWords: 4,
      minConnectors: 1,
      blankMin: 6,
      blankMax: 8,
      visibleRatio: 0.65
    },
    2: {
      label: "Intermediaire",
      cefr: "B2",
      wordMin: 70,
      wordMax: 100,
      minLongWords: 6,
      minConnectors: 2,
      blankMin: 7,
      blankMax: 10,
      visibleRatio: 0.58
    },
    3: {
      label: "Difficile",
      cefr: "B2-C1",
      wordMin: 75,
      wordMax: 110,
      minLongWords: 8,
      minConnectors: 2,
      blankMin: 8,
      blankMax: 12,
      visibleRatio: 0.5
    },
    4: {
      label: "Tres difficile",
      cefr: "C1",
      wordMin: 85,
      wordMax: 120,
      minLongWords: 10,
      minConnectors: 3,
      blankMin: 10,
      blankMax: 14,
      visibleRatio: 0.45
    },
    5: {
      label: "Expert",
      cefr: "C1+",
      wordMin: 95,
      wordMax: 130,
      minLongWords: 12,
      minConnectors: 3,
      blankMin: 12,
      blankMax: 16,
      visibleRatio: 0.4
    }
  };

  return { level, ...configs[level] };
}

function pickMaskTargets(tokens, difficultyConfig) {
  const candidates = [];

  for (const token of tokens) {
    if (token.type !== "word") {
      continue;
    }

    const lower = token.value.toLowerCase();
    const alphaOnly = lower.replace(/[^a-z]/g, "");

    if (alphaOnly.length < 5) {
      continue;
    }

    if (STOPWORDS.has(alphaOnly)) {
      continue;
    }

    candidates.push(token);
  }

  const targetCount = Math.min(
    difficultyConfig.blankMax,
    Math.max(difficultyConfig.blankMin, Math.floor(tokens.length / 11))
  );

  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  return new Set(candidates.slice(0, targetCount).map((token) => token.index));
}

function tokenizeText(text) {
  const tokenRegex = /[A-Za-z]+(?:['-][A-Za-z]+)*/g;
  const tokens = [];
  let match;
  let cursor = 0;
  let wordIndex = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    const word = match[0];
    const start = match.index;
    const end = start + word.length;

    if (start > cursor) {
      tokens.push({ type: "text", value: text.slice(cursor, start) });
    }

    tokens.push({ type: "word", value: word, index: wordIndex });
    wordIndex += 1;
    cursor = end;
  }

  if (cursor < text.length) {
    tokens.push({ type: "text", value: text.slice(cursor) });
  }

  return tokens;
}

function buildExerciseFromText(text, difficultyConfig) {
  const tokens = tokenizeText(text);
  const targetWordIndices = pickMaskTargets(tokens, difficultyConfig);
  const parts = [];
  const answers = [];

  for (const token of tokens) {
    if (token.type === "text") {
      parts.push({ type: "text", value: token.value });
      continue;
    }

    const shouldMask = targetWordIndices.has(token.index);
    if (!shouldMask) {
      parts.push({ type: "text", value: token.value });
      continue;
    }

    const answer = token.value;
    const visibleLength = Math.max(1, Math.min(answer.length - 1, Math.ceil(answer.length * difficultyConfig.visibleRatio)));
    const visible = answer.slice(0, visibleLength);
    const hidden = answer.slice(visibleLength);
    const blankId = answers.length;

    answers.push({
      id: blankId,
      full: answer,
      visible,
      hidden
    });

    parts.push({
      type: "blank",
      id: blankId,
      visible,
      hiddenLength: hidden.length
    });
  }

  return { parts, answers };
}

function buildSingleSentenceExerciseFromText(text, difficultyConfig) {
  const tokens = tokenizeText(text);
  const parts = [];
  const answers = [];

  const wordTokens = tokens.filter((token) => token.type === "word");
  const candidates = wordTokens.filter((token) => {
    const lower = token.value.toLowerCase();
    const alphaOnly = lower.replace(/[^a-z]/g, "");
    return alphaOnly.length >= 4 && !STOPWORDS.has(alphaOnly);
  });

  const sortedCandidates = candidates.sort((a, b) => b.value.length - a.value.length);
  const chosen = sortedCandidates[0] || wordTokens[0];

  if (!chosen) {
    return { parts: [{ type: "text", value: text }], answers: [] };
  }

  for (const token of tokens) {
    if (token.type !== "word" || token.index !== chosen.index) {
      parts.push({ type: token.type === "text" ? "text" : "text", value: token.value });
      continue;
    }

    const answer = token.value;
    const visibleLength = Math.max(1, Math.min(answer.length - 1, Math.ceil(answer.length * difficultyConfig.visibleRatio)));
    const visible = answer.slice(0, visibleLength);
    const hidden = answer.slice(visibleLength);

    answers.push({
      id: 0,
      full: answer,
      visible,
      hidden
    });

    parts.push({
      type: "blank",
      id: 0,
      visible,
      hiddenLength: hidden.length
    });
  }

  return { parts, answers };
}

function isGoodB2C1EverydayText(text, difficultyConfig) {
  const words = text.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) || [];
  const sentences = text.split(/[.!?]+/).map((p) => p.trim()).filter(Boolean);

  if (words.length < difficultyConfig.wordMin || words.length > difficultyConfig.wordMax) {
    return false;
  }

  if (sentences.length < 3) {
    return false;
  }

  const longWords = words.filter((word) => word.length >= 8).length;
  if (longWords < difficultyConfig.minLongWords) {
    return false;
  }

  const uniqueRatio = new Set(words.map((word) => word.toLowerCase())).size / words.length;
  if (uniqueRatio < 0.5) {
    return false;
  }

  const connectorCount = (text.match(/\b(however|although|whereas|therefore|meanwhile|despite|unless|otherwise|consequently|nevertheless)\b/gi) || []).length;
  if (connectorCount < difficultyConfig.minConnectors) {
    return false;
  }

  const childishCount = (text.match(/\b(zoo|lion|monkey|tiger|elephant|kids|children|fun day)\b/gi) || []).length;
  if (childishCount > 1) {
    return false;
  }

  return true;
}

async function generateC1Text({ apiKey, model, topic, difficulty }) {
  const finalModel = model || process.env.OPENROUTER_MODEL || "stepfun/step-3.5-flash:free";
  const finalApiKey = apiKey || process.env.OPENROUTER_API_KEY;
  const difficultyConfig = getDifficultyConfig(difficulty);

  if (!finalApiKey) {
    throw new Error("Missing OpenRouter API key. Provide one in the UI or in OPENROUTER_API_KEY.");
  }

  const promptTopic = topic?.trim() ? topic.trim() : "daily life, work, and learning";

  // Diverse life-context themes for variety
  const contextThemes = [
    "a specific workplace conflict or decision I made",
    "a family dinner conversation with disagreement",
    "a funny misunderstanding with close friends",
    "a professional meeting that didn't go as planned",
    "a workplace lunch conversation that revealed something",
    "a plan change with family that required improvisation",
    "a friend asking for help with a serious problem",
    "a job interview or career decision moment",
    "a family vacation with unexpected complications",
    "a social situation where I misjudged someone",
    "a work presentation that made me nervous",
    "a conversation with family about an important topic",
    "a friend group hangout with conflicting opinions",
    "a professional networking event with an interesting contact",
    "a family milestone with surprising revelations",
    "a weekend outing with friends that went hilariously wrong"
  ];
  
  const selectedContext = contextThemes[Math.floor(Math.random() * contextThemes.length)];

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const body = {
      model: finalModel,
      messages: [
        {
          role: "system",
          content:
            "You are a creative storyteller writing authentic personal anecdotes, not generic text. " +
            "Write as if recounting a real moment from your life with specific details, emotions, and decisions. " +
            "Include specific names, times, or vivid details to make it memorable and real. " +
            "Do not write child-focused or encyclopedic content. " +
            "Return only valid minified JSON with keys: title and text."
        },
        {
          role: "user",
          content:
            `Write one ${difficultyConfig.cefr}-level paragraph in English (${difficultyConfig.wordMin}-${difficultyConfig.wordMax} words) describing this: ${selectedContext}. ` +
            "Write in first-person as if telling a real story. Include specific details: names, times, dialogue, emotions. " +
            "Must include: a real problem, misunderstanding, decision, or twist. Show real human interaction. " +
            "Use advanced vocabulary and connectors like: however, although, whereas, therefore, meanwhile, despite, moreover, otherwise. " +
            `Use at least ${difficultyConfig.minConnectors} such connectors. ` +
            "Return JSON only: {\"title\":\"...\",\"text\":\"...\"}."
        }
      ],
      temperature: 0.87
    };

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${finalApiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "English Revision App"
      },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenRouter error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;

    if (!content) {
      continue;
    }

    const parsed = safeJsonParse(content);
    if (!parsed?.text) {
      continue;
    }

    const candidateText = String(parsed.text).trim();
    if (!isGoodB2C1EverydayText(candidateText, difficultyConfig) && attempt < 3) {
      continue;
    }

    return {
      title: parsed.title || "C1 Cloze Exercise",
      text: candidateText,
      difficultyLabel: `${difficultyConfig.level} - ${difficultyConfig.label}`,
      difficultyConfig
    };
  }

  throw new Error("The model generated text that was too basic. Please try again.");
}

async function generateSentenceText({ apiKey, model, topic, difficulty }) {
  const finalModel = model || process.env.OPENROUTER_MODEL || "stepfun/step-3.5-flash:free";
  const finalApiKey = apiKey || process.env.OPENROUTER_API_KEY;
  const difficultyConfig = getDifficultyConfig(difficulty);

  if (!finalApiKey) {
    throw new Error("Missing OpenRouter API key. Provide one in the UI or in OPENROUTER_API_KEY.");
  }

  const promptTopic = topic?.trim() ? topic.trim() : "daily life, work, and learning";

  const body = {
    model: finalModel,
    messages: [
      {
        role: "system",
        content:
          "You create one high-quality English sentence for cloze exercises in realistic adult contexts. " +
          "Return only valid minified JSON with keys: title and text."
      },
      {
        role: "user",
        content:
          `Write one ${difficultyConfig.cefr}-level sentence in English (12-24 words) about ${promptTopic}. ` +
          "The sentence must be practical and natural, and contain one meaningful content word that can be hidden in a cloze exercise. " +
          "No child-focused context. Return JSON only: {\"title\":\"...\",\"text\":\"...\"}."
      }
    ],
    temperature: 0.8
  };

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${finalApiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "English Revision App"
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("No content returned by the model.");
  }

  const parsed = safeJsonParse(content);
  if (!parsed?.text) {
    throw new Error("Model output is not valid JSON with a text field.");
  }

  return {
    title: parsed.title || "Single Sentence Cloze",
    text: String(parsed.text).trim(),
    difficultyLabel: `${difficultyConfig.level} - ${difficultyConfig.label}`,
    difficultyConfig
  };
}

async function generateWordValidityExercise({ apiKey, model, topic, difficulty }) {
  const finalModel = model || process.env.OPENROUTER_MODEL || "stepfun/step-3.5-flash:free";
  const finalApiKey = apiKey || process.env.OPENROUTER_API_KEY;
  const difficultyConfig = getDifficultyConfig(difficulty);

  if (!finalApiKey) {
    throw new Error("Missing OpenRouter API key. Provide one in the UI or in OPENROUTER_API_KEY.");
  }

  const promptTopic = topic?.trim() ? topic.trim() : "daily life, work, and learning";
  const realCount = 8;
  const fakeCount = 7;
  const bannedEasyWords = new Set([
    "window", "kitchen", "market", "station", "airport", "traffic", "manager", "website", "school", "teacher",
    "house", "street", "friend", "happy", "water", "family", "people", "city", "phone", "office"
  ]);

  const body = {
    model: finalModel,
    messages: [
      {
        role: "system",
        content:
          "You create English vocabulary exercises. Return only valid minified JSON with key items."
      },
      {
        role: "user",
        content:
          `Create 15 single words for a ${difficultyConfig.cefr} true/false English vocabulary task about ${promptTopic}. ` +
          `Use advanced vocabulary only (upper B2 to C2 register), avoid basic school-level words. ` +
          `Return exactly ${realCount} real English words and ${fakeCount} invented trap words that look believable in English spelling. ` +
          `Trap words must be close to real words (near-miss morphology, transposition, subtle suffix changes) but must NOT be valid English words. ` +
          "Return JSON only: {\"items\":[{\"word\":\"...\",\"isReal\":true},...]}"
      }
    ],
    temperature: 0.9
  };

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${finalApiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "English Revision App"
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  const parsed = content ? safeJsonParse(content) : null;

  let items = [];
  if (Array.isArray(parsed?.items)) {
    items = parsed.items
      .map((item) => ({
        word: String(item?.word || "").trim().toLowerCase(),
        isReal: Boolean(item?.isReal)
      }))
      .filter((item) => /^[a-z]{5,18}$/.test(item.word))
      .filter((item) => !bannedEasyWords.has(item.word));
  }

  const hasEnough = items.length >= 15;
  if (!hasEnough) {
    const realByDifficulty = {
      1: ["adequate", "coherent", "plausible", "notorious", "allocate", "scrutiny", "protocol", "redundant", "cohesive", "ambiguity"],
      2: ["mitigate", "intrinsic", "substantive", "constrain", "viability", "austerity", "inference", "articulate", "tentative", "threshold"],
      3: ["pragmatic", "meticulous", "contingent", "hierarchy", "integrity", "nuanced", "anomaly", "prevalent", "cumulative", "resilient"],
      4: ["ubiquitous", "equivocal", "idiosyncratic", "disparity", "consolidate", "methodical", "retrospective", "jurisdiction", "corroborate", "proliferation"],
      5: ["interoperability", "epistemology", "consequentialism", "recontextualize", "multidisciplinary", "institutionalize", "decentralization", "interdependence", "counterproductive", "incommensurable"]
    };

    const reals = shuffleArray(realByDifficulty[difficultyConfig.level]).slice(0, realCount);
    const fakes = reals.map((word) => mutateToFakeWord(word)).slice(0, fakeCount);

    items = [
      ...reals.map((word) => ({ word, isReal: true })),
      ...fakes.map((word) => ({ word, isReal: false }))
    ];
  }

  // Normalize to exactly 15 items with balanced real/fake distribution.
  const realItems = items.filter((item) => item.isReal).slice(0, realCount);
  const fakeItems = items.filter((item) => !item.isReal).slice(0, fakeCount);

  while (realItems.length < realCount) {
    const emergencyAdvanced = ["contingency", "substantive", "hierarchical", "methodology", "convergence", "resilience", "intricacy", "correlation"];
    realItems.push({ word: emergencyAdvanced[realItems.length % emergencyAdvanced.length], isReal: true });
  }

  while (fakeItems.length < fakeCount) {
    fakeItems.push({ word: mutateToFakeWord(realItems[fakeItems.length % realItems.length].word), isReal: false });
  }

  const merged = shuffleArray([...realItems, ...fakeItems]).slice(0, 15).map((item, index) => ({
    id: index,
    word: item.word,
    isReal: item.isReal
  }));

  return {
    title: "Vrai/Faux: Ces mots existent-ils en anglais ?",
    items: merged,
    difficultyLabel: `${difficultyConfig.level} - ${difficultyConfig.label}`,
    difficultyConfig
  };
}

async function translateTextToFrench({ apiKey, model, text }) {
  const finalModel = model || process.env.OPENROUTER_MODEL || "stepfun/step-3.5-flash:free";
  const finalApiKey = apiKey || process.env.OPENROUTER_API_KEY;

  if (!finalApiKey) {
    throw new Error("Missing OpenRouter API key. Provide one in the UI or in OPENROUTER_API_KEY.");
  }

  if (!text || !String(text).trim()) {
    throw new Error("Missing source text to translate.");
  }

  const body = {
    model: finalModel,
    messages: [
      {
        role: "system",
        content: "You are an expert translator. Return only valid minified JSON with key: translation."
      },
      {
        role: "user",
        content:
          "Translate the following English text into natural French. Keep meaning and tone. " +
          "Return JSON only: {\"translation\":\"...\"}. Text: " + text
      }
    ],
    temperature: 0.2
  };

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${finalApiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "English Revision App"
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("No translation content returned by the model.");
  }

  const parsed = safeJsonParse(content);
  if (parsed?.translation) {
    return parsed.translation;
  }

  return String(content).trim();
}

async function translateWordsToFrench({ apiKey, model, words }) {
  const finalModel = model || process.env.OPENROUTER_MODEL || "stepfun/step-3.5-flash:free";
  const finalApiKey = apiKey || process.env.OPENROUTER_API_KEY;

  if (!finalApiKey) {
    throw new Error("Missing OpenRouter API key. Provide one in the UI or in OPENROUTER_API_KEY.");
  }

  const cleanedWords = Array.isArray(words)
    ? words
      .map((word) => String(word || "").trim().toLowerCase())
      .filter((word) => /^[a-z]{2,20}$/.test(word))
    : [];

  const uniqueWords = [...new Set(cleanedWords)].slice(0, 30);
  if (!uniqueWords.length) {
    return {};
  }

  const body = {
    model: finalModel,
    messages: [
      {
        role: "system",
        content: "You are an expert translator. Return only valid minified JSON with key translations."
      },
      {
        role: "user",
        content:
          "Translate this list of English words to French. Keep concise dictionary-style translations. " +
          "Return JSON only: {\"translations\":{\"word\":\"translation\"}}. Words: " + uniqueWords.join(", ")
      }
    ],
    temperature: 0.1
  };

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${finalApiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost:3000",
      "X-Title": "English Revision App"
    },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  const parsed = content ? safeJsonParse(content) : null;

  if (!parsed || typeof parsed.translations !== "object" || parsed.translations === null) {
    return {};
  }

  const result = {};
  for (const word of uniqueWords) {
    const translation = parsed.translations[word];
    if (typeof translation === "string" && translation.trim()) {
      result[word] = translation.trim();
    }
  }

  return result;
}

app.post("/api/generate-exercise", async (req, res) => {
  try {
    const { apiKey, model, topic, difficulty, exerciseType } = req.body || {};
    const finalExerciseType = exerciseType === "sentence"
      ? "sentence"
      : exerciseType === "word-validity"
        ? "word-validity"
        : "cloze";

    const generated = finalExerciseType === "sentence"
      ? await generateSentenceText({ apiKey, model, topic, difficulty })
      : finalExerciseType === "word-validity"
        ? await generateWordValidityExercise({ apiKey, model, topic, difficulty })
        : await generateC1Text({ apiKey, model, topic, difficulty });

    const exercise = finalExerciseType === "sentence"
      ? buildSingleSentenceExerciseFromText(generated.text, generated.difficultyConfig)
      : finalExerciseType === "word-validity"
        ? { parts: [], answers: generated.items }
        : buildExerciseFromText(generated.text, generated.difficultyConfig);

    const minAnswers = finalExerciseType === "sentence" ? 1 : finalExerciseType === "word-validity" ? 15 : 6;
    if (exercise.answers.length < minAnswers) {
      return res.status(500).json({
        error: "Generated text does not contain enough valid words for blanks. Please try again."
      });
    }

    const sessionId = generateSessionId();
    sessions.set(sessionId, {
      createdAt: Date.now(),
      exerciseType: finalExerciseType,
      title: generated.title,
      text: generated.text || "",
      answers: exercise.answers
    });

    const answerKey = encodeAnswerKey({
      exerciseType: finalExerciseType,
      answers: exercise.answers
    });

    res.json({
      sessionId,
      answerKey,
      title: generated.title,
      sourceText: finalExerciseType === "word-validity" ? "" : (generated.text || ""),
      difficultyLabel: generated.difficultyLabel,
      instructions: finalExerciseType === "sentence"
        ? "Complete the missing part of the hidden word in this sentence."
        : finalExerciseType === "word-validity"
          ? "Pour chaque mot, indique s'il existe vraiment en anglais."
          : "Complete each word by typing the missing letters.",
      exerciseType: finalExerciseType,
      parts: exercise.parts,
      items: finalExerciseType === "word-validity" ? generated.items : undefined,
      blanksCount: exercise.answers.length
    });
  } catch (error) {
    res.status(500).json({ error: error.message || "Unknown error" });
  }
});

app.post("/api/check-exercise", (req, res) => {
  const { sessionId, answers, answerKey } = req.body || {};
  let expectedAnswers = null;
  let exerciseType = null;

  if (sessionId && sessions.has(sessionId)) {
    const session = sessions.get(sessionId);
    expectedAnswers = session.answers;
    exerciseType = session.exerciseType || "cloze";
  }

  if (!expectedAnswers && answerKey) {
    const decoded = decodeAnswerKey(answerKey);
    if (decoded) {
      expectedAnswers = decoded.answers;
      exerciseType = decoded.exerciseType;
    }
  }

  if (!expectedAnswers) {
    return res.status(400).json({ error: "Session not found. Generate a new exercise." });
  }

  const normalizedAnswers = typeof answers === "object" && answers ? answers : {};

  let correct = 0;
  const details = exerciseType === "word-validity"
    ? expectedAnswers.map((expected) => {
      const rawValue = String(normalizedAnswers[expected.id] || "").trim().toLowerCase();
      const userBoolean = rawValue === "true";
      const hasAnswer = rawValue === "true" || rawValue === "false";
      const isCorrect = hasAnswer && userBoolean === Boolean(expected.isReal);

      if (isCorrect) {
        correct += 1;
      }

      return {
        id: expected.id,
        word: expected.word,
        correct: isCorrect,
        expectedValue: expected.isReal ? "true" : "false",
        expectedLabel: expected.isReal ? "Vrai" : "Faux",
        userValue: rawValue
      };
    })
    : expectedAnswers.map((expected) => {
      const rawUserValue = String(normalizedAnswers[expected.id] || "").trim();
      const expectedHidden = expected.hidden;
      const isCorrect = rawUserValue.toLowerCase() === expectedHidden.toLowerCase();

      if (isCorrect) {
        correct += 1;
      }

      return {
        id: expected.id,
        correct: isCorrect,
        expectedMissing: expectedHidden,
        fullWord: expected.full,
        userValue: rawUserValue
      };
    });

  const total = expectedAnswers.length;
  const score = Math.round((correct / total) * 100);

  return res.json({
    score,
    correct,
    total,
    details
  });
});

app.post("/api/translate-text", async (req, res) => {
  try {
    const { apiKey, model, text } = req.body || {};
    const translation = await translateTextToFrench({ apiKey, model, text });
    res.json({ translation });
  } catch (error) {
    res.status(500).json({ error: error.message || "Unknown translation error" });
  }
});

app.post("/api/translate-words", async (req, res) => {
  try {
    const { apiKey, model, words } = req.body || {};
    const translations = await translateWordsToFrench({ apiKey, model, words });
    res.json({ translations });
  } catch (error) {
    res.status(500).json({ error: error.message || "Unknown word translation error" });
  }
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
