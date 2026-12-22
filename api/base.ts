import type { Context } from 'hono';
import { z } from 'zod';
import arquivo from '../gerado/config.json';
import { configSchema, type Config } from '../core/config.ts';
import type { Perfil } from '../core/ordens.ts';

export type Env = { DB: D1Database; ASSETS: Fetcher; FOTOS?: R2Bucket; CODIGO_PRIMEIRO_ACESSO?: string; SEGREDO_SENHAS?: string };
export type Usuario = { id: string; nome: string; email: string; perfil: Perfil; equipe_id: string | null; trocar_senha: number };
export type Ctx = { Bindings: Env; Variables: { usuario: Usuario; sessao: string } };
export type C = Context<Ctx>;

export class Falha extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503; extra: Record<string, unknown>;
  constructor(status: Falha['status'], mensagem: string, extra: Record<string, unknown> = {}) { super(mensagem); this.status = status; this.extra = extra; }
}

export const agora = () => new Date().toISOString();
export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** LIKE seguro: escapa curingas digitados pela pessoa. */
export const curinga = (s: string) => `%${semAcento(s).replace(/[\\%_]/g, '\\$&')}%`;

export const id = z.uuid('Identificador inválido');
export const opcional = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);

export async function corpo<T extends z.ZodType>(c: C, esquema: T): Promise<z.infer<T>> {
  let bruto: unknown;
  try { bruto = await c.req.json(); } catch { throw new Falha(400, 'Dados inválidos.'); }
  const r = esquema.safeParse(bruto);
  if (r.success) return r.data;
  const campos: Record<string, string> = {};
  for (const i of r.error.issues) campos[i.path.join('.') || 'geral'] ??= i.message;
  throw new Falha(400, 'Confira os campos destacados.', { campos });
}

export function pagina(c: C) {
  const n = Math.max(1, Math.trunc(Number(c.req.query('pagina')) || 1));
  const tamanho = Math.min(100, Math.max(1, Math.trunc(Number(c.req.query('tamanho')) || 25)));
  return { n, tamanho, pular: (n - 1) * tamanho };
}

export const auditar = (c: C, acao: string, alvo: string | null) =>
  c.env.DB.prepare('INSERT INTO auditoria (usuario_id, acao, alvo, em) VALUES (?,?,?,?)').bind(c.get('usuario')?.id ?? null, acao, alvo, agora());

export async function lerConfig(db: D1Database): Promise<{ config: Config; revisao: number }> {
  const linha = await db.prepare('SELECT json, revisao FROM personalizacao WHERE id = 1').first<{ json: string; revisao: number }>();
  if (!linha) return { config: configSchema.parse(arquivo), revisao: 0 };
  return { config: configSchema.parse({ ...arquivo, ...JSON.parse(linha.json), nicho: arquivo.nicho }), revisao: linha.revisao };
}

export const soAdmin = async (c: C, next: () => Promise<void>) => {
  if (c.get('usuario').perfil !== 'admin') throw new Falha(403, 'Só o administrador pode fazer isso.');
  await next();
};
