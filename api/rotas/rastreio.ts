import { Hono } from 'hono';
import { z } from 'zod';
import arquivo from '../../gerado/config.json';
import { rastreioSchema, type Rastreio } from '../../core/config.ts';
import { distanciaTrajeto, lerTraccar, LIMITE_AJUSTE_MS, situacao, type Ajuste, type Posicao } from '../../core/rastreio.ts';
import { agora, auditar, corpo, Falha, soAdmin, type C, type Ctx, type Env } from '../base.ts';
import { aleatorio, sha256 } from '../seguranca.ts';

/** Lê só a parte do rastreio: esta rota roda a cada posição e não pode carregar logo e campos. */
const lerRastreio = (json: string | null | undefined): Rastreio => { const { r, e } = json ? JSON.parse(json) : {} as any; return rastreioSchema.parse({ ...(r ?? arquivo.rastreio), ...e }); };
const SO_RASTREIO = "SELECT json_object('r', json_extract(json, '$.rastreio'), 'e', json_extract(json, '$.expediente')) r FROM personalizacao WHERE id = 1";
const ajustesDesde = (db: D1Database, usuario: string, desde: string) => db.prepare('SELECT tipo, inicio, fim FROM jornadas WHERE usuario_id = ? AND inicio > ?').bind(usuario, desde);
const antes = (ms: number, base = Date.now()) => new Date(base - ms).toISOString();

/** Porta do Traccar Client: sem login; quem identifica é a credencial do aparelho. */
export const gps = new Hono<Ctx>().on(['GET', 'POST'], '/gps', async (c) => {
  const p = new URL(c.req.url).searchParams; let json: any = null;
  if (c.req.method === 'POST') {
    const texto = await c.req.text();
    if (texto.trimStart().startsWith('{')) { try { json = JSON.parse(texto); } catch { throw new Falha(400, 'Formato inválido.'); } }
    else for (const [k, v] of new URLSearchParams(texto)) p.set(k, v);
  }
  const { credencial, posicoes } = lerTraccar(p, json), db = c.env.DB;
  if (!credencial || !/^[0-9a-f]{40}$/.test(credencial)) throw new Falha(401, 'Aparelho desconhecido.');
  const hash = await sha256(credencial);
  const d = await db.prepare(`SELECT d.id, d.usuario_id, d.ultimo_sinal_em, (${SO_RASTREIO}) r FROM dispositivos d JOIN usuarios u ON u.id = d.usuario_id WHERE d.credencial_hash = ? AND d.ativo = 1 AND u.ativo = 1`)
    .bind(hash).first<{ id: string; usuario_id: string; ultimo_sinal_em: string | null; r: string | null }>();
  if (!d) throw new Falha(401, 'Aparelho desconhecido.');
  const r = lerRastreio(d.r), n = Date.now(), ps = posicoes.filter((x) => { const t = Date.parse(x.em); return t < n + 5 * 60e3 && t > n - r.retencaoDias * 864e5 && (x.precisao ?? 0) <= 1000; });
  const lote: D1PreparedStatement[] = [];
  if (r.ativo && ps.length) {
    const primeira = Math.min(...ps.map((x) => Date.parse(x.em)));
    const aj = (await ajustesDesde(db, d.usuario_id, antes(24 * 3600e3, primeira)).all<Ajuste>()).results;
    // Fora do expediente a posição é descartada aqui, sem gravar em lugar nenhum. O aparelho recebe OK para não reenviar.
    const valem = ps.filter((x) => ['expediente', 'extra'].includes(situacao(r, new Date(x.em), aj)));
    if (valem.length) lote.push(db.prepare(`INSERT INTO posicoes (usuario_id, em, lat, lng, velocidade, precisao, bateria) SELECT ?, value ->> 'em', value ->> 'lat', value ->> 'lng', value ->> 'velocidade', value ->> 'precisao', value ->> 'bateria' FROM json_each(?) WHERE true ON CONFLICT DO NOTHING`).bind(d.usuario_id, JSON.stringify(valem)));
  }
  if (!d.ultimo_sinal_em || d.ultimo_sinal_em < antes(5 * 60e3)) lote.push(db.prepare('UPDATE dispositivos SET ultimo_sinal_em = ? WHERE id = ?').bind(agora(), d.id));
  if (lote.length) await db.batch(lote);
  return c.json({ ok: true });
});

const estado = async (c: C, usuario: string) => {
  const db = c.env.DB, [cfg, disp, aj] = await db.batch<any>([db.prepare(SO_RASTREIO), db.prepare('SELECT id, ultimo_sinal_em, criado_em FROM dispositivos WHERE usuario_id = ? AND ativo = 1').bind(usuario), ajustesDesde(db, usuario, antes(24 * 3600e3))]);
  const r = lerRastreio(cfg!.results[0]?.r);
  return { rastreio: r, aparelho: disp!.results[0] ?? null, situacao: situacao(r, new Date(), aj!.results), ajuste: (aj!.results as Ajuste[]).find((a) => !a.fim && Date.parse(a.inicio) > Date.now() - LIMITE_AJUSTE_MS) ?? null };
};
const cortar = (db: D1Database, usuario: string) => db.prepare('UPDATE jornadas SET fim = ? WHERE usuario_id = ? AND fim IS NULL').bind(agora(), usuario);

export const rastreio = new Hono<Ctx>()
  .get('/rastreio/meu', async (c) => c.json(await estado(c, c.get('usuario').id)))
  .post('/rastreio/meu/conectar', async (c) => {
    await corpo(c, z.object({ ciente: z.literal(true, 'Confirme que leu o aviso.') }));
    const u = c.get('usuario'), credencial = aleatorio(20), t = agora(), alvo = crypto.randomUUID(), db = c.env.DB;
    const { rastreio: r } = await estado(c, u.id);
    if (!r.ativo) throw new Falha(409, 'O rastreio está desligado nesta empresa.');
    // Um aparelho por pessoa: conectar outro desliga o anterior.
    await db.batch([
      db.prepare('UPDATE dispositivos SET ativo = 0 WHERE usuario_id = ?').bind(u.id),
      db.prepare('INSERT INTO dispositivos (id, credencial_hash, usuario_id, criado_em, ciente_em) VALUES (?,?,?,?,?)').bind(alvo, await sha256(credencial), u.id, t, t),
      auditar(c, 'rastreio.conectado', u.id),
    ]);
    return c.json({ credencial, servidor: `${new URL(c.req.url).origin}/api/gps`, intervalo: r.intervaloSeg }, 201);
  })
  .post('/rastreio/meu/ajuste', async (c) => {
    const d = await corpo(c, z.object({ acao: z.enum(['pausar', 'extra', 'encerrar']) })), u = c.get('usuario'), db = c.env.DB, e = await estado(c, u.id);
    if (d.acao === 'pausar' && !['expediente', 'extra'].includes(e.situacao)) throw new Falha(409, 'O rastreio já não está registrando agora.');
    if (d.acao === 'extra' && e.situacao !== 'fora') throw new Falha(409, 'O expediente está em andamento.');
    await db.batch([cortar(db, u.id), ...(d.acao === 'encerrar' ? [] : [db.prepare('INSERT INTO jornadas (id, usuario_id, inicio, tipo) VALUES (?,?,?,?)').bind(crypto.randomUUID(), u.id, agora(), d.acao === 'pausar' ? 'pausa' : 'extra')]), auditar(c, `rastreio.${d.acao}`, u.id)]);
    return c.json(await estado(c, u.id));
  })
  .get('/rastreio/agora', soAdmin, async (c) => {
    const db = c.env.DB, [cfg, gente, aj, os] = await db.batch<any>([
      db.prepare(SO_RASTREIO),
      db.prepare(`SELECT u.id, u.nome, e.nome equipe, d.id aparelho, d.ultimo_sinal_em, p.em, p.lat, p.lng, p.velocidade, p.precisao, p.bateria FROM usuarios u
        LEFT JOIN equipes e ON e.id = u.equipe_id LEFT JOIN dispositivos d ON d.usuario_id = u.id AND d.ativo = 1
        LEFT JOIN posicoes p ON p.usuario_id = u.id AND p.em = (SELECT MAX(em) FROM posicoes WHERE usuario_id = u.id AND em > ?)
        WHERE u.ativo = 1 AND (u.perfil = 'tecnico' OR d.id IS NOT NULL) ORDER BY u.nome`).bind(antes(24 * 3600e3)),
      db.prepare('SELECT usuario_id, tipo, inicio, fim FROM jornadas WHERE usuario_id IN (SELECT id FROM usuarios WHERE ativo = 1) AND inicio > ?').bind(antes(24 * 3600e3)),
      db.prepare(`SELECT o.id, o.numero, o.status, o.tecnico_id, c.nome cliente FROM ordens o JOIN clientes c ON c.id = o.cliente_id WHERE o.status IN ('em_deslocamento','em_atendimento') AND o.tecnico_id IS NOT NULL`),
    ]);
    const r = lerRastreio(cfg!.results[0]?.r), limite = antes(r.semSinalMin * 60e3), n = new Date();
    return c.json({ ativo: r.ativo, em: agora(), pessoas: gente!.results.map(({ aparelho, ultimo_sinal_em, em, lat, lng, velocidade, precisao, bateria, ...u }) => {
      const s = situacao(r, n, aj!.results.filter((a) => a.usuario_id === u.id));
      const estado = !aparelho ? 'sem_aparelho' : s === 'fora' || s === 'pausa' ? s : em && em > limite ? 'ao_vivo' : 'sem_sinal';
      return { ...u, estado, sinal: ultimo_sinal_em, posicao: em ? { em, lat, lng, velocidade, precisao, bateria } : null, ordem: os!.results.find((o) => o.tecnico_id === u.id) ?? null };
    }) });
  })
  .get('/rastreio/historico', soAdmin, async (c) => {
    const q = z.object({ usuario: z.uuid(), de: z.iso.datetime(), ate: z.iso.datetime() }).safeParse(c.req.query());
    if (!q.success || Date.parse(q.data.ate) - Date.parse(q.data.de) > 26 * 3600e3) throw new Falha(400, 'Período inválido.');
    const de = new Date(q.data.de).toISOString(), ate = new Date(q.data.ate).toISOString(), db = c.env.DB, u = q.data.usuario;
    const [ps, ev] = await db.batch<any>([
      db.prepare('SELECT em, lat, lng, velocidade, precisao, bateria FROM posicoes WHERE usuario_id = ? AND em >= ? AND em < ? ORDER BY em LIMIT 6000').bind(u, de, ate),
      db.prepare(`SELECT h.tipo, h.em, o.id, o.numero, c.nome cliente, CASE h.tipo WHEN 'check_in' THEN o.check_in_lat ELSE o.check_out_lat END lat, CASE h.tipo WHEN 'check_in' THEN o.check_in_lng ELSE o.check_out_lng END lng
        FROM ordem_eventos h JOIN ordens o ON o.id = h.ordem_id JOIN clientes c ON c.id = o.cliente_id WHERE h.usuario_id = ? AND h.em >= ? AND h.em < ? AND h.tipo IN ('check_in','check_out') ORDER BY h.em`).bind(u, de, ate),
    ]);
    await auditar(c, 'rastreio.historico_consultado', u).run();
    return c.json({ posicoes: ps!.results, eventos: ev!.results, metros: distanciaTrajeto(ps!.results as Posicao[]) });
  })
  .delete('/rastreio/aparelhos/:usuario', soAdmin, async (c) => {
    const u = c.req.param('usuario')!;
    await c.env.DB.batch([c.env.DB.prepare('UPDATE dispositivos SET ativo = 0 WHERE usuario_id = ?').bind(u), auditar(c, 'rastreio.desconectado', u)]);
    return c.json({ ok: true });
  });

/** Limpeza diária: posições além do prazo e registros técnicos vencidos. */
export async function limpar(env: Env) {
  const cfg = await env.DB.prepare(SO_RASTREIO).first<{ r: string | null }>(), r = lerRastreio(cfg?.r);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM posicoes WHERE usuario_id IN (SELECT id FROM usuarios) AND em < ?').bind(antes(r.retencaoDias * 864e5)),
    env.DB.prepare('DELETE FROM jornadas WHERE inicio < ?').bind(antes(r.retencaoDias * 864e5)),
    env.DB.prepare('DELETE FROM comandos WHERE em < ?').bind(antes(60 * 864e5)),
    env.DB.prepare('DELETE FROM sessoes WHERE expira_em < ?').bind(agora()),
    env.DB.prepare('DELETE FROM tentativas WHERE em < ?').bind(antes(864e5)),
  ]);
}
