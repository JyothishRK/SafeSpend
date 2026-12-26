# Contributing

For anything larger than a small fix, open an issue first, so that we agree on the direction.

1. Branch from `main`. Set up as the [README](README.md#run-it-yourself) says.
2. Keep the change to one topic, and add a test for what it fixes or adds.
3. Run `npm run lint`, `npm run typecheck` and `npm test`. For changes in `server/`, run its tests too.
4. Open a pull request that says what changes for the user, and why.

CI must pass. A merge to `main` deploys, so a change must work with the version of the app that people already have open.

Never commit real data, `.env` files or keys.
