// O caminho padrão: publicar pelo painel na conta da ArtiSys, sem acesso guardado. O instalador roda de verdade contra uma API simulada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';

const TOKEN = 'token-do-build'.padEnd(40, 'x'), CONTA = 'a'.repeat(32), R = `/accounts/${CONTA}`, N = 'campo-aurora';
test('publica na conta da ArtiSys pelo painel', { timeout: 180_000 }, async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'instalador-')), cfgCentral = JSON.parse(readFileSync('wrangler.central.json', 'utf8')), idCentral = cfgCentral.d1_databases[0].database_id, cfg = 'wrangler.instalador.teste.json', args = ['--config', cfg, '--persist-to', pasta];
  const cliente = new DatabaseSync(':memory:'), n = { criados: 0, gatilhos: 0, versoes: [] as any[], dominio: '', falhar: true, saida: '' }; let central: DatabaseSync;
  const rodar = () => execFile('node', ['scripts/instalar.ts'], { env: { ...process.env, CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: CONTA, CLOUDFLARE_API: 'http://localhost:8794' } }, (_e, a, b) => { n.saida += a + b; });
  const nuvem = createServer(async (q, r) => {
    const partes: Buffer[] = []; for await (const x of q) partes.push(x as Buffer); const bruto = Buffer.concat(partes), rota = q.url!.split('?')[0]!, m = q.method!, json = () => JSON.parse(bruto.toString());
    const sair = (result: unknown, status = 200) => { r.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ success: status < 400, result, errors: status < 400 ? [] : [{ code: status, message: 'simulado' }] })); };
    if (rota === '/gatilho') { n.gatilhos++; rodar(); return sair({ build_uuid: 'x' }); }
    if (![`Bearer ${TOKEN}`, 'Bearer jwt-envio'].includes(q.headers.authorization ?? '')) return sair(null, 401);
    if (rota === '/accounts') return sair([{ id: CONTA, name: 'ArtiSys' }]);
    const bd = rota.match(/\/d1\/database\/([\w-]+)\/query$/)?.[1]; if (bd) { const db = bd === idCentral ? central : cliente, { sql, params } = json(); if (params || /^SELECT/.test(sql)) return sair([{ results: db.prepare(sql).all(...(params ?? [])) }]); db.exec(sql); return sair([{ results: [] }]); }
    if (rota === `${R}/d1/database`) { if (m === 'GET') return sair(n.criados ? [{ name: N, uuid: 'd1-aurora' }] : []); n.criados++; return sair({ name: N, uuid: 'd1-aurora' }); }
    if (rota.startsWith(`${R}/r2/buckets`)) return sair({});
    if (rota.endsWith('/assets-upload-session')) return sair({ jwt: 'jwt-envio', buckets: [Object.values<any>(json().manifest).map((x) => x.hash)] }); if (rota.endsWith('/assets/upload')) return sair({ jwt: 'jwt-fim' }, 201);
    if (rota === `${R}/workers/scripts/${N}/settings`) return n.versoes.length ? sair({ bindings: n.versoes.flatMap((v) => v.bindings) }) : sair(null, 404);
    if (rota === `${R}/workers/scripts/${N}` && m === 'PUT') { if (n.falhar) { n.falhar = false; return sair(null, 500); } const f = await new Response(bruto, { headers: { 'content-type': q.headers['content-type']! } }).formData(); n.versoes.push(JSON.parse(await (f.get('metadata') as File).text())); return sair({}); }
    if (rota === `${R}/workers/domains`) { n.dominio = json().hostname; return sair({}); } if (rota === `${R}/workers/subdomain`) return sair({ subdomain: 'artisys' });
    sair({});
  }).listen(8794);
  writeFileSync(cfg, JSON.stringify({ ...cfgCentral, vars: { GATILHO_INSTALADOR: 'http://localhost:8794/gatilho' } }));
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', ...args], { stdio: 'pipe', env: { ...process.env, CI: '1' } });
  const arq = execFileSync('find', [pasta, '-name', '*.sqlite', '-not', '-name', 'metadata.sqlite']).toString().trim().split('\n')[0]!; central = new DatabaseSync(arq); central.exec('PRAGMA busy_timeout = 5000');
  const w = spawn('npx', ['wrangler', 'dev', '--port', '8793', '--inspector-port', '9793', ...args], { stdio: 'pipe', detached: true }); let log = ''; w.stdout.on('data', (d) => (log += d)); w.stderr.on('data', (d) => (log += d));
  const nav = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  try {
    const base = 'http://localhost:8793/api/owner/campo/montador'; for (let i = 0; ; i++) { try { if ((await fetch(base)).ok) break; } catch { /* subindo */ } if (i > 100) throw new Error(log); await new Promise((r) => setTimeout(r, 500)); }
    const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' }), p = await ctx.newPage(), b = (x: string) => p.getByRole('button', { name: x, exact: true }), erros: string[] = []; p.setDefaultTimeout(25_000); p.on('pageerror', (e) => erros.push(e.message));
    await ctx.route(/\/api\/owner\/campo(\/[0-9a-f]{32}\/chave)?$/, (r) => r.fulfill({ status: 201, json: { id: 'd'.repeat(32), chave: `campo_${'d'.repeat(32)}_${'e'.repeat(48)}` } })); await ctx.route('**/no-ar', (r) => r.fulfill({ json: { ok: true } }));
    await p.goto(base); await b('Montar novo cliente').click(); await p.getByLabel('Nome da empresa').fill('Aurora'); await b('Criar e definir').click(); await p.getByText('O cliente não precisa criar conta em lugar nenhum.').waitFor();
    await b('Publicar').click(); await p.getByText(/Não consegui instalar o sistema/).waitFor(); await p.screenshot({ path: 'test-results/23-montador-falha.png', fullPage: true });
    await b('Tentar de novo').click(); await p.getByText('Em dia, na versão').waitFor(); const msg = await p.locator('.convite pre').innerText(); await p.waitForTimeout(400); await p.screenshot({ path: 'test-results/24-montador-artisys.png', fullPage: true });
    assert.match(msg, /https:\/\/campo-aurora\.artisys\.dev/); assert.equal(n.dominio, 'campo-aurora.artisys.dev'); assert.equal(n.criados, 1); assert.equal(n.gatilhos, 2);
    const seg = n.versoes[0].bindings.filter((x: any) => x.type === 'secret_text'); assert.deepEqual(seg.map((x: any) => x.name).sort(), ['CODIGO_PRIMEIRO_ACESSO', 'SEGREDO_SENHAS']); assert.ok(msg.includes(seg.find((x: any) => x.name === 'CODIGO_PRIMEIRO_ACESSO').text)); assert.ok(!n.saida.includes(seg[0].text) && !n.saida.includes(seg[1].text), 'segredo não sai no registro do build');
    const c = central.prepare('SELECT * FROM clientes').get() as any; assert.equal(c.fila, null); assert.equal(c.chave, null, 'a chave da Central não fica guardada'); assert.equal(c.publicada_revisao, c.revisao);
    await b('Publicar de novo').click(); await p.getByText(/Leva cerca de 2 minutos/).waitFor(); await p.getByText('Em dia, na versão').waitFor(); await p.getByText(/Leva cerca de 2 minutos/).waitFor({ state: 'detached' }); assert.equal(n.versoes[1].bindings.filter((x: any) => x.name === 'SEGREDO_SENHAS').length, 0, 'republicar não troca o segredo das senhas');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.deepEqual(erros, []);
  } catch (e) { for (const x of nav.contexts()) for (const pg of x.pages()) await pg.screenshot({ path: 'test-results/falha-instalador.png', fullPage: true }).catch(() => {}); console.error(n.saida.slice(-1500), log.slice(-1200)); throw e;
  } finally { await nav.close(); try { process.kill(-w.pid!); } catch { /* já parou */ } nuvem.close(); nuvem.closeAllConnections(); central.close(); rmSync(cfg, { force: true }); rmSync(pasta, { recursive: true, force: true }); }
});
