// Övningar hämtade från exempelpassen. Kategorin används av den lokala generatorn
// (när AI inte svarar) för att få en bra blandning i varje block.
// Kategorier: kondition, ben, drag, tryck, kb, boll, plyo, bal (bål/core)
export const EXERCISES = [
  // Kondition / maskiner
  { name: "Cal bike/rodd", cat: "kondition", reps: "8-10 cal" },
  { name: "Cal ski", cat: "kondition", reps: "6-10 cal" },
  { name: "Assault bike/ski", cat: "kondition", reps: "8-10 cal" },
  { name: "Shuttle runs", cat: "kondition", reps: "6" },
  { name: "Hopprep", cat: "kondition", reps: "30-40" },

  // Ben
  { name: "Sandbag squats", cat: "ben", reps: "10-15" },
  { name: "Air squats", cat: "ben", reps: "15" },
  { name: "Goblet squats", cat: "ben", reps: "12" },
  { name: "Sandbag lunges", cat: "ben", reps: "12" },
  { name: "Reverse lunges (sandbag)", cat: "ben", reps: "12" },
  { name: "Alt. utfallssteg", cat: "ben", reps: "20" },
  { name: "Box step ups m. sandbag", cat: "ben", reps: "12" },

  // Hantel / skivstång
  { name: "Hantelryck", cat: "drag", reps: "12" },
  { name: "Hantel clean & press", cat: "tryck", reps: "10" },
  { name: "DB hang clean & jerk", cat: "tryck", reps: "10" },
  { name: "Thrusters (skivstång)", cat: "tryck", reps: "10" },
  { name: "Thrusters 1 hantel", cat: "tryck", reps: "10" },
  { name: "Devils press", cat: "tryck", reps: "6" },
  { name: "Skivstångsrodd", cat: "drag", reps: "10" },
  { name: "Renegade rows (1 hantel)", cat: "drag", reps: "10" },
  { name: "Body row", cat: "drag", reps: "10" },

  // Kettlebell
  { name: "KB-svingar", cat: "kb", reps: "15" },
  { name: "KB-marklyft", cat: "kb", reps: "12" },
  { name: "KB-rodd", cat: "drag", reps: "10" },
  { name: "Gorilla rows 2xKB", cat: "drag", reps: "10" },
  { name: "Biceps curls med KB", cat: "drag", reps: "12" },
  { name: "Farmers carry 2xKB", cat: "kb", reps: "4 längder" },

  // Boll / sandsäck
  { name: "Wall balls", cat: "boll", reps: "10" },
  { name: "D-ball cleans", cat: "boll", reps: "10" },
  { name: "D-ball GTOH", cat: "boll", reps: "10" },
  { name: "D-ball bearhug hold", cat: "boll", reps: "30s" },
  { name: "Sandbag cleans", cat: "boll", reps: "10" },

  // Tryck / kroppsvikt
  { name: "Armhävningar", cat: "tryck", reps: "10" },
  { name: "Armhävningar/Dips", cat: "tryck", reps: "10" },

  // Plyo / burpees
  { name: "Boxhopp/Step ups", cat: "plyo", reps: "10-20" },
  { name: "Burpee boxhopp/Step ups", cat: "plyo", reps: "5" },
  { name: "Burpees", cat: "plyo", reps: "10" },
  { name: "Burpee to plate", cat: "plyo", reps: "10" },
  { name: "Burpee to target", cat: "plyo", reps: "8" },
  { name: "Burpee broad jump", cat: "plyo", reps: "2 vändor" },
  { name: "Burpee GTOH", cat: "plyo", reps: "8" },

  // Bål
  { name: "Situps", cat: "bal", reps: "10-15" },
  { name: "V-ups/Tuck ups", cat: "bal", reps: "10" },
  { name: "Plankan", cat: "bal", reps: "40s" },
  { name: "Jägarvila", cat: "bal", reps: "40s" },
];

// Mallar. Varje block = { kind: "EMOM" | "AMRAP", minutes, count (antal övningar) }
export const TEMPLATES = {
  EMOM: {
    label: "EMOM",
    title: "EMOM 40",
    desc: "8 övningar, en per minut. 5 varv.",
    blocks: [{ kind: "EMOM", minutes: 40, count: 8 }],
    rest: "",
  },
  AMRAP: {
    label: "AMRAP",
    title: "AMRAP 8x4",
    desc: "4 block à 8 min, 3 övningar per block.",
    blocks: [1, 2, 3, 4].map(() => ({ kind: "AMRAP", minutes: 8, count: 3 })),
    rest: "3 min vila mellan blocken",
  },
  MIX: {
    label: "MIX",
    title: "MIX 9x4",
    desc: "AMRAP 9 / EMOM 9 växelvis, 3 övningar per block.",
    blocks: ["AMRAP", "EMOM", "AMRAP", "EMOM"].map((kind) => ({ kind, minutes: 9, count: 3 })),
    rest: "2 min vila mellan blocken",
  },
};

// Exempelpass som stilreferens till AI:n (förkortat urval av användarens egna pass).
export const STYLE_EXAMPLES = `Emom 40: styrka+flås
1. Sandbag squats
2. Hantelryck
3. Assault bike/rodd
4. KB-svingar
5. Wall balls
6. Armhävningar
7. Boxhopp
8. Renegade rows (1 hantel)

Emom 40: flås
1. Shuttle runs
2. KB-svingar
3. D-ball GTOH
4. V-ups/tuck ups
5. Assault bike/row
6. Devils press
7. Boxhopp
8. Armhävningar

Amrap 8x4:
Amrap 8:
1. 8-10 cal bike/rodd
2. 14 Hantelryck
3. 18 Alt. Utfallssteg
Amrap 8:
1. 10 Boxhopp/Step ups
2. 10 D-ball cleans
3. 15 Sit ups
Amrap 8:
1. 6-10 cal Ski
2. 10 Burpee to target
3. 15 KB-svingar
Amrap 8:
1. 6 Shuttle runs
2. 12 Armhävningar
3. 18 Air squats
*3 min vila mellan

Mix 9x4:
Amrap 9:
1. 8-10 cal bike/rodd
2. 10 Wall balls
3. 10-15 Situps
Emom 9:
1. Max cal ski (6-8)
2. D-ball cleans (8)
3. Armhävningar (10)
Amrap 9:
1. 10-20 Boxhopp/Box step ups
2. 12 Hantelryck
3. 8 Burpee to target
Emom 9:
1. Burpee broad jump (2 vändor)
2. Plankan (40s)
3. Alternerande Sandbag lunges (12, 6 per/ben)
*2 min vila mellan`;
