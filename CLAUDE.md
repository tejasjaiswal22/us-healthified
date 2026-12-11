# Us, Healthified — working spec (condensed)
No-signup PWA for a couple: food, steps, water, weight. Priorities: correct nutrition numbers > habit-forming UI > minimal code > minimal tokens.

## Stack rules
- Plain HTML/CSS/vanilla JS ES modules. No framework, bundler or runtime npm deps.
- Files: index.html, css/style.css, js/{app,store,sync,nutrition,foods,ui}.js, data/foods.json, manifest.webmanifest, sw.js, icons/, supabase/schema.sql, config.example.js, test/nutrition.test.mjs, README.md.
- Targeted edits only; no unlisted features; assumptions go in README.
- Design tokens fixed: bg #FBF6F1 / dark #171413, coral #E2563B, teal #2F8F83, radius 20px, system font, 8px grid.

## Nutrition (non-negotiable)
- foods.json per 100 g + household portions; fields kcal, protein, carbs, fat, fibre, sugar, micros (iron, calcium, b12, vitC, vitD, sodium, potassium) null when unknown.
- data/indb.json: 1,014 Indian recipes from INDB (IFCT-based, peer-reviewed), generated from the INDB repo's INDB.xlsx; searched first.
- Every food: source IFCT2017|INDB|USDA|OFF|user, verified (false if recalled from memory → "≈ check" badge). Never invent: use null.
- null → "n/a", excluded from totals, day marked "incomplete data". Never show null as 0.
- Flag kcal vs 4/4/9 mismatch > 15%.
- Mifflin-St Jeor × activity (1.2/1.375/1.55/1.725); lose −500 (capped at 1% bw/week), gain +300; floor 1200 F / 1500 M; protein 1.6 g/kg (lose/gain), 1.2 (maintain). Micros % only with ICMR-NIN RDAs we're sure of.
- Live search USDA FDC + Open Food Facts; silent fallback to bundled.

## Data / sync
- localStorage doc {profiles{}, entries{}}; every record has id, updatedAt, deleted.
- Day-totals use deterministic ids `steps|water|weight:pid:date`.
- Sync = get_space → merge newest updatedAt per id → save_space. On open, focus, 60 s, online.

## Phases
- [x] 1. Local core: foods, logging, targets, Today. Verify `node test/nutrition.test.mjs`.
- [x] 2. Pairing + sync. Verify two profiles share a code; offline edits merge.
- [x] 3. Together tab, habits, PWA, polish. Verify manifest, SW registers, offline load; deploy steps.
