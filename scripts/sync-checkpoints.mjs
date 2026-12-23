import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

if (!process.argv[2]) throw new Error('Maintainer command: pass the capstone reference checkout.')
const reference = resolve(process.argv[2])
const git = (...args) => execFileSync('git', ['-C', reference, ...args])
const lessons = JSON.parse(readFileSync(new URL('../course/lessons.json', import.meta.url)))
const migration = 'bridge-service/src/main/resources/db/migration/V1__create_mint_operations.sql'
const lesson4 = lessons.find(([id]) => id === '4')[1]
const course = {}
const blobs = {}
const known = new Map()
const scratch = mkdtempSync(join(tmpdir(), 'wusd-lesson-diff-'))
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const sha = buffer => createHash('sha256').update(buffer).digest('hex')

function textFor(path, bytes) {
  if (path.endsWith('.jar')) {
    if (!path.endsWith('/gradle/wrapper/gradle-wrapper.jar')) throw Error('Unexpected binary: ' + path)
    return null
  }
  if (bytes.includes(0)) throw Error('Unrecognized binary: ' + path)
  let text = utf8.decode(bytes).replaceAll('\r\n', '\n')
  if (path.endsWith('.md')) {
    text = text.replace(/^.*git clone https:\/\/github\.com\/mimanshu-maheshwari\/wusd-stablecoin-capstone(?:\.git)?.*$/gm,
      '# Continue in the project directory you assembled in the tutorial.')
      .replaceAll('~/projects/mm/wusd-stablecoin-capstone', '~/wusd-course/wusd-lab')
      .replaceAll('~/projects/mm', '~/wusd-course')
      .replace(/C:(?:\\{1,2})projects(?:\\{1,2})mm(?:\\{1,2})/gi, 'C:\\wusd-course\\')
      .replace(/^.*git clone [^\n]*wusd-stablecoin-capstone[^\n]*$/gm, '# Continue from the project you built in the tutorial.')
      .replaceAll('wusd-stablecoin-capstone', 'wusd-lab')
      .replace(/^## 9\. Git push from Windows[^\n]*\n[\s\S]*?(?=^## 10\.)/m, '## 9. Keep your learner checkpoints\n\nCommit and tag each completed lesson in your local learner repository. Resume with git status and git tag --list.\n\n')
  }
  if (/mimanshu[-_ ]maheshwari|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|github_pat_|gh[pousr]_[a-z0-9]{24,}/i.test(text)) {
    throw Error('Review identifying path or credential material: ' + path)
  }
  return text
}

function readBlob(path, oid, rawPath = path) {
  const key = path + ':' + oid
  if (known.has(key)) return known.get(key)
  const bytes = git('cat-file', 'blob', oid)
  const text = textFor(rawPath, bytes)
  const hash = sha(text === null ? bytes : Buffer.from(text))
  const blob = text === null ? { base64: bytes.toString('base64') } : { text }
  blobs[hash] = blob
  known.set(key, hash)
  return hash
}

function snapshot(commit, lesson) {
  const files = {}
  for (const entry of git('ls-tree', '-rz', commit).toString('utf8').split('\0').filter(Boolean)) {
    const [meta, original] = entry.split('\t')
    const [mode, kind, oid] = meta.split(' ')
    if (kind !== 'blob' || !['100644', '100755'].includes(mode)) throw Error('Unsupported entry: ' + original)
    const path = lesson === '2' ? original.replace('InmemoryDepositRepository.java', 'InMemoryDepositRepository.java') : original
    const version = lesson === '3' && path === migration ? git('rev-parse', lesson4 + ':' + migration).toString().trim() : oid
    files[path] = { mode, hash: readBlob(path, version, original) }
  }
  return files
}

function difference(before, after) {
  if (before === undefined || after === undefined || before === after) return ''
  const oldFile = join(scratch, 'before')
  const newFile = join(scratch, 'after')
  writeFileSync(oldFile, before)
  writeFileSync(newFile, after)
  const diff = spawnSync('diff', ['-u', '--label', 'Previous lesson', '--label', 'This lesson', oldFile, newFile], { encoding: 'utf8' })
  if (diff.status !== 1) throw Error(diff.stderr || 'Could not show text changes')
  return diff.stdout
}

try {
  let previous = {}
  for (const [lesson, pin] of [...lessons, ['finish', '040bdf8']]) {
    const commit = git('rev-parse', pin).toString().trim()
    const current = snapshot(commit, lesson)
    const files = [...new Set([...Object.keys(previous), ...Object.keys(current)])].sort().flatMap(path => {
      const before = previous[path]
      const after = current[path]
      if (!after) return [{ action: 'Remove', path }]
      if (before?.hash === after.hash && before.mode === after.mode) return []
      const change = before ? difference(blobs[before.hash].text, blobs[after.hash].text) : ''
      return [{ action: before ? 'Edit' : 'Create', path, ...after, ...(change && { change }) }]
    })
    course[lesson] = { commit, files }
    previous = current
  }
  const addSupport = (id, path, rawPin) => {
    const hash = readBlob(path, git('rev-parse', rawPin + ':' + path).toString().trim())
    course[id] = { path, hash }
  }
  addSupport('legacyV1', migration, 'bb352db')
  addSupport('structuredConcurrency', 'scripts/java25/StructuredConcurrencyLab.java', '040bdf8')
  writeFileSync(new URL('../course/checkpoints.json', import.meta.url), JSON.stringify({ course, blobs }, null, 2) + '\n')
  console.log('Wrote all learner checkpoints from committed source.')
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
