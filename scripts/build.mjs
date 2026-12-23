import { renderSource, assetFor } from './source-listings.mjs'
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
function page(title, content, current = '', stage = '') {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta name="description" content="A hands-on course in building the wUSD stablecoin bridge from scratch.">'
    + '<title>' + escape(title) + ' | Build wUSD</title><link rel="stylesheet" href="site.css"><script src="site.js" defer></script></head>'
    + '<body data-current="' + current + '" data-stage="' + stage + '"><a class="skip" href="#main">Skip to content</a>'
    + '<header><a class="brand" href="index.html"><span aria-hidden="true">w</span> Build wUSD</a><nav aria-label="Quick links">'
    + '<a href="index.html">Course</a><a href="reference.html">Lab reference</a><a href="resume.html">Pause &amp; resume</a></nav></header>'
    + '<div class="layout"><aside><nav aria-label="Lessons"><h2>Lessons</h2><p id="progress" aria-live="polite"></p>'
    + '<input id="filter" type="search" aria-label="Find a lesson" placeholder="Find a lesson">' + stageNav
    + '</nav></aside><main id="main">' + content + '</main></div>'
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
const setup = "mkdir -p ~/wusd-course/wusd-lab ~/wusd-course/lab-tools\ncd ~/wusd-course/wusd-lab\ngit init\n# Set a local author if Git is not configured on this machine.\ngit config --get user.name || git config user.name \"wUSD Learner\"\ngit config --get user.email || git config user.email learner@example.invalid"
function quiz(id, number, question, answers, correct, explanation) {
  return '<form class="quiz" data-key="' + id + '-' + number + '" data-correct="' + correct + '"><fieldset><legend>'
    + escape(question) + '</legend>' + answers.map((answer, index) => '<label><input type="radio" name="answer" value="'
    + index + '" required> <span>' + escape(answer) + '</span></label>').join('')
    + '</fieldset><button type="submit">Check answer</button> <button type="reset" class="quiet">Retry</button>'
    + '<p class="feedback" role="status" hidden></p><template>' + escape(explanation) + '</template></form>'
}
function map(stage) {
  const nodes = [['HTTP API', 1], ['PostgreSQL', 1], ['Kafka', 2], ['Besu / wUSD', 3], ['Bank ledger', 4]]
  return '<nav class="flow" aria-label="System components">' + nodes.filter(([, introduced]) => introduced <= stage)
    .map(([label], index) => link(pathFor(['2', '3', '6', '12', '16.1'][index]), label)).join('') + '</nav>'
}
const stageCards = stages.slice(1).map(([name], index) => {
  const stage = index + 1
  const items = lessons.filter(([id]) => stageFor(id) === stage)
  return '<section class="panel"><div class="kicker">Stage ' + stage + (stage > 4 ? ' · Advanced' : '') + '</div><h3>'
    + escape(name) + '</h3><ul>' + items.map(([id,, title]) => '<li>' + link(pathFor(id), id + ' · ' + title) + '</li>').join('') + '</ul></section>'
}).join('')
write('index.html', page('Start here', '<div class="hero"><div class="kicker">A project-based blockchain course</div>'
  + '<h1>Build the wUSD stablecoin bridge</h1><p>Start with an empty Git repository. Build a Java service, connect it to a development blockchain, and follow one simulated dollar deposit all the way to a token burn and payout.</p>'
  + '<a class="primary" href="lesson-1.html">Start lesson 1</a> <a id="continue" class="secondary" hidden>Resume lesson</a></div>'
  + '<section><h2>What we’re building</h2><p>A banking simulator records a deposit. A Java bridge coordinates minting an ERC-20 token on Besu. A holder burns the token and the bridge coordinates a payout with the simulator.</p>' + map(4)
  + '<h2>Why build it?</h2><p>You’ll see which parts need a blockchain, which need an ordinary database, and what evidence connects them when a process stops mid-transaction.</p>'
  + '<h2>Who it’s for</h2><p>You can read basic Java and run shell commands. The lessons teach the blockchain and distributed-systems concepts as you build.</p>'
  + '<h2>How to follow along</h2><p>Use Bash and Java 25. On Windows, run the labs in Ubuntu under WSL. Each lesson shows every file you add or replace, where it belongs, how to verify your work, and when to commit it.</p></section>'
  + '<h2>Course map</h2><div class="cards">' + stageCards + '</div>'))
for (const [index, row] of lessons.entries()) {
  const [id,, title, concept, build, check, evidence, question, a, b, c, answer, explanation] = row
  const checkpoint = checkpoints[id]
  const stage = stageFor(id)
  const scaffold = scaffolds[id]
  const source = renderSource(id, checkpoint, blobs, sourceOptions, scaffold?.[2])
  const practice = (id === '1' ? '<h3>Start an empty learner repository</h3>' + block(setup) : '')
    + (scaffold ? '<div data-scaffold-id="' + id + '"><h3>Generate the starter project</h3><p>' + escape(scaffold[0]) + '</p>' + block(scaffold[1]) + '</div>' : '')
    + source.content
  const command = id === '1' ? check + '\n# Terminal 1\n(cd bridge-service && bash ./gradlew bootRun)\n# Terminal 2\ncurl -fsS http://localhost:8080/api/v1/hello' : check
  const [reviewQuestion, reviewA, reviewB, reviewC, reviewAnswer, reviewExplanation] = reviews[id]
  const lab = practiceByLesson[id]
  const support = id === '18'
    ? '<p>Save ' + downloadLink('StructuredConcurrencyLab.java', 'StructuredConcurrencyLab.java') + ' in <code>~/wusd-course/lab-tools</code>.</p>'
      + '<details class="panel"><summary>Full standalone Java exercise</summary>' + block(blobs[checkpoints.structuredConcurrency.hash].text, 'Full file') + '</details>'
    : id === '21' || id === '24'
      ? '<p>Save ' + downloadLink('kubernetes-recovery.sh', 'kubernetes-recovery.sh') + ' in <code>~/wusd-course/lab-tools</code>.</p>'
      : id === '10' ? '<p>Follow the setup on the ' + link('reference.html', 'Lab reference') + ' before running the checks below.</p>' : ''
  const labBlock = lab ? '<h2>Hands-on lab</h2><p>' + escape(lab[0]) + '</p>' + support + block(lab[1]) : ''
  const before = index ? pathFor(lessons[index - 1][0]) : 'index.html'
  const migrationNote = id === '3' ? '<p>Save the V1 migration exactly as shown. Later lessons keep this file intact so Flyway can apply V2 and V3 to the existing database.</p>' : ''
  const after = index + 1 === lessons.length ? 'finish.html' : pathFor(lessons[index + 1][0])
  const content = '<div class="kicker">Stage ' + stage + ' · Lesson ' + id + '</div><h1>' + escape(title) + '</h1>'
    + map(stage) + '<h2>Concept</h2><p>' + escape(concept) + '</p>'
    + quiz(id, 1, question, [a, b, c], answer, explanation)
    + '<h2>Build it in wUSD</h2><p>' + escape(build) + '</p>' + migrationNote + practice
    + labBlock
    + (id === '21' || id === '24' ? '<p>' + link('kubernetes-lab.html', 'Kubernetes and recovery lab notes') + '</p>' : '')
    + '<h2>Verify and troubleshoot</h2>' + block(command) + '<p>' + escape(evidence) + '</p>'
    + (stage >= 5 ? '<p>See the ' + link('finish.html#final-files', 'final runbook files') + ' for environment prerequisites and live commands.</p>' : '')
    + '<h2>Save your checkpoint</h2><p>Stage only the lesson files and check the summary before saving your verified work in Git. Keep credentials, generated data and private logs outside Git.</p>'
    + block(source.stage + '\ngit diff --cached --stat\ngit commit -m "Complete wUSD lesson ' + id + '"\ngit tag wusd-lesson-' + id)
    + '<p>' + link('reference.html', 'Official tool and concept references') + '</p>'
    + '<h2>Review exercise</h2><p>Pick one file from this checkpoint and explain which component owns the state it touches. Use the verification output to name one thing you can establish and one thing that still requires a different source of evidence.</p>'
    + quiz(id, 2, reviewQuestion, [reviewA, reviewB, reviewC], reviewAnswer, reviewExplanation)
    + '<div class="pager"><a href="' + before + '">Previous</a><button type="button" id="complete">Mark lesson complete</button><a href="' + after + '">Next</a></div>'
  write(pathFor(id), page(title, content, id, String(stage)))
}
const finalSource = renderSource('finish', checkpoints.finish, blobs, sourceOptions)
write('finish.html', page('Run the finished demo', '<h1>Run the finished demo</h1><p>Review and apply the final fixes and runbook updates after Lesson 24.</p>'
  + '<h2 id="final-files">Write the final files</h2>' + finalSource.content + '<h2>Save and verify</h2><p>Commit the finished project, then run its local rehearsal.</p>'
  + block(finalSource.stage + '\ngit diff --cached --stat\ngit commit -m "Finish the wUSD tutorial"\ngit tag wusd-course-finished\nbash scripts/wsl-doctor.sh\nWUSD_FORGE_STD_REF=15b2df92a05d4d2f76a06653872fefb287e0e01c bash scripts/wsl-setup.sh\nbash scripts/run-local-e2e.sh')
  + '<h2>Expected evidence</h2><p>The disposable rehearsal posts a $2.50 simulated deposit, mints 2,500,000 base units, burns them, acknowledges the payout, and checks for one simulated debit. Look for <code>Full run exit=0</code>, then open the reported summary and burn receipt. Copy reviewed evidence to your lab notes before closing the terminal. For a timeout, start with the bank, bridge and container logs in the reported directory.</p>'
  + '<p>' + link('kubernetes-lab.html', 'Optional Kubernetes and recovery lab') + '</p>'
  + quiz('finish', 1, 'Which evidence shows the simulated fiat payout really happened?', ['The burn transaction was submitted', 'The bank ledger contains the matching payout debit', 'The contract symbol is wUSD'], 1, 'The ledger debit records the simulated fiat-side effect. The burn receipt is chain-side evidence.')))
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
  + '<h2>Development Besu and Foundry</h2><p>From Lesson 10, create a local, single-validator Besu IBFT2 lab using the capstone’s end-to-end genesis fixture. You need Docker, Foundry, jq and OpenSSL. Download the Bash script and genesis template to <code>~/wusd-course/lab-tools</code>. The wallet command prompts for a password and writes an encrypted keystore. The next command prefunds only the public address in the new development genesis.</p>'
  + block("cd ~/wusd-course\nLAB=\"$HOME/wusd-course/wusd-lab-private\"\nmkdir -p \"$LAB/keystores\"\nchmod 700 \"$LAB\" \"$LAB/keystores\"\ncast wallet new \"$LAB/keystores\" deployer\nFUNDED_ADDRESS=$(cast wallet address --keystore \"$LAB/keystores/deployer\")\nbash lab-tools/besu-dev.sh init \"$LAB/besu\" \"$FUNDED_ADDRESS\"\nbash lab-tools/besu-dev.sh start \"$LAB/besu\"\ncast chain-id --rpc-url http://127.0.0.1:8545\ncast balance \"$FUNDED_ADDRESS\" --rpc-url http://127.0.0.1:8545")
  + '<p>Expect chain ID 1337 and a positive balance. If the private Besu directory already exists, skip wallet creation and init, then use start. Use stop with the same directory to pause the chain. The genesis, validator key and named Docker volume keep its state available. Never use the lab’s keys on another network.</p>'
  + '<p>' + downloadLink('besu-dev.sh', 'Besu lab script') + ' · ' + downloadLink('besu-genesis.json', 'Development genesis template') + '</p>'
  + '<h2>Official documentation and downloads</h2><ul>' + resources.map(([label, url]) => '<li>' + link(url, label) + '</li>').join('') + '</ul>'))
write('resume.html', page('Pause and resume', '<h1>Pause and resume</h1><h2>Save before leaving</h2><ul>'
  + '<li>Commit your lesson source and tag the working checkpoint. Keep an uncommitted exercise in a local branch or stash before changing checkpoints.</li>'
  + '<li>Record tool versions, Compose file paths and project names, container image versions, and chain and database configuration. Save local config in a file outside Git and reload it in Bash when you start a service.</li>'
  + '<li>Use a password-protected development keystore. Keep backup copies encrypted. Never commit passwords, seed phrases, private keys, credential-bearing RPC URLs, or secret-filled logs.</li>'
  + '<li>Stop stateful stacks with the runbook’s stop commands. Keep the same Docker daemon and Compose project names. Preserve database volumes and the generated Besu directory, validator identity and chain data. The repository’s basic Kafka Compose service has no explicit named data volume. Treat broker recreation as a fresh broker unless you have configured and verified persistent storage.</li></ul>'
  + '<h2>Restart from saved configuration</h2><p>' + escape("Download the sample configuration, launcher, and Compose overlay to ~/wusd-course/lab-tools. Keep a private config file and use the launcher to read it every time. Set the deployment-specific keys from your checkpoint’s application.yml.") + '</p>' + block("cd ~/wusd-course\nmkdir -p wusd-lab-private\nchmod 700 wusd-lab-private\ncp -n lab-tools/wusd.env.example wusd-lab-private/wusd.env\nchmod 600 wusd-lab-private/wusd.env\n# Fill in your private environment settings before starting the service.\nbash lab-tools/launch-service.sh wusd-lab wusd-lab-private/wusd.env bridge-service") + '<p>' + escape("On a fresh disposable Kafka lab, start and stop Compose with the same project name and both Compose files. The overlay stores Kafka data in a named volume. Switching an existing broker to this overlay starts with empty storage; preserve and migrate its data first if you need it.") + '</p>' + block("cd ~/wusd-course\ndocker compose -p wusd-lab -f wusd-lab/infrastructure/docker/compose.yaml \\\n  -f lab-tools/compose.kafka-persistence.yaml up -d\n# To pause, use the same command with stop instead of up -d.\ndocker volume inspect wusd-lab_wusd_kafka_data") + '<p>' + downloadLink('wusd.env.example', 'Example environment file') + ' · ' + downloadLink('compose.kafka-persistence.yaml', 'Kafka persistence overlay') + ' · ' + downloadLink('launch-service.sh', 'Bash launcher') + '</p>'
  + '<h2>Recover a database started with the earlier Lesson 3</h2><p>If Flyway reports V1 applied checksum <code>1822764345</code> and resolved checksum <code>645069571</code>, the two historical V1 files describe the same schema with different formatting. Keep your existing database and override the runtime migration directory with the original V1 plus the current V2 and later files. Leave the versioned source unchanged. Use these commands only for a local database that reports those checksums, and back up PostgreSQL first.</p>'
  + '<p>Save ' + downloadLink('legacy-v1.sql', 'legacy-v1.sql') + ' in <code>~/wusd-course/lab-tools</code>.</p>'
  + block("cd ~/wusd-course/wusd-lab\nLAB=\"$HOME/wusd-course/wusd-lab-private\"\nBOOTSTRAP=\"$LAB/legacy-migrations\"\nmkdir -p \"$BOOTSTRAP\"\nchmod 700 \"$LAB\" \"$BOOTSTRAP\"\ncp bridge-service/src/main/resources/db/migration/V*.sql \"$BOOTSTRAP/\"\ncp ~/wusd-course/lab-tools/legacy-v1.sql \"$BOOTSTRAP/V1__create_mint_operations.sql\"\n# For this existing database only. Repeat the copy after each source checkpoint.\n(cd bridge-service && SPRING_FLYWAY_LOCATIONS=\"filesystem:$BOOTSTRAP\" bash ./gradlew bootRun)")
  + '<h2>Save a deployment record</h2><p>Record network name, chain ID, genesis block hash, contract address, deployer and role addresses, deployment transaction and block, receipt, source commit, compiler and optimizer settings, constructor arguments, ABI, and runtime bytecode hash. Include explorer verification status if it exists. Keep public metadata apart from credentials.</p>'
  + block('mkdir -p "$HOME/wusd-lab-records"\ncd ~/wusd-course/wusd-lab\ngit rev-parse HEAD > "$HOME/wusd-lab-records/source-commit.txt"\n# Set RPC_URL and WUSD_ADDRESS from your local saved deployment settings.\ncast chain-id --rpc-url "$RPC_URL" > "$HOME/wusd-lab-records/chain-id.txt"\ncast block 0 --json --rpc-url "$RPC_URL" > "$HOME/wusd-lab-records/genesis.json"\ncast code "$WUSD_ADDRESS" --rpc-url "$RPC_URL" > "$HOME/wusd-lab-records/runtime.hex"\ncast keccak "$(cat "$HOME/wusd-lab-records/runtime.hex")" > "$HOME/wusd-lab-records/runtime-hash.txt"')
  + '<h2>Resume safely</h2><ol><li>Open Bash, enter the learner repository and inspect <code>git status</code> and <code>git tag --list</code>. Reload the saved config into each process launcher.</li>'
  + '<li>Start Docker and the existing stacks. Check database readiness, Flyway migrations and Kafka configuration.</li>'
  + '<li>Compare chain ID, genesis identity and the contract bytecode to the saved values. Inspect unresolved receipts and journal records before enabling settlement or sending a replacement operation.</li>'
  + '<li>If the development chain has been lost, restore coordinated state from a backup or start a fresh disposable chain and fresh matching journals. A public deployment can outlive your machine if the underlying network persists. A local deployment needs its chain data.</li></ol>'
  + '<p>' + link('reference.html', 'Lab reference and local tools') + '</p>'
  + '<h2>Browser progress</h2><p>Lesson completion and selected quiz answers save in this browser. Export a copy for another device or profile. Browser progress does not contain lab secrets or recreate containers.</p>'
  + '<div class="progress-tools"><button type="button" id="export-progress">Export progress</button><label for="import-progress">Import progress</label><input id="import-progress" type="file" accept="application/json"><p id="import-result" role="status"></p></div>'))
write('kubernetes-lab.html', page('Kubernetes and recovery lab', '<h1>Kubernetes and recovery lab</h1>'
  + '<p>Save your final local checkpoint in ' + link('finish.html', 'Finish') + ' first. Follow ' + link('lesson-21.html', 'Lesson 21') + ' to create and settle the source cluster. Follow ' + link('lesson-24.html', 'Lesson 24') + ' to seal and restore its checkpoint. The launcher runs the capstone on two separate single-server k3d clusters and uses a private kubeconfig. Keep the directory out of Git. It contains simulated credentials, signing material, an age identity, and a checkpoint encrypted to that identity.</p>'
  + '<h2>Follow the deployment</h2><ol><li>The launcher deploys two PostgreSQL databases, Kafka, and Besu on local-path volumes and creates the two six-partition Kafka topics.</li><li>It runs the bridge Flyway job, deploys the contract, and initializes the signer nonce and burn cursor from the chain. The bridge validates the recorded genesis, deployment block and runtime code hashes at startup.</li><li>It brings up the bank and three bridge replicas. The settlement step submits a simulated $2.50 deposit, verifies the mint, adds the test redemption authorization on both sides, and checks for one payout debit and zero supply. The holder signs the burn with a different key from the bridge signer, so the signer and durable nonce cursor still agree.</li></ol>'
  + '<h2>Check autoscaling before backup</h2><p>After settlement, apply the original HPA in the disposable source cluster. The exercise waits for the controller to become active and temporarily raises its minimum to four. It checks controller reconciliation and then returns the lab to three replicas. A CPU-driven scale test would need a separate controlled workload.</p>'
  + block("cd \"$HOME/wusd-course\"\nSTATE=\"$HOME/wusd-course/wusd-lab-private/kubernetes\"\n(set -e\nK=(kubectl --kubeconfig \"$STATE/kubeconfig\" --context k3d-wusd-course-source -n wusd)\n\"${K[@]}\" apply -f wusd-lab/infrastructure/kubernetes/60-hpa.yaml\ntrap '\"${K[@]}\" delete hpa bridge --ignore-not-found; \"${K[@]}\" scale deployment/bridge --replicas=3' EXIT\n\"${K[@]}\" wait --for=condition=ScalingActive hpa/bridge --timeout=100s\n\"${K[@]}\" patch hpa bridge --type=merge -p '{\"spec\":{\"minReplicas\":4}}'\n\"${K[@]}\" wait --for=jsonpath='{.status.readyReplicas}'=4 deployment/bridge --timeout=150s\n\"${K[@]}\" get hpa/bridge\n)")
  + '<h2>Follow the recovery</h2><ol><li>Backup removes the autoscaler, suspends the audit CronJob, and waits for writer pods to stop. It uses the readiness SQL and captures logical database dumps, Kafka positions, the Besu checkpoint, Kubernetes objects and four volume archives.</li><li>Verify uses the trusted public key and checks all signed inventory entries. Retain the encrypted bundle and trusted public key. Keep the age identity and private signing material separate and protected.</li><li>Restore creates a distinct recovery cluster, writes the four empty volumes, and starts the dependency pods for comparison. It checks the historical chain anchor and signer nonce, PostgreSQL data and sequences, Kafka topic IDs and offsets, and the payout count. All application deployments stay at zero.</li></ol>'
  + '<p>Toxiproxy loads the private Besu route from a ConfigMap on every start. The Kafka client used by this local recovery lab is plaintext inside the disposable cluster. The mount provides the filename expected by the capstone recovery tool. The security milestone’s TLS deployment has separate prerequisites.</p>'
  + '<h2>Diagnose and resume</h2><p>Check pods, PVCs, and events with the explicit context. A failed deployment can leave a partial cluster. Keep the logs and either correct the failing prerequisite or discard that disposable cluster and repeat with a fresh state folder. A failed restore can leave a partially populated target namespace. Preserve the signed checkpoint and recreate only the disposable recovery cluster before trying again.</p>'
  + block('STATE="$HOME/wusd-course/wusd-lab-private/kubernetes"\nkubectl --kubeconfig "$STATE/kubeconfig" --context k3d-wusd-course-source -n wusd get pods,pvc,events\nkubectl --kubeconfig "$STATE/kubeconfig" --context k3d-wusd-course-source -n wusd logs job/bridge-migrate-v13\nkubectl --kubeconfig "$STATE/kubeconfig" --context k3d-wusd-dr -n wusd get pods,pvc,events')
  + '<p>After recording the comparison, stop the disposable recovery cluster with <code>k3d cluster stop wusd-dr</code> if you want to inspect it later. Deleting a disposable cluster removes its live data. Keep its signed checkpoint in a separate directory if you intend to repeat the exercise. Wait for <code>CHECKPOINT SEALED</code> before restoring. The backup and restore steps move four volumes and may take several minutes.</p>'
  + '<p>' + downloadLink('kubernetes-recovery.sh', 'Download the lab launcher') + '</p>'))
for (const file of ['site.css', 'site.js']) copyFileSync(resolve(root, 'assets', file), resolve(root, 'dist', file))
for (const file of ['compose.kafka-persistence.yaml', 'launch-service.sh', 'wusd.env.example', 'besu-dev.sh', 'besu-genesis.json', 'kubernetes-recovery.sh']) write('labs/' + file, readFileSync(resolve(root, 'labs', file), 'utf8'))
