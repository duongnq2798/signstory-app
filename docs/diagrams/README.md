# Diagrams

Five pictures, one question each.

| File | The question it answers |
|---|---|
| [user-flow.svg](user-flow.svg) | Whose turn is it, and what does a page look like then? |
| [system-architecture.svg](system-architecture.svg) | What runs where, and where does the secret key stay? |
| [two-readings.svg](two-readings.svg) | How does one live story get two readings? |
| [data-flow.svg](data-flow.svg) | Which copies of the video and the words are there, and how long does each one live? |
| [component-architecture.svg](component-architecture.svg) | Which module of `web/src` uses which? |

[signstory.svg](signstory.svg) is the name at the top of the project's README. The same script makes it.

## Make them again

All words and places stand in [make.mjs](make.mjs). Change them there, then run this from the root of the repository:

```bash
cd web
npm ci
npm run build
node ../docs/diagrams/make.mjs
```

The build is needed once: the script takes the two typefaces of the app out of it and puts them into every picture. The still of the sample signer, a computer-made avatar, comes from `web/public/sample`. It needs Node 22 or newer and no package beyond those of `web/`. It stops with a message when words do not fit their box, lie on a line or on other words, or are smaller than 13 px at the width GitHub shows.

## What the colours mean

They are the colours of the app. Sky, lime and peach are the desks of the student, the teacher and the family. Raspberry is the signing. Grey is pencil, the AI's draft. Black is ink.

The typefaces are Zilla Slab and Rethink Sans, both under the SIL Open Font License. The shapes of the pencil and the check mark are from Lucide (ISC licence).
