import { basename, dirname } from 'node:path'
import { fileNotes, teachingOrder } from './teaching-notes.mjs'

export function assetFor(hash) {
  return 'source/' + hash + '.bin'
}

function quote(path) {
  return "'" + path.replaceAll("'", "'\\''") + "'"
}

const starterEdits = {
  'bridge-service/build.gradle': [
    'In the plugins block, set the Spring Boot plugin to the course version. Keep the remaining plugins and dependencies.',
    "id 'org.springframework.boot' version '4.1.2'", 'Gradle'
  ],
  'bridge-service/gradle/wrapper/gradle-wrapper.properties': [
    'Set just distributionUrl. This makes the wrapper download the Gradle version used by the lesson.',
    'distributionUrl=https\\://services.gradle.org/distributions/gradle-9.9.1-bin.zip', 'Properties'
  ],
  'contracts/foundry.toml': [
    'Replace the short starter config below. It pins the compiler and EVM target and tells Foundry where to resolve the libraries.'
  ]
}

function smallDiff(diff) {
  if (!diff) return false
  const lines = diff.split('\n')
  return lines.length <= 46 && lines.filter(line => /^[+-](?![+-])/.test(line)).length <= 14
}

export function renderSource(id, checkpoint, blobs, options, starterFiles = {}) {
  const { escape, block, write, snapshot, seenPaths, plan, phases, authored, lessonLink, firstCheck } = options
  const [,, reference] = plan
  const paths = checkpoint.files
  const order = Object.fromEntries(paths.map((file, index) => [file.path, index + 1]))
  const sorted = teachingOrder(paths, plan[1], order)
  const optionalSupport = path => id === '1' && /(?:^|\/)(?:README|HELP)\.md$/.test(path)
  const keepStarter = path => starterFiles[path] === 'Verify starter file'
    || (id === '1' && /\/BridgeServiceApplication(?:Tests)?\.java$/.test(path))
    || (id === '12' && path === 'contracts/README.md')
  const format = value => escape(value).replace(/\x60([^\x60]+)\x60/g, '<code>$1</code>')
  const label = file => keepStarter(file.path) ? 'Keep starter file'
    : starterEdits[file.path] && starterFiles[file.path] ? 'Edit starter file'
      : starterFiles[file.path] ?? file.action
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
  const renderFile = (file, referenceOnly = false) => {
    const { action, path, hash, mode, change } = file
    const anchor = 'file-' + order[path]
    const [, explanation, connection, later] = fileNotes(id, file, snapshot, blobs, authored, moment)
    const title = '<div class="file-heading"><span class="file-action">' + escape(label(file)) + '</span><h4><code>'
      + escape(path) + '</code></h4></div>'
    const context = '<div class="file-explanation"><p>' + format(explanation) + ' ' + format(connection) + '</p>'
      + (later && Number(later) > Number(id) ? '<p class="file-later"><strong>Coming later</strong> ' + lessonLink(later) + '</p>' : '') + '</div>'
    const section = contents => '<section class="file-step" id="' + anchor + '">' + title + contents + '</section>'
    if (action === 'Remove') return section(context + block('rm -- ' + quote(path)))
    const directory = dirname(path)
    const prep = referenceOnly || starterFiles[path] || directory === '.' || mkdirSeen.has(directory)
      ? '' : '<details class="file-setup"><summary>Create this directory if needed</summary>'
        + block('mkdir -p -- ' + quote(directory)) + '</details>'
    if (!referenceOnly) mkdirSeen.add(directory)
    const blob = blobs[hash]
    const binary = blob.text === undefined
    const download = '<a href="' + assetFor(hash) + '" download="' + escape(basename(path)) + '">'
      + (binary ? 'Download binary' : 'Download exact file') + '</a>'
    const full = binary
      ? '<p>Keep the generated wrapper JAR if its checksum matches. Use the download if it differs.</p>'
        + block('sha256sum ' + quote(path) + '\n# Expected SHA-256: ' + hash)
      : block(blob.text, 'Full file')
    const modeStep = mode === '100755' && !referenceOnly
      ? '<details class="file-setup"><summary>Make the file executable</summary>' + block('chmod +x -- ' + quote(path)) + '</details>' : ''
    const starter = !referenceOnly && starterFiles[path] ? starterEdits[path] : undefined
    const inlineDiff = !referenceOnly && smallDiff(change)
    const inlineFull = !referenceOnly && !binary && (starter && !starter[1] || !starter && action === 'Create' && blob.text.split('\n').length <= 40)
    const direct = starter
      ? '<p class="direct-edit">' + escape(starter[0]) + '</p>' + (starter[1] ? block(starter[1], starter[2]) : '')
      : inlineDiff ? '<p class="direct-edit">Apply the lines marked <code>+</code> and remove the lines marked <code>-</code>.</p>' + block(change, 'Diff') : ''
    const files = inlineFull && !inlineDiff
      ? '<div class="source-file" data-source-path="' + escape(path) + '">' + full + '<p>' + download + '</p>' + modeStep + '</div>'
      : '<details class="panel source-file" data-source-path="' + escape(path) + '"><summary>'
        + (binary ? 'Checksum and exact download' : 'Full file and download') + '</summary><p>' + download + '</p>'
        + (change && !inlineDiff ? '<details class="file-setup"><summary>Show the full diff</summary>' + block(change, 'Diff') + '</details>' : '')
        + full + modeStep + '</details>'
    return section(context + prep + direct + files)
  }
  const support = sorted.filter(file => optionalSupport(file.path))
  const retained = sorted.filter(file => keepStarter(file.path))
  const active = sorted.filter(file => !optionalSupport(file.path) && !keepStarter(file.path))
  const groups = []
  let position = 0
  for (const [index, [heading, intro, start]] of phases.entries()) {
    if (index) {
      const next = active.findIndex((file, offset) => offset > position && file.path.includes(start))
      if (next < 0) continue
      groups.at(-1).end = next
      position = next
    }
    groups.push({ heading, intro, start: position, end: active.length })
  }
  const groupContent = groups.map(({ heading, intro, start, end }, index) =>
    '<section class="build-phase" id="build-phase-' + (index + 1) + '"><h3>' + escape(heading) + '</h3>'
    + '<p class="phase-intro">' + escape(intro) + '</p>'
    + active.slice(start, end).map(file => renderFile(file)
      + (id === '1' && file.path.endsWith('/HelloController.java') ? firstCheck : '')).join('')
    + '</section>'
  ).join('')
  const listings = (retained.length ? '<p class="starter-note">'
    + (id === '1' ? 'Keep the generated Gradle scripts, wrapper JAR, project settings, application class, and context-load test. Make the two version edits below.'
      : 'Keep the generated Foundry README as a reference. Use the Solidity steps below to configure and build this project.')
    + '</p><details class="panel support-files starter-files"><summary>Generated files and exact starter copies</summary>'
    + '<p>Use an exact copy here if your generator output differs and you need the pinned checkpoint.</p>'
    + retained.map(file => renderFile(file, true)).join('') + '</details>' : '')
    + groupContent
    + (support.length ? '<details class="panel support-files"><summary>Optional starter documentation</summary>'
      + '<p>Keep these reference files if you want a copy of the course documentation.</p>'
      + support.map(file => renderFile(file, true)).join('') + '</details>' : '')
  const sections = groups.map(({ heading }, index) => '<li><a href="#build-phase-' + (index + 1) + '">' + escape(heading) + '</a></li>').join('')
  const changed = Object.values(snapshot)
  const optionalInGit = path => ['README.md', 'bridge-service/HELP.md'].includes(path)
  const optionalFiles = changed.filter(({ path }) => optionalInGit(path))
  const removed = [...seenPaths].filter(path => !snapshot[path])
  const stage = [
    changed.length ? 'git add -- ' + changed.filter(({ path }) => !optionalInGit(path)).map(({ path }) => quote(path)).join(' \\\n  ') : '',
    ...optionalFiles.map(({ path }) => 'if [ -f ' + quote(path) + ' ]; then git add -- ' + quote(path) + '; fi'),
    ...removed.map(path => 'if git ls-files --error-unmatch -- ' + quote(path) + ' >/dev/null 2>&1; then git add -u -- ' + quote(path) + '; fi')
  ].filter(Boolean).join('\n')
  const manifest = paths.map(({ action, path, hash, mode }) =>
    action === 'Remove' ? { action, path } : { action, path, mode, hash, asset: assetFor(hash), binary: blobs[hash].text === undefined })
  write('source/lesson-' + id + '.json', JSON.stringify(manifest) + '\n')
  return { fileIndex, content: listings, navigation, sections, reference, stage }
}
