import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { AccessScope } from '../../application/access-scope.js';
import type { AvatarRepository } from '../../application/ports/repositories.js';
import { Avatar } from '../../domain/avatar.js';
import type { DbTransaction } from '../db/client.js';
import { householdMembers, userAvatars } from '../db/schema/index.js';

type Row = typeof userAvatars.$inferSelect;

const toAvatar = (row: Row): Avatar =>
  Avatar.restore({
    userId: row.userId,
    content: row.content,
    mimeType: row.mimeType,
    updatedAt: row.updatedAt,
  });

/**
 * Foto de perfil (migração 0015). Duas camadas: o filtro explícito pelo scope aqui (o próprio
 * usuário ou membro ativo de um casal do scope) e o RLS `user_avatars_*_pol` no banco.
 */
export class DrizzleAvatarRepository implements AvatarRepository {
  constructor(private readonly tx: DbTransaction) {}

  async find(scope: AccessScope, userId: string): Promise<Avatar | null> {
    const visible =
      scope.householdIds.length === 0
        ? eq(userAvatars.userId, scope.userId)
        : or(
            eq(userAvatars.userId, scope.userId),
            inArray(
              userAvatars.userId,
              this.tx
                .select({ userId: householdMembers.userId })
                .from(householdMembers)
                .where(
                  and(
                    inArray(householdMembers.householdId, [...scope.householdIds]),
                    isNull(householdMembers.leftAt),
                  ),
                ),
            ),
          );
    const [row] = await this.tx
      .select()
      .from(userAvatars)
      .where(and(eq(userAvatars.userId, userId), visible));
    return row ? toAvatar(row) : null;
  }

  async save(scope: AccessScope, avatar: Avatar): Promise<Avatar> {
    if (avatar.props.userId !== scope.userId) throw new Error('Foto de outro usuário');
    const { content, mimeType, updatedAt } = avatar.props;
    const [row] = await this.tx
      .insert(userAvatars)
      .values({ userId: scope.userId, content, mimeType, updatedAt })
      .onConflictDoUpdate({
        target: userAvatars.userId,
        set: {
          content,
          mimeType,
          // A versão (ms) sempre avança, mesmo com duas trocas no mesmo milissegundo: a URL
          // `?v=` muda e o cache imutável do navegador nunca serve a foto antiga.
          updatedAt: sql`greatest(${updatedAt}::timestamptz, ${userAvatars.updatedAt} + interval '1 millisecond')`,
        },
      })
      .returning();
    if (!row) throw new Error('Foto não gravada');
    return toAvatar(row);
  }

  async delete(scope: AccessScope): Promise<boolean> {
    const rows = await this.tx
      .delete(userAvatars)
      .where(eq(userAvatars.userId, scope.userId))
      .returning({ userId: userAvatars.userId });
    return rows.length > 0;
  }
}
