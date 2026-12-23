/** Ponte com o PDV da loja. O PDV sempre inicia a conversa e manda o retrato de cada assunto; aqui nada altera a loja. */
import { Hono } from 'hono';
import { z } from 'zod';
import { avisosDeAprovacao, avisosDoCaixa, avisosDoEstoque, CHAVE, formatoDe, pedidoAgendar, pedidoAprovacao, pedidoAutorizar, pedidoDesconto, pedidoNova, type Aviso, type Copia } from '../../core/loja.ts';
import { aplicarCampo, confirmar, execucao, prepararCampo } from '../campo-loja.ts';
import { agora, auditar, corpo, Falha, id, lerConfig, soAdmin, type C, type Ctx } from '../base.ts';
import { avisar } from '../avisos.ts';
import { enderecoValido } from '../../core/push.ts';
import { chavePublica } from '../push.ts';
import { aleatorio, sha256 } from '../seguranca.ts';
import { limitar, registrarErro } from './acesso.ts';

const veDinheiro = async (c: C, next: () => Promise<void>) => {
  const u = c.get('usuario');
  if (u.perfil !== 'admin' || !u.ve_dinheiro || u.suporte) throw new Falha(403, 'Seu acesso não inclui o financeiro da loja.');
  await next();
};
/** Sem letras e números que se confundem ao digitar. */
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const novoCodigo = () => { let r = ''; while (r.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && r.length < 8) r += LETRAS[b % 31]; return r; };
const limpo = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---------- Chamado pelo PDV, com a chave da loja ----------
async function daLoja(c: C) {
  const t = c.req.header('authorization')?.match(/^Bearer (pdv_[0-9a-f]{64})$/)?.[1];
  const p = t && await c.env.DB.prepare('SELECT id FROM loja_pdv WHERE token_hash = ?').bind(await sha256(t)).first<{ id: string }>();
  if (!p) throw new Falha(401, 'Este PDV não está mais ligado. Gere um código novo no app e ligue de novo.', { codigo: 'DESLIGADO' });
  return p.id;
}
export const pdv = new Hono<Ctx>()
  .post('/pdv/ativar', async (c) => {
    const d = await corpo(c, z.object({ codigo: z.string().max(40), loja: z.string().trim().min(1).max(80) })), db = c.env.DB, t = agora();
    const chaves = [`ip:${c.req.header('cf-connecting-ip') ?? 'local'}`];
    await limitar(c, chaves);
    // Apagar e devolver na mesma instrução: o código serve uma vez só.
    const ok = await db.prepare('DELETE FROM loja_codigos WHERE codigo_hash = ? AND expira_em > ? RETURNING criado_por').bind(await sha256(limpo(d.codigo)), t).first<{ criado_por: string }>();
    if (!ok) { await registrarErro(c, chaves); throw new Falha(403, 'Código incorreto ou vencido. Gere outro no app.'); }
    const token = `pdv_${aleatorio()}`, id = crypto.randomUUID();
    await db.batch([
      db.prepare('DELETE FROM loja_pdv'), db.prepare('DELETE FROM loja_copia'), db.prepare('DELETE FROM loja_codigos'), db.prepare('DELETE FROM loja_pedidos'),
      // Computador trocado com o backup da loja: as ordens continuam, e a execução vai de novo por inteiro.
      db.prepare('UPDATE ordens SET loja_vista = 0 WHERE loja_os IS NOT NULL'),
      db.prepare('INSERT INTO loja_pdv (id, nome, token_hash, criado_em) VALUES (?,?,?,?)').bind(id, d.loja, await sha256(token), t),
      db.prepare("INSERT INTO auditoria (usuario_id, acao, alvo, em) VALUES (?, 'loja.ligada', ?, ?)").bind(ok.criado_por, d.loja, t),
    ]);
    return c.json({ token }, 201);
  })
  .post('/pdv/enviar', async (c) => {
    const loja = await daLoja(c), db = c.env.DB, t = agora();
    const { itens } = await corpo(c, z.object({ itens: z.array(z.object({ chave: z.string().regex(CHAVE), versao: z.number().int().positive(), dados: z.unknown() })).max(20) }));
    const prontos = itens.map((i) => { const r = formatoDe(i.chave).safeParse(i.dados); if (!r.success) throw new Falha(400, `Conteúdo inválido em ${i.chave}. Atualize o PDV e este sistema.`); return { ...i, dados: r.data }; });
    const rua = prontos.find((i) => i.chave === 'campo');
    if (rua) rua.dados = await prepararCampo(rua.dados as Copia['campo'], (await lerConfig(db)).config, loja) as any;
    const antes = prontos.some((i) => i.chave === 'estoque_baixo') ? await db.prepare("SELECT json FROM loja_copia WHERE chave = 'estoque_baixo'").first<{ json: string }>() : null;
    const r = await db.batch<{ chave: string }>([
      ...prontos.map((i) => db.prepare('INSERT INTO loja_copia (chave, versao, json, recebido_em) VALUES (?,?,?,?) ON CONFLICT(chave) DO UPDATE SET versao = excluded.versao, json = excluded.json, recebido_em = excluded.recebido_em WHERE excluded.versao > loja_copia.versao RETURNING chave').bind(i.chave, i.versao, JSON.stringify(i.dados), t)),
      db.prepare('UPDATE loja_pdv SET ultimo_envio = ? WHERE id = ?').bind(t, loja),
      ...(rua ? aplicarCampo(db, rua.versao, t) as D1PreparedStatement[] : []),
    ]);
    const avisos: Aviso[] = [];
    prontos.forEach((i, n) => {
      if (!r[n]!.results.length) return; // chegou atrasado: já havia versão mais nova
      if (i.chave === 'caixa') avisos.push(...avisosDoCaixa(i.dados as Copia['caixa'], Date.now()));
      if (i.chave === 'aprovacoes') avisos.push(...avisosDeAprovacao(i.dados as Copia['aprovacoes'], Date.now()));
      if (i.chave === 'estoque_baixo') avisos.push(...avisosDoEstoque(antes ? JSON.parse(antes.json) : null, i.dados as Copia['estoque_baixo'], i.versao));
    });
    // O PDV não espera o aviso sair.
    c.executionCtx.waitUntil(avisar(c.env, avisos));
    return c.json({ ok: true });
  })
  // O PDV pergunta de meio em meio minuto. O pedido só sai da fila quando ele responde.
  .post('/pdv/pedidos', async (c) => {
    await daLoja(c);
    const { respostas, vistos } = await corpo(c, z.object({ respostas: z.array(z.object({ id: z.string().max(64), aceito: z.boolean(), texto: z.string().max(300) })).max(20).default([]), vistos: z.array(z.object({ os: z.string().max(80), seq: z.number().int().min(0) })).max(20).default([]) })), db = c.env.DB, t = agora();
    if (respostas.length) await db.batch(respostas.map((r) => db.prepare('UPDATE loja_pedidos SET respondido_em = ?, aceito = ?, resposta = ? WHERE id = ? AND respondido_em IS NULL').bind(t, +r.aceito, r.texto, r.id)));
    const { results } = await db.prepare('SELECT p.id, p.tipo, p.json, u.nome quem FROM loja_pedidos p JOIN usuarios u ON u.id = p.usuario_id WHERE p.respondido_em IS NULL ORDER BY p.criado_em, p.rowid LIMIT 20').all<any>();
    if (vistos.length) await confirmar(db, vistos).run();
    const { config } = await lerConfig(db), { results: gente } = await db.prepare("SELECT nome FROM usuarios WHERE ativo = 1 AND senha_hash <> 'sem-senha' ORDER BY perfil = 'tecnico' DESC, nome LIMIT 200").all<{ nome: string }>();
    return c.json({
      pedidos: results.map((p) => ({ id: p.id, tipo: p.tipo, quem: p.quem, dados: JSON.parse(p.json) })),
      // Diz ao PDV o que esta versão entende: um PDV mais novo não manda o que aqui ainda não existe.
      recursos: ['campo', 'aprovar'], tecnicos: gente.map((x) => x.nome), tipos: config.tiposServico.filter((x) => x.ativo).map((x) => ({ chave: x.chave, rotulo: x.rotulo, minutos: x.duracaoMin })),
      campo: await execucao(db, config),
    });
  })
  /** O PDV guarda a própria cópia das fotos. Só as de ordens da loja. */
  .get('/pdv/anexos/:anexo', async (c) => {
    await daLoja(c);
    const a = await c.env.DB.prepare('SELECT a.id, a.ordem_id, a.formato FROM anexos a JOIN ordens o ON o.id = a.ordem_id WHERE a.id = ? AND o.loja_os IS NOT NULL').bind(c.req.param('anexo')).first<{ id: string; ordem_id: string; formato: string }>();
    const obj = a && c.env.FOTOS ? await c.env.FOTOS.get(`ordens/${a.ordem_id}/${a.id}`) : null;
    if (!obj) throw new Falha(404, 'Foto não encontrada.');
    return new Response(obj.body, { headers: { 'content-type': a!.formato, 'cache-control': 'no-store' } });
  })
  .post('/pdv/desligar', async (c) => {
    const id = await daLoja(c), db = c.env.DB;
    await db.batch([db.prepare('DELETE FROM loja_pdv WHERE id = ?').bind(id), db.prepare('DELETE FROM loja_copia'), db.prepare('DELETE FROM loja_pedidos'), ...soltarOrdens(db, agora()), db.prepare("INSERT INTO auditoria (acao, em) VALUES ('loja.desligada_no_pdv', ?)").bind(agora())]);
    return c.json({ ok: true });
  });

// ---------- App do dono ----------
/** O conteúdo já está em JSON no banco: sai como está, sem gastar processamento. */
const cru = (linhas: { chave: string; json: string; recebido_em: string }[]) => `{${linhas.map((l) => `${JSON.stringify(l.chave)}:{"em":"${l.recebido_em}","dados":${l.json}}`).join(',')}}`;
const lerPdv = (c: C) => c.env.DB.prepare('SELECT nome, criado_em, ultimo_envio FROM loja_pdv LIMIT 1').first<{ nome: string; criado_em: string; ultimo_envio: string | null }>();

/** Sem PDV ninguém mais atualiza essas ordens: as abertas são canceladas e as outras ficam só no histórico. */
const soltarOrdens = (db: D1Database, t: string) => [
  db.prepare("UPDATE ordens SET status = 'cancelada', atualizado_em = ?, revisao = revisao + 1 WHERE loja_os IS NOT NULL AND status NOT IN ('concluida','cancelada')").bind(t),
  db.prepare('UPDATE ordens SET loja_os = NULL WHERE loja_os IS NOT NULL'),
];
export const loja = new Hono<Ctx>()
  /** Técnico na rua pede uma OS nova: a loja recebe como orçamento. */
  .post('/campo/pedidos', async (c) => {
    const d = await corpo(c, z.object({ id, dados: pedidoNova })), u = c.get('usuario'), db = c.env.DB;
    if (!(await lerPdv(c))) throw new Falha(409, 'O PDV da loja não está ligado.');
    await db.prepare("INSERT INTO loja_pedidos (id, tipo, json, usuario_id, criado_em) VALUES (?,'os.nova',?,?,?) ON CONFLICT(id) DO NOTHING").bind(d.id, JSON.stringify({ ...d.dados, tecnico: u.nome }), u.id, agora()).run();
    return c.json({ ok: true }, 201);
  })
  .get('/campo/pedidos', async (c) => {
    const { results } = await c.env.DB.prepare("SELECT id, json, criado_em, respondido_em, aceito, resposta FROM loja_pedidos WHERE usuario_id = ? AND tipo = 'os.nova' AND criado_em > ? ORDER BY criado_em DESC LIMIT 10").bind(c.get('usuario').id, new Date(Date.now() - 7 * 864e5).toISOString()).all<any>();
    return c.json(results.map(({ json, ...p }) => ({ ...p, dados: JSON.parse(json) })));
  })
  .get('/loja', veDinheiro, async (c) => c.json({ pdv: await lerPdv(c) }))
  .get('/loja/dados', veDinheiro, async (c) => {
    const chaves = (c.req.query('chaves') ?? '').split(',');
    if (chaves.length > 14 || !chaves.every((k) => CHAVE.test(k))) throw new Falha(400, 'Consulta inválida.');
    const { results } = await c.env.DB.prepare('SELECT chave, json, recebido_em FROM loja_copia WHERE chave IN (SELECT value FROM json_each(?))').bind(JSON.stringify(chaves)).all<any>();
    return c.body(`{"pdv":${JSON.stringify(await lerPdv(c))},"copia":${cru(results)}}`, 200, { 'content-type': 'application/json' });
  })
  .get('/loja/estoque', veDinheiro, async (c) => {
    const { results } = await c.env.DB.prepare("SELECT chave, json, recebido_em FROM loja_copia WHERE chave >= 'estoque:' AND chave < 'estoque;' AND CAST(substr(chave, 9) AS INTEGER) < (SELECT json ->> 'paginas' FROM loja_copia WHERE chave = 'estoque:0')").all<any>();
    return c.body(`{"pdv":${JSON.stringify(await lerPdv(c))},"copia":${cru(results)}}`, 200, { 'content-type': 'application/json' });
  })
  .get('/loja/pedidos', veDinheiro, async (c) => {
    const { results } = await c.env.DB.prepare("SELECT id, tipo, json, criado_em, respondido_em, aceito, resposta FROM loja_pedidos WHERE criado_em > ? AND tipo <> 'os.nova' ORDER BY criado_em DESC, rowid DESC LIMIT 50").bind(new Date(Date.now() - 7 * 864e5).toISOString()).all<any>();
    return c.json(results.map(({ json, ...p }) => ({ ...p, dados: JSON.parse(json) })));
  })
  .post('/loja/pedidos', veDinheiro, async (c) => {
    const d = await corpo(c, z.discriminatedUnion('tipo', [z.object({ id, tipo: z.literal('os.agendar'), dados: pedidoAgendar }), z.object({ id, tipo: z.literal('os.desconto'), dados: pedidoDesconto }), z.object({ id, tipo: z.literal('os.autorizar'), dados: pedidoAutorizar }), z.object({ id, tipo: z.literal('aprovacao'), dados: pedidoAprovacao })])), db = c.env.DB;
    if (d.tipo !== 'os.agendar' && !c.get('usuario').aprova) throw new Falha(403, 'Seu acesso não inclui aprovar pela loja.');
    if (!(await lerPdv(c))) throw new Falha(409, 'O PDV da loja não está ligado.');
    await db.batch([
      db.prepare('INSERT INTO loja_pedidos (id, tipo, json, usuario_id, criado_em) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(d.id, d.tipo, JSON.stringify(d.dados), c.get('usuario').id, agora()),
      db.prepare('DELETE FROM loja_pedidos WHERE criado_em < ?').bind(new Date(Date.now() - 60 * 864e5).toISOString()),
    ]);
    return c.json({ ok: true }, 201);
  })
  .post('/loja/codigo', veDinheiro, async (c) => {
    const codigo = novoCodigo(), exp = new Date(Date.now() + 15 * 60e3).toISOString(), db = c.env.DB;
    await db.batch([db.prepare('DELETE FROM loja_codigos'), db.prepare('INSERT INTO loja_codigos (codigo_hash, criado_por, expira_em) VALUES (?,?,?)').bind(await sha256(codigo), c.get('usuario').id, exp), auditar(c, 'loja.codigo', null)]);
    return c.json({ codigo: `${codigo.slice(0, 4)}-${codigo.slice(4)}`, endereco: new URL(c.req.url).origin, expira_em: exp }, 201);
  })
  .delete('/loja', veDinheiro, async (c) => {
    await c.env.DB.batch([c.env.DB.prepare('DELETE FROM loja_pdv'), c.env.DB.prepare('DELETE FROM loja_copia'), c.env.DB.prepare('DELETE FROM loja_codigos'), c.env.DB.prepare('DELETE FROM loja_pedidos'), ...soltarOrdens(c.env.DB, agora()), auditar(c, 'loja.desligada', null)]);
    return c.json({ ok: true });
  })
  .get('/avisos', soAdmin, async (c) => {
    const u = c.get('usuario'), desde = c.req.query('recentes') ? new Date(Date.now() - 15 * 60e3).toISOString() : '';
    const { results } = await c.env.DB.prepare('SELECT id, titulo, texto, rota, em FROM avisos WHERE em > ? AND (dinheiro = 0 OR ?) ORDER BY em DESC LIMIT ?').bind(desde, u.ve_dinheiro && !u.suporte ? 1 : 0, desde ? 3 : 30).all();
    return c.json(results);
  })
  .get('/avisos/aparelho', soAdmin, async (c) => c.json({ chave: await chavePublica(c.env) }))
  .post('/avisos/aparelho', soAdmin, async (c) => {
    if (c.get('usuario').suporte) throw new Falha(403, 'O acesso de suporte não recebe avisos.');
    const { endpoint } = await corpo(c, z.object({ endpoint: z.string().max(1000).refine(enderecoValido, 'Este navegador não é compatível com avisos.') }));
    await c.env.DB.prepare('INSERT INTO avisos_aparelhos (endpoint, usuario_id, criado_em, aparelho_id) VALUES (?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET usuario_id = excluded.usuario_id, aparelho_id = excluded.aparelho_id').bind(endpoint, c.get('usuario').id, agora(), c.get('usuario').aparelho_id ?? null).run();
    return c.json({ ok: true });
  })
  .delete('/avisos/aparelho', soAdmin, async (c) => {
    const { endpoint } = await corpo(c, z.object({ endpoint: z.string().max(1000) }));
    await c.env.DB.prepare('DELETE FROM avisos_aparelhos WHERE endpoint = ? AND usuario_id = ?').bind(endpoint, c.get('usuario').id).run();
    return c.json({ ok: true });
  });
