import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'

const read = file => readFileSync(resolve('dist', file), 'utf8')
const lessons = JSON.parse(readFileSync('course/lessons.json', 'utf8'))
const { course: checkpoints, blobs } = JSON.parse(readFileSync('course/checkpoints.json', 'utf8'))
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const decode = text => text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&')
const pageFor = id => id === 'finish' ? 'finish.html' : 'lesson-' + id.replace('.', '-') + '.html'

test('all lessons have runnable instructions, feedback and a local checkpoint', () => {
  for (const [id,, title,,,,,,,,, correct, explanation] of lessons) {
    const text = read(pageFor(id))
    assert.ok(text.includes(escape(title)), id)
    assert.ok(text.includes('Verify and troubleshoot'), id)
    assert.ok(text.includes('data-key="' + id + '-2"'), id)
    assert.ok(text.includes('Save your checkpoint'), id)
    assert.ok(text.includes('git tag wusd-lesson-' + id), id)
    assert.ok(text.includes('data-correct="' + correct + '"'), id)
    assert.ok(text.includes(escape(explanation)), id)
  }
})

test('every changed path has the full file or an explicit removal', () => {
  for (const id of [...lessons.map(lesson => lesson[0]), 'finish']) {
    const html = read(pageFor(id))
    const manifest = JSON.parse(read('source/lesson-' + id + '.json'))
    const checkpoint = checkpoints[id]
    assert.match(checkpoint.commit, /^[0-9a-f]{40}$/)
    assert.ok(checkpoint.files.length, id)
    assert.equal(manifest.length, checkpoint.files.length, id)
    for (const [index, record] of manifest.entries()) {
      const source = checkpoint.files[index]
      assert.equal(record.path, source.path)
      assert.equal(record.action, source.action)
      assert.ok(html.includes('<code>' + escape(record.path) + '</code>'), record.path)
      if (record.action === 'Remove') {
        assert.ok(html.includes('git rm --'), record.path)
        continue
      }
      assert.equal(record.mode, source.mode)
      assert.equal(record.hash, source.hash)
      assert.ok(html.includes('data-source-path="' + escape(record.path) + '"'), record.path)
      assert.ok(html.includes('href="' + record.asset + '" download='), record.path)
      const bytes = readFileSync(resolve('dist', record.asset))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), record.hash, record.path)
      if (record.binary) {
        assert.match(record.path, /gradle-wrapper\.jar$/)
        assert.ok(html.includes('Download binary'), record.path)
      } else {
        assert.equal(bytes.toString('utf8'), blobs[record.hash].text)
        assert.ok(html.includes('<pre><code>' + escape(bytes.toString('utf8')) + '</code></pre>'), record.path)
      }
    }
  }
})

test('internal links and assets exist relative to every page', () => {
  for (const path of readdirSync('dist').filter(file => file.endsWith('.html'))) {
    for (const [, href] of read(path).matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^https?:|^#/.test(href)) continue
      assert.ok(existsSync(resolve('dist', href.split('#')[0])), path + ' → ' + href)
    }
  }
})

test('the learner path uses generic directories and needs no capstone checkout', () => {
  for (const path of readdirSync('dist').filter(file => file.endsWith('.html'))) {
    assert.doesNotMatch(read(path), /mimanshu|\/projects\/mm|git fetch reference|git apply --|git restore --source=/i, path)
  }
  assert.match(read('lesson-1.html'), /~\/wusd-course\/wusd-lab/)
  assert.match(read('lesson-6.html'), /\*FiatDepositConsumerTest/)
  const paths = id => JSON.parse(read('source/lesson-' + id + '.json')).map(file => file.path)
  assert.ok(paths('2').some(path => path.endsWith('/InMemoryDepositRepository.java')))
  assert.ok(paths('3').some(path => path.endsWith('/V1__create_mint_operations.sql')))
  assert.ok(!paths('4').some(path => path.endsWith('/V1__create_mint_operations.sql')))
  assert.ok(read('resume.html').includes('1822764345'))
  assert.ok(read('labs/legacy-v1.sql').includes('mint_operations'))
})

test('Spring Initializr and Foundry scaffolds precede the handwritten files', () => {
  for (const [id, command] of [['1', 'https://start.spring.io/starter.zip'], ['12', 'forge init']]) {
    const html = read(pageFor(id))
    const scaffold = html.indexOf('data-scaffold-id="' + id + '"')
    assert.ok(scaffold >= 0, id)
    assert.ok(html.indexOf(command, scaffold) < html.indexOf('data-source-path='), id)
    assert.ok(html.includes(command), id)
  }
})

test('all displayed Bash blocks parse', () => {
  for (const path of readdirSync('dist').filter(file => file.endsWith('.html'))) {
    for (const [, text] of read(path).matchAll(/<span>Bash<\/span>[^]*?<pre><code>([^]*?)<\/code><\/pre>/g)) {
      assert.doesNotThrow(() => execFileSync('bash', ['-n'], { input: decode(text) }), path)
    }
  }
})

test('Kubernetes and recovery lessons ship their runnable launcher', () => {
  assert.ok(decode(read('lesson-21.html')).includes('bash "$TOOL" deploy . "$STATE"'))
  assert.ok(decode(read('lesson-24.html')).includes('bash "$TOOL" backup . "$STATE"'))
  assert.ok(decode(read('lesson-24.html')).includes('bash "$TOOL" restore . "$STATE"'))
  const launcher = read('labs/kubernetes-recovery.sh')
  assert.match(launcher, /WUSD_EXPECTED_DEPLOYMENT_BLOCK_HASH/)
  assert.match(launcher, /toxiproxy-routes/)
  execFileSync('bash', ['-n', resolve('dist', 'labs/kubernetes-recovery.sh')])
})

test('Lesson 1 distinguishes Spring starter output from new wUSD files', () => {
  const html = read('lesson-1.html')
  const summary = path => html.split('data-source-path="' + path + '"')[1].split('</summary>')[0]
  assert.match(summary('bridge-service/build.gradle'), /Replace starter file/)
  assert.match(summary('bridge-service/gradle/wrapper/gradle-wrapper.jar'), /Verify starter file/)
  assert.match(summary('bridge-service/src/main/java/com/mm/wusd/bridge/api/HelloController.java'), /<strong>Create<\/strong>/)
})
