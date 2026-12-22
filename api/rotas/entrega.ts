import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { z } from 'zod';
import { agora, auditar, corpo, Falha, id, opcional, semAcento, soAdmin, type Ctx } from '../base.ts';
import { avancarBackup, gravarEstado, lerEstado, listarBackups, type EstadoBackup } from '../backup.ts';
import { CHAVE_CENTRAL, enviarSinal, sinal, versaoAtual, type LigacaoCentral } from '../central.ts';
import { aleatorio, sha256 } from '../seguranca.ts';
import { COOKIE } from './acesso.ts';

const periodo = z.object({ de: z.iso.datetime(), ate: z.iso.datetime() }).refine((p) => p.de < p.ate && Date.parse(p.ate) - Date.parse(p.de) <= 370 * 864e5);
const lerPeriodo = (q: Record<string, string | undefined>) => { const r = periodo.safeParse(q); if (!r.success) throw new Falha(400, 'Escolha um período de até um ano.'); return [new Date(r.data.de).toISOString(), new Date(r.data.ate).toISOString()] as const; };
const EMAIL_SUPORTE = 'suporte@artisys.invalid';
/** O acesso de suporte não pode se tornar permanente nem levar dados embora. */
const semSuporte = async (c: any, next: () => Promise<void>) => { if (c.get('usuario').suporte) throw new Falha(403, 'O acesso de suporte não pode fazer isso.'); await next(); };

const linhaCliente = z.object({ id, nome: z.string().trim().min(2).max(120), telefone: opcional(30), documento: opcional(30), email: z.union([z.literal(''), z.email()]).nullish().transform((v) => v?.toLowerCase() || null), observacao: opcional(1000), endereco: opcional(200), cidade: opcional(80), referencia: opcional(200), localId: id });

/** Igual à expressão do índice idx_clientes_documento. */
const DOC_LIMPO = "replace(replace(replace(replace(replace(c.documento, ' ', ''), '-', ''), '.', ''), '/', ''), '+', '')";

export const entrega = new Hono<Ctx>()
  .get('/relatorio', soAdmin, async (c) => {
    const [de, ate] = lerPeriodo(c.req.query()), db = c.env.DB, fim = "o.status = 'concluida' AND o.concluida_em >= ?1 AND o.concluida_em < ?2";
    const minutos = 'AVG(CASE WHEN o.iniciada_em IS NOT NULL AND o.concluida_em > o.iniciada_em THEN (julianday(o.concluida_em) - julianday(o.iniciada_em)) * 1440 END)';
    const atraso = 'SUM(CASE WHEN o.inicio_previsto IS NOT NULL AND o.iniciada_em IS NOT NULL AND julianday(o.iniciada_em) - julianday(o.inicio_previsto) > 15.0 / 1440 THEN 1 ELSE 0 END)';
    // Sem estatísticas, o banco prefere o índice de situação e lê todas as concluídas da história: aqui o índice é escolhido na mão.
    const [g, r, t, d] = await db.batch<any>([
      db.prepare(`SELECT (SELECT COUNT(*) FROM ordens o WHERE o.criado_em >= ?1 AND o.criado_em < ?2) criadas, (SELECT COUNT(DISTINCT h.ordem_id) FROM ordem_eventos h INDEXED BY idx_eventos_cancelada JOIN ordens o ON o.id = h.ordem_id WHERE h.para = 'cancelada' AND h.em >= ?1 AND h.em < ?2 AND o.status = 'cancelada') canceladas,
        COUNT(*) concluidas, ${minutos} minutos, ${atraso} atrasadas, SUM(CASE WHEN o.inicio_previsto IS NOT NULL AND o.iniciada_em IS NOT NULL THEN 1 ELSE 0 END) comAgenda FROM ordens o INDEXED BY idx_ordens_concluida WHERE ${fim}`).bind(de, ate),
      db.prepare(`SELECT COALESCE(t.nome, e.nome, 'Sem responsável') nome, COUNT(*) concluidas, ${minutos} minutos, ${atraso} atrasadas FROM ordens o INDEXED BY idx_ordens_concluida LEFT JOIN usuarios t ON t.id = o.tecnico_id LEFT JOIN equipes e ON e.id = o.equipe_id WHERE ${fim} GROUP BY o.tecnico_id, o.equipe_id ORDER BY concluidas DESC, nome`).bind(de, ate),
      db.prepare(`SELECT o.tipo, COUNT(*) concluidas, ${minutos} minutos FROM ordens o INDEXED BY idx_ordens_concluida WHERE ${fim} GROUP BY o.tipo ORDER BY concluidas DESC`).bind(de, ate),
      db.prepare(`SELECT c.nome, COUNT(*) concluidas FROM ordens o INDEXED BY idx_ordens_concluida JOIN clientes c ON c.id = o.cliente_id WHERE ${fim} GROUP BY o.cliente_id ORDER BY concluidas DESC, c.nome LIMIT 10`).bind(de, ate),
    ]);
    return c.json({ geral: g!.results[0], porResponsavel: r!.results, porTipo: t!.results, porCliente: d!.results });
  })
  // Páginas pequenas em JSON: a planilha é montada no navegador e não pesa no Worker.
  .get('/exportar/ordens', soAdmin, semSuporte, async (c) => {
    const [de, ate] = lerPeriodo(c.req.query()), [desde, num] = (c.req.query('depois') ?? '').split('|'), depois = desde && !Number.isNaN(Date.parse(desde)) ? desde : '';
    const r = await c.env.DB.prepare(`SELECT o.numero, o.tipo, o.prioridade, o.status, o.descricao, o.dados, o.checklist, o.criado_em, o.inicio_previsto, o.fim_previsto, o.iniciada_em, o.concluida_em, c.nome cliente, c.telefone, l.endereco, l.cidade, COALESCE(t.nome, e.nome) responsavel
      FROM ordens o JOIN clientes c ON c.id = o.cliente_id LEFT JOIN locais l ON l.id = o.local_id LEFT JOIN usuarios t ON t.id = o.tecnico_id LEFT JOIN equipes e ON e.id = o.equipe_id
      WHERE o.criado_em >= ?1 AND o.criado_em < ?2 AND NOT (o.criado_em = ?1 AND o.numero <= ?3) ORDER BY o.criado_em, o.numero LIMIT 500`).bind(depois > de ? depois : de, ate, Number(num) || 0).all<any>();
    if (!depois) await auditar(c, 'exportar.ordens', null).run();
    return c.json({ itens: r.results.map((o) => ({ ...o, dados: JSON.parse(o.dados), checklist: JSON.parse(o.checklist) })), proximo: r.results.length === 500 ? `${r.results.at(-1).criado_em}|${r.results.at(-1).numero}` : null });
  })
  .get('/exportar/clientes', soAdmin, semSuporte, async (c) => {
    const depois = Number(c.req.query('depois')) || 0;
    const r = await c.env.DB.prepare(`SELECT c.rowid r, c.nome, c.telefone, c.documento, c.email, c.observacao, c.ativo, l.apelido, l.endereco, l.cidade, l.referencia FROM (SELECT rowid, * FROM clientes WHERE rowid > ? ORDER BY rowid LIMIT 500) c LEFT JOIN locais l ON l.cliente_id = c.id AND l.ativo = 1 ORDER BY c.rowid`).bind(depois).all<any>();
    if (!depois) await auditar(c, 'exportar.clientes', null).run();
    return c.json({ itens: r.results, proximo: new Set(r.results.map((x) => x.r)).size === 500 ? r.results.at(-1).r : null });
  })
  .post('/importar/clientes', soAdmin, async (c) => {
    const { itens } = await corpo(c, z.object({ itens: z.array(linhaCliente).min(1).max(200) })), db = c.env.DB, t = agora();
    const so = (s: string | null) => s?.replace(/\D/g, '') || null;
    const pront = itens.map((x) => ({ ...x, tel: so(x.telefone), doc: so(x.documento), busca: semAcento([x.nome, x.documento, x.telefone, so(x.telefone), x.email].filter(Boolean).join(' ')) }));
    const j = JSON.stringify(pront);
    // Repetido: mesmo CPF/CNPJ, ou mesmo nome com o mesmo telefone. As duas buscas usam índice e resolvem o lote de uma vez.
    const { results } = await db.prepare(`SELECT j.value ->> 'id' id FROM json_each(?1) j JOIN clientes c ON ${DOC_LIMPO} = j.value ->> 'doc' WHERE j.value ->> 'doc' IS NOT NULL AND c.id <> j.value ->> 'id'
      UNION SELECT j.value ->> 'id' FROM json_each(?1) j JOIN clientes c ON lower(c.nome) = lower(j.value ->> 'nome') WHERE c.id <> j.value ->> 'id'
        AND replace(replace(replace(replace(replace(COALESCE(c.telefone, ''), ' ', ''), '-', ''), '(', ''), ')', ''), '+', '') = COALESCE(j.value ->> 'tel', '')`).bind(j).all<{ id: string }>();
    const repetidos = new Set(results.map((x) => x.id)), novos = pront.filter((x) => !repetidos.has(x.id)), n = JSON.stringify(novos);
    if (novos.length) await db.batch([
      db.prepare(`INSERT INTO clientes (id, nome, busca, documento, telefone, email, observacao, criado_em) SELECT value ->> 'id', value ->> 'nome', value ->> 'busca', value ->> 'documento', value ->> 'telefone', value ->> 'email', value ->> 'observacao', ? FROM json_each(?) WHERE true ON CONFLICT(id) DO NOTHING`).bind(t, n),
      db.prepare(`INSERT INTO locais (id, cliente_id, apelido, endereco, cidade, referencia) SELECT value ->> 'localId', value ->> 'id', 'Principal', value ->> 'endereco', value ->> 'cidade', value ->> 'referencia' FROM json_each(?) WHERE value ->> 'endereco' IS NOT NULL ON CONFLICT(id) DO NOTHING`).bind(n),
      auditar(c, 'clientes.importados', String(novos.length)),
    ]);
    return c.json({ importados: novos.length, repetidos: [...repetidos] });
  })
  .get('/backup', soAdmin, async (c) => c.json({ ativo: !!c.env.FOTOS, andamento: await lerEstado<EstadoBackup>(c.env.DB, 'backup').then((e) => (e && !e.pronto ? { dia: e.dia, partes: e.partes.length } : null)), lista: await listarBackups(c.env) }))
  .post('/backup', soAdmin, async (c) => {
    if (!c.env.FOTOS) throw new Falha(409, 'O backup precisa do armazenamento de arquivos (R2), que não está ativo neste sistema.');
    const { continuar } = await corpo(c, z.object({ continuar: z.boolean().default(false) }));
    const e = await avancarBackup(c.env, continuar ? null : agora().slice(0, 19).replace(/:/g, '-'), 10);
    if (!continuar) await auditar(c, 'backup.manual', e?.dia ?? null).run();
    return c.json({ pronto: !!e?.pronto, dia: e?.dia, partes: e?.partes.length ?? 0 });
  })
  .get('/backup/:dia/:parte', soAdmin, semSuporte, async (c) => {
    const { dia, parte } = c.req.param();
    if (!/^\d{4}-\d{2}-\d{2}(T[\d-]{8})?$/.test(dia) || !/^(indice|\d{4}-[a-z_]+)\.json$/.test(parte)) throw new Falha(400, 'Backup inválido.');
    const o = await c.env.FOTOS?.get(`backups/${dia}/${parte}`); if (!o) throw new Falha(404, 'Backup não encontrado.');
    if (parte === 'indice.json') await auditar(c, 'backup.baixado', dia).run();
    return new Response(o.body, { headers: { 'content-type': 'application/json' } });
  })
  .get('/suporte', soAdmin, async (c) => {
    const r = await c.env.DB.prepare('SELECT s.id, s.criado_em, s.expira_em, s.usado_em, s.encerrado_em, u.nome quem FROM suporte s JOIN usuarios u ON u.id = s.criado_por ORDER BY s.criado_em DESC LIMIT 10').all();
    return c.json(r.results);
  })
  .post('/suporte', soAdmin, semSuporte, async (c) => {
    const { horas } = await corpo(c, z.object({ horas: z.union([z.literal(1), z.literal(24), z.literal(72)]) })), token = aleatorio(24), alvo = crypto.randomUUID(), t = agora(), db = c.env.DB, exp = new Date(Date.now() + horas * 3600e3).toISOString();
    await db.batch([
      db.prepare('UPDATE suporte SET encerrado_em = ? WHERE encerrado_em IS NULL').bind(t), db.prepare('DELETE FROM sessoes WHERE suporte_id IS NOT NULL'),
      db.prepare('INSERT INTO suporte (id, token_hash, criado_por, criado_em, expira_em) VALUES (?,?,?,?,?)').bind(alvo, await sha256(token), c.get('usuario').id, t, exp), auditar(c, 'suporte.autorizado', alvo),
    ]);
    // O código vai depois de "#": não passa por servidor nem fica em registro de acesso.
    return c.json({ link: `${new URL(c.req.url).origin}/suporte#${token}`, expira_em: exp }, 201);
  })
  .delete('/suporte', soAdmin, async (c) => {
    const db = c.env.DB; await db.batch([db.prepare('UPDATE suporte SET encerrado_em = ? WHERE encerrado_em IS NULL').bind(agora()), auditar(c, 'suporte.encerrado', null), db.prepare('DELETE FROM sessoes WHERE suporte_id IS NOT NULL')]);
    return c.json({ ok: true });
  })
  .get('/central', soAdmin, async (c) => {
    const l = await lerEstado<LigacaoCentral>(c.env.DB, 'central');
    return c.json({ versao: versaoAtual, ligada: !!l, ligada_em: l?.ligada_em ?? null, ultimo_envio: l?.ultimo_envio ?? null, erro: l?.erro ?? null, enviado: await sinal(c.env, l?.url ?? new URL(c.req.url).origin) });
  })
  .put('/central', soAdmin, semSuporte, async (c) => {
    const { chave } = await corpo(c, z.object({ chave: z.string().trim().regex(CHAVE_CENTRAL, 'Confira a chave: ela começa com "campo_".') }));
    await gravarEstado(c.env.DB, 'central', { chave, url: new URL(c.req.url).origin, ligada_em: agora() } satisfies LigacaoCentral);
    await auditar(c, 'central.ligada', null).run();
    const l = await enviarSinal(c.env);
    if (l?.erro) { await c.env.DB.prepare("DELETE FROM manutencao WHERE chave = 'central'").run(); throw new Falha(400, l.erro, { campos: { chave: l.erro } }); }
    return c.json({ ok: true });
  })
  .delete('/central', soAdmin, semSuporte, async (c) => { await c.env.DB.batch([c.env.DB.prepare("DELETE FROM manutencao WHERE chave = 'central'"), auditar(c, 'central.desligada', null)]); return c.json({ ok: true }); });

/** Entrada do suporte: troca o link autorizado por uma sessão que morre junto com o prazo. */
export const entradaSuporte = new Hono<Ctx>().post('/suporte/entrar', async (c) => {
  const { token } = await corpo(c, z.object({ token: z.string().regex(/^[0-9a-f]{48}$/, 'Link inválido.') })), db = c.env.DB, t = agora();
  const s = await db.prepare('SELECT id, expira_em FROM suporte WHERE token_hash = ? AND encerrado_em IS NULL AND expira_em > ?').bind(await sha256(token), t).first<{ id: string; expira_em: string }>();
  if (!s) throw new Falha(403, 'Este acesso de suporte venceu ou foi encerrado. Peça outro ao administrador.');
  const sessao = aleatorio();
  await db.batch([
    db.prepare(`INSERT INTO usuarios (id, nome, email, perfil, senha_sal, senha_hash, criado_em) VALUES (?, 'Suporte ArtiSys', ?, 'admin', ?, 'sem-senha', ?) ON CONFLICT(email) DO UPDATE SET ativo = 1`).bind(crypto.randomUUID(), EMAIL_SUPORTE, aleatorio(16), t),
    db.prepare('INSERT INTO sessoes (id_hash, usuario_id, expira_em, suporte_id) SELECT ?, id, ?, ? FROM usuarios WHERE email = ?').bind(await sha256(sessao), s.expira_em, s.id, EMAIL_SUPORTE),
    db.prepare('UPDATE suporte SET usado_em = COALESCE(usado_em, ?) WHERE id = ?').bind(t, s.id),
    db.prepare("INSERT INTO auditoria (usuario_id, acao, alvo, em) SELECT id, 'suporte.entrou', ?, ? FROM usuarios WHERE email = ?").bind(s.id, t, EMAIL_SUPORTE),
  ]);
  setCookie(c, COOKIE, sessao, { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', expires: new Date(s.expira_em) });
  return c.json({ ok: true });
});
