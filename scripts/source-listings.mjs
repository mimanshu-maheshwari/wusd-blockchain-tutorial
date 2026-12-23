import { basename, dirname } from 'node:path'
import { fileNotes, teachingOrder } from './teaching-notes.mjs'

export function assetFor(hash) {
  return 'source/' + hash + '.bin'
}

function quote(path) {
  return "'" + path.replaceAll("'", "'\\''") + "'"
}

const headings14 = {
  'contracts/src/WUSD.sol': ['Add the on-chain burn', 'First give the holder a redemption action and a separate event. A token burn does not itself move simulated fiat.'],
  'bridge-service/src/main/resources/db/migration/V10__burn_index_and_payout.sql': ['Index chain evidence and save progress', 'The cursor says where to resume. The event identity keeps the same log from generating another obligation when a block is scanned again.'],
  'bridge-service/src/main/java/com/mm/wusd/bridge/burn/BurnChainVerifier.java': ['Recheck evidence and handle delivery', 'Between indexing and an HTTP payout request, a worker can stop or lose a response. Follow the persisted obligation and keep its payout identity on retry.']
}

export function renderSource(id, checkpoint, blobs, options, starterFiles = {}) {
  const { escape, block, write, snapshot, coursePaths, plan, authored, lessonLink, firstCheck } = options
  const [,, reference] = plan
  const paths = checkpoint.files
  const order = Object.fromEntries(paths.map((file, index) => [file.path, index + 1]))
  const sorted = teachingOrder(paths, plan[1], order)
  const optionalSupport = path => id === "1" && /(?:^|\/)(?:README|HELP)\.md$/.test(path)
  const format = value => escape(value).replace(/`([^`]+)`/g, '<code>$1</code>')
  const label = file => starterFiles[file.path] ?? file.action
  const fileLinks = sorted.map(file => {
    const anchor = '#file-' + order[file.path]
    return '<li>' + escape(label(file)) + ' <a href="' + anchor + '">' + escape(file.path) + '</a></li>'
  }).join('')
  const navigation = sorted.map(file => '<li><a href="#file-' + order[file.path] + '" title="'
    + escape(file.path) + '">' + escape(basename(file.path)) + '</a></li>').join('')
  const fileIndex = '<details class="panel file-index"><summary>Files changing in this section (' + paths.length
    + ')</summary><ol class="paths">' + fileLinks + '</ol></details>'
  const mkdirSeen = new Set()
  const moment = id === '1' ? 'hello and health' : id === '14' ? 'burn and payout' : id === '24' ? 'recovery' : 'current'
  const renderFile = file => {
    const { action, path, hash, mode, change } = file
    const anchor = 'file-' + order[path]
    const [attempt, explanation, connection, later] = fileNotes(id, file, snapshot, blobs, authored, moment)
    const title = '<div class="file-heading"><span class="file-action">' + escape(label(file)) + '</span><h3><code>'
      + escape(path) + '</code></h3></div>'
    const context = '<div class="file-explanation"><p><strong>What to notice</strong> ' + format(explanation)
      + '</p><p><strong>How it fits</strong> ' + format(connection) + '</p>'
      + (later && Number(later) > Number(id) ? '<p class="file-later"><strong>Coming later</strong> ' + lessonLink(later) + '</p>' : '') + '</div>'
    const transition = id === '14' && headings14[path]
      ? '<div class="work-transition"><h3>' + escape(headings14[path][0]) + '</h3><p>' + escape(headings14[path][1]) + '</p></div>' : ''
    if (action === 'Remove') {
      return transition + '<section class="file-step" id="' + anchor + '">' + title
        + '<p>' + format(attempt) + '</p>' + block('rm -- ' + quote(path)) + context + '</section>'
    }
    const directory = dirname(path)
    const prep = directory === '.' || mkdirSeen.has(directory)
      ? '' : '<details class="file-setup"><summary>Create this directory if needed</summary>'
        + block('mkdir -p -- ' + quote(directory)) + '</details>'
    mkdirSeen.add(directory)
    const blob = blobs[hash]
    const download = '<a href="' + assetFor(hash) + '" download="' + escape(basename(path)) + '">'
      + (blob.text === undefined ? 'Download binary' : 'Download exact file') + '</a>'
    const description = blob.text === undefined
      ? '<p>' + (starterFiles[path] ? 'Keep the generated wrapper JAR if the checksum matches. Download the course copy if it differs.' : 'Save the wrapper JAR at the path shown above.') + '</p>'
        + block('sha256sum ' + quote(path) + '\n# Expected SHA-256: ' + hash)
      : block(blob.text, 'Full file')
    const modeStep = mode === '100755'
      ? '<details class="file-setup"><summary>Make the file executable</summary>' + block('chmod +x -- ' + quote(path)) + '</details>' : ''
    return transition + '<section class="file-step" id="' + anchor + '">' + title
      + '<p class="file-try"><strong>' + (/^(?:Follow|Compare the generated|Check which Gradle|Check the project name|Use the existing)/.test(attempt) ? 'Follow for now' : 'Try it') + '</strong> '
      + format(attempt) + '</p>' + prep
      + '<details class="panel source-file" data-source-path="' + escape(path) + '"><summary><strong>'
      + (blob.text === undefined ? 'Show the checksum and download' : 'Reveal solution') + '</strong></summary><p>' + download + '</p>'
      + (change ? '<details class="file-setup"><summary>What changed in this file</summary>' + block(change, 'Diff') + '</details>' : '')
      + description + modeStep + '</details>' + context + '</section>'
      + (id === '1' && path.endsWith('/HelloController.java') ? firstCheck : '')
  }
  const support = sorted.filter(file => optionalSupport(file.path))
  const listings = sorted.filter(file => !optionalSupport(file.path)).map(renderFile).join('')
    + (support.length ? '<details class="panel support-files"><summary>Optional starter documentation</summary>'
      + '<p>Follow these copies if you want the same documentation as the reference project. You can learn about these files separately. They are optional for the Java service and the first checkpoint.</p>'
      + support.map(renderFile).join('') + '</details>' : '')
  const changed = id === 'finish' ? Object.values(snapshot) : paths.filter(file => file.action !== 'Remove')
  const optionalInGit = path => optionalSupport(path) || (id === 'finish' && ['README.md', 'bridge-service/HELP.md'].includes(path))
  const optionalFiles = changed.filter(({ path }) => optionalInGit(path))
  const removed = id === 'finish' ? [...coursePaths].filter(path => !snapshot[path])
    : paths.filter(file => file.action === 'Remove').map(file => file.path)
  const stage = [
    changed.length ? 'git add -- ' + changed.filter(({ path }) => !optionalInGit(path)).map(({ path }) => quote(path)).join(' \\\n  ') : '',
    ...optionalFiles.map(({ path }) => 'if [ -f ' + quote(path) + ' ]; then git add -- ' + quote(path) + '; fi'),
    ...removed.map(path => 'if git ls-files --error-unmatch -- ' + quote(path) + ' >/dev/null 2>&1; then git add -u -- ' + quote(path) + '; fi')
  ].filter(Boolean).join('\n')
  const manifest = paths.map(({ action, path, hash, mode }) =>
    action === 'Remove' ? { action, path } : { action, path, mode, hash, asset: assetFor(hash), binary: blobs[hash].text === undefined })
  write('source/lesson-' + id + '.json', JSON.stringify(manifest) + '\n')
  return { fileIndex, content: listings, navigation, reference, stage }
}
