(() => {
  const storageKey = 'build-wusd/course-v1'
  const known = new Set([...document.querySelectorAll('[data-lesson]')].map(link => link.dataset.lesson))
  const questions = new Set([...known, 'finish'].flatMap(id => [id + '-1', id + '-2']))
  const defaults = () => ({ complete: [], answers: {}, last: '' })
  function normalize(value) {
    if (!value || typeof value !== 'object' || !Array.isArray(value.complete)) throw new Error('Invalid progress file')
    return {
      complete: [...new Set(value.complete.filter(id => known.has(id)))],
      answers: Object.fromEntries(Object.entries(value.answers || {}).filter(([key, answer]) =>
        questions.has(key) && Number.isInteger(answer) && answer >= 0 && answer <= 2)),
      last: known.has(value.last) ? value.last : ''
    }
  }
  let state = defaults()
  try { state = normalize(JSON.parse(localStorage.getItem(storageKey))) } catch {}
  const outline = document.querySelector('.lesson-outline details')
  if (outline && window.matchMedia?.('(min-width: 1101px)').matches) outline.open = true

  function revealFile(hash) {
    if (!/^#file-\d+$/.test(hash)) return
    const supporting = document.getElementById(hash.slice(1))?.closest('.support-files')
    if (supporting) supporting.open = true
  }
  for (const link of document.querySelectorAll('a[href^="#file-"]')) {
    link.addEventListener('click', () => revealFile(link.hash))
  }
  revealFile(window.location.hash)
  window.addEventListener('hashchange', () => revealFile(window.location.hash))

  const current = document.body.dataset.current
  const stage = document.body.dataset.stage
  function refresh() {
    document.querySelector('#progress').textContent = state.complete.length + ' of ' + known.size + ' lessons complete'
    for (const link of document.querySelectorAll('[data-lesson]')) {
      link.classList.toggle('done', state.complete.includes(link.dataset.lesson))
      if (link.dataset.lesson === current) link.setAttribute('aria-current', 'page')
    }
    const complete = document.querySelector('#complete')
    if (complete) {
      const done = state.complete.includes(current)
      complete.textContent = done ? 'Lesson complete' : 'Mark lesson complete'
      complete.setAttribute('aria-pressed', String(done))
    }
    const resume = document.querySelector('#continue')
    if (resume) {
      resume.hidden = !state.last
      if (state.last) resume.href = 'lesson-' + state.last.replace('.', '-') + '.html'
    }
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(state)) } catch {}
    refresh()
  }
  function showAnswer(form, answer) {
    const correct = Number(form.dataset.correct)
    const label = form.querySelectorAll('label span')[correct].textContent
    const feedback = form.querySelector('.feedback')
    form.querySelectorAll('input').forEach(input => { input.checked = Number(input.value) === answer })
    feedback.hidden = false
    feedback.classList.toggle('correct', answer === correct)
    feedback.textContent = (answer === correct ? 'Correct. ' : 'Correct answer: ' + label + '. ')
      + form.querySelector('template').content.textContent
  }
  if (current) {
    state.last = current
    const group = document.querySelector('[data-stage="' + stage + '"] details[data-stage="' + stage + '"]')
    if (group) group.open = true
  }
  save()
  document.querySelector('#complete')?.addEventListener('click', () => {
    state.complete = state.complete.includes(current)
      ? state.complete.filter(id => id !== current)
      : [...state.complete, current]
    save()
  })
  document.querySelector('#filter').addEventListener('input', event => {
    const term = event.target.value.trim().toLowerCase()
    for (const group of document.querySelectorAll('details[data-stage]')) {
      let found = false
      for (const item of group.querySelectorAll('li')) {
        item.hidden = !item.textContent.toLowerCase().includes(term)
        found ||= !item.hidden
      }
      group.hidden = !found
      if (term) group.open = found
    }
  })
  for (const form of document.querySelectorAll('.quiz')) {
    const key = form.dataset.key
    if (key in state.answers) showAnswer(form, state.answers[key])
    form.addEventListener('submit', event => {
      event.preventDefault()
      const answer = Number(new FormData(form).get('answer'))
      state.answers[key] = answer
      showAnswer(form, answer)
      save()
    })
    form.addEventListener('reset', () => {
      delete state.answers[key]
      form.querySelector('.feedback').hidden = true
      save()
    })
  }
  for (const button of document.querySelectorAll('.copy')) {
    button.addEventListener('click', async () => {
      const code = button.closest('.code').querySelector('code')
      try {
        await navigator.clipboard.writeText(code.textContent)
        button.textContent = 'Copied'
      } catch {
        const range = document.createRange()
        range.selectNodeContents(code)
        window.getSelection().removeAllRanges()
        window.getSelection().addRange(range)
        button.textContent = 'Selected'
      }
      window.setTimeout(() => { button.textContent = 'Copy' }, 1500)
    })
  }
  document.querySelector('#export-progress')?.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'wusd-course-progress.json'
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
  document.querySelector('#import-progress')?.addEventListener('change', async event => {
    const result = document.querySelector('#import-result')
    try {
      const file = event.target.files[0]
      if (!file) return
      if (file.size > 100_000) throw new Error('File too large')
      state = normalize(JSON.parse(await file.text()))
      save()
      result.textContent = 'Progress imported.'
    } catch {
      result.textContent = 'Select a progress JSON file exported from this site.'
    }
  })
})()
