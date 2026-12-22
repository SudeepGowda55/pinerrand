# Pin Errand

People leave notes on OpenStreetMap: "there is a gravestone here", "this café has closed". Somebody has to read every one to find out what it needs. Many need nothing, because the map was fixed long ago and nobody closed the note.

Pin Errand reads a town's open notes against the map **as it is now** and sorts each one into three:

- **Already mapped**: names the object and the tag that answer the note, with the time it was added.
- **Fix from your desk**: gives the exact tag to type, or what to look up and where.
- **Needs a walk**: asks one question a passer-by can answer in under a minute.

Then it asks a second, separate site, **Walk Desk**, to turn the walk pins into one loop, after you agree to exactly what is shared.

It never writes to OpenStreetMap. You check the evidence and close the note yourself.

## The note that explains it

[Note 5523715](https://www.openstreetmap.org/note/5523715) reported a gravestone in Bramley, Leeds, at 10:30 UTC on 17 September 2026. [The shape on the map](https://www.openstreetmap.org/way/1516695385/history) gained `grave=yes` at 16:06 the same day. On 22 December 2026 the note was still open.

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

1. `desk/api/evidence.js` fetches the note and the 20 most relevant objects within about 80 m of it, by SQL on [Postpass](https://github.com/woodpeck/postpass).
2. `note_reader` proposes a verdict through the `file_verdict` action.
3. `desk/js/verdict.js` checks it. The quote must be in the note, the object must be in the list, and it must carry that tag.
4. For "already mapped", `desk/js/page.js` reads the object's history. A tag older than the note is refused.
5. Only then does the pin change colour.

"Plan my walk" sends Walk Desk a line of coordinates and nothing else. Its agent answers with an order; Pin Errand then draws the loop from Walk Desk's own API and refuses an order that does not match it. Walk Desk's tool runs across sites through the runtime's action bridge.

### The model this site pays for

`desk/api/llm/v1/chat/completions.js` runs `openai/gpt-oss-120b` on Groq, then Kimi K3.1 on Amazon Bedrock if Groq fails, tried up to three times. It

- ignores the browser's `Authorization` header and the model name it asks for;
- answers only system prompts that start like one of the agents published here;
- caps a request at 48 KB, the answer at 1,100 or 2,200 tokens, and calls at 14 a minute and 160 a day per IP, 1,500 a day in all.

Bring your own key in "AI model settings" and calls go to your provider instead.

## Measured

On 22 December 2026 `note_reader` read 16 open notes in Leeds: the gravestone, one office, and the 14 unread notes nearest the city centre. Groq's daily limit was used up, so Kimi K3.1 on Bedrock did all of this run, in 18 calls.

| | Notes |
|---|---|
| Already mapped | 2 |
| Fix from your desk | 5 |
| Needs a walk | 9 |
| Proposed answers refused by the page | 2 |

- Both "already mapped" answers hold up against OpenStreetMap's history. One is the gravestone. The other said "no bus stop here", and that stop was deleted from the map on 12 November 2026. The proof shown for it is weaker: it cites the crossing now mapped there, tagged in December 2024.
- Both refused answers named something that was on the map years before the note was written.
- Answers can change between runs. In an earlier run note 5591239 (a photo booth) came out as already mapped, and in this one as needing a walk.

The [conformance validator](https://github.com/cognizant-ai-labs/agentic-web/tree/main/conformance), page check included, passed on both sites on 22 December 2026, served from a laptop. On Pin Errand its real model request was answered through the site's own proxy. On Walk Desk that one request was skipped, because it needs an Otari key.

These are the readings you see on the first visit, labelled with their date. They are in `desk/data/readings.json`.

## Real life

- **The setting.** You sort notes at a desk and take the walk list with you: "Copy the walk" gives plain text with a question and a link for each stop. The page also works on a phone.
- **When others have not joined.** Nothing depends on them. Notes are public, and if Walk Desk is down or you decline, the sorting still works.
- **Who comes back, and who pays.** Local mappers, a few minutes at a time, whenever new notes arrive. Reading for volunteers should stay free. Councils and delivery firms that rely on OpenStreetMap could pay for a town to be kept clear, about the price of a small hosting plan per town. Nobody has paid yet.
- **The one sentence.** A chat assistant can tell you what a note says; Pin Errand shows when the map answered it, and refuses to say so without that proof.

## Limits

- It can be wrong. There is no answer key for these notes, so accuracy has not been measured.
- "Already mapped" proves that a tag appeared near the note after it was written, not that the mapper did it because of the note.
- It cannot see the photos attached to notes.
- Hiding personal notes is a pattern match for phone numbers, emails and homes, plus the agent's own flag. It will miss some.
- The prompt check on the paid model compares only the opening words. The size and call caps are what limit the cost.
- A town is a fixed box around its centre, up to a few hundred notes.

## Run it

Node 22 or newer. Nothing to install to run it locally.

```sh
node build.mjs local
node --env-file=.env serve.mjs   # GROQ_API_KEY and, as the backup, AWS_BEARER_TOKEN_BEDROCK
```

Pin Errand is at http://127.0.0.1:4310, Walk Desk at http://localhost:4311. Without keys the map, the notes, the recorded readings and the Walk Desk form still work.

## Deploy it

1. Put both https origins under `live` in `sites.json`. That is the only place they are written.
2. `node build.mjs live`
3. Deploy `out/live/desk` and `out/live/walk` as two Vercel projects. Give the first the two keys above.
4. Check them with the [conformance validator](https://github.com/cognizant-ai-labs/agentic-web/tree/main/conformance).

## Next

- Watch a town and tell its mapper when a new note is already answered.
- Learn from closures: compare each verdict with how the note was finally closed, which gives the missing answer key.
- Let other mapping sites call `/pin_errand` with a note number.

## Credit

- [Rub21's notes classifier](https://www.openstreetmap.org/user/Rub21/diary/409640) (November 2026) is the closest prior work. By its own description it sorts notes from the first comment. Pin Errand's difference is checking the note against today's map.
- [StreetComplete](https://streetcomplete.app/) wrote many of the notes.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. Tiles by [OpenFreeMap](https://openfreemap.org/) and OpenMapTiles. Queries by [Postpass](https://github.com/woodpeck/postpass) at Geofabrik. Walking routes by [FOSSGIS](https://routing.openstreetmap.de/about.html). Weather by [Open-Meteo](https://open-meteo.com/), CC BY 4.0.
- `vendor/agentify-website` is Cognizant AI Labs' runtime and build script, Apache-2.0, unchanged. MapLibre GL JS is BSD-3-Clause. Caprasimo and Inclusive Sans are under the SIL Open Font License.

Apache-2.0. See [LICENSE](LICENSE).
