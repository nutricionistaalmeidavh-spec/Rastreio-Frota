// Montador do Campo, dentro do painel de licenças. Não tem endereço público: só o painel da ArtiSys chega aqui,
// por ligação interna, e só depois de confirmar que é o proprietário (campo-instalacoes.ts, repo OBRANAMAOCOMERCIAL).
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import cftv from '../nichos/cftv.json';
import climatizacao from '../nichos/climatizacao.json';
import eletrica from '../nichos/eletrica.json';
import frete from '../nichos/frete.json';
import informatica from '../nichos/informatica.json';
import solar from '../nichos/solar.json';
import { aplicarPersonalizacao, configSchema, personalizacaoSchema } from '../core/config.ts';
import { diferenca, juntar } from '../core/juntar.ts';
import { Nuvem } from './cloudflare.ts';
import { Falha } from './falha.ts';
import { codigo, executar, lerPacote, PASSOS, trocarCodigo, type Cliente } from './publicar.ts';

type Env = { DB: D1Database; ASSETS: Fetcher; CHAVE_COFRE?: string; CLOUDFLARE_API?: string; GATILHO_INSTALADOR?: string };
const NICHOS: Record<string, any> = { cftv, informatica, eletrica, climatizacao, solar, frete }, BASE = '/api/owner/campo/montador', PLANOS = ['Essencial', 'Profissional', 'Empresarial', 'Demonstração'] as const;
const app = new Hono<{ Bindings: Env }>().basePath(BASE);
type C = { env: Env };

app.onError((e, c) => {
  if (e instanceof Falha) return c.json({ erro: e.message }, e.status);
  if (e instanceof z.ZodError) return c.json({ erro: e.issues[0]?.message ?? 'Confira os campos.' }, 400);
  console.error(JSON.stringify({ nivel: 'erro', rota: c.req.path, mensagem: e.message, pilha: e.stack }));
  return c.json({ erro: 'Algo deu errado do nosso lado. Tente de novo.' }, 502);
});
app.use('/dados/*', bodyLimit({ maxSize: 900_000, onError: () => { throw new Falha(400, 'Arquivo grande demais.'); } }), async (c, next) => { await next(); c.header('cache-control', 'private, no-store'); c.header('x-content-type-options', 'nosniff'); });

const ler = async (c: C, id: string) => { const r = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ?').bind(id).first<Cliente>(); if (!r) throw new Falha(404, 'Cliente não encontrado.'); return r; };
const base = (nicho: string) => { const n = Object.hasOwn(NICHOS, nicho) && NICHOS[nicho]; if (!n) throw new Falha(400, 'Ramo inválido.'); return n; };
const montar = (r: Cliente) => configSchema.parse(juntar(base(r.nicho), JSON.parse(r.ajustes)));
const resumo = (r: Cliente, versao: string) => ({ id: r.id, nicho: r.nicho, nome: r.nome, plano: r.plano, contato: r.contato, conta_id: r.conta_id, conta_nome: r.conta_nome, url: r.url, versao: r.versao, publicado_em: r.publicado_em, com_fotos: !!r.com_fotos, instalacao_id: r.instalacao_id, modo: r.modo, fila: r.fila, pedido_em: r.pedido_em, etapa: r.etapa, falha: r.falha, codigo: r.fila ? null : r.publicado_em ? r.codigo : null,
  situacao: !r.publicado_em ? 'rascunho' : r.publicada_revisao !== r.revisao ? 'mudou' : r.versao !== versao ? 'versao_nova' : 'em_dia' });

// Cofre: AES-GCM, com a chave só em segredo do Worker.
const chaveCofre = async (e: Env) => { if (!e.CHAVE_COFRE || e.CHAVE_COFRE.length < 32) throw new Falha(409, 'Falta preparar o cofre deste serviço.'); return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(e.CHAVE_COFRE)), 'AES-GCM', false, ['encrypt', 'decrypt']); };
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)), bin = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
const nuvem = async (c: C) => {
  const r = await c.env.DB.prepare("SELECT valor FROM cofre WHERE chave = 'cloudflare'").first<{ valor: string }>(); if (!r) throw new Falha(409, 'Ligue o montador à Cloudflare primeiro.');
  const [iv, dado] = r.valor.split('.') as [string, string]; return new Nuvem(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bin(iv) }, await chaveCofre(c.env), bin(dado))), c.env.CLOUDFLARE_API);
};

app.get('/dados/clientes', async (c) => {
  const [l, k, p] = await Promise.all([c.env.DB.prepare('SELECT * FROM clientes ORDER BY criado_em DESC LIMIT 500').all<Cliente>(), c.env.DB.prepare("SELECT em FROM cofre WHERE chave = 'cloudflare'").first<{ em: string }>(), lerPacote(c.env)]);
  return c.json({ clientes: l.results.map((r) => ({ ...resumo(r, p.versao), cor: JSON.parse(r.ajustes).marca?.cor ?? base(r.nicho).marca.cor })), nichos: Object.keys(NICHOS), planos: PLANOS, versao: p.versao, ligado_em: k?.em ?? null });
});
const cadastro = z.object({ nome: z.string().trim().min(2, 'Informe o nome da empresa').max(60), plano: z.enum(PLANOS), contato: z.string().trim().max(180).default('') });
app.post('/dados/clientes', async (c) => {
  const d = cadastro.extend({ id: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$/, 'Use letras ou números no nome.'), nicho: z.string() }).parse(await c.req.json()), ajustes = { marca: { nome: d.nome } };
  configSchema.parse(juntar(base(d.nicho), ajustes));
  const r = await c.env.DB.prepare('INSERT INTO clientes (id, nicho, nome, plano, contato, ajustes, criado_em) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(d.id, d.nicho, d.nome, d.plano, d.contato, JSON.stringify(ajustes), new Date().toISOString()).run();
  if (!r.meta.changes) throw new Falha(409, 'Já existe um cliente com esse nome.');
  return c.json({ id: d.id }, 201);
});
app.get('/dados/clientes/:id', async (c) => { const r = await ler(c, c.req.param('id')), p = await lerPacote(c.env); return c.json({ ...resumo(r, p.versao), revisao: r.revisao, versaoNova: p.versao, config: montar(r) }); });
app.put('/dados/clientes/:id', async (c) => {
  const d = z.object({ revisao: z.number().int(), config: personalizacaoSchema }).parse(await c.req.json()), r = await ler(c, c.req.param('id'));
  let nova; try { nova = aplicarPersonalizacao(montar(r), d.config); } catch (e) { if (e instanceof z.ZodError) throw e; throw new Falha(400, (e as Error).message); }
  if (!nova.tiposServico.some((t) => t.ativo)) throw new Falha(400, 'Deixe pelo menos um tipo de serviço ativo.');
  const g = await c.env.DB.prepare('UPDATE clientes SET ajustes = ?, nome = ?, revisao = revisao + 1 WHERE id = ? AND revisao = ?').bind(JSON.stringify(diferenca(configSchema.parse(base(r.nicho)), nova) ?? {}), nova.marca.nome, r.id, d.revisao).run();
  if (!g.meta.changes) throw new Falha(409, 'Este cliente foi alterado em outra janela. Recarregue a página.');
  const n = await ler(c, r.id), p = await lerPacote(c.env); return c.json({ ...resumo(n, p.versao), revisao: n.revisao, versaoNova: p.versao, config: montar(n) });
});
app.put('/dados/clientes/:id/destino', async (c) => {
  const d = z.object({ conta_id: z.string().regex(/^[0-9a-f]{32}$/) }).parse(await c.req.json()), r = await ler(c, c.req.param('id'));
  if (r.publicado_em && r.conta_id !== d.conta_id) throw new Falha(409, 'Este cliente já está publicado em outra conta.');
  if (r.modo !== 'cliente') throw new Falha(409, 'Este cliente fica na conta da ArtiSys.');
  const x = (await contas(await nuvem(c))).find((k) => k.id === d.conta_id); if (!x) throw new Falha(400, 'Essa conta não aparece mais no seu acesso.');
  await c.env.DB.prepare('UPDATE clientes SET conta_id = ?, conta_nome = ?, d1_id = CASE WHEN conta_id = ? THEN d1_id ELSE NULL END WHERE id = ?').bind(x.id, x.nome, x.id, r.id).run(); return c.json({ ok: true });
});
app.put('/dados/clientes/:id/instalacao', async (c) => { const d = z.object({ instalacao_id: z.string().regex(/^[0-9a-f]{32}$/) }).parse(await c.req.json()), r = await ler(c, c.req.param('id')); await c.env.DB.prepare('UPDATE clientes SET instalacao_id = ? WHERE id = ?').bind(d.instalacao_id, r.id).run(); return c.json({ ok: true }); });
app.put('/dados/clientes/:id/modo', async (c) => {
  const { modo } = z.object({ modo: z.enum(['artisys', 'cliente']) }).parse(await c.req.json()), r = await ler(c, c.req.param('id'));
  if (r.modo !== modo && (r.publicado_em || r.fila || r.d1_id)) throw new Falha(409, 'A instalação já começou. O lugar não muda mais por aqui.');
  await c.env.DB.prepare('UPDATE clientes SET modo = ?, conta_id = NULL, conta_nome = NULL WHERE id = ?').bind(modo, r.id).run(); return c.json({ ok: true });
});
const DEMOROU = 12 * 60e3;
app.post('/dados/clientes/:id/instalar', async (c) => {
  const d = z.object({ revisao: z.number().int(), chave: z.string().regex(/^campo_[0-9a-f]{32}_[0-9a-f]{48}$/).optional(), novoCodigo: z.boolean().default(false) }).parse(await c.req.json()), r = await ler(c, c.req.param('id'));
  if (r.modo !== 'artisys') throw new Falha(409, 'Este cliente fica na conta dele.');
  if (!c.env.GATILHO_INSTALADOR) throw new Falha(409, 'O instalador ainda não foi ligado.');
  if (d.novoCodigo && await jaEntrou(r)) throw new Falha(409, 'O cliente já criou a conta. O código não é mais necessário.');
  const t = new Date(), novo = d.novoCodigo || (!r.publicado_em && !r.codigo) ? codigo() : r.codigo;
  const g = await c.env.DB.prepare("UPDATE clientes SET fila = 'pedido', pedido_em = ?1, pedido_revisao = revisao, etapa = 0, falha = NULL, codigo = ?2, chave = COALESCE(?3, chave) WHERE id = ?4 AND revisao = ?5 AND (fila IS NULL OR pedido_em < ?6)").bind(t.toISOString(), novo, d.chave ?? null, r.id, d.revisao, new Date(t.getTime() - DEMOROU).toISOString()).run();
  if (!g.meta.changes) throw new Falha(409, r.revisao !== d.revisao ? 'Este cliente mudou em outra janela. Recarregue a página.' : 'Já há uma instalação em andamento.');
  const x = await fetch(c.env.GATILHO_INSTALADOR, { method: 'POST', signal: AbortSignal.timeout(15_000) }).then((y) => y.json() as any).catch(() => null);
  if (!x?.success) { await c.env.DB.prepare("UPDATE clientes SET fila = NULL WHERE id = ? AND fila = 'pedido'").bind(r.id).run(); throw new Falha(502, 'Não consegui acionar o instalador. Tente de novo em instantes.'); }
  return c.json({ ok: true }, 202);
});
const jaEntrou = async (r: Cliente) => !!r.url && (await fetch(`${r.url}/api/inicio`, { signal: AbortSignal.timeout(8_000) }).then((x) => x.json() as any).catch(() => null))?.primeiroAcesso === false;
app.delete('/dados/clientes/:id', async (c) => { const r = await c.env.DB.prepare('DELETE FROM clientes WHERE id = ? AND publicado_em IS NULL AND d1_id IS NULL AND fila IS NULL').bind(c.req.param('id')).run(); if (!r.meta.changes) throw new Falha(409, 'Só dá para apagar quem ainda não começou a ser publicado.'); return c.json({ ok: true }); });
app.post('/dados/clientes/:id/publicar/:passo', async (c) => {
  const passo = z.enum(PASSOS).parse(c.req.param('passo')), extra = z.object({ revisao: z.number().int(), chave: z.string().regex(/^campo_[0-9a-f]{32}_[0-9a-f]{48}$/).optional() }).parse(await c.req.json()), r = await ler(c, c.req.param('id'));
  if (r.modo !== 'cliente') throw new Falha(409, 'Este cliente fica na conta da ArtiSys.');
  if (r.revisao !== extra.revisao) throw new Falha(409, 'Este cliente mudou durante a publicação. Publique de novo.');
  const x = await executar(passo, c.env, await nuvem(c), r, montar(r), extra);
  if (passo === 'ativar') await c.env.DB.prepare('UPDATE clientes SET publicada_revisao = ? WHERE id = ?').bind(extra.revisao, r.id).run();
  return c.json(x);
});
app.post('/dados/clientes/:id/codigo', async (c) => c.json({ codigo: await trocarCodigo(await nuvem(c), await ler(c, c.req.param('id'))) }));
app.get('/dados/clientes/:id/no-ar', async (c) => { const r = await ler(c, c.req.param('id')); const abre = (p: string) => fetch(`${r.url}${p}`, { signal: AbortSignal.timeout(10_000), redirect: 'manual' });
  // Endereço novo oscila no primeiro minuto: só vale quando a tela e o banco respondem, duas vezes seguidas.
  const firme = async () => { const [tela, saude, ini] = await Promise.all([abre('/'), abre('/api/saude').then((y) => y.json() as any), abre('/api/inicio')]); return tela.status === 200 && ini.status === 200 && saude?.ok === true && saude?.configurado === true; };
  const ok = !!r.url && await firme().catch(() => false) && await new Promise((f) => setTimeout(f, 1500)).then(firme).catch(() => false);
  // Quem já criou a conta não precisa mais do código: some do painel.
  if (r.codigo && !r.fila && await jaEntrou(r)) await c.env.DB.prepare('UPDATE clientes SET codigo = NULL WHERE id = ?').bind(r.id).run();
  return c.json({ ok }); });

const contas = async (n: Nuvem) => (await n.pedir<any[]>('listar as contas', 'GET', '/accounts?per_page=50')).map((x) => ({ id: x.id as string, nome: x.name as string }));
app.get('/dados/contas', async (c) => c.json(await contas(await nuvem(c))));
app.put('/dados/acesso', async (c) => {
  const { token } = z.object({ token: z.string().trim().regex(/^[\w-]{30,200}$/, 'Confira o acesso: cole o código inteiro que a Cloudflare mostrou.') }).parse(await c.req.json()), n = new Nuvem(token, c.env.CLOUDFLARE_API), v = await n.cru('GET', '/user/tokens/verify');
  if (!v.ok || v.result?.status !== 'active') throw new Falha(400, 'A Cloudflare não reconheceu esse acesso.');
  const l = await contas(n); if (!l.length) throw new Falha(400, 'Esse acesso não enxerga nenhuma conta.');
  const iv = crypto.getRandomValues(new Uint8Array(12)), dado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveCofre(c.env), new TextEncoder().encode(token)));
  await c.env.DB.prepare("INSERT INTO cofre (chave, valor, em) VALUES ('cloudflare', ?1, ?2) ON CONFLICT(chave) DO UPDATE SET valor = ?1, em = ?2").bind(`${b64(iv)}.${b64(dado)}`, new Date().toISOString()).run(); return c.json({ contas: l.length });
});
app.delete('/dados/acesso', async (c) => { await c.env.DB.prepare("DELETE FROM cofre WHERE chave = 'cloudflare'").run(); return c.json({ ok: true }); });
app.all('/dados/*', () => { throw new Falha(404, 'Endereço não encontrado.'); });

// Telas do montador. O pacote que vai para os clientes não é servido.
app.get('/*', async (c) => {
  const p = c.req.path.slice(BASE.length), arquivo = /^\/assets\/[\w.-]+$/.test(p), r = await c.env.ASSETS.fetch(`https://montador${arquivo ? p : '/'}`), h = new Headers({ 'content-type': r.headers.get('content-type') ?? 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin',
    'cache-control': arquivo ? 'private, max-age=31536000, immutable' : 'private, no-store',
    'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'" });
  return new Response(r.body, { status: r.status, headers: h });
});
export default app;
