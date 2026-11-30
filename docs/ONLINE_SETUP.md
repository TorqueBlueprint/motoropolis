# Motoropolis Online — setup (owner steps)

Motoropolis Online lives at `/online/` (built by `tools/build_online.py` from the main page plus `src/online/`).
The back end is the Supabase test project **motoropolis-dev** (ref `bxjitnmvmjbampgyrsxf`, region eu-west-1).
The database, security rules and the `link-youtube` edge function are already deployed. The only thing missing
is **Google sign-in**, which only the owner can set up. You can try the two-step panel with fake data (no network) at
`…/online/index.html?mock=1` (add `&mockstate=unlinked`, `expired` or `linked` to start further along).

**How sign-in works now (Google Identity Services, no redirect):** everything runs on our own origin, so every Google
screen says **torqueblueprint.com**, never `…supabase.co`.

1. **Sign in with Google** — the official Google button (GIS) gives the page an ID token (with a nonce); the page hands it to
   Supabase with `signInWithIdToken`. Scopes: only `openid email profile`.
2. **Link my YouTube channel** — a separate click opens Google's popup asking for `youtube.readonly`; the short-lived access
   token goes straight to the `link-youtube` edge function, which reads the channel once. The token is never stored.
   Shown when the profile has no channel title (new account, or cleared by the 30-day rule); linked players get a small
   **Refresh channel** link.

The public client id is the constant `GOOGLE_CLIENT_ID` at the top of `src/online/online.js` (set to the owner's web client
`71010951887-…apps.googleusercontent.com`). If it is set back to `'GOOGLE_CLIENT_ID_HERE'` the button says sign-in is not open.
No secret goes into the repo.

---

## 1. Google Cloud: project and YouTube API

1. Open <https://console.cloud.google.com/> and sign in with the Google account that should own the app.
2. Top bar → project picker → **New project**. Name: `Motoropolis Online` → **Create**, then select it.
3. Left menu → **APIs & Services → Library**. Search **YouTube Data API v3** → open it → **Enable**.

## 2. OAuth consent screen (Testing mode)

1. **APIs & Services → OAuth consent screen** (on newer consoles: **Google Auth Platform → Branding / Audience / Data access**).
2. User type: **External** → **Create**.
3. App information: App name `Motoropolis Online`, user support email = your email, developer contact = your email. Save.
4. **Scopes / Data access → Add or remove scopes**. Tick `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`, and
   type/paste `https://www.googleapis.com/auth/youtube.readonly` in "Manually add scopes" → **Add to table** → **Update** → Save.
5. **Audience / Test users → Add users**: add the Google accounts of your testers (up to **100**). Only these accounts can sign in while
   the app is in **Testing** mode. Leave the publishing status on **Testing**.

> In Testing mode Google shows an "app not verified" warning: testers click **Continue**. Sign-ins from Testing apps expire after 7 days
> (people just sign in again).

## 3. OAuth client (Web application)

1. **APIs & Services → Credentials → Create credentials → OAuth client ID** (or **Google Auth Platform → Clients → Create client**).
2. Application type: **Web application**. Name: `Motoropolis Online`.
3. **Authorized JavaScript origins** → add (exact origins, no path, no trailing slash):
   - `https://torqueblueprint.com` (production)
   - `https://www.torqueblueprint.com` (only if people can open the page on www)
   - test origins: `https://raw.githack.com` (the wip-accounts test link), `http://localhost:8000` and `http://localhost` (local tests)
4. **Authorized redirect URIs** → **none**. GIS uses popups on our own origin, so no redirect URI is needed.
   **After a successful test, delete** the old `https://bxjitnmvmjbampgyrsxf.supabase.co/auth/v1/callback` entry (Google brand
   verification rejects apps whose redirect/consent domain is `supabase.co`).
5. **Save**. Copy the **Client ID** (public; it goes into `GOOGLE_CLIENT_ID` in `src/online/online.js`). The Client Secret is not
   used by this flow.

> Origins can take a few minutes (sometimes longer) to apply. Until then the Google popup shows `Error 400: origin_mismatch`.

## 4. Supabase: switch on Google

1. Open <https://supabase.com/dashboard/project/bxjitnmvmjbampgyrsxf>.
2. **Authentication → Sign In / Providers → Google** → toggle **Enable**.
3. **Client IDs**: the web client id from step 3 (comma-separated if you ever add more). This is what Supabase checks the
   ID token's audience against. The Client Secret field can stay as it is (unused by this flow).
4. Leave **"Skip nonce check" OFF** (the page sends a nonce). **Save**.

## 5. Supabase: URL configuration

Not used by Google sign-in any more (there is no redirect back from Google). You can leave Site URL / Redirect URLs as they
are; they don't affect this flow.

## 6. Try it

1. Open the test link (as one of your test users):
   <https://raw.githack.com/TorqueBlueprint/motoropolis/wip-accounts/online/index.html>
2. **Sign in with Google** (top right or in the panel) → Google's popup (address bar `accounts.google.com/…client_id=71010951887-…`)
   → pick the account. The panel says "Signed in. Step 2: link your YouTube channel…".
3. **Link my YouTube channel** → Google's popup → pick the channel → allow "View your YouTube account".
   The panel says "Welcome to Motoropolis Online, <channel>!" and shows $0, Unemployed.
   (If the popup is blocked, allow pop-ups for the site. `origin_mismatch` = the page's origin is not in step 3.3.)
4. Apply for a junior job → **Collect today's salary** → the balance goes up and the button locks until midnight (Lisbon time).

If the channel can't be linked, the panel shows the reason (no YouTube channel on that Google account, channel already linked to
another account, YouTube access not granted).

---

## How it works (short)

| Piece | Where | What |
|---|---|---|
| Tables | `supabase/migrations/` | `profiles`, `wallets`, `ledger`, `job_catalog`, `employment`, `salary_claims`, all with RLS on. Users can only **read** their own rows; the job catalog is public. No table can be written from the browser. |
| Money | DB functions | `apply_job(code)` (tier 1 only, a free seat, unemployed), `quit_job()`, `claim_salary()` (once per Lisbon day; `salary_claims` primary key enforces it). A wallet only changes when a ledger row is inserted (trigger), the ledger is append-only and `balance >= 0` is a check, so balance = sum(ledger) always. |
| New account | DB trigger | Every new auth user gets a profile and a $0 wallet. |
| YouTube link | edge function `link-youtube` | Takes the short-lived Google access token from the browser (GIS token client popup, `youtube.readonly`), reads `channels?mine=true`, stores **sha256(channel id)** (never the raw id), channel title and picture. One channel = one account. Re-running it only refreshes title/picture. |

The publishable (anon) key in `src/online/online.js` is meant to be public: RLS decides what it can read and it can't move money.

## Advisor notes

- "Signed-in users can execute SECURITY DEFINER function" for `apply_job`, `claim_salary`, `quit_job`: intentional. These are the only way
  money and jobs change; each one checks `auth.uid()` and its own rules, and has a fixed `search_path`.
- "Leaked password protection disabled": only matters for email/password sign-in, which Motoropolis Online does not use. Turn it on in
  **Authentication → Providers → Email** (or switch Email off) if you like.
- `list_jobs()` from the first migration is retired (no one can call it); it can be dropped later.

## Clean-up of the SQL test rows

The automated tests created two fake users and two fake jobs that the tool was not allowed to delete. Run this once in
**SQL Editor** (it only removes those test rows):

```sql
delete from public.job_catalog where code in ('test.full', 'test.senior');
delete from auth.users where id in ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');
```

(The page already hides them: it only lists tier-1 jobs with at least one seat.)

## Before a public launch

Full launch pack (privacy/terms pages, account deletion, Google verification, production runbook): **`docs/ONLINE_LAUNCH.md`**.

- Google **verification** of the OAuth app is required for more than 100 users / to drop the "unverified app" warning. `youtube.readonly`
  is a sensitive scope: Google asks for a **privacy policy page** (public URL), a home page, an app logo, a short video showing the sign-in
  and how the YouTube data is used, and the authorized domain (`torqueblueprint.com`) verified in Search Console. No `supabase.co` domain appears anywhere in the flow.
- Add a privacy policy page (what is stored: channel title, picture, a hash of the channel id, game data; how to delete the account).
- Move from the dev project to a production Supabase project (run the same migrations, deploy the same function).

## Season 1 economy (branch `wip-econ`)

Migrations, in order: `20261201000100_econ_s1_catalogs.sql` (settings `econ_config`, ledger kinds, `car_catalog`,
`house_catalog`, `city_treasury`, `econ_events`), `…000101_econ_s1_cars.sql` (`player_cars`, `used_lot()`, `buy_car`,
`sell_car`, `my_cars`), `…000102_econ_s1_homes.sql` (`player_homes`, `rent_house`, `buy_house`, `leave_home`, `sell_house`,
rent collection and eviction), `…000103_econ_s1_careers.sql` (S1 salaries, Senior/Manager/CEO posts, new `claim_salary`,
daily job `econ_daily` via pg_cron at 00:10 UTC).

Rules (owner, 1 Dec 2026): every player always has a home, at least the **starter room** (10 TC per played day, no deposit,
garage for 1 car, fridge 6, shelves 10, wardrobe 10), given to new sign-ups by a trigger and backfilled for existing players.
Rent is charged only on played days (salary claim / move-in day); 14 unpaid played days = back to the starter room
(deposit kept, debt cleared) and the dealer buys back, at the normal buy-back price, the cars that no longer fit. A car
needs a garage slot at home; moving by choice to a garage that is too small is refused. Moving home in one step gives back
the old deposit, or sells the old owned home to the city (70%). Registration 3% (min 40 TC), buy-back 70% (modern cars
-15% on first resale, classics keep value), deposit 7 days. Item storage sizes go to `public.items_set_home` (wip-items)
when that function exists, at every home change and at every salary claim (so the branches can be applied in any order).

Local check (plain Postgres 16, not Supabase): load `supabase/tests/local_supabase_stub.sql`, then every migration in order
(drop the `create extension pg_cron` line of migration 0004), then `supabase/tests/econ_s1_tests.sql` with
`psql -v mode=econ` (or `econ_items` / `items_econ` when the wip-items migrations are loaded too); it prints `ALL TESTS PASSED`.
The test file inserts fake users and test money (`adjust` rows): run it only on a throw-away database, never on the test project.

After applying on the test project: open `/online/`, sign in, apply for a job, collect the salary (the message shows rent
and promotions), then open **Dealership / Garage / Home / Wallet** from the account panel. The demo
(`?mock=1&mockstate=linked`) shows the same screens with local data. Tunable numbers live in `public.econ_config`
(registration %, buy-back, deposit days, eviction days, missed days for managers, promotion days).

## Owner test fixes 1 (branch `wip-online-fix1`)

Migration `20261201000400_online_fix1_pocket_address_taxi.sql` (after the econ 0001xx and items 0002xx files):
- **Pocket 10 slots** (`items_cap`, `my_items`); the car trunk stays 6.
- **Addresses**: `player_homes.addr_kind` (`flat` / `house`) + `addr_no`, unique per kind, filled by a BEFORE trigger on
  every home change and backfilled. Flats (starter room, studio, flats, penthouse) are in the Maple Grove apartment
  blocks 4-6 (64 flats each: 4 faces x 4 doors x 4 floors; blocks 1-3 are the channel residents' flats); House and Villa
  get a Maple Grove house plot (no channel resident lives in those). The number starts from a hash of the player id and
  takes the first free one; moving between two homes of the same kind keeps the address. Pools: `econ_config`
  `addr_flat_pool` (192) and `addr_house_pool` (119); when full, numbers go past the pool and the page shares a door.
- **Taxi home** (money sink): `taxi_home(p_metres, p_x, p_z)` charges `taxi_base` 5 TC + `taxi_per_100m` 0.5 TC per started
  100 m of the route (max `taxi_max_m` 3000 m), ledger kind `taxi`, the fare goes to `city_treasury`, and the saved
  position becomes the home door.

Page (`src/online/gps.js`, hooks in `tools/build_online.py`): a "Home of <name>" sign at the player's door; walking up to it
offers **Enter my home** (the player's own home: newest car in the garage, fridge, parts). The **Go to** menu has a
**My home** row. While walking: **M** / Map button = full-screen city map (click a place or anywhere = GPS destination,
A* route on the road graph, drawn on the map, the minimap and as arrows on the ground, "You have arrived"), **Go home**
button, minimap zoom +/-. Cars are bought only inside the Dealership; at home the shortcut is **My garage** (no shop tabs).
Resident homes no longer show the player's car or the garage button, and the fridge / garage shelves / DIY parts work only
in the player's own home (the walk saves `home_visit` as the place inside a resident's home).

Local check: as above, then `supabase/tests/online_fix1_tests.sql` (prints `ALL FIX1 TESTS PASSED`; throw-away database only).
