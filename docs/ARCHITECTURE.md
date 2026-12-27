# Architecture

For developers and technical judges who want to know how SignStory is built and why.
Every section names the file that does the work, so you can check it. All paths start at `web/src/`.

| Looking for | Go to |
|---|---|
| The parts | [The parts](#the-parts) |
| Live English while someone signs | [The live connection](#the-live-connection) |
| How sentences turn into pages | [From a sentence to a page](#from-a-sentence-to-a-page) |
| Why a live story is read twice | [The second reading](#the-second-reading) |
| Two tabs, one book | [Saving with two tabs open](#saving-with-two-tabs-open) |
| Uploads that count honestly and clean up | [Uploads on a school network](#uploads-on-a-school-network) |
| Videos that need a repair | [Repairing video in the browser](#repairing-video-in-the-browser) |
| The sample signer, the player, the QR code | [Three more parts](#three-more-parts) |
| Links for the family | [The family link](#the-family-link) |
| Numbers | [Limits](#limits) |
| What guards the app | [Guards](#guards) |

## The parts

![The parts of SignStory: the app in the browser with its book store, the SignStory server, Sign-Speak IRIS 5, and Vercel Blob.](diagrams/system-architecture.svg)

| Part | What it does | Why it is so |
|---|---|---|
| **The app in the browser** | Opens the camera, records, shows the draft, builds the book, saves it | The student's video and book stay on their own device |
| **IndexedDB in the browser** | Keeps books, pages and videos | No account, and no database of students on our side |
| **Our server** (Next.js route handlers) | Holds the secrets, asks for passes, starts translations, makes family links | The Sign-Speak key never reaches the browser |
| **Sign-Speak IRIS 5** | Reads the signing, live and as a whole video | It is the only AI in the app |
| **Vercel Blob** | Holds a copy of a video while it is read, and the books that a family can open | The browser uploads straight to it, so a big video does not pass through our server |

The path of a person through the app is in [user-flow.svg](diagrams/user-flow.svg). What data goes where is in [data-flow.svg](diagrams/data-flow.svg).

### The code

![The modules of the app and how they use each other.](diagrams/component-architecture.svg)

| Folder | Holds |
|---|---|
| `app/` | The screens (`/`, `/sign`, `/sample`, `/upload`, `/record`, `/about`, `/book/[id]` and its steps, `/s/[id]`) and the server routes (`/api`) |
| `components/` | The parts of the screens. `components/look/` draws the book, `components/ui/` the buttons and fields |
| `lib/session/` | One story from Start to Stop: the state machine, the clock, the live text |
| `lib/signspeak/` | Everything that talks to Sign-Speak: the pass, the live call, its events, whole videos |
| `lib/capture/` | Camera, recorder, and the repair of recordings |
| `lib/batch/` | Uploading a video, following its translation, the second reading |
| `lib/book/` | Pages, answers, readings, review, writing, and saving |
| `lib/share/` | Family links: what goes online, making, stopping, cleaning up |
| `lib/server/` | Checks that every server route uses: origin, consent, limits |

Most rules are plain functions without React, so unit tests can call them directly.

## The live connection

Files: `lib/session/useSignSession.ts`, `lib/session/liveAttempt.ts`, `lib/signspeak/mint.ts`, `lib/signspeak/realtimeClient.ts`, `lib/config.ts`

1. The student presses **Start**. The recording begins first, before any network request, so the story is safe whatever the connection does.
2. The browser asks our server for a pass (`POST /api/realtime/session`). The server asks Sign-Speak and hands back a client secret that works for 60 seconds.
3. The browser opens a WebRTC call to Sign-Speak with that secret. The video goes there directly, or through Cloudflare's relay where a network needs one. It never goes through our server.
4. Sign-Speak lets the session in. The app sends `slr.start`, and the screen says **Sign now**.
5. Draft English arrives on a data channel and appears in pencil.
6. The student presses **Stop and make my book**. The app sends `slr.stop`, waits for the final text and builds the book.

The settings, and the reason for each:

| Setting | Value | Why |
|---|---|---|
| Final text | `iris.5.view` | It writes the sentences that become pages |
| Draft text | `iris.5.glance`, asked for 4 times a second | In our runs its first words made sense earlier than those of `iris.5.glimpse`, and next to `iris.5.view` it costs nothing more |
| `sign_activity_detection` | on, `autotrigger` off | The screen can say **Signing**, and the app alone decides when a story starts and ends |
| `continuous` | left out | With it a story is cut into phrases. Without it the final text comes in whole sentences, cut where the signer rests |
| Camera | 640 × 480, up to 30 pictures a second, no sound. IRIS 5 is asked to read 15 a second | The microphone is never asked for |
| Video bitrate | starts at 2,000 kbit/s, at most 2,500 | A short story is over before a slow start has sped up |
| Draft on screen | the first 30 seconds | After that the draft stands still, and the full English comes after Stop |

**When something is in the way:**

- School networks often let only port 443 out. `withTlsRelay` gives the browser Cloudflare's relay on that port too.
- When no worker is free (503), the call is tried again after 1 and 2 seconds.
- After 10 seconds of waiting the student can choose **Sign now, translate after I stop**. After 100 seconds the live attempt ends, and the recording goes on.
- When the live connection breaks in the middle of a story, the recording goes on too. The whole video is then translated instead.

The screen follows a small state machine (`lib/session/machine.ts`): `idle` → `requesting` → `connecting` → `waiting` → `ready` ⇄ `signing` → `finalizing` → `done`. Two more states are `recording`, for a story without live English, and `failed`. Each has its own words on the screen.

## From a sentence to a page

Files: `lib/session/story.ts`, `lib/book/assembler.ts`, `lib/book/editor.ts`

1. Sign-Speak sends the final text as segments: the words, their start and their end. A signer who rests after each sentence gets one segment for each. The times count from `slr.start`.
2. The app adds the time between the start of the recording and `slr.start`, and 250 ms more. In our live runs the times came about that much too early.
3. Each clip gets 300 ms of room on both sides and stays inside the video.
4. The segments are sorted by time. Each one becomes a page. **Make two pages** cuts a page that holds two sentences.

Only final text becomes pages. If it does not come within 30 seconds after Stop, the book is saved with its video, and the whole video is translated.

A page keeps what each person did apart:

| Field | Who writes it |
|---|---|
| `irisText`, `irisAgain` | IRIS 5, first and second reading |
| `approvedText` | The pencil line. It starts as `irisText`, and a person can change it |
| `authorCheck`, `authorSaw` | The student's answer, and the English they answered about |
| `approved` | The teacher |
| `inkText` | The student: their own sentence |

Because `authorSaw` is stored, an answer counts only for the words the student saw. When a teacher changes the English after an answer, the student is asked again. A page that the student says no to cannot be approved.

The rules of every change stand in one function, `applyChange` in `lib/book/editor.ts`. The one exception is the merge of the student's writing from two tabs, in `lib/book/saveQueue.ts`. `applyChange` also works out the status of the book: approved means that every page is.

## The second reading

![Two readings of one story: the live reading and the reading of the whole video meet on the page, and the student picks.](diagrams/two-readings.svg)

Files: `components/useSecondReading.ts`, `lib/batch/batchClient.ts`, `lib/book/readings.ts`

IRIS 5 reads a live story twice: live with `iris.5.view`, then the whole video with `iris.5.gaze`. The second reading starts when the live one has brought its final text. A mistake is hard to see in one sentence. Two sentences that differ show the student where to look.

In our test, 11 live runs with clips of Sign-Speak's avatar, the two readings differed on 19 of the 22 pages that needed a change.

1. When the book opens on **Check**, the browser uploads the video to `tmp/` in our store, and our server asks Sign-Speak to read it. The student can go on meanwhile.
2. The browser asks for the result after 2 seconds, then at growing distances up to 5 seconds, for at most 5 minutes.
3. The copy is deleted as soon as the reading ends, also when it fails or the tab is closed. The daily sweep takes anything left behind.
4. Each new sentence goes to the page that shares most of its time. A sentence that covers two pages goes to neither, because the two readings cut the story differently there.
5. Capitals, punctuation, short forms and the way a number is written do not count as a difference (`sameWords`).
6. Where the words differ, the student sees both and answers **Which one did you sign?** Neither sentence is offered as the better one.
7. A sentence that fits no page is offered as a new page.

What a person wrote before the second reading arrives stays theirs. The book notes that the reading has started before the upload begins, so a reload does not pay for it twice.

## Saving with two tabs open

Files: `lib/book/saveQueue.ts`, `lib/book/store.ts`, `lib/book/storeClient.ts`

A student and a teacher can have the same book open in two tabs of one browser. A tab never saves its own copy of the book. It saves **the change**:

1. The change appears on the screen at once and joins a queue.
2. The queue reads the book as it is stored now, makes the change on it and writes it back, all in one IndexedDB transaction.
3. A page is found by its id, so a change reaches it even when its place in the book has moved.
4. An approval, an answer or a pick counts only when the stored words are the words that were on the screen.
5. A `BroadcastChannel` tells the other tabs, and they show the new state.

The student's writing has a rule of its own: it is never dropped and never written over. If two tabs write in the student's box, both texts stay. If a teacher merges or deletes the page meanwhile, the words move to the page that shows that signing now.

Words typed in the last moment before a tab closes are kept in `localStorage` and put into their page when the book opens again.

## Uploads on a school network

File: `lib/batch/batchClient.ts`. The second reading, uploaded videos and family links all use it.

- **The number is real.** Chromium takes 2 MB of a plain file at once, so a counter could say 80% while nothing has left the device. The app gives the file to the browser in pieces of 64 KB and counts those.
- **Old connections work too.** Counting needs HTTP/2. When a school filter speaks only HTTP/1.1, the app gives the counted way up within 4 seconds and sends the file the ordinary way.
- **What nobody waits for is stopped.** Leaving the page during a translation cancels the job at Sign-Speak and deletes the copy. These requests outlive the tab (`keepalive`).

`npm run smoke:progress` goes through this with a store that is fast, slow, stands still or speaks only HTTP/1.1.

## Repairing video in the browser

Browsers record video in a form that other programs read badly. Three repairs run on the device. None of them encodes a picture again, so they lose no quality.

| Repair | File | When | What it does |
|---|---|---|---|
| **Signed part** | `lib/capture/recordedMp4.ts` | Before a recording goes to Sign-Speak | Leaves out the wait before **Sign now**, from the last whole picture before the signing. Moves pictures apart that carry the same time. Without this, sentence times came back shifted, and one recording was refused |
| **Ordinary MP4** | `lib/share/ordinaryMp4.ts` | Before a book is shared | Chrome records an MP4 in pieces, without its length or an index in front. The copy has both, so a player can jump to every page. It uses `mediabunny`, loaded only at this moment |
| **WebM length** | `lib/capture/seekable.ts` | Before a WebM recording is saved | Writes the length into the file, so a page's clip can be found |

If a repair cannot be made, the original file is used.

## Three more parts

- **The sample signer is a camera to the app.** `lib/capture/clipStream.ts` turns a video into a camera stream. So the sample goes through the same recorder, live connection and book as a person.
- **The player checks its jumps.** `lib/clipPlayer.ts` looks whether a jump to a page has really arrived. It tells a lost connection from a format that the browser cannot play, and the screen says which one it is.
- **The QR code is made in the app.** `lib/share/qr.ts` is a small encoder of our own. No other service sees the family link for it.

## The family link

Files: `lib/share/shareClient.ts`, `lib/share/shareStore.ts`, `lib/share/shareCore.ts`, `lib/share/sweep.ts`, `app/s/[id]/page.tsx`

**Making it.** Sharing opens when the teacher has approved every page.

1. The browser sends the book to `POST /api/share`. The server checks every field and writes `book.json`, then `meta.json`, under `shares/<id>/`.
2. It answers with the address and a revoke token. The store keeps only a SHA-256 hash of that token.
3. The browser uploads the video to `shares/<id>/video`. The server allows this upload only with the revoke token.

The link shows the book as it was at that moment. It holds what a page shows. AI text that a person has replaced, the student's answer to each page and their unfinished writing stay on the device. The family sees only whether the student said yes to every page.

**The address is the key.** It has 128 random bits. A family page tells search engines to stay away and tells other sites nothing about its address (`Referrer-Policy: no-referrer`). The preview of a link in a message has no title, no name and no sentence.

**Ending it.** A link ends in one of three ways:

| How | What happens |
|---|---|
| Seven days pass | The page says that the book is no longer shared. The next daily sweep deletes the files |
| **Stop sharing** | The three files are deleted. The page is gone at once, and the video follows within about two minutes, when Vercel's cache has let go of it |
| The upload is stopped or the tab is closed halfway | The app takes the link back. If the network is gone, it remembers the link on the device and tries again later |

**The daily sweep** (`GET /api/cron/sweep`, 04:00 UTC, set in `web/vercel.json`) deletes ended links, and temporary copies older than an hour.

## Limits

All of these stand in `lib/config.ts`.

| What | Limit |
|---|---|
| One story | 3 minutes |
| One recording, with the wait before the story | 4 minutes 50 seconds |
| An uploaded video | MP4, MOV or WebM, 100 MB, 5 minutes |
| A shared book | 200 pages, 2,000 characters a page |
| A name on the cover | 40 characters |
| A family link | 7 days |

The hourly limits of the server are in [API.md](API.md#hourly-limits).

## Guards

- **Secrets stay on the server.** `lib/env.ts` imports `server-only`, so a build that pulls it into browser code fails.
- **Consent first.** No video goes to Sign-Speak before the person has agreed. The server checks this too, and answers 403 without the consent header.
- **Other websites are kept out.** A `POST` or `DELETE` that does something needs an `Origin` that matches the host. Stopping a family link also needs its revoke token.
- **Hourly limits.** Each server instance counts per network address, and live starts and translations also in total.
- **Off switches.** Translation, sharing and uploads can each be turned off with an environment variable.
- **Browser rules** (`lib/securityHeaders.ts`). No other site can show the app in a frame. The app may ask for the camera, and never for the microphone or the location.
- **Quiet logs.** Our log lines hold a route, a status, an error code, a request number or the name of a missing setting. They never hold a story, a video address, a pass or an IP address.
