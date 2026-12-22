# eBay Sold Price Tracker

A Chrome extension that saves eBay UK **sold** listings while you browse, keeps only the listings that are exactly the item you track, and charts every sale with the average sold price for each month.

## Install

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose this folder.
3. Pin the extension and click its icon to open the dashboard.

## Use

1. **+ Track a new item**: give it a name, eBay search words (`nintendo switch hac-001`) and the strict rules:
   - **Exact model codes**: `HAC-001` matches `HAC-001`, `HAC 001` and `hac001`, but **not** `HAC-001(-01)`, `HAC-001-01` or `HAC-001A`. A title that mentions both versions is left out.
   - **Exclude**: whole words and phrases (`lite, oled, box only, faulty…`). A starter list is filled in for you.
   - Conditions, a price range, postage and best-offer handling.
2. **Find sold listings on eBay** opens eBay with sold items, 240 per page, newest first. Each results page you open is saved automatically. Click eBay's next-page button to save more.
3. Back in the dashboard: the chart, monthly averages, and the **Left out** tab, where you can include or exclude any listing by hand. Your choice is kept when you change the rules.

### Check a whole group

Open a group and click **Find sold listings for all**. One tab goes through the sold page of each item in the group, saves it and closes at the end. **Stop** ends it early. If eBay shows a check or an error instead of results, it waits for you in that tab. Only the first page (240 listings) of each item is saved; the group says which items have more.

### Groups

**+ New group** makes a group in the sidebar; **+** on a group makes a subgroup inside it. Put items in one by dragging them, or with the **Group** list at the top of an item. **✎** renames, moves or deletes a group. Deleting a group keeps what is in it, one level up.

eBay shows only about the last **90 days** of sold listings. Check again every month or so and the history builds up here.

## How it gets data

The extension reads only eBay pages open in a tab in your own browser. It opens them only when you click, never on a timer. Data is kept in the extension's local storage (`chrome.storage.local`).

If eBay changes its page layout and the panel says it found nothing, the parser in `lib/parse.js` needs updating.

## Develop

```sh
npm install
npm test          # parser, matcher and eBay-panel tests
```

Opening `dashboard.html` directly as a file shows the dashboard with demo data.
