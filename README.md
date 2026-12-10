# Your app on real data

Build a working web app on 5,500 real Airbnb listings (photos, prices, reviews, neighborhoods).
You bring the idea. An AI agent writes the code. Everything runs in your browser: nothing to install, no VPN.

## What you turn in

| | Who | Due | What |
|---|---|---|---|
| **Check-in: First win** (1 pt) | each student | Tuesday, December 8, 11:59 pm | a screenshot of your page showing real listings |
| **Milestone 5** (10 pts) | one per team | Wednesday, December 16, 11:59 pm | a 3 to 5 minute video (every member speaks) + your public repository link |

The video shows: the base app (2 pts), your user and two features (3 pts), your database challenge (3 pts), and building with AI: one prompt that worked, one thing the AI got wrong, how you caught it (2 pts). Full rubric on Canvas.

## Step 1 (today, on your own): the base app

You do three things. The AI agent does the rest.

**1. Open it.** Click **[Open in a codespace](https://codespaces.new/billhowe/ship-it-by-noon)**, then **Create codespace**.
*What's happening:* GitHub starts a computer for you in the cloud and shows it as VS Code in a browser tab. Node, the database driver and Copilot are already installed, so nothing goes on your laptop.
**You should see:** VS Code in a browser tab, with a box that says "Chat with Copilot". (Close any other pop-ups.) Tip: in that box, set the permissions picker to **Allow all** so the agent doesn't stop to ask before every command.

**2. Ask the agent to set up and build.** Paste this into the Copilot chat box and press Enter:

> Set up this project for me: ask me for the class password and put it in .env, set TEAM to my team (ask me), and run npm run check to make sure you can reach the database. Then look at a few real documents in sample_airbnb.listingsAndReviews and build my first page: a search box for city or neighborhood, showing the matching listings as cards with photo, name, price per night and rating. Start the app and tell me how to open it.

*What's happening:* Copilot works as an agent: it reads the files here, writes new ones and runs commands, following the rules in `AGENTS.md`. The password goes in `.env`, which never goes to GitHub. The app it builds has three parts: a web page, a small server that runs the database queries, and the class MongoDB with 5,500 Airbnb listings.
**You should see:** the agent asking for the password (it's on the Canvas Course Schedule page), then saying it connected, then new files appearing on the left. Approve what it asks to do.

**3. Open your app.** The agent gives you a link ending in `.app.github.dev`. Open it in a regular browser tab (not VS Code's preview pane). No link? Ask the agent "give me the https link to my app".
**You should see:** your own search page; search "Porto" and real listings appear. **Screenshot it: that's today's Check-in.**

**Then, on your own:** scout ideas for your team. Pick a user for an app on these listings, write 3 rules for that user in plain English (what counts as "cheap", "popular", "available"?), and ask the agent to build one feature for them.

**Later, as a team:** one person asks the agent "publish this project to a new public repository on my GitHub and add my teammates as collaborators". That repository is your team project and your portfolio piece.

Stuck anywhere? Tell the agent exactly what you see and ask what to do.

## GroupStay search API

`GET /` serves the search page. The page calls `GET /api/listings`; all filters, currency matching, sorting, and total counting run in MongoDB, and only the first 24 matching listings are returned.

### Query parameters

| Parameter | Meaning | Accepted values |
|---|---|---|
| `location` | Case-insensitive substring search across market and neighborhood | Optional text, up to 80 characters |
| `travelers` | Minimum listing capacity and divisor used for per-person cost | Integer from 1 to 100; defaults to 2 |
| `maxPricePerPerson` | Maximum nightly price divided by the requested traveler count | Optional non-negative amount with up to 2 decimal places; requires `currency` |
| `minBedrooms` | Minimum bedroom count | Integer from 0 to 50; defaults to 0 |
| `minRating` | Minimum guest rating | Optional number from 0 to 5 |
| `currency` | Restricts results to one local currency | Optional `AUD`, `BRL`, `CAD`, `EUR`, `HKD`, `TRY`, or `USD`; required for a budget filter or price sort |
| `sortBy` | Sort order | `rating_desc` (default), `price_asc`, or `price_desc`; price sorts require `currency` |

Prices are not converted between currencies. The API rejects budget and price-sort requests without a supported currency, and applies the currency match before comparing or sorting prices.

Example:

```text
/api/listings?location=Porto&travelers=4&currency=EUR&maxPricePerPerson=20&minBedrooms=3&minRating=4&sortBy=price_asc
```

### Successful response shape

The example shows one listing from the `listings` array; the photo URL is illustrative.

```json
{
  "travelers": 4,
  "currency": "EUR",
  "total": 27,
  "listings": [
    {
      "id": "10006546",
      "name": "Ribeira Charming Duplex",
      "city": "Porto",
      "neighborhood": "",
      "photo": "https://example.invalid/listing.jpg",
      "currency": "EUR",
      "accommodates": 8,
      "bedrooms": 3,
      "price": 80,
      "pricePerPerson": 20,
      "rating": 4.45
    }
  ]
}
```

`total` is the number of matches after every filter and before the 24-listing response limit. `id` is the original MongoDB `_id` converted to a string; use it as the saved-listing key. `price` and `pricePerPerson` are numeric JSON values converted from MongoDB Decimal128 prices, and both are in the returned listing's `currency`. The top-level `currency` is the requested currency or `null`; a listing's currency can be `null` if its country code is not mapped. `pricePerPerson` divides the nightly price by the requested `travelers`, not by the listing's maximum capacity. `rating` is converted from the database's 0–100 scale to 0–5. Missing neighborhood, photo, bedroom, or rating values are represented as an empty string or `null`; the page uses a local illustration when a photo is missing or fails to load.

The listing card also keeps `data-listing-id` set to the original `id`, and its disabled Save to Trip button exposes `data-action="save-to-trip"` for the future shortlist integration.

Invalid or unsafe query values, unsupported currencies, and missing required currency selections return HTTP 400 with `{ "error": "..." }`. Database search failures return HTTP 500 with a generic error message.

## GroupStay dashboard API

`GET /api/dashboard?tripId=...&market=...&groupSize=4` powers the dashboard page. One MongoDB aggregation pipeline (in `routes/dashboard.js`) reads the team's shortlist collection and does all the math:

1. `$match` keeps one trip's saved stays in one market, so prices share a currency.
2. `$project` uses `$divide` for each stay's cost per person and `$size` to count its votes.
3. `$facet` runs four summaries on those stays: headline numbers (`$group` with `$sum`, `$avg`, `$min`), the most-voted stay, and the two charts (`$sort`).

Stays too small for the group count as saved, but are left out of the average, the lowest price, and the cost chart. `GET /api/dashboard/markets?tripId=...` lists the markets for the menu. Invalid inputs return HTTP 400.

## Step 2: pick your user, add two features

Decide who your app is for, then ask the agent for two features that person would want. At least one must **save** something.
Ideas: a budget traveler (price filters, a saved trip list), a host (compare my price to similar places), a reporter (which neighborhoods have the most listings), a group trip planner (vote on places).

## Step 3: one database challenge

Pick one and show it working:
- **Fast search.** Add an index that your search uses. Show documents examined before and after (Atlas or `explain()`).
- **No double booking.** Let users book nights. Two people booking the same night at the same time must not both succeed.
- **A dashboard.** A chart page fed by an aggregation pipeline the database runs (not a loop in JavaScript).

## Tips

- One feature at a time. When something breaks, paste the error into the chat.
- When a number looks wrong, ask the agent which query produced it, then check it yourself.
- Commit and sync often, so teammates get your work and you get theirs. Split work by feature.
- Replace this README's top with your app's name, a one-line pitch, a screenshot, and your video link. That's your portfolio page.
