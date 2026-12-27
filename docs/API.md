# API

For developers who work on the server routes of SignStory, or on the browser code that calls them.
Every route in `web/src/app/api` is here: who may call it, what it takes, what it answers, and what can go wrong.

| Route | Does |
|---|---|
| [`POST /api/realtime/session`](#post-apirealtimesession) | Gives a pass for one live session |
| [`POST /api/translate`](#post-apitranslate) | Starts the translation of a whole video |
| [`GET /api/translate/[id]`](#get-apitranslateid) | Says how far a translation is |
| [`DELETE /api/translate/[id]`](#delete-apitranslateid) | Cancels a translation |
| [`POST /api/blob/upload`](#post-apiblobupload) | Allows one upload to the file store |
| [`DELETE /api/blob/tmp`](#delete-apiblobtmp) | Deletes the temporary copy of a video |
| [`POST /api/share`](#post-apishare) | Makes a family link |
| [`DELETE /api/share/[id]`](#delete-apishareid) | Stops a family link |
| [`GET /api/cron/sweep`](#get-apicronsweep) | Deletes what is over, once a day |

## Rules for every route

**Who may call.** There are no accounts and no API keys for callers. The routes serve the app's own pages:

- Every `POST` and `DELETE` that does something needs an `Origin` header that matches the host, or it answers `403 forbidden_origin`. So does a `Sec-Fetch-Site` header other than `same-origin`. A browser sends both by itself.
- What leads to Sign-Speak also needs the header `x-signstory-consent: 2024-04-09`. The app sends it after the person has agreed. The date is the version of Sign-Speak's documents (`web/src/lib/consentTerms.ts`). Without it the answer is `403 consent_required`.

**Errors.** Every error has the same shape. `code` is for the program. `message` is a fixed English sentence and never holds text from another service.

```json
{ "error": { "code": "consent_required", "message": "Please accept the terms first." } }
```

**Caching.** Every answer of these routes carries `Cache-Control: no-store`.

### Hourly limits

A spent limit answers `429` with a `Retry-After` header in seconds. The counts live in the memory of each server instance.

| Route | For one network address | In total, per instance | Code |
|---|---|---|---|
| `POST /api/realtime/session` | 40 | 120 | `rate_limited`, `busy` |
| `POST /api/translate` | 60 | 120 | `rate_limited`, `busy` |
| `GET /api/translate/[id]` | 4,000 | | `rate_limited` |
| `DELETE /api/translate/[id]` | 4,000, counted apart from `GET` | | `rate_limited` |
| `POST /api/blob/upload` | 60 | | `rate_limited` |
| `DELETE /api/blob/tmp` | 120 | | `rate_limited` |
| `POST /api/share` | 40 | | `rate_limited` |
| `DELETE /api/share/[id]` | 40 | | `rate_limited` |
| The family page `/s/[id]` | 120 | | shows a page with the waiting time |

Every number can be changed with an [environment variable](DEVELOPMENT.md#environment-variables).

### Try it

The examples use a server on your own computer. The `Origin` must be the same address.

```bash
BASE=http://localhost:3000
CRON_SECRET=...                 # the value from your .env.local, for the clean-up
```

Put your own values in the places with `<...>`: `<store>` is the id of your own Blob store, `<file>` the name of a file that you uploaded, `<job>` the id that `POST /api/translate` gave you.

## Live translation

### POST /api/realtime/session

Asks Sign-Speak for a pass that starts one live session within 60 seconds. The browser then opens the video call to Sign-Speak itself. The real key stays on the server.

- **Needs:** origin, consent. No body.

```bash
curl -X POST "$BASE/api/realtime/session" -H "Origin: $BASE" -H "x-signstory-consent: 2024-04-09"
```

`200`

```json
{ "clientSecret": "s8k_cs_x", "expiresAt": 1, "iceServers": [] }
```

`expiresAt` and `iceServers` are passed on from Sign-Speak. `"batchApart": true` is added when whole videos use a key of their own.

| Status | `code` | When |
|---|---|---|
| 402 | `credits_exhausted` | The Sign-Speak account has no credit left |
| 403 | `forbidden_origin`, `consent_required` | See [the rules](#rules-for-every-route) |
| 429 | `rate_limited` | This address has used its hour |
| 429 | `busy` | The total of the hour is used, or Sign-Speak is busy |
| 502 | `mint_failed` | Sign-Speak refused, or could not be reached |
| 503 | `translation_off` | `TRANSLATION_OFF=1` |
| 503 | `live_disabled` | A Sign-Speak key is missing or has the wrong form, live is turned off at Sign-Speak, or only the live key has no credit left |
| 504 | `mint_timeout` | No answer within 10 seconds |

## Whole videos

The browser does this in four steps: ask for an upload, upload to the store, start the translation, ask for the result. At the end it deletes the copy.

### POST /api/translate

- **Needs:** origin, consent.
- **Body:** `blobUrl`, the address of a file directly under `tmp/` in our own store. Any other address is refused.

```bash
curl -X POST "$BASE/api/translate" -H "Origin: $BASE" -H "x-signstory-consent: 2024-04-09" \
  -H "Content-Type: application/json" \
  -d '{"blobUrl":"https://<store>.public.blob.vercel-storage.com/tmp/<file>"}'
```

`200`

```json
{ "id": "job_1" }
```

| Status | `code` | When |
|---|---|---|
| 400 | `bad_request` | No `blobUrl`, or one that is not in our store |
| 400 | `unsupported_media` | Sign-Speak cannot read this format |
| 402 | `credits_exhausted` | No credit left |
| 403 | `forbidden_origin`, `consent_required` | See [the rules](#rules-for-every-route) |
| 429 | `rate_limited`, `busy` | See [the limits](#hourly-limits). `busy` also when Sign-Speak is busy |
| 502 | `translate_failed` | Sign-Speak refused, or could not be reached |
| 503 | `translation_off` | `TRANSLATION_OFF=1` |
| 503 | `translate_failed` | The key or the store is not set up |
| 504 | `translate_timeout` | No answer within 15 seconds |

### GET /api/translate/[id]

- **Needs:** only the id, 1 to 100 letters, digits, `_` or `-`.

```bash
curl "$BASE/api/translate/<job>"
```

`200`, with one of these:

```json
{ "status": "pending" }
```

```json
{ "status": "completed", "segments": [{ "id": "a", "startMs": 0, "endMs": 1000, "text": "hi", "status": "final" }] }
```

```json
{ "status": "failed", "code": "canceled" }
```

A job that failed still answers `200`: the question was answered. Times count in milliseconds from the start of the video that was sent. A video without signing is `completed` with an empty list.

| Status | `code` | When |
|---|---|---|
| 400 | `bad_request` | Not a valid id |
| 402 | `credits_exhausted` | No credit left |
| 429 | `rate_limited`, `busy` | This address has used its hour, or Sign-Speak is busy |
| 502, 503, 504 | `translate_failed`, `translate_timeout` | As for `POST /api/translate` |

### DELETE /api/translate/[id]

- **Needs:** origin.

```bash
curl -X DELETE "$BASE/api/translate/<job>" -H "Origin: $BASE"
```

`204` without a body. It is also `204` when the job has already ended or is unknown. The errors are those of `GET`, and `403 forbidden_origin`.

## The file store

### POST /api/blob/upload

Gives the browser a token for one upload, which then goes straight to Vercel Blob. The body is the one that Vercel's own client sends.

- **Needs:** origin. For a path under `tmp/` also consent, because that video goes on to Sign-Speak. The body is read first, so an unreadable one answers `400` also without an origin.

| `pathname` | `clientPayload` | The token allows |
|---|---|---|
| `tmp/<name>` | `null` | MP4, MOV or WebM up to 100 MB. The store adds random letters to the name. `<name>` starts with a letter or digit, then letters, digits, `.`, `_` or `-`, without `..`. The whole path has at most 200 characters |
| `shares/<id>/video` | `"{\"revokeToken\":\"…\"}"` | The one video type of that shared book, up to 100 MB |

```bash
curl -X POST "$BASE/api/blob/upload" -H "Origin: $BASE" -H "x-signstory-consent: 2024-04-09" \
  -H "Content-Type: application/json" \
  -d '{"type":"blob.generate-client-token","payload":{"pathname":"tmp/clip.mp4","clientPayload":null,"multipart":false}}'
```

`200`

```json
{ "type": "blob.generate-client-token", "clientToken": "vercel_blob_client_…" }
```

| Status | `code` | When |
|---|---|---|
| 400 | `bad_request` | Unreadable body, a path that is not allowed, a wrong revoke token, or a link that has ended |
| 403 | `forbidden_origin`, `consent_required` | See [the rules](#rules-for-every-route) |
| 429 | `rate_limited` | This address has used its hour |
| 502 | `upload_failed` | The store could not be asked about the shared book |
| 503 | `translation_off` | `TRANSLATION_OFF=1`, for a path under `tmp/` |
| 503 | `upload_failed` | The store is not set up, or `UPLOAD_DISABLED=1` |

### DELETE /api/blob/tmp

Deletes the temporary copy as soon as its reading has ended.

- **Needs:** origin.
- **Body:** `blobUrl`, with the same rule as `POST /api/translate`. So this route can never delete a shared book.

```bash
curl -X DELETE "$BASE/api/blob/tmp" -H "Origin: $BASE" -H "Content-Type: application/json" \
  -d '{"blobUrl":"https://<store>.public.blob.vercel-storage.com/tmp/<file>"}'
```

`204` without a body.

| Status | `code` | When |
|---|---|---|
| 400 | `bad_request` | Not an address under `tmp/` in our store |
| 403 | `forbidden_origin` | See [the rules](#rules-for-every-route) |
| 429 | `rate_limited` | This address has used its hour |
| 502 | `upload_failed` | The store did not delete it |
| 503 | `upload_failed` | The store is not set up |

## Family links

### POST /api/share

Puts the words of a book online for 7 days. The video follows with [`POST /api/blob/upload`](#post-apiblobupload).

- **Needs:** origin.
- **Body:** a shared book, at most 512 × 1,024 characters.

| Field | | |
|---|---|---|
| `title` | required | 1 to 80 characters, not only spaces |
| `videoMime` | required | `video/mp4`, `video/quicktime` or `video/webm` |
| `pages` | required | 1 to 200 pages |
| `pages[].text` | required | The pencil line, up to 2,000 characters. Empty only with `asl` |
| `pages[].startMs`, `endMs` | required | From 0 to 300,000, the end not before the start |
| `pages[].ink` | | The student's own sentence, 1 to 2,000 characters. Leave it out when there is none |
| `pages[].by` | | `student` or `teacher`, whoever wrote `text`. Left out for the AI |
| `pages[].hand`, `asl` | | `true`: added by a person, told in ASL |
| `authorNickname` | | Up to 40 characters. Not stored for a sample book |
| `fromMs` | | Where the story begins in the video, 0 to 300,000 |
| `checkedByStudent`, `sample` | | `true`, or left out |

Fields that are not in this list are dropped and never stored.

```bash
curl -X POST "$BASE/api/share" -H "Origin: $BASE" -H "Content-Type: application/json" \
  -d '{"title":"T","pages":[{"text":"hi","startMs":0,"endMs":5}],"videoMime":"video/mp4"}'
```

`200`

```json
{
  "id": "<22 characters>",
  "url": "http://localhost:3000/s/<id>",
  "expiresAt": 1799020800000,
  "revokeToken": "<43 characters>"
}
```

The revoke token is given out this once. The app keeps it with the book, and the store keeps only its hash.

| Status | `code` | When |
|---|---|---|
| 400 | `bad_request` | The body is too large, unreadable or against the table above. The server log names the reason |
| 403 | `forbidden_origin` | See [the rules](#rules-for-every-route) |
| 429 | `rate_limited` | This address has used its hour |
| 502 | `share_failed` | The store did not take it |
| 503 | `share_failed` | The store is not set up, or `SHARE_DISABLED=1` |

### DELETE /api/share/[id]

Stops a link and deletes its files.

- **Needs:** origin, and the revoke token of this link.

```bash
curl -X DELETE "$BASE/api/share/<id>" -H "Origin: $BASE" -H "Content-Type: application/json" \
  -d '{"revokeToken":"<token>"}'
```

`200`

```json
{ "ok": true }
```

| Status | `code` | When |
|---|---|---|
| 400 | `bad_request` | No revoke token |
| 403 | `forbidden` | The token belongs to another link |
| 403 | `forbidden_origin` | See [the rules](#rules-for-every-route) |
| 404 | `not_found` | Not a valid id, or the link is over |
| 429 | `rate_limited` | This address has used its hour |
| 502 | `share_failed` | The store could not be reached |
| 503 | `share_failed` | The store is not set up |

This works while `SHARE_DISABLED=1`, so a link can always be stopped.

## Cleaning up

### GET /api/cron/sweep

Deletes family links that are over, and temporary copies older than an hour. Vercel calls it every day at 04:00 UTC (`web/vercel.json`).

- **Needs:** `Authorization: Bearer <CRON_SECRET>`. Vercel sends it by itself.

```bash
curl "$BASE/api/cron/sweep" -H "Authorization: Bearer $CRON_SECRET"
```

`200`

```json
{ "deleted": 0 }
```

| Status | `code` | When |
|---|---|---|
| 401 | `unauthorized` | No secret, or a wrong one |
| 502 | `sweep_failed` | The store could not be reached |
| 503 | `sweep_failed` | `CRON_SECRET` or the store is not set up |
