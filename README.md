# Bookworm

A voice-first book recommendation app. The product spec is [docs/PRD.md](docs/PRD.md).

Built so far: welcome and sign-in, the voice call, transcript saving and signal extraction.
Not built yet: book research and recommendation cards.

## Run locally

```bash
npm ci
cp .env.example .env   # then fill in the values
npm run dev
```

`npm test` runs the tests. The database tests are skipped without `MONGODB_URI`.

## Deploy to Vercel

1. In Vercel, choose **Add New > Project** and import this repository. Keep the detected Next.js settings.
2. Before deploying, add every variable from [.env.example](.env.example) under **Environment Variables**. Book search needs `OPENAI_API_KEY`; set a monthly spend limit on that key in your OpenAI account.
3. In MongoDB Atlas, open **Network Access** and allow Vercel to connect. Vercel's addresses change, so on the free plan this means `0.0.0.0/0`; use a long random database password.
4. In the Sarvam dashboard, press **Commit agent**. Without a committed version, calls fail. Setup: [docs/bookworm-agent-setup.md](docs/bookworm-agent-setup.md).
5. Deploy, then open the site on your phone and make one call.

For faster replies, set **Settings > Functions > Region** to the region nearest your database.

**Anyone with the link can sign up and start a paid voice call.** Share it only with people you trust.
