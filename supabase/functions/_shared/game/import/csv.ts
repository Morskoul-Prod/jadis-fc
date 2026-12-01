/**
 * Lit un CSV (RFC 4180) : guillemets, séparateur « , » ou « ; » (tableur français),
 * détecté sur la ligne d'en-tête. Les lignes vides sont ignorées.
 */
export function parseCsv(text: string): { line: number; fields: string[] }[] {
  const source = text.replace(/^﻿/, '')
  const header = source.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = header.split(';').length > header.split(',').length ? ';' : ','

  const rows: { line: number; fields: string[] }[] = []
  let fields: string[] = []
  let field = ''
  let quoted = false
  let line = 1
  let rowLine = 1

  const endRow = () => {
    fields.push(field)
    if (fields.some((value) => value.trim() !== '')) rows.push({ line: rowLine, fields })
    fields = []
    field = ''
  }

  for (let i = 0; i < source.length; i++) {
    const char = source[i]!
    if (char === '\n') line++
    if (quoted) {
      if (char !== '"') field += char
      else if (source[i + 1] === '"') field += source[++i]
      else quoted = false
    } else if (char === '"' && field === '') quoted = true
    else if (char === delimiter) {
      fields.push(field)
      field = ''
    } else if (char === '\n') {
      endRow()
      rowLine = line
    } else if (char !== '\r') field += char
  }
  if (quoted) throw new Error(`Guillemet non refermé à partir de la ligne ${rowLine}.`)
  endRow()
  return rows
}
