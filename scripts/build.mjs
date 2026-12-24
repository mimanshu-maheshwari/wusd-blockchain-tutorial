import { renderSource, assetFor } from './source-listings.mjs'
import { buildScope } from './teaching-notes.mjs'
import { architectureDiagram } from './architecture.mjs'
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => JSON.parse(readFileSync(resolve(root, path), 'utf8'))
const lessons = read('course/lessons.json')
const { course: checkpoints, blobs } = read('course/checkpoints.json')
const scaffolds = existsSync(resolve(root, 'course/scaffolds.json')) ? read('course/scaffolds.json') : {}
const stages = read('course/stages.json')
const practiceByLesson = read('course/practice.json')
const reviews = read('course/review.json')
const plans = read('course/teaching-plan.json')
const buildPhases = read('course/build-phases.json')
const authored = read('course/file-notes.json')
const architecture = read('course/architecture.json')
const snapshot = {}
const seenPaths = new Set()
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const pathFor = id => 'lesson-' + id.replace('.', '-') + '.html'
const stageFor = id => {
  let current = 0
  stages.forEach(([, start], index) => { if (start && Number(id) >= Number(start)) current = index })
  return current
}
const block = (code, label = 'Bash') => '<div class="code"><div><span>' + escape(label)
  + '</span><button type="button" class="copy">Copy</button></div><pre><code>' + escape(code) + '</code></pre></div>'
const link = (url, label) => '<a href="' + escape(url) + '">' + escape(label) + '</a>'
const stageNav = stages.slice(1).map(([name], index) => {
  const stage = index + 1
  const items = lessons.filter(([id]) => stageFor(id) === stage)
  return '<details data-stage="' + stage + '"><summary>' + stage + ' · ' + escape(name)
    + '</summary><ul>' + items.map(([id,, title]) => '<li><a data-lesson="' + id + '" href="'
      + pathFor(id) + '">' + id + ' · ' + escape(title) + '</a></li>').join('') + '</ul></details>'
}).join('')
function page(title, content, current = '', stage = '', outline = '') {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta name="description" content="A hands-on course in building the wUSD stablecoin bridge from scratch.">'
    + '<title>' + escape(title) + ' | Build wUSD</title><link rel="stylesheet" href="site.css"><script src="site.js" defer></script></head>'
    + '<body data-current="' + current + '" data-stage="' + stage + '"><a class="skip" href="#main">Skip to content</a>'
    + '<header><a class="brand" href="index.html"><span aria-hidden="true">w</span> Build wUSD</a><nav aria-label="Quick links">'
    + '<a href="index.html">Course</a><a href="reference.html">Lab reference</a><a href="resume.html">Pause &amp; resume</a></nav></header>'
    + '<div class="layout' + (outline ? ' lesson-layout' : '') + '"><aside class="course-nav"><nav aria-label="Lessons"><h2>Lessons</h2><p id="progress" aria-live="polite"></p>'
    + '<input id="filter" type="search" aria-label="Find a lesson" placeholder="Find a lesson">' + stageNav
    + '</nav></aside><main id="main">' + content + '</main>' + outline + '</div>'
    + '<footer>Build wUSD <span>·</span> ' + link('reference.html', 'Lab reference') + '</footer></body></html>'
}
function write(path, contents) {
  const target = resolve(root, 'dist', path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, contents)
}
const sourceOptions = { escape, block, write }
const downloadLink = (path, label) => '<a href="labs/' + path + '" download="' + path + '">' + escape(label) + '</a>'
for (const [hash, blob] of Object.entries(blobs)) {
  write(assetFor(hash), blob.text === undefined ? Buffer.from(blob.base64, 'base64') : blob.text)
}
write('labs/legacy-v1.sql', blobs[checkpoints.legacyV1.hash].text)
write('labs/StructuredConcurrencyLab.java', blobs[checkpoints.structuredConcurrency.hash].text)
const createLabTools = block('mkdir -p ~/wusd-course/lab-tools')
const setup = 'mkdir -p ~/wusd-course/wusd-lab\ncd ~/wusd-course/wusd-lab'
const gitSetup = 'git init\ngit config --get user.name || git config user.name "wUSD Learner"\ngit config --get user.email || git config user.email learner@example.invalid'
const ignoreFoundryLibraries = "IGNORE=$(git rev-parse --git-path info/exclude)\ngrep -Fxq /contracts/lib/ \"$IGNORE\" || printf \"\\n/contracts/lib/\\n\" >>\"$IGNORE\""
const firstCheck = '<section id="first-check" class="milestone"><h3>Run the first version</h3>'
  + '<p>Start Spring Boot in one terminal, then run the two requests from another. The hello route should return JSON with <code>RUNNING</code>. Actuator health should return <code>UP</code>. Stop the service with Ctrl+C before finishing the test and reference files.</p>'
  + block('(cd bridge-service && bash ./gradlew bootRun)', 'Bash · Terminal 1')
  + block('cd ~/wusd-course/wusd-lab\ncurl -fsS http://localhost:8080/api/v1/hello\necho\ncurl -fsS http://localhost:8080/actuator/health', 'Bash · Terminal 2')
  + '</section>'
const lessonLink = id => link(pathFor(id), 'Lesson ' + id + ' · ' + lessons.find(row => row[0] === id)[2])
function renderLessonSource(id, checkpoint, starterFiles) {
  for (const file of checkpoint.files) seenPaths.add(file.path)
  buildScope(snapshot, checkpoint.files)
  return renderSource(id, checkpoint, blobs, {
    ...sourceOptions, snapshot, seenPaths, authored, plan: plans[id], phases: buildPhases[id], lessonLink, firstCheck
  }, starterFiles)
}
function showLessonArchitecture(id, checkpoint) {
  return architectureDiagram(architecture[id], escape, suffix => {
    const index = checkpoint.files.findIndex(file => file.path.endsWith(suffix))
    return index < 0 ? null : '#file-' + (index + 1)
  })
}
const burnIdentities = '<h2>Three identities to keep separate</h2><dl class="identity-list">'
  + '<dt>Burn ID</dt><dd>The contract records the holder and amount under this ID. A replay cannot burn those tokens a second time.</dd>'
  + '<dt>Event location</dt><dd>The indexer identifies evidence by chain ID, contract address, transaction hash, and log index. A repeated block scan can recognize an event it already stored.</dd>'
  + '<dt>Payout ID</dt><dd>The bridge keeps a stable ID for the bank request. A timeout can occur after the bank accepts it. Reusing the same ID lets the bank recognize that request on retry. Lesson 16.1 builds that banking side.</dd></dl>'
function lessonOutline(source, id) {
  const links = id === 'finish'
    ? '<li><a href="#final-files">Final files</a></li><li><a href="#verify">Run the demo</a></li>'
    : '<li><a href="#build">Build steps</a></li>' + (id === '1' ? '<li><a href="#first-check">First run</a></li>' : '')
      + '<li><a href="#verify">Verify</a></li><li><a href="#review">Review</a></li>'
  return '<aside class="lesson-outline"><details><summary>In this lesson</summary><nav aria-label="In this lesson"><ul>'
    + (architecture[id] ? '<li><a href="#architecture">Architecture</a></li>' : '') + links + source.sections + '</ul><h2>Files</h2><ol>' + source.navigation + '</ol></nav></details></aside>'
}
function checkpointBlock(stage, message, tag) {
  return '<details class="panel git-checkpoint"><summary>Optional Git commands</summary><p>Save the complete project at this lesson, including work from earlier lessons where you skipped Git. Check the staged summary. Keep local credentials and generated data outside Git.</p>'
    + block('(set -e\n' + stage + '\ngit diff --cached --stat\ngit commit -m "' + message + '"\ngit tag ' + tag + '\n)') + '</details>'
}
function quiz(id, number, question, answers, correct, explanation) {
  return '<form class="quiz" data-key="' + id + '-' + number + '" data-correct="' + correct + '"><fieldset><legend>'
    + escape(question) + '</legend>' + answers.map((answer, index) => '<label><input type="radio" name="answer" value="'
    + index + '" required> <span>' + escape(answer) + '</span></label>').join('')
    + '</fieldset><button type="submit">Check answer</button> <button type="reset" class="quiet">Retry</button>'
    + '<p class="feedback" role="status" hidden></p><template>' + escape(explanation) + '</template></form>'
}
const stageCards = stages.slice(1).map(([name], index) => {
  const stage = index + 1
  const items = lessons.filter(([id]) => stageFor(id) === stage)
  return '<section class="panel"><div class="kicker">Stage ' + stage + (stage > 4 ? ' · Advanced' : '') + '</div><h3>'
    + escape(name) + '</h3><ul>' + items.map(([id,, title]) => '<li>' + link(pathFor(id), id + ' · ' + title) + '</li>').join('') + '</ul></section>'
}).join('')
write('index.html', page('Start here', '<div class="hero"><div class="kicker">A project-based blockchain course</div>'
  + '<h1>Build the wUSD stablecoin bridge</h1><p>Start with an empty project folder. Build a Java service, connect it to a development blockchain, and follow one simulated dollar deposit all the way to a token burn and payout.</p>'
  + '<a class="primary" href="lesson-1.html">Start lesson 1</a> <a id="continue" class="secondary" hidden>Resume lesson</a></div>'
  + '<section><h2>What we’re building</h2><p>A banking simulator records a deposit. A Java bridge coordinates minting an ERC-20 token on Besu. A holder burns the token and the bridge coordinates a payout with the simulator.</p>' + architectureDiagram(architecture.overview, escape)
  + '<h2>Why build it?</h2><p>You’ll see which parts need a blockchain, which need an ordinary database, and what evidence connects them when a process stops mid-transaction.</p>'
  + '<h2>Who it’s for</h2><p>You can read basic Java and run shell commands. The lessons teach the blockchain and distributed-systems concepts as you build.</p>'
  + '<h2>How to follow along</h2><p>Use Bash and Java 25. On Windows, run the labs in Ubuntu under WSL. Each lesson shows every file you add or replace, where it belongs, how to verify your work, and how to save a checkpoint with Git if you use it.</p></section>'
  + '<h2>Course map</h2><div class="cards">' + stageCards + '</div>'))
for (const [index, row] of lessons.entries()) {
  const [id,, title, concept,, check, evidence, question, a, b, c, answer, explanation] = row
  const checkpoint = checkpoints[id]
  const stage = stageFor(id)
  const scaffold = scaffolds[id]
  const source = renderLessonSource(id, checkpoint, scaffold?.[2])
  const practice = source.fileIndex + (id === '1' ? '<h3>Set up the project folder</h3>' + block(setup)
    + '<details class="panel"><summary>Optional Git setup</summary>' + block(gitSetup) + '</details>' : '')
    + (scaffold ? '<div data-scaffold-id="' + id + '"><h3>Generate the starter project</h3><p>' + escape(scaffold[0]) + '</p>' + block(scaffold[1]) + '</div>' : '')
    + source.content
  const verifyBlock = '<div id="verify"><h2>Verify and troubleshoot</h2>' + block(check) + '<p>' + escape(evidence) + '</p></div>'
  const [reviewQuestion, reviewA, reviewB, reviewC, reviewAnswer, reviewExplanation] = reviews[id]
  const lab = practiceByLesson[id]
  const support = id === '18'
    ? createLabTools + '<p>Save ' + downloadLink('StructuredConcurrencyLab.java', 'StructuredConcurrencyLab.java') + ' in <code>~/wusd-course/lab-tools</code>.</p>'
      + '<details class="panel"><summary>Full standalone Java exercise</summary>' + block(blobs[checkpoints.structuredConcurrency.hash].text, 'Full file') + '</details>'
    : id === '21' || id === '24'
      ? createLabTools + '<p>Save ' + downloadLink('kubernetes-recovery.sh', 'kubernetes-recovery.sh') + ' in <code>~/wusd-course/lab-tools</code>.</p>'
      : id === '10' ? '<p>Follow the setup on the ' + link('reference.html', 'Lab reference') + ' before running the checks below.</p>' : ''
  const labBlock = lab ? '<h2>Hands-on lab</h2><p>' + escape(lab[0]) + '</p>' + support
    + (Array.isArray(lab[1]) ? lab[1].map(([heading, command]) => '<h3>' + escape(heading) + '</h3>' + block(command)).join('') : block(lab[1])) : ''
  const before = index ? pathFor(lessons[index - 1][0]) : 'index.html'
  const migrationNote = id === '3' ? '<p>Save the V1 migration exactly as shown. Later lessons keep this file intact so Flyway can apply V2 and V3 to the existing database.</p>' : ''
  const after = index + 1 === lessons.length ? 'finish.html' : pathFor(lessons[index + 1][0])
  const content = '<div class="kicker">Stage ' + stage + ' · Lesson ' + id + '</div><h1>' + escape(title) + '</h1>'
    + '<h2>What you’ll build</h2><p>' + escape(plans[id][0]) + '</p>'
    + showLessonArchitecture(id, checkpoint) + (id === '14' ? burnIdentities : '')
    + (id === '1' ? '' : '<h2>What you need to know</h2><p>' + escape(concept) + '</p>')
    + '<h2 id="build">Build it in wUSD</h2>' + (id === '1' ? '' : '<p>Use <code>~/wusd-course/wusd-lab</code> as the project root for the file paths and checks below.</p>') + migrationNote + practice
    + (id === '21' || id === '24'
      ? '<p>' + link('kubernetes-lab.html#prepare-lab', 'Check the Kubernetes lab prerequisites') + '</p>' + verifyBlock + labBlock
        + '<p>' + link('kubernetes-lab.html', 'Kubernetes and recovery lab notes') + '</p>'
      : id === '16.2' ? verifyBlock + labBlock : labBlock + verifyBlock)
    + (stage >= 5 ? '<p>See the ' + link('finish.html#final-files', 'final runbook files') + ' for environment prerequisites and live commands.</p>' : '')
    + '<h2 id="checkpoint">Save your checkpoint</h2>' + checkpointBlock([gitSetup, ...(['12', '13'].includes(id) ? [ignoreFoundryLibraries] : []), source.stage].join('\n'), 'Complete wUSD lesson ' + id, 'wusd-lesson-' + id)
    + '<h2 id="review">Review exercise</h2><p>Trace the behavior you just verified through the files that implement it.</p>'
    + quiz(id, 1, question, [a, b, c], answer, explanation)
    + quiz(id, 2, reviewQuestion, [reviewA, reviewB, reviewC], reviewAnswer, reviewExplanation)
    + '<p>' + link(source.reference, 'Primary reading for this lesson') + ' · ' + link('reference.html', 'Lab reference')
    + '</p><p>Ask a follow-up if a file or test result is unclear before you move on.</p>'
    + '<div class="pager"><a href="' + before + '">Previous</a><button type="button" id="complete">Mark lesson complete</button><a href="' + after + '">Next</a></div>'
  write(pathFor(id), page(title, content, id, String(stage), lessonOutline(source, id)))
}
const finalSource = renderLessonSource('finish', checkpoints.finish)
write('finish.html', page('Run the finished demo', '<h1>Run the finished demo</h1><p>Review and apply the final fixes and runbook updates after Lesson 24. Use <code>~/wusd-course/wusd-lab</code> as the project root for the paths and commands below.</p>'
  + architectureDiagram(architecture.finish, escape)
  + '<h2 id="final-files">Write the final files</h2>' + finalSource.fileIndex + finalSource.content
  + '<h2>Save your checkpoint</h2><p>The Kubernetes lab uses your finished Git tag. Create the tag if you plan to run the Kubernetes lab. The Finish checkpoint also works if you skipped earlier Git saves. Run the local rehearsal below.</p>'
  + checkpointBlock(gitSetup + '\n' + finalSource.stage, 'Finish the wUSD tutorial', 'wusd-course-finished') + '<h2 id="verify">Prepare the local rehearsal</h2>'
  + block('bash scripts/wsl-doctor.sh\nWUSD_FORGE_STD_REF=15b2df92a05d4d2f76a06653872fefb287e0e01c bash scripts/wsl-setup.sh')
  + '<h3>Run the deposit-to-payout rehearsal</h3>' + block('bash scripts/run-local-e2e.sh')
  + '<h2>Expected evidence</h2><p>The disposable rehearsal posts a $2.50 simulated deposit, mints 2,500,000 base units, burns them, acknowledges the payout, and checks for one simulated debit. Look for <code>Full run exit=0</code>, then open the reported summary and burn receipt. Copy reviewed evidence to your lab notes before closing the terminal. For a timeout, start with the bank, bridge and container logs in the reported directory. If Docker reports <code>ports are not available</code> or <code>/forwards/expose</code>, check that <code>docker info</code> succeeds and rerun the rehearsal block. The script cleans up its temporary containers and writes each attempt to a new evidence directory.</p>'
  + '<p>' + link('kubernetes-lab.html', 'Optional Kubernetes and recovery lab') + '</p>'
  + quiz('finish', 1, 'Which evidence shows the simulated fiat payout really happened?', ['The burn transaction was submitted', 'The bank ledger contains the matching payout debit', 'The contract symbol is wUSD'], 1, 'The ledger debit records the simulated fiat-side effect. The burn receipt is chain-side evidence.'), '', '', lessonOutline(finalSource, 'finish')))
const resources = [
  ['Bash on Windows (Ubuntu in WSL)', 'https://learn.microsoft.com/en-us/windows/wsl/install'],
  ['Temurin JDK 25 downloads', 'https://adoptium.net/temurin/releases/?version=25'],
  ['Gradle wrapper', 'https://docs.gradle.org/current/userguide/gradle_wrapper.html'],
  ['Spring Initializr', 'https://start.spring.io/'],
  ['Spring Boot reference', 'https://docs.spring.io/spring-boot/reference/'],
  ['Docker Engine on Ubuntu', 'https://docs.docker.com/engine/install/ubuntu/'],
  ['Docker Desktop WSL integration', 'https://docs.docker.com/desktop/features/wsl/'],
  ['PostgreSQL 17 documentation', 'https://www.postgresql.org/docs/17/'],
  ['Kafka documentation', 'https://kafka.apache.org/documentation/'],
  ['Node.js downloads', 'https://nodejs.org/en/download'],
  ['Foundry tools', 'https://www.getfoundry.sh/introduction/installation/'],
  ['Besu private network documentation', 'https://besu.hyperledger.org/private-networks'],
  ['Ethereum JSON-RPC', 'https://ethereum.org/en/developers/docs/apis/json-rpc/'],
  ['ERC-20', 'https://eips.ethereum.org/EIPS/eip-20'],
  ['Kubernetes documentation', 'https://kubernetes.io/docs/home/'],
  ['OpenTelemetry documentation', 'https://opentelemetry.io/docs/']
]
write('reference.html', page('Lab reference', '<h1>Lab reference</h1><p>Use Bash and Java 25. On Windows, run the labs in Ubuntu under WSL. Start Lesson 1 with Git, curl, unzip, and a full JDK. Add Docker Compose when you reach PostgreSQL and Kafka, and Node.js and Foundry when you reach the chain labs.</p>'
  + block('java -version\njavac -version\ngit --version\n\nunzip -v\n# From Lesson 3\ndocker info\ndocker compose version\n# From Lesson 10\nnode --version\nforge --version\ncast --version')
  + '<h2>Use a single local Compose lab</h2><p>The source uses fixed container names <code>wusd-postgres</code> and <code>wusd-kafka</code> and loopback ports 5432 and 9092. A second Compose project name does not free those names. If startup reports a conflict, inspect the existing containers and use the original project and compose file that own your lab data, or run the new lab on a separate Docker daemon. Stopping a container keeps its name and data.</p>'
  + '<h2>Development Besu and Foundry</h2><p>From Lesson 10, create a local, single-validator Besu IBFT2 lab using the capstone’s end-to-end genesis fixture. You need Docker, Foundry, jq and OpenSSL. Download the Bash script and genesis template to <code>~/wusd-course/lab-tools</code>. The wallet command prompts for a password and writes an encrypted keystore. The next command prefunds only the public address in the new development genesis.</p>' + createLabTools
  + block("(set -euo pipefail\ncd ~/wusd-course\nLAB=\"$HOME/wusd-course/wusd-lab-private\"\nmkdir -p \"$LAB/keystores\"\nchmod 700 \"$LAB\" \"$LAB/keystores\"\ncast wallet new \"$LAB/keystores\" deployer\nFUNDED_ADDRESS=$(cast wallet address --keystore \"$LAB/keystores/deployer\")\nbash lab-tools/besu-dev.sh init \"$LAB/besu\" \"$FUNDED_ADDRESS\"\nbash lab-tools/besu-dev.sh start \"$LAB/besu\"\ncast chain-id --rpc-url http://127.0.0.1:8545\ncast balance \"$FUNDED_ADDRESS\" --rpc-url http://127.0.0.1:8545\n)")
  + '<p>Expect chain ID 1337 and a positive balance. If the private Besu directory already exists, start it from a new Bash session using the command below. Run it with <code>stop</code> instead of <code>start</code> to pause the chain. The genesis, validator key and named Docker volume keep its state available. Keep the lab’s keys on this development network.</p>'
  + block('bash "$HOME/wusd-course/lab-tools/besu-dev.sh" start "$HOME/wusd-course/wusd-lab-private/besu"')
  + '<p>' + downloadLink('besu-dev.sh', 'Besu lab script') + ' · ' + downloadLink('besu-genesis.json', 'Development genesis template') + '</p>'
  + '<h2>Official documentation and downloads</h2><ul>' + resources.map(([label, url]) => '<li>' + link(url, label) + '</li>').join('') + '</ul>'))
write('resume.html', page('Pause and resume', '<h1>Pause and resume</h1><h2>Save before leaving</h2><ul>'
  + '<li>Commit your lesson source and tag the working checkpoint. Keep an uncommitted exercise in a local branch or stash before changing checkpoints.</li>'
  + '<li>Record tool versions, Compose file paths and project names, container image versions, and chain and database configuration. Save local config in a file outside Git and reload it in Bash when you start a service.</li>'
  + '<li>Use a password-protected development keystore. Keep backup copies encrypted. Never commit passwords, seed phrases, private keys, credential-bearing RPC URLs, or secret-filled logs.</li>'
  + '<li>Stop stateful stacks with the runbook’s stop commands. Keep the same Docker daemon and Compose project names. Preserve database volumes and the generated Besu directory, validator identity and chain data. The repository’s basic Kafka Compose service has no explicit named data volume. Treat broker recreation as a fresh broker unless you have configured and verified persistent storage.</li></ul>'
  + '<h2>Restart from saved configuration</h2>' + createLabTools + '<p>' + escape("Download the sample configuration, launcher, and Compose overlay to ~/wusd-course/lab-tools. Keep a private config file and use the launcher to read it every time. Set the deployment-specific keys from your checkpoint’s application.yml.") + '</p>' + block("cd ~/wusd-course\nmkdir -p wusd-lab-private\nchmod 700 wusd-lab-private\ncp -n lab-tools/wusd.env.example wusd-lab-private/wusd.env\nchmod 600 wusd-lab-private/wusd.env\n# Fill in your private environment settings before starting the service.\nbash lab-tools/launch-service.sh wusd-lab wusd-lab-private/wusd.env bridge-service") + '<p>' + escape("On a fresh disposable Kafka lab, start and stop Compose with the same project name and both Compose files. The overlay stores Kafka data in a named volume. Switching an existing broker to this overlay starts with empty storage; preserve and migrate its data first if you need it.") + '</p>' + block("cd ~/wusd-course\ndocker compose -p wusd-lab -f wusd-lab/infrastructure/docker/compose.yaml \\\n  -f lab-tools/compose.kafka-persistence.yaml up -d\n# To pause, use the same command with stop instead of up -d.\ndocker volume inspect wusd-lab_wusd_kafka_data") + '<p>' + downloadLink('wusd.env.example', 'Example environment file') + ' · ' + downloadLink('compose.kafka-persistence.yaml', 'Kafka persistence overlay') + ' · ' + downloadLink('launch-service.sh', 'Bash launcher') + '</p>'
  + '<h2>Recover a database started with the earlier Lesson 3</h2><p>If Flyway reports V1 applied checksum <code>1822764345</code> and resolved checksum <code>645069571</code>, the two historical V1 files describe the same schema with different formatting. Keep your existing database and override the runtime migration directory with the original V1 plus the current V2 and later files. Leave the versioned source unchanged. Use these commands only for a local database that reports those checksums, and back up PostgreSQL first.</p>'
  + '<p>Save ' + downloadLink('legacy-v1.sql', 'legacy-v1.sql') + ' in <code>~/wusd-course/lab-tools</code>.</p>'
  + block("cd ~/wusd-course/wusd-lab\nLAB=\"$HOME/wusd-course/wusd-lab-private\"\nBOOTSTRAP=\"$LAB/legacy-migrations\"\nmkdir -p \"$BOOTSTRAP\"\nchmod 700 \"$LAB\" \"$BOOTSTRAP\"\ncp bridge-service/src/main/resources/db/migration/V*.sql \"$BOOTSTRAP/\"\ncp ~/wusd-course/lab-tools/legacy-v1.sql \"$BOOTSTRAP/V1__create_mint_operations.sql\"\n# For this existing database only. Repeat the copy after each source checkpoint.\n(cd bridge-service && SPRING_FLYWAY_LOCATIONS=\"filesystem:$BOOTSTRAP\" bash ./gradlew bootRun)")
  + '<h2>Resume a saved contract deployment</h2><p>Lessons 12 and 14 save separate records with the address, transaction, receipt, genesis, runtime, ABI, source and build configuration. Start the same Besu lab with its saved state, then load the address from the record. Compare the chain ID, genesis and runtime against the values you saved. Keep this evidence and its deployment configuration apart from wallet credentials. Include the deployer and role addresses, compiler and optimizer settings, source revision, and any explorer verification status when sharing deployment metadata.</p>'
  + block("(set -euo pipefail\nLAB=\"$HOME/wusd-course/wusd-lab-private\"\nRPC_URL=http://127.0.0.1:8545\n# Use lesson-12-deployment to inspect the original contract.\nRECORD=\"$LAB/lesson-14-deployment\"\nWUSD_ADDRESS=$(jq -er .deployedTo \"$RECORD/deploy.json\")\n[[ $(cast chain-id --rpc-url \"$RPC_URL\") == \"$(cat \"$LAB/besu/chain-id\")\" ]]\n[[ $(cast block 0 --field hash --rpc-url \"$RPC_URL\") == \"$(cat \"$RECORD/genesis-hash\")\" ]]\nRUNTIME=$(cast code \"$WUSD_ADDRESS\" --rpc-url \"$RPC_URL\")\n[[ \"$RUNTIME\" != 0x && $(cast keccak \"$RUNTIME\") == \"$(cat \"$RECORD/runtime-hash\")\" ]]\nprintf \"Saved chain and bytecode match %s\\n\" \"$WUSD_ADDRESS\"\n)")
  + '<h2>Resume safely</h2><ol><li>Open Bash, enter the learner repository and inspect <code>git status</code> and <code>git tag --list</code>. Reload the saved config into each process launcher.</li>'
  + '<li>Start Docker and the existing stacks. Check database readiness, Flyway migrations and Kafka configuration.</li>'
  + '<li>Compare chain ID, genesis identity and the contract bytecode to the saved values. Inspect unresolved receipts and journal records before enabling settlement or sending a replacement operation.</li>'
  + '<li>If the development chain has been lost, restore coordinated state from a backup or start a fresh disposable chain and fresh matching journals. A public deployment can outlive your machine if the underlying network persists. A local deployment needs its chain data.</li></ol>'
  + '<p>' + link('reference.html', 'Lab reference and local tools') + '</p>'
  + '<h2>Browser progress</h2><p>Lesson completion and selected quiz answers save in this browser. Export a copy for another device or profile. Browser progress does not contain lab secrets or recreate containers.</p>'
  + '<div class="progress-tools"><button type="button" id="export-progress">Export progress</button><label for="import-progress">Import progress</label><input id="import-progress" type="file" accept="application/json"><p id="import-result" role="status"></p></div>'))
write('kubernetes-lab.html', page('Kubernetes and recovery lab', '<h1>Kubernetes and recovery lab</h1>'
  + '<p>Save your final local checkpoint in ' + link('finish.html', 'Finish') + ' first. Follow ' + link('lesson-21.html', 'Lesson 21') + ' to create and settle the source cluster. Follow ' + link('lesson-24.html', 'Lesson 24') + ' to seal and restore its checkpoint. The launcher runs the capstone on two separate single-server k3d clusters and uses a private kubeconfig. Keep the directory out of Git. It contains simulated credentials, signing material, an age identity, and a checkpoint encrypted to that identity.</p>'
  + '<h2 id="prepare-lab">Prepare the lab</h2><p>Create the download directory and save the launcher there. The lab needs Java 25, a working Docker daemon, Foundry and the command-line tools below.</p>'
  + createLabTools + '<p>' + downloadLink('kubernetes-recovery.sh', 'Download the lab launcher') + '</p>'
  + '<p>Use a Docker client and server that support API 1.48 or newer for platform-specific image export. The cluster runs Kubernetes 1.35. Use kubectl 1.34, 1.35, or 1.36 with it.</p>'
  + '<ul><li>' + link('https://docs.docker.com/reference/cli/docker/image/save/#platform', 'Docker image export requirements') + '</li><li>'
  + link('https://k3d.io/stable/#installation', 'Install k3d') + '</li><li>'
  + link('https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/', 'Install kubectl on Linux') + '</li><li>'
  + link('https://github.com/FiloSottile/age/releases', 'Download age and age-keygen') + '</li></ul>'
  + block('java -version\ndocker version\ndocker compose version\nnode --version\nnpm --version\nnpx --version\nk3d version\nkubectl version --client\npython3 --version\nage --version\ncommand -v age-keygen jq openssl curl forge cast git timeout')
  + '<h2>Follow the deployment</h2><ol><li>The launcher deploys two PostgreSQL databases, Kafka, and Besu on local-path volumes and creates the two six-partition Kafka topics.</li><li>It deploys the contract on Besu, runs the bridge Flyway job, then initializes the signer nonce and burn cursor from the chain. The bridge validates the recorded genesis, deployment block and runtime code hashes at startup.</li><li>It brings up the bank and three bridge replicas. The settlement step submits a simulated $2.50 deposit, verifies the mint, adds the test redemption authorization on both sides, and checks for one payout debit and zero supply. The holder signs the burn with a different key from the bridge signer, so the signer and durable nonce cursor still agree.</li></ol>'
  + '<h2>Check autoscaling before backup</h2><p>After settlement, apply the original HPA in the disposable source cluster. If you paused the source cluster, start it with <code>k3d cluster start wusd-course-source</code> first. The exercise waits for the controller to become active and temporarily raises its minimum to four. It checks controller reconciliation and then returns the lab to three replicas. A CPU-driven scale test would need a separate controlled workload.</p>'
  + block("(set -e\ncd \"$HOME/wusd-course\"\nSTATE=\"$HOME/wusd-course/wusd-lab-private/kubernetes\"\nTOOL=\"$HOME/wusd-course/lab-tools/kubernetes-recovery.sh\"\nbash \"$TOOL\" connect-source wusd-lab \"$STATE\"\nK=(kubectl --kubeconfig \"$STATE/kubeconfig\" --context k3d-wusd-course-source -n wusd)\n\"${K[@]}\" apply -f wusd-lab/infrastructure/kubernetes/60-hpa.yaml\ntrap '\"${K[@]}\" delete hpa bridge --ignore-not-found; \"${K[@]}\" scale deployment/bridge --replicas=3' EXIT\n\"${K[@]}\" wait --for=condition=ScalingActive hpa/bridge --timeout=100s\n\"${K[@]}\" patch hpa bridge --type=merge -p '{\"spec\":{\"minReplicas\":4}}'\n\"${K[@]}\" wait --for=jsonpath='{.status.readyReplicas}'=4 deployment/bridge --timeout=150s\n\"${K[@]}\" get hpa/bridge\n)")
  + '<h2>Follow the recovery</h2><ol><li>Backup removes the autoscaler, suspends the audit CronJob, and waits for writer pods to stop. It uses the readiness SQL and captures logical database dumps, Kafka positions, the Besu checkpoint, Kubernetes objects and four volume archives.</li><li>Verify uses the trusted public key and checks all signed inventory entries. Keep the private lab state directory and the same finished learner commit for the documented restore command. In addition to the encrypted checkpoint and trusted public key, the wrapper reads the age identity, deployment and settlement records, and the saved source kubeconfig. Store private material in a separate protected backup if you copy the sealed bundle elsewhere.</li><li>Restore creates a distinct recovery cluster, writes the four empty volumes, and starts the dependency pods for comparison. It checks the historical chain anchor and signer nonce, PostgreSQL data and sequences, Kafka topic IDs and offsets, and the payout count. All application deployments stay at zero.</li></ol>'
  + '<p>Toxiproxy loads the private Besu route from a ConfigMap on every start. The Kafka client used by this local recovery lab is plaintext inside the disposable cluster. The mount provides the filename expected by the capstone recovery tool. The security milestone’s TLS deployment has separate prerequisites.</p>'
  + '<h2>Diagnose and resume</h2><p>Check pods, PVCs, and events with the explicit context. A failed deployment can leave a partial cluster. Keep the logs and either correct the failing prerequisite or discard that disposable cluster and repeat with a fresh state folder. A failed restore can leave a partially populated target namespace. Preserve the signed checkpoint and recreate only the disposable recovery cluster before trying again.</p>'
  + block('STATE="$HOME/wusd-course/wusd-lab-private/kubernetes"\nkubectl --kubeconfig "$STATE/kubeconfig" --context k3d-wusd-course-source -n wusd get pods,pvc,events\nkubectl --kubeconfig "$STATE/kubeconfig" --context k3d-wusd-course-source -n wusd logs job/bridge-migrate-v13\nkubectl --kubeconfig "$STATE/kubeconfig" --context k3d-wusd-dr -n wusd get pods,pvc,events')
  + '<p>After recording the comparison, stop the disposable recovery cluster with <code>k3d cluster stop wusd-dr</code> if you want to inspect it later. When you start it again, refresh the saved kubeconfig. Docker can assign a new loopback API port. The deployments remain scaled to zero. Deleting a disposable cluster removes its live data. Keep its signed checkpoint in a separate directory if you intend to repeat the exercise. Wait for <code>CHECKPOINT SEALED</code> and a successful verification before restoring. If backup is interrupted, run the standalone verification from Lesson 24. If it succeeds, continue with restore. If verification fails and the checkpoint directory already exists, keep it for diagnosis. The backup tool refuses to overwrite it, and the source workloads may already be stopped. For a disposable rerun, retire only the clusters from this lab, create a fresh private state directory, and repeat deploy and settle before attempting another backup. The backup and restore steps move four volumes and may take several minutes.</p>'
  + block('cd ~/wusd-course/wusd-lab\nSTATE="$HOME/wusd-course/wusd-lab-private/kubernetes"\nTOOL="$HOME/wusd-course/lab-tools/kubernetes-recovery.sh"\nk3d cluster start wusd-dr\nbash "$TOOL" connect-recovery . "$STATE"\nkubectl --kubeconfig "$STATE/kubeconfig" --context k3d-wusd-dr -n wusd get deploy,sts,pods,pvc')))
for (const file of ['site.css', 'site.js']) copyFileSync(resolve(root, 'assets', file), resolve(root, 'dist', file))
for (const file of ['compose.kafka-persistence.yaml', 'launch-service.sh', 'wusd.env.example', 'besu-dev.sh', 'besu-genesis.json', 'kubernetes-recovery.sh']) write('labs/' + file, readFileSync(resolve(root, 'labs', file), 'utf8'))
