# Bookworm

## Tinder for books. You talk first, then you swipe.

You know this one. Five stars, gorgeous cover, full price. Then the bookmark stops at page 40 and never moves again.

The stars were honest. They came from people who aren't you. A rating can't know you're tired, that you read in bed, or that one more bleak ending will finish you off.

So Bookworm asks you. You talk for a few minutes. Then the books come one card at a time, and you swipe.

**[Try it on your phone](https://bookworm-eight-alpha.vercel.app)**. It runs in the browser, so there's nothing to install.

## Here is how it goes

| | What you do | What you get |
|---|---|---|
| **1. Talk** | Tap once and answer out loud. No forms, no star ratings. | Four short questions: what you're in the mood for, what you loved, what you put down, what to stay away from |
| **2. Wait** | Put the kettle on. About a minute. | Books matched to your answers, each one checked to exist in English |
| **3. Swipe** | Judge one book at a time. | A shortlist that is yours, with a line on why each one fits you |

The call lasts 10 minutes at most. Most of it is Bookworm listening.

## Swipe right means "tell me more"

This is where it differs from the dating app. A right swipe doesn't say you like the book. It opens the book, so you see the pages, the praise, and the complaints before you spend a rupee.

| Your move | What happens |
|---|---|
| **Swipe right**, or tap the info button | The book opens: pages, praise, complaints |
| **Swipe left**, or tap the cross | Not for me. Gone, and left out of your next search |
| **Swipe down** | "Already read it." Noted |
| **Tap the heart** | Saved. This is the only thing that counts as loving a book |

The first three cards come from three different directions. Heart one, and the cards after it lean that way. Heart two, and they take turns.

## Read the complaints before you pay

Every book shows up to three things readers liked and up to three they didn't.

"Slow first hundred pages" is far cheaper to learn before you buy than in chapter four.

## A shelf that remembers

**Saved. Started. Finished. Dropped.** Move a book along as you read and leave yourself a private note, like *borrow this one first*.

Anything you've saved, passed on or read stays out of your next search. You won't be pitched the same book twice.

## What it won't pretend

- It tries to keep out what you can't stand, and says on screen that it can't promise to.
- When it finds no reader opinions on a book, it tells you.
- It shows fewer books rather than weak matches. Sometimes that means a short deck.

## Where it is today

Early testing with a small group, so expect rough edges. It works in English. Hinglish is still being tested, so I can't promise it yet. For readers 18 and over.

Hit a bug, or got a book you hated? [Open an issue](https://github.com/VeryVarg/bookworm/issues). I read them all.

---

## For developers

Next.js, React and TypeScript on Vercel. MongoDB Atlas for storage, Sarvam for the voice call and language model, OpenAI for web research and Open Library for book data. Design notes are in [docs/](docs/).

### Run locally

```bash
npm ci
cp .env.example .env   # then fill in the values
npm run dev
```

`npm test` runs the tests. The database tests are skipped without `MONGODB_URI`.

`npm run test:e2e` takes a new reader from sign-up to a saved book, on a phone-sized screen in your installed Chrome. The call is faked and nothing paid is called. It needs the settings in `.env`.

### Deploy to Vercel

1. In Vercel, choose **Add New > Project** and import this repository. Keep the detected Next.js settings.
2. Before deploying, add the variables from [.env.example](.env.example) under **Environment Variables**. Book search needs `OPENAI_API_KEY`; set a monthly spend limit on that key in your OpenAI account.
3. In MongoDB Atlas, open **Network Access** and allow Vercel to connect. Vercel's addresses change, so on the free plan this means `0.0.0.0/0`; use a long random database password.
4. In the Sarvam dashboard, press **Commit agent**. Calls use committed version 1; set `SARVAM_APP_VERSION` to use a later one. Setup: [docs/bookworm-agent-setup.md](docs/bookworm-agent-setup.md).
5. Deploy, then open the site on your phone and make one call.

For faster replies, set **Settings > Functions > Region** to the region nearest your database.

**Anyone with the link can sign up and start a paid voice call, and sign-in does not check that an email is yours.** Both are accepted for the test phase (see [docs/PRD.md](docs/PRD.md)). Share the link only with people you trust.
