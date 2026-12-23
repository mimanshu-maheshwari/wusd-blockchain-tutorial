import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

if (!process.argv[2]) throw new Error('Pass the local capstone checkout path.')
const repository = resolve(process.argv[2])
const git = (...args) => execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8' })
const lessons = JSON.parse(readFileSync(new URL('../course/lessons.json', import.meta.url)))
const checkpoints = {}
let previous = null
for (const [id, pin] of [...lessons, ['finish', '040bdf8']]) {
  const commit = git('rev-parse', pin).trim()
  const diff = previous
    ? git('diff', '--name-status', '--no-renames', previous, commit)
    : git('diff-tree', '--root', '--no-commit-id', '--name-status', '-r', commit)
  const files = diff.trim().split('\n').filter(Boolean).map(line => {
    const [status, path] = line.split('\t')
    return { status, path }
  })
  const firstFiles = files.filter(({ path }) => /build\.gradle$|settings\.gradle$|HelloController\.java$|BridgeServiceApplication\.java$/.test(path))
  const examples = id === '1' ? firstFiles : files.filter(({ status, path }) =>
    status !== 'D' && /\/src\/(?:main\/|test\/)?[^\n]+\.(?:java|sol|sql)$/.test(path) &&
    !/Authentication|Jwt|Signing|Signer|Secret/.test(path)
  ).sort((a, b) => Number(b.path.endsWith('/WUSD.sol')) - Number(a.path.endsWith('/WUSD.sol')) || Number(a.path.includes('/test/')) - Number(b.path.includes('/test/'))).slice(0, 2)
  checkpoints[id] = { commit, previous, files, examples: examples.map(({ path }) => {
    const lines = git('show', commit + ':' + path).trimEnd().split('\n')
    const limit = id === '1' ? lines.length : 100
    return { path, code: lines.slice(0, limit).join('\n'), truncated: lines.length > limit }
  }) }
  previous = commit
}
writeFileSync(new URL('../course/checkpoints.json', import.meta.url), JSON.stringify(checkpoints, null, 2) + '\n')
