import { Hono } from 'hono';
import { z } from 'zod';
import { STATUS, type Config, type Status } from '../../core/config.ts';
import { encerrada, proximosStatus, statusPelaAgenda, validarDados, type Dados } from '../../core/ordens.ts';
import { ABERTAS, ESPERANDO, agora, auditar, corpo, curinga, Falha, fatiar, id, lerConfig, opcional, semAcento, tamanhoPagina, soAdmin, type C, type Ctx, type Usuario } from '../base.ts';

const instante = z.iso.datetime({ message: 'Data inválida' }).transform((v) => new Date(v).toISOString());
const ordem = z.object({
  cliente_id: id, local_id: id.nullish().transform((v) => v ?? null),
  tipo: z.string().max(40), prioridade: z.enum(['normal', 'alta', 'urgente']).default('normal'),
  descricao: opcional(2000), dados: z.record(z.string(), z.unknown()).default({}),
  tecnico_id: id.nullish().transform((v) => v ?? null), equipe_id: id.nullish().transform((v) => v ?? null),
  inicio_previsto: instante.nullish().transform((v) => v ?? null), fim_previsto: instante.nullish().transform((v) => v ?? null),
  /** A pessoa viu o aviso de conflito e quis salvar mesmo assim. */
  aceitar_conflito: z.boolean().default(false),
}).superRefine((d, x) => {
  const erro = (campo: string, message: string) => x.addIssue({ code: 'custom', path: [campo], message });
  if (d.tecnico_id && d.equipe_id) erro('responsavel', 'Escolha uma pessoa ou uma equipe.');
  if (!!d.inicio_previsto !== !!d.fim_previsto) erro('inicio_previsto', 'Informe o início e o fim.');
  if (d.inicio_previsto && d.fim_previsto) {
    if (d.fim_previsto <= d.inicio_previsto) erro('fim_previsto', 'O fim precisa ser depois do início.');
    else if (Date.parse(d.fim_previsto) - Date.parse(d.inicio_previsto) > 31 * 864e5) erro('fim_previsto', 'O período passa de 31 dias.');
  }
});
type Entrada = z.infer<typeof ordem>;
export type Linha = Record<string, any> & { id: string; status: Status; revisao: number; dados: string; checklist: string; tipo: string };

export const SELECAO = `SELECT o.*, c.nome cliente, c.telefone cliente_telefone, l.apelido local, l.endereco, l.cidade, l.referencia, t.nome tecnico, e.nome equipe
  FROM ordens o JOIN clientes c ON c.id = o.cliente_id LEFT JOIN locais l ON l.id = o.local_id
  LEFT JOIN usuarios t ON t.id = o.tecnico_id LEFT JOIN equipes e ON e.id = o.equipe_id`;
const RESUMO = `SELECT o.id, o.numero, o.loja_numero, o.loja_os, o.tipo, o.prioridade, o.status, o.inicio_previsto, o.fim_previsto, o.tecnico_id, o.equipe_id, o.revisao,
  c.nome cliente, l.endereco, l.cidade, t.nome tecnico, e.nome equipe
  FROM ordens o JOIN clientes c ON c.id = o.cliente_id LEFT JOIN locais l ON l.id = o.local_id
  LEFT JOIN usuarios t ON t.id = o.tecnico_id LEFT JOIN equipes e ON e.id = o.equipe_id`;

/** O técnico enxerga só o que é dele ou da equipe dele. */
const alcance = (u: Usuario): [string, unknown[]] => u.perfil === 'admin' ? ['1=1', []] : ['(o.tecnico_id = ? OR (o.equipe_id IS NOT NULL AND o.equipe_id = ?))', [u.id, u.equipe_id]];

export async function buscar(c: C, alvo: string): Promise<Linha> {
  const [onde, args] = alcance(c.get('usuario'));
  const o = await c.env.DB.prepare(`${SELECAO} WHERE o.id = ? AND ${onde}`).bind(alvo, ...args).first<Linha>();
  if (!o) throw new Falha(404, 'Ordem não encontrada.');
  return o;
}

/** Dados da loja como o app usa. */
export const abrirLoja = (o: Linha, recebimentos: unknown[]) => ({ loja: o.loja ? JSON.parse(o.loja) : null, loja_uso: o.loja_uso ? JSON.parse(o.loja_uso) : null, recebimentos });

export async function detalhe(c: C, alvo: string) {
  const o = await buscar(c, alvo);
  const [h, a, rec] = await c.env.DB.batch<any>([
    c.env.DB.prepare('SELECT h.tipo, h.de, h.para, h.observacao, h.em, h.recebido_em, u.nome quem FROM ordem_eventos h JOIN usuarios u ON u.id = h.usuario_id WHERE h.ordem_id = ? ORDER BY h.id DESC LIMIT 100').bind(o.id),
    c.env.DB.prepare('SELECT id, tipo, momento, legenda, criado_em FROM anexos WHERE ordem_id = ? ORDER BY criado_em').bind(o.id),
    c.env.DB.prepare('SELECT id, valor, forma, em FROM loja_recebimentos WHERE ordem_id = ? ORDER BY em').bind(o.id),
  ]);
  const { busca: _b, loja_marca: _m, loja_seq: _s, loja_vista: _v, ...resto } = o;
  return { ...resto, ...abrirLoja(o, rec!.results), dados: JSON.parse(o.dados), checklist: JSON.parse(o.checklist), historico: h!.results, anexos: a!.results, proximos: proximosStatus(o.status, c.get('usuario').perfil).filter((s) => !o.loja_os || !SO_NA_LOJA(o.status, s)) };
}

async function conferirVinculos(c: C, d: Entrada, antes?: Linha) {
  const db = c.env.DB, nada = db.prepare('SELECT 1 ok');
  const [cli, loc, tec, eq] = await db.batch<any>([
    db.prepare('SELECT ativo FROM clientes WHERE id = ?').bind(d.cliente_id),
    d.local_id ? db.prepare('SELECT 1 FROM locais WHERE id = ? AND cliente_id = ?').bind(d.local_id, d.cliente_id) : nada,
    d.tecnico_id ? db.prepare('SELECT ativo FROM usuarios WHERE id = ?').bind(d.tecnico_id) : nada,
    d.equipe_id ? db.prepare('SELECT ativo FROM equipes WHERE id = ?').bind(d.equipe_id) : nada,
  ]);
  const campos: Record<string, string> = {};
  if (!cli!.results[0] || (!cli!.results[0].ativo && antes?.cliente_id !== d.cliente_id)) campos.cliente_id = 'Escolha um cliente ativo.';
  if (!loc!.results[0]) campos.local_id = 'Esse local não é desse cliente.';
  if ((d.tecnico_id && antes?.tecnico_id !== d.tecnico_id && !tec!.results[0]?.ativo) || (d.equipe_id && antes?.equipe_id !== d.equipe_id && !eq!.results[0]?.ativo)) campos.responsavel = 'Escolha alguém ativo.';
  if (Object.keys(campos).length) throw new Falha(400, 'Confira os campos destacados.', { campos });
}

/** Nenhuma ordem passa de 31 dias: começar antes disso não alcança a data. Evita ler o histórico inteiro. */
const piso = (de: string) => new Date(Date.parse(de) - 32 * 864e5).toISOString();
const LIMITE_AGENDA = 1000;

async function avisarConflito(c: C, d: Entrada, proprio: string) {
  if (d.aceitar_conflito || !d.inicio_previsto || !(d.tecnico_id || d.equipe_id)) return;
  const quem = d.tecnico_id
    ? ['(o.tecnico_id = ?1 OR o.equipe_id = (SELECT equipe_id FROM usuarios WHERE id = ?1))', d.tecnico_id]
    : ['(o.equipe_id = ?1 OR o.tecnico_id IN (SELECT id FROM usuarios WHERE equipe_id = ?1))', d.equipe_id];
  const r = await c.env.DB.prepare(`${RESUMO} WHERE ${quem[0]} AND o.id <> ?2 AND +o.status IN ${ABERTAS}
    AND o.inicio_previsto >= ?5 AND o.inicio_previsto < ?3 AND o.fim_previsto > ?4 ORDER BY o.inicio_previsto LIMIT 5`).bind(quem[1], proprio, d.fim_previsto, d.inicio_previsto, piso(d.inicio_previsto)).all();
  if (r.results.length) throw new Falha(409, 'Esse horário já está ocupado.', { codigo: 'CONFLITO', conflitos: r.results });
}

function conferirTipoEDados(config: Config, d: Entrada, momento: 'criar' | 'concluir', antes?: Linha) {
  const tipo = config.tiposServico.find((t) => t.chave === d.tipo);
  if (!tipo || (!tipo.ativo && antes?.tipo !== d.tipo)) throw new Falha(400, 'Escolha o tipo de serviço.', { campos: { tipo: 'Escolha o tipo de serviço.' } });
  const anteriores: Dados = antes ? JSON.parse(antes.dados) : {};
  const v = validarDados(config, d.tipo, d.dados, momento, anteriores);
  if (Object.keys(v.erros).length) throw new Falha(400, 'Confira os campos destacados.', { campos: Object.fromEntries(Object.entries(v.erros).map(([k, e]) => [`dados.${k}`, e])) });
  // Guarda respostas de campos que hoje estão inativos ou são de outro tipo de serviço.
  const visiveis = new Set(config.campos.filter((x) => x.ativo && (!x.tipos.length || x.tipos.includes(d.tipo))).map((x) => x.chave));
  const ocultos = Object.fromEntries(Object.entries(anteriores).filter(([k]) => !visiveis.has(k)));
  return JSON.stringify({ ...ocultos, ...v.dados });
}

const evento = (c: C, ordemId: string, tipo: string, de: string | null, para: string | null, obs: string | null = null) =>
  c.env.DB.prepare('INSERT INTO ordem_eventos (ordem_id, usuario_id, tipo, de, para, observacao, em) VALUES (?,?,?,?,?,?,?)').bind(ordemId, c.get('usuario').id, tipo, de, para, obs, agora());
/** Só grava o evento se a alteração logo antes, no mesmo lote, valeu. changes() não depende de relógio: duas gravações no mesmo milissegundo não se confundem. */
const eventoSe = (c: C, ordemId: string, em: string, tipo: string, de: string | null, para: string | null, obs: string | null = null) =>
  c.env.DB.prepare('INSERT INTO ordem_eventos (ordem_id, usuario_id, tipo, de, para, observacao, em) SELECT ?,?,?,?,?,?,? WHERE changes() = 1').bind(ordemId, c.get('usuario').id, tipo, de, para, obs, em);

const textoBusca = async (c: C, d: Entrada) => {
  const r = await c.env.DB.prepare('SELECT c.nome, (SELECT endereco FROM locais WHERE id = ?) endereco FROM clientes c WHERE c.id = ?').bind(d.local_id, d.cliente_id).first<any>();
  return semAcento([r?.nome, r?.endereco, d.descricao].filter(Boolean).join(' '));
};
/** Cliente, agenda, cancelamento e reabertura de uma OS da loja são decididos no PDV. */
const SO_NA_LOJA = (de: Status, para: Status) => para === 'cancelada' || encerrada(de);
const DA_LOJA = 'Esta OS é da loja. Faça essa mudança no PDV; para agendar, use a tela Loja.';
const MUDOU = 'Outra pessoa alterou esta ordem agora há pouco. Abra de novo para ver a versão atual.';

export const ordens = new Hono<Ctx>()
  .get('/ordens', async (c) => {
    const n = tamanhoPagina(c), [onde0, args] = alcance(c.get('usuario')), onde = [onde0], q = c.req.query('busca')?.trim(), s = c.req.query('status'), antes = Number(c.req.query('depois')) || 0;
    if (s === 'abertas' || s === 'atrasadas') { onde.push(`o.status IN ${s === 'atrasadas' ? ESPERANDO : ABERTAS}`); if (s === 'atrasadas') { onde.push('o.fim_previsto < ?'); args.push(agora()); } }
    else if ((STATUS as readonly string[]).includes(s ?? '')) { onde.push('o.status = ?'); args.push(s!); }
    let de = '', ordem = 'o.numero';
    if (q) {
      const num = /^#?\d{1,9}$/.test(q) ? Number(q.replace('#', '')) : null, texto = semAcento(q);
      if (num !== null) { onde.push('(o.numero = ? OR o.loja_numero = ?)'); args.push(num, num); }
      // O índice de busca trabalha com pedaços de 3 letras; abaixo disso, procura direto.
      else if ([...texto].length >= 3) { de = 'JOIN ordens_busca b ON b.rowid = o.numero'; onde.push('b.busca MATCH ?'); args.push(`"${texto.replace(/"/g, '""')}"`); ordem = 'b.rowid'; }
      else { onde.push("o.busca LIKE ? ESCAPE '\\'"); args.push(curinga(q)); }
    }
    // Poucas ordens em aberto no meio de muitas encerradas: parte da situação, não do número.
    if (!de && (s === 'abertas' || s === 'atrasadas')) ordem = '+o.numero';
    const cl = c.req.query('cliente'); if (cl) { onde.push('o.cliente_id = ?'); args.push(cl); }
    if (antes) { onde.push('o.numero < ?'); args.push(antes); }
    const r = await c.env.DB.prepare(`${de ? RESUMO.replace('FROM ordens o', `FROM ordens o ${de}`) : RESUMO} WHERE ${onde.join(' AND ')} ORDER BY ${ordem} DESC LIMIT ?`).bind(...args, n + 1).all<any>();
    return c.json(fatiar(r.results, n, (o) => String(o.numero)));
  })
  .get('/agenda', async (c) => {
    const r = z.object({ de: instante, ate: instante }).safeParse(c.req.query());
    if (!r.success || Date.parse(r.data.ate) - Date.parse(r.data.de) > 45 * 864e5 || r.data.ate <= r.data.de) throw new Falha(400, 'Período inválido.');
    const [onde, args] = alcance(c.get('usuario'));
    const [marcadas, semData] = await c.env.DB.batch<any>([
      c.env.DB.prepare(`${RESUMO} WHERE ${onde} AND o.inicio_previsto >= ? AND o.inicio_previsto < ? AND o.fim_previsto > ? AND o.status <> 'cancelada' ORDER BY o.inicio_previsto LIMIT ${LIMITE_AGENDA + 1}`).bind(...args, piso(r.data.de), r.data.ate, r.data.de),
      c.env.DB.prepare(`${RESUMO} WHERE ${onde} AND +o.inicio_previsto IS NULL AND o.status IN ${ABERTAS} ORDER BY CASE o.prioridade WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END, o.numero LIMIT 51`).bind(...args),
    ]);
    // Passou do limite: avisa em vez de esconder.
    return c.json({ marcadas: marcadas!.results.slice(0, LIMITE_AGENDA), cortada: marcadas!.results.length > LIMITE_AGENDA, semData: semData!.results.slice(0, 50), maisSemData: semData!.results.length > 50 });
  })
  .get('/resumo', async (c) => {
    const [onde, args] = alcance(c.get('usuario'));
    const r = await c.env.DB.prepare(`SELECT o.status, COUNT(*) n, SUM(CASE WHEN o.fim_previsto < ? AND o.status <> 'em_atendimento' THEN 1 ELSE 0 END) atrasadas FROM ordens o
      WHERE ${onde} AND o.status IN ${ABERTAS} GROUP BY o.status`).bind(agora(), ...args).all<any>();
    return c.json({ porStatus: Object.fromEntries(r.results.map((x) => [x.status, x.n])), atrasadas: r.results.reduce((s, x) => s + x.atrasadas, 0) });
  })
  .get('/responsaveis', soAdmin, async (c) => {
    const [p, e] = await c.env.DB.batch<any>([
      c.env.DB.prepare('SELECT id, nome, perfil, equipe_id FROM usuarios WHERE ativo = 1 AND senha_hash <> \'sem-senha\' ORDER BY nome'),
      c.env.DB.prepare('SELECT id, nome FROM equipes WHERE ativo = 1 ORDER BY nome'),
    ]);
    return c.json({ pessoas: p!.results, equipes: e!.results });
  })
  .get('/ordens/:id', async (c) => {
    return c.json(await detalhe(c, c.req.param('id')));
  })
  .post('/ordens', soAdmin, async (c) => {
    const d = await corpo(c, ordem.and(z.object({ id })));
    const repetida = await c.env.DB.prepare('SELECT numero FROM ordens WHERE id = ?').bind(d.id).first<{ numero: number }>();
    if (repetida) return c.json({ id: d.id, numero: repetida.numero });
    const { config } = await lerConfig(c.env.DB);
    const dados = conferirTipoEDados(config, d, 'criar');
    await conferirVinculos(c, d);
    await avisarConflito(c, d, d.id);
    const t = agora(), status = statusPelaAgenda('aberta', !!d.inicio_previsto);
    await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO ordens (id, numero, cliente_id, local_id, tipo, prioridade, status, descricao, dados, busca, tecnico_id, equipe_id, inicio_previsto, fim_previsto, criado_por, criado_em, atualizado_em)
        SELECT ?, COALESCE(MAX(numero), 0) + 1, ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM ordens`)
        .bind(d.id, d.cliente_id, d.local_id, d.tipo, d.prioridade, status, d.descricao, dados, await textoBusca(c, d), d.tecnico_id, d.equipe_id, d.inicio_previsto, d.fim_previsto, c.get('usuario').id, t, t),
      evento(c, d.id, 'criada', null, status),
      auditar(c, 'ordem.criada', d.id),
    ]);
    const n = await c.env.DB.prepare('SELECT numero FROM ordens WHERE id = ?').bind(d.id).first<{ numero: number }>();
    return c.json({ id: d.id, numero: n!.numero }, 201);
  })
  .put('/ordens/:id', soAdmin, async (c) => {
    const d = await corpo(c, ordem.and(z.object({ revisao: z.number().int() }))), o = await buscar(c, c.req.param('id')!);
    if (o.revisao !== d.revisao) throw new Falha(409, MUDOU, { codigo: 'REVISAO' });
    if (o.loja_os) throw new Falha(409, DA_LOJA, { codigo: 'DA_LOJA' });
    if (encerrada(o.status)) throw new Falha(409, 'Reabra a ordem antes de alterar.');
    const { config } = await lerConfig(c.env.DB);
    const dados = conferirTipoEDados(config, d, 'criar', o);
    await conferirVinculos(c, d, o);
    const mudouAgenda = o.inicio_previsto !== d.inicio_previsto || o.fim_previsto !== d.fim_previsto || o.tecnico_id !== d.tecnico_id || o.equipe_id !== d.equipe_id;
    if (mudouAgenda) await avisarConflito(c, d, o.id);
    const t = agora(), status = statusPelaAgenda(o.status, !!d.inicio_previsto);
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE ordens SET cliente_id=?, local_id=?, tipo=?, prioridade=?, status=?, descricao=?, dados=?, busca=?, tecnico_id=?, equipe_id=?, inicio_previsto=?, fim_previsto=?, atualizado_em=?, revisao=revisao+1 WHERE id=? AND revisao=?`)
        .bind(d.cliente_id, d.local_id, d.tipo, d.prioridade, status, d.descricao, dados, await textoBusca(c, d), d.tecnico_id, d.equipe_id, d.inicio_previsto, d.fim_previsto, t, o.id, d.revisao),
      eventoSe(c, o.id, t, mudouAgenda ? 'reagendada' : 'alterada', o.status, status),
    ]);
    if (!r!.meta.changes) throw new Falha(409, MUDOU, { codigo: 'REVISAO' });
    return c.json({ ok: true });
  })
  .post('/ordens/:id/status', soAdmin, async (c) => {
    const d = await corpo(c, z.object({ para: z.enum(STATUS), revisao: z.number().int(), observacao: opcional(500), dados: z.record(z.string(), z.unknown()).nullish() }));
    const u = c.get('usuario'), o = await buscar(c, c.req.param('id')!);
    if (o.revisao !== d.revisao) throw new Falha(409, MUDOU, { codigo: 'REVISAO' });
    if (!proximosStatus(o.status, u.perfil).includes(d.para)) throw new Falha(409, 'Essa mudança não é permitida agora.');
    if (o.loja_os && SO_NA_LOJA(o.status, d.para)) throw new Falha(409, DA_LOJA, { codigo: 'DA_LOJA' });
    let dados = o.dados;
    if (d.para === 'concluida' || d.dados) {
      const { config } = await lerConfig(c.env.DB);
      const juntos = { ...JSON.parse(o.dados), ...(d.dados ?? {}) };
      dados = conferirTipoEDados(config, { tipo: o.tipo, dados: juntos } as Entrada, d.para === 'concluida' ? 'concluir' : 'criar', o);
    }
    const para = d.para === 'aberta' ? statusPelaAgenda('aberta', !!o.inicio_previsto) : d.para, t = agora();
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare(`UPDATE ordens SET status=?1, dados=?2, iniciada_em = CASE WHEN ?1='em_atendimento' THEN COALESCE(iniciada_em, ?3) ELSE iniciada_em END,
        concluida_em = CASE WHEN ?1='concluida' THEN ?3 ELSE NULL END,
        check_out_em = CASE WHEN ?1='em_atendimento' THEN NULL ELSE check_out_em END, atualizado_em=?3, revisao=revisao+1 WHERE id=?4 AND revisao=?5`)
        .bind(para, dados, t, o.id, d.revisao),
      eventoSe(c, o.id, t, 'status', o.status, para, d.observacao),
    ]);
    if (!r!.meta.changes) throw new Falha(409, MUDOU, { codigo: 'REVISAO' });
    return c.json({ ok: true, status: para, revisao: d.revisao + 1 });
  });
