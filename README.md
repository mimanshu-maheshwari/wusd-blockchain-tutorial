# Build the wUSD Stablecoin Bridge

[![Tutorial website status][tutorial-status]][tutorial-site]
![Java 25](https://img.shields.io/badge/Java-25-informational)
![Bash labs](https://img.shields.io/badge/Labs-Bash-366837)
![Hyperledger Besu](https://img.shields.io/badge/Network-Hyperledger%20Besu-4C4BD7)
![Kubernetes](https://img.shields.io/badge/Deployment-Kubernetes-326CE5)
[![MIT license](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

**[Open the interactive wUSD tutorial][tutorial-site]**

[tutorial-site]: https://mimanshu-maheshwari.github.io/wusd-blockchain-tutorial/
[tutorial-status]: https://img.shields.io/website?url=https%3A%2F%2Fmimanshu-maheshwari.github.io%2Fwusd-blockchain-tutorial%2F&label=Tutorial&up_message=up&down_message=down

Build from a blank project. Use Spring Initializr for the Java service and Foundry for the Solidity project. Each lesson introduces the next behavior and groups the files that make it work. Small edits are shown inline, and exact full files are available at every step. Architecture diagrams show how requests and evidence move through the system. Use the lesson outline to jump between files, and check your understanding after the implementation and lab. Git commands are optional and collapsed by default.

Open the tutorial to get started. The lesson pages supply the files, including the Gradle wrapper download. The project you assemble becomes the input for the final local and Kubernetes labs.

## Develop and verify

Use Node.js 22 or newer. The site has no npm dependencies.

```bash
node scripts/build.mjs
node --test scripts/site.test.mjs
node scripts/verify-checkpoints.mjs dist
python3 -m http.server 8000 --directory dist
```

The replay verifies every displayed listing and download, then reconstructs all checkpoints in an isolated local Git repository. To exercise the starters, lesson commands, and final payout rehearsal, run:

```bash
node scripts/verify-checkpoints.mjs dist --scaffold --run --finish
```

This full replay needs the Java 25, Docker, Foundry, and CLI tools listed on the site. The replay also accepts a published site URL in place of `dist`.

GitHub Actions publishes the static `dist/` directory to GitHub Pages. Maintainers can regenerate `course/checkpoints.json` by passing a local reference checkout to `node scripts/sync-checkpoints.mjs`. Learners get all lesson files directly from the site.

## License

The original tutorial content and tooling are available under the [MIT License](LICENSE). Capstone excerpts retain their upstream terms.
