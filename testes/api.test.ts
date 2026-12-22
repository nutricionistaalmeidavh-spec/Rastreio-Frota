import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { derivarSenha } from '../core/senha.ts';
import { CODIGO, cliente, subir } from './apoio.ts';

let s: Awaited<ReturnType<typeof subir>>, adm: ReturnType<typeof cliente>, tec: ReturnType<typeof cliente>, outro: ReturnType<typeof cliente>;
const u = () => crypto.randomUUID();
const ids = { cli: u(), loc: u(), cli2: u(), tec: u(), outro: u(), eq: u(), os: u() };
const A = 'dona@exemplo.com', SA = 'senha-forte-da-dona', T = 'tecnico@exemplo.com', ST = 'provisoria-12345', ST2 = 'senha-nova-tecnico';
const os = (x: object = {}) => ({ id: u(), cliente_id: ids.cli, local_id: ids.loc, tipo: 'instalacao', dados: {}, ...x });

before(async () => { s = await subir(8791); adm = cliente(s.base); tec = cliente(s.base); outro = cliente(s.base); }, { timeout: 120_000 });
after(() => s?.parar());

test('primeiro acesso exige o código, cria um só administrador e depois fecha', async () => {
  const d = { nome: 'Dona', email: ' Dona@Exemplo.com ', senha: await derivarSenha(A, SA) };
  assert.equal((await adm.chamar('GET', '/inicio')).corpo.primeiroAcesso, true);
  assert.equal((await adm.chamar('POST', '/primeiro-acesso', { ...d, codigo: 'errado' })).status, 403);
  const r = await adm.chamar('POST', '/primeiro-acesso', { ...d, codigo: CODIGO });
  assert.equal(r.status, 201);
  assert.match(r.cookie!, /HttpOnly/i); assert.match(r.cookie!, /SameSite=Strict/i); assert.match(r.cookie!, /Secure/i);
  assert.equal((await outro.chamar('POST', '/primeiro-acesso', { ...d, email: 'x@exemplo.com', codigo: CODIGO })).status, 409);
});

test('sem sessão, de outra origem ou com senha errada não passa', async () => {
  for (const rota of ['/eu', '/ordens', '/clientes', '/usuarios', '/agenda', '/resumo']) assert.equal((await outro.chamar('GET', rota)).status, 401, rota);
  assert.equal((await adm.chamar('POST', '/clientes', { id: u(), nome: 'X' }, { origin: 'https://mal.exemplo' })).status, 403);
  assert.equal((await outro.entrar(A, 'errada-errada')).status, 401);
});

test('cadastra cliente, equipe e técnicos', async () => {
  assert.equal((await adm.chamar('POST', '/clientes', { id: ids.cli, nome: 'Padaria São João', telefone: '(16) 99999-0000', local: { id: ids.loc, apelido: 'Loja', endereco: 'Rua A, 10' } })).status, 201);
  assert.equal((await adm.chamar('POST', '/clientes', { id: ids.cli2, nome: '100% Seguro' })).status, 201);
  assert.equal((await adm.chamar('GET', '/clientes?busca=sao')).corpo.total, 1);
  assert.equal((await adm.chamar('GET', '/clientes?busca=%25')).corpo.total, 1, 'curinga é tratado como texto');
  assert.equal((await adm.chamar('PUT', `/clientes/${ids.cli2}/locais/${ids.loc}`, { apelido: 'Roubo', endereco: 'Rua B' })).status, 409);
  assert.equal((await adm.chamar('POST', '/equipes', { id: ids.eq, nome: 'Equipe 1' })).status, 201);
  const p = { perfil: 'tecnico', equipe_id: ids.eq };
  assert.equal((await adm.chamar('POST', '/usuarios', { ...p, id: ids.tec, nome: 'Técnico Um', email: T, senha: await derivarSenha(T, ST) })).status, 201);
  assert.equal((await adm.chamar('POST', '/usuarios', { ...p, equipe_id: null, id: ids.outro, nome: 'Técnico Dois', email: 'dois@exemplo.com', senha: await derivarSenha('dois@exemplo.com', ST) })).status, 201);
  assert.equal((await adm.chamar('POST', '/usuarios', { ...p, id: u(), nome: 'Repetido', email: T, senha: await derivarSenha(T, ST) })).status, 409);
});

test('técnico precisa trocar a senha provisória antes de usar', async () => {
  assert.equal((await tec.entrar(T, ST)).status, 200);
  assert.equal((await tec.chamar('GET', '/ordens')).corpo.codigo, 'TROCAR_SENHA');
  assert.equal((await tec.chamar('POST', '/senha', { atual: await derivarSenha(T, ST), nova: await derivarSenha(T, ST2) })).status, 200);
  assert.equal((await tec.chamar('GET', '/ordens')).status, 200);
  await outro.entrar('dois@exemplo.com', ST);
  await outro.chamar('POST', '/senha', { atual: await derivarSenha('dois@exemplo.com', ST), nova: await derivarSenha('dois@exemplo.com', ST2) });
});

test('OS: valida, numera, não duplica e vai da criação à conclusão', async () => {
  const semDefeito = await adm.chamar('POST', '/ordens', os({ tipo: 'manutencao' }));
  assert.ok(semDefeito.corpo.campos['dados.defeito']);
  assert.equal((await adm.chamar('POST', '/ordens', os({ cliente_id: ids.cli2 }))).corpo.campos.local_id !== undefined, true);
  const nova = os({ id: ids.os, tecnico_id: ids.tec, inicio_previsto: '2027-01-10T12:00:00Z', fim_previsto: '2027-01-10T14:00:00Z' });
  const [a, b] = await Promise.all([adm.chamar('POST', '/ordens', nova), adm.chamar('POST', '/ordens', { ...nova, id: u(), tecnico_id: null, inicio_previsto: null, fim_previsto: null })]);
  assert.notEqual(a.corpo.numero, b.corpo.numero);
  assert.equal((await adm.chamar('POST', '/ordens', nova)).corpo.numero, a.corpo.numero, 'clique duplo');
  let o = (await tec.chamar('GET', `/ordens/${ids.os}`)).corpo;
  assert.equal(o.status, 'agendada'); assert.equal(o.busca, undefined);
  const ir = async (para: string, dados?: object) => { const r = await tec.chamar('POST', `/ordens/${ids.os}/status`, { para, revisao: o.revisao, dados }); if (r.status === 200) o = { ...o, revisao: r.corpo.revisao }; return r; };
  assert.equal((await ir('em_deslocamento')).status, 200);
  assert.equal((await ir('em_atendimento')).status, 200);
  assert.deepEqual(Object.keys((await ir('concluida')).corpo.campos).sort(), ['dados.qtd_cameras', 'dados.servico_feito']);
  assert.equal((await ir('concluida', { qtd_cameras: 8, servico_feito: 'Tudo instalado' })).status, 200);
  o = (await adm.chamar('GET', `/ordens/${ids.os}`)).corpo;
  assert.equal(o.status, 'concluida'); assert.ok(o.iniciada_em && o.concluida_em); assert.equal(o.dados.qtd_cameras, 8); assert.equal(o.historico.length, 4);
  assert.equal((await tec.chamar('POST', `/ordens/${ids.os}/status`, { para: 'em_atendimento', revisao: o.revisao })).status, 409, 'técnico não reabre');
  assert.equal((await adm.chamar('PUT', `/ordens/${ids.os}`, { ...nova, revisao: o.revisao })).status, 409, 'encerrada não edita');
});

test('agenda avisa conflito de pessoa e de equipe, e deixa confirmar', async () => {
  const h = { inicio_previsto: '2027-02-01T12:00:00Z', fim_previsto: '2027-02-01T14:00:00Z' };
  assert.equal((await adm.chamar('POST', '/ordens', os({ ...h, tecnico_id: ids.tec }))).status, 201);
  const c = await adm.chamar('POST', '/ordens', os({ tecnico_id: ids.tec, inicio_previsto: '2027-02-01T13:00:00Z', fim_previsto: '2027-02-01T15:00:00Z' }));
  assert.equal(c.corpo.codigo, 'CONFLITO'); assert.equal(c.corpo.conflitos.length, 1);
  assert.equal((await adm.chamar('POST', '/ordens', os({ ...h, equipe_id: ids.eq }))).corpo.codigo, 'CONFLITO');
  assert.equal((await adm.chamar('POST', '/ordens', os({ ...h, tecnico_id: ids.outro }))).status, 201);
  assert.equal((await adm.chamar('POST', '/ordens', os({ tecnico_id: ids.tec, inicio_previsto: '2027-02-01T14:00:00Z', fim_previsto: '2027-02-01T15:00:00Z' }))).status, 201, 'encostado não é conflito');
  assert.equal((await adm.chamar('POST', '/ordens', os({ ...h, tecnico_id: ids.tec, aceitar_conflito: true }))).status, 201);
  assert.equal((await adm.chamar('POST', '/ordens', os({ inicio_previsto: h.fim_previsto, fim_previsto: h.inicio_previsto }))).status, 400);
  assert.equal((await adm.chamar('GET', '/agenda?de=2027-02-01T00:00:00Z&ate=2027-02-02T00:00:00Z')).corpo.marcadas.length, 4);
});

test('técnico só vê o que é dele ou da equipe', async () => {
  const daEquipe = os({ equipe_id: ids.eq });
  await adm.chamar('POST', '/ordens', daEquipe);
  assert.equal((await tec.chamar('GET', `/ordens/${daEquipe.id}`)).status, 200);
  assert.equal((await outro.chamar('GET', `/ordens/${daEquipe.id}`)).status, 404);
  assert.equal((await outro.chamar('GET', `/ordens/${ids.os}`)).status, 404);
  for (const [m, r] of [['GET', '/clientes'], ['GET', '/usuarios'], ['GET', '/responsaveis'], ['POST', '/ordens'], ['PUT', '/config'], ['POST', '/equipes']] as const) assert.equal((await tec.chamar(m, r, m === 'GET' ? undefined : {})).status, 403, r);
});

test('duas edições ao mesmo tempo: a segunda é avisada', async () => {
  const o = os(); await adm.chamar('POST', '/ordens', o);
  const r = await Promise.all([1, 2].map((n) => adm.chamar('PUT', `/ordens/${o.id}`, { ...o, descricao: `v${n}`, revisao: 1 })));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  assert.equal((await adm.chamar('GET', `/ordens/${o.id}`)).corpo.historico.length, 2);
});

test('personalização vale na hora, preserva respostas antigas e controla revisão', async () => {
  const { config, revisaoConfig } = (await adm.chamar('GET', '/eu')).corpo; const { nicho: _n, ...p } = config;
  const nova = { ...p, marca: { ...p.marca, nome: 'Empresa Teste', cor: '#aa3300' }, campos: [...p.campos.filter((c: any) => c.chave !== 'qtd_cameras'), { chave: 'senha_wifi', rotulo: 'Rede do cliente', tipo: 'texto', obrigatorio: 'criar', tipos: ['vistoria'] }] };
  assert.equal((await adm.chamar('PUT', '/config', { revisao: revisaoConfig, config: nova })).status, 200);
  assert.equal((await adm.chamar('PUT', '/config', { revisao: revisaoConfig, config: nova })).status, 409);
  assert.equal((await outro.chamar('GET', '/inicio')).corpo.marca.nome, 'Empresa Teste');
  assert.ok((await adm.chamar('POST', '/ordens', os({ tipo: 'vistoria' }))).corpo.campos['dados.senha_wifi']);
  const o = (await adm.chamar('GET', `/ordens/${ids.os}`)).corpo;
  await adm.chamar('POST', `/ordens/${ids.os}/status`, { para: 'em_atendimento', revisao: o.revisao });
  assert.equal((await adm.chamar('GET', `/ordens/${ids.os}`)).corpo.dados.qtd_cameras, 8);
  assert.equal((await adm.chamar('PUT', '/config', { revisao: 1, config: { ...nova, marca: { ...nova.marca, logo: 'data:image/svg+xml;base64,AAAA' } } })).status, 400);
});

test('desativar alguém derruba a sessão; o admin não se tranca para fora', async () => {
  const eu = (await adm.chamar('GET', '/eu')).corpo.usuario;
  assert.equal((await adm.chamar('PUT', `/usuarios/${eu.id}`, { nome: 'Dona', perfil: 'tecnico', ativo: true })).status, 400);
  assert.equal((await adm.chamar('PUT', `/usuarios/${ids.outro}`, { nome: 'Técnico Dois', perfil: 'tecnico', ativo: false })).status, 200);
  assert.equal((await outro.chamar('GET', '/eu')).status, 401);
  assert.equal((await outro.entrar('dois@exemplo.com', ST2)).status, 401);
});

test('trava depois de muitas senhas erradas', async () => {
  const x = cliente(s.base); let ultimo = 0;
  for (let i = 0; i < 9; i++) ultimo = (await x.chamar('POST', '/entrar', { email: T, senha: 'A'.repeat(43) })).status;
  assert.equal(ultimo, 429);
});
