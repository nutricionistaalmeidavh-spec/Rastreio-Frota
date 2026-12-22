import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { aplicarPersonalizacao, personalizacaoSchema } from '../core/config.ts';
import { auditar, corpo, Falha, lerConfig, soAdmin, type Ctx, type Env } from './base.ts';
import { conta, exigirSessao, publicas } from './rotas/acesso.ts';
import { clientes, equipe } from './rotas/cadastros.ts';
import { campo } from './rotas/campo.ts';
import { avancarBackup } from './backup.ts';
import { enviarSinal } from './central.ts';
import { entradaSuporte, entrega } from './rotas/entrega.ts';
import { gps, limpar, rastreio } from './rotas/rastreio.ts';
import { ordens } from './rotas/ordens.ts';

const app = new Hono<Ctx>();

app.onError((e, c) => {
  if (e instanceof Falha) return c.json({ erro: e.message, ...e.extra }, e.status);
  console.error(JSON.stringify({ nivel: 'erro', rota: c.req.path, metodo: c.req.method, mensagem: e.message, pilha: e.stack }));
  return c.json({ erro: 'Algo deu errado do nosso lado. Tente de novo.' }, 500);
});
app.notFound((c) => c.json({ erro: 'Endereço não encontrado.' }, 404));

// Vem antes da checagem de origem e de sessão: quem chama é o app Traccar Client.
app.use('/api/gps', bodyLimit({ maxSize: 200_000, onError: () => { throw new Falha(413, 'Envio grande demais.'); } }));
app.route('/api', gps);

app.use('/api/*', async (c, next) => {
  // Alterações só a partir do próprio site (o cookie também é SameSite=Strict).
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('origin') !== new URL(c.req.url).origin) throw new Falha(403, 'Origem não permitida.');
  await next();
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});
const limite = (maxSize: number) => bodyLimit({ maxSize, onError: () => { throw new Falha(413, 'Arquivo ou texto grande demais.'); } });
const comum = limite(700_000), foto = limite(4_100_000);
app.use('/api/*', (c, next) => (c.req.method === 'PUT' && c.req.path.includes('/anexos/') ? foto : comum)(c, next));

app.get('/api/saude', async (c) => {
  await c.env.DB.prepare('SELECT COUNT(*) FROM equipes').first();
  return c.json({ ok: true, configurado: !!(c.env.SEGREDO_SENHAS && c.env.CODIGO_PRIMEIRO_ACESSO) });
});
app.route('/api', publicas);
app.route('/api', entradaSuporte);
app.get('/api/manifesto.webmanifest', async (c) => {
  const { config: { marca } } = await lerConfig(c.env.DB);
  return c.json({ id: '/', name: marca.nome, short_name: marca.nome.slice(0, 18), lang: 'pt-BR', start_url: '/', scope: '/', display: 'standalone', background_color: '#f4f6fa', theme_color: '#ffffff',
    icons: ['any', 'maskable'].map((purpose) => ({ src: '/api/icone.png', sizes: '512x512', type: 'image/png', purpose })) }, 200, { 'content-type': 'application/manifest+json' });
});
app.get('/api/icone.png', async (c) => {
  const { config: { marca } } = await lerConfig(c.env.DB);
  if (!marca.icone) return c.redirect('/icone.png');
  return new Response(Uint8Array.from(atob(marca.icone.split(',')[1]!), (x) => x.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' } });
});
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
app.route('/api', entrega);
app.route('/api', campo);
app.route('/api', rastreio);
app.route('/api', ordens);
app.route('/api/clientes', clientes);
app.route('/api', equipe);

/** De hora em hora. Cada parte é independente: uma falha não impede as outras. */
async function rotina(env: Env, quando: Date) {
  const tentar = async (nome: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { console.error(JSON.stringify({ nivel: 'erro', rotina: nome, mensagem: (e as Error).message })); } };
  const manha = quando.getUTCHours() === 6;
  if (manha) await tentar('limpeza', () => limpar(env));
  await tentar('backup', () => avancarBackup(env, manha ? quando.toISOString().slice(0, 10) : null, 6));
  await tentar('central', () => enviarSinal(env));
}

export default { fetch: app.fetch, scheduled: (e, env, ctx) => ctx.waitUntil(rotina(env, new Date(e.scheduledTime))) } satisfies ExportedHandler<Env>;
