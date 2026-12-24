# Pingit Incubator

Type a GitHub username and meet the pinmon inside its egg. Then copy a card for your README, download the egg, or open [Pingit](https://github.com/uminocelo/pingit) to hatch it for real. No sign-in is needed.

Plain JavaScript for Vercel, with no build step and no dependencies. The drawings come from [pinmon-core](https://github.com/uminocelo/pinmon-core), a pinned submodule shared with Pingit, so both draw the same pinmon.

## Try it on your computer

```sh
git clone --recurse-submodules https://github.com/uminocelo/pingit-incubator.git
cd pingit-incubator
node server.mjs
```

Open http://localhost:4850. It shows invented people and never calls GitHub. Set `INCUBATOR_GITHUB_TOKEN` to use real accounts. You need Node 24.

## How it works

- **Body:** drawn from the GitHub ID and the date the account was created. Both are public and never change.
- **First element:** taught by the language used most recently. Once found, it stays.
- **Card:** `/card/<GitHub ID>.svg`, so a new username does not break it. It shows the youngest form, and exists after someone visits the Incubator with that username.
- **Egg file:** holds only a version, the GitHub ID and the creation date.

## Protections

- Most people need one request to GitHub, read again after a day at the earliest. If GitHub fails, the old data stays.
- A card never calls GitHub, however many people read it.
- A visitor may look for 30 new names in ten minutes. All visitors together share 300 requests a minute and 4,500 an hour. More people wait in a queue of up to five minutes.
- Without the store nothing can be counted, so nothing is asked from GitHub.
- An owner can hide a pinmon with a short code in their GitHub bio. Then only the ID is kept, to remember the choice.

The numbers are in `limits.mjs`.

## Put it on Vercel

| Variable | Value |
|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Address and token of an Upstash Redis store. Leave its eviction off, or cards may disappear |
| `INCUBATOR_GITHUB_TOKEN` | A token without any permissions, used only here |
| `PINGIT_URL` | Optional. Where "Open Pingit" leads |

## Check

```sh
node --test *.test.mjs
npm install --no-save --no-package-lock playwright@1.65.1
node page.browser.mjs
```

- `node scripts/same.mjs ../pingit` compares the drawings and languages with Pingit's.
- `node scripts/check-site.mjs <address>` checks a running site, with GitHub's example account.
- `node scripts/languages.mjs ../pingit` copies the language table again after Pingit's catalog changes.
