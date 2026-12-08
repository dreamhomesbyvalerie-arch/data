# Valet Wardrobe

Valet plans outfits from the clothes you already own. It reads the weather forecast and your calendar, learns your style from a short interview, and lays out a week of outfits every Sunday.

## What it does

- **Today**: one outfit for the day, drawn as a flat-lay board, with the reasons behind it (rain, a showing, a piece you haven't worn in a while). Tap a piece to swap or lock it, shuffle the rest, then log it as worn.
- **Week**: seven days of outfits that avoid repeating tops, bottoms and dresses. Re-plans automatically on your planning day (Sunday by default). Each day reads its own forecast and calendar events: an open house gets comfortable shoes, a listing presentation gets polish, a workout adds a gym-kit reminder.
- **Closet**: every piece with photo or a colored drawing, price, store, designer, purchase date, size, status (laundry, tailor, storage, donate) and a wear log.
- **Looks**: saved outfits, suggested capsules with an outfit count and sample combinations, a smart shopping list of staples ranked by how many of your pieces each would pair with, and a wishlist that shows what a purchase would add before you buy it.
- **Insights**: closet value, cost per wear, best and worst value pieces, sleeping pieces, wear heatmap, wears by category and weekday, spending by store and month, and your color palette.
- **Trips**: destination weather (forecast, or last year's weather for later dates), an outfit per day and a mix-and-match packing list.

## Getting pieces in

- Photos, one or many. Valet detects the main color.
- Invoices and receipts: PDF invoices, photos or screenshots of receipts, scanned PDFs, saved order emails (.eml) and saved order pages (.html). Valet finds each piece with its price, size, color, store, order date and order number, flags pieces already in your closet, and keeps the invoice attached to the piece. PDF text is read with PDF.js; photos and scanned PDFs are read by Claude inside Claude, or by Tesseract text recognition on the device in the stand-alone app (downloaded once, about 10 MB).
- Paste an order confirmation email or order page (Stitch Fix, Nordstrom, Gap, Old Navy, Banana Republic, Athleta, Amazon or any store).
- From a store website: open a store from Valet, find the piece, and paste its product page link back in. The link gives the store and, for most stores, the product name; Valet keeps the link on the piece.
  - The Valet button is a bookmark (set up once from the same sheet) that reads the product page you're on and copies its name, brand, price, color and the store's own photo link for Valet. It reads the structured product data stores publish for search engines (schema.org Product, or Open Graph tags as a fallback). It runs in your own browser, signed in as you, so it works on pages that block automated fetching.
  - The stand-alone app also tries to read a pasted link's page directly; most stores don't allow that from another site, so the link alone is the usual result there.
  - Inside Claude, Claude sorts the type and colors from the store's own words; the photo arrives through "sync my Valet store photos" like the ones from order emails.
- CSV spreadsheet with forgiving column matching.
- Inside Claude: search Gmail for order emails from 25+ clothing stores, and let Claude tag photos.

### Store photos

Order emails carry each store's own product photo beside every item. Valet attaches that photo to the piece it sits next to (the store's image, never a generated one) and asks the store's image server for a larger copy where it can.

- Stand-alone app: the photo shows straight from the store.
- Inside Claude: the page can't load images from other websites, so Valet saves the photo link and marks the piece with a small camera badge. Ask Claude to "sync my Valet store photos": it downloads them with `tools/fetch_store_photos.py` and copies them into the artifact's own storage. Each store's image host has to be allowed once on the session's environment.
- Pieces with no photo in any email can get one found on the store's website; those wait for a yes/no before they replace the drawing.

Stitch Fix, Nordstrom and Gap Inc. do not offer an API for customers' purchase history, so there is no direct login connection; order emails and order pages are the route in.

## Two ways to run it

| | Stand-alone (`index.html`) | Inside Claude (`artifact.html`) |
|---|---|---|
| Install to phone home screen, works offline | Yes | No |
| Live weather forecast | Yes (Open-Meteo) | Typical weather unless Claude saves a forecast |
| Calendar | Import an `.ics` file | Live Google Calendar |
| Gmail order import, photo auto-tagging, "Ask Claude" | No | Yes |
| Where data lives | This browser only (back up from Profile) | Synced with the artifact, any device |

### Stand-alone hosting

The folder is a static site. With GitHub Pages enabled on this repository's default branch, it is served at `/closet/` once this folder is merged. On iPhone, open it in Safari, tap Share, then Add to Home Screen.

## Development

Edit files in `src/`, then rebuild both copies:

```
node closet/build.mjs
```

No dependencies. `src/engine.js` holds the outfit scoring; `src/data.js` holds categories, colors, occasions, formulas and the calendar keyword rules.
