import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { normalizarEmail } from '../../core/senha.ts';
import { agora, auditar, corpo, Falha, lerConfig, semIcone, type C, type Ctx, type Usuario } from '../base.ts';
import { identificar } from '../aparelhos.ts';
import { aleatorio, hashSenha, iguais, sha256 } from '../seguranca.ts';

export const COOKIE = '__Host-sessao';
const DIAS = 14;
export const derivada = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Senha inválida');
export const email = z.string().trim().max(160).transform(normalizarEmail).pipe(z.email('E-mail inválido'));

async function abrirSessao(c: C, usuarioId: string) {
  const aparelho = await identificar(c, usuarioId), token = aleatorio();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM sessoes WHERE expira_em < ?').bind(agora()),
    c.env.DB.prepare('INSERT INTO sessoes (id_hash, usuario_id, expira_em, aparelho_id) VALUES (?,?,?,?)')
      .bind(await sha256(token), usuarioId, new Date(Date.now() + DIAS * 864e5).toISOString(), aparelho),
  ]);
  setCookie(c, COOKIE, token, { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', maxAge: DIAS * 86400 });
}

export async function limitar(c: C, chaves: string[]) {
  const desde = new Date(Date.now() - 15 * 60e3).toISOString();
  for (const chave of chaves) {
    const max = chave.startsWith('ip:') ? 30 : 8;
    const r = await c.env.DB.prepare('SELECT COUNT(*) n FROM tentativas WHERE chave = ? AND em > ?').bind(chave, desde).first<{ n: number }>();
    if ((r?.n ?? 0) >= max) throw new Falha(429, 'Muitas tentativas. Espere 15 minutos e tente de novo.');
  }
}
export const registrarErro = (c: C, chaves: string[]) => c.env.DB.batch([
  c.env.DB.prepare('DELETE FROM tentativas WHERE em < ?').bind(new Date(Date.now() - 864e5).toISOString()),
  ...chaves.map((k) => c.env.DB.prepare('INSERT INTO tentativas (chave, em) VALUES (?,?)').bind(k, agora())),
]);

export async function exigirSessao(c: C, next: () => Promise<void>) {
  const token = getCookie(c, COOKIE);
  if (!token) throw new Falha(401, 'Entre para continuar.');
  const hash = await sha256(token);
  const u = await c.env.DB.prepare(
    `SELECT u.id, u.nome, u.email, u.perfil, u.equipe_id, u.trocar_senha, u.ve_dinheiro, u.aprova, s.aparelho_id, s.suporte_id suporte FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.id_hash = ? AND s.expira_em > ? AND u.ativo = 1`).bind(hash, agora()).first<Usuario>();
  if (!u) throw new Falha(401, 'Sua sessão terminou. Entre de novo.');
  c.set('usuario', u); c.set('sessao', hash);
  if (u.trocar_senha && !['/api/eu', '/api/senha', '/api/sair'].includes(c.req.path)) throw new Falha(403, 'Crie sua senha para continuar.', { codigo: 'TROCAR_SENHA' });
  // Suporte não cria acessos nem mexe em senhas: senão o prazo não valeria nada.
  if (u.suporte && c.req.method !== 'GET' && (/^\/api\/(usuarios|senha)/.test(c.req.path))) throw new Falha(403, 'O acesso de suporte não pode mexer em pessoas e senhas.');
  await next();
}

const temAdmin = async (db: D1Database) => !!(await db.prepare("SELECT 1 FROM usuarios WHERE perfil = 'admin' AND senha_hash <> 'sem-senha' LIMIT 1").first());

export const publicas = new Hono<Ctx>()
  .get('/inicio', async (c) => {
    const { config } = await lerConfig(c.env.DB);
    return c.json({ marca: { ...config.marca, icone: null }, primeiroAcesso: !(await temAdmin(c.env.DB)) });
  })
  .post('/primeiro-acesso', async (c) => {
    const d = await corpo(c, z.object({ codigo: z.string().max(200), nome: z.string().trim().min(2, 'Informe seu nome').max(80), email, senha: derivada }));
    const chaves = [`ip:${c.req.header('cf-connecting-ip') ?? 'local'}`];
    await limitar(c, chaves);
    if (await temAdmin(c.env.DB)) throw new Falha(409, 'O primeiro acesso já foi feito. Entre com seu e-mail.');
    if (!c.env.CODIGO_PRIMEIRO_ACESSO || !(await iguais(d.codigo.trim(), c.env.CODIGO_PRIMEIRO_ACESSO))) {
      await registrarErro(c, chaves);
      throw new Falha(403, 'Código de primeiro acesso incorreto.', { campos: { codigo: 'Confira o código.' } });
    }
    const id = crypto.randomUUID(), sal = aleatorio(16);
    const r = await c.env.DB.prepare(
      `INSERT INTO usuarios (id, nome, email, perfil, ve_dinheiro, aprova, senha_sal, senha_hash, criado_em)
       SELECT ?,?,?,'admin',1,1,?,?,? WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE perfil = 'admin')`)
      .bind(id, d.nome, d.email, sal, await hashSenha(c.env, sal, d.senha), agora()).run();
    if (!r.meta.changes) throw new Falha(409, 'O primeiro acesso já foi feito.');
    await abrirSessao(c, id);
    return c.json({ ok: true }, 201);
  })
  .post('/entrar', async (c) => {
    const d = await corpo(c, z.object({ email, senha: derivada }));
    const chaves = [`email:${d.email}`, `ip:${c.req.header('cf-connecting-ip') ?? 'local'}`];
    await limitar(c, chaves);
    const u = await c.env.DB.prepare('SELECT id, senha_sal, senha_hash, ativo FROM usuarios WHERE email = ?').bind(d.email)
      .first<{ id: string; senha_sal: string; senha_hash: string; ativo: number }>();
    const calculado = await hashSenha(c.env, u?.senha_sal ?? 'inexistente', d.senha);
    if (!(await iguais(calculado, u?.senha_hash ?? '')) || !u?.ativo) {
      await registrarErro(c, chaves);
      throw new Falha(401, 'E-mail ou senha incorretos.');
    }
    await c.env.DB.prepare('DELETE FROM tentativas WHERE chave = ?').bind(chaves[0]).run();
    await abrirSessao(c, u.id);
    return c.json({ ok: true });
  });

export const conta = new Hono<Ctx>()
  .get('/eu', async (c) => {
    const { config, revisao } = await lerConfig(c.env.DB);
    const u = c.get('usuario');
    // Quem já estava dentro antes desta versão ganha identidade ao abrir o app; os outros só atualizam a última vez.
    if (!u.suporte) { const a = await identificar(c, u.id); if (a !== u.aparelho_id) await c.env.DB.prepare('UPDATE sessoes SET aparelho_id = ? WHERE id_hash = ?').bind(a, c.get('sessao')).run(); }
    // Quem administra e também vai a campo: tem celular conectado.
    const cel = u.perfil === 'admin' && !!(await c.env.DB.prepare('SELECT 1 FROM dispositivos WHERE usuario_id = ? AND ativo = 1').bind(u.id).first());
    const temLoja = !!u.ve_dinheiro && u.perfil === 'admin' && !u.suporte && !!(await c.env.DB.prepare('SELECT 1 FROM loja_pdv LIMIT 1').first());
    return c.json({ usuario: u, config: semIcone(config), revisaoConfig: revisao, celularConectado: cel, loja: temLoja });
  })
  .post('/sair', async (c) => {
    await c.env.DB.prepare('DELETE FROM sessoes WHERE id_hash = ?').bind(c.get('sessao')).run();
    deleteCookie(c, COOKIE, { path: '/', secure: true });
    return c.json({ ok: true });
  })
  .post('/senha', async (c) => {
    const d = await corpo(c, z.object({ atual: derivada, nova: derivada }));
    const u = c.get('usuario');
    const chaves = [`senha:${u.id}`];
    await limitar(c, chaves);
    const s = await c.env.DB.prepare('SELECT senha_sal, senha_hash FROM usuarios WHERE id = ?').bind(u.id).first<{ senha_sal: string; senha_hash: string }>();
    if (!(await iguais(await hashSenha(c.env, s!.senha_sal, d.atual), s!.senha_hash))) {
      await registrarErro(c, chaves);
      throw new Falha(400, 'A senha atual não confere.', { campos: { atual: 'Confira a senha atual.' } });
    }
    if (d.atual === d.nova) throw new Falha(400, 'Escolha uma senha diferente da atual.', { campos: { nova: 'Escolha outra senha.' } });
    const sal = aleatorio(16);
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE usuarios SET senha_sal = ?, senha_hash = ?, trocar_senha = 0 WHERE id = ?').bind(sal, await hashSenha(c.env, sal, d.nova), u.id),
      c.env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ? AND id_hash <> ?').bind(u.id, c.get('sessao')),
      auditar(c, 'senha.trocada', u.id),
    ]);
    return c.json({ ok: true });
  });
