# Development

For developers who want to run SignStory on their own computer, change it, test it or deploy it.
Start with [Set up](#set-up). Everything after it is for looking up.

## Set up

You need:

- **Node.js 22.18 or newer.** We use Node 24.
- **Chrome or Edge** on a computer with a camera.
- **A Sign-Speak API key**, for live signing and whole videos. The first screen, the sample book and **Make a book without AI** work without one.
- **A public Vercel Blob store**, for the second reading, uploads and family links.
- **`ffmpeg` on the PATH**, for most browser tests.

```bash
git clone https://github.com/duongnq2798/signstory-app.git signstory
cd signstory/web
cp .env.example .env.local      # then put your own values in .env.local
npm ci
npm run dev
```

Open <http://localhost:3000>. To try live signing, choose **Sign a story**, read where the video goes, tick the box, press **Continue** and allow the camera.

`.env.local` is ignored by git. Never put a key in browser code, or in a variable that starts with `NEXT_PUBLIC_`.

The commands are for bash. On Windows use Git Bash. In PowerShell, set a variable first: `$env:BASE_URL="http://localhost:3100"; npm run smoke:home`.

The browser tests use Playwright's own Chromium. Get it once with `npx playwright install chromium`.

## Environment variables

The server reads them from `web/.env.local`, or from the Vercel project. Restart the server after a change; on Vercel, deploy again.

| Variable | Needed for |
|---|---|
| `SIGN_SPEAK_API_KEY` | Live translation and whole videos. A secret key that starts with `s8k_sk_` |
| `BLOB_READ_WRITE_TOKEN` | The second reading, uploads and family links |
| `CRON_SECRET` | The daily clean-up. Any long random text |
| `SIGN_SPEAK_BATCH_API_KEY` | Optional. A second key for whole videos, so they can be told apart from live sessions and stopped on their own. Leave it out, or give a full secret key (`s8k_sk_...`): a wrong value turns off live translation too |

When one of the first three is empty, or a Sign-Speak key does not start with `s8k_sk_`, the server writes the name of the variable to the log at the start. Only the parts that need it are off. Replace or empty every `replace_me` value: the server takes it for a real one.

**Off switches.** Set one to `1` to turn that part off. Books on the device and existing family links go on working, and a link can still be stopped.

| Variable | Turns off |
|---|---|
| `TRANSLATION_OFF` | Live and whole-video translation. The app says so |
| `SHARE_DISABLED` | New family links |
| `UPLOAD_DISABLED` | All new uploads, so also new family links |

**Hourly limits.** Whole numbers from 1 to 100,000. Anything else means the default. What they protect is in [API.md](API.md#hourly-limits).

| Variable | Default |
|---|---|
| `LIVE_LIMIT_PER_IP_HOUR` | 40 |
| `TRANSLATE_LIMIT_PER_IP_HOUR` | 60 |
| `UPLOAD_LIMIT_PER_IP_HOUR` | 60 |
| `SHARE_LIMIT_PER_IP_HOUR` | 40 |
| `REVOKE_LIMIT_PER_IP_HOUR` | 40 |
| `FAMILY_LIMIT_PER_IP_HOUR` | 120 |
| `TMP_DELETE_LIMIT_PER_IP_HOUR` | 120 |
| `POLL_LIMIT_PER_IP_HOUR` | 4,000 |
| `LIVE_LIMIT_GLOBAL_HOUR` | 120 |
| `TRANSLATE_LIMIT_GLOBAL_HOUR` | 120 |

One translation takes one upload, one delete and up to 62 polls. When you raise `TRANSLATE`, raise `UPLOAD`, `TMP_DELETE` and `POLL` too, and keep `POLL` at 65 times `TRANSLATE` or more.

## Commands

All commands run from `web/`.

### Every day

| Command | Does |
|---|---|
| `npm run dev` | Starts the app for development, with the developer pages under `/dev` |
| `npm run build` | Builds for production. Needs no key |
| `npm start` | Starts the built app. `npx next start -p 3100` uses another port |
| `npx next typegen` | Writes the types of the routes. Run it once in a fresh copy, before `tsc` |
| `npx tsc --noEmit` | Checks the types |
| `npm run lint` | Checks the code style |
| `npm test` | Runs the 1,858 unit tests in 128 files. They need no key and no network |
| `npm run test:watch` | The same, again after every change |
| `node scripts/forbidden-strings.mjs` | Looks for words that the app and the READMEs must never use |

`.github/workflows/ci.yml` lists the same steps as a GitHub workflow: install, types, lint, unit tests and build, on Node 22 and without a secret.

### Browser tests that cost nothing

Each one opens the app in a real browser. Start the app first. They use `http://localhost:3000`, or the address in `BASE_URL`:

```bash
BASE_URL=http://localhost:3100 npm run smoke:home
```

The stories in them are made up, the clips are test pictures, and a stand-in answers for Sign-Speak and the file store, unless the table says otherwise.

| Command | What it goes through | Also needs |
|---|---|---|
| `npm run smoke:home` | A first visit by keyboard only: play the sample book, write a sentence in ink, turn the pages, open the family page | |
| `npm run smoke:session` | From Start to a book: when to sign, a busy or refused service, leaving, a blocked camera, the time limits, the second reading, `/record` and `/sample` | `ffmpeg` |
| `npm run smoke:check` | The student's turn, on a laptop and a phone: three answers, own words, two readings, a page added by hand, the name for the cover, and an upload that ends as a book | `ffmpeg` |
| `npm run smoke:review` | The teacher's turn: approve, edit, ask the student again, two readings, merge, delete, add. Also the clip player, and another translation of the whole video | `ffmpeg` |
| `npm run smoke:write` | The student writes in pencil and ink, compares, and finds everything again after a reload | `ffmpeg` |
| `npm run smoke:frame` | From step to step with the buttons, Back and Forward: the frame stays and no word is lost | `ffmpeg` |
| `npm run smoke:share-screen` | Sharing: the ticks, a refused share, leaving halfway, copying and stopping the link, a book that has changed | `ffmpeg` |
| `npm run smoke:progress` | An upload to a store that is fast, slow, stands still or speaks only HTTP/1.1, and a share left halfway | `ffmpeg`, `openssl` |
| `npm run smoke:read` | Reading a book as the student and as the family: buttons, arrow keys, Back, without a script, an old link, a link preview | `ffmpeg`, and an app [started for it](#the-app-for-smokeread) |
| `npm run smoke:seek` | Records a clip in Chromium and jumps to a time in it | `npm run dev` |
| `npm run smoke:share` | The real file store: shares a book, opens the family page at phone size, stops the link, looks again | `ffmpeg`, a real `BLOB_READ_WRITE_TOKEN` and `CRON_SECRET` in `.env.local` |
| `npm run audit` | Opens every screen in every state at four window sizes, and looks for problems with layout and accessibility. `npm run audit -- check write` takes only those screens | `ffmpeg` |

`smoke:check` and `smoke:session` can run one part: `SCENARIO=busy npm run smoke:session`. The names stand under `SCENARIOS` in each script.

#### The app for smoke:read

```bash
npm run build
VERCEL_BLOB_API_URL=http://localhost:3341 BLOB_READ_WRITE_TOKEN=vercel_blob_rw_mocked_mocked FAMILY_LIMIT_PER_IP_HOUR=100000 npx next start
npm run smoke:read              # in a second terminal
```

### Commands that use Sign-Speak credit

They call the live service with the key in `.env.local`. Use only clips whose signer has agreed.

| Command | What it does | Cost |
|---|---|---|
| `npm run smoke:sign` | Goes from the sign screen to a saved book, with a fake camera | A few cents |
| `npm run smoke:realtime` | The same live connection on the page `/dev/realtime`. Needs `npm run dev` | A few cents |
| `npm run smoke:upload -- clip.mp4` | Sends a video through the upload page. `--expect-empty` is for a clip without signing | About $0.05 a clip |
| `npm run eval -- iris.5.view clip1.mp4 clip2.mp4` | Translates clips as whole videos and writes a CSV to label by hand | By the length of the clips |
| `npm run spike:batch -- clip.mp4` | Checks that Sign-Speak can read a video from our store | About $0.30 a minute of video |

`npm run watch:credit` prints what the account has spent. It needs the key and is free.

## How the tests are built

- **Unit tests** stand beside the file they test (`store.ts`, `store.test.ts`) and run in Node with Vitest. IndexedDB comes from `fake-indexeddb`. Sign-Speak and Vercel Blob are always replaced by stand-ins.
- **Route tests** call the exported `POST`, `GET` or `DELETE` with a real `Request`. `src/test/requests.ts` makes the three kinds that matter: from our own page, with consent, and from another site.
- **Browser tests** are scripts in `web/scripts`. `scripts/lib/seed.mjs` puts a book into the browser, `testClip.mjs` makes a clip with a time code in the picture, and the `mock*.mjs` files play the services. So a test can see that a clip stops at the end of its page.
- **What a test prints** is names, numbers, true and false. Never a key, an address of a link or a person's story.

**With the real services.** On December 26, 2026 we ran the app against Sign-Speak IRIS 5 and our Vercel Blob store: live signing with clips of Sign-Speak's computer-made avatar and with a public health video of a certified interpreter. About two minutes of that video, uploaded, became a book of 6 pages.

**When a browser test fails and the app is fine:**

- `npm run dev` compiles a page when it is first opened. Open the pages once before the run, or test a build.
- The family page allows 120 views an hour, and one `smoke:share` uses 6. A restart of the server sets the count back.
- `smoke:share` looks for the video 70 seconds after the link was stopped. A `200` there is normal: Vercel's cache lets go of it within about two minutes.

## Deploy to Vercel

1. Make a Vercel project from this repository and set its **Root Directory** to `web`. The daily clean-up in `web/vercel.json` depends on it.
2. Choose Node.js 22 or 24.
3. Connect a **public** Blob store. `BLOB_READ_WRITE_TOKEN` comes with that connection.
4. Set `SIGN_SPEAK_API_KEY` and `CRON_SECRET` for Production.
5. Deploy: push to the branch that Vercel follows, or run `npx vercel deploy --prod` in the root folder of the repository. `.vercelignore` there leaves out everything but the app.
6. Check the address from a computer that is not signed in to Vercel. Start in the root folder of the repository:

```bash
cd web
BASE_URL=https://your-address.example node scripts/check-deploy.mjs
```

This check is free. It asks whether the pages open, the browser rules are there, the server refuses what it must refuse, and no secret stands in a script.

## Good to know

- This is Next.js 16. Read the guide in `node_modules/next/dist/docs/` before you use an API from memory.
- Settings of the live connection and all limits of the app stand in `src/lib/config.ts`.
- The pages under `/dev` answer 404 in a production build.
- How the parts fit together: [ARCHITECTURE.md](ARCHITECTURE.md). The server routes: [API.md](API.md).
