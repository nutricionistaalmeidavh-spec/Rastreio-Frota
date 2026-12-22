import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { aplicarPersonalizacao, personalizacaoSchema } from '../core/config.ts';
import { auditar, corpo, Falha, lerConfig, soAdmin, type Ctx } from './base.ts';
import { conta, exigirSessao, publicas } from './rotas/acesso.ts';
import { clientes, equipe } from './rotas/cadastros.ts';
import { ordens } from './rotas/ordens.ts';

const app = new Hono<Ctx>();

app.onError((e, c) => {
  if (e instanceof Falha) return c.json({ erro: e.message, ...e.extra }, e.status);
  console.error(JSON.stringify({ nivel: 'erro', rota: c.req.path, metodo: c.req.method, mensagem: e.message, pilha: e.stack }));
  return c.json({ erro: 'Algo deu errado do nosso lado. Tente de novo.' }, 500);
});
app.notFound((c) => c.json({ erro: 'Endereço não encontrado.' }, 404));

app.use('/api/*', async (c, next) => {
  // Alterações só a partir do próprio site (o cookie também é SameSite=Strict).
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('origin') !== new URL(c.req.url).origin) throw new Falha(403, 'Origem não permitida.');
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});
app.use('/api/*', bodyLimit({ maxSize: 400_000, onError: () => { throw new Falha(413, 'Arquivo ou texto grande demais.'); } }));

app.get('/api/saude', async (c) => {
  await c.env.DB.prepare('SELECT COUNT(*) FROM equipes').first();
  return c.json({ ok: true, configurado: !!(c.env.SEGREDO_SENHAS && c.env.CODIGO_PRIMEIRO_ACESSO) });
});
app.route('/api', publicas);
app.use('/api/*', exigirSessao);
app.route('/api', conta);
app.put('/api/config', soAdmin, async (c) => {
  const d = await corpo(c, z.object({ revisao: z.number().int(), config: personalizacaoSchema }));
  const { config, revisao } = await lerConfig(c.env.DB);
  if (revisao !== d.revisao) throw new Falha(409, 'Outra pessoa mudou a personalização. Recarregue a página.', { codigo: 'REVISAO' });
  let nova;
  try { nova = aplicarPersonalizacao(config, d.config); } catch (e) { throw new Falha(400, e instanceof z.ZodError ? 'Confira a personalização.' : (e as Error).message); }
  if (!nova.tiposServico.some((t) => t.ativo)) throw new Falha(400, 'Deixe pelo menos um tipo de serviço ativo.');
  const [r] = await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO personalizacao (id, json, revisao) VALUES (1, ?1, ?2 + 1) ON CONFLICT(id) DO UPDATE SET json = excluded.json, revisao = excluded.revisao WHERE personalizacao.revisao = ?2').bind(JSON.stringify(nova), revisao),
    auditar(c, 'config.alterada', null),
  ]);
  if (!r!.meta.changes) throw new Falha(409, 'Outra pessoa mudou a personalização. Recarregue a página.', { codigo: 'REVISAO' });
  return c.json({ config: nova, revisaoConfig: revisao + 1 });
});
app.route('/api', ordens);
app.route('/api/clientes', clientes);
app.route('/api', equipe);

export default app;
