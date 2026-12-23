import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { derivarSenha } from '../core/senha.ts';
import { avisosDasContas, avisosDoCaixa, avisosDoEstoque } from '../core/loja.ts';
import { autorizacao, enderecoValido } from '../core/push.ts';
import { CODIGO, cliente, subir } from './apoio.ts';

let s: Awaited<ReturnType<typeof subir>>, dona: ReturnType<typeof cliente>, gestor: ReturnType<typeof cliente>;
const u = () => crypto.randomUUID(), ids = { dona: '', gestor: u() }, A = 'dona@exemplo.com', G = 'gestor@exemplo.com', S = 'senha-forte-1234', S2 = 'outra-senha-5678';
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()), mes = hoje().slice(0, 7);
let token = '', v = 1;
const pdv = async (rota: string, corpo: unknown, t = token) => { const r = await fetch(`${s.base}/api/pdv/${rota}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(corpo) }); return { status: r.status, corpo: (await r.json()) as any }; };
const enviar = (o: Record<string, unknown>, versao = ++v) => pdv('enviar', { itens: Object.entries(o).map(([chave, dados]) => ({ chave, versao, dados })) });
const caixa = (diferenca = 0) => ({ abertos: [], fechados: [{ id: 't1', operador: 'Ana', em: Date.now(), esperado: 10000, contado: 10000 + diferenca, diferenca }] });
const vendas = (total: number) => ({ total, custo: 0, semCusto: 0, quantidade: 1, dias: [{ dia: hoje(), total, quantidade: 1 }], formas: [], produtos: [] });
const ligar = async () => { const c = (await dona.chamar('POST', '/loja/codigo', {})).corpo; const r = await pdv('ativar', { codigo: c.codigo.toLowerCase(), loja: 'Loja Teste' }, ''); return { ...r, codigo: c.codigo }; };
const esperar = async (f: () => Promise<boolean>) => { for (let i = 0; i < 40; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('não aconteceu a tempo: ' + JSON.stringify((await dona.chamar('GET', '/avisos')).corpo) + s.log().slice(-1500)); };

before(async () => {
  s = await subir(8793); dona = cliente(s.base); gestor = cliente(s.base);
  await dona.chamar('POST', '/primeiro-acesso', { nome: 'Dona', email: A, senha: await derivarSenha(A, S), codigo: CODIGO }); ids.dona = (await dona.chamar('GET', '/eu')).corpo.usuario.id;
  await dona.chamar('POST', '/usuarios', { id: ids.gestor, nome: 'Gestor', email: G, perfil: 'admin', equipe_id: null, senha: await derivarSenha(G, S) });
  await gestor.entrar(G, S); await gestor.chamar('POST', '/senha', { atual: await derivarSenha(G, S), nova: await derivarSenha(G, S2) });
}, { timeout: 120_000 });
after(() => s?.parar());

test('PDV liga com código de uso único e a loja aparece no app', async () => {
  assert.equal((await pdv('ativar', { codigo: 'AAAA-AAAA', loja: 'X' }, '')).status, 403);
  assert.equal((await dona.chamar('GET', '/eu')).corpo.loja, false);
  const r = await ligar(); assert.equal(r.status, 201); token = r.corpo.token;
  assert.equal((await pdv('ativar', { codigo: r.codigo, loja: 'X' }, '')).status, 403, 'o código não serve duas vezes');
  assert.equal((await enviar({ [`vendas:${mes}`]: vendas(5000), caixa: caixa(), 'estoque:0': { paginas: 1, itens: [] } })).status, 200);
  assert.equal((await dona.chamar('GET', '/eu')).corpo.loja, true);
  const d = (await dona.chamar('GET', `/loja/dados?chaves=vendas:${mes},caixa`)).corpo;
  assert.equal(d.copia[`vendas:${mes}`].dados.total, 5000); assert.equal(d.pdv.nome, 'Loja Teste'); assert.ok(d.pdv.ultimo_envio);
});

test('reenviar não soma, versão velha não passa por cima e conteúdo estranho é recusado', async () => {
  const total = async () => (await dona.chamar('GET', `/loja/dados?chaves=vendas:${mes}`)).corpo.copia[`vendas:${mes}`].dados.total, n = ++v;
  await enviar({ [`vendas:${mes}`]: vendas(7000) }, n); await enviar({ [`vendas:${mes}`]: vendas(7000) }, n); assert.equal(await total(), 7000);
  await enviar({ [`vendas:${mes}`]: vendas(1) }, n - 1); assert.equal(await total(), 7000);
  assert.equal((await enviar({ caixa: { abertos: 'x' } })).status, 400);
  assert.equal((await enviar({ usuarios: {} })).status, 400);
  assert.equal((await enviar({ caixa: caixa() }, ++v)).status, 200);
  assert.equal((await pdv('enviar', { itens: [] }, `pdv_${'0'.repeat(64)}`)).status, 401);
  assert.equal((await dona.chamar('GET', '/loja/dados?chaves=usuarios')).status, 400);
});

test('estoque lê só as páginas que ainda existem', async () => {
  const p = (n: number, i: string) => ({ paginas: n, itens: [{ id: i, codigo: i, nome: i, un: 'un', prateleira: 1000, reservado: 0, minimo: 0 }] });
  await enviar({ 'estoque:0': p(2, 'a'), 'estoque:1': p(2, 'b') });
  assert.equal(Object.keys((await dona.chamar('GET', '/loja/estoque')).corpo.copia).length, 2);
  await enviar({ 'estoque:0': p(1, 'a') });
  assert.deepEqual(Object.keys((await dona.chamar('GET', '/loja/estoque')).corpo.copia), ['estoque:0']);
});

test('quem administra sem ver o dinheiro não chega nele por nenhum caminho', async () => {
  for (const r of ['/loja', `/loja/dados?chaves=caixa`, '/loja/estoque']) assert.equal((await gestor.chamar('GET', r)).status, 403, r);
  assert.equal((await gestor.chamar('GET', '/eu')).corpo.loja, false);
  assert.equal((await gestor.chamar('POST', '/loja/codigo', {})).status, 403); assert.equal((await gestor.chamar('DELETE', '/loja')).status, 403);
  const p = { nome: 'Gestor', perfil: 'admin', equipe_id: null, ativo: true };
  assert.equal((await gestor.chamar('PUT', `/usuarios/${ids.gestor}`, { ...p, ve_dinheiro: true })).status, 403, 'não se promove');
  assert.equal((await gestor.chamar('POST', '/usuarios', { ...p, id: u(), nome: 'Outro', email: 'o@exemplo.com', senha: await derivarSenha('o@exemplo.com', S), ve_dinheiro: true })).status, 403);
  assert.equal((await gestor.chamar('POST', `/usuarios/${ids.dona}/senha`, { senha: await derivarSenha(A, 'tomada-de-conta') })).status, 403, 'não troca a senha da dona');
  assert.equal((await gestor.chamar('PUT', `/usuarios/${ids.dona}`, { ...p, nome: 'Dona', ativo: false })).status, 403);
  // Suporte autorizado pela dona também não vê.
  const link = (await dona.chamar('POST', '/suporte', { horas: 1 })).corpo.link, sup = cliente(s.base); await sup.chamar('POST', '/suporte/entrar', { token: link.split('#')[1] });
  assert.equal((await sup.chamar('GET', '/loja/estoque')).status, 403);
  assert.equal((await dona.chamar('PUT', `/usuarios/${ids.gestor}`, { ...p, ve_dinheiro: true })).status, 200); assert.equal((await gestor.chamar('GET', '/loja')).status, 200);
  assert.equal((await dona.chamar('PUT', `/usuarios/${ids.gestor}`, { ...p, ve_dinheiro: false })).status, 200); assert.equal((await gestor.chamar('GET', '/loja')).status, 403);
  assert.equal((await dona.chamar('PUT', `/usuarios/${ids.dona}`, { ...p, nome: 'Dona', ve_dinheiro: false })).status, 400);
});

test('avisos: um por fato, com valores só para quem pode ver', async () => {
  const avisos = async (q = dona) => (await q.chamar('GET', '/avisos')).corpo as any[];
  await enviar({ caixa: caixa(-1500) }); await esperar(async () => (await avisos()).some((a) => /faltaram R\$\s15,00/.test(a.texto)));
  await enviar({ caixa: caixa(-1500) }); await new Promise((r) => setTimeout(r, 300));
  assert.equal((await avisos()).length, 1); assert.equal((await avisos(gestor)).length, 0);
  // Rotina da hora: conta de hoje e atendimento atrasado, com o PC da loja desligado.
  const cli = u(), loc = u(); await dona.chamar('POST', '/clientes', { id: cli, nome: 'Padaria', local: { id: loc, apelido: 'L', endereco: 'Rua A, 1' } });
  const dia = new Date(); dia.setUTCHours(17, 0, 0, 0); // 14h em São Paulo
  const h = (n: number) => new Date(dia.getTime() + n * 3600e3).toISOString();
  assert.equal((await dona.chamar('POST', '/ordens', { id: u(), cliente_id: cli, local_id: loc, tipo: 'instalacao', dados: {}, tecnico_id: ids.gestor, inicio_previsto: h(-2), fim_previsto: h(-1) })).status, 201);
  const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(dia);
  await enviar({ contas: { pagar: { total: 9000, vencidas: 0, lista: [{ id: 'c1', nome: 'Aluguel', quem: '', vence: local, falta: 9000 }] }, receber: { total: 0, vencidas: 0, lista: [] } } });
  const rotina = (t: number) => fetch(`${s.base}/cdn-cgi/handler/scheduled?cron=17+*+*+*+*&time=${t}`);
  await rotina(dia.getTime()); await esperar(async () => (await avisos()).length === 3); await rotina(dia.getTime() + 3600e3); await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual((await avisos()).map((a) => a.titulo).sort(), ['Atendimento atrasado', 'Caixa fechado com falta', 'Uma conta vence hoje']);
  assert.deepEqual((await avisos(gestor)).map((a) => a.titulo), ['Atendimento atrasado']);
});

test('celular só se inscreve em serviço de aviso conhecido', async () => {
  for (const ruim of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/', 'https://fcm.googleapis.com.mal.com/x', 'https://fcm.googleapis.com:8443/x', 'https://exemplo.com/fcm.googleapis.com']) assert.equal(enderecoValido(ruim), false, ruim);
  for (const bom of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) assert.equal(enderecoValido(bom), true, bom);
  const { chave } = (await gestor.chamar('GET', '/avisos/aparelho')).corpo; assert.equal((await gestor.chamar('GET', '/avisos/aparelho')).corpo.chave, chave, 'a chave não muda'); assert.equal(Buffer.from(chave, 'base64url').length, 65);
  assert.equal((await gestor.chamar('POST', '/avisos/aparelho', { endpoint: 'https://exemplo.com/x' })).status, 400);
  assert.equal((await gestor.chamar('POST', '/avisos/aparelho', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' })).status, 200);
  assert.equal((await gestor.chamar('DELETE', '/avisos/aparelho', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' })).status, 200);
});

test('assinatura do aviso segue o padrão VAPID', async () => {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair, t = 1_800_000_000_000;
  const [, jwt] = (await autorizacao('https://fcm.googleapis.com/fcm/send/abc', 'PUB', par.privateKey, t)).match(/^vapid t=(\S+), k=PUB$/)!, [a, b, c] = jwt!.split('.') as [string, string, string];
  assert.deepEqual(JSON.parse(Buffer.from(b, 'base64url').toString()), { aud: 'https://fcm.googleapis.com', exp: t / 1000 + 43200, sub: 'https://artisys.dev' });
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, par.publicKey, Buffer.from(c, 'base64url'), new TextEncoder().encode(`${a}.${b}`)));
});

test('regras dos avisos', () => {
  assert.equal(avisosDoCaixa({ abertos: [], fechados: [{ id: 'a', operador: 'x', em: 0, esperado: 1, contado: 0, diferenca: -1 }] }, 100 * 3600e3).length, 0, 'fechamento antigo não avisa');
  const i = (id: string) => ({ id, nome: id, disponivel: 0, minimo: 1 });
  assert.equal(avisosDoEstoque(null, { itens: [i('a')] }, 1).length, 0, 'primeiro envio não vira uma enxurrada');
  assert.equal(avisosDoEstoque({ itens: [i('a'), i('b')] }, { itens: [i('a')] }, 2).length, 0);
  assert.match(avisosDoEstoque({ itens: [i('a')] }, { itens: [i('a'), i('b')] }, 3)[0]!.texto, /^b$/);
  assert.equal(avisosDasContas({ pagar: { total: 1, vencidas: 0, lista: [{ id: '1', nome: 'x', quem: '', vence: '2027-01-02', falta: 1 }] }, receber: { total: 0, vencidas: 0, lista: [] } }, '2027-01-01').length, 0);
});

test('pedido do dono espera na fila até o PDV responder, sem duplicar', async () => {
  const id = u(), dados = { os: 'os1', numero: 1, novo: { tecnico: 'Rafael', quando: Date.now() + 864e5 }, antes: { tecnico: '', quando: null } }, p = { id, tipo: 'os.agendar', dados };
  assert.equal((await gestor.chamar('POST', '/loja/pedidos', p)).status, 403); assert.equal((await gestor.chamar('GET', '/loja/pedidos')).status, 403);
  assert.equal((await dona.chamar('POST', '/loja/pedidos', { ...p, tipo: 'produto.preco' })).status, 400);
  assert.equal((await dona.chamar('POST', '/loja/pedidos', p)).status, 201); assert.equal((await dona.chamar('POST', '/loja/pedidos', p)).status, 201, 'toque duplo');
  assert.equal((await pdv('pedidos', { respostas: [] }, `pdv_${'0'.repeat(64)}`)).status, 401);
  const r = await pdv('pedidos', { respostas: [] }); assert.deepEqual(r.corpo.pedidos.map((x: any) => [x.id, x.tipo, x.quem, x.dados.novo.tecnico]), [[id, 'os.agendar', 'Dona', 'Rafael']]);
  assert.equal((await pdv('pedidos', { respostas: [] })).corpo.pedidos.length, 1, 'sem resposta, continua na fila');
  assert.equal((await pdv('pedidos', { respostas: [{ id, aceito: false, texto: 'A OS 1 já tinha sido mudada' }] })).corpo.pedidos.length, 0);
  await pdv('pedidos', { respostas: [{ id, aceito: true, texto: 'outra' }] });
  const l = (await dona.chamar('GET', '/loja/pedidos')).corpo; assert.equal(l.length, 1); assert.deepEqual([l[0].aceito, l[0].resposta], [0, 'A OS 1 já tinha sido mudada'], 'vale a primeira resposta');
});

test('celular perdido: bloqueia só o aparelho, na hora, e a senha certa não basta', async () => {
  const ua = { 'user-agent': 'Mozilla/5.0 (Linux; Android 15) Chrome/130' }, jarro = () => { const q = cliente(s.base); return (m: string, rota: string, corpo?: unknown) => q.chamar(m, rota, corpo, ua); };
  const entrar = async (q: ReturnType<typeof jarro>) => q('POST', '/entrar', { email: G, senha: await derivarSenha(G, S2) }), perdido = jarro(), outro = jarro();
  assert.equal((await entrar(perdido)).status, 200); assert.equal((await entrar(outro)).status, 200); assert.equal((await outro('GET', '/eu')).status, 200);
  await perdido('POST', '/avisos/aparelho', { endpoint: 'https://fcm.googleapis.com/fcm/send/perdido' });
  const lista = async () => (await dona.chamar('GET', `/usuarios/${ids.gestor}/aparelhos`)).corpo as any[];
  await perdido('POST', '/sair', {}); assert.equal((await entrar(perdido)).status, 200); const antes = (await lista()).length;
  await perdido('GET', '/eu'); const alvo = (await lista())[0]; assert.equal(alvo.nome, 'Android, Chrome'); assert.equal(alvo.conectado, 1); assert.equal((await lista()).length, antes, 'entrar de novo não cria outro aparelho');
  const rota = `/usuarios/${ids.gestor}/aparelhos/${alvo.id}`;
  assert.equal((await perdido('PUT', rota, { bloqueado: true })).status, 400, 'não bloqueia o que está usando');
  assert.equal((await dona.chamar('PUT', `/usuarios/${ids.dona}/aparelhos/${alvo.id}`, { bloqueado: true })).status, 404);
  assert.equal((await dona.chamar('PUT', rota, { bloqueado: true })).status, 200);
  assert.equal((await perdido('GET', '/eu')).status, 401); const r = await entrar(perdido); assert.equal(r.status, 403); assert.match(r.corpo.erro, /bloqueado/); assert.equal((await perdido('GET', '/ordens')).status, 401);
  assert.equal((await outro('GET', '/eu')).status, 200, 'o outro aparelho da pessoa continua');
  assert.equal((await dona.chamar('PUT', rota, { bloqueado: false })).status, 200); assert.equal((await entrar(perdido)).status, 200);
  const daDona = ((await dona.chamar('GET', `/usuarios/${ids.dona}/aparelhos`)).corpo as any[])[0];
  assert.equal((await gestor.chamar('PUT', `/usuarios/${ids.dona}/aparelhos/${daDona.id}`, { bloqueado: true })).status, 403, 'quem não vê o dinheiro não mexe no aparelho da dona');
});

test('trocar de computador ou desligar derruba a chave antiga e apaga a cópia', async () => {
  const velho = token; token = (await ligar()).corpo.token;
  assert.equal((await pdv('enviar', { itens: [] }, velho)).status, 401);
  assert.deepEqual((await dona.chamar('GET', `/loja/dados?chaves=vendas:${mes}`)).corpo.copia, {});
  assert.equal((await dona.chamar('DELETE', '/loja')).status, 200); assert.equal((await pdv('enviar', { itens: [] })).status, 401);
});
