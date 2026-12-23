export function architectureDiagram(diagram, escape) {
  if (!diagram) return ''
  const [title, note, lanes] = diagram
  const paths = lanes.map(([heading, ...steps]) =>
    '<div class="architecture-lane' + (['Delivery outcome', 'Inputs to the comparison'].includes(heading) ? ' architecture-branches' : '')
    + '"><h3>' + escape(heading) + '</h3><ol>'
    + steps.map(([label, detail]) => '<li><strong>' + escape(label) + '</strong><span>' + escape(detail) + '</span></li>').join('')
    + '</ol></div>'
  ).join('')
  return '<figure class="architecture" data-architecture><h2>' + escape(title) + '</h2>'
    + paths + '<figcaption>' + escape(note) + '</figcaption></figure>'
}
