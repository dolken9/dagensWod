import { EXERCISES, TEMPLATES } from "./data.js";
import { todayKey, localWorkout, generateAI as coreGenerateAI, dailyType, hashString } from "./core.js";

const generateAI = (type, focus, wishes) => coreGenerateAI(type, focus, wishes, customExercises());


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
// Dagens pass skapas en gång per dygn av en GitHub Action (daily.json), så
// alla enheter får samma pass. Saknas den filen skapas passet i webbläsaren
// och sparas lokalt för resten av dagen.
async function fetchSharedDaily(key) {
  try {
    const res = await fetch(`daily.json?d=${key}`, { cache: "no-store" });
    if (!res.ok) return null;
    const w = await res.json();
    return w && w.date === key && Array.isArray(w.blocks) && w.blocks.length ? w : null;
  } catch {
    return null;
  }
}

async function loadDaily(force = false) {
  const key = todayKey();
  const out = $("#daily-out");
  const dateText = new Date().toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Stockholm" });
  $("#daily-date").textContent = dateText.charAt(0).toUpperCase() + dateText.slice(1);

  let w = force ? null : store.get("daily." + key, null);
  let failMsg = "";
  if (!w || (w.source === "lokal" && !force)) {
    if (!w) renderLoading(out, "Hämtar dagens pass…");
    const shared = await fetchSharedDaily(key);
    if (shared) {
      w = shared;
      store.set("daily." + key, w);
      cleanupOldDaily(key);
    }
  }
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
