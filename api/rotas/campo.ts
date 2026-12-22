import { Hono } from 'hono';
import { z } from 'zod';
import type { Config } from '../../core/config.ts';
import { DESTINO, faltaParaConcluir, juntarDados, TIPOS_COMANDO, type Anexo } from '../../core/campo.ts';
import { encerrada, proximosStatus, validarDados, type Dados } from '../../core/ordens.ts';
import { agora, corpo, Falha, id, lerConfig, opcional, type Ctx } from '../base.ts';
import { buscar, detalhe, SELECAO, type Linha } from './ordens.ts';

const instante = z.iso.datetime().transform((v) => new Date(v).toISOString());
/** Relógio de celular errado não vira histórico errado: fora de um intervalo aceitável, vale a hora do servidor. */
const horaDoCelular = (em: string) => { const d = Date.parse(em), n = Date.now(); return d > n + 5 * 60e3 || d < n - 30 * 864e5 ? new Date(n).toISOString() : em; };
const valor = z.union([z.string().max(4000), z.number(), z.boolean(), z.array(z.string().max(60)).max(50), z.null()]);
const comando = z.object({
  id, tipo: z.enum(TIPOS_COMANDO), em: instante,
  gps: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), precisao: z.number().min(0).nullable() }).nullish(),
  dados: z.record(z.string(), valor).optional(), checklist: z.record(z.string(), z.boolean()).optional(), observacao: opcional(500),
});

const LIMITE_FOTO = 4_000_000;
function formato(b: Uint8Array) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
const chaveR2 = (ordem: string, anexo: string) => `ordens/${ordem}/${anexo}`;

function aplicar(config: Config, o: Linha, d: z.infer<typeof comando>, anexos: Anexo[], comFotos: boolean) {
  const para = DESTINO[d.tipo];
  if (para && !proximosStatus(o.status, 'tecnico').includes(para)) throw new Falha(409, `Esta ordem está como "${config.rotulos.status[o.status]}" e não aceita essa ação.`, { codigo: 'SITUACAO' });
  if (!para && encerrada(o.status)) throw new Falha(409, `Esta ordem está como "${config.rotulos.status[o.status]}" e não aceita mudanças.`, { codigo: 'SITUACAO' });
  const antes = JSON.parse(o.dados) as Dados, conhecidos = new Set(config.campos.map((c) => c.chave)), itens = new Set(config.checklist.map((c) => c.chave));
  const dados = juntarDados(antes, Object.fromEntries(Object.entries(d.dados ?? {}).filter(([k]) => conhecidos.has(k))));
  const checklist = { ...JSON.parse(o.checklist), ...Object.fromEntries(Object.entries(d.checklist ?? {}).filter(([k]) => itens.has(k))) };
  // Só confere o formato do que veio agora: respostas já gravadas não travam o atendimento.
  const { erros } = validarDados(config, o.tipo, dados, 'criar', antes);
  const campos: Record<string, string> = Object.fromEntries(Object.entries(erros).filter(([k]) => dados[k] !== undefined).map(([k, v]) => [`dados.${k}`, v]));
  if (d.tipo === 'check_out') Object.assign(campos, faltaParaConcluir(config, { tipo: o.tipo, dados, checklist, anexos }, comFotos));
  if (Object.keys(campos).length) throw new Falha(400, d.tipo === 'check_out' ? 'Falta preencher algo para concluir.' : 'Confira os campos destacados.', { campos });
  return { para: para ?? o.status, dados: JSON.stringify(dados), checklist: JSON.stringify(checklist) };
}

export const campo = new Hono<Ctx>()
  /** Tudo que o app precisa para trabalhar sem internet. Vale para técnico e para administrador que também atende. */
  .get('/campo', async (c) => {
    const u = c.get('usuario'), db = c.env.DB, meu = '(o.tecnico_id = ?1 OR (o.equipe_id IS NOT NULL AND o.equipe_id = ?2))';
    const filtro = `${meu} AND (o.status NOT IN ('concluida','cancelada') OR (o.status = 'concluida' AND o.concluida_em > ?3))`, args = [u.id, u.equipe_id, new Date(Date.now() - 3 * 864e5).toISOString()];
    const [os, an, { config, revisao }] = await Promise.all([
      db.prepare(`${SELECAO} WHERE ${filtro} ORDER BY o.inicio_previsto IS NULL, o.inicio_previsto, o.numero LIMIT 300`).bind(...args).all<Linha>(),
      db.prepare(`SELECT a.id, a.ordem_id, a.tipo, a.momento, a.legenda, a.criado_em FROM anexos a JOIN ordens o ON o.id = a.ordem_id WHERE ${filtro}`).bind(...args).all<any>(),
      lerConfig(db),
    ]);
    const anexos = new Map<string, any[]>();
    for (const { ordem_id, ...a } of an.results) anexos.set(ordem_id, [...(anexos.get(ordem_id) ?? []), a]);
    return c.json({ em: agora(), usuario: u, config, revisaoConfig: revisao, comFotos: !!c.env.FOTOS,
      ordens: os.results.map(({ busca: _b, ...o }) => ({ ...o, dados: JSON.parse(o.dados), checklist: JSON.parse(o.checklist), anexos: anexos.get(o.id) ?? [] })) });
  })
  .post('/ordens/:id/comandos', async (c) => {
    const d = await corpo(c, comando), alvo = c.req.param('id'), db = c.env.DB, em = horaDoCelular(d.em), u = c.get('usuario');
    const { config } = await lerConfig(db);
    for (let i = 0; i < 5; i++) {
      const o = await buscar(c, alvo);
      const [feito, an] = await db.batch<any>([
        db.prepare('SELECT ordem_id FROM comandos WHERE id = ?').bind(d.id),
        db.prepare('SELECT id, tipo, momento, legenda, criado_em FROM anexos WHERE ordem_id = ?').bind(alvo),
      ]);
      if (feito!.results[0]) return c.json(await detalhe(c, alvo));
      const n = aplicar(config, o, d, an!.results, !!c.env.FOTOS), t = agora(), rev = o.revisao + 1, g = d.gps ?? null, entra = d.tipo === 'check_in', sai = d.tipo === 'check_out';
      const valeu = 'WHERE EXISTS (SELECT 1 FROM ordens WHERE id = ? AND revisao = ? AND atualizado_em = ?)';
      // Marca única desta tentativa: o milissegundo e a revisão juntos identificam a gravação.
      const [r] = await db.batch([
        db.prepare(`UPDATE ordens SET status = ?1, dados = ?2, checklist = ?3, atualizado_em = ?4, revisao = revisao + 1
          ${entra ? ', check_in_em = ?7, check_in_lat = ?8, check_in_lng = ?9, check_in_precisao = ?10, iniciada_em = COALESCE(iniciada_em, ?7)' : ''}
          ${sai ? ', check_out_em = ?7, check_out_lat = ?8, check_out_lng = ?9, check_out_precisao = ?10, concluida_em = ?7' : ''}
          WHERE id = ?5 AND revisao = ?6`).bind(n.para, n.dados, n.checklist, t, alvo, o.revisao, ...(entra || sai ? [em, g?.lat ?? null, g?.lng ?? null, g?.precisao ?? null] : [])),
        db.prepare(`INSERT INTO comandos (id, ordem_id, usuario_id, em) SELECT ?,?,?,? ${valeu}`).bind(d.id, alvo, u.id, t, alvo, rev, t),
        db.prepare(`INSERT INTO ordem_eventos (ordem_id, usuario_id, tipo, de, para, observacao, em, recebido_em) SELECT ?,?,?,?,?,?,?,? ${valeu}`)
          .bind(alvo, u.id, d.tipo, o.status, n.para, d.observacao, em, t, alvo, rev, t),
      ]).catch((e: Error) => { if (/UNIQUE/.test(e.message)) return [null]; throw e; });
      if (r?.meta.changes) return c.json(await detalhe(c, alvo));
    }
    throw new Falha(503, 'Muita gente mexendo nesta ordem. Vou tentar de novo.');
  })
  .put('/ordens/:id/anexos/:anexo', async (c) => {
    if (!c.env.FOTOS) throw new Falha(409, 'O envio de fotos ainda não foi ativado neste sistema.');
    const { id: ordem, anexo } = c.req.param(), db = c.env.DB;
    const q = z.object({ tipo: z.enum(['foto', 'assinatura']), momento: z.enum(['antes', 'durante', 'depois']).optional(), legenda: z.string().trim().max(120).optional(), em: instante }).safeParse(c.req.query());
    if (!q.success || !id.safeParse(anexo).success) throw new Falha(400, 'Foto inválida.');
    const o = await buscar(c, ordem);
    const ja = await db.prepare('SELECT ordem_id FROM anexos WHERE id = ?').bind(anexo).first<{ ordem_id: string }>();
    if (ja) { if (ja.ordem_id !== ordem) throw new Falha(409, 'Foto inválida.'); return c.json(await detalhe(c, ordem)); }
    if (encerrada(o.status)) throw new Falha(409, 'Esta ordem já foi encerrada e não aceita novas fotos.', { codigo: 'SITUACAO' });
    const bytes = new Uint8Array(await c.req.arrayBuffer()), f = formato(bytes);
    if (!f || bytes.length > LIMITE_FOTO) throw new Falha(400, 'Use uma foto JPG, PNG ou WebP de até 4 MB.');
    await c.env.FOTOS.put(chaveR2(ordem, anexo), bytes, { httpMetadata: { contentType: f } });
    await db.prepare('INSERT INTO anexos (id, ordem_id, tipo, momento, legenda, formato, tamanho, criado_por, criado_em) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
      .bind(anexo, ordem, q.data.tipo, q.data.momento ?? null, q.data.legenda || null, f, bytes.length, c.get('usuario').id, horaDoCelular(q.data.em)).run();
    return c.json(await detalhe(c, ordem));
  })
  .get('/ordens/:id/anexos/:anexo', async (c) => {
    const { id: ordem, anexo } = c.req.param();
    await buscar(c, ordem);
    const a = await c.env.DB.prepare('SELECT formato FROM anexos WHERE id = ? AND ordem_id = ?').bind(anexo, ordem).first<{ formato: string }>();
    const obj = a && c.env.FOTOS ? await c.env.FOTOS.get(chaveR2(ordem, anexo)) : null;
    if (!obj) throw new Falha(404, 'Foto não encontrada.');
    return new Response(obj.body, { headers: { 'content-type': a!.formato, 'cache-control': 'private, max-age=86400', 'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'inline' } });
  })
  .delete('/ordens/:id/anexos/:anexo', async (c) => {
    const { id: ordem, anexo } = c.req.param(), u = c.get('usuario'), o = await buscar(c, ordem);
    const a = await c.env.DB.prepare('SELECT criado_por FROM anexos WHERE id = ? AND ordem_id = ?').bind(anexo, ordem).first<{ criado_por: string }>();
    if (a) {
      if (encerrada(o.status)) throw new Falha(409, 'Reabra a ordem antes de apagar fotos.');
      if (u.perfil !== 'admin' && a.criado_por !== u.id) throw new Falha(403, 'Só quem enviou pode apagar esta foto.');
      await c.env.DB.prepare('DELETE FROM anexos WHERE id = ?').bind(anexo).run();
      await c.env.FOTOS?.delete(chaveR2(ordem, anexo));
    }
    return c.json(await detalhe(c, ordem));
  });
