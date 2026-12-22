// Três anos de uso fictício: 20 mil ordens, 4 mil clientes, 15 técnicos e 700 mil posições.
// Cada tela tem um teto de linhas lidas. Consulta que voltar a percorrer a tabela inteira reprova aqui.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const uid = (k: number, n: string) => `printf('%08x-0000-4000-8000-%012x',${k},${n})`, seq = (n: number) => `WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM s WHERE n<${n})`;
const atras = (min: string) => `strftime('%Y-%m-%dT%H:%M:%fZ','now','-'||(${min})||' minutes')`, ANTIGO = "'2024-01-01T00:00:00.000Z'", hash = (s: string) => createHash('sha256').update(s).digest('hex');
const TEC = '00000002-0000-4000-8000-000000000001', ADM = '00000002-0000-4000-8000-00000000000f', CEL = 'a'.repeat(40);

function encher(arquivo: string) {
  const db = new DatabaseSync(arquivo), dado = `'{"servico":"Troca de duas câmeras, ajuste de foco e teste de gravação","qtd_cameras":8}'`;
  db.exec(`BEGIN;
  INSERT INTO equipes ${seq(3)} SELECT ${uid(1, 'n')},'Equipe '||n,1,${ANTIGO} FROM s;
  INSERT INTO usuarios(id,nome,email,perfil,equipe_id,senha_sal,senha_hash,criado_em) ${seq(15)} SELECT ${uid(2, 'n')},'Técnico '||n,'t'||n||'@exemplo.com',CASE n WHEN 15 THEN 'admin' ELSE 'tecnico' END,${uid(1, '1+n%3')},'a','b',${ANTIGO} FROM s;
  INSERT INTO clientes(id,nome,busca,telefone,ativo,criado_em) ${seq(4000)} SELECT ${uid(3, 'n')},'Cliente '||n,'cliente '||n||' 16999'||n,'16999'||n,1,${ANTIGO} FROM s;
  INSERT INTO locais(id,cliente_id,apelido,endereco,cidade) ${seq(4000)} SELECT ${uid(4, 'n')},${uid(3, 'n')},'Principal','Rua '||n,'Ribeirão Preto' FROM s;
  INSERT INTO ordens(id,numero,cliente_id,local_id,tipo,status,descricao,dados,busca,tecnico_id,inicio_previsto,fim_previsto,iniciada_em,concluida_em,criado_por,criado_em,atualizado_em)
    ${seq(20000)} SELECT ${uid(5, 'n')},n,${uid(3, '1+n%4000')},${uid(4, '1+n%4000')},CASE n%2 WHEN 0 THEN 'instalacao' ELSE 'manutencao' END,
    CASE WHEN n>19800 THEN CASE n%3 WHEN 0 THEN 'aberta' ELSE 'agendada' END WHEN n%25=0 THEN 'cancelada' ELSE 'concluida' END,'Verificar câmeras do pátio',${dado},'cliente '||(1+n%4000)||' rua '||(1+n%4000),${uid(2, '1+n%15')},
    CASE WHEN n>19800 AND n%3=0 THEN NULL ELSE ${atras('(20000-n)*78-14000')} END,CASE WHEN n>19800 AND n%3=0 THEN NULL ELSE ${atras('(20000-n)*78-14090')} END,
    CASE WHEN n<=19800 THEN ${atras('(20000-n)*78-14000')} END,CASE WHEN n<=19800 AND n%25<>0 THEN ${atras('(20000-n)*78-13900')} END,${uid(2, '15')},${atras('(20000-n)*78+3000')},${ANTIGO} FROM s;
  INSERT INTO ordem_eventos(ordem_id,usuario_id,tipo,de,para,em) SELECT o.id,o.tecnico_id,e.t,'x',o.status,COALESCE(o.iniciada_em,o.criado_em) FROM ordens o,(SELECT 'criada' t UNION ALL SELECT 'a_caminho' UNION ALL SELECT 'check_in' UNION ALL SELECT 'salvar' UNION ALL SELECT 'check_out') e;
  INSERT INTO anexos(id,ordem_id,tipo,momento,formato,tamanho,criado_por,criado_em) ${seq(60000)} SELECT ${uid(6, 'n')},${uid(5, '1+n%20000')},'foto','antes','image/jpeg',350000,${uid(2, '1')},${ANTIGO} FROM s;
  INSERT INTO dispositivos(id,credencial_hash,usuario_id,criado_em) ${seq(14)} SELECT ${uid(7, 'n')},'h'||n,${uid(2, 'n')},${ANTIGO} FROM s;
  UPDATE dispositivos SET credencial_hash='${hash(CEL)}' WHERE usuario_id='${TEC}';
  INSERT INTO posicoes(usuario_id,em,lat,lng,velocidade,precisao,bateria) WITH RECURSIVE d(d) AS (SELECT 0 UNION ALL SELECT d+1 FROM d WHERE d<77),m(m) AS (SELECT 0 UNION ALL SELECT m+1 FROM m WHERE m<599),u(u) AS (SELECT 1 UNION ALL SELECT u+1 FROM u WHERE u<15)
    SELECT ${uid(2, 'u')},${atras('d*1440+m')},-21.17+m*0.0001,-47.81,30.5,9,72 FROM u,d,m;
  COMMIT`);
  for (const [t, u] of [['tec', TEC], ['adm', ADM]]) db.prepare('INSERT INTO sessoes(id_hash,usuario_id,expira_em) VALUES(?,?,?)').run(hash(t!), u!, new Date(Date.now() + 864e5).toISOString());
  const t = db.prepare('SELECT page_count*page_size n FROM pragma_page_count,pragma_page_size').get() as { n: number }, n = db.prepare('SELECT COUNT(*) n FROM ordens').get() as { n: number }; db.close();
  assert.equal(n.n, 20000); return t.n;
}

/** A mesma conta, feita direto no arquivo do banco, sem índice nem total guardado. */
function conferir(arquivo: string, de: string, ate: string) {
  const db = new DatabaseSync(arquivo, { readOnly: true }), n = (sql: string) => Object.values(db.prepare(sql).get(de, ate) as object)[0] as number, f = "FROM ordens WHERE status='concluida' AND concluida_em>=? AND concluida_em<?";
  const r: Record<string, number> = { criadas: n('SELECT COUNT(*) FROM ordens WHERE criado_em>=? AND criado_em<?'), concluidas: n(`SELECT COUNT(*) ${f}`), canceladas: n("SELECT COUNT(DISTINCT h.ordem_id) FROM ordem_eventos h JOIN ordens o ON o.id=h.ordem_id WHERE h.para='cancelada' AND h.em>=? AND h.em<? AND o.status='cancelada'"), comAgenda: n(`SELECT COUNT(*) ${f} AND inicio_previsto IS NOT NULL AND iniciada_em IS NOT NULL`),
    atrasadas: n(`SELECT COUNT(*) ${f} AND julianday(iniciada_em)-julianday(inicio_previsto)>15.0/1440`), minutos: n(`SELECT AVG((julianday(concluida_em)-julianday(iniciada_em))*1440) ${f} AND concluida_em>iniciada_em`), maiorCliente: n(`SELECT MAX(c) FROM (SELECT COUNT(*) c ${f} GROUP BY cliente_id)`) };
  db.close(); return r;
}

test('cada tela lê pouco, mesmo com três anos de dados', { timeout: 300_000 }, async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'volume-')), cfg = join(process.cwd(), 'wrangler.medidor.json'), g = JSON.parse(readFileSync('wrangler.gerado.json', 'utf8'));
  writeFileSync(cfg, JSON.stringify({ ...g, main: 'testes/medidor.ts' })); writeFileSync('.dev.vars', `CODIGO_PRIMEIRO_ACESSO=x\nSEGREDO_SENHAS=${'x'.repeat(40)}\nCENTRAL_URL=http://localhost:8799\n`);
  const args = ['--config', cfg, '--persist-to', pasta], porta = 8793, base = `http://localhost:${porta}/api`; let p: ReturnType<typeof spawn> | undefined;
  try {
    execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', ...args], { stdio: 'pipe', env: { ...process.env, CI: '1' } });
    const arq = readdirSync(pasta, { recursive: true, encoding: 'utf8' }).find((x) => /d1.*[0-9a-f]{64}\.sqlite$/.test(x))!, bytes = encher(join(pasta, arq));
    p = spawn('npx', ['wrangler', 'dev', '--port', String(porta), '--inspector-port', '9793', ...args], { stdio: 'ignore', detached: true });
    for (let i = 0; ; i++) { try { if ((await fetch(`${base}/saude`)).ok) break; } catch { /* subindo */ } if (i > 120) throw new Error('não subiu'); await new Promise((r) => setTimeout(r, 500)); }
    const d = (x: number) => new Date(Date.now() + x * 864e5).toISOString(), linhas: Record<string, string>[] = [], estouros: string[] = [];
    const ver = async (nome: string, teto: number, rota: string, quem = 'adm') => {
      const r = await fetch(base + rota, { headers: { cookie: `__Host-sessao=${quem}` } }), t = await r.text(), l = Number(r.headers.get('x-lidas')); assert.equal(r.status, 200, `${nome}: ${t.slice(0, 200)}`);
      linhas.push({ tela: nome, lidas: String(l), teto: String(teto), KB: (t.length / 1024).toFixed(1) }); if (l > teto) estouros.push(`${nome}: ${l} > ${teto}`); return JSON.parse(t);
    };
    await ver('início: totais', 500, '/resumo'); await ver('início: hoje', 2500, `/agenda?de=${d(0)}&ate=${d(1)}`); await ver('agenda: semana', 2500, `/agenda?de=${d(-2)}&ate=${d(5)}`); await ver('agenda: um ano atrás', 2500, `/agenda?de=${d(-372)}&ate=${d(-365)}`);
    await ver('ordens em andamento', 1500, '/ordens?status=abertas'); await ver('ordens atrasadas', 1000, '/ordens?status=atrasadas'); await ver('todas as ordens', 300, '/ordens?status='); await ver('todas, bem lá no fim', 300, '/ordens?status=&depois=5000'); await ver('concluídas', 300, '/ordens?status=concluida');
    assert.equal((await ver('busca', 400, '/ordens?status=&busca=cliente%2077')).itens.length, 25); await ver('uma ordem', 60, '/ordens/00000005-0000-4000-8000-000000000064');
    await ver('clientes', 60, '/clientes'); assert.equal((await ver('busca de clientes', 1000, '/clientes?busca=cliente%2077')).itens.length, 11, 'o 77 e do 770 ao 779'); assert.equal((await ver('busca, termo comum', 1000, '/clientes?busca=cliente')).itens.length, 25); await ver('busca, nada encontrado', 50, '/clientes?busca=xyzxyz'); await ver('mapa ao vivo', 400, '/rastreio/agora');
    assert.ok((await ver('trajeto do dia', 1500, `/rastreio/historico?usuario=${TEC}&de=${d(-1)}&ate=${d(0)}`)).posicoes.length > 500);
    await ver('relatório do mês', 6000, `/relatorio?de=${d(-30)}&ate=${d(0)}`);
    const DE = d(-365), ATE = d(0), ano = `/relatorio?de=${DE}&ate=${ATE}`, frio = await ver('relatório do ano, 1ª vez', 40000, ano), quente = await ver('relatório do ano, demais', 6000, ano);
    assert.deepEqual(quente, frio, 'guardado é igual ao contado'); const certo = conferir(join(pasta, arq), DE, ATE);
    for (const k of ['criadas', 'concluidas', 'canceladas', 'atrasadas', 'comAgenda']) assert.equal(frio.geral[k], certo[k], k); assert.ok(Math.abs(frio.geral.minutos - certo.minutos) < 1e-6);
    for (const k of ['porResponsavel', 'porTipo']) assert.equal(frio[k].reduce((n: number, x: any) => n + x.concluidas, 0), certo.concluidas, k); assert.equal(frio.porCliente.length, 10); assert.equal(frio.porCliente[0].concluidas, certo.maiorCliente);
    // Reabrir uma ordem de mês fechado muda o relatório na hora, e só aquele mês é recontado.
    const velha = '00000005-0000-4000-8000-' + (17001).toString(16).padStart(12, '0'), h = { cookie: '__Host-sessao=adm', origin: `http://localhost:${porta}`, 'content-type': 'application/json' }, o = await (await fetch(`${base}/ordens/${velha}`, { headers: h })).json() as any; assert.equal(o.status, 'concluida');
    assert.equal((await fetch(`${base}/ordens/${velha}/status`, { method: 'POST', headers: h, body: JSON.stringify({ para: 'em_atendimento', revisao: o.revisao }) })).status, 200);
    const depois = await ver('relatório do ano, após reabrir OS antiga', 9000, ano); assert.equal(depois.geral.concluidas, frio.geral.concluidas - 1); assert.equal(depois.geral.criadas, frio.geral.criadas); await ver('exportar ordens (parte)', 4000, `/exportar/ordens?de=${d(-365)}&ate=${d(0)}`);
    await ver('Central: 1ª vez no dia', 80000, '/central'); await ver('Central: demais', 40, '/central');
    const campo = await ver('técnico: 1ª vez', 600, '/campo', 'tec'); assert.ok(campo.ordens.length > 5);
    const de = await ver('técnico: nada mudou', 600, `/campo?config=${campo.marcaConfig}&ordens=${campo.marcaOrdens}`, 'tec'); assert.equal(de.ordens, undefined);
    const cookie = { cookie: '__Host-sessao=adm', origin: `http://localhost:${porta}`, 'content-type': 'application/json' }, eu = await (await fetch(`${base}/eu`, { headers: cookie })).json() as any, { nicho: _n, ...c } = eu.config;
    await fetch(`${base}/config`, { method: 'PUT', headers: cookie, body: JSON.stringify({ revisao: eu.revisaoConfig, config: { ...c, rastreio: { ...c.rastreio, dias: [0, 1, 2, 3, 4, 5, 6], inicio: '00:00', fim: '23:59' } } }) });
    const gps = async (n: number) => { const r = await fetch(`${base}/gps`, { method: 'POST', body: new URLSearchParams({ id: CEL, timestamp: String(Math.floor(Date.now() / 1000) + n), lat: '-21.1', lon: '-47.8' }) }); assert.equal(r.status, 200); return Number(r.headers.get('x-gravadas')); };
    await gps(1); assert.equal(await gps(2), 1, 'cada posição grava uma linha só');
    console.table(linhas); console.log(`banco: ${(bytes / 1e6).toFixed(0)} MB`); assert.deepEqual(estouros, []);
  } finally { try { if (p) process.kill(-p.pid!); } catch { /* já parou */ } rmSync(pasta, { recursive: true, force: true }); rmSync(cfg, { force: true }); }
});
