import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'

if (!process.argv[2]) throw new Error('Pass the local capstone checkout path.')
const source = resolve(process.argv[2])
const course = JSON.parse(readFileSync(new URL('../course/lessons.json', import.meta.url)))
const checkpoints = JSON.parse(readFileSync(new URL('../course/checkpoints.json', import.meta.url)))
mkdirSync('.work', { recursive: true })
const lab = mkdtempSync(join('.work', 'wusd-checkpoints-'))
const git = (...args) => execFileSync('git', ['-C', lab, ...args], { encoding: 'utf8' }).trim()
try {
  git('init', '-q')
  git('fetch', '-q', source, 'main')
  const first = checkpoints['1']
  git('restore', '--source=' + first.commit, '--staged', '--worktree', '--',
    ...first.files.map(file => file.path))
  for (const id of [...course.map(lesson => lesson[0]), 'finish']) {
    const { commit, previous } = checkpoints[id]
    if (previous) {
      const patch = execFileSync('git', ['-C', lab, 'diff', '--binary', previous, commit], { maxBuffer: 20_000_000 })
      execFileSync('git', ['-C', lab, 'apply', '--whitespace=nowarn', '--check', '--index'], { input: patch })
      execFileSync('git', ['-C', lab, 'apply', '--whitespace=nowarn', '--index'], { input: patch })
    }
    if (git('write-tree') !== git('rev-parse', commit + '^{tree}')) throw new Error('Checkpoint differs at ' + id)
    if (process.argv.includes('--test-first') && id === '1') {
      execFileSync('bash', ['./gradlew', 'test', '--no-daemon'], { cwd: join(lab, 'bridge-service'), stdio: 'inherit' })
    }
    process.stdout.write(id + ' matches ' + commit.slice(0, 7) + '\n')
  }
} finally {
  rmSync(lab, { recursive: true, force: true })
}
