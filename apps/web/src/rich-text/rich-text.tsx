import './rich-text.css'
import { isValidElement, type ReactNode, useEffect, useState } from 'react'
import Markdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import remarkMath from 'remark-math'
import type { HastNode } from './highlight'

// Sanitiza ANTES do KaTeX (a saída do KaTeX é gerada por nós, não vem do texto do usuário).
const schema = {
  ...defaultSchema,
  tagNames: (defaultSchema.tagNames ?? []).filter((n) => n !== 'img'),
  protocols: { ...defaultSchema.protocols, href: ['http', 'https', 'mailto'] },
  attributes: {
    ...defaultSchema.attributes,
    code: [
      ...(defaultSchema.attributes?.code ?? []),
      ['className', 'language-math', 'math-inline', 'math-display'],
    ],
    span: [
      ...(defaultSchema.attributes?.span ?? []),
      ['className', 'math', 'math-inline', 'math-display'],
    ],
    div: [...(defaultSchema.attributes?.div ?? []), ['className', 'math', 'math-display']],
  },
}

function renderHast(nodes: HastNode[]): ReactNode {
  return nodes.map((n, i) => {
    const key = `${i}`
    if (n.type === 'text') return n.value
    if (n.type === 'element') {
      const cls = n.properties?.className?.join(' ')
      return (
        <span key={key} {...(cls ? { className: cls } : {})}>
          {renderHast(n.children)}
        </span>
      )
    }
    return renderHast(n.children)
  })
}

function CodeBlock({ lang, source }: { lang: string | undefined; source: string }) {
  const [nodes, setNodes] = useState<HastNode[] | undefined>()
  useEffect(() => {
    let cancelled = false
    setNodes(undefined)
    if (!lang) return
    void import('./highlight').then((m) => {
      if (!cancelled) setNodes(m.highlight(lang, source))
    })
    return () => {
      cancelled = true
    }
  }, [lang, source])
  return (
    <pre>
      <code {...(lang ? { className: `language-${lang}` } : {})}>
        {nodes ? renderHast(nodes) : source}
      </code>
    </pre>
  )
}

const components: Components = {
  a({ href, children }) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    )
  },
  pre({ children }) {
    if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
      const { className, children: inner } = children.props
      const lang = /language-([\w-]+)/.exec(className ?? '')?.[1]
      return <CodeBlock lang={lang} source={String(inner ?? '').replace(/\n$/, '')} />
    }
    return <pre>{children}</pre>
  },
}

export function RichText({ source, className = '' }: { source: string; className?: string }) {
  return (
    <div className={`rich-text ${className}`.trim()}>
      <Markdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[
          [rehypeSanitize, schema],
          [rehypeKatex, { trust: false, strict: 'ignore', throwOnError: false }],
        ]}
        components={components}
      >
        {source}
      </Markdown>
    </div>
  )
}
