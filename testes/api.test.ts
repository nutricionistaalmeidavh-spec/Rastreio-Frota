import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { derivarSenha } from '../core/senha.ts';
import { CODIGO, cliente, subir, suporte } from './apoio.ts';

let s: Awaited<ReturnType<typeof subir>>, adm: ReturnType<typeof cliente>, tec: ReturnType<typeof cliente>, outro: ReturnType<typeof cliente>;
const u = () => crypto.randomUUID();
const ids = { cli: u(), loc: u(), cli2: u(), tec: u(), outro: u(), eq: u(), os: u() };
const A = 'dona@exemplo.com', SA = 'senha-forte-da-dona', T = 'tecnico@exemplo.com', ST = 'provisoria-12345', ST2 = 'senha-nova-tecnico';
const os = (x: object = {}) => ({ id: u(), cliente_id: ids.cli, local_id: ids.loc, tipo: 'instalacao', dados: {}, ...x });

const central = { recebidos: [] as any[], servidor: null as Server | null };
before(async () => {
  central.servidor = createServer((q, r) => { let t = ''; q.on('data', (d) => (t += d)); q.on('end', () => { const ok = q.headers.authorization?.endsWith('b'.repeat(48)); if (ok) central.recebidos.push(JSON.parse(t)); r.writeHead(ok ? 200 : 401).end('{}'); }); }).listen(8799);
  s = await subir(8791); adm = cliente(s.base); tec = cliente(s.base); outro = cliente(s.base); }, { timeout: 120_000 });
after(() => { s?.parar(); central.servidor?.close(); });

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
  assert.equal((await adm.chamar('GET', '/clientes?busca=sao')).corpo.itens.length, 1);
  assert.equal((await adm.chamar('GET', '/clientes?busca=%25')).corpo.itens.length, 1, 'curinga é tratado como texto');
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
  const cmd = (tipo: string, x: object = {}) => ({ id: u(), tipo, em: new Date().toISOString(), ...x });
  const ir = (c: object, quem = tec) => quem.chamar('POST', `/ordens/${ids.os}/comandos`, c);
  assert.equal((await ir(cmd('a_caminho'))).corpo.status, 'em_deslocamento');
  assert.equal((await ir(cmd('check_out'))).status, 409, 'não conclui sem iniciar');
  const ocorreu = new Date(Date.now() - 3600e3).toISOString(), entrada = { ...cmd('check_in', { gps: { lat: -21.17, lng: -47.81, precisao: 12 } }), em: ocorreu };
  const duplo = await Promise.all([ir(entrada), ir(entrada), ir(entrada)]);
  assert.deepEqual(duplo.map((r) => r.status), [200, 200, 200]);
  o = (await tec.chamar('GET', `/ordens/${ids.os}`)).corpo;
  assert.equal(o.check_in_em, ocorreu, 'vale a hora do celular'); assert.equal(o.check_in_lat, -21.17);
  assert.equal(o.historico.filter((h: any) => h.tipo === 'check_in').length, 1, 'reenvio não duplica');
  assert.ok(o.historico[0].recebido_em > o.historico[0].em);
  assert.equal((await ir(cmd('salvar', { dados: { qtd_cameras: 8, canais: '16' } }))).status, 200);
  assert.equal((await ir(cmd('salvar', { dados: { canais: null } }))).corpo.dados.canais, undefined);
  assert.ok((await ir(cmd('salvar', { dados: { canais: '5' } }))).corpo.campos['dados.canais']);
  assert.deepEqual(Object.keys((await ir(cmd('check_out'))).corpo.campos).sort(), ['checklist.gravacao', 'checklist.teste_imagem', 'dados.servico_feito']);
  assert.equal((await ir(cmd('check_out', { em: '2031-01-01T00:00:00Z', dados: { servico_feito: 'Tudo instalado' }, checklist: { teste_imagem: true, gravacao: true } }))).status, 200);
  o = (await adm.chamar('GET', `/ordens/${ids.os}`)).corpo;
  assert.equal(o.status, 'concluida'); assert.ok(o.concluida_em < '2030', 'relógio errado do celular é corrigido'); assert.equal(o.dados.qtd_cameras, 8); assert.equal(o.checklist.gravacao, true);
  assert.equal((await ir(cmd('salvar', { dados: { qtd_cameras: 1 } }))).status, 409, 'encerrada não muda');
  assert.equal((await tec.chamar('POST', `/ordens/${ids.os}/status`, { para: 'em_atendimento', revisao: o.revisao })).status, 403, 'técnico não reabre');
  assert.equal((await adm.chamar('PUT', `/ordens/${ids.os}`, { ...nova, revisao: o.revisao })).status, 409, 'encerrada não edita');
});

test('atrasada é a que passou do horário e ninguém começou', async () => {
  const id = u(), h = (n: number) => new Date(Date.now() - n * 3600e3).toISOString(), lista = async () => (await adm.chamar('GET', '/ordens?status=atrasadas')).corpo.itens.some((o: any) => o.id === id), total = async () => (await adm.chamar('GET', '/resumo')).corpo.atrasadas;
  const antes = await total();
  assert.ok((await adm.chamar('POST', '/ordens', os({ id, tecnico_id: null, inicio_previsto: h(3), fim_previsto: h(2) }))).status < 300);
  assert.equal(await lista(), true); assert.equal(await total(), antes + 1);
  const o = (await adm.chamar('GET', `/ordens/${id}`)).corpo;
  assert.equal((await adm.chamar('POST', `/ordens/${id}/status`, { para: 'em_atendimento', revisao: o.revisao })).status, 200);
  assert.equal(await lista(), false, 'quem já está atendendo sai da lista'); assert.equal(await total(), antes);
  const p = (await adm.chamar('GET', `/ordens/${id}`)).corpo; await adm.chamar('POST', `/ordens/${id}/status`, { para: 'cancelada', revisao: p.revisao });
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
  for (const [m, r] of [['GET', '/clientes'], ['GET', '/usuarios'], ['GET', '/responsaveis'], ['POST', '/ordens'], ['PUT', '/config'], ['PUT', '/expediente'], ['POST', '/equipes']] as const) assert.equal((await tec.chamar(m, r, m === 'GET' ? undefined : {})).status, 403, r);
});

test('duas edições ao mesmo tempo: a segunda é avisada', async () => {
  const o = os(); await adm.chamar('POST', '/ordens', o);
  const r = await Promise.all([1, 2].map((n) => adm.chamar('PUT', `/ordens/${o.id}`, { ...o, descricao: `v${n}`, revisao: 1 })));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  assert.equal((await adm.chamar('GET', `/ordens/${o.id}`)).corpo.historico.length, 2);
});

test('muitas gravações no mesmo instante: tudo o que foi aceito fica gravado, uma vez só', async () => {
  const o = os({ tecnico_id: ids.tec, descricao: 'corrida' }); await adm.chamar('POST', '/ordens', o);
  const itens = (await tec.chamar('GET', '/eu')).corpo.config.checklist.filter((c: any) => c.ativo).slice(0, 5).map((c: any) => c.chave);
  for (let v = 0; v < 6; v++) {
    const r = await Promise.all(itens.map((k: string) => tec.chamar('POST', `/ordens/${o.id}/comandos`, { id: u(), tipo: 'salvar', em: new Date().toISOString(), checklist: { [k]: v % 2 === 0 } })));
    const aceitos = itens.filter((_: string, i: number) => r[i]!.status === 200), d = (await adm.chamar('GET', `/ordens/${o.id}`)).corpo;
    for (const k of aceitos) assert.equal(d.checklist[k], v % 2 === 0, `${k} aceito e não gravado`);
  }
  const d = (await adm.chamar('GET', `/ordens/${o.id}`)).corpo, r = await Promise.all(Array.from({ length: 8 }, (_, n) => adm.chamar('PUT', `/ordens/${o.id}`, { ...o, descricao: `v${n}`, revisao: d.revisao })));
  assert.equal(r.filter((x) => x.status === 200).length, 1); assert.equal((await adm.chamar('GET', `/ordens/${o.id}`)).corpo.historico.length, d.historico.length + 1);
});

test('personalização vale na hora, preserva respostas antigas e controla revisão', async () => {
  const { config, revisaoConfig } = (await adm.chamar('GET', '/eu')).corpo; const { nicho: _n, ...p } = config;
  const nova = { ...p, marca: { ...p.marca, nome: 'Empresa Teste', cor: '#aa3300' }, campos: [...p.campos.filter((c: any) => c.chave !== 'qtd_cameras'), { chave: 'senha_wifi', rotulo: 'Rede do cliente', tipo: 'texto', obrigatorio: 'criar', tipos: ['vistoria'] }] };
  assert.equal((await adm.chamar('PUT', '/config', { revisao: revisaoConfig, config: nova })).status, 403, 'cliente não personaliza');
  const sup = await suporte(s.base, adm);
  assert.equal((await sup.chamar('PUT', '/config', { revisao: revisaoConfig, config: nova })).status, 200);
  assert.equal((await sup.chamar('PUT', '/config', { revisao: revisaoConfig, config: nova })).status, 409);
  assert.equal((await outro.chamar('GET', '/inicio')).corpo.marca.nome, 'Empresa Teste');
  assert.ok((await adm.chamar('POST', '/ordens', os({ tipo: 'vistoria' }))).corpo.campos['dados.senha_wifi']);
  const o = (await adm.chamar('GET', `/ordens/${ids.os}`)).corpo;
  await adm.chamar('POST', `/ordens/${ids.os}/status`, { para: 'em_atendimento', revisao: o.revisao });
  assert.equal((await adm.chamar('GET', `/ordens/${ids.os}`)).corpo.dados.qtd_cameras, 8);
  assert.equal((await sup.chamar('PUT', '/config', { revisao: 1, config: { ...nova, marca: { ...nova.marca, logo: 'data:image/svg+xml;base64,AAAA' } } })).status, 400);
});

test('expediente é do cliente e não congela o resto da configuração', async () => {
  const eu = async () => (await adm.chamar('GET', '/eu')).corpo, a = await eu(), novo = { dias: [5, 1, 1], inicio: '07:30', fim: '17:00' };
  assert.equal((await adm.chamar('PUT', '/expediente', { ...novo, fim: '06:00', revisao: a.revisaoConfig })).status, 400);
  assert.equal((await adm.chamar('PUT', '/expediente', { ...novo, revisao: a.revisaoConfig })).status, 200);
  assert.equal((await adm.chamar('PUT', '/expediente', { ...novo, revisao: a.revisaoConfig })).status, 409);
  const b = await eu(); assert.deepEqual([b.config.rastreio.dias, b.config.rastreio.inicio, b.config.rastreio.fim], [[1, 5], '07:30', '17:00']);
  assert.deepEqual({ ...b.config, rastreio: null }, { ...a.config, rastreio: null }); assert.equal(b.config.rastreio.retencaoDias, a.config.rastreio.retencaoDias);
  // Personalizar depois mantém o expediente que o cliente escolheu.
  const { nicho: _n, ...p } = b.config; assert.equal((await (await suporte(s.base, adm)).chamar('PUT', '/config', { revisao: b.revisaoConfig, config: { ...p, marca: { ...p.marca, nome: 'Empresa Teste 2' } } })).status, 200);
  const d = await eu(); assert.equal(d.config.marca.nome, 'Empresa Teste 2'); assert.equal(d.config.rastreio.inicio, '07:30');
});

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
test('fotos: só imagem, só quem pode ver, sem duplicar, e a conclusão cobra o mínimo', async () => {
  const o = os({ tipo: 'ponto_rede', tecnico_id: ids.tec, dados: {} }); await adm.chamar('POST', '/ordens', o);
  const c = (tipo: string, x: object = {}) => tec.chamar('POST', `/ordens/${o.id}/comandos`, { id: u(), tipo, em: new Date().toISOString(), ...x });
  await c('check_in');
  const foto = u(), r = `/ordens/${o.id}/anexos/${foto}`, q = `?tipo=foto&momento=antes&em=${new Date().toISOString()}`;
  assert.equal((await tec.enviar(r + q, new TextEncoder().encode('<svg onload=alert(1)>'))).status, 400);
  assert.equal((await outro.enviar(r + q, PNG)).status, 404);
  assert.equal((await tec.enviar(r + q, PNG)).status, 200);
  assert.equal((await tec.enviar(r + q, PNG)).corpo.anexos.length, 1);
  const img = await tec.baixar(r); assert.equal(img.headers.get('content-type'), 'image/png'); assert.equal((await img.arrayBuffer()).byteLength, PNG.length);
  assert.equal((await outro.baixar(r)).status, 404); assert.equal((await cliente(s.base).baixar(r)).status, 401);
  const e = (await adm.chamar('GET', '/eu')).corpo, { nicho: _n, ...p } = e.config;
  await (await suporte(s.base, adm)).chamar('PUT', '/config', { revisao: e.revisaoConfig, config: { ...p, conclusao: { assinatura: 'obrigatoria', fotosMinimas: 2 } } });
  const falta = await c('check_out', { dados: { servico_feito: 'ok' } }); assert.deepEqual(Object.keys(falta.corpo.campos).sort(), ['assinatura', 'fotos']);
  await tec.enviar(`/ordens/${o.id}/anexos/${u()}${q}`, PNG); await tec.enviar(`/ordens/${o.id}/anexos/${u()}?tipo=assinatura&legenda=Maria&em=${new Date().toISOString()}`, PNG);
  assert.equal((await c('check_out', { dados: { servico_feito: 'ok' } })).status, 200);
  assert.equal((await tec.enviar(`/ordens/${o.id}/anexos/${u()}${q}`, PNG)).status, 409);
  assert.equal((await tec.chamar('DELETE', r)).status, 409);
  const pacote = (await tec.chamar('GET', '/campo')).corpo; assert.ok(pacote.ordens.some((x: any) => x.id === o.id && x.anexos.length === 3)); assert.ok(!(await outro.chamar('GET', '/campo')).corpo.ordens.some((x: any) => x.id === o.id));
});

test('rastreio: aceita os dois formatos, descarta fora do expediente e respeita pausa e revogação', async () => {
  const dias = [0, 1, 2, 3, 4, 5, 6];
  const horario = async (r: object) => { const x = (await adm.chamar('GET', '/eu')).corpo; assert.equal((await adm.chamar('PUT', '/expediente', { revisao: x.revisaoConfig, dias, inicio: '08:00', fim: '18:00', ...r })).status, 200); };
  await horario({ dias, inicio: '00:00', fim: '23:59' });
  assert.equal((await tec.chamar('POST', '/rastreio/meu/conectar', {})).status, 400, 'exige ciência');
  const a = await tec.chamar('POST', '/rastreio/meu/conectar', { ciente: true }); assert.equal(a.status, 201);
  const id = a.corpo.credencial, gps = (corpo: string, tipo: string, q = '') => fetch(`${s.base}/api/gps${q}`, { method: 'POST', headers: { 'content-type': tipo }, body: corpo }).then((r) => r.status);
  const t = Date.now(), form = (seg: number, x = '') => gps(`id=${id}&timestamp=${Math.floor(t / 1000) - seg}&lat=-21.17&lon=-47.81&speed=10&batt=80&accuracy=8${x}`, 'application/x-www-form-urlencoded');
  assert.equal(await gps('id=0000000000000000000000000000000000000000&lat=1&lon=1', 'application/x-www-form-urlencoded'), 401);
  assert.equal(await form(120), 200); assert.equal(await form(120), 200);
  assert.equal(await gps(JSON.stringify({ device_id: id, location: { timestamp: new Date(t - 60e3).toISOString(), coords: { latitude: -21.18, longitude: -47.82, speed: 10, accuracy: 5 }, battery: { level: 0.5 } } }), 'application/json'), 200);
  const hist = async () => (await adm.chamar('GET', `/rastreio/historico?usuario=${ids.tec}&de=${new Date(t - 12 * 3600e3).toISOString()}&ate=${new Date(t + 3600e3).toISOString()}`)).corpo;
  let h = await hist(); assert.equal(h.posicoes.length, 2); assert.equal(h.posicoes[0].velocidade, 18.5); assert.equal(h.posicoes[1].velocidade, 36); assert.equal(h.posicoes[1].bateria, 50); assert.ok(h.metros > 1000);
  const eu = async () => (await adm.chamar('GET', '/rastreio/agora')).corpo.pessoas.find((x: any) => x.id === ids.tec);
  assert.equal((await eu()).estado, 'ao_vivo');
  assert.equal((await tec.chamar('POST', '/rastreio/meu/ajuste', { acao: 'pausar' })).corpo.situacao, 'pausa');
  await new Promise((r) => setTimeout(r, 1100));
  const agoraMesmo = () => gps(`id=${id}&timestamp=${Date.now()}&lat=-21.19&lon=-47.83`, 'application/x-www-form-urlencoded');
  assert.equal(await agoraMesmo(), 200); assert.equal((await hist()).posicoes.length, 2, 'pausa não grava'); assert.equal((await eu()).estado, 'pausa');
  await tec.chamar('POST', '/rastreio/meu/ajuste', { acao: 'encerrar' }); await agoraMesmo(); assert.equal((await hist()).posicoes.length, 3);
  // Expediente que nunca cobre agora: nada é gravado, nem com reenvio.
  const hora = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  await horario(hora < 12 ? { dias, inicio: '20:00', fim: '21:00' } : { dias, inicio: '02:00', fim: '03:00' });
  await agoraMesmo(); assert.equal((await hist()).posicoes.length, 3); assert.equal((await eu()).estado, 'fora');
  assert.equal((await tec.chamar('POST', '/rastreio/meu/ajuste', { acao: 'extra' })).corpo.situacao, 'extra'); await agoraMesmo(); assert.equal((await hist()).posicoes.length, 4);
  for (const r of ['/rastreio/agora', `/rastreio/historico?usuario=${ids.tec}`]) assert.equal((await tec.chamar('GET', r)).status, 403);
  await adm.chamar('DELETE', `/rastreio/aparelhos/${ids.tec}`); assert.equal(await agoraMesmo(), 401); assert.equal((await eu()).estado, 'sem_aparelho');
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

test('relatório e exportação contam o que aconteceu no período', async () => {
  const p = `de=${new Date(Date.now() - 864e5).toISOString()}&ate=${new Date(Date.now() + 864e5).toISOString()}`;
  const r = (await adm.chamar('GET', `/relatorio?${p}`)).corpo;
  assert.ok(r.geral.criadas >= 8); assert.ok(r.geral.concluidas >= 1); assert.equal(r.porResponsavel.reduce((s: number, x: any) => s + x.concluidas, 0), r.geral.concluidas); assert.equal(r.porResponsavel[0].nome, 'Técnico Um');
  assert.equal((await adm.chamar('GET', '/relatorio?de=2020-01-01T00:00:00Z&ate=2026-01-01T00:00:00Z')).status, 400);
  assert.equal((await adm.chamar('GET', `/exportar/ordens?${p}`)).corpo.itens.length, r.geral.criadas);
  for (const x of ['/relatorio', '/exportar/ordens', '/exportar/clientes', '/backup', '/suporte', '/central']) assert.equal((await tec.chamar('GET', x)).status === 403 || (await tec.chamar('GET', x)).status === 429, true, x);
});

test('listas continuam de onde pararam, sem pular nem repetir', async () => {
  for (const base of ['/ordens?status=&', '/clientes?']) {
    const tudo = (await adm.chamar('GET', `${base}tamanho=100`)).corpo.itens.map((x: any) => x.id), vistos: string[] = []; let d = '';
    for (let i = 0; i < 60; i++) { const r = (await adm.chamar('GET', `${base}tamanho=1&depois=${encodeURIComponent(d)}`)).corpo; vistos.push(...r.itens.map((x: any) => x.id)); if (!r.proximo) break; d = r.proximo; }
    assert.deepEqual(vistos, tudo); assert.ok(tudo.length >= 2);
  }
  const p = `de=${new Date(Date.now() - 864e5).toISOString()}&ate=${new Date(Date.now() + 864e5).toISOString()}`, e = (await adm.chamar('GET', `/exportar/ordens?${p}`)).corpo.itens;
  const r = (await adm.chamar('GET', `/exportar/ordens?${p}&depois=${encodeURIComponent(`${e[2].criado_em}|${e[2].numero}`)}`)).corpo.itens; assert.deepEqual(r.map((x: any) => x.numero), e.slice(3).map((x: any) => x.numero));
});

test('busca por pedaço de texto acompanha criação e edição da ordem', async () => {
  const o = os({ descricao: 'Trocar conector "BNC" do portão' }); assert.equal((await adm.chamar('POST', '/ordens', o)).status, 201);
  const acha = async (q: string) => (await adm.chamar('GET', `/ordens?status=&busca=${encodeURIComponent(q)}`)).corpo.itens.map((x: any) => x.id);
  assert.deepEqual(await acha('onector "bnc"'), [o.id]); assert.deepEqual(await acha('PORTAO'), [o.id]); assert.ok((await acha('jo')).includes(o.id)); assert.deepEqual(await acha('" OR busca:*'), []);
  assert.equal((await adm.chamar('PUT', `/ordens/${o.id}`, { ...o, descricao: 'Trocar fonte', revisao: 1 })).status, 200);
  assert.deepEqual(await acha('conector'), []); assert.deepEqual(await acha('car fon'), [o.id]);
});

test('busca de clientes acompanha cadastro, edição e importação', async () => {
  const id = u(), acha = async (q: string, x = '') => (await adm.chamar('GET', `/clientes?busca=${encodeURIComponent(q)}${x}`)).corpo.itens.map((c: any) => c.id), c = { nome: 'Óptica Ipê "Centro"', telefone: '(16) 97777-1234' };
  await adm.chamar('POST', '/clientes', { id, ...c }); for (const q of ['optica', 'IPÊ', 'e "cen', '977771234', '7-12']) assert.deepEqual(await acha(q), [id], q); assert.ok((await acha('ip')).includes(id)); assert.deepEqual(await acha('" OR busca:*'), []);
  await adm.chamar('PUT', `/clientes/${id}`, { nome: 'Relojoaria Sol', telefone: c.telefone, ativo: false }); assert.deepEqual(await acha('optica'), []); assert.deepEqual(await acha('relojo'), []); assert.deepEqual(await acha('relojo', '&arquivados=1'), [id]);
  const l = ['Quitanda A', 'Quitanda B'].map((nome) => ({ id: u(), localId: u(), nome })); await adm.chamar('POST', '/importar/clientes', { itens: l }); assert.deepEqual(await acha('quitanda'), l.map((x) => x.id));
});

test('celular que já tem tudo não baixa de novo', async () => {
  const a = (await tec.chamar('GET', '/campo')).corpo; assert.ok(a.config && a.ordens.length && a.marcaConfig && a.marcaOrdens);
  const igual = (await tec.chamar('GET', `/campo?config=${a.marcaConfig}&ordens=${a.marcaOrdens}`)).corpo; assert.deepEqual(Object.keys(igual).sort(), ['em', 'marcaConfig', 'marcaOrdens']);
  await adm.chamar('POST', '/ordens', os({ tecnico_id: ids.tec }));
  const novo = (await tec.chamar('GET', `/campo?config=${a.marcaConfig}&ordens=${a.marcaOrdens}`)).corpo; assert.equal(novo.config, undefined); assert.equal(novo.ordens.length, a.ordens.length + 1);
});

test('importação acha repetidos, aceita reenvio e busca longa não quebra', async () => {
  const l = (nome: string, x = {}) => ({ id: u(), localId: u(), nome, ...x });
  const itens = [l('PADARIA SÃO JOÃO'.toLowerCase().replace('padaria são joão', 'Padaria São João'), { telefone: '16 99999-0000' }), l("D'Ávila Ltda", { documento: '12.345.678/0001-90', endereco: 'Rua C, 5', cidade: 'Franca' }), l('Condomínio de nome bem comprido para passar do limite de busca')];
  const a = (await adm.chamar('POST', '/importar/clientes', { itens })).corpo; assert.equal(a.importados, 2); assert.deepEqual(a.repetidos, [itens[0]!.id]);
  await adm.chamar('POST', '/importar/clientes', { itens }); assert.equal((await adm.chamar('GET', "/clientes?busca=d'avila")).corpo.itens.length, 1);
  assert.equal((await adm.chamar('POST', '/importar/clientes', { itens: [l('Outro nome', { documento: '12345678000190' })] })).corpo.importados, 0);
  assert.equal((await adm.chamar('GET', `/clientes?busca=${encodeURIComponent('Condomínio de nome bem comprido para passar do limite de busca')}`)).corpo.itens.length, 1);
  const c = (await adm.chamar('GET', "/clientes?busca=d'avila")).corpo.itens[0]; assert.equal((await adm.chamar('GET', `/clientes/${c.id}`)).corpo.locais[0].endereco, 'Rua C, 5');
});

test('rotina de hora em hora não faz cópia sozinha', async () => {
  const r = await fetch(`${s.base}/cdn-cgi/handler/scheduled?cron=17+*+*+*+*&time=${Date.UTC(2026, 11, 23, 6, 17)}`); assert.equal(r.status, 200);
  const b = (await adm.chamar('GET', '/backup')).corpo; assert.equal(b.lista.length, 0); assert.equal(b.andamento, null);
});

test('backup baixado volta inteiro em um banco vazio', async () => {
  let r = (await adm.chamar('POST', '/backup', {})).corpo; for (let i = 0; !r.pronto && i < 20; i++) r = (await adm.chamar('POST', '/backup', { continuar: true })).corpo;
  assert.ok(r.pronto); const lista = (await adm.chamar('GET', '/backup')).corpo.lista; assert.equal(lista.length, 1);
  const indice = (await adm.chamar('GET', `/backup/${r.dia}/indice.json`)).corpo, tabelas: Record<string, any[]> = {};
  for (const x of indice.partes) tabelas[x.tabela] = [...(tabelas[x.tabela] ?? []), ...(await adm.chamar('GET', `/backup/${r.dia}/${x.nome}`)).corpo];
  const pasta = mkdtempSync(join(tmpdir(), 'volta-')), arq = join(pasta, 'b.json'); writeFileSync(arq, JSON.stringify({ ...indice, tabelas }));
  const roda = (cmd: string[]) => spawnSync(cmd[0]!, cmd.slice(1), { encoding: 'utf8', env: { ...process.env, CI: '1' } });
  roda(['npx', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--config', 'wrangler.gerado.json', '--persist-to', pasta]);
  const v = roda(['node', 'scripts/restaurar.mjs', arq, '--local', '--persist-to', pasta]); assert.equal(v.status, 0, v.stderr); assert.match(v.stdout, /Restaurado: \d+ registros conferidos/);
  assert.equal(roda(['node', 'scripts/restaurar.mjs', arq, '--local', '--persist-to', pasta]).status, 1, 'não escreve por cima de dados');
  // O sistema sobe sobre o banco restaurado e a pessoa entra com a mesma senha.
  const s2 = await subir(8797, { pasta }), a2 = cliente(s2.base);
  try { assert.equal((await a2.entrar(A, SA)).status, 200); const o = (await a2.chamar('GET', `/ordens/${ids.os}`)).corpo; assert.equal(o.dados.qtd_cameras, 8); assert.equal(o.cliente, 'Padaria São João'); } finally { s2.parar(); }
});

test('suporte entra só com autorização, com limites, e sai quando o cliente quer', async () => {
  const x = cliente(s.base); assert.equal((await x.chamar('POST', '/suporte/entrar', { token: '0'.repeat(48) })).status, 403);
  const a = (await adm.chamar('POST', '/suporte', { horas: 1 })).corpo, token = a.link.split('#')[1];
  assert.equal((await x.chamar('POST', '/suporte/entrar', { token })).status, 200); assert.equal((await x.chamar('GET', '/ordens')).status, 200);
  for (const [m, r, c] of [['POST', '/usuarios', {}], ['POST', `/usuarios/${ids.tec}/senha`, {}], ['POST', '/suporte', { horas: 72 }], ['GET', '/exportar/clientes'], ['PUT', '/central', {}]] as const) assert.equal((await x.chamar(m, r, c)).status, 403, r);
  assert.ok(!(await adm.chamar('GET', '/usuarios')).corpo.some((p: any) => p.nome === 'Suporte ArtiSys'));
  await adm.chamar('DELETE', '/suporte'); assert.equal((await x.chamar('GET', '/ordens')).status, 401); assert.equal((await x.chamar('POST', '/suporte/entrar', { token })).status, 403);
});

test('Central recebe só números e a chave errada não fica gravada', async () => {
  const boa = `campo_${'a'.repeat(32)}_${'b'.repeat(48)}`, ruim = `campo_${'a'.repeat(32)}_${'c'.repeat(48)}`;
  assert.equal((await adm.chamar('PUT', '/central', { chave: ruim })).status, 400); assert.equal((await adm.chamar('GET', '/central')).corpo.ligada, false);
  assert.equal((await adm.chamar('PUT', '/central', { chave: boa })).status, 200);
  const g = (await adm.chamar('GET', '/central')).corpo; assert.equal(g.ligada, true); assert.ok(!JSON.stringify(g).includes(boa));
  const e = central.recebidos.at(-1); assert.deepEqual(Object.keys(e).sort(), ['aparelhos', 'arquivosBytes', 'backupEm', 'bancoBytes', 'em', 'nicho', 'ordens30d', 'posicoes24h', 'url', 'usuarios', 'versao']);
  const antes = central.recebidos.length; await fetch(`${s.base}/cdn-cgi/handler/scheduled?cron=17+*+*+*+*`); await new Promise((r) => setTimeout(r, 800)); assert.equal(central.recebidos.length, antes + 1, 'a rotina de hora em hora envia');
});
