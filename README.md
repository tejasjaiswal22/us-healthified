# Us, Healthified

A no-signup app for two people to track food, steps, water and weight together.

## Run locally
```
cp config.example.js config.js   # optional: add your USDA key
python3 -m http.server 8000      # then open http://localhost:8000
node test/nutrition.test.mjs     # nutrition tests
```
**Get a free USDA key** at https://fdc.nal.usda.gov/api-key-signup and put it in `config.js`. `DEMO_KEY` is limited to about 30 searches an hour. If a web search fails, the app quietly uses the bundled foods.

## Assumptions (change any of these)
- Standard household measures added to INDB wet dishes and drinks: 1 katori = 150 g, 1 cup = 150 ml, 1 glass = 250 ml (1 ml ≈ 1 g). The original INDB serving stays available. The app remembers the last amount you logged of each food and uses it as the next default.
- “Calories” quick add stores kcal only; protein, carbs and fat stay null (n/a), so that day is marked incomplete.
- **Indian dishes:** `data/indb.json` holds all 1,014 recipes of the Indian Nutrient Databank (INDB, Curr Dev Nutr 2024, open access; built on IFCT 2017). It is marked verified, and its sugar is left null because INDB reports free sugars, not total sugars. Fried recipes count all the frying oil as eaten.
- **Food values:** every bundled value in `data/foods.json` was recalled from memory of USDA SR Legacy, IFCT 2017 or common Indian labels. So every food is `verified:false` and shows "≈ check". Mixed home dishes (curries, sambar, idli, dosa) are left out because recipes vary too much. Use web search or a custom food for those.
- **Open Food Facts** results are crowd-sourced, so they also show "≈ check". USDA web results count as verified.
- **Fat and carb targets:** fat is 30% of calories and carbs are the rest. Fibre is 30 g per 2,000 kcal. Your spec didn't set these.
- **Weight loss cap:** 1 kg of body weight ≈ 7,700 kcal, used for the 1%/week cap.
- **Micronutrient %:** only iron, calcium, vitamin C, B12 and vitamin D (ICMR-NIN 2020). Sodium and potassium are stored but not scored.
- **Default step goal:** 6,000 (editable in Me). The steps nudge banner shows after 12:00 if no steps are logged that day.
- **Activity, goal and step goal** are set at first launch.
- **Custom foods** you enter are `source:"user"` and count as verified.
- **"Copy yesterday"** appears when today has no food. "Same as yesterday" on each empty meal repeats that meal in 1 tap.
- **The 4/4/9 flag** catches 10 bundled low-calorie vegetables and fruits, because their fibre is counted as carbs. It's shown, not hidden.
- **Steps, water and weight** are one record per person per day. If you both edit the same day's record offline, the later edit wins.
- **Local edits sync** about 3 seconds after you make them, as well as on open, on focus, every 60 s and when you come back online.
- **Round 2 (Dec 2026):** redesign in the style of the reference image, per-person colour themes (the whole app tints from it), pairing-first start, "Who’s this?" on join (stops duplicate profiles), "Merge into me" in Me for old duplicates, "Make a dish" recipe builder, and a Progress tab. The pairing code appears only in Me.
- **Start over** (Me tab) clears this phone only; logs already synced stay in the space. The service worker is network-first, so each open loads the latest deploy and the cache is only used offline.
- **Streak day:** you BOTH log food within ±10% of your calorie target, reach your step goal and drink 8 glasses. One missed day per Mon–Sun week is forgiven, and today never breaks the streak. Past days are judged against your current targets.
- **Head-to-head:** 1 point per goal per day (food on target, steps, water), counted Mon–today.
- **Weekly challenge:** rotates each week through steps, water, protein and breakfast challenges.
- **Badges:** first log, 3- and 7-day shared streak (best ever), a 10k-step day, a protein-goal day. Dots show who earned each.
- **Notifications:** each phone opts in (Today banner or Me). Sending a message calls `api/notify` (Vercel function, uses `web-push`), which looks up the partner’s push subscription in the space and sends it. Needs Vercel env vars VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, SUPABASE_URL, SUPABASE_KEY (already set). iPhone needs the app added to the Home Screen (iOS 16.4+). One subscription per person: the last phone that turned it on gets the notifications.
- **Messages:** free text up to 200 characters (no preset templates). Unread ones show on Today with a reply box; the Us tab shows the last 6 as a chat.
- **Space code:** 12 characters from a 32-character alphabet (no 0/o/1/l). Anyone with the code can read the space, so keep it private.

## Supabase setup (5 steps)
1. Go to https://supabase.com, sign in, and click **New project**. Pick any name and password, choose the region closest to you (e.g. Mumbai), then click **Create**.
2. In the left sidebar, click **SQL Editor**, then **New query**. Paste all of `supabase/schema.sql` and click **Run**.
3. Click **Project Settings** (gear), then **API Keys** / **Data API**. Copy the **Project URL** and the **anon public** key (a `sb_publishable_…` key also works).
4. Run `cp config.example.js config.js` and paste the URL and key (plus your USDA key) into `config.js`.
5. Deploy (below), open the link on both phones, then tap **Create our space** on one and **Join with code** on the other.

Free-tier Supabase projects pause after about a week with no activity. Daily use keeps it awake, or you can resume it from the dashboard.

## Deploy free (Vercel)
```
cd us-healthified
npx vercel@latest login      # one-time; opens the browser
npx vercel@latest --prod     # accept the defaults; no build command, output dir "."
```
It prints `https://<name>.vercel.app`. Open that one link on both phones and add it to the Home Screen.
**No terminal?** Drag the `us-healthified` folder onto https://app.netlify.com/drop to get an HTTPS link the same way.
After changing any file, bump `VERSION` in `sw.js` so phones pick up the update. They get it on the second open.
