import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import { createLowlight } from 'lowlight'

/** Carregado sob demanda (`import()`): poucas linguagens, sem CDN. */
const lowlight = createLowlight({
  bash,
  css,
  javascript,
  json,
  python,
  sql,
  typescript,
  xml,
})
lowlight.registerAlias({
  javascript: ['js', 'jsx'],
  typescript: ['ts', 'tsx'],
  bash: ['sh', 'shell', 'zsh'],
  xml: ['html'],
  python: ['py'],
})

export type HastNode =
  | { type: 'text'; value: string }
  | {
      type: 'element'
      tagName: string
      properties?: { className?: string[] }
      children: HastNode[]
    }
  | { type: 'root'; children: HastNode[] }

export function highlight(lang: string, source: string): HastNode[] | undefined {
  if (!lowlight.registered(lang)) return undefined
  return lowlight.highlight(lang, source).children as HastNode[]
}
