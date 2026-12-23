import { basename } from 'node:path'

const sourceType = path => basename(path).replace(/\.(?:java|sol)$/, '')
const quote = text => '`' + text + '`'
const javaWord = text => text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase()

export function buildScope(snapshot, files) {
  for (const file of files) {
    if (file.action === 'Remove') delete snapshot[file.path]
    else snapshot[file.path] = file
  }
}

export function teachingOrder(files, priority, source) {
  const order = file => {
    const index = priority.findIndex(pattern => file.path.includes(pattern))
    if (index >= 0) return index
    if (file.action === 'Remove') return priority.length
    if (/\/src\/main\/|\/src\/[^/]+\.sol$/.test(file.path)) return priority.length + 1
    if (/\/src\/test\/|\/test\//.test(file.path)) return priority.length + 2
    return priority.length + 3
  }
  return [...files].sort((a, b) => order(a) - order(b) || source[a.path] - source[b.path])
}

const projectNames = new Set(['bridge-service', 'core-banking-simulator', 'full-system-tests', 'contracts'])
function relatedFile(file, text, snapshot, blobs) {
  const type = sourceType(file.path)
  const project = file.path.split('/')[0]
  const packageHint = file.path.split('/').slice(-2, -1)[0]
  const words = new Set(text.match(/[A-Z][A-Za-z0-9]+/g) ?? [])
  let best = null
  let bestScore = 0
  for (const [path, candidate] of Object.entries(snapshot)) {
    if (path === file.path || !/\.(java|sol)$/.test(path)) continue
    const name = sourceType(path)
    if (name === type || (!words.has(name) && !type.endsWith('Test'))) continue
    const near = path.startsWith(project + '/') && projectNames.has(project)
    const direct = text.includes('import ') && text.includes('.' + name + ';')
    const target = type === name + 'Test' || type === name + 'IntegrationTest'
    if (!direct && !target && !words.has(name)) continue
    const declared = (blobs[candidate.hash].text ?? '').includes(' ' + name)
    if (!declared) continue
    const score = (target ? 12 : 0) + (direct ? 6 : 0) + (near ? 3 : 0)
      + (path.includes('/' + packageHint + '/') ? 2 : 0)
      - (path.includes('/src/test/') ? 2 : 0)
    if (score > bestScore) {
      best = name
      bestScore = score
    }
  }
  return best
}

function javaNote(file, text, link, moment) {
  const name = sourceType(file.path)
  const tests = [...text.matchAll(/@(?:Test|ParameterizedTest)\b[^]*?\bvoid\s+(\w+)\s*\(/g)].map(match => match[1])
  if (tests.length) {
    const initial = javaWord(tests[0])
    const another = tests[1] && javaWord(tests[1])
    return [
      'Write a check for this case: ' + initial + '. Decide what observable result would make it pass.',
      quote(tests[0]) + ' exercises this behavior at the ' + (text.includes('Testcontainers') ? 'database or service boundary' : 'test boundary') + '.'
        + (another ? ' A second case checks whether ' + another + '.' : ''),
      link ? 'The test checks the behavior associated with ' + quote(link) + ' before the rest of the workflow depends on it.'
        : 'The assertions make this part of the ' + moment + ' exercise repeatable when the project is rebuilt.'
    ]
  }
  const added = (file.change ?? '').split('\n').filter(line => /^\+[^+]/.test(line)).join('\n')
  const method = (added || text).match(/\b(?:public|private|static)\s+(?!class\b|record\b|interface\b)[\w<>?,\[\]. ]+\s+(\w+)\s*\(/)?.[1]
  const kind = text.match(/^\s*(?:(?:public|abstract|sealed|non-sealed|final)\s+)*(class|interface|record|enum)\s+\w+/m)?.[1]
  if (kind && kind !== 'class') {
    const shape = kind === 'interface' ? 'the operations callers need, independently of their implementation'
      : kind === 'enum' ? 'a closed set of meaningful states or choices'
      : 'the named fields passed together across this boundary'
    return [
      'Sketch ' + shape + ' for ' + quote(name) + '.',
      quote(name) + ' declares ' + shape + '. Giving these values names makes them checkable where they cross the boundary.',
      link ? 'Read it alongside ' + quote(link) + ' to see which data or operation belongs at this boundary.'
        : 'This contract keeps the data shape explicit in the ' + moment + ' part of the project.'
    ]
  }
  const role = name.endsWith('Repository') || name.endsWith('Store') ? ['durable reads and writes','the database boundary']
    : name.endsWith('Controller') ? ['requests and responses','the HTTP boundary']
    : name.endsWith('Client') || name.endsWith('Reader') ? ['requests to an external source and its returned evidence','the external dependency boundary']
    : name.endsWith('Scheduler') || name.endsWith('Worker') ? ['when work is selected and how its outcome is handled','background work execution']
    : name.endsWith('Configuration') ? ['the dependencies the application wires at startup','application configuration']
    : name.endsWith('Verifier') || name.endsWith('Evaluator') ? ['which evidence is required and when to reject a mismatch','verification']
    : ['the component’s inputs, decisions, and outputs','the ' + moment + ' workflow']
  return [
    'Sketch ' + role[0] + ' in ' + quote(name) + (method ? ', especially ' + quote(method) + '.' : '.'),
    (method ? quote(method) + ' is the operation to trace in ' : 'Trace the entry points in ') + quote(name) + '. This file owns ' + role[0] + '.',
    link ? 'Follow its reference to ' + quote(link) + ' to see how the result moves across ' + role[1] + '.'
      : 'This file provides ' + role[1] + ' for the current checkpoint.'
  ]
}

const supportNotes = [
  [/gradle-wrapper\.jar$/, ['Use the existing wrapper JAR if it matches the checksum, or save the course copy at this path.','This binary starts the pinned Gradle distribution. Follow the checksum step for now; studying the JAR internals is outside this exercise.','The wrapper scripts read the JAR and its adjacent distribution properties to bootstrap the build.']],
  [/gradle-wrapper\.properties$/, ['Check which Gradle distribution the wrapper will fetch and compare it with the lesson copy.','The distribution URL pins the Gradle runtime for a reproducible build. Follow the course version for now.','The wrapper scripts and JAR read this file before evaluating the module’s build.gradle.']],
  [/\/gradlew(?:\.bat)?$/, ['Compare the generated launcher against the lesson file or use the supplied copy.','This generated launcher finds Java and starts the Gradle wrapper. Follow these setup steps for now; see the Gradle Wrapper reference for the launcher internals.','It calls the wrapper JAR next to gradle-wrapper.properties. The Bash lab invokes gradlew.']],
  [/settings\.gradle$/, ['Check the project name and preserve the lesson’s Gradle settings.','Gradle reads settings before it evaluates the build. Follow the course settings for now.','Together with build.gradle and the wrapper, this file defines the module’s build boundary.']],
  [/build\.gradle$/, ['Identify which build plugins and dependencies the current module needs. Compare your starter build with the course file.','The build declares the Java toolchain, application or test plugins, and the dependencies that compile this checkpoint.','The Gradle wrapper runs this build, and its tasks compile and test the files under the same module.']],
  [/\.gitignore$|\.dockerignore$|\.markdownlint\.json$|\.sqlfluff$/, ['Follow the supplied tooling settings for now. Find one path or rule you expect the tool to use.','This is a tooling boundary. Its rules govern files a tool ignores or how it validates them; the running service does not read it.','It keeps generated output and local tooling details separate from the source and runtime configuration you’re building.']],
  [/\.md$/, ['Follow the supplied documentation file for now. Look for the command or component you just worked on.','Use this as a reference once the corresponding behavior works. This document describes the project or tooling and does not change application execution.','Return here when running the lab or looking up the setup instructions used elsewhere in the lesson.']],
  [/^\.env\.example$/, ['Copy the example names for reference. Supply your development-only values in a private local env file.','The file documents configurable values and safe placeholders. Keep real credentials out of the Git repository.','The local launch commands and application configuration read matching environment variable names.']],
  [/(?:^|\/)Dockerfile$/, ['Trace how your module becomes a container image. Identify the file or process the image starts.', 'The Dockerfile declares the base layer, copied build output and container startup command.', 'The Kubernetes deployment or local Compose lab uses the resulting image to launch this component.']],
  [/\.fish$|\.sh$/, ['Read the inputs before running the helper. Identify whether it checks, starts, or changes lab state.','The helper makes the corresponding lab operation repeatable. Follow it for now and use the nearby walkthrough for the underlying steps.','Its commands drive the same local tools and services you interact with manually in this checkpoint.']]
]

export function fileNotes(id, file, snapshot, blobs, authored, moment) {
  const name = basename(file.path)
  if (file.action === 'Remove') {
    return [
      'Remove this path only when you reach this step in the lesson.',
      'The next project checkpoint removes this copy, so keeping it could leave an obsolete class or configuration in your build.',
      'Use the replacement path or workflow introduced in the surrounding steps.'
    ]
  }
  if (authored[id + ':' + name] || authored[name]) return authored[id + ':' + name] || authored[name]
  const text = blobs[file.hash].text ?? ''
  const tables = [...text.matchAll(/\b(?:CREATE|ALTER) TABLE\s+(?:IF NOT EXISTS\s+)?([\w".]+)/gi)]
    .map(match => match[1]).filter((value, index, values) => values.indexOf(value) === index).slice(0, 3)
  if (file.path.endsWith('.sql')) {
    const subjects = tables.map(quote).join(', ')
    return [
      subjects ? 'Decide what the schema must remember about ' + subjects + ' across a restart.' : 'Read the SQL and work out which rows it should inspect or protect.',
      subjects ? 'This SQL defines or changes ' + subjects + '. Check the keys and constraints before relying on an application check.'
        : 'Read the query, view or database policy as a statement about the state you expect the lab to observe.',
      /\/migration\//.test(file.path) ? 'Flyway applies this version before the corresponding JDBC repositories read or write those tables.' : 'The lab compares or configures the running PostgreSQL state through this SQL.'
    ]
  }
  if (file.path.endsWith('.java')) return javaNote(file, text, relatedFile(file, text, snapshot, blobs), moment)
  if (file.path.endsWith('.sol')) {
    return [
      'Decide which contract behavior or test this file should own before filling in the Solidity implementation.',
      'The definitions in ' + quote(name) + ' are compiled and exercised by Foundry alongside the contract module.',
      'Use the Solidity test output and the deployment exercise to connect this file to the contract run.'
    ]
  }
  const support = supportNotes.find(([matcher]) => matcher.test(file.path))
  if (support) {
    if (/\.sh$|\.fish$/.test(file.path)) {
      const commands = ['docker compose','cast call','curl','kubectl','forge','psql','gradlew','k6'].filter(command => text.includes(command)).slice(0, 3)
      if (commands.length) return [support[1][0], 'This helper combines ' + commands.map(quote).join(', ') + ' for a repeatable lab run. Read which actions are read-only before copying it.', support[1][2]]
    }
    return support[1]
  }
  if (/\.ya?ml$|\.toml$|\.json$|\.xml$|\.hcl$|\.imports$/.test(file.path)) {
    const names = [...text.matchAll(/^\s*(?:kind|name|image|topic|server|port|storageClassName):\s+([^\s|{}]+)\s*$/gm)]
      .map(match => match[1].replaceAll('"','')).filter((value, index, values) => values.indexOf(value) === index).slice(0, 3)
    const components = names.map(quote).join(', ')
    const context = file.path.startsWith('infrastructure/kubernetes/') || /^kind:/m.test(text) ? 'Kubernetes applies these resources when creating or updating the lab.'
      : name.startsWith('application') ? 'The module reads this configuration on startup. Check the service, client, and test that consume these settings.'
      : file.path.startsWith('contracts') ? 'Foundry reads this configuration before building and testing the Solidity module.'
      : 'The corresponding tooling or test runner reads this file in the current lab.'
    return [
      'Identify which process consumes ' + quote(name) + ' and what setting it needs before using the supplied file.',
      (components ? 'Trace these named resources in the configuration: ' + components + '.' : 'The settings in ' + quote(name) + ' define inputs for the current checkpoint. Inspect their names before changing local values.'),
      context
    ]
  }
  return [
    'Follow the course copy of ' + quote(name) + ' for now. Identify where it is used in the current exercise.',
    'This file supports the ' + moment + ' exercise. Read its input or invocation before changing it.',
    'Keep it at the listed path so the neighboring build, deployment or verification command can find it.'
  ]
}
