import { describe, expect, it } from 'vitest'
import en from './en'
import hi from './hi'
import te from './te'

type Tree = { [key: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (typeof v === 'string') out[key] = v
    else Object.assign(out, flatten(v, key))
  }
  return out
}

const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()

describe.each([
  ['Telugu', te],
  ['Hindi', hi],
])('%s dictionary', (_name, dict) => {
  const base = flatten(en as unknown as Tree)
  const other = flatten(dict as unknown as Tree)

  it('has exactly the English keys', () => {
    expect(Object.keys(other).sort()).toEqual(Object.keys(base).sort())
  })

  it('has no empty texts', () => {
    expect(Object.entries(other).filter(([, v]) => !v.trim())).toEqual([])
  })

  it('keeps every {{placeholder}} of the English text', () => {
    const broken = Object.keys(base).filter((k) => placeholders(base[k]).join() !== placeholders(other[k]).join())
    expect(broken).toEqual([])
  })
})
