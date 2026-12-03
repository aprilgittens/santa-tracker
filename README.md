# Santa Tracker

![The Santa Tracker page: a pink world map with Santa's current position and his current and next stop](santa-tracker.png)

A Christmas Eve display that shows where Santa is on a world map, plus his current and next stop. It updates itself every 2 minutes.

1. **n8n** reads Santa's position from the public n8n Santa API on a schedule.
2. It **POSTs** the fields we need to `/api/santa`, with a bearer token.
3. `/api/santa` validates the payload and **overwrites one Redis key** (`santa:location`).
4. The **page polls** `GET /api/santa` every 2 minutes, turns lat/lng into a spot on the map and moves the glowing dot. There are no reloads and no redeploys.

Read the blog post: [How I Built a Santa Tracker](https://builds.prettywiredlabs.com/journal/how-i-built-a-santa-tracker)

## The whole projection, in two lines

The map is equirectangular, so longitude and latitude map straight onto x and y ([app.js](app.js)):

```js
const x = ((lng + 180) / 360) * 100;                                  // % from the left
const y = ((MAP.latTop - lat) / (MAP.latTop - MAP.latBottom)) * 100;  // % from the top
```

The map is cropped to 85°N … 60°S (no Antarctica), and `MAP` in `app.js` matches that crop.

## API

### `POST /api/santa`

Header: `Authorization: Bearer <SANTA_API_SECRET>`

```json
{
  "cursor": 42,
  "currentStop": { "city": "Oslo", "country": "Norway", "latitude": 59.91, "longitude": 10.75 },
  "nextStop":    { "city": "Stockholm", "country": "Sweden" }
}
```

The dot is placed at `currentStop.latitude` / `currentStop.longitude`. `cursor` is optional, `nextStop` can be `null` after the last stop, and any extra fields are ignored. The response is the stored record. Errors come back as `400` (with the reason), `401` (bad token) or `405`.

### `GET /api/santa`

```json
{ "status": "ok", "location": {…}, "current": {…}, "next": {…}, "cursor": 42, "updatedAt": "…" }
```

Before the first POST it returns `{ "status": "waiting" }`. `updatedAt` is set by the server when the update arrives.

## Run it locally

```bash
npm install
npm run dev            # http://localhost:3000, in-memory store, secret "dev-secret"
npm run relay          # one real update from the n8n API → your local server
```

Or send a test position by hand:

```bash
curl -X POST localhost:3000/api/santa \
  -H "Authorization: Bearer dev-secret" -H "Content-Type: application/json" \
  -d '{"cursor":1,"currentStop":{"city":"New York","country":"USA","latitude":40.71,"longitude":-74.0},"nextStop":{"city":"Philadelphia","country":"USA"}}'
```

The page picks this up on its next poll. Reload it to see the change immediately.

## Deploy to Vercel

1. Import the project into Vercel. No build step is needed: static files plus one function in `api/`.
2. Add Upstash Redis from the Vercel Marketplace, or create a database at upstash.com and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. The `KV_REST_API_*` names the Marketplace adds work too.
3. Set `SANTA_API_SECRET` to a long random string. POSTs are refused until it is set.

## n8n

A ready-made workflow is in [n8n/santa-tracker.json](n8n/santa-tracker.json). Every 2 minutes it:

1. reads the last cursor it sent from an n8n **data table**,
2. fetches Santa's position from `santa-tracker.n8n.io/api/info`,
3. stops if the cursor hasn't moved, so the tracker only gets new stops,
4. reshapes the response and **POSTs** it to `/api/santa`,
5. saves the new cursor back to the data table.

### Set it up

The export has no URL, secret, or data table of its own. You fill those in after importing.

1. **Create the data table.** In n8n, add a data table (any name, e.g. `santa-tracker-state`) with two columns:

   | Column | Type |
   |---|---|
   | `tracker_id` | String |
   | `cursor` | Number |

   Add **one row**: `tracker_id` = `santa_2026`, `cursor` = `0`. The workflow reads and updates this row, and does nothing if it's missing.

2. **Import the workflow.** In n8n, create a workflow, then use **⋯ → Import from File…** and pick `n8n/santa-tracker.json`. Alternatively, copy and paste the content of the file to the n8n canvas.

3. **Point both data table nodes at your table.** Open **Get Saved Cursor** and **Save New Cursor** and select your table in each. The exported table ID only exists on the original instance.

4. **Configure Update Santa Tracker.**
   - **URL:** `https://<your-app>.vercel.app/api/santa`
   - **Credential:** create a **Header Auth** credential with name `Authorization` and value `Bearer <SANTA_API_SECRET>` (the same secret set in Vercel).

5. **Test, then activate.** Click **Execute workflow** once. A `200` from **Update Santa Tracker** means the update is stored, and the page picks it up on its next poll. Then switch the workflow to **Active**.

To start over (e.g. for a new year), set `cursor` back to `0` in the data table.

### Using your own workflow

Any n8n workflow can drive the tracker. Its last step is an **HTTP Request** node that sends:

| Setting | Value |
|---|---|
| Method | `POST` |
| URL | `https://<your-app>.vercel.app/api/santa` |
| Auth | Header `Authorization: Bearer <SANTA_API_SECRET>` (a Header Auth credential keeps it out of the workflow) |
| Body | JSON in the shape shown under [`POST /api/santa`](#post-apisanta) |

Run it on a schedule; every 2 minutes matches the page's polling.

## Files

| Path | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | The tracker page (vanilla JS, no build) |
| `api/santa.js` | The Vercel Function: validate, store, read back |
| `lib/store.js` | Redis on Vercel, memory locally |
| `n8n/santa-tracker.json` | The n8n workflow that feeds the tracker (import/copy + paste it into n8n) |
| `assets/world.svg` | Coastline map, generated by `npm run build:map` from `BlankMap-Equirectangular.svg` |
| `assets/sleigh.svg` | Sleigh silhouette |
| `scripts/dev-server.mjs` | Local server that runs the real API handler |
| `scripts/relay.mjs` | One-off update from the public n8n Santa API, for testing without n8n |
