# DagensWod

Mobilanpassad sida för att generera träningspass (EMOM, AMRAP och MIX).

- **Idag** – ett automatiskt pass per dag, samma för alla enheter. Det skapas strax efter midnatt (svensk tid) av GitHub Action-workflowet, som kör `scripts/daily.mjs` och publicerar `daily.json` tillsammans med sidan. Typen roterar MIX → AMRAP → EMOM. Saknas `daily.json` skapas passet i webbläsaren och sparas där resten av dagen.
- **Generera** – välj typ, fokus (blandat/styrka/flås) och ev. önskemål, så skapar AI:n ett pass.
- **Eget pass** – välj mall, välj övningar i listorna och skriv reps. "＋ Ny övning…" längst ner i listan lägger till en egen övning som sparas lokalt.
- Alla pass kan kopieras som text, sparas under *Mina pass* eller öppnas i Eget pass för redigering.

Passen genereras via Cloudflare-workern (`js/app.js`, `WORKER_URL`). AI:n ombeds svara i samma textformat som exempelpassen ("Amrap 9:" + "1. 10 Wall balls"), vilket tolkas av `parseTextWorkout`. Om workern inte svarar skapas ett slumpat pass från övningsbanken i `js/data.js` i stället.

## Publicera på GitHub Pages

1. Gå till **Settings → Pages** i repot.
2. Under **Build and deployment → Source**, välj **GitHub Actions**.
3. Varje push till `main` publicerar sidan via `.github/workflows/pages.yml`. Adressen blir `https://dolken9.github.io/dagensWod/`.

Workern måste svara med CORS-headern `Access-Control-Allow-Origin` (t.ex. `https://dolken9.github.io`) och hantera `OPTIONS`-anrop, annars blockerar webbläsaren anropet.

## Köra lokalt

Ingen byggsteg behövs. Starta en enkel server i mappen, t.ex. `python3 -m http.server`, och öppna http://localhost:8000.

## Ändra övningar och mallar

Allt finns i `js/data.js`: övningslistan (med kategori och förslag på reps), mallarna och exempelpassen som skickas till AI:n som stilreferens.
