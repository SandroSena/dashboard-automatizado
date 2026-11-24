---
name: node-clean-architecture
description: Camadas da API (domain, application, infra, interfaces), casos de uso, repositórios, AccessScope, mapeamento DTO ↔ entidade e tratamento de erros RFC 7807. Use ao criar ou alterar qualquer código em apps/api ou packages/mcp.
---

# Node clean architecture

```
apps/api/src/
  domain/          entidades, value objects (Money, Period), erros de domínio — zero deps externas
  application/     casos de uso + portas (interfaces de repositório, clock, id generator)
  infra/           db (Drizzle schema, migrations, seed), repositórios, auth, crypto
  interfaces/http/ rotas Fastify, mapeamento DTO, error handler
  app.ts           composição (injeção de dependências manual)
```

Regra de dependência: `interfaces` e `infra` → `application` → `domain`. Nunca o contrário.

## Caso de uso

```ts
export class CreateTransaction {
  constructor(
    private readonly txRepo: TransactionRepository,
    private readonly clock: Clock,
  ) {}

  async execute(scope: AccessScope, input: CreateTransactionInput): Promise<Transaction> {
    // 1. autorização pelo scope (household pertence ao usuário?)
    // 2. regras de domínio (casal só aceita despesa; paid_by é membro)
    // 3. persistência via porta
  }
}
```

- Um caso de uso por arquivo; nome no imperativo; recebe `AccessScope` **sempre** como 1º argumento.
- Entrada/saída são tipos da aplicação; a rota converte DTO (`@repo/shared`) ↔ entrada/saída.
- Entidades não vazam para HTTP; DTOs não entram no domínio.

## Repositórios

- Interface na `application`, implementação Drizzle na `infra`.
- Todo método recebe o scope e filtra por ele (além do RLS — ADR 0006).
- Agregações (somas por categoria, por mês) ficam em _query services_ dedicados, também com scope.

## Erros

- Domínio lança erros tipados (`DomainError` com `code`): `NotFound`, `Forbidden`,
  `ValidationFailed`, `Conflict`.
- Recurso de outro usuário responde **404** (não 403) para não revelar existência.
- Error handler único converte para `application/problem+json`:
  `{ type, title, status, detail, instance, errors? }`.
- Nunca vazar stack trace ou SQL em produção.

## Testes

- Domínio e casos de uso: unitários com repositórios em memória.
- Rotas: integração com `app.inject` + Postgres de teste.
