import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestApp } from '../../test/harness'
import { invites, user } from '../db/schema'
import { claimInvite, createInvite, findUsableInvite, listInvites, revokeInvite } from './invites'

const NOW = new Date('2026-12-01T12:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const later = (days: number) => new Date(NOW.getTime() + days * DAY)

async function setup() {
  const { db } = await createTestApp()
  return db
}

describe('createInvite', () => {
  it('gera token de 32 bytes em base64url, guarda só o sha256 e vence em 7 dias', async () => {
    const db = await setup()
    const { id, token, expiresAt } = await createInvite(db, 'admin-1', NOW)

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Buffer.from(token, 'base64url')).toHaveLength(32)
    expect(expiresAt).toEqual(later(7))

    const rows = await db.select().from(invites)
    expect(rows).toHaveLength(1)
    const row = rows[0]
    expect(row?.id).toBe(id)
    expect(row?.createdBy).toBe('admin-1')
    expect(row?.tokenHash).toBe(createHash('sha256').update(token).digest('hex'))
    // O valor bruto não aparece em coluna nenhuma.
    expect(JSON.stringify(rows)).not.toContain(token)
  })

  it('cada convite tem token diferente', async () => {
    const db = await setup()
    const a = await createInvite(db, 'admin-1', NOW)
    const b = await createInvite(db, 'admin-1', NOW)
    expect(a.token).not.toBe(b.token)
    expect(a.id).not.toBe(b.id)
  })
})

describe('findUsableInvite', () => {
  it('acha o convite pendente pelo token', async () => {
    const db = await setup()
    const { id, token } = await createInvite(db, 'admin-1', NOW)
    expect(await findUsableInvite(db, token, later(1))).toEqual({ id })
    expect(await findUsableInvite(db, token, later(6.99))).toEqual({ id })
  })

  it('recusa token desconhecido', async () => {
    const db = await setup()
    await createInvite(db, 'admin-1', NOW)
    expect(await findUsableInvite(db, 'nao-existe', NOW)).toBeNull()
  })

  it('recusa convite expirado (8 dias depois)', async () => {
    const db = await setup()
    const { token } = await createInvite(db, 'admin-1', NOW)
    expect(await findUsableInvite(db, token, later(8))).toBeNull()
  })

  it('recusa convite revogado', async () => {
    const db = await setup()
    const { id, token } = await createInvite(db, 'admin-1', NOW)
    expect(await revokeInvite(db, id)).toBe(true)
    expect(await findUsableInvite(db, token, NOW)).toBeNull()
  })

  it('recusa convite usado', async () => {
    const db = await setup()
    const { id, token } = await createInvite(db, 'admin-1', NOW)
    expect(await claimInvite(db, id, 'u1', NOW)).toBe(true)
    expect(await findUsableInvite(db, token, NOW)).toBeNull()
  })
})

describe('claimInvite', () => {
  it('é atômico: duas chamadas simultâneas, só uma vence', async () => {
    const db = await setup()
    const { id } = await createInvite(db, 'admin-1', NOW)
    const results = await Promise.all([
      claimInvite(db, id, 'u1', NOW),
      claimInvite(db, id, 'u2', NOW),
    ])
    expect([...results].sort()).toEqual([false, true])
    const winner = results[0] ? 'u1' : 'u2'
    const [row] = await db.select().from(invites).where(eq(invites.id, id))
    expect(row?.usedBy).toBe(winner)
    expect(row?.usedAt).toEqual(NOW)
  })

  it('não reivindica convite expirado nem revogado', async () => {
    const db = await setup()
    const a = await createInvite(db, 'admin-1', NOW)
    expect(await claimInvite(db, a.id, 'u1', later(8))).toBe(false)
    const b = await createInvite(db, 'admin-1', NOW)
    await revokeInvite(db, b.id)
    expect(await claimInvite(db, b.id, 'u1', NOW)).toBe(false)
  })
})

describe('revokeInvite', () => {
  it('revoga pendente uma vez; id desconhecido ou usado devolve false', async () => {
    const db = await setup()
    const a = await createInvite(db, 'admin-1', NOW)
    expect(await revokeInvite(db, a.id)).toBe(true)
    expect(await revokeInvite(db, a.id)).toBe(false)
    expect(await revokeInvite(db, 'nao-existe')).toBe(false)
    const b = await createInvite(db, 'admin-1', NOW)
    await claimInvite(db, b.id, 'u1', NOW)
    expect(await revokeInvite(db, b.id)).toBe(false)
  })
})

describe('listInvites', () => {
  it('devolve os quatro estados e o e-mail de quem usou', async () => {
    const db = await setup()
    await db.insert(user).values({
      id: 'u1',
      name: 'Ana',
      email: 'ana@example.test',
      emailVerified: true,
      role: 'user',
    })
    const pending = await createInvite(db, 'admin-1', NOW)
    const used = await createInvite(db, 'admin-1', new Date(NOW.getTime() + 1000))
    const expired = await createInvite(db, 'admin-1', later(-8))
    const revoked = await createInvite(db, 'admin-1', new Date(NOW.getTime() + 2000))
    await claimInvite(db, used.id, 'u1', NOW)
    await revokeInvite(db, revoked.id)

    const list = await listInvites(db, NOW)
    const byId = new Map(list.map((i) => [i.id, i]))
    expect(list).toHaveLength(4)
    expect(byId.get(pending.id)).toEqual({
      id: pending.id,
      createdAt: NOW,
      expiresAt: later(7),
      status: 'pendente',
      usedByEmail: null,
    })
    expect(byId.get(used.id)?.status).toBe('usado')
    expect(byId.get(used.id)?.usedByEmail).toBe('ana@example.test')
    expect(byId.get(expired.id)?.status).toBe('expirado')
    expect(byId.get(revoked.id)?.status).toBe('revogado')
    // Mais recentes primeiro.
    expect(list.map((i) => i.id)).toEqual([revoked.id, used.id, pending.id, expired.id])
  })
})
