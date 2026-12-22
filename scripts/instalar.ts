// Cria ou atualiza os clientes que o painel colocou na fila, na conta da ArtiSys. Roda no fim da publicação automática do
// Worker artisys-campo-central, com o acesso que a Cloudflare dá a cada build: nenhum acesso fica guardado no painel.
import { existsSync, readFileSync } from 'node:fs';
import { configSchema } from '../core/config.ts';
import { juntar } from '../core/juntar.ts';
import { Nuvem } from '../central/cloudflare.ts';
import { executar, PASSOS, type Cliente } from '../central/publicar.ts';

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8')), banco = json('wrangler.central.json').d1_databases[0].database_id as string;
const token = process.env.CLOUDFLARE_API_TOKEN; if (!token) throw new Error('Este comando roda na publicação automática da Cloudflare.');
const cf = new Nuvem(token, process.env.CLOUDFLARE_API), contas = await cf.pedir<{ id: string }[]>('listar as contas', 'GET', '/accounts?per_page=50');
const contaId = process.env.CLOUDFLARE_ACCOUNT_ID ?? (contas.length === 1 ? contas[0]!.id : ''); if (!contaId) throw new Error('Não sei em qual conta instalar.');
const consulta = async (sql: string, params: unknown[]) => (await cf.pedir<any[]>('consultar os clientes', 'POST', `/accounts/${contaId}/d1/database/${banco}/query`, { sql, params }))[0];
/** O mesmo código do montador, com o banco e o pacote lidos daqui. */
const DB = { prepare: (sql: string) => { let p: unknown[] = []; const x = { bind: (...a: unknown[]) => { p = a; return x; }, run: () => consulta(sql, p), all: () => consulta(sql, p), first: async () => (await consulta(sql, p)).results[0] ?? null }; return x; } } as unknown as D1Database;
const ASSETS = { fetch: async (u: string) => { const f = `dist-central${new URL(u).pathname}`; return existsSync(f) ? new Response(readFileSync(f)) : new Response(null, { status: 404 }); } } as unknown as Fetcher;

let erros = 0;
for (;;) {
  // Reserva antes de começar: dois builds ao mesmo tempo não instalam o mesmo cliente.
  const c = await DB.prepare("UPDATE clientes SET fila = 'fazendo', etapa = 0, falha = NULL WHERE id = (SELECT id FROM clientes WHERE fila = 'pedido' AND modo = 'artisys' ORDER BY pedido_em LIMIT 1) RETURNING *").first<Cliente>();
  if (!c) break;
  console.log(`Instalando ${c.id}`);
  try {
    c.conta_id = contaId; const config = configSchema.parse(juntar(json(`nichos/${c.nicho}.json`), JSON.parse(c.ajustes)));
    for (const [i, p] of PASSOS.entries()) { await DB.prepare('UPDATE clientes SET etapa = ?, conta_id = ?, conta_nome = ? WHERE id = ?').bind(i, contaId, 'ArtiSys', c.id).run(); await executar(p, { DB, ASSETS }, cf, c, config, { chave: c.chave ?? undefined, codigo: c.codigo ?? undefined }); console.log(`  ${p}: ok`); }
    await DB.prepare('UPDATE clientes SET fila = NULL, chave = NULL, publicada_revisao = pedido_revisao, etapa = ? WHERE id = ?').bind(PASSOS.length, c.id).run();
  } catch (e) { erros++; console.error(`  ${(e as Error).message}`); await DB.prepare('UPDATE clientes SET fila = NULL, falha = ? WHERE id = ?').bind((e as Error).message.slice(0, 400), c.id).run(); }
}
console.log(erros ? `${erros} com erro. O motivo aparece no montador.` : 'Nada mais na fila.');
