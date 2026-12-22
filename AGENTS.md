# AGENTS.md: writing a good profile

A **profile** (a "tracked item" in the dashboard) tells the app which eBay listings are *exactly* the thing the owner wants, and nothing else. The same rules filter sold listings (for the average) and live listings (for deal alerts), so a bad profile gives bad averages and false alerts.

## How to build one (do these in order)

1. **Look at real listings first.** Run `node scripts/check-profile.mjs profiles/<name>.json` to see what eBay returns right now for the query. For sold listings, open `https://www.ebay.co.uk/sch/i.html?_nkw=<query>&LH_Sold=1&LH_Complete=1&_ipg=240&_sop=13` in Chrome and copy `£price | title` lines into a text file, then run the checker with `--sold file.txt`. Note every kind of junk you see: other products, accessories, parts, other versions, bundles.
2. **Write `profiles/<name>.json`** (fields below). Start strict. A missed listing costs little; a wrong one corrupts the average.
3. **Run the checker until it is right.** Every `DROP` line shows the reason. Fix the rules, not the data.
4. **Add a test** in `test/profiles.test.js` with real titles: some that must be kept, and the junk that must be dropped. Run `npm test`.
5. **Push it yourself, no importing:** `node scripts/push-profile.mjs profiles/<name>.json`. It goes to the Worker inbox. The extension checks the inbox every minute (Chrome must be open; otherwise it picks it up at the next start), saves the profile, shows it in the dashboard and syncs it back to the Worker. Pushing a profile with an existing name updates it and keeps the owner's include/exclude choices. This needs the owner to have saved the Worker address and token once under **Deal alerts…**.
6. **Confirm it landed:** after about a minute, `curl -s -H "authorization: Bearer $SYNC_TOKEN" $WORKER_URL/inbox` should list nothing (it was taken), and `/profiles` should list it. To collect sold prices the owner still opens the sold search from the dashboard, because eBay sold pages can only be read in their browser.
7. **Make sure it shows in the extension.** The job is not done until the profile is in the owner's dashboard. Check `/profiles` again 3–5 minutes after it was taken: another copy of the extension can sync its own list over the Worker's and drop the new profile. If it has gone, push it again and repeat this check. Then ask the owner to reload the dashboard tab and confirm they can see the profile by name.

## Fields

| Field | Meaning |
|---|---|
| `name` | Shown in the dashboard and alerts. Unique. |
| `group` | Optional. The dashboard group, with `/` for subgroups: `Phones/Gaming`. Use a group the owner already has, spelled the same (`/profiles` shows them). Used only while the item has never been put in a group: a push never moves one the owner placed. |
| `query` | The eBay search words. Keep them simple and spelled correctly (a typo makes eBay return unrelated "fewer words" results). |
| `categoryId` | eBay category number. Very effective: it removes whole classes of junk. Mobile phones are `9355`. Find one by looking at a listing's category in the Browse API (`categories[].categoryId`). |
| `exactCodes` | Model codes that must appear on their own, e.g. `HAC-001`. Rejects glued versions (`HAC-001A`, `HAC-001-01`). Use for products with revision codes. |
| `requireAll` | Every word or phrase here must be in the title (AND). Use the brand or product name. |
| `requireAny` | At least one must be in the title (OR). Use for spelling variants and alternative names: `kompakt, kompact, kompackt`. Separate lists with `;` and every list must match (AND of ORs): `8 gen 2, 8 gen 3; 16gb, 24gb`. Phrases also match with `+` between words (`SD8+Gen3`). |

| `exclude` | Any word or phrase here rejects the title. Whole words only: `case` does not hit `showcase`. |
| `conditions` | Any of `new`, `used`, `refurbished`, `parts`, `unknown`. Leave out `parts` unless wanted. |
| `minPrice` / `maxPrice` | Strings in £. A floor removes accessories and £1 junk; a ceiling removes bundles. Check against real prices first. |
| `includePostage` | Add postage to the price. Deal alerts always include it. |
| `excludeBestOffer` | Drop sold listings marked "best offer accepted" (the real price is unknown). |
| `dealPrice` | The alert price in £. **Owner only**: they type it in the box at the top of the profile, which also turns alerts on. Leave it 0 in profiles you write; an update you push never changes an existing profile's alert price or switch. |

## What makes a profile good

- **Name the product, then exclude its neighbours.** Other models in the same family (`pure`, `lite`, `pro`), accessories (`case`, `cover`, `charger`, `strap`, `protector`), faulty or part sale wording (`faulty`, `spares`, `for parts`, `not working`, `locked`), and wrong-meaning words (the same brand word used for another product, such as car `springs`).
- **Use `requireAll` for the one word that proves it is the right product** (the brand), and `requireAny` for the words that may be misspelt.
- **Do not over-exclude.** Every excluded word must come from junk you actually saw or a clear risk. Never exclude a word that real listings of the product use (for example `boxed` or `unlocked`).
- **Set a price floor** about half the lowest real price, and a ceiling about double the highest.
- **Prove it.** The profile is done only when the checker keeps every real item and drops every junk title, and `npm test` passes.

## Reference

- Matching logic: `lib/match.js` (`autoMatch`). Groups: `lib/groups.js`. Parsing sold pages: `lib/parse.js`. Hourly deal Worker: `worker/`.
- Worked example: `profiles/mudita-kompakt.json` with `test/profiles.test.js`.
- eBay API keys are in `~/.config/ebay-sold-tracker/credentials.env`. Never copy them into the repo, a commit or chat.
- Deal alerts are Buy It Now at or under the limit, auctions at or under it that end within the owner's chosen minutes, and a separate "Offer" alert for Best Offer listings priced above the limit but at or under the average.
