import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { expedienteSchema } from '../core/config.ts';
import { auditar, corpo, Falha, lerConfig, semIcone, soAdmin, type Ctx, type Env } from './base.ts';
import { conta, exigirSessao, publicas } from './rotas/acesso.ts';
import { clientes, equipe } from './rotas/cadastros.ts';
import { campo } from './rotas/campo.ts';
import { enviarSinal } from './central.ts';
import { entradaSuporte, entrega } from './rotas/entrega.ts';
import { gps, limpar, rastreio } from './rotas/rastreio.ts';
import { ordens } from './rotas/ordens.ts';
import { loja, pdv } from './rotas/loja.ts';
import { rotinaAvisos } from './avisos.ts';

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
// O PDV da loja também não é navegador: entra com a chave dele.
app.use('/api/pdv/*', bodyLimit({ maxSize: 700_000, onError: () => { throw new Falha(413, 'Envio grande demais.'); } }));
app.route('/api', pdv);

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
const REVISAO = () => new Falha(409, 'Outra pessoa mudou a configuração. Recarregue a página.', { codigo: 'REVISAO' });
/** Única configuração que muda depois de instalado. O resto é definido no montador e vem com a publicação. */
app.put('/api/expediente', soAdmin, async (c) => {
  const { revisao, ...d } = await corpo(c, expedienteSchema.and(z.object({ revisao: z.number().int() }))), db = c.env.DB, texto = JSON.stringify(d);
  if ((await lerConfig(db)).revisao !== revisao) throw REVISAO();
  const [r] = await db.batch([
    db.prepare("INSERT INTO personalizacao (id, json, revisao) VALUES (1, json_object('expediente', json(?1)), ?2 + 1) ON CONFLICT(id) DO UPDATE SET json = json_set(personalizacao.json, '$.expediente', json(?1)), revisao = excluded.revisao WHERE personalizacao.revisao = ?2").bind(texto, revisao),
    auditar(c, 'expediente.alterado', texto),
  ]);
  if (!r!.meta.changes) throw REVISAO();
  const n = await lerConfig(db); return c.json({ config: semIcone(n.config), revisaoConfig: n.revisao });
});
app.route('/api', loja);
app.route('/api', entrega);
app.route('/api', campo);
app.route('/api', rastreio);
app.route('/api', ordens);
app.route('/api/clientes', clientes);
app.route('/api', equipe);

/** De hora em hora. Cada parte é independente: uma falha não impede as outras. */
async function rotina(env: Env, quando: Date) {
  const tentar = async (nome: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { console.error(JSON.stringify({ nivel: 'erro', rotina: nome, mensagem: (e as Error).message })); } };
  if (quando.getUTCHours() === 6) await tentar('limpeza', () => limpar(env));
  await tentar('avisos', () => rotinaAvisos(env, quando));
  await tentar('central', () => enviarSinal(env));
}

export default { fetch: app.fetch, scheduled: (e, env, ctx) => ctx.waitUntil(rotina(env, new Date(e.scheduledTime))) } satisfies ExportedHandler<Env>;
