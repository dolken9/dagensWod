// Skapar dagens pass en gång per dygn (svensk tid) och skriver det till daily.json.
// Körs av .github/workflows/pages.yml före publicering. Om sidan redan har ett
// pass för i dag återanvänds det, så att en publicering mitt på dagen inte byter pass.
import { writeFile } from "node:fs/promises";
import { todayKey, dailyType, generateAI, localWorkout, hashString } from "../js/core.js";

const SITE_URL = process.env.SITE_URL || "https://dolken9.github.io/dagensWod/";
const OUT = process.argv[2] || "daily.json";
const key = todayKey();

async function existing() {
  try {
    const res = await fetch(new URL("daily.json", SITE_URL), { cache: "no-store" });
    if (!res.ok) return null;
    const w = await res.json();
    return w?.date === key && w.source === "ai" ? w : null;
  } catch {
    return null;
  }
}

let w = await existing();
if (w) {
  console.log(`Återanvänder publicerat pass för ${key}: ${w.title}`);
} else {
  const type = dailyType(key);
  for (let attempt = 1; attempt <= 3 && !w; attempt++) {
    try {
      w = await generateAI(type, "blandat", "");
      console.log(`Skapade nytt ${type}-pass för ${key}: ${w.title}`);
    } catch (err) {
      console.warn(`Försök ${attempt} misslyckades: ${err.message}`);
    }
  }
  if (!w) {
    w = localWorkout(type, hashString(key), "blandat");
    console.warn("AI svarade inte, använder slumpat pass");
  }
  w.date = key;
}

await writeFile(OUT, JSON.stringify(w, null, 2) + "\n");
