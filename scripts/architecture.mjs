export function architectureDiagram(diagram, escape, fileAnchor = () => null) {
  if (!diagram) return ''
  const [title, note, lanes] = diagram
  const paths = lanes.map(([heading, ...steps]) =>
    '<div class="architecture-lane' + (['Delivery outcome', 'Inputs to the comparison'].includes(heading) ? ' architecture-branches' : '')
    + '"><h3>' + escape(heading) + '</h3><ol>'
    + steps.map(([label, detail, file]) => {
      const anchor = file && fileAnchor(file)
      const name = anchor ? '<a href="' + anchor + '">' + escape(label) + '</a>' : escape(label)
      return '<li><strong>' + name + '</strong><span>' + escape(detail) + '</span></li>'
    }).join('')
    + '</ol></div>'
  ).join('')
  return '<figure class="architecture" data-architecture id="architecture"><p class="architecture-label">Architecture</p><h2>' + escape(title) + '</h2>'
    + paths + '<figcaption>' + escape(note) + '</figcaption></figure>'
}
