import { Hono } from 'hono';
import { z } from 'zod';
import { agora, auditar, corpo, curinga, Falha, fatiar, id, opcional, semAcento, soAdmin, tamanhoPagina, type C, type Ctx } from '../base.ts';
import { aleatorio, hashSenha } from '../seguranca.ts';
import { derivada, email } from './acesso.ts';

const nome = z.string().trim().min(2, 'Informe o nome').max(120);

// ---------- Equipes e pessoas ----------
const pessoa = z.object({ nome, telefone: opcional(30), perfil: z.enum(['admin', 'tecnico']), equipe_id: id.nullish().transform((v) => v ?? null), ve_dinheiro: z.boolean().optional(), aprova: z.boolean().optional() });
const NAO_MEXE = () => new Falha(403, 'Esta pessoa vê o financeiro ou aprova pela loja. Só quem tem o mesmo acesso pode mudar o dela.');
/** Só quem vê o dinheiro da loja pode dar ou tirar esse acesso. Técnico nunca vê. */
const dinheiro = (c: C, d: { perfil: string; ve_dinheiro?: boolean }, atual: number) => { const novo = d.perfil === 'admin' ? +(d.ve_dinheiro ?? !!atual) : 0; if (novo > atual && !c.get('usuario').ve_dinheiro) throw new Falha(403, 'Só quem vê o financeiro da loja pode liberar esse acesso.'); return novo; };

/** Aprovar inclui ver. Só quem já aprova pode liberar para outra pessoa. */
const aprovar = (c: C, d: { aprova?: boolean }, ve: number, atual: number) => { const novo = ve ? +(d.aprova ?? !!atual) : 0; if (novo > atual && !c.get('usuario').aprova) throw new Falha(403, 'Só quem já aprova pela loja pode liberar esse acesso.'); return novo; };

export const equipe = new Hono<Ctx>().use(soAdmin)
  .get('/equipes', async (c) => {
    const r = await c.env.DB.prepare('SELECT id, nome, ativo FROM equipes ORDER BY ativo DESC, nome').all();
    return c.json(r.results);
  })
  .post('/equipes', async (c) => {
    const d = await corpo(c, z.object({ id, nome }));
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO equipes (id, nome, criado_em) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING').bind(d.id, d.nome, agora()),
      auditar(c, 'equipe.criada', d.id),
    ]);
    return c.json({ id: d.id }, 201);
  })
  .put('/equipes/:id', async (c) => {
    const d = await corpo(c, z.object({ nome, ativo: z.boolean() })), alvo = c.req.param('id');
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE equipes SET nome = ?, ativo = ? WHERE id = ?').bind(d.nome, +d.ativo, alvo),
      auditar(c, 'equipe.alterada', alvo),
    ]);
    if (!r!.meta.changes) throw new Falha(404, 'Equipe não encontrada.');
    return c.json({ ok: true });
  })
  .get('/usuarios', async (c) => {
    const r = await c.env.DB.prepare(
      'SELECT u.id, u.nome, u.email, u.telefone, u.perfil, u.equipe_id, e.nome equipe, u.ativo, u.ve_dinheiro, u.aprova FROM usuarios u LEFT JOIN equipes e ON e.id = u.equipe_id WHERE u.senha_hash <> \'sem-senha\' ORDER BY u.ativo DESC, u.nome').all();
    return c.json(r.results);
  })
  .post('/usuarios', async (c) => {
    const d = await corpo(c, pessoa.extend({ id, email, senha: derivada }));
    if (await c.env.DB.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(d.email).first()) throw new Falha(409, 'Já existe alguém com esse e-mail.', { campos: { email: 'E-mail já cadastrado.' } });
    const sal = aleatorio(16), ve = dinheiro(c, d, 0), ap = aprovar(c, d, ve, 0);
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO usuarios (id, nome, email, telefone, perfil, equipe_id, ve_dinheiro, aprova, senha_sal, senha_hash, trocar_senha, criado_em) VALUES (?,?,?,?,?,?,?,?,?,?,1,?)')
        .bind(d.id, d.nome, d.email, d.telefone, d.perfil, d.equipe_id, ve, ap, sal, await hashSenha(c.env, sal, d.senha), agora()),
      auditar(c, 'usuario.criado', d.id),
    ]);
    return c.json({ id: d.id }, 201);
  })
  .put('/usuarios/:id', async (c) => {
    const alvo = c.req.param('id');
    const d = await corpo(c, pessoa.extend({ ativo: z.boolean() }));
    if (alvo === c.get('usuario').id && (!d.ativo || d.perfil !== 'admin')) throw new Falha(400, 'Você não pode tirar o seu próprio acesso de administrador.');
    const era = await c.env.DB.prepare('SELECT ve_dinheiro, aprova FROM usuarios WHERE id = ?').bind(alvo).first<{ ve_dinheiro: number; aprova: number }>();
    if (!era) throw new Falha(404, 'Pessoa não encontrada.');
    const ve = dinheiro(c, d, era.ve_dinheiro);
    if (era.ve_dinheiro && !c.get('usuario').ve_dinheiro) throw NAO_MEXE();
    const ap = aprovar(c, d, ve, era.aprova);
    if (era.aprova && !ap && alvo === c.get('usuario').id) throw new Falha(400, 'Peça a outra pessoa que aprova para tirar o seu acesso.');
    if (era.aprova && alvo !== c.get('usuario').id && !c.get('usuario').aprova) throw new Falha(403, 'Esta pessoa aprova pela loja. Só quem também aprova pode mudar o acesso dela.');
    if (ve < era.ve_dinheiro && alvo === c.get('usuario').id) throw new Falha(400, 'Peça a outra pessoa com acesso ao financeiro para tirar o seu.');
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE usuarios SET nome = ?, telefone = ?, perfil = ?, equipe_id = ?, ativo = ?, ve_dinheiro = ?, aprova = ? WHERE id = ?').bind(d.nome, d.telefone, d.perfil, d.equipe_id, +d.ativo, ve, ap, alvo),
      ...(d.ativo ? [] : [c.env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(alvo)]),
      auditar(c, 'usuario.alterado', alvo),
    ]);
    if (!r!.meta.changes) throw new Falha(404, 'Pessoa não encontrada.');
    return c.json({ ok: true });
  })
  .get('/usuarios/:id/aparelhos', async (c) => {
    const r = await c.env.DB.prepare('SELECT id, nome, criado_em, visto_em, bloqueado_em, EXISTS (SELECT 1 FROM sessoes s WHERE s.aparelho_id = a.id AND s.expira_em > ?) conectado FROM aparelhos a WHERE usuario_id = ? ORDER BY visto_em DESC LIMIT 20').bind(agora(), c.req.param('id')).all<any>();
    return c.json(r.results.map((a) => ({ ...a, este: a.id === c.get('usuario').aparelho_id })));
  })
  .put('/usuarios/:id/aparelhos/:aparelho', async (c) => {
    const { bloqueado } = await corpo(c, z.object({ bloqueado: z.boolean() })), { id: alvo, aparelho } = c.req.param(), db = c.env.DB, eu = c.get('usuario');
    if (aparelho === eu.aparelho_id) throw new Falha(400, 'Este é o aparelho que você está usando agora.');
    if (!eu.ve_dinheiro && (await db.prepare('SELECT ve_dinheiro v FROM usuarios WHERE id = ?').bind(alvo).first<{ v: number }>())?.v) throw NAO_MEXE();
    const [r] = await db.batch([
      db.prepare('UPDATE aparelhos SET bloqueado_em = ? WHERE id = ? AND usuario_id = ?').bind(bloqueado ? agora() : null, aparelho, alvo),
      ...(bloqueado ? [db.prepare('DELETE FROM sessoes WHERE aparelho_id = (SELECT id FROM aparelhos WHERE id = ? AND usuario_id = ?)').bind(aparelho, alvo), db.prepare('DELETE FROM avisos_aparelhos WHERE aparelho_id = (SELECT id FROM aparelhos WHERE id = ? AND usuario_id = ?)').bind(aparelho, alvo)] : []),
      auditar(c, bloqueado ? 'aparelho.bloqueado' : 'aparelho.liberado', aparelho),
    ]);
    if (!r!.meta.changes) throw new Falha(404, 'Aparelho não encontrado.');
    return c.json({ ok: true });
  })
  .post('/usuarios/:id/senha', async (c) => {
    const alvo = c.req.param('id'), d = await corpo(c, z.object({ senha: derivada }));
    if (alvo === c.get('usuario').id) throw new Falha(400, 'Para a sua conta, use "Trocar minha senha".');
    // Senão bastaria trocar a senha do dono para entrar no lugar dele.
    const dela = await c.env.DB.prepare('SELECT ve_dinheiro, aprova FROM usuarios WHERE id = ?').bind(alvo).first<{ ve_dinheiro: number; aprova: number }>(), eu = c.get('usuario');
    if (dela && ((dela.ve_dinheiro && !eu.ve_dinheiro) || (dela.aprova && !eu.aprova))) throw NAO_MEXE();
    const sal = aleatorio(16);
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE usuarios SET senha_sal = ?, senha_hash = ?, trocar_senha = 1 WHERE id = ?').bind(sal, await hashSenha(c.env, sal, d.senha), alvo),
      c.env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(alvo),
      auditar(c, 'usuario.senha_redefinida', alvo),
    ]);
    if (!r!.meta.changes) throw new Falha(404, 'Pessoa não encontrada.');
    return c.json({ ok: true });
  });

// ---------- Clientes e locais ----------
const COMUM = 300;
const cliente = z.object({
  nome, documento: opcional(30), telefone: opcional(30), observacao: opcional(1000),
  email: z.union([z.literal(''), email]).nullish().transform((v) => v || null),
});
const local = z.object({ apelido: z.string().trim().min(1, 'Dê um nome ao local').max(60), endereco: z.string().trim().min(3, 'Informe o endereço').max(200), cidade: opcional(80), referencia: opcional(200) });
const buscaCliente = (d: z.infer<typeof cliente>) => semAcento([d.nome, d.documento, d.telefone, d.telefone?.replace(/\D/g, ''), d.email].filter(Boolean).join(' '));

export const clientes = new Hono<Ctx>().use(soAdmin)
  .get('/', async (c) => {
    const n = tamanhoPagina(c), q = c.req.query('busca')?.trim(), ativo = c.req.query('arquivados') === '1' ? 0 : 1, [id0, ...nome0] = (c.req.query('depois') ?? '').split('|'), db = c.env.DB;
    const texto = semAcento(q ?? ''), frase = `"${texto.replace(/"/g, '""')}"`;
    // Termo raro: vai pelo índice de texto (3 letras ou mais). Termo comum aparece logo na lista em ordem alfabética, e percorrer sai mais barato.
    const raro = [...texto].length >= 3 && (await db.prepare(`SELECT COUNT(*) n FROM (SELECT rowid FROM clientes_busca WHERE busca MATCH ? LIMIT ${COMUM})`).bind(frase).first<{ n: number }>())!.n < COMUM;
    const r = await db.prepare(`SELECT c.id, c.nome, c.telefone, c.email, c.ativo FROM ${raro ? 'clientes_busca b CROSS JOIN clientes c ON c.numero = b.rowid' : 'clientes c'} WHERE c.ativo = ?${raro ? ' AND b.busca MATCH ?' : q ? " AND c.busca LIKE ? ESCAPE '\\'" : ''}${id0 ? ' AND (c.nome, c.id) > (?, ?)' : ''} ORDER BY c.nome, c.id LIMIT ?`)
      .bind(ativo, ...(raro ? [frase] : q ? [curinga(q)] : []), ...(id0 ? [nome0.join('|'), id0] : []), n + 1).all<any>();
    return c.json(fatiar(r.results, n, (x) => `${x.id}|${x.nome}`));
  })
  .get('/:id', async (c) => {
    const alvo = c.req.param('id');
    const [a, b] = await c.env.DB.batch<any>([
      c.env.DB.prepare('SELECT id, nome, documento, telefone, email, observacao, ativo FROM clientes WHERE id = ?').bind(alvo),
      c.env.DB.prepare('SELECT id, apelido, endereco, cidade, referencia, ativo FROM locais WHERE cliente_id = ? AND ativo = 1 ORDER BY apelido').bind(alvo),
    ]);
    if (!a!.results[0]) throw new Falha(404, 'Cliente não encontrado.');
    return c.json({ ...a!.results[0], locais: b!.results });
  })
  .post('/', async (c) => {
    const d = await corpo(c, cliente.extend({ id, local: local.extend({ id }).nullish() }));
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO clientes (id, nome, busca, documento, telefone, email, observacao, criado_em) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
        .bind(d.id, d.nome, buscaCliente(d), d.documento, d.telefone, d.email, d.observacao, agora()),
      ...(d.local ? [c.env.DB.prepare('INSERT INTO locais (id, cliente_id, apelido, endereco, cidade, referencia) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
        .bind(d.local.id, d.id, d.local.apelido, d.local.endereco, d.local.cidade, d.local.referencia)] : []),
      auditar(c, 'cliente.criado', d.id),
    ]);
    return c.json({ id: d.id }, 201);
  })
  .put('/:id', async (c) => {
    const alvo = c.req.param('id'), d = await corpo(c, cliente.extend({ ativo: z.boolean() }));
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE clientes SET nome = ?, busca = ?, documento = ?, telefone = ?, email = ?, observacao = ?, ativo = ? WHERE id = ?')
        .bind(d.nome, buscaCliente(d), d.documento, d.telefone, d.email, d.observacao, +d.ativo, alvo),
      auditar(c, 'cliente.alterado', alvo),
    ]);
    if (!r!.meta.changes) throw new Falha(404, 'Cliente não encontrado.');
    return c.json({ ok: true });
  })
  .put('/:id/locais/:local', async (c) => {
    const { id: dono, local: alvo } = c.req.param(), d = await corpo(c, local.extend({ ativo: z.boolean().default(true) }));
    if (!id.safeParse(alvo).success) throw new Falha(400, 'Local inválido.');
    if (!(await c.env.DB.prepare('SELECT 1 FROM clientes WHERE id = ?').bind(dono).first())) throw new Falha(404, 'Cliente não encontrado.');
    const [r] = await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO locais (id, cliente_id, apelido, endereco, cidade, referencia, ativo) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET apelido = excluded.apelido, endereco = excluded.endereco, cidade = excluded.cidade, referencia = excluded.referencia, ativo = excluded.ativo
        WHERE locais.cliente_id = excluded.cliente_id`).bind(alvo, dono, d.apelido, d.endereco, d.cidade, d.referencia, +d.ativo),
      auditar(c, 'local.salvo', alvo),
    ]);
    if (!r!.meta.changes) throw new Falha(409, 'Esse local é de outro cliente.');
    return c.json({ ok: true });
  });
