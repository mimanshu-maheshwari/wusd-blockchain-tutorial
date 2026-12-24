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
        assert.ok(decode(html).includes("rm -- '" + record.path + "'"), record.path)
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
  assert.match(launcher, /connect-recovery\) refresh_api_endpoint "\$target_name"/)
  execFileSync('bash', ['-n', resolve('dist', 'labs/kubernetes-recovery.sh')])
})

test('Lesson 1 distinguishes Spring starter output from new wUSD files', () => {
  const html = read('lesson-1.html')
  const summary = path => html.split('<section class="file-step"').find(section => section.includes('data-source-path="' + path + '"')).split('</h4>')[0]
  assert.match(summary('bridge-service/build.gradle'), /Edit starter file/)
  assert.match(summary('bridge-service/gradle/wrapper/gradle-wrapper.jar'), /Keep starter file/)
  assert.match(summary('bridge-service/src/main/java/com/mm/wusd/bridge/api/HelloController.java'), /<span class="file-action">Create<\/span>/)
})

test('review follows verification and files stay in explained build sections', () => {
  for (const id of [...lessons.map(lesson => lesson[0]), 'finish']) {
    const html = read(pageFor(id))
    const verify = html.indexOf('id="verify"')
    const quiz = html.indexOf('class="quiz"')
    assert.ok(verify >= 0 && quiz > verify, id)
    assert.match(html, /<details class="panel file-index"><summary>Files changing in this section/)
    assert.match(html, /<details class="panel git-checkpoint"><summary>Optional Git commands/)
    assert.match(html, /<aside class="lesson-outline"><details><summary>In this lesson/)
    for (const match of html.matchAll(/<section class="file-step" id="([^"]+)">([\s\S]*?)<\/section>/g)) {
      const [, anchor, section] = match
      assert.ok(html.includes('href="#' + anchor + '"'), anchor)
      assert.match(section, /class="file-explanation"><p>(?:<code>)?[^<]+/)
      assert.doesNotMatch(section, /class="file-try"/)
    }
    const phases = [...html.matchAll(/<section class="build-phase" id="([^"]+)"><h3>[^<]+<\/h3><p class="phase-intro">[^<]+<\/p>/g)]
    assert.ok(phases.length, id)
    for (const [, anchor] of phases) assert.ok(html.includes('href="#' + anchor + '"'), anchor)
    if (id !== 'finish') {
      const diagram = html.indexOf('data-architecture id="architecture"')
      if (diagram >= 0) assert.ok(diagram < html.indexOf('id="build"'), id)
    }
  }
})

test('first run precedes support files and burn architecture introduces separate identities', () => {
  const first = read('lesson-1.html')
  const firstRun = first.indexOf('id="first-check"')
  assert.ok(firstRun > first.indexOf('data-source-path="bridge-service/src/main/java/com/mm/wusd/bridge/api/HelloController.java"'))
  assert.ok(firstRun < first.indexOf('Optional starter documentation'))
  assert.match(first, /localhost:8080\/actuator\/health/)
  assert.doesNotMatch(first.match(/<figure class="architecture"[^]*?<\/figure>/)[0], /PostgreSQL/)
  assert.match(first, /<details class="panel"><summary>Optional Git setup/)
  const burn = read('lesson-14.html')
  assert.match(burn, /<figure class="architecture" data-architecture id="architecture">/)
  assert.match(burn, /<dt>Burn ID<\/dt>[\s\S]*<dt>Event location<\/dt>[\s\S]*<dt>Payout ID<\/dt>/)
  assert.match(burn, /Lesson 16\.1 builds that banking side/)
})


test('Kubernetes recovery setup and Finish handle skipped intermediate Git checkpoints', () => {
  for (const id of ['21', '24']) {
    const lesson = read(pageFor(id))
    const verification = lesson.indexOf('id="verify"')
    const mkdir = lesson.indexOf('mkdir -p ~/wusd-course/lab-tools')
    const setup = lesson.indexOf('href="kubernetes-lab.html#prepare-lab"')
    assert.ok(setup >= 0 && setup < verification)
    assert.ok(verification >= 0 && verification < lesson.indexOf('<h2>Hands-on lab</h2>'))
    assert.ok(mkdir >= 0 && mkdir < lesson.indexOf('download="kubernetes-recovery.sh"'))
  }
  const git = decode(read('finish.html').split('class="panel git-checkpoint"')[1].split('</details>')[0])
  for (const { path, action } of checkpoints['3'].files) {
    if (action === 'Remove') assert.ok(git.includes("git add -u -- '" + path + "'"), path)
  }
  const guide = decode(read('kubernetes-lab.html'))
  assert.ok(guide.includes('(set -e\ncd "$HOME/wusd-course"'))
  assert.ok(guide.includes('If backup is interrupted'))
  assert.ok(guide.includes('connect-recovery . "$STATE"'))
  for (const [id] of lessons) {
    const content = read(pageFor(id))
    for (const match of content.matchAll(/class="file-later"><strong>Coming later<\/strong> <a href="[^"]+">Lesson ([\d.]+)/g)) {
      assert.ok(Number(match[1]) > Number(id), id)
    }
  }
})


test('interactive commands account for separate terminals and durable deployment records', () => {
  for (const id of ['3', '6']) {
    const html = read(pageFor(id))
    const blocks = [...html.matchAll(/<span>Bash<\/span>[^]*?<pre><code>([^]*?)<\/code><\/pre>/g)]
      .map(match => decode(match[1]))
    const server = blocks.find(command => command.includes('bash ./gradlew bootRun'))
    assert.ok(server)
    assert.match(server, /^cd ~\/wusd-course\/wusd-lab/m)
    assert.doesNotMatch(server, /curl|psql|docker compose/)
    assert.ok(blocks.some(command => command.includes('curl')))
  }
  const rpc = decode(read('lesson-10.html'))
  assert.ok(rpc.includes('cast block 0 --field hash'))
  assert.ok(rpc.includes('eth_getTransactionReceipt "$UNKNOWN"'))
  for (const id of ['12', '14']) {
    const html = decode(read(pageFor(id)))
    assert.ok(html.includes('lesson-' + id + '-deployment'))
    assert.ok(html.includes('mktemp "$RECORD/forge.XXXXXX"'))
    assert.ok(html.includes('mv -- "$result" "$RECORD/deploy.json"'))
  }
  const system = read('lesson-16-2.html')
  assert.ok(system.indexOf('id="verify"') >= 0 && system.indexOf('id="verify"') < system.indexOf('<h2>Hands-on lab</h2>'))
})

test('ordinary optional Git saves include earlier lesson files and known removals', () => {
  const html = decode(read('lesson-14.html').split('class="panel git-checkpoint"')[1].split('</details>')[0])
  assert.ok(html.includes('git init'))
  assert.ok(html.includes('HelloController.java'))
  assert.ok(html.includes('git add -u --'))
  assert.ok(!html.includes('/disaster-recovery/'))
})

test('starter boilerplate is grouped and small changes are visible without opening a file panel', () => {
  const first = read('lesson-1.html')
  for (const [path, fragment] of [
    ['bridge-service/build.gradle', '<span>Gradle</span>'],
    ['bridge-service/gradle/wrapper/gradle-wrapper.properties', '<span>Properties</span>']
  ]) {
    const section = first.split('<section class="file-step"').find(part => part.includes('data-source-path="' + path + '"'))
    assert.ok(section.indexOf(fragment) >= 0 && section.indexOf(fragment) < section.indexOf('<details'), path)
  }
  const retained = first.split('class="panel support-files starter-files"')[1].split('class="build-phase"')[0]
  assert.match(retained, /bridge-service\/gradlew/)
  assert.match(retained, /BridgeServiceApplication.java/)
  assert.match(first, /<div class="source-file" data-source-path="[^"]+\/HelloController.java"/)
  assert.match(read('lesson-12.html'), /<div class="source-file" data-source-path="contracts\/foundry.toml"/)
  for (const id of ['1','2','6','10','12','14','16.1','19','21','22','24','finish']) {
    const page = read(pageFor(id))
    assert.match(page, /<figure class="architecture" data-architecture id="architecture">/)
    assert.ok(page.indexOf('id="architecture"') < page.indexOf(id === 'finish' ? 'id="final-files"' : 'id="build"'))
  }
})
