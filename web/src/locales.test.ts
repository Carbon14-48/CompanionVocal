import { describe, expect, it } from 'vitest'
import en from './locales/en.json'
import fr from './locales/fr.json'

type Tree = { [key: string]: string | string[] | Tree }

function shape(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    if (Array.isArray(value)) return [`${path}[${value.length}]`]
    if (typeof value === 'object') return shape(value, path)
    return [path]
  })
}

function placeholders(tree: Tree, prefix = ''): Record<string, string[]> {
  return Object.entries(tree).reduce<Record<string, string[]>>((acc, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') acc[path] = [...value.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort()
    else if (!Array.isArray(value)) Object.assign(acc, placeholders(value, path))
    return acc
  }, {})
}

describe('translations', () => {
  it('French and English have exactly the same keys', () => {
    expect(shape(en as Tree).sort()).toEqual(shape(fr as Tree).sort())
  })

  it('use the same {{placeholders}} in both languages', () => {
    expect(placeholders(en as Tree)).toEqual(placeholders(fr as Tree))
  })

  it('have no empty strings', () => {
    for (const tree of [fr, en]) {
      const empty = Object.entries(placeholders(tree as Tree)).filter(([path]) => {
        const value = path.split('.').reduce<unknown>((node, k) => (node as Tree)[k], tree)
        return value === ''
      })
      expect(empty).toEqual([])
    }
  })

  it('translate every error code the relay can return', () => {
    const codes = [
      'validation_error', 'email_taken', 'invalid_credentials', 'invalid_pairing_code',
      'already_linked', 'not_found', 'owner_only', 'invalid_reminder', 'token_expired',
      'invalid_token', 'not_authenticated', 'network', 'generic',
    ]
    for (const code of codes) {
      expect(fr.errors).toHaveProperty(code)
      expect(en.errors).toHaveProperty(code)
    }
  })
})
