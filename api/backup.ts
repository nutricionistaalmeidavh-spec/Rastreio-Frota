import type { Env } from './base.ts';
import { agora } from './base.ts';

/** Filhos antes dos pais: o que for criado durante a cópia nunca fica apontando para algo que faltou. Posições (volume alto, prazo curto) e sessões ficam fora. */
export const TABELAS = ['ordem_eventos', 'anexos', 'ordens', 'locais', 'clientes', 'dispositivos', 'jornadas', 'auditoria', 'usuarios', 'equipes', 'personalizacao'] as const;
export const FORMATO = 1;
const LINHAS = 500, GUARDAR = 14;
export type Parte = { nome: string; tabela: string; linhas: number };
export type EstadoBackup = { dia: string; indice: number; ultimo: number; partes: Parte[]; pronto: boolean; inicio: string; fim?: string; erro?: string };
const pasta = (dia: string) => `backups/${dia}`;

export const lerEstado = async <T>(db: D1Database, chave: string) => { const r = await db.prepare('SELECT json FROM manutencao WHERE chave = ?').bind(chave).first<{ json: string }>(); return r ? (JSON.parse(r.json) as T) : null; };
export const gravarEstado = (db: D1Database, chave: string, v: unknown) => db.prepare('INSERT INTO manutencao (chave, json) VALUES (?,?) ON CONFLICT(chave) DO UPDATE SET json = excluded.json').bind(chave, JSON.stringify(v)).run();

/** Anda alguns passos e guarda onde parou, para caber no limite de cada execução do plano gratuito. */
export async function avancarBackup(env: Env, novo: string | null, passos: number): Promise<EstadoBackup | null> {
  if (!env.FOTOS) return null;
  let e = await lerEstado<EstadoBackup>(env.DB, 'backup');
  // Pedido novo recomeça do zero: uma cópia interrompida não se mistura com dados de hoje.
  if (novo && e && !e.pronto) await apagar(env, e.dia);
  if (novo) e = { dia: novo, indice: 0, ultimo: 0, partes: [], pronto: false, inicio: agora() };
  if (!e || e.pronto) return e;
  for (let i = 0; i < passos && !e.pronto; i++) {
    const tabela = TABELAS[e.indice]!;
    const { results } = await env.DB.prepare(`SELECT rowid AS _r, * FROM ${tabela} WHERE rowid > ? ORDER BY rowid LIMIT ${LINHAS}`).bind(e.ultimo).all<Record<string, unknown> & { _r: number }>();
    if (results.length) {
      const nome = `${String(e.partes.length + 1).padStart(4, '0')}-${tabela}.json`;
      e.ultimo = results.at(-1)!._r;
      await env.FOTOS.put(`${pasta(e.dia)}/${nome}`, JSON.stringify(results.map(({ _r, ...l }) => l)), { httpMetadata: { contentType: 'application/json' } });
      e.partes.push({ nome, tabela, linhas: results.length });
    }
    if (results.length < LINHAS) { e.indice++; e.ultimo = 0; }
    if (e.indice >= TABELAS.length) {
      e.pronto = true; e.fim = agora();
      // O índice é gravado por último: backup sem índice é backup incompleto e não aparece para restaurar.
      await env.FOTOS.put(`${pasta(e.dia)}/indice.json`, JSON.stringify({ formato: FORMATO, dia: e.dia, inicio: e.inicio, fim: e.fim, partes: e.partes }), { httpMetadata: { contentType: 'application/json' } });
    }
  }
  await gravarEstado(env.DB, 'backup', e);
  if (e.pronto) { const todos = await listarBackups(env); for (const b of todos.slice(GUARDAR)) await apagar(env, b.dia); }
  return e;
}
async function chaves(env: Env, prefixo: string) { const l: R2Object[] = []; let cursor: string | undefined; do { const r = await env.FOTOS!.list({ prefix: prefixo, cursor }); l.push(...r.objects); cursor = r.truncated ? r.cursor : undefined; } while (cursor); return l; }
export async function listarBackups(env: Env) {
  if (!env.FOTOS) return [];
  const dias = new Map<string, { dia: string; bytes: number; em: string; ok: boolean }>();
  for (const o of await chaves(env, 'backups/')) { const [, dia, nome] = o.key.split('/'); const d = dias.get(dia!) ?? { dia: dia!, bytes: 0, em: '', ok: false }; d.bytes += o.size; if (nome === 'indice.json') { d.ok = true; d.em = o.uploaded.toISOString(); } dias.set(dia!, d); }
  return [...dias.values()].filter((d) => d.ok).sort((a, b) => b.dia.localeCompare(a.dia));
}
async function apagar(env: Env, dia: string) { const l = (await chaves(env, `${pasta(dia)}/`)).map((o) => o.key); if (l.length) await env.FOTOS!.delete(l); }
