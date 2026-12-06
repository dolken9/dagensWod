import { EXERCISES, TEMPLATES, STYLE_EXAMPLES } from "./data.js";

const WORKER_URL = "https://rapid-night-d7d6.gabriel-dolk.workers.dev";
const AI_TIMEOUT_MS = 60000;

/* ---------- Lagring ---------- */
const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem("dw." + key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem("dw." + key, JSON.stringify(value));
    } catch {
      /* fullt eller blockerat – ignorera */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem("dw." + key);
    } catch {}
  },
};

/* ---------- Hjälpfunktioner ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k in node && typeof v !== "string") node[k] = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
};

const todayKey = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function hashString(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- Övningar ---------- */
const customExercises = () => store.get("customExercises", []);
function addCustomExercise(name) {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return null;
  const all = allExerciseNames();
  const existing = all.find((n) => n.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  store.set("customExercises", [...customExercises(), clean]);
  return clean;
}
const allExerciseNames = () => [...EXERCISES.map((e) => e.name), ...customExercises()];

/* ---------- Lokal generator (reserv om AI inte svarar) ---------- */
function localWorkout(type, seed, focus = "blandat") {
  const rnd = seededRandom(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const tpl = TEMPLATES[type];
  const used = new Set();
  const byCat = (cat) => EXERCISES.filter((e) => e.cat === cat && !used.has(e.name));
  const take = (cat) => {
    let pool = byCat(cat);
    if (!pool.length) pool = EXERCISES.filter((e) => e.cat === cat);
    const ex = pick(pool);
    used.add(ex.name);
    return ex;
  };

  const strengthCats = ["ben", "kb", "tryck", "drag", "boll"];
  const cardioCats = ["plyo", "boll", "kb", "bal"];
  const otherCats =
    focus === "styrka" ? strengthCats : focus === "flås" ? cardioCats : [...strengthCats, "plyo", "bal"];

  let blocks;
  if (type === "EMOM") {
    // 8 övningar: en konditionsmaskin, en bål, en tryck, resten blandat
    const cats = ["kondition", "bal", "tryck", ...shuffle(otherCats).slice(0, 5)];
    const exs = shuffle(cats.map(take));
    blocks = [{ kind: "EMOM", minutes: 40, exercises: exs.map((e) => ({ name: e.name, reps: "" })) }];
  } else {
    blocks = tpl.blocks.map((b, i) => {
      const cats = [i === 0 || rnd() < 0.5 ? "kondition" : pick(otherCats), ...shuffle(otherCats).slice(0, 2)];
      const exs = cats.map(take);
      return {
        kind: b.kind,
        minutes: b.minutes,
        exercises: exs.map((e) => ({ name: e.name, reps: b.kind === "AMRAP" ? e.reps : "" })),
      };
    });
  }
  const focusLabel = focus === "blandat" ? "styrka + flås" : focus;
  return {
    title: `${tpl.title}: ${focusLabel}`,
    type,
    blocks,
    rest: tpl.rest,
    note: "",
    source: "lokal",
  };
}

/* ---------- AI ---------- */
function buildPrompt(type, focus, wishes) {
  const tpl = TEMPLATES[type];
  const structure = tpl.blocks.map((b, i) => `Block ${i + 1}: ${b.kind} ${b.minutes} min, ${b.count} övningar`).join("\n");
  const focusText = focus === "blandat" ? "styrka + flås" : focus;
  return `Du är en erfaren gruppträningscoach på ett funktionellt gym. Skapa ETT nytt träningspass av typen ${tpl.title} med fokus "${focusText}".

Struktur som MÅSTE följas:
${structure}
${tpl.rest ? "Vila: " + tpl.rest : ""}

Regler:
- Skriv på svenska med samma stil och samma typ av övningsnamn som exemplen nedan.
- Använd i första hand övningar från listan: ${allExerciseNames().join(", ")}.
- Variera: blanda kondition (bike/rodd/ski/shuttle runs), ben, drag, tryck, kettlebell, boll och bål. Undvik samma övning två gånger i passet.
- I AMRAP-block anges reps (t.ex. "10", "8-10 cal", "10-20"). I EMOM-block lämnas reps tomt eller en kort anvisning (t.ex. "40s", "8").
- Pass ska vara roliga och genomförbara för en blandad grupp.
${wishes ? "- Önskemål från användaren: " + wishes : ""}

Exempel på pass (stilreferens):
${STYLE_EXAMPLES}

Svara ENDAST med passet i exakt detta textformat, utan inledning, förklaringar, markdown eller JSON:

${tpl.title}: ${focusText}

${tpl.blocks.map((b, i) => `${b.kind === "EMOM" ? "Emom" : "Amrap"} ${b.minutes}:\n${Array.from({ length: Math.min(b.count, 3) }, (_, j) => `${j + 1}. ${b.kind === "AMRAP" ? "10 " : ""}Övning`).join("\n")}${b.count > 3 ? "\n..." : ""}`).join("\n\n")}

Tips: en kort mening (valfritt)

Varje övning på egen rad som börjar med nummer och punkt. I Amrap-block står repsen först (t.ex. "1. 8-10 cal bike/rodd", "2. 12 Hantelryck"). I Emom-block bara övningens namn, ev. med reps eller tid inom parentes (t.ex. "Plankan (40s)").`;
}

async function askClaude(userMessage) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS);
  try {
    const response = await fetch(WORKER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: userMessage }] }),
      signal: ctrl.signal,
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(`Oväntat svar från servern (${response.status})`);
    }
    const apiError = data?.error?.message || (typeof data?.error === "string" ? data.error : "") || data?.message;
    if (!response.ok || data?.type === "error" || apiError) {
      console.warn("Svar från workern:", data);
      throw new Error(apiError || `HTTP ${response.status}`);
    }
    const blocks = Array.isArray(data?.content) ? data.content : [];
    const text = blocks.filter((c) => c?.type === "text" && c.text).map((c) => c.text).join("\n") || (typeof data?.text === "string" ? data.text : "");
    if (!text) {
      console.warn("Svar från workern utan text:", data);
      const why = data?.stop_reason ? `stop_reason: ${data.stop_reason}` : JSON.stringify(data).slice(0, 140);
      throw new Error(`Tomt svar från AI (${why})`);
    }
    return text;
  } catch (err) {
    if (err.name === "AbortError") throw new Error("AI:n svarade inte i tid");
    if (err instanceof TypeError) throw new Error("Kunde inte nå servern");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const REPS_RE = /^((?:max\s+)?\d+(?:\s*[-–]\s*\d+)?\+?\s*(?:cal|kcal|st|sek|s|m|min|längder|vändor|reps)?\.?)\s+(.+)$/i;
const BLOCK_RE = /^[#*\s]*(amrap|emom)\b\s*(\d+)?(?:\s*min)?[^:\n]*:?\s*\**\s*$/i;
const ITEM_RE = /^\s*(?:\d+\s*[.):]|[-*•–])\s*(.+)$/;

function splitReps(line) {
  const clean = line.replace(/\*\*/g, "").trim();
  const m = clean.match(REPS_RE);
  if (m && !/^\d+\s*x\s*\d/i.test(clean)) return { reps: m[1].trim(), name: m[2].trim() };
  return { reps: "", name: clean };
}

// Läser pass skrivna i samma stil som exemplen ("Amrap 9:" + "1. 10 Wall balls")
function parseTextWorkout(text, type) {
  const tpl = TEMPLATES[type];
  const blocks = [];
  let title = "";
  const notes = [];
  let current = null;
  for (const raw of text.replace(/```[a-z]*/gi, "").split(/\r?\n/)) {
    const line = raw.trim().replace(/^#+\s*/, "").replace(/\*\*|__/g, "").trim();
    if (!line) continue;
    const bm = line.match(BLOCK_RE);
    if (bm && !(blocks.length === 0 && !title && /x\s*\d/i.test(line))) {
      const i = blocks.length;
      const kind = bm[1].toUpperCase();
      const minutes = Number(bm[2]) || tpl.blocks[i]?.minutes || 9;
      current = { kind, minutes, exercises: [] };
      blocks.push(current);
      continue;
    }
    const im = line.match(ITEM_RE);
    if (im) {
      const item = im[1].replace(/\*+$/, "").trim();
      if (item === "..." || /^övning$/i.test(item) || /\bvila\b/i.test(item)) continue;
      // Övningar utan blockrubrik (t.ex. "Emom 40: styrka" följt direkt av listan)
      if (!current) {
        const tb = tpl.blocks[blocks.length] || tpl.blocks[0];
        current = { kind: tb.kind, minutes: tb.minutes, exercises: [] };
        blocks.push(current);
      }
      current.exercises.push(splitReps(item));
      continue;
    }
    if (!blocks.length && !title) {
      title = line.replace(/^[#*\s]+|[*\s]+$/g, "");
      continue;
    }
    const note = line.replace(/^[-*\s]+|[-*\s]+$/g, "").replace(/^(tips|not|obs)\s*:\s*/i, "");
    if (note && !/vila/i.test(note)) notes.push(note);
  }
  if (!blocks.length) throw new Error("AI-svaret gick inte att läsa");
  return {
    title: title || tpl.title,
    type,
    blocks: blocks.filter((b) => b.exercises.length),
    rest: tpl.rest,
    note: notes.join(" "),
    source: "ai",
  };
}

// Tål vanliga JSON-fel: kodstaket, avslutande kommatecken, smarta citattecken
function parseJsonWorkout(text, type) {
  let cleaned = text.replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("ingen JSON");
  cleaned = cleaned
    .slice(start, end + 1)
    .replace(/[“”]/g, '"')
    .replace(/,\s*([}\]])/g, "$1");
  const obj = JSON.parse(cleaned);
  if (!Array.isArray(obj.blocks) || !obj.blocks.length) throw new Error("AI-svaret saknade block");
  const tpl = TEMPLATES[type];
  const blocks = obj.blocks.map((b, i) => ({
    kind: String(b.kind || tpl.blocks[i]?.kind || "AMRAP").toUpperCase().includes("EMOM") ? "EMOM" : "AMRAP",
    minutes: Number(b.minutes) || tpl.blocks[i]?.minutes || 9,
    exercises: (Array.isArray(b.exercises) ? b.exercises : [])
      .map((e) => (typeof e === "string" ? splitReps(e) : { name: String(e.name || "").trim(), reps: String(e.reps ?? "").trim() }))
      .filter((e) => e.name),
  }));
  return { title: String(obj.title || tpl.title), type, blocks, rest: tpl.rest, note: typeof obj.note === "string" ? obj.note : "", source: "ai" };
}

function parseWorkout(text, type) {
  let w;
  if (/^\s*(```(json)?\s*)?\{/i.test(text)) {
    try {
      w = parseJsonWorkout(text, type);
    } catch {
      /* prova textformatet nedan */
    }
  }
  if (!w) w = parseTextWorkout(text, type);
  const total = w.blocks.reduce((n, b) => n + b.exercises.length, 0);
  if (!w.blocks.length || total < 3) throw new Error("AI-svaret var ofullständigt");
  return w;
}

async function generateAI(type, focus, wishes) {
  const prompt = buildPrompt(type, focus, wishes);
  try {
    return parseWorkout(await askClaude(prompt), type);
  } catch (err) {
    // Nätverksfel försöker vi inte igen; ett oläsbart svar får ett nytt försök
    if (!/AI-svaret/.test(err.message)) throw err;
    return parseWorkout(await askClaude(prompt), type);
  }
}

/* ---------- Rendering av pass ---------- */
function workoutToText(w) {
  const lines = [w.title, ""];
  w.blocks.forEach((b) => {
    lines.push(`${b.kind === "EMOM" ? "Emom" : "Amrap"} ${b.minutes}:`);
    b.exercises.forEach((e, i) => lines.push(`${i + 1}. ${[e.reps, e.name].filter(Boolean).join(" ")}`));
    lines.push("");
  });
  if (w.rest) lines.push(`-${w.rest}-`);
  if (w.note) lines.push(w.note);
  return lines.join("\n").trim();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Kopierat!");
  } catch {
    toast("Kunde inte kopiera");
  }
}

function renderWorkout(w, { actions = [] } = {}) {
  const sourceLabel = { ai: "AI", lokal: "Slumpat", eget: "Eget" }[w.source] || "";
  return el(
    "article",
    { class: "workout" },
    el(
      "header",
      { class: "workout-head" },
      el("div", { class: "workout-meta" }, el("span", { class: "tag tag-" + w.type.toLowerCase() }, w.type), sourceLabel && el("span", { class: "tag tag-soft" }, sourceLabel)),
      el("h2", {}, w.title)
    ),
    w.blocks.map((b, bi) =>
      el(
        "section",
        { class: "block" },
        el(
          "h3",
          {},
          el("span", { class: "block-kind" }, b.kind),
          ` ${b.minutes} min`,
          w.blocks.length > 1 ? el("span", { class: "block-no" }, `Block ${bi + 1}`) : null
        ),
        el(
          "ol",
          {},
          b.exercises.map((e) => el("li", {}, e.reps ? el("span", { class: "reps" }, e.reps) : null, el("span", {}, e.name)))
        )
      )
    ),
    w.rest ? el("p", { class: "rest" }, "⏱ " + w.rest) : null,
    w.note ? el("p", { class: "note" }, w.note) : null,
    actions.length ? el("div", { class: "actions" }, actions) : null
  );
}

function standardActions(w, extra = []) {
  return [
    el("button", { class: "btn btn-ghost", type: "button", onclick: () => copyText(workoutToText(w)) }, "Kopiera"),
    el("button", { class: "btn btn-ghost", type: "button", onclick: () => saveWorkout(w) }, "Spara"),
    el("button", { class: "btn btn-ghost", type: "button", onclick: () => editInBuilder(w) }, "Redigera"),
    ...extra,
  ];
}

function renderLoading(container, text) {
  container.replaceChildren(el("div", { class: "loading" }, el("div", { class: "spinner" }), el("p", {}, text)));
}

/* ---------- Dagens pass ---------- */
const DAILY_ORDER = ["MIX", "AMRAP", "EMOM"];
function dailyType(dateKey) {
  const days = Math.floor(Date.parse(dateKey + "T12:00:00Z") / 86400000);
  return DAILY_ORDER[days % DAILY_ORDER.length];
}

async function loadDaily(force = false) {
  const key = todayKey();
  const out = $("#daily-out");
  const dateText = new Date().toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long" });
  $("#daily-date").textContent = dateText.charAt(0).toUpperCase() + dateText.slice(1);

  let w = force ? null : store.get("daily." + key, null);
  let failMsg = "";
  if (!w) {
    const type = dailyType(key);
    renderLoading(out, "Skapar dagens pass…");
    try {
      w = await generateAI(type, "blandat", "");
    } catch (err) {
      failMsg = err.message;
      w = localWorkout(type, hashString(key), "blandat");
    }
    w.date = key;
    store.set("daily." + key, w);
    cleanupOldDaily(key);
  }

  const retry =
    w.source === "lokal"
      ? el("button", { class: "btn btn-ghost", type: "button", onclick: () => loadDaily(true) }, "Försök med AI")
      : null;
  out.replaceChildren(
    failMsg ? el("p", { class: "notice" }, `AI-passet kunde inte skapas (${failMsg}). Här är ett slumpat pass från övningsbanken.`) : "",
    renderWorkout(w, { actions: standardActions(w, retry ? [retry] : []) })
  );
}

function cleanupOldDaily(keep) {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("dw.daily.") && k !== "dw.daily." + keep)
      .forEach((k) => localStorage.removeItem(k));
  } catch {}
}

/* ---------- Generera ---------- */
let genType = "MIX";
let genFocus = "blandat";

function setupGenerator() {
  segmented($("#gen-type"), Object.keys(TEMPLATES), genType, (v) => {
    genType = v;
    $("#gen-desc").textContent = TEMPLATES[v].desc;
  });
  $("#gen-desc").textContent = TEMPLATES[genType].desc;
  segmented($("#gen-focus"), ["blandat", "styrka", "flås"], genFocus, (v) => (genFocus = v), {
    blandat: "Blandat",
    styrka: "Styrka",
    flås: "Flås",
  });

  const last = store.get("lastGenerated", null);
  if (last) showGenerated(last);

  $("#gen-btn").addEventListener("click", async () => {
    const btn = $("#gen-btn");
    const out = $("#gen-out");
    btn.disabled = true;
    renderLoading(out, `Skapar ${TEMPLATES[genType].title}…`);
    let w;
    let failMsg = "";
    try {
      w = await generateAI(genType, genFocus, $("#gen-wishes").value.trim());
    } catch (err) {
      failMsg = err.message;
      w = localWorkout(genType, (Math.random() * 2 ** 32) >>> 0, genFocus);
    }
    store.set("lastGenerated", w);
    showGenerated(w, failMsg);
    btn.disabled = false;
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function showGenerated(w, failMsg = "") {
  $("#gen-out").replaceChildren(
    failMsg ? el("p", { class: "notice" }, `AI-passet kunde inte skapas (${failMsg}). Här är ett slumpat pass från övningsbanken.`) : "",
    renderWorkout(w, { actions: standardActions(w) })
  );
}

function segmented(root, values, current, onChange, labels = {}) {
  root.replaceChildren(
    ...values.map((v) =>
      el(
        "button",
        {
          type: "button",
          class: "seg" + (v === current ? " active" : ""),
          "aria-pressed": String(v === current),
          onclick: (ev) => {
            root.querySelectorAll(".seg").forEach((b) => {
              b.classList.remove("active");
              b.setAttribute("aria-pressed", "false");
            });
            ev.currentTarget.classList.add("active");
            ev.currentTarget.setAttribute("aria-pressed", "true");
            onChange(v);
          },
        },
        labels[v] || v
      )
    )
  );
}

/* ---------- Eget pass ---------- */
let draft = null;
const NEW_OPTION = "__new__";
const CAT_LABELS = {
  kondition: "Kondition",
  ben: "Ben",
  drag: "Drag",
  tryck: "Tryck",
  kb: "Kettlebell",
  boll: "Boll & sandsäck",
  plyo: "Hopp & burpees",
  bal: "Bål",
};

function newDraft(type) {
  const tpl = TEMPLATES[type];
  return {
    title: tpl.title,
    type,
    rest: tpl.rest,
    note: "",
    source: "eget",
    blocks: tpl.blocks.map((b) => ({
      kind: b.kind,
      minutes: b.minutes,
      exercises: Array.from({ length: b.count }, () => ({ name: "", reps: "" })),
    })),
  };
}

function setupBuilder() {
  draft = store.get("draft", null) || newDraft("MIX");
  renderBuilder();
  renderSaved();
}

function persistDraft() {
  store.set("draft", draft);
}

function exerciseSelect(value, onPick) {
  const custom = customExercises();
  const select = el(
    "select",
    { class: "ex-select", "aria-label": "Övning" },
    el("option", { value: "" }, "Välj övning…"),
    Object.entries(CAT_LABELS).map(([cat, label]) =>
      el("optgroup", { label }, EXERCISES.filter((e) => e.cat === cat).map((e) => el("option", { value: e.name }, e.name)))
    ),
    custom.length ? el("optgroup", { label: "Mina övningar" }, custom.map((n) => el("option", { value: n }, n))) : null,
    el("option", { value: NEW_OPTION }, "＋ Ny övning…")
  );
  // Visa även övningar som inte finns i listan (t.ex. från AI-pass)
  if (value && !allExerciseNames().includes(value)) {
    select.insertBefore(el("option", { value }, value), select.children[1]);
  }
  select.value = value || "";
  select.addEventListener("change", () => onPick(select.value, select));
  return select;
}

function renderBuilder() {
  segmented($("#build-type"), Object.keys(TEMPLATES), draft.type, (v) => {
    const hasContent = draft.blocks.some((b) => b.exercises.some((e) => e.name || e.reps));
    if (hasContent && !confirmReset()) {
      renderBuilder();
      return;
    }
    draft = newDraft(v);
    persistDraft();
    renderBuilder();
  });

  const titleInput = $("#build-title");
  titleInput.value = draft.title;
  titleInput.oninput = () => {
    draft.title = titleInput.value;
    persistDraft();
  };

  const wrap = $("#build-blocks");
  wrap.replaceChildren(
    ...draft.blocks.map((b, bi) =>
      el(
        "section",
        { class: "build-block" },
        el(
          "div",
          { class: "build-block-head" },
          el("span", { class: "block-kind" }, b.kind),
          el("input", {
            class: "min-input",
            type: "number",
            inputmode: "numeric",
            min: "1",
            max: "90",
            value: String(b.minutes),
            "aria-label": "Minuter",
            oninput: (ev) => {
              b.minutes = Number(ev.target.value) || b.minutes;
              persistDraft();
            },
          }),
          el("span", { class: "muted" }, "min"),
          draft.blocks.length > 1 ? el("span", { class: "block-no" }, `Block ${bi + 1}`) : null
        ),
        b.exercises.map((e, ei) => exerciseRow(b, e, ei)),
        el(
          "button",
          {
            type: "button",
            class: "btn-link",
            onclick: () => {
              b.exercises.push({ name: "", reps: "" });
              persistDraft();
              renderBuilder();
            },
          },
          "＋ Lägg till rad"
        )
      )
    )
  );
}

let switchArmed = false;
function confirmReset() {
  // Enkel bekräftelse utan blockerande dialog: tryck två gånger för att byta mall
  if (switchArmed) {
    switchArmed = false;
    return true;
  }
  switchArmed = true;
  toast("Tryck igen för att byta mall (passet rensas)");
  setTimeout(() => (switchArmed = false), 3000);
  return false;
}

function exerciseRow(block, ex, index) {
  const row = el("div", { class: "ex-row" });
  const num = el("span", { class: "ex-num" }, String(index + 1));
  const reps = el("input", {
    class: "reps-input",
    type: "text",
    placeholder: "Reps",
    value: ex.reps,
    "aria-label": "Reps",
    oninput: (ev) => {
      ex.reps = ev.target.value;
      persistDraft();
    },
  });
  const remove = el(
    "button",
    {
      type: "button",
      class: "icon-btn",
      "aria-label": "Ta bort rad",
      onclick: () => {
        block.exercises.splice(index, 1);
        persistDraft();
        renderBuilder();
      },
    },
    "×"
  );

  const showSelect = () => {
    const select = exerciseSelect(ex.name, (val) => {
      if (val === NEW_OPTION) {
        showNewInput();
        return;
      }
      ex.name = val;
      persistDraft();
    });
    row.replaceChildren(num, select, reps, remove);
  };

  const showNewInput = () => {
    const input = el("input", { class: "new-ex-input", type: "text", placeholder: "Namn på ny övning", enterkeyhint: "done" });
    const commit = () => {
      const name = addCustomExercise(input.value);
      if (name) {
        ex.name = name;
        persistDraft();
        toast(`”${name}” tillagd`);
        renderBuilder();
      } else {
        showSelect();
      }
    };
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        commit();
      } else if (ev.key === "Escape") showSelect();
    });
    const ok = el("button", { type: "button", class: "btn btn-small", onclick: commit }, "Lägg till");
    row.replaceChildren(num, el("div", { class: "new-ex" }, input, ok), reps, remove);
    input.focus();
  };

  showSelect();
  return row;
}

function editInBuilder(w) {
  draft = JSON.parse(JSON.stringify({ ...w, source: "eget" }));
  delete draft.id;
  delete draft.date;
  persistDraft();
  renderBuilder();
  showView("build");
  toast("Passet är öppnat i Eget pass");
}

function saveWorkout(w) {
  const saved = store.get("saved", []);
  const copy = { ...JSON.parse(JSON.stringify(w)), id: Date.now().toString(36), savedAt: todayKey() };
  store.set("saved", [copy, ...saved].slice(0, 50));
  renderSaved();
  toast("Sparat under Mina pass");
}

function renderSaved() {
  const saved = store.get("saved", []);
  const out = $("#saved-out");
  if (!saved.length) {
    out.replaceChildren(el("p", { class: "muted empty" }, "Inga sparade pass ännu."));
    return;
  }
  out.replaceChildren(
    ...saved.map((w) =>
      el(
        "details",
        { class: "saved-item" },
        el("summary", {}, el("span", { class: "tag tag-" + w.type.toLowerCase() }, w.type), el("span", { class: "saved-title" }, w.title), el("span", { class: "muted saved-date" }, w.savedAt || "")),
        renderWorkout(w, {
          actions: [
            el("button", { class: "btn btn-ghost", type: "button", onclick: () => copyText(workoutToText(w)) }, "Kopiera"),
            el("button", { class: "btn btn-ghost", type: "button", onclick: () => editInBuilder(w) }, "Redigera"),
            el(
              "button",
              {
                class: "btn btn-ghost danger",
                type: "button",
                onclick: () => {
                  store.set("saved", store.get("saved", []).filter((s) => s.id !== w.id));
                  renderSaved();
                  toast("Borttaget");
                },
              },
              "Ta bort"
            ),
          ],
        })
      )
    )
  );
}

function setupBuilderActions() {
  $("#build-save").addEventListener("click", () => {
    const cleaned = {
      ...draft,
      title: draft.title.trim() || TEMPLATES[draft.type].title,
      blocks: draft.blocks.map((b) => ({ ...b, exercises: b.exercises.filter((e) => e.name) })),
    };
    if (!cleaned.blocks.some((b) => b.exercises.length)) {
      toast("Välj minst en övning");
      return;
    }
    saveWorkout(cleaned);
    $("#saved-out").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#build-reset").addEventListener("click", (ev) => {
    const btn = ev.currentTarget;
    if (btn.dataset.armed !== "1") {
      btn.dataset.armed = "1";
      btn.textContent = "Säker? Tryck igen";
      setTimeout(() => {
        btn.dataset.armed = "";
        btn.textContent = "Rensa";
      }, 3000);
      return;
    }
    btn.dataset.armed = "";
    btn.textContent = "Rensa";
    draft = newDraft(draft.type);
    persistDraft();
    renderBuilder();
  });
}

/* ---------- Navigering ---------- */
function showView(name) {
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== "view-" + name));
  document.querySelectorAll(".tab").forEach((t) => {
    const active = t.dataset.view === name;
    t.classList.toggle("active", active);
    t.setAttribute("aria-current", active ? "page" : "false");
  });
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  window.scrollTo({ top: 0 });
}

function init() {
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showView(t.dataset.view)));
  const start = location.hash.slice(1);
  showView(["today", "generate", "build"].includes(start) ? start : "today");
  setupGenerator();
  setupBuilder();
  setupBuilderActions();
  loadDaily();
}

init();
