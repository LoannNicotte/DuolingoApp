/* ===== TAB AND SETTINGS MANAGEMENT (CORRECTED) ===== */

function initTabsWhenReady() {
  if (document.readyState !== 'loading') {
    setupTabs();
  } else {
    document.addEventListener('DOMContentLoaded', setupTabs);
  }
}

function setupTabs() {
  console.log("Setting up tabs...");
  
  // Get all elements
  const tabButtons = document.querySelectorAll(".tab-btn");
  const exerciseTab = document.getElementById("exercise-tab");
  const settingsTab = document.getElementById("settings-tab");

  if (!tabButtons.length || !exerciseTab || !settingsTab) {
    console.error("Tab elements not found");
    return;
  }

  const promptTabButtons = document.querySelectorAll(".prompt-tab-btn");
  const promptEditors = document.querySelectorAll(".prompt-editor");

  const clozeSysEl = document.getElementById("cloze-system");
  const clozUserEl = document.getElementById("cloze-user");
  const clozeTempEl = document.getElementById("cloze-temp");
  const saveClozeBtn = document.getElementById("save-cloze");
  const resetClozeBtn = document.getElementById("reset-cloze");

  const sentenceSysEl = document.getElementById("sentence-system");
  const sentenceUserEl = document.getElementById("sentence-user");
  const sentenceTempEl = document.getElementById("sentence-temp");
  const saveSentenceBtn = document.getElementById("save-sentence");
  const resetSentenceBtn = document.getElementById("reset-sentence");

  const wordSysEl = document.getElementById("word-system");
  const wordUserEl = document.getElementById("word-user");
  const wordTempEl = document.getElementById("word-temp");
  const saveWordBtn = document.getElementById("save-word");
  const resetWordBtn = document.getElementById("reset-word");

  const PROMPTS_STORAGE_KEY = "english_revision_custom_prompts";
  const DEFAULT_PROMPTS = {
    cloze: {
      system: "You are a creative storyteller writing authentic personal anecdotes, not generic text.",
      user: "Write one C1-level paragraph in English describing a real workplace moment.",
      temperature: 0.87
    },
    sentence: {
      system: "You are a creative storyteller.",
      user: "Write one C1-level sentence in English (12-24 words).",
      temperature: 0.8
    },
    "word-validity": {
      system: "You create English vocabulary exercises.",
      user: "Create 15 single words for a C1 vocabulary task.",
      temperature: 0.9
    }
  };

  // TAB SWITCHING
  function switchTab(tabName) {
    console.log("= Switching to:", tabName);
    
    // Hide both tabs
    exerciseTab.removeAttribute("hidden");
    settingsTab.removeAttribute("hidden");
    exerciseTab.classList.add("hidden");
    settingsTab.classList.add("hidden");
    
    // Deactivate all buttons
    tabButtons.forEach(btn => btn.classList.remove("active"));
    
    // Show selected tab
    if (tabName === "exercise") {
      exerciseTab.classList.remove("hidden");
      settingsTab.setAttribute("hidden", "");
    } else if (tabName === "settings") {
      settingsTab.classList.remove("hidden");
      exerciseTab.setAttribute("hidden", "");
      loadPromptsIntoUI();
    }
    
    // Activate selected button
    const btn = document.querySelector(`[data-tab="${tabName}"]`);
    if (btn) btn.classList.add("active");
  }

  // PROMPT STORAGE
  function loadPromptsFromStorage() {
    const stored = localStorage.getItem(PROMPTS_STORAGE_KEY);
    return stored ? JSON.parse(stored) : { ...DEFAULT_PROMPTS };
  }

  function savePromptsToStorage(prompts) {
    localStorage.setItem(PROMPTS_STORAGE_KEY, JSON.stringify(prompts));
  }

  function loadPromptsIntoUI() {
    const prompts = loadPromptsFromStorage();
    
    if (prompts.cloze) {
      if (clozeSysEl) clozeSysEl.value = prompts.cloze.system || "";
      if (clozUserEl) clozUserEl.value = prompts.cloze.user || "";
      if (clozeTempEl) clozeTempEl.value = prompts.cloze.temperature || 0.87;
    }
    if (prompts.sentence) {
      if (sentenceSysEl) sentenceSysEl.value = prompts.sentence.system || "";
      if (sentenceUserEl) sentenceUserEl.value = prompts.sentence.user || "";
      if (sentenceTempEl) sentenceTempEl.value = prompts.sentence.temperature || 0.8;
    }
    if (prompts["word-validity"]) {
      if (wordSysEl) wordSysEl.value = prompts["word-validity"].system || "";
      if (wordUserEl) wordUserEl.value = prompts["word-validity"].user || "";
      if (wordTempEl) wordTempEl.value = prompts["word-validity"].temperature || 0.9;
    }
  }

  function savePromptType(type) {
    const prompts = loadPromptsFromStorage();
    
    if (type === "cloze" && clozeSysEl && clozUserEl && clozeTempEl) {
      prompts.cloze = {
        system: clozeSysEl.value.trim(),
        user: clozUserEl.value.trim(),
        temperature: parseFloat(clozeTempEl.value)
      };
    } else if (type === "sentence" && sentenceSysEl && sentenceUserEl && sentenceTempEl) {
      prompts.sentence = {
        system: sentenceSysEl.value.trim(),
        user: sentenceUserEl.value.trim(),
        temperature: parseFloat(sentenceTempEl.value)
      };
    } else if (type === "word-validity" && wordSysEl && wordUserEl && wordTempEl) {
      prompts["word-validity"] ={
        system: wordSysEl.value.trim(),
        user: wordUserEl.value.trim(),
        temperature: parseFloat(wordTempEl.value)
      };
    }
    
    savePromptsToStorage(prompts);
    console.log(`✓ Saved prompts for: ${type}`);
  }

  function resetPromptType(type) {
    if (!confirm(`Réinitialiser "${type}"?`)) return;
    const prompts = loadPromptsFromStorage();
    prompts[type] = { ...DEFAULT_PROMPTS[type] };
    savePromptsToStorage(prompts);
    loadPromptsIntoUI();
    console.log(`✓ Reset prompts for: ${type}`);
  }

  function switchPromptTab(promptType) {
    console.log("= Switching prompt tab to:", promptType);
    promptEditors.forEach(e => e.classList.add("hidden"));
    promptTabButtons.forEach(b => b.classList.remove("active"));
    
    const editor = document.getElementById(`${promptType}-prompt`);
    if (editor) editor.classList.remove("hidden");
    
    const btn = document.querySelector(`[data-prompt-type="${promptType}"]`);
    if (btn) btn.classList.add("active");
  }

  // EVENT LISTENERS
  tabButtons.forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  promptTabButtons.forEach(btn => {
    btn.addEventListener("click", () => switchPromptTab(btn.dataset.promptType));
  });

  if (saveClozeBtn) saveClozeBtn.addEventListener("click", () => savePromptType("cloze"));
  if (resetClozeBtn) resetClozeBtn.addEventListener("click", () => resetPromptType("cloze"));
  if (saveSentenceBtn) saveSentenceBtn.addEventListener("click", () => savePromptType("sentence"));
  if (resetSentenceBtn) resetSentenceBtn.addEventListener("click", () => resetPromptType("sentence"));
  if (saveWordBtn) saveWordBtn.addEventListener("click", () => savePromptType("word-validity"));
  if (resetWordBtn) resetWordBtn.addEventListener("click", () => resetPromptType("word-validity"));

  loadPromptsIntoUI();
  console.log("✓ Tabs initialized successfully");
}

initTabsWhenReady();
