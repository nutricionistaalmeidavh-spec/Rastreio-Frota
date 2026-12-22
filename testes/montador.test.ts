// O montador no navegador, com a API da Cloudflare simulada: do combinado até o sistema instalado, que depois é ligado de verdade.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';

const TOKEN = 'token-de-teste-'.padEnd(40, 'x'), CONTA = 'a'.repeat(32), R = `/accounts/${CONTA}`, N = 'campo-aurora-seguranca';
const esperar = async (url: string, log: () => string) => { for (let i = 0; ; i++) { try { if ((await fetch(url)).ok) return; } catch { /* subindo */ } if (i > 120) throw new Error(log()); await new Promise((r) => setTimeout(r, 500)); } };
const ligar = (args: string[], cwd?: string) => { const p = spawn('npx', ['wrangler', 'dev', ...args], { stdio: 'pipe', detached: true, cwd }); let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d)); return { p, log: () => log }; };
const matar = (p?: ChildProcess) => { try { if (p) process.kill(-p.pid!); } catch { /* já parou */ } };

test('monta, publica e republica um cliente pelo painel', { timeout: 240_000 }, async () => {
  mkdirSync('test-results', { recursive: true });
  const pasta = mkdtempSync(join(tmpdir(), 'montador-')), banco = new DatabaseSync(':memory:'), n = { criados: 0, pedidos: [] as string[], arquivos: new Map<string, Buffer>(), manifesto: {} as any, versoes: [] as { meta: any; modulos: Record<string, string> }[], cron: null as any, r2: false, falhar: '' };
  const nuvem = createServer(async (q, r) => {
    const partes: Buffer[] = []; for await (const x of q) partes.push(x as Buffer); const bruto = Buffer.concat(partes), rota = q.url!.split('?')[0]!, m = q.method!; n.pedidos.push(`${m} ${rota}`);
    const sair = (result: unknown, status = 200) => { r.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ success: status < 400, result, errors: status < 400 ? [] : [{ code: status, message: 'simulado' }] })); }, json = () => JSON.parse(bruto.toString()), forma = () => new Response(bruto, { headers: { 'content-type': q.headers['content-type']! } }).formData();
    const envio = rota === `${R}/workers/assets/upload`; if (q.headers.authorization !== `Bearer ${envio ? 'jwt-envio' : TOKEN}`) return sair(null, 401);
    if (n.falhar && rota.endsWith(n.falhar)) { n.falhar = ''; return sair(null, 500); }
    if (rota === '/user/tokens/verify') return sair({ status: 'active' }); if (rota === '/accounts') return sair([{ id: CONTA, name: 'Conta da Aurora' }, { id: 'b'.repeat(32), name: 'Outra conta' }]);
    if (rota === `${R}/d1/database`) { if (m === 'GET') return sair(n.criados ? [{ name: N, uuid: 'd1-aurora' }] : []); n.criados++; return sair({ name: N, uuid: 'd1-aurora' }); }
    if (rota === `${R}/d1/database/d1-aurora/query`) { const { sql, params } = json(); if (params) return sair([{ results: banco.prepare(sql).all(...params) }]); if (/^SELECT/.test(sql)) return sair([{ results: banco.prepare(sql).all() }]); banco.exec(sql); return sair([{ results: [] }]); }
    if (rota.startsWith(`${R}/r2/buckets`)) { if (m === 'POST') n.r2 = true; return n.r2 ? sair({}) : sair(null, 404); }
    if (rota.endsWith('/assets-upload-session')) { n.manifesto = json().manifest; const faltam = [...new Set(Object.values<any>(n.manifesto).map((x) => x.hash as string))].filter((h) => !n.arquivos.has(h)), meio = Math.ceil(faltam.length / 2); return sair({ jwt: faltam.length ? 'jwt-envio' : 'jwt-fim', buckets: faltam.length ? [faltam.slice(0, meio), faltam.slice(meio)] : [] }); }
    if (envio) { for (const [h, f] of await forma()) n.arquivos.set(h, Buffer.from(await (f as File).text(), 'base64')); const fim = Object.values<any>(n.manifesto).every((x) => n.arquivos.has(x.hash)); return sair(fim ? { jwt: 'jwt-fim' } : {}, fim ? 201 : 202); }
    if (rota === `${R}/workers/scripts/${N}/settings`) return n.versoes.length ? sair({ bindings: n.versoes.flatMap((v) => v.meta.bindings) }) : sair(null, 404);
    if (rota === `${R}/workers/scripts/${N}` && m === 'PUT') { const f = await forma(), modulos: Record<string, string> = {}; for (const [k, v] of f) if (k !== 'metadata') modulos[k] = await (v as File).text(); n.versoes.push({ meta: JSON.parse(await (f.get('metadata') as File).text()), modulos }); return sair({}); }
    if (rota.endsWith('/schedules')) { n.cron = json(); return sair({}); } if (rota === `${R}/workers/subdomain`) return m === 'GET' ? sair(null, 404) : sair(json()); if (rota === `${R}/workers/scripts/${N}/subdomain`) return sair({});
    sair(null, 404);
  }).listen(8798);
  const cfg = 'wrangler.central.teste.json'; writeFileSync(cfg, JSON.stringify({ ...JSON.parse(readFileSync('wrangler.central.json', 'utf8')), vars: { CLOUDFLARE_API: 'http://localhost:8798', CHAVE_COFRE: 'c'.repeat(40) } }));
  const args = ['--config', cfg, '--persist-to', pasta]; let c: ReturnType<typeof ligar> | undefined, i: ReturnType<typeof ligar> | undefined;
  const nav = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  try {
    execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', ...args], { stdio: 'pipe', env: { ...process.env, CI: '1' } });
    c = ligar(['--port', '8797', '--inspector-port', '9797', ...args]); const base = 'http://localhost:8797/api/owner/campo/montador'; await esperar(base, c.log);
    assert.equal((await fetch(`${base}/pacote/pacote.json`)).headers.get('content-type')?.includes('json'), false, 'o pacote não é servido');
    const ctx = await nav.newContext({ viewport: { width: 1360, height: 900 }, locale: 'pt-BR' }), p = await ctx.newPage(), erros: string[] = [], b = (x: string) => p.getByRole('button', { name: x, exact: true }), previa = p.getByRole('region', { name: 'Prévia' }); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => erros.push(e.message)); p.on('dialog', (d) => void d.accept());
    // O cadastro da instalação e a chave são do painel, fora deste repositório.
    const chaves: string[] = []; await ctx.route(/\/api\/owner\/campo(\/[0-9a-f]{32}\/chave)?$/, (r) => { chaves.push(r.request().url().split('/campo')[1]!); return r.fulfill({ status: 201, json: { id: 'd'.repeat(32), chave: `campo_${'d'.repeat(32)}_${'e'.repeat(48)}` } }); }); await ctx.route('**/no-ar', (r) => r.fulfill({ json: { ok: true } }));
    await p.goto(base); await p.getByRole('heading', { name: 'Ligue o montador à Cloudflare' }).waitFor(); await p.getByLabel('Código de acesso da Cloudflare').fill('errado'.padEnd(40, 'z')); await b('Ligar').click(); await p.getByText('não reconheceu esse acesso').waitFor();
    await p.getByLabel('Código de acesso da Cloudflare').fill(TOKEN); await p.screenshot({ path: 'test-results/19-montador-ligar.png' }); await b('Ligar').click(); await p.getByText('Ligado à Cloudflare.').waitFor();

    await b('Montar novo cliente').click(); await p.getByLabel('Nome da empresa').fill('Aurora Segurança'); await p.getByLabel('Plano').selectOption('Profissional'); await b('Criar e definir').click(); await p.getByRole('heading', { name: 'Aurora Segurança' }).waitFor();
    await p.getByLabel('Cor principal').fill('#0f766e'); await p.getByLabel('Logo').setInputFiles('web/public/icone.png'); await previa.locator('.marca img').waitFor();
    await p.getByRole('tab', { name: 'Campos' }).click(); await b('Criar campo').click(); await p.getByLabel('Nome do campo').fill('Altura da instalação'); await b('Pronto').click(); await previa.getByText(/Altura da instalação/).waitFor();
    await p.getByRole('tab', { name: 'Marca' }).click(); await p.getByLabel('Conta Cloudflare do cliente').selectOption({ label: 'Conta da Aurora' }); assert.ok(await b('Publicar').isDisabled(), 'só publica o que está salvo'); await p.waitForTimeout(300); await p.screenshot({ path: 'test-results/20-montador.png', fullPage: true });
    await b('Salvar').click(); await p.getByText('Cliente salvo').waitFor();

    // Cai no meio e continua de onde parou, sem criar nada em dobro.
    n.falhar = '/schedules'; await b('Publicar').click(); await p.getByText(/Não consegui ligar a rotina/).waitFor(); await b('Tentar de novo').click(); await p.getByText('Em dia, na versão').waitFor();
    const convite = await p.locator('.convite pre').innerText(); assert.match(convite, new RegExp(`https://${N}\\.aurora-seguranca-campo\\.workers\\.dev`)); await p.waitForTimeout(300); await p.screenshot({ path: 'test-results/21-montador-publicado.png', fullPage: true });
    assert.equal(n.criados, 1); assert.ok(n.r2); assert.deepEqual(n.cron, [{ cron: '17 * * * *' }]);
    const segredos = n.versoes.flatMap((v) => v.meta.bindings).filter((x: any) => x.type === 'secret_text'); assert.deepEqual(segredos.map((x: any) => x.name).sort(), ['CODIGO_PRIMEIRO_ACESSO', 'SEGREDO_SENHAS'], 'cada segredo nasce uma vez só'); assert.ok(convite.includes(segredos.find((x: any) => x.name === 'CODIGO_PRIMEIRO_ACESSO').text));
    for (const v of n.versoes) assert.ok(v.meta.keep_bindings.includes('secret_text'));
    for (const [k, v] of Object.entries<any>(n.manifesto)) assert.equal(createHash('sha256').update(n.arquivos.get(v.hash)!).digest('hex'), createHash('sha256').update(readFileSync(`dist${k}`)).digest('hex'), k);
    assert.equal(JSON.parse((banco.prepare("SELECT json FROM manutencao WHERE chave = 'central'").get() as any).json).chave.slice(0, 6), 'campo_');

    // Mudança depois da entrega.
    await p.reload(); await p.getByLabel('Cor principal').fill('#aa3300'); await b('Salvar').click(); await p.getByText('Há mudanças salvas que o cliente ainda não recebeu.').waitFor(); await b('Publicar de novo').click(); await p.getByText('Em dia, na versão').waitFor();
    assert.equal(await p.locator('.convite').count(), 0); assert.deepEqual(chaves, ['', `/${'d'.repeat(32)}/chave`], 'só a primeira publicação gera chave'); assert.equal(segredos.length, n.versoes.flatMap((v) => v.meta.bindings).filter((x: any) => x.type === 'secret_text').length);
    await p.setViewportSize({ width: 390, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await b('Clientes').click(); await p.getByText('Câmeras e segurança, em dia').waitFor(); await p.waitForTimeout(500); await p.screenshot({ path: 'test-results/22-montador-clientes.png' });
    assert.deepEqual(erros, []);
    const guardado = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', ...args, '--json', '--command', 'SELECT valor FROM cofre'], { stdio: 'pipe' }).toString(); assert.ok(!guardado.includes(TOKEN) && !guardado.includes(btoa(TOKEN)), 'o acesso fica cifrado');

    // O que foi enviado funciona de verdade, com a marca combinada.
    const inst = join(pasta, 'instalado'), v = n.versoes.at(-1)!; mkdirSync(join(inst, 'migrations'), { recursive: true }); for (const [k, x] of Object.entries(v.modulos)) writeFileSync(join(inst, k), x);
    for (const m of JSON.parse(readFileSync('dist-central/pacote/pacote.json', 'utf8')).migracoes) writeFileSync(join(inst, 'migrations', m.nome), m.sql);
    writeFileSync(join(inst, 'wrangler.json'), JSON.stringify({ name: N, main: 'worker.js', no_bundle: true, find_additional_modules: true, rules: [{ type: 'ESModule', globs: ['**/*.js'] }], compatibility_date: v.meta.compatibility_date, vars: Object.fromEntries(segredos.map((x: any) => [x.name, x.text])), d1_databases: [{ binding: 'DB', database_name: N, database_id: 'x', migrations_dir: 'migrations' }] }));
    const wr = join(process.cwd(), 'node_modules/.bin/wrangler'); execFileSync(wr, ['d1', 'migrations', 'apply', 'DB', '--local'], { cwd: inst, stdio: 'pipe', env: { ...process.env, CI: '1' } });
    const pi = spawn(wr, ['dev', '--port', '8796', '--inspector-port', '9796'], { cwd: inst, stdio: 'pipe', detached: true }); let li = ''; pi.stdout.on('data', (d) => (li += d)); pi.stderr.on('data', (d) => (li += d)); i = { p: pi, log: () => li };
    await esperar('http://localhost:8796/api/saude', i.log); assert.deepEqual(await (await fetch('http://localhost:8796/api/saude')).json(), { ok: true, configurado: true });
    const ini = await (await fetch('http://localhost:8796/api/inicio')).json() as any; assert.equal(ini.marca.nome, 'Aurora Segurança'); assert.equal(ini.marca.cor, '#aa3300'); assert.equal(ini.primeiroAcesso, true);
  } catch (e) { for (const x of nav.contexts()) for (const pg of x.pages()) await pg.screenshot({ path: 'test-results/falha-montador.png' }).catch(() => {}); console.error(c?.log().slice(-1500)); throw e;
  } finally { await nav.close(); matar(c?.p); matar(i?.p); nuvem.close(); nuvem.closeAllConnections(); rmSync(cfg, { force: true }); rmSync(pasta, { recursive: true, force: true }); }
});
