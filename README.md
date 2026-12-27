<p align="center">
  <img src="docs/diagrams/signstory.svg" alt="SignStory. A book you sign and write." width="850">
</p>

A Deaf student signs a story in American Sign Language (ASL). An AI, Sign-Speak IRIS 5, drafts the English in **pencil**. The student writes each page in their own words, in **ink**. The family opens the book from a link, and every page plays the signing.

**[Open SignStory](https://signstory-book.vercel.app)**. The sample book on the first screen needs no camera and no account. To sign your own story, use Chrome or Edge on a computer with a camera. The family can read on a phone.

![The first screen of SignStory: the sample book "The Day Rocky Ran Away" lies open. On the left page is the signing, on the right page the draft in pencil and a box to write the page in ink.](docs/screenshots/first-screen.png)

<sub>The first screen, with the sample book. The sample signer is a computer-made avatar.</sub>

[How it works](#how-it-works) · [Two readings](#iris-5-reads-a-live-story-twice) · [Features](#features) · [Architecture](#architecture) · [Getting started](#getting-started) · [User guide](docs/USER_GUIDE.md)

## What is SignStory?

SignStory is a web app for Deaf students, aged 13 and over, who sign in ASL and are learning to write English.

- **The student** gets a book that starts from their own signing, and writes its English in their own words.
- **The teacher** sees the signing and the English side by side, and checks only the English.
- **The family** can follow the story, with the signing on every page and the English beside it.

The signing is the original. The English stands beside it.

## The problem

More than 90% of deaf children are born to hearing parents ([NIDCD](https://www.nidcd.nih.gov/health/statistics/quick-statistics-hearing)). A story in ASL can be hard to follow for a grandparent who does not sign. English beside the signing lets them read along.

Writing that English is work of its own. Some Deaf students tell a story in ASL first and then write it in English, a second language with its own grammar. One published curriculum works this way: students film a story in ASL, revise it, and then write it in English ([Herzig, *Odyssey*, 2017](https://files.eric.ed.gov/fulltext/EJ1143232.pdf)). To put English next to the signing by hand, someone has to watch the video, write down each sentence and find its place.

An AI can make that first draft. But look at one page of our sample story, signed by a computer-made avatar. A cousin finds Rocky, the lost dog. IRIS 5 read the same signing twice:

> My cousin Thea found **her** under the bridge.<br>
> My cousin Thea found **him** under the bridge.

Both are good English. ASL points, and English has to say "he" or "she". Only the signer can know which one is right, so the signer has to be the one who decides.

## The idea: pencil and ink

**The AI gets a pencil. The student gets the pen.**

| | Who wrote it | What it means |
|---|---|---|
| **Pencil** | IRIS 5, or a person who corrected the draft | A draft that people check. A label says who wrote it |
| **Ink** | Only the student | Their own sentence, in their own book |

You can see at a glance whose English you are reading. No AI writes, corrects or scores what the student writes.

## How it works

![The way of one story in five steps: Sign, Check, Review, Write, Share. The English stands in pencil until the student writes it in ink.](docs/diagrams/user-flow.svg)

1. **Sign.** A story can be up to 3 minutes long. The first draft appears while the student signs, and the full English comes after Stop. The story becomes pages, and each page plays its own part of the video.
2. **Check.** The student plays a page and answers: *Is this what you signed?* Where two readings differ, they pick one, or neither.
3. **Review.** The student hands the laptop to the teacher, who corrects and approves the English. When the teacher changes a sentence that the student has answered, the app asks the student again.
4. **Write.** The student writes the page their way, and can then compare it with the checked English. Words that are in both are marked. There is no score.
5. **Share.** Student and teacher make the family link together, on the same laptop.

There are two more ways to begin: upload a signed video, or make a book without AI.

![Write, on a blue desk: the student's sentence in ink above the checked English in pencil. Words in both are marked.](docs/screenshots/write.png)

<sub>Write, with the sample story. Ink stands above pencil. The signer is a computer-made avatar, and the sentence in ink is our own example.</sub>

## IRIS 5 reads a live story twice

A mistake is hard to see in one good sentence. Two sentences that differ show the student where to look.

IRIS 5 reads the story live, while the student signs. After Stop, it reads the whole video again with another of its models. The app lines both up by time and compares the words. Capitals, punctuation and short forms do not count as a difference.

![Check: page 3 shows both sentences, "found her under the bridge" and "found him under the bridge", and asks: Which one did you sign?](docs/screenshots/check.png)

<sub>The question on page 3. Both sentences are what IRIS 5 returned for the sample story, signed by a computer-made avatar.</sub>

We tested this with stories that we wrote for the avatar, so we could compare every page with our own sentences. In our test, 11 live runs with clips of Sign-Speak's avatar, the two readings differed on 19 of the 22 pages that needed a change. A difference becomes a question, and the student answers it.

[The two readings, step by step](#architecture)

## Features

<img src="docs/screenshots/family-phone.png" alt="The family page on a phone: the signing, and under it the sentence in ink." width="30%" align="right">

- **Draft while you sign.** The student sees that the signing arrives, and can hide the English if it distracts them.
- **Each page plays its own signing.** Also slowly, or again and again. No searching in a long recording.
- **The student's no counts.** A page that the student says no to cannot be approved until its English changes.
- **Pages by hand.** Add a page for signing that has none, cut a page in two, or leave a page in ASL without English.
- **Write and compare.** The checked English is covered until the student has written, or asks to see it. So the sentence can be their own.
- **A link for the family.** It opens on a phone without an account. It ends after 7 days, or when you press Stop sharing.
- **The recording does not wait for the network.** It starts before the live connection. If that connection breaks, the whole video is translated instead.
- **Ways through a school network.** Where only port 443 is open, live video can take a relay. An upload shows real progress, and works over an old HTTP/1.1 connection too.
- **Words for every state.** The screen says in words when it waits, saves or has a problem, never only by colour or sound. The steps of a book work by keyboard.
- **Books stay with the student.** They are saved in the browser, with no account and no database of students.

<sub>In the picture: the family page of the sample book. The signer is a computer-made avatar, and the sentence is our own example.</sub>

<br clear="right">

## Architecture

![System architecture: the app in the browser, the SignStory server and Vercel Blob on Vercel, and Sign-Speak IRIS 5 for live video and whole videos.](docs/diagrams/system-architecture.svg)

**What runs where.** Live video goes from the browser to IRIS 5 over WebRTC and never passes through our server. The server holds the secret key and hands the browser a pass that is good for 60 seconds.

![One story, two readings: the live reading, the reading of the whole video, and the student's pick, step by step between browser, server, IRIS 5 and storage.](docs/diagrams/two-readings.svg)

**One story, two readings, step by step.** Raspberry lines are video. The secret key is used only between our server and IRIS 5.

![Data flow: the camera, the book on the device, the temporary copy for the second reading and the shared book, each with how long it stays.](docs/diagrams/data-flow.svg)

**Where the video goes, and how long it stays.** The book lives on the student's device. The copy for the second reading is deleted after that reading.

![Component architecture: the modules of web/src in the browser and on the server, and which one uses which.](docs/diagrams/component-architecture.svg)

**How the code is cut.** The rules of a book are plain functions in `lib/book`, apart from the screens and the network.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the live connection and its settings, how signing becomes pages, two tabs with one book, uploads on a school network, and the video repair in the browser.

## Technology

| Part | What we use | Why |
|---|---|---|
| **AI** | Sign-Speak IRIS 5: `iris.5.glance` for the draft, `iris.5.view` for the final sentences, `iris.5.gaze` for whole videos | It reads ASL live and as a video. It is the only AI in the app |
| **App and server** | Next.js 16, React 19, TypeScript, Tailwind CSS 4 | Screens and server routes in one project |
| **Live video** | WebRTC and `MediaRecorder` | The student signs into the live connection and into a recording at the same time |
| **Books on the device** | IndexedDB, with `idb` | It holds whole videos and needs no account |
| **Video files** | Our own MP4 repair, `mediabunny`, `fix-webm-duration` | They repair recordings on the device without encoding a picture again |
| **Hosting and files** | Vercel, Vercel Blob, one daily Vercel cron job | The browser uploads big videos straight to the store |
| **Tests** | Vitest, Playwright, axe-core | Rules, real browser runs, and accessibility checks |

## Getting started

You need **Node.js 22.18** or newer, and **Chrome or Edge** on a computer with a camera.

```bash
git clone https://github.com/duongnq2798/signstory-app.git signstory
cd signstory/web
cp .env.example .env.local      # then put your own values in, or leave a value empty
npm ci
npm run dev
```

Open <http://localhost:3000>. The sample book and **Make a book without AI** work without a key. For the rest, fill in:

| Variable | Needed for |
|---|---|
| `SIGN_SPEAK_API_KEY` | Live signing and whole videos |
| `BLOB_READ_WRITE_TOKEN` | The second reading, uploads and family links (a public Vercel Blob store) |
| `CRON_SECRET` | The daily clean-up. Any long random text |

`.env.local` is ignored by git. Never put a key in browser code.

```bash
npm test                        # 1,858 unit tests, without a key and without a network
npm run lint
npm run build && npm start      # the production build; stop npm run dev first
```

Scripts for a real browser go through every step of a book. We also ran the app against the real Sign-Speak service and our real file store. [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) has every command, every setting and the steps for Vercel.

## Project structure

```text
web/
  src/app/              the screens, and the server routes under api/
  src/components/       the parts of the screens
  src/lib/session/      one live story, from Start to Stop
  src/lib/signspeak/    everything that talks to Sign-Speak
  src/lib/capture/      camera, recorder, video repair
  src/lib/batch/        uploads and the second reading
  src/lib/book/         pages, answers, review, writing, saving
  src/lib/share/        family links
  src/lib/server/       checks and limits of the server routes
  scripts/              browser tests and tools
docs/                   guides, diagrams, screenshots, and the scripts that make the pictures
```

## API

The server routes serve the app's own pages. All of them are in [docs/API.md](docs/API.md), with examples, answers and errors.

- `POST /api/realtime/session`: a pass for one live session
- `POST /api/translate`, `GET` and `DELETE /api/translate/[id]`: read a whole video, follow it, cancel it
- `POST /api/blob/upload`, `DELETE /api/blob/tmp`: allow one upload, delete the temporary copy
- `POST /api/share`, `DELETE /api/share/[id]`: make a family link, stop it
- `GET /api/cron/sweep`: the daily clean-up, with a secret

## Security and reliability

- **The secret key stays on the server.** A build that pulls it into browser code fails.
- **Consent first.** Before a video goes to Sign-Speak, the app says that Sign-Speak may keep it and use it to train its AI, and the person has to agree. The server starts no reading without that answer.
- **Parents of students under 18.** The app asks twice whether they agree: to Sign-Speak's two documents before the first signing, and again before a book is shared.
- **Other websites are kept out.** The server refuses a request from another website that would start, stop or delete something. Live sessions, translations, uploads and links have hourly limits. Translation, sharing and uploads can each be switched off.
- **Private links.** The address of a family link has 128 random bits. Stopping a link needs a second secret, and the store keeps only its hash. Search engines are asked to stay away, and the preview in a message shows no name and no sentence.
- **Camera only.** The app never asks for the microphone, and no other site can show the app in a frame.
- **Quiet logs.** Our log lines never hold a story, a video address, a pass or an IP address.
- **Two tabs, one book.** Each tab saves its change, not its whole copy. When two tabs write in the student's box, both texts stay.

## Roadmap

**Completed**

- Live signing with a draft, and a second reading of the whole video
- Check, Review, Write and Share, with pencil and ink
- Video upload, and books without AI
- Family links that end, and a daily clean-up

**Next**

- A Listen button on the family page, so that hearing relatives can also hear the English
- Teachers can choose to send their corrections to Sign-Speak, to help improve the recognition
- Answers in ASL for other school subjects, with the English beside them

## Contributing

1. Set up the project with [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), and work on a branch of your own.
2. Put a unit test beside the file you change.
3. Before a pull request, run in `web/`: `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, `npm test` and `npm run build`. [ci.yml](.github/workflows/ci.yml) lists the same steps.
4. Use made-up stories and test pictures. Never add a key or a video of a person.

The diagrams and screenshots are made by scripts: [docs/diagrams/make.mjs](docs/diagrams/make.mjs) and [docs/screenshots/make.mjs](docs/screenshots/make.mjs).

## Related work

- **[VL2 Storybook Apps](https://vl2storybookapps.com/)** and the Storybook Creator (Gallaudet University): storybook apps in ASL and English.
- **[World Around You](https://www.rit.edu/ntid/news/rit-ntid-multilingual-platform-world-around-you-earns-2022-zero-project-award)** (RIT/NTID): an open library of signed stories with written text.
- **[RISE eBooks](https://works.swarthmore.edu/fac-linguistics/185)** (Gallaudet University and Swarthmore College): picture books with sign language videos, for reading together.
- **[Creating the Narrative Stories](https://files.eric.ed.gov/fulltext/EJ1143232.pdf)** (Melissa Herzig, *Odyssey*, 2017): a curriculum in which students film stories in ASL, revise them and write them in English.
- **Strategic and Interactive Writing Instruction (SIWI):** research on teaching writing.

What SignStory adds: the first draft comes from the student's own signing, page by page, each beside its part of the video. Two readings show the student where to look, and pencil and ink show who wrote what.

## Credits

- Built by **Duong** (team representative) and **Khanh** for The IRIS 5 Hackathon: Build with Sign-Speak, December 2026.
- We began on December 21, 2026 in the team's own repository. This one is a copy of the app and its guides, made for readers.
- Sign language recognition, and the computer-made avatar in the sample book: **Sign-Speak**.
- Video files: [mediabunny](https://mediabunny.dev) (MPL-2.0) and fix-webm-duration (MIT).
- Next.js, React and Tailwind CSS (MIT), idb (ISC), the Vercel Blob library (Apache-2.0).
- Typefaces: Zilla Slab and Rethink Sans (SIL Open Font License). Some icons: Lucide (ISC).
