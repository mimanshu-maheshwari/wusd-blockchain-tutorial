# Build the wUSD Stablecoin Bridge

A project-based course that starts with an empty Java workspace. Follow the lessons in order to build an HTTP service, connect Kafka and PostgreSQL, write and deploy the wUSD smart contract, and complete a simulated deposit-to-payout flow.

The source for each lesson is pinned to a historical capstone revision. `course/checkpoints.json` records full commit IDs, changed files, and selected source examples. Rebuild that inventory with `node scripts/sync-checkpoints.mjs /path/to/wusd-stablecoin-capstone` after changing the lesson pins.

## Develop and verify

Use Node.js 22 or newer. The site has no npm dependencies.

```bash
node scripts/build.mjs
node --test scripts/site.test.mjs
python3 -m http.server 8000 --directory dist
```

Publish the files in `dist/` using the GitHub Pages Actions workflow. Site links are relative so the project site works beneath its repository path.

Replay the source checkpoint sequence with `node scripts/verify-checkpoints.mjs /path/to/wusd-stablecoin-capstone`. Add `--test-first` to run the first Java lab as well. The `labs/` directory contains the restart launcher, sample settings and optional Kafka storage overlay.
