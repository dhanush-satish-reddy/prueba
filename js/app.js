// =====================================================
// Prueba · app logic
// Everything lives in memory (the "state" object below).
// Nothing is written to cookies, localStorage or any server.
// =====================================================

(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const t = (key, vars) => I18N.t(key, vars);

  const MAX_MESSAGES = 40;      // must match the Worker's limit
  const MIN_USER_TURNS = 2;     // needed before a debrief
  const SCORE_KEYS = ["clarity", "confidence", "professionalism", "argumentation", "goal_reached"];

  // Add ?preview to the address to see languages that are not launched yet.
  const PREVIEW = new URLSearchParams(location.search).has("preview");

  const state = {
    data: null,
    languages: [],
    scenario: null,
    role: null,
    personality: null,
    difficulty: 3,
    language: "en",       // locked when a conversation starts
    messages: [],         // [{ role: "user" | "assistant", content }]
    busy: false,
    screen: "setup",
  };

  // ---------------------------------------------------
  // Start-up
  // ---------------------------------------------------
  async function init() {
    const [data, languages] = await Promise.all([
      fetchJSON("data/scenarios.json"),
      fetchJSON("data/languages.json"),
    ]);
    state.data = data;
    state.personality = data.defaults.personality;
    state.difficulty = data.defaults.difficulty;
    state.languages = languages.filter((l) => l.launched || PREVIEW);

    const browserLang = (navigator.language || "en").slice(0, 2).toLowerCase();
    const startLang = state.languages.some((l) => l.code === browserLang) ? browserLang : "en";
    await I18N.init(startLang);

    buildLanguageSelect();
    renderSetup();
    bindEvents();
  }

  async function fetchJSON(path) {
    const res = await fetch(path, { cache: "no-cache" });
    return res.json();
  }

  function buildLanguageSelect() {
    const select = $("lang-select");
    select.innerHTML = "";
    state.languages.forEach((l) => {
      const opt = document.createElement("option");
      opt.value = l.code;
      opt.textContent = l.name + (l.launched ? "" : " (preview)");
      select.appendChild(opt);
    });
    select.value = I18N.lang;
  }

  // ---------------------------------------------------
  // Screen switching
  // ---------------------------------------------------
  function showScreen(name) {
    state.screen = name;
    ["setup", "chat", "debrief"].forEach((s) => {
      $("screen-" + s).hidden = s !== name;
    });
    // The language is fixed once a conversation has started.
    $("lang-select").disabled = name !== "setup";
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------
  // Setup screen
  // ---------------------------------------------------
  function option(type, name, value, checked, title, desc) {
    const label = document.createElement("label");
    label.className = type + (checked ? " selected" : "");
    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = value;
    input.checked = checked;
    label.appendChild(input);
    const titleEl = document.createElement("span");
    titleEl.className = type === "card" ? "card-title" : "";
    titleEl.textContent = title;
    label.appendChild(titleEl);
    if (desc) {
      const d = document.createElement("span");
      d.className = "card-desc";
      d.textContent = desc;
      label.appendChild(d);
    }
    return label;
  }

  function currentScenario() {
    return state.data.scenarios.find((s) => s.id === state.scenario) || null;
  }

  function renderSetup() {
    // Scenarios
    const sList = $("scenario-list");
    sList.innerHTML = "";
    state.data.scenarios.forEach((s) => {
      sList.appendChild(
        option("card", "scenario", s.id, s.id === state.scenario,
          t("scenarios." + s.id + ".title"), t("scenarios." + s.id + ".desc"))
      );
    });

    // Roles: only the ones that fit the chosen scenario
    const sc = currentScenario();
    const roles = sc ? sc.roles : [];
    if (sc && !roles.includes(state.role)) state.role = roles[0];
    const rList = $("role-list");
    rList.innerHTML = "";
    if (!sc) {
      const p = document.createElement("p");
      p.className = "hint";
      p.textContent = t("setup.pickScenario");
      rList.appendChild(p);
    }
    roles.forEach((r) => {
      rList.appendChild(option("chip", "role", r, r === state.role, t("roles." + r)));
    });

    // Personalities
    const pList = $("personality-list");
    pList.innerHTML = "";
    state.data.personalities.forEach((p) => {
      pList.appendChild(
        option("card", "personality", p, p === state.personality,
          t("personalities." + p + ".title"), t("personalities." + p + ".desc"))
      );
    });

    // Difficulty
    $("difficulty").value = state.difficulty;
    renderDifficulty();

    // Start button
    $("start-btn").disabled = !sc;
    $("setup-hint").textContent = sc ? t("setup.ready") : t("setup.pickScenario");
  }

  function renderDifficulty() {
    const out = $("difficulty-output");
    out.innerHTML = "";
    const strong = document.createElement("strong");
    strong.textContent = t("difficulty." + state.difficulty + ".title");
    const span = document.createElement("span");
    span.textContent = t("difficulty." + state.difficulty + ".desc");
    out.appendChild(strong);
    out.appendChild(span);
  }

  // ---------------------------------------------------
  // Chat screen
  // ---------------------------------------------------
  function payload() {
    return {
      scenario: state.scenario,
      role: state.role,
      personality: state.personality,
      difficulty: state.difficulty,
      language: state.language,
      messages: state.messages,
    };
  }

  function metaLine() {
    return [
      t("roles." + state.role),
      t("personalities." + state.personality + ".title"),
      t("chat.difficultyShort", { n: state.difficulty }),
    ].join(" · ");
  }

  async function startConversation() {
    state.language = I18N.lang;
    state.messages = [];
    $("messages").innerHTML = "";
    $("chat-title").textContent = t("scenarios." + state.scenario + ".title");
    $("chat-meta").textContent = metaLine();
    $("chat-goal").textContent = t("scenarios." + state.scenario + ".goal");
    $("limit-note").hidden = true;
    $("input").value = "";
    hideChatError();
    showScreen("chat");
    await requestReply(); // the other person speaks first
  }

  function addBubble(role, text) {
    const wrap = document.createElement("div");
    wrap.className = "msg " + role;
    const name = document.createElement("div");
    name.className = "msg-name";
    name.textContent = role === "user" ? t("chat.you") : t("roles." + state.role);
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = text;
    wrap.appendChild(name);
    wrap.appendChild(bubble);
    $("messages").appendChild(wrap);
    wrap.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  function showTyping(on) {
    const existing = $("typing");
    if (existing) existing.remove();
    if (!on) return;
    const wrap = document.createElement("div");
    wrap.className = "msg assistant typing";
    wrap.id = "typing";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement("span");
      dot.className = "dot";
      bubble.appendChild(dot);
    }
    wrap.appendChild(bubble);
    $("messages").appendChild(wrap);
    wrap.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  function setBusy(on) {
    state.busy = on;
    $("send-btn").disabled = on;
    $("end-btn").disabled = on;
  }

  function errorText(code) {
    const msg = t("errors." + code);
    return msg === "errors." + code ? t("errors.generic") : msg;
  }

  function showChatError(code, canRetry) {
    $("chat-error-text").textContent = errorText(code);
    $("chat-retry").hidden = !canRetry;
    $("chat-error").hidden = false;
  }

  function hideChatError() {
    $("chat-error").hidden = true;
  }

  function atLimit() {
    return state.messages.length >= MAX_MESSAGES - 1;
  }

  function updateLimit() {
    const full = atLimit();
    $("limit-note").hidden = !full;
    $("input").disabled = full;
    if (full) $("send-btn").disabled = true;
  }

  async function requestReply() {
    setBusy(true);
    hideChatError();
    showTyping(true);
    try {
      const res = await API.chat(payload());
      state.messages.push({ role: "assistant", content: res.reply });
      addBubble("assistant", res.reply);
    } catch (err) {
      showChatError(err.code, true);
    } finally {
      showTyping(false);
      setBusy(false);
      updateLimit();
      if (!$("input").disabled) $("input").focus();
    }
  }

  async function send() {
    const input = $("input");
    const text = input.value.trim();
    if (!text || state.busy || atLimit()) return;
    // If the last AI reply failed, retry that first.
    const last = state.messages[state.messages.length - 1];
    if (last && last.role === "user") return requestReply();
    state.messages.push({ role: "user", content: text });
    addBubble("user", text);
    input.value = "";
    autoGrow();
    await requestReply();
  }

  function autoGrow() {
    const el = $("input");
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 180) + "px";
  }

  // ---------------------------------------------------
  // Debrief screen
  // ---------------------------------------------------
  function userTurns() {
    return state.messages.filter((m) => m.role === "user").length;
  }

  async function endConversation() {
    if (state.busy) return;
    if (userTurns() < MIN_USER_TURNS) {
      showChatError("too_short", false);
      return;
    }
    showScreen("debrief");
    await loadDebrief();
  }

  async function loadDebrief() {
    $("debrief-loading").hidden = false;
    $("debrief-error").hidden = true;
    $("debrief-content").hidden = true;
    try {
      const d = await API.debrief(payload());
      renderDebrief(d);
    } catch (err) {
      $("debrief-error-text").textContent = errorText(err.code);
      $("debrief-error").hidden = false;
    } finally {
      $("debrief-loading").hidden = true;
    }
  }

  function setCard(cardId, fields) {
    let any = false;
    Object.keys(fields).forEach((id) => {
      $(id).textContent = fields[id] || "";
      $(id).hidden = !fields[id];
      if (fields[id]) any = true;
    });
    $(cardId).hidden = !any;
  }

  function renderDebrief(d) {
    $("debrief-title").textContent = t("scenarios." + state.scenario + ".title");
    $("debrief-meta").textContent = metaLine();

    const values = SCORE_KEYS.map((k) => d.scores[k].score);
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    $("overall-score").textContent = (Math.round(avg * 10) / 10).toString();
    $("debrief-summary").textContent = d.summary;

    const list = $("score-list");
    list.innerHTML = "";
    SCORE_KEYS.forEach((k) => {
      const s = d.scores[k];
      const row = document.createElement("div");
      row.className = "score-row";

      const top = document.createElement("div");
      top.className = "score-top";
      const name = document.createElement("span");
      name.textContent = t("debrief.scores." + k);
      const num = document.createElement("span");
      num.textContent = s.score + "/10";
      top.appendChild(name);
      top.appendChild(num);

      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("div");
      fill.className = "bar-fill" + (s.score < 5 ? " low" : s.score < 7 ? " mid" : "");
      bar.appendChild(fill);
      requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = s.score * 10 + "%")));

      const comment = document.createElement("p");
      comment.className = "score-comment";
      comment.textContent = s.comment;

      row.appendChild(top);
      row.appendChild(bar);
      row.appendChild(comment);
      list.appendChild(row);
    });

    setCard("card-strongest", {
      "strongest-quote": d.strongest_line.quote,
      "strongest-why": d.strongest_line.why,
    });
    setCard("card-lost", {
      "lost-quote": d.lost_ground.quote,
      "lost-what": d.lost_ground.what_happened,
    });
    setCard("card-better", {
      "better-instead": d.better_phrase.instead_of,
      "better-try": d.better_phrase.try,
      "better-why": d.better_phrase.why,
    });

    renderTranscript();
    $("debrief-content").hidden = false;
  }

  function renderTranscript() {
    const box = $("transcript");
    box.innerHTML = "";
    state.messages.forEach((m) => {
      const p = document.createElement("p");
      p.className = "transcript-line";
      const who = document.createElement("strong");
      who.textContent = (m.role === "user" ? t("chat.you") : t("roles." + state.role)) + ": ";
      p.appendChild(who);
      p.appendChild(document.createTextNode(m.content));
      box.appendChild(p);
    });
  }

  function backToSetup() {
    state.messages = [];
    showScreen("setup");
    renderSetup();
  }

  // ---------------------------------------------------
  // Events
  // ---------------------------------------------------
  function bindEvents() {
    $("lang-select").addEventListener("change", async (e) => {
      await I18N.setLanguage(e.target.value);
      renderSetup();
    });

    $("setup-form").addEventListener("change", (e) => {
      const el = e.target;
      if (el.name === "scenario") state.scenario = el.value;
      if (el.name === "role") state.role = el.value;
      if (el.name === "personality") state.personality = el.value;
      if (el.id === "difficulty") {
        state.difficulty = Number(el.value);
        renderDifficulty();
        return;
      }
      renderSetup();
    });
    $("difficulty").addEventListener("input", (e) => {
      state.difficulty = Number(e.target.value);
      renderDifficulty();
    });

    $("setup-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if (state.scenario) startConversation();
    });

    $("composer").addEventListener("submit", (e) => {
      e.preventDefault();
      send();
    });
    $("input").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        send();
      }
    });
    $("input").addEventListener("input", autoGrow);

    $("chat-retry").addEventListener("click", requestReply);
    $("end-btn").addEventListener("click", endConversation);
    $("restart-btn").addEventListener("click", () => {
      if (state.messages.length === 0 || confirm(t("chat.confirmRestart"))) backToSetup();
    });

    $("debrief-retry").addEventListener("click", loadDebrief);
    $("debrief-back").addEventListener("click", () => showScreen("chat"));
    $("again-btn").addEventListener("click", startConversation);
    $("new-btn").addEventListener("click", backToSetup);

    window.addEventListener("beforeunload", (e) => {
      if (state.screen === "chat" && state.messages.length > 1) {
        e.preventDefault();
        e.returnValue = t("app.leaveWarning");
      }
    });
  }

  init().catch((err) => {
    console.error(err);
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<p style="padding:16px;background:#fbe6e3;margin:0">Prueba could not load. Please refresh the page.</p>'
    );
  });
})();
