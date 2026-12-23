import assert from 'node:assert/strict'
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
