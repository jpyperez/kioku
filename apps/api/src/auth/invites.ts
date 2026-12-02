import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { and, desc, eq, gt, isNull } from 'drizzle-orm'
import type { Db } from '../db/client'
import { invites, user } from '../db/schema'

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export type InviteStatus = 'pendente' | 'usado' | 'expirado' | 'revogado'

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** O token bruto só sai daqui uma vez; o banco guarda o sha256. */
export async function createInvite(
  db: Db,
  createdBy: string,
  now: Date = new Date(),
): Promise<{ id: string; token: string; expiresAt: Date }> {
  const id = randomUUID()
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS)
  await db.insert(invites).values({
    id,
    tokenHash: hashInviteToken(token),
    createdBy,
    createdAt: now,
    expiresAt,
  })
  return { id, token, expiresAt }
}

const usable = (now: Date) =>
  and(isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, now))

export async function findUsableInvite(
  db: Db,
  token: string,
  now: Date = new Date(),
): Promise<{ id: string } | null> {
  const [row] = await db
    .select({ id: invites.id })
    .from(invites)
    .where(and(eq(invites.tokenHash, hashInviteToken(token)), usable(now)))
  return row ?? null
}

/** Atômico: o `UPDATE … WHERE` só casa com um convite ainda utilizável, então só uma chamada vence. */
export async function claimInvite(
  db: Db,
  inviteId: string,
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const rows = await db
    .update(invites)
    .set({ usedAt: now, usedBy: userId })
    .where(and(eq(invites.id, inviteId), usable(now)))
    .returning({ id: invites.id })
  return rows.length === 1
}

/** Desfaz uma reserva cujo usuário não chegou a ser criado. */
export async function releaseInvite(db: Db, inviteId: string, userId: string): Promise<void> {
  await db
    .update(invites)
    .set({ usedAt: null, usedBy: null })
    .where(and(eq(invites.id, inviteId), eq(invites.usedBy, userId)))
}

export async function listInvites(
  db: Db,
  now: Date = new Date(),
): Promise<
  Array<{
    id: string
    createdAt: Date
    expiresAt: Date
    status: InviteStatus
    usedByEmail: string | null
  }>
> {
  const rows = await db
    .select({
      id: invites.id,
      createdAt: invites.createdAt,
      expiresAt: invites.expiresAt,
      usedAt: invites.usedAt,
      revokedAt: invites.revokedAt,
      usedByEmail: user.email,
    })
    .from(invites)
    .leftJoin(user, eq(user.id, invites.usedBy))
    .orderBy(desc(invites.createdAt))
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    status: r.usedAt
      ? 'usado'
      : r.revokedAt
        ? 'revogado'
        : r.expiresAt <= now
          ? 'expirado'
          : 'pendente',
    usedByEmail: r.usedByEmail ?? null,
  }))
}

/** Revoga um convite ainda não usado nem revogado. */
export async function revokeInvite(db: Db, id: string, now: Date = new Date()): Promise<boolean> {
  const rows = await db
    .update(invites)
    .set({ revokedAt: now })
    .where(and(eq(invites.id, id), isNull(invites.usedAt), isNull(invites.revokedAt)))
    .returning({ id: invites.id })
  return rows.length === 1
}
