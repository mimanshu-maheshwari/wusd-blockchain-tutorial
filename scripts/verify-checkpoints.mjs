import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const source = process.argv[2] || 'dist'
const options = new Set(process.argv.slice(3))
const runLabs = options.has('--run')
const runStarters = options.has('--scaffold')
const base = /^https?:\/\//.test(source) ? new URL(source.endsWith('/') ? source : source + '/') : null
async function read(path) {
  if (!base) return readFileSync(resolve(source, path))
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(30_000) })
  assert.equal(response.status, 200, path)
  return Buffer.from(await response.arrayBuffer())
}

const lessons = JSON.parse(readFileSync(new URL('../course/lessons.json', import.meta.url)))
mkdirSync('.work', { recursive: true })
const work = resolve(mkdtempSync('.work/lesson-replay-'))
const repo = resolve(work, 'wusd-lab')
const logs = resolve(work, 'logs')
mkdirSync(repo)
mkdirSync(logs)
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
const encode = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const decode = value => value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&')
const cached = new Map()
const files = new Set()
const select = process.env.WUSD_VERIFY_LESSONS?.split(',')
git('init', '-q')
git('config', 'user.name', 'wUSD Learner')
git('config', 'user.email', 'learner@example.invalid')
git('config', 'core.autocrlf', 'false')
console.log('Learner workspace ' + repo)

function bash(label, command, timeout = 180_000) {
  const started = Date.now()
  const run = spawnSync('bash', ['-eo', 'pipefail', '-c', command], {
    cwd: repo, encoding: 'utf8', timeout, maxBuffer: 15_000_000,
    env: { ...process.env, GRADLE_OPTS: (process.env.GRADLE_OPTS || '') + ' -Dorg.gradle.console=plain' }
  })
  const body = (run.stdout || '') + (run.stderr || '') + (run.error || '')
  const log = resolve(logs, label + '.log')
  writeFileSync(log, body)
  if (run.status !== 0) {
    const last = body.split('\n').slice(-25).join('\n')
    throw Error(label + ' failed. See ' + log + '\n' + last)
  }
  console.log(label + ' passed in ' + Math.round((Date.now() - started) / 1000) + 's')
}

async function hello() {
  const stream = createWriteStream(resolve(logs, 'hello.log'))
  const processRun = spawn('bash', ['./gradlew', 'bootRun'], {
    cwd: resolve(repo, 'bridge-service'), detached: true, env: { ...process.env, SERVER_PORT: '18086' }
  })
  processRun.stdout.pipe(stream, { end: false })
  processRun.stderr.pipe(stream, { end: false })
  const close = new Promise(done => processRun.once('close', done))
  try {
    for (let step = 0; step < 45; step++) {
      try {
        const response = await fetch('http://127.0.0.1:18086/api/v1/hello', { signal: AbortSignal.timeout(1500) })
        if (response.ok) {
          assert.equal((await response.json()).status, 'RUNNING')
          const health = await fetch('http://127.0.0.1:18086/actuator/health', { signal: AbortSignal.timeout(1500) })
          assert.equal(health.status, 200)
          assert.equal((await health.json()).status, 'UP')
          console.log('Lesson 1 hello returned RUNNING and Actuator health returned UP')
          return
        }
      } catch (error) {
        if (error instanceof assert.AssertionError) throw error
      }
      if (processRun.exitCode !== null) break
      await wait(1000)
    }
    throw Error('Lesson 1 hello endpoint did not start; see ' + resolve(logs, 'hello.log'))
  } finally {
    if (processRun.exitCode === null) process.kill(-processRun.pid, 'SIGTERM')
    await close
    stream.end()
  }
}

for (const id of [...lessons.map(([id]) => id), 'finish']) {
  const page = id === 'finish' ? 'finish.html' : 'lesson-' + id.replace('.', '-') + '.html'
  const html = (await read(page)).toString('utf8')
  const manifest = JSON.parse(await read('source/lesson-' + id + '.json'))
  assert.ok(manifest.length, 'Missing files at ' + id)
  assert.doesNotMatch(html, /mimanshu[-_ ]maheshwari|projects\/mm|git (?:remote add|fetch reference|clone\s+\S*wusd-stablecoin-capstone)/i, page)
  const scaffold = html.match(new RegExp('<div data-scaffold-id="' + id.replace('.', '\\.') + '">[\\s\\S]*?<pre><code>([\\s\\S]*?)</code></pre>'))
  if (runStarters && (id === '1' || id === '12')) {
    assert.ok(scaffold, 'Missing published scaffold for ' + id)
    bash('scaffold-' + id, decode(scaffold[1]).replaceAll('~/wusd-course', work).replaceAll('$HOME/wusd-course', work))
  }

  await Promise.all(manifest.filter(entry => entry.action !== 'Remove').map(async entry => {
    if (cached.has(entry.hash)) return
    const bytes = await read(entry.asset)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.hash, entry.path)
    cached.set(entry.hash, bytes)
  }))
  for (const entry of manifest) {
    const file = resolve(repo, entry.path)
    assert.ok(file.startsWith(repo + sep), entry.path)
    assert.ok(html.includes(encode(entry.path)), entry.path + ' is absent from ' + page)
    if (entry.action === 'Remove') {
      assert.ok(files.delete(entry.path), 'Cannot remove missing file ' + entry.path)
      unlinkSync(file)
      continue
    }
    assert.equal(files.has(entry.path), entry.action === 'Edit', entry.path)
    const bytes = cached.get(entry.hash)
    assert.ok(html.includes('data-source-path="' + encode(entry.path) + '"'), 'Missing file listing ' + entry.path)
    assert.ok(html.includes('href="' + entry.asset + '"'), 'Missing file download ' + entry.path)
    if (!entry.binary) {
      assert.ok(html.includes('<pre><code>' + encode(bytes.toString('utf8')) + '</code></pre>'), 'Full source differs at ' + entry.path)
    }
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, bytes)
    execFileSync('chmod', [entry.mode === '100755' ? '755' : '644', file])
    files.add(entry.path)
  }
  git('add', '-A')
  const index = git('ls-files').split('\n').filter(Boolean)
  assert.deepEqual(index, [...files].sort(), 'Unexpected scaffold or missing files at ' + id)
  git('commit', '-qm', 'Complete wUSD lesson ' + id)
  git('tag', id === 'finish' ? 'wusd-course-finished' : 'wusd-lesson-' + id)
  console.log('Checkpoint ' + id + ' rebuilt from ' + manifest.length + ' published file changes')

  if (runLabs && id !== 'finish' && (!select || select.includes(id))) {
    const check = html.match(/<h2>Verify and troubleshoot<\/h2>[\s\S]*?<pre><code>([\s\S]*?)<\/code><\/pre>/)
    assert.ok(check, 'Missing verification block for ' + id)
    const command = decode(check[1]).split('\n# Terminal 1')[0]
    bash('lesson-' + id, command)
    if (id === '1') await hello()
  }
}

assert.equal(git('remote', '-v'), '')
if (options.has('--finish')) {
  bash('finish-rehearsal', [
    'bash scripts/wsl-doctor.sh',
    'WUSD_FORGE_STD_REF=15b2df92a05d4d2f76a06653872fefb287e0e01c bash scripts/wsl-setup.sh',
    'bash scripts/run-local-e2e.sh'
  ].join('\n'), 420_000)
  assert.match(readFileSync(resolve(logs, 'finish-rehearsal.log'), 'utf8'), /BURN_PAYOUT_DEBIT\|2500000\|1/)
}
console.log('Completed the source replay without a Git remote.')
