# Pin Errand

People leave notes on OpenStreetMap: "there is a gravestone here", "this café has closed". Somebody has to read every one to find out what it needs. Many need nothing, because the map was fixed long ago and nobody closed the note.

Pin Errand reads a town's open notes against the map **as it is now** and sorts each one into three:

- **Already mapped**: names the object and the tag that answer the note, with the time it was added. Or, for "this is not here", the day that object was deleted.
- **Fix from your desk**: gives the exact tag to type, or what to look up and where.
- **Needs a walk**: asks one question a passer-by can answer in under a minute.

Then it asks a second, separate site, **Walk Desk**, to turn the walk pins into one loop, after you agree to exactly what is shared.

It never writes to OpenStreetMap. You check the evidence and close the note yourself.

https://github.com/user-attachments/assets/06282b44-9482-4ff1-be33-13bab2c593b7

**Live:** [pinerrand.vercel.app](https://pinerrand.vercel.app), with its partner site at [walk-desk.vercel.app](https://walk-desk.vercel.app). No key or sign-in needed to read notes and plan a walk.

## The note that explains it

[Note 5523715](https://www.openstreetmap.org/note/5523715) reported a gravestone in Bramley, Leeds, at 10:30 UTC on 17 September 2026. [The shape on the map](https://www.openstreetmap.org/way/1516695385/history) gained `grave=yes` at 16:06 the same day. Forty-one seconds later a mapper linked that edit in the note's own thread, with no words. On 22 December 2026 the note was still open.

## Who it is for

A volunteer mapper clearing their own town, on a laptop before going out.

- In November 2026 OpenStreetMap had [about 450,000 open notes](https://www.openstreetmap.org/user/Rub21/diary/409640). A commenter there asked for notes to be sorted into armchair and in-person work.
- UK volunteers counted [34,970 open notes, about 70% over a year old](https://community.openstreetmap.org/t/resolving-our-notes-tips-and-progress/145470).

## How it is built

Two sites on the [Agentic Web MVP Profile 0.3](https://github.com/cognizant-ai-labs/agentic-web), each publishing `agent-manifest.json` and a network file. The agents run in the visitor's browser on the unmodified reference runtime.

| Site | Network | Agents | Model |
|---|---|---|---|
| `desk/` Pin Errand | `/pin_errand` | `desk` talks to you, `note_reader` judges one note | paid by the site, or your own key |
| `walk/` Walk Desk | `/walk_desk` | `walk_desk` | the caller's; on its own page, your key |

One note, step by step:

1. `desk/api/evidence.js` fetches the note, the history of any node or way it links to, and the 20 most relevant objects within about 80 m, by SQL on [Postpass](https://github.com/woodpeck/postpass).
2. `note_reader` proposes a verdict through the `file_verdict` action.
3. `desk/js/verdict.js` checks it. The quote must be in the note, the object must be in the list, and it must carry that tag.
4. For "already mapped", it also reads the object's history. A tag older than the note is refused. A deletion counts only for the object the note links to, and only after the note was written.
5. Only then does the pin change colour.

"Plan my walk" sends Walk Desk a line of coordinates and nothing else. Its agent answers with an order; Pin Errand then draws the loop from Walk Desk's own API and refuses an order that does not match it. Walk Desk's tool runs across sites through the runtime's action bridge.

Other sites can call `/pin_errand` with a note's number. The bridge shares two reads, `look_at_note` and a `file_verdict` that runs the same checks and changes nothing on the page. On 22 December 2026 a test site on another local origin asked about note 4438465, and got "already mapped" with the deletion date.

### The model this site pays for

`desk/api/llm/v1/chat/completions.js` runs Kimi K3.1 on Amazon Bedrock for `note_reader`, and `openai/gpt-oss-120b` on Groq for the chat. Each is the other's backup. It

- ignores the browser's `Authorization` header and the model name it asks for;
- answers only when the whole system prompt is one of the agents published here, and always sends that agent's own tools;
- caps a request at 48 KB, the answer at 1,100 or 2,200 tokens, and calls at 30 a minute and 160 a day per IP, 500 a day in all.

Bring your own key in "AI model settings" and calls go to your provider instead.

## Measured

### Sixteen notes in Leeds

On 22 December 2026 `note_reader` read 16 open notes: the gravestone, one office, and 14 of the notes nearest the city centre. It took 19 model calls. Every filed verdict came from Kimi K3.1 on Bedrock. One call fell to Groq, filed nothing, and was asked again.

| | Notes |
|---|---|
| Already mapped | 4 |
| Fix from your desk | 5 |
| Needs a walk | 7 |
| Proposed answers refused by the page | 2 |

The four "already mapped" answers, checked by hand against OpenStreetMap's history:

- **5523715**, the gravestone: `grave=yes` was added the same day.
- **4438465**, "no bus stop here": that very stop was deleted on 12 November 2026.
- **4936347**, "crossing removed for works": the linked crossing changed from traffic signals to unmarked on 12 November 2026.
- **5591239**, a photo booth: debatable. A booth was added 2 m away, 19 seconds after a mapper asked "Are there two here?"

Both refused answers named something that was on the map before the note was written. These are the readings you see on the first visit, in `desk/data/readings.json`.

### Notes where a mapper linked an edit

Nine open Leeds notes have a changeset link in a reply, so a person has already worked on them. That is the nearest thing to an answer key.

| | Notes | |
|---|---|---|
| Already mapped | 5 | 5523715, 5507811, 5669062, 5523585, 5515780 |
| Still needs work | 4 | 5524181 (drive-through roads), 5556212 (holiday hours), 5523594 (house numbers), 5515783 (more detail) |

- In all five, the cited tag was added before the comment that links the edit: 10 to 41 seconds before in four of them.
- In all four others, the thread itself says something is still missing.
- The instructions were adjusted once after a trial run got 5515783 wrong, so this is not a blind test.

### The hosted site

On 23 December 2026 the live page read three unread notes in a row in 27 seconds, all three filed. In a second visit it planned a walk through seven pins: 31 seconds from opening the page to the finished loop, with Walk Desk's agent answering from its own site.

### Notes whose object changed

Of the 370 notes shown, 3 link to an object deleted since, and 29 more link to one edited since. With the nine above, that makes 41 notes, and the page reads those first. On the three deletions the agent said "already mapped" once, for the bus stop. The other two ask something the deletion does not settle, and it said so. Answers can change between runs: in trial runs 4385306 also came out as already mapped.

The [conformance validator](https://github.com/cognizant-ai-labs/agentic-web/tree/main/conformance), page check included, passed on both live sites on 23 December 2026. On Pin Errand its real model request was answered through the site's own proxy. On Walk Desk that one request was skipped, because it needs an Otari key.

## Real life

- **The setting.** You sort notes at a desk and take the walk list with you: "Copy the walk" gives plain text with a question and a link for each stop. The page also works on a phone.
- **When others have not joined.** Nothing depends on them. Notes are public, and if Walk Desk is down or you decline, the sorting still works.
- **Who comes back, and who pays.** Local mappers, a few minutes at a time, whenever new notes arrive. Reading for volunteers should stay free. Councils and delivery firms that rely on OpenStreetMap could pay for a town to be kept clear, about the price of a small hosting plan per town. Nobody has paid yet.
- **The one sentence.** A chat assistant can tell you what a note says; Pin Errand shows when the map answered it, and refuses to say so without that proof.

## Limits

- It can be wrong. There is no full answer key for these notes, so overall accuracy has not been measured.
- "Already mapped" proves that a tag appeared near the note after it was written, not that the mapper did it because of the note.
- It cannot see the photos attached to notes.
- Hiding personal notes is a pattern match for phone numbers, emails and homes, plus the agent's own flag. It will miss some.
- It follows links to nodes and ways, not relations, and at most four per note.
- One link to an object that never existed switches off the "read first" order for that town. Each note's own check still runs.
- Someone who copies an agent's public instructions can still get off-topic answers out of the paid model: in a test the desk refused, but `note_reader` wrote FizzBuzz. The size and call caps limit the cost.
- Groq is only the last resort for reading notes. The one read it served in the measured run ended without a verdict.
- A town is a fixed box around its centre, up to a few hundred notes.

## Run it

Node 22 or newer. Nothing to install to run it locally.

```sh
node build.mjs local
node --env-file=.env serve.mjs   # AWS_BEARER_TOKEN_BEDROCK for reading, GROQ_API_KEY for the chat
```

Pin Errand is at http://127.0.0.1:4310, Walk Desk at http://localhost:4311. Without keys the map, the notes, the recorded readings and the Walk Desk form still work.

## Deploy it

1. Put both https origins under `live` in `sites.json`. That is the only place they are written.
2. `node build.mjs live`
3. Deploy `out/live/desk` and `out/live/walk` as two Vercel projects. Give the first the two keys above.
4. Check them with the [conformance validator](https://github.com/cognizant-ai-labs/agentic-web/tree/main/conformance).

## Next

- Watch a town and tell its mapper when a new note is already answered.
- Learn from closures: compare each verdict with how the note was finally closed, which gives a full answer key.

## Credit

- [Rub21's notes classifier](https://www.openstreetmap.org/user/Rub21/diary/409640) (November 2026) is the closest prior work. By its own description it sorts notes from the first comment. Pin Errand's difference is checking the note against today's map.
- [StreetComplete](https://streetcomplete.app/) wrote many of the notes.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Tiles by [OpenFreeMap](https://openfreemap.org/) and OpenMapTiles. Queries by [Postpass](https://github.com/woodpeck/postpass) at Geofabrik. Walking routes by [FOSSGIS](https://routing.openstreetmap.de/about.html). Weather by [Open-Meteo](https://open-meteo.com/), CC BY 4.0.
- `vendor/agentify-website` is Cognizant AI Labs' runtime and build script, Apache-2.0, unchanged. MapLibre GL JS is BSD-3-Clause. Caprasimo and Inclusive Sans are under the SIL Open Font License.

Apache-2.0. See [LICENSE](LICENSE).
