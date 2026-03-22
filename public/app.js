const apiKeyInput = document.getElementById("apiKey");
const exerciseTypeSelect = document.getElementById("exerciseType");
const modelInput = document.getElementById("model");
const topicInput = document.getElementById("topic");
const difficultyInput = document.getElementById("difficulty");
const difficultyLabel = document.getElementById("difficultyLabel");
const prefetchStatus = document.getElementById("prefetchStatus");
const generateBtn = document.getElementById("generateBtn");
const checkBtn = document.getElementById("checkBtn");
const translateBtn = document.getElementById("translateBtn");
const wordQuizControls = document.getElementById("wordQuizControls");
const wordQuizProgress = document.getElementById("wordQuizProgress");
const wordFeedback = document.getElementById("wordFeedback");
const feedbackText = document.getElementById("feedbackText");
const wordTrueBtn = document.getElementById("wordTrueBtn");
const wordFalseBtn = document.getElementById("wordFalseBtn");
const titleEl = document.getElementById("exerciseTitle");
const instructionsEl = document.getElementById("instructions");
const textEl = document.getElementById("exerciseText");
const statusBadge = document.getElementById("statusBadge");
const resultBox = document.getElementById("resultBox");
const translationBox = document.getElementById("translationBox");

const STORAGE_KEY = "english_revision_openrouter_key";
const DIFFICULTY_STORAGE_KEY = "english_revision_difficulty";
const EXERCISE_TYPE_STORAGE_KEY = "english_revision_exercise_type";
const AVAILABLE_EXERCISE_TYPES = ["cloze", "sentence", "word-validity"];

let currentSessionId = null;
let currentAnswerKey = null;
let currentExerciseType = "cloze";
let currentSourceText = "";
let currentTranslation = "";
let lastCorrectionDetails = null;
let isTranslationLoading = false;
let translationRequestId = 0;
let prefetchScheduleTimer = null;
let wordQuizItems = [];
let wordQuizIndex = 0;
let wordQuizAnswers = {};
const prefetchedExercises = new Map();
const prefetchInFlight = new Set();

function getDifficultyText(level) {
  const labels = {
    1: "1 - Facile",
    2: "2 - Intermediaire",
    3: "3 - Difficile",
    4: "4 - Tres difficile",
    5: "5 - Expert"
  };

  return labels[level] || "3 - Difficile";
}

function updateDifficultyLabel() {
  const level = Number(difficultyInput.value || 3);
  difficultyLabel.textContent = getDifficultyText(level);
}

function setStatus(text) {
  statusBadge.textContent = text;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showError(message) {
  const safe = escapeHtml(message);
  const current = textEl.innerHTML;
  textEl.innerHTML = `${current}<p class="error">${safe}</p>`;
}

function refreshPrefetchIndicators() {
  const params = getGenerationParams();
  const selectedType = exerciseTypeSelect.value;
  const items = prefetchStatus.querySelectorAll(".prefetch-item");

  items.forEach((item) => {
    const type = item.dataset.prefetchType;
    const key = buildPrefetchKey(type, params);
    const isReady = prefetchedExercises.has(key);
    const isLoading = prefetchInFlight.has(key);

    item.classList.toggle("selected", type === selectedType);
    item.classList.toggle("ready", isReady);
    item.classList.toggle("loading", !isReady && isLoading);
  });
}

function schedulePrefetchForCurrentSettings() {
  refreshPrefetchIndicators();

  if (prefetchScheduleTimer) {
    clearTimeout(prefetchScheduleTimer);
  }

  prefetchScheduleTimer = setTimeout(() => {
    prefetchAllExerciseTypes(getGenerationParams());
  }, 350);
}

function getGenerationParams() {
  return {
    apiKey: apiKeyInput.value.trim(),
    model: modelInput.value.trim(),
    topic: topicInput.value.trim(),
    difficulty: Number(difficultyInput.value || 3)
  };
}

function buildPrefetchKey(exerciseType, params) {
  return JSON.stringify({
    exerciseType,
    model: (params.model || "").trim().toLowerCase(),
    topic: (params.topic || "").trim().toLowerCase(),
    difficulty: Number(params.difficulty || 3)
  });
}

async function requestGenerateExercise(params, exerciseType) {
  const response = await fetch("/api/generate-exercise", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      apiKey: params.apiKey,
      model: params.model,
      topic: params.topic,
      difficulty: params.difficulty,
      exerciseType
    })
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Unknown generation error");
  }

  return payload;
}

function applyGeneratedPayload(payload, fromPrefetch) {
  currentSessionId = payload.sessionId;
  currentAnswerKey = payload.answerKey || null;
  currentExerciseType = payload.exerciseType || exerciseTypeSelect.value;
  currentSourceText = payload.sourceText || "";
  lastCorrectionDetails = null;

  titleEl.textContent = payload.title;
  const diffLabel = payload.difficultyLabel ? ` | niveau: ${payload.difficultyLabel}` : "";
  const unitLabel = currentExerciseType === "word-validity" ? " mots" : " trous";
  instructionsEl.textContent = `${payload.instructions} (${payload.blanksCount}${unitLabel}${diffLabel})`;

  if (currentExerciseType === "word-validity") {
    renderWordValidityExercise(payload.items || []);
  } else {
    renderExercise(payload.parts);
  }

  checkBtn.textContent = "Corriger";
  checkBtn.disabled = currentExerciseType === "word-validity";
  translateBtn.disabled = currentExerciseType === "word-validity" || !currentSourceText;
  translateBtn.textContent = (currentExerciseType !== "word-validity" && currentSourceText)
    ? "Traduction (preparation...)"
    : "Traduction";
  setStatus(fromPrefetch ? "Exercice precharge pret" : "Exercice pret");

  if (currentExerciseType !== "word-validity" && currentSourceText) {
    requestTranslation({ showBox: false });
  }
}

async function prefetchExercise(exerciseType, params) {
  const key = buildPrefetchKey(exerciseType, params);

  if (prefetchedExercises.has(key) || prefetchInFlight.has(key)) {
    return;
  }

  prefetchInFlight.add(key);
  refreshPrefetchIndicators();

  try {
    const payload = await requestGenerateExercise(params, exerciseType);
    prefetchedExercises.set(key, payload);

    // Keep the cache bounded in case the user changes many settings.
    if (prefetchedExercises.size > 10) {
      const firstKey = prefetchedExercises.keys().next().value;
      if (firstKey) {
        prefetchedExercises.delete(firstKey);
      }
    }
  } catch {
    // Silent failure: prefetch is best-effort and should not block the UI.
  } finally {
    prefetchInFlight.delete(key);
    refreshPrefetchIndicators();
  }
}

function prefetchAllExerciseTypes(params) {
  for (const type of AVAILABLE_EXERCISE_TYPES) {
    prefetchExercise(type, params);
  }
}

function resetExerciseArea() {
  textEl.innerHTML = "";
  wordQuizControls.hidden = true;
  wordQuizProgress.textContent = "";
  wordFeedback.hidden = true;
  wordFeedback.classList.remove("correct", "incorrect");
  resultBox.hidden = true;
  resultBox.innerHTML = "";
  translationBox.hidden = true;
  translationBox.innerHTML = "";
  checkBtn.disabled = true;
  checkBtn.textContent = "Corriger";
  translateBtn.disabled = true;
  translateBtn.textContent = "Traduction";
  currentTranslation = "";
  wordQuizItems = [];
  wordQuizIndex = 0;
  wordQuizAnswers = {};
  isTranslationLoading = false;
  translationRequestId += 1;
  lastCorrectionDetails = null;
}

function renderExercise(parts) {
  textEl.innerHTML = "";
  const fragment = document.createDocumentFragment();

  for (const part of parts) {
    if (part.type === "text") {
      fragment.appendChild(document.createTextNode(part.value));
      continue;
    }

    const wrapper = document.createElement("span");
    wrapper.className = "blank-wrap";

    const visible = document.createElement("span");
    visible.className = "visible";
    visible.textContent = part.visible;

    const input = document.createElement("input");
    input.className = "blank-input";
    input.type = "text";
    input.dataset.blankId = String(part.id);
    input.maxLength = part.hiddenLength;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.style.width = `${Math.max(44, part.hiddenLength * 14)}px`;

    const hint = document.createElement("span");
    hint.className = "blank-hint";
    hint.textContent = `(${part.hiddenLength})`;

    wrapper.appendChild(visible);
    wrapper.appendChild(input);
    wrapper.appendChild(hint);
    fragment.appendChild(wrapper);
  }

  textEl.appendChild(fragment);
  checkBtn.disabled = false;

  const firstInput = textEl.querySelector(".blank-input");
  if (firstInput) {
    firstInput.focus();
  }
}

function renderWordValidityExercise(items) {
  textEl.innerHTML = "";
  wordQuizItems = items;
  wordQuizIndex = 0;
  wordQuizAnswers = {};
  wordQuizControls.hidden = false;
  renderCurrentWordQuizItem();
}

function renderCurrentWordQuizItem() {
  if (!wordQuizItems.length) {
    textEl.innerHTML = "";
    return;
  }

  const item = wordQuizItems[wordQuizIndex];
  const row = document.createElement("div");
  row.className = "word-validity-item";

  const word = document.createElement("div");
  word.className = "word-validity-word";
  word.textContent = item.word;

  const helper = document.createElement("div");
  helper.className = "word-validity-helper";
  helper.textContent = "Ce mot existe-t-il en anglais ?";

  row.appendChild(word);
  row.appendChild(helper);

  textEl.innerHTML = "";
  textEl.appendChild(row);
  wordQuizProgress.textContent = `Mot ${wordQuizIndex + 1} / ${wordQuizItems.length}`;
  
  // Hide feedback when showing new word
  wordFeedback.hidden = true;
  wordFeedback.classList.remove("correct", "incorrect");
}

function showWordFeedback(isCorrect, expectedLabel) {
  wordFeedback.className = "word-feedback";
  wordFeedback.classList.add(isCorrect ? "correct" : "incorrect");
  feedbackText.textContent = expectedLabel;
  wordFeedback.hidden = false;
}

async function answerWordQuiz(value) {
  if (!wordQuizItems.length || wordFeedback.hidden === false) {
    return;
  }

  const currentItem = wordQuizItems[wordQuizIndex];
  wordQuizAnswers[currentItem.id] = value;

  // Convert user answer to boolean and compare with isReal
  const userBoolean = value === "true";
  const isCorrect = userBoolean === currentItem.isReal;
  
  // Expected label: Vrai if word is real, Faux if fake
  const expectedLabel = currentItem.isReal ? "Vrai" : "Faux";

  // Show feedback
  showWordFeedback(isCorrect, expectedLabel);

  // Disable buttons during feedback
  wordTrueBtn.disabled = true;
  wordFalseBtn.disabled = true;

  // Wait 1.5 seconds before moving to next word
  await new Promise((resolve) => setTimeout(resolve, 1500));

  wordTrueBtn.disabled = false;
  wordFalseBtn.disabled = false;

  if (wordQuizIndex < wordQuizItems.length - 1) {
    wordQuizIndex += 1;
    renderCurrentWordQuizItem();
    return;
  }

  await finishWordQuiz();
}

async function fetchRealWordTranslations(words) {
  if (!words.length) {
    return {};
  }

  try {
    const response = await fetch("/api/translate-words", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey: apiKeyInput.value.trim(),
        model: modelInput.value.trim(),
        words
      })
    });

    const payload = await response.json();
    if (!response.ok) {
      return {};
    }

    return payload.translations || {};
  } catch {
    return {};
  }
}

async function finishWordQuiz() {
  wordTrueBtn.disabled = true;
  wordFalseBtn.disabled = true;
  setStatus("Correction...");

  try {
    const response = await fetch("/api/check-exercise", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: currentSessionId,
        answerKey: currentAnswerKey,
        answers: wordQuizAnswers
      })
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "Unknown correction error");
    }

    const realWords = payload.details
      .filter((detail) => detail.expectedValue === "true")
      .map((detail) => detail.word);

    const translations = await fetchRealWordTranslations(realWords);
    const recapHtml = payload.details.map((detail) => {
      const userLabel = detail.userValue === "true" ? "Vrai" : detail.userValue === "false" ? "Faux" : "-";
      const markClass = detail.correct ? "ok" : "ko";
      const markText = detail.correct ? "OK" : "KO";
      const translation = detail.expectedValue === "true" ? (translations[detail.word] || "") : "";

      return `
        <div class="word-recap-item">
          <span>${escapeHtml(detail.word)}</span>
          <span>${escapeHtml(userLabel)}</span>
          <span>${escapeHtml(detail.expectedLabel)}</span>
          <span class="${markClass}">${markText}${translation ? ` - ${escapeHtml(translation)}` : ""}</span>
        </div>
      `;
    }).join("");

    wordQuizControls.hidden = true;
    resultBox.hidden = false;
    resultBox.innerHTML = `
      <h3 class="result-title">Score: ${payload.score}%</h3>
      <p class="result-line">${payload.correct} / ${payload.total} bonnes reponses.</p>
      <div class="word-recap-list">${recapHtml}</div>
    `;

    setStatus("Recap termine");
  } catch (error) {
    showError(error.message || "Unknown error");
    setStatus("Erreur");
  } finally {
    wordTrueBtn.disabled = false;
    wordFalseBtn.disabled = false;
  }
}

function collectAnswers() {
  const answers = {};

  if (currentExerciseType === "word-validity") {
    const selects = textEl.querySelectorAll(".tf-select");
    selects.forEach((select) => {
      answers[select.dataset.wordId] = select.value;
    });
    return answers;
  }

  const inputs = textEl.querySelectorAll(".blank-input");
  inputs.forEach((input) => {
    answers[input.dataset.blankId] = input.value.trim();
  });
  return answers;
}

function paintCorrection(details) {
  if (currentExerciseType === "word-validity") {
    const selects = textEl.querySelectorAll(".tf-select");
    const detailsById = new Map(details.map((item) => [String(item.id), item]));

    selects.forEach((select) => {
      const detail = detailsById.get(select.dataset.wordId);
      if (!detail) {
        return;
      }

      select.classList.remove("correct", "wrong");
      select.classList.add(detail.correct ? "correct" : "wrong");
      select.title = detail.correct
        ? "Correct"
        : `Expected: ${detail.expectedLabel}`;
    });
    return;
  }

  const inputs = textEl.querySelectorAll(".blank-input");
  const detailsById = new Map(details.map((item) => [String(item.id), item]));

  inputs.forEach((input) => {
    const detail = detailsById.get(input.dataset.blankId);
    if (!detail) {
      return;
    }

    input.classList.remove("correct", "wrong");
    input.classList.add(detail.correct ? "correct" : "wrong");
    input.title = detail.correct
      ? "Correct"
      : `Expected: ${detail.expectedMissing} | Full word: ${detail.fullWord}`;
  });
}

function revealCorrectAnswers(details) {
  if (currentExerciseType === "word-validity") {
    const selects = textEl.querySelectorAll(".tf-select");
    const detailsById = new Map(details.map((item) => [String(item.id), item]));

    selects.forEach((select) => {
      const detail = detailsById.get(select.dataset.wordId);
      if (!detail) {
        return;
      }

      select.value = detail.expectedValue;
      select.classList.remove("wrong", "correct");
      select.classList.add("correct");
      select.title = `Correct answer: ${detail.expectedLabel}`;
    });
    return;
  }

  const inputs = textEl.querySelectorAll(".blank-input");
  const detailsById = new Map(details.map((item) => [String(item.id), item]));

  inputs.forEach((input) => {
    const detail = detailsById.get(input.dataset.blankId);
    if (!detail) {
      return;
    }

    input.value = detail.expectedMissing;
    input.classList.remove("wrong", "correct");
    input.classList.add("correct");
    input.title = `Correct answer: ${detail.expectedMissing}`;
  });
}

async function requestTranslation({ showBox }) {
  const requestId = ++translationRequestId;
  const apiKey = apiKeyInput.value.trim();
  const model = modelInput.value.trim();

  isTranslationLoading = true;
  translateBtn.disabled = true;
  translateBtn.textContent = "Traduction (chargement...)";
  if (showBox) {
    setStatus("Traduction...");
  }

  try {
    const response = await fetch("/api/translate-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey, model, text: currentSourceText })
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "Unknown translation error");
    }

    if (requestId !== translationRequestId) {
      return;
    }

    currentTranslation = payload.translation || "";

    if (showBox) {
      translationBox.hidden = false;
      translationBox.innerHTML = `
        <h3 class="translation-title">Traduction francaise</h3>
        <p class="translation-text">${escapeHtml(currentTranslation)}</p>
      `;
      setStatus("Traduit");
    }
  } catch (error) {
    if (showBox) {
      showError(error.message || "Unknown error");
      setStatus("Erreur");
    }
  } finally {
    if (requestId === translationRequestId) {
      isTranslationLoading = false;
      translateBtn.disabled = !currentSourceText;
      translateBtn.textContent = currentTranslation ? "Traduction prete" : "Traduction";
    }
  }
}

async function translateText() {
  if (!currentSourceText) {
    showError("Aucun texte a traduire. Genere un exercice d'abord.");
    return;
  }

  if (currentTranslation) {
    translationBox.hidden = false;
    translationBox.innerHTML = `
      <h3 class="translation-title">Traduction francaise</h3>
      <p class="translation-text">${escapeHtml(currentTranslation)}</p>
    `;
    setStatus("Traduit");
    return;
  }

  if (isTranslationLoading) {
    setStatus("Traduction en cours...");
    return;
  }

  await requestTranslation({ showBox: true });
}

async function generateExercise() {
  const exerciseType = exerciseTypeSelect.value;
  const params = getGenerationParams();

  localStorage.setItem(STORAGE_KEY, params.apiKey);
  localStorage.setItem(DIFFICULTY_STORAGE_KEY, String(params.difficulty));
  localStorage.setItem(EXERCISE_TYPE_STORAGE_KEY, exerciseType);

  generateBtn.disabled = true;
  resetExerciseArea();
  setStatus("Generation...");
  titleEl.textContent = "Generation de l'exercice en cours";
  instructionsEl.textContent = "Patiente 3 a 10 secondes selon le modele.";

  try {
    const key = buildPrefetchKey(exerciseType, params);
    const prefetched = prefetchedExercises.get(key);
    let payload;
    let fromPrefetch = false;

    if (prefetched) {
      payload = prefetched;
      prefetchedExercises.delete(key);
      fromPrefetch = true;
      refreshPrefetchIndicators();
    } else {
      payload = await requestGenerateExercise(params, exerciseType);
    }

    applyGeneratedPayload(payload, fromPrefetch);

    // Keep one next exercise ready for each available exercise type.
    prefetchAllExerciseTypes(params);
  } catch (error) {
    titleEl.textContent = "Erreur de generation";
    instructionsEl.textContent = "Verifie ta cle API et le modele, puis reessaie.";
    showError(error.message || "Unknown error");
    setStatus("Erreur");
  } finally {
    generateBtn.disabled = false;
  }
}

async function checkExercise() {
  if (currentExerciseType === "word-validity") {
    return;
  }

  if (lastCorrectionDetails) {
    revealCorrectAnswers(lastCorrectionDetails);
    resultBox.hidden = false;
    resultBox.innerHTML = `
      <h3 class="result-title">Reponses affichees</h3>
      <p class="result-line">Les mots manquants ont ete remplis automatiquement.</p>
    `;
    checkBtn.textContent = "Corriger";
    lastCorrectionDetails = null;
    setStatus("Reponses affichees");
    return;
  }

  if (!currentSessionId && !currentAnswerKey) {
    showError("No active exercise. Generate one first.");
    return;
  }

  checkBtn.disabled = true;
  setStatus("Correction...");

  try {
    const response = await fetch("/api/check-exercise", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: currentSessionId,
        answerKey: currentAnswerKey,
        answers: collectAnswers()
      })
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || "Unknown correction error");
    }

    paintCorrection(payload.details);
    lastCorrectionDetails = payload.details;
    checkBtn.textContent = "Afficher les bonnes reponses";
    resultBox.hidden = false;
    resultBox.innerHTML = `
      <h3 class="result-title">Score: ${payload.score}%</h3>
      <p class="result-line">${payload.correct} / ${payload.total} bonnes reponses.</p>
      <p class="result-line">Clique encore sur Corriger pour remplir automatiquement les bonnes reponses.</p>
    `;

    setStatus("Corrige");
  } catch (error) {
    showError(error.message || "Unknown error");
    setStatus("Erreur");
  } finally {
    checkBtn.disabled = false;
  }
}

function init() {
  const savedApiKey = localStorage.getItem(STORAGE_KEY);
  const savedDifficulty = Number(localStorage.getItem(DIFFICULTY_STORAGE_KEY) || 3);
  const savedExerciseType = localStorage.getItem(EXERCISE_TYPE_STORAGE_KEY) || "cloze";
  if (savedApiKey) {
    apiKeyInput.value = savedApiKey;
  }

  if (["cloze", "sentence", "word-validity"].includes(savedExerciseType)) {
    exerciseTypeSelect.value = savedExerciseType;
  }

  if (savedDifficulty >= 1 && savedDifficulty <= 5) {
    difficultyInput.value = String(savedDifficulty);
  }

  updateDifficultyLabel();
  refreshPrefetchIndicators();

  generateBtn.addEventListener("click", generateExercise);
  checkBtn.addEventListener("click", checkExercise);
  translateBtn.addEventListener("click", translateText);
  wordTrueBtn.addEventListener("click", () => answerWordQuiz("true"));
  wordFalseBtn.addEventListener("click", () => answerWordQuiz("false"));
  difficultyInput.addEventListener("input", updateDifficultyLabel);
  exerciseTypeSelect.addEventListener("change", refreshPrefetchIndicators);
  difficultyInput.addEventListener("change", schedulePrefetchForCurrentSettings);
  modelInput.addEventListener("change", schedulePrefetchForCurrentSettings);
  topicInput.addEventListener("change", schedulePrefetchForCurrentSettings);

  // Preload one exercise per type on app startup.
  prefetchAllExerciseTypes(getGenerationParams());
}

init();
