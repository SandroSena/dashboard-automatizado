/** Relógio injetável (testes determinísticos; "hoje" em São Paulo vem do domínio). */
export interface Clock {
  now(): Date;
}

/** Gerador de ids (uuid v7 na infra: ordenável por tempo, bom para índices). */
export interface IdGenerator {
  next(): string;
}

export interface RateLimitRule {
  readonly windowSeconds: number;
  readonly max: number;
}

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number | null;
}

/** Rate limit persistido (serverless: memória não serve — ADR 0015). */
export interface RateLimiter {
  consume(key: string, rule: RateLimitRule): Promise<RateLimitDecision>;
}

/** Segredos aleatórios e hashes (infra: node:crypto). */
export interface SecretGenerator {
  /** 32 bytes aleatórios em base64url (256 bits). */
  randomToken(): string;
  /** Alfanumérico (A–Z, a–z, 0–9) com `length` caracteres. */
  randomAlphanumeric(length: number): string;
  sha256Hex(value: string): string;
  /** Comparação em tempo constante de dois hex de mesmo tamanho. */
  safeEqualHex(a: string, b: string): boolean;
}

/** Leitura sem consumir (bloqueio por excesso de falhas — ex.: tokens inválidos). */
export interface RateLimitPeek {
  isBlocked(key: string, rule: RateLimitRule): Promise<RateLimitDecision>;
}

/** Log estruturado de tarefas de sistema (sem dados pessoais: só contagens/durações). */
export interface JobLogger {
  info(message: string, data: Readonly<Record<string, number | string>>): void;
}
