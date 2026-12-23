import { basename, dirname } from 'node:path'

export function assetFor(hash) {
  return 'source/' + hash + '.bin'
}

function quote(path) {
  return "'" + path.replaceAll("'", "'\\''") + "'"
}

export function renderSource(id, checkpoint, blobs, { escape, block, write }, starterFiles = {}) {
  const paths = checkpoint.files
  const changed = paths.filter(({ action }) => action !== 'Remove')
  const removed = paths.filter(({ action }) => action === 'Remove')
  const folders = [...new Set(changed.map(({ path }) => dirname(path)).filter(path => path !== '.'))]
  const prepare = [
    ...folders.map(path => 'mkdir -p -- ' + quote(path)),
    ...removed.map(({ path }) => 'git rm -- ' + quote(path))
  ]
  const actions = paths.map(({ action, path }, index) =>
    '<li>' + escape(starterFiles[path] ?? action) + ' <a href="#file-' + (index + 1) + '">' + escape(path) + '</a></li>'
  ).join('')
  const listings = paths.map(({ action, path, hash, mode, change }, index) => {
    const anchor = 'file-' + (index + 1)
    if (action === 'Remove') {
      return '<div class="panel" id="' + anchor + '"><strong>Remove</strong> <code>' + escape(path) + '</code></div>'
    }
    const blob = blobs[hash]
    const download = '<a href="' + assetFor(hash) + '" download="' + escape(basename(path)) + '">'
      + (blob.text === undefined ? 'Download binary' : 'Download exact file') + '</a>'
    const description = blob.text === undefined
      ? '<p>' + (starterFiles[path] ? 'Keep the generated Gradle wrapper JAR if its SHA-256 checksum matches. Download the course copy if it differs.' : 'Save the Gradle wrapper JAR at the exact path above.') + '</p>'
        + block('sha256sum ' + quote(path) + '\n# Expected SHA-256: ' + hash)
      : block(blob.text, 'Full file')
    const label = starterFiles[path] ?? action
    return '<details class="panel source-file" id="' + anchor + '" data-source-path="' + escape(path) + '"'
      + (id === '1' && path.endsWith('/build.gradle') ? ' open' : '') + '><summary><strong>' + escape(label)
      + '</strong> <code>' + escape(path) + '</code></summary>'
      + '<p>' + download + (mode === '100755' ? ' · executable' : '') + '</p>'
      + (change ? '<details class="panel"><summary>What changed in this file</summary>' + block(change, 'Diff') + '</details>' : '')
      + description + '</details>'
  }).join('')
  const modeCommands = changed.filter(({ mode }) => mode === '100755').map(({ path }) => 'chmod +x -- ' + quote(path))
  const stage = changed.length ? ['git add -- ' + changed.map(({ path }) => quote(path)).join(' \\\n  ')] : []
  const manifest = paths.map(({ action, path, hash, mode }) =>
    action === 'Remove' ? { action, path } : { action, path, mode, hash, asset: assetFor(hash), binary: blobs[hash].text === undefined })
  write('source/lesson-' + id + '.json', JSON.stringify(manifest) + '\n')
  return {
    content: '<p>Work from the root of your learner repository. Follow the file list in this lesson. Create missing directories, replace edited files with the full listing, and remove any paths explicitly marked for removal.</p>'
      + '<ol class="paths">' + actions + '</ol>'
      + (prepare.length ? '<h3>Prepare the paths</h3>' + block(prepare.join('\n')) : '')
      + '<h3>Write the files</h3><p>Open a file to read or copy its complete contents. Use the download for an exact copy, including line breaks. Save it at the path shown above the listing.</p>'
      + listings
      + (modeCommands.length ? '<h3>Set executable permissions</h3>' + block(modeCommands.join('\n')) : ''),
    stage: stage.join('\n')
  }
}
