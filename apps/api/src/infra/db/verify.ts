/**
 * Verificação do isolamento no banco (ADR 0006/0020), executada **com o papel da API**
 * (`DATABASE_URL`): prova que ele não ignora RLS e que as políticas estão ativas.
 *
 * Usada por `pnpm db:verify:prod` no checklist pós-deploy e pelos testes de integração.
 */
import type pg from 'pg';

/** Tabelas com RLS + FORCE (nem o dono escapa) — migrações 0001, 0004, 0013, 0014 e 0015. */
export const FORCED_RLS_TABLES = [
  'transactions',
  'categories',
  'budgets',
  'settlements',
  'dashboard_layouts',
  'personal_access_tokens',
  'recurring_expenses',
  'starting_balances',
  'user_avatars',
] as const;

/** RLS sem FORCE (lidas por funções SECURITY DEFINER do dono) — ADR 0018. */
export const RLS_TABLES = ['households', 'household_members', 'household_invites'] as const;

export interface RlsVerification {
  readonly role: string;
  readonly issues: readonly string[];
}

export async function verifyAppRoleIsolation(client: pg.ClientBase): Promise<RlsVerification> {
  const issues: string[] = [];

  const { rows: me } = await client.query<{
    role: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>(
    `select r.rolname as role, r.rolsuper, r.rolbypassrls
       from pg_roles r where r.rolname = current_user`,
  );
  const self = me[0];
  if (!self) throw new Error('papel atual não encontrado em pg_roles');
  if (self.rolsuper) issues.push(`${self.role} é SUPERUSER`);
  if (self.rolbypassrls) issues.push(`${self.role} tem BYPASSRLS`);

  // Atributos não são herdados no Postgres, mas no Neon papéis criados pelo console entram em
  // `neon_superuser` (BYPASSRLS): o papel da API não pode ser membro de nenhum papel assim.
  const { rows: inherited } = await client.query<{ rolname: string }>(
    `select r.rolname from pg_roles r
      where (r.rolsuper or r.rolbypassrls)
        and r.rolname <> current_user
        and pg_has_role(current_user, r.oid, 'member')`,
  );
  for (const r of inherited)
    issues.push(`${self.role} é membro de ${r.rolname} (BYPASSRLS/SUPERUSER)`);

  const { rows: member } = await client.query<{ ok: boolean }>(
    `select exists (select 1 from pg_roles where rolname = 'financas_app')
            and pg_has_role(current_user, 'financas_app', 'member') as ok`,
  );
  if (!member[0]?.ok) issues.push(`${self.role} não é membro de financas_app`);

  const { rows: owned } = await client.query<{ tablename: string }>(
    `select tablename from pg_tables where schemaname = 'public' and tableowner = current_user`,
  );
  if (owned.length > 0) {
    issues.push(`${self.role} é dono de tabelas (${owned.map((t) => t.tablename).join(', ')})`);
  }

  const { rows: tables } = await client.query<{
    relname: string;
    relrowsecurity: boolean;
    relforcerowsecurity: boolean;
  }>(
    `select c.relname, c.relrowsecurity, c.relforcerowsecurity
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`,
  );
  const byName = new Map(tables.map((t) => [t.relname, t]));
  for (const name of FORCED_RLS_TABLES) {
    const t = byName.get(name);
    if (!t) issues.push(`tabela ${name} não existe (migrações aplicadas?)`);
    else if (!t.relrowsecurity || !t.relforcerowsecurity) issues.push(`${name} sem RLS forçado`);
  }
  for (const name of RLS_TABLES) {
    const t = byName.get(name);
    if (!t) issues.push(`tabela ${name} não existe (migrações aplicadas?)`);
    else if (!t.relrowsecurity) issues.push(`${name} sem RLS`);
  }

  // Falha fechada: sem `app.user_id` na transação, nada financeiro é visível.
  if (issues.length === 0) {
    await client.query('begin read only');
    try {
      for (const name of FORCED_RLS_TABLES) {
        const { rows } = await client.query<{ n: string }>(
          `select count(*)::text as n from public.${name}`,
        );
        if (rows[0]?.n !== '0') issues.push(`${name}: ${rows[0]?.n} linha(s) visíveis sem escopo`);
      }
    } finally {
      await client.query('rollback');
    }
  }

  return { role: self.role, issues };
}
