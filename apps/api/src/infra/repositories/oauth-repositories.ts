import { and, desc, eq, max, sql } from 'drizzle-orm';
import type {
  OAuthAccessTokenRecord,
  OAuthConnection,
  OAuthConnectionRepository,
  OAuthTokenLookup,
} from '../../application/ports/repositories.js';
import type { Database } from '../db/client.js';
import {
  oauthAccessTokens,
  oauthClients,
  oauthConsents,
  oauthRefreshTokens,
  sessions,
  users,
} from '../db/schema/index.js';

/**
 * Tabelas OAuth não têm RLS (como `sessions`): toda consulta aqui filtra explicitamente pelo
 * hash do token ou pelo `user_id` da sessão.
 */
export class DrizzleOAuthTokenLookup implements OAuthTokenLookup {
  constructor(private readonly db: Database) {}

  async findAccessToken(tokenHash: string): Promise<OAuthAccessTokenRecord | null> {
    const [row] = await this.db
      .select({
        id: oauthAccessTokens.id,
        clientId: oauthAccessTokens.clientId,
        userId: oauthAccessTokens.userId,
        scopes: oauthAccessTokens.scopes,
        resources: oauthAccessTokens.resources,
        expiresAt: oauthAccessTokens.expiresAt,
        revoked: oauthAccessTokens.revoked,
        sessionId: oauthAccessTokens.sessionId,
        sessionExpiresAt: sessions.expiresAt,
        clientDisabled: oauthClients.disabled,
        userDeletedAt: users.deletedAt,
      })
      .from(oauthAccessTokens)
      .innerJoin(oauthClients, eq(oauthClients.clientId, oauthAccessTokens.clientId))
      .leftJoin(users, eq(users.id, oauthAccessTokens.userId))
      .leftJoin(sessions, eq(sessions.id, oauthAccessTokens.sessionId))
      .where(eq(oauthAccessTokens.token, tokenHash));
    if (!row) return null;
    return {
      id: row.id,
      clientId: row.clientId,
      userId: row.userId,
      scopes: row.scopes,
      resources: row.resources ?? [],
      expiresAt: row.expiresAt,
      revokedAt: row.revoked,
      sessionActive:
        row.sessionId === null ||
        (row.sessionExpiresAt !== null && row.sessionExpiresAt.getTime() > Date.now()),
      clientDisabled: row.clientDisabled,
      userDeleted: row.userDeletedAt !== null,
    };
  }
}

export class DrizzleOAuthConnectionRepository implements OAuthConnectionRepository {
  constructor(private readonly db: Database) {}

  async listForUser(userId: string): Promise<OAuthConnection[]> {
    const lastUse = this.db
      .select({
        clientId: oauthAccessTokens.clientId,
        lastUsedAt: max(oauthAccessTokens.createdAt).as('last_used_at'),
      })
      .from(oauthAccessTokens)
      .where(eq(oauthAccessTokens.userId, userId))
      .groupBy(oauthAccessTokens.clientId)
      .as('last_use');
    const rows = await this.db
      .select({
        id: oauthConsents.id,
        clientId: oauthConsents.clientId,
        clientName: oauthClients.name,
        redirectUris: oauthClients.redirectUris,
        scopes: oauthConsents.scopes,
        connectedAt: oauthConsents.updatedAt,
        lastUsedAt: lastUse.lastUsedAt,
      })
      .from(oauthConsents)
      .innerJoin(oauthClients, eq(oauthClients.clientId, oauthConsents.clientId))
      .leftJoin(lastUse, eq(lastUse.clientId, oauthConsents.clientId))
      .where(and(eq(oauthConsents.userId, userId), eq(oauthClients.disabled, false)))
      .orderBy(desc(oauthConsents.updatedAt));
    return rows.map((r) => ({
      ...r,
      lastUsedAt: r.lastUsedAt ? new Date(r.lastUsedAt as unknown as string) : null,
    }));
  }

  revoke(userId: string, connectionId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [consent] = await tx
        .delete(oauthConsents)
        .where(and(eq(oauthConsents.id, connectionId), eq(oauthConsents.userId, userId)))
        .returning({ clientId: oauthConsents.clientId });
      if (!consent) return false;
      const pair = (t: typeof oauthAccessTokens | typeof oauthRefreshTokens) =>
        and(eq(t.userId, userId), eq(t.clientId, consent.clientId));
      await tx.delete(oauthAccessTokens).where(pair(oauthAccessTokens));
      // Marca (não só apaga) para que um refresh reapresentado caia no caminho de replay.
      await tx
        .update(oauthRefreshTokens)
        .set({ revoked: sql`now()` })
        .where(pair(oauthRefreshTokens));
      return true;
    });
  }
}
