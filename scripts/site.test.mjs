import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const read = file => readFileSync(resolve('dist', file), 'utf8')
const lessons = JSON.parse(readFileSync('course/lessons.json', 'utf8'))
const checkpoints = JSON.parse(readFileSync('course/checkpoints.json', 'utf8'))

test('all lessons have runnable instructions, feedback, and linked checkpoint source', () => {
  for (const [id,, title,,,,,,,,, correct, explanation] of lessons) {
    const text = read('lesson-' + id.replace('.', '-') + '.html')
    assert.ok(text.includes(title.replaceAll('&', '&amp;')), id)
    assert.ok(text.includes('Verify and troubleshoot'))
    assert.ok(text.includes('data-key="' + id + '-2"'), id)
    assert.ok(text.includes('Save your checkpoint'))
    assert.ok(text.includes('data-correct="' + correct + '"'), id)
    assert.ok(text.includes(explanation.replaceAll('&', '&amp;')), id)
    assert.match(checkpoints[id].commit, /^[0-9a-f]{40}$/)
    assert.ok(checkpoints[id].files.length)
  }
})
test('internal links and assets exist relative to every page', () => {
  for (const path of readdirSync('dist').filter(file => file.endsWith('.html'))) {
    for (const [, href] of read(path).matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^https?:|^#/.test(href)) continue
      assert.ok(existsSync(resolve('dist', href)), path + ' → ' + href)
    }
  }
})

test('the Linux filename repair travels across Lessons 2 and 3', () => {
  const original = 'bridge-service/src/main/java/com/mm/wusd/bridge/persistance/InmemoryDepositRepository.java'
  const fixed = original.replace('Inmemory', 'InMemory')
  assert.ok(read('lesson-2.html').includes('git mv ' + original + ' ' + fixed))
  assert.ok(read('lesson-3.html').includes('git mv ' + fixed + ' ' + original))
  assert.ok(read('lesson-6.html').includes('*FiatDepositConsumerTest'))
})

test('the first database lesson pins the final V1 migration before it runs', () => {
  const path = 'bridge-service/src/main/resources/db/migration/V1__create_mint_operations.sql'
  assert.ok(read('lesson-3.html').includes(checkpoints['4'].commit + ' --staged --worktree -- ' + path))
  assert.ok(read('lesson-4.html').includes('--staged --worktree -- ' + path))
  assert.ok(read('resume.html').includes('1822764345'))
})

test('Kubernetes and recovery lessons ship their runnable launcher', () => {
  assert.match(read('lesson-21.html'), /kubernetes-recovery\.sh deploy/)
  assert.match(read('lesson-24.html'), /kubernetes-recovery\.sh backup/)
  assert.match(read('lesson-24.html'), /kubernetes-recovery\.sh restore/)
  const launcher = read('labs/kubernetes-recovery.sh')
  assert.match(launcher, /WUSD_EXPECTED_DEPLOYMENT_BLOCK_HASH/)
  assert.match(launcher, /toxiproxy-routes/)
  execFileSync('bash', ['-n', resolve('dist', 'labs/kubernetes-recovery.sh')])
})
