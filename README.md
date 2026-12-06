# DagensWod

Mobilanpassad sida för att generera träningspass (EMOM, AMRAP och MIX).

- **Idag** – ett automatiskt pass per dag, samma för alla enheter. Det skapas strax efter midnatt (svensk tid) av GitHub Action-workflowet, som kör `scripts/daily.mjs` och publicerar `daily.json` tillsammans med sidan. Typen roterar MIX → AMRAP → EMOM. Saknas `daily.json` skapas passet i webbläsaren och sparas där resten av dagen.
- **Generera** – välj typ, fokus (blandat/styrka/flås) och ev. önskemål, så skapar AI:n ett pass.
- **Eget pass** – välj mall, välj övningar i listorna och skriv reps. "＋ Ny övning…" längst ner i listan lägger till en egen övning som sparas lokalt.
- Alla pass kan kopieras som text, sparas under *Mina pass* eller öppnas i Eget pass för redigering.

https://dolken9.github.io/dagensWod/

## Köra lokalt

Ingen byggsteg behövs. Starta en enkel server i mappen, t.ex. `python3 -m http.server`, och öppna http://localhost:8000.

## Ändra övningar och mallar

Allt finns i `js/data.js`: övningslistan (med kategori och förslag på reps), mallarna och exempelpassen som skickas till AI:n som stilreferens.
