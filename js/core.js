// Logik utan DOM: delas av sidan (js/app.js) och av den dagliga
// GitHub Action-körningen (scripts/daily.mjs).
import { EXERCISES, TEMPLATES, STYLE_EXAMPLES } from "./data.js";

export const WORKER_URL = "https://rapid-night-d7d6.gabriel-dolk.workers.dev";
export const AI_TIMEOUT_MS = 60000;
// Datum i svensk tid (YYYY-MM-DD), samma på alla enheter och i GitHub Action
export const todayKey = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export function hashString(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Lokal generator (reserv om AI inte svarar) ---------- */
export function localWorkout(type, seed, focus = "blandat") {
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
export function buildPrompt(type, focus, wishes, extraNames = []) {
  const tpl = TEMPLATES[type];
  const structure = tpl.blocks.map((b, i) => `Block ${i + 1}: ${b.kind} ${b.minutes} min, ${b.count} övningar`).join("\n");
  const focusText = focus === "blandat" ? "styrka + flås" : focus;
  return `Du är en erfaren gruppträningscoach på ett funktionellt gym. Skapa ETT nytt träningspass av typen ${tpl.title} med fokus "${focusText}".

Struktur som MÅSTE följas:
${structure}
${tpl.rest ? "Vila: " + tpl.rest : ""}

Regler:
- Skriv på svenska med samma stil och samma typ av övningsnamn som exemplen nedan.
- Använd i första hand övningar från listan: ${[...EXERCISES.map((e) => e.name), ...extraNames].join(", ")}.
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

export async function askClaude(userMessage) {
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

export function parseWorkout(text, type) {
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

export async function generateAI(type, focus, wishes, extraNames = []) {
  const prompt = buildPrompt(type, focus, wishes, extraNames);
  try {
    return parseWorkout(await askClaude(prompt), type);
  } catch (err) {
    // Nätverksfel försöker vi inte igen; ett oläsbart svar får ett nytt försök
    if (!/AI-svaret/.test(err.message)) throw err;
    return parseWorkout(await askClaude(prompt), type);
  }
}

export const DAILY_ORDER = ["MIX", "AMRAP", "EMOM"];
export function dailyType(dateKey) {
  const days = Math.floor(Date.parse(dateKey + "T12:00:00Z") / 86400000);
  return DAILY_ORDER[days % DAILY_ORDER.length];
}

