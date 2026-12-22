// O montador no navegador: do combinado com o cliente até a configuração que será publicada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

test('define um cliente antes de publicar', { timeout: 120_000 }, async () => {
  mkdirSync('test-results', { recursive: true });
  const pasta = mkdtempSync(join(tmpdir(), 'montador-')), base = 'http://localhost:5199', env = { ...process.env, PASTA_CLIENTES: pasta };
  const m = spawn('node', ['scripts/montar.ts'], { env: { ...env, PORTA: '5199', SEM_ABRIR: '1' }, stdio: 'pipe' }); let log = ''; m.stdout.on('data', (d) => (log += d)); m.stderr.on('data', (d) => (log += d));
  const nav = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  try {
    for (let i = 0; !log.includes('Montador aberto'); i++) { if (i > 100) throw new Error(log); await new Promise((r) => setTimeout(r, 200)); }
    assert.equal((await fetch(`${base}/api/clientes`, { method: 'POST', headers: { origin: 'https://outro.site' }, body: '{}' })).status, 403);
    const p = await nav.newPage({ viewport: { width: 1360, height: 900 }, locale: 'pt-BR' }), erros: string[] = [], b = (n: string) => p.getByRole('button', { name: n, exact: true }), previa = p.getByRole('region', { name: 'Prévia' }); p.setDefaultTimeout(15_000); p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(base); await b('Montar novo cliente').click(); await p.getByLabel('Nome da empresa').fill('Aurora Segurança'); await b('Criar e definir').click(); await p.getByRole('heading', { name: 'Aurora Segurança' }).waitFor();
    await p.getByLabel('Cor principal').fill('#0f766e'); await p.getByLabel('Logo').setInputFiles('web/public/icone.png'); await previa.locator('.marca img').waitFor();
    await p.getByRole('tab', { name: 'Campos' }).click(); await b('Criar campo').click(); await p.getByLabel('Nome do campo').fill('Altura da instalação'); await b('Pronto').click(); await previa.getByText(/Altura da instalação/).waitFor();
    await p.getByRole('tab', { name: 'Rastreio' }).click(); await p.getByLabel('Registrar a localização da equipe no expediente').uncheck(); await previa.getByText('Desligado').waitFor();
    await p.getByRole('tab', { name: 'Marca' }).click(); await p.waitForTimeout(300); await p.screenshot({ path: 'test-results/20-montador.png', fullPage: true }); await b('Salvar').click(); await p.getByText('Cliente salvo').waitFor(); await b('Salvar').waitFor({ state: 'detached' });
    await p.setViewportSize({ width: 390, height: 844 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await b('Clientes').click(); await p.getByText('falta criar o banco').waitFor(); await p.waitForTimeout(500); await p.screenshot({ path: 'test-results/21-montador-clientes.png' });
    assert.deepEqual(erros, []);
    const c = JSON.parse(execFileSync('node', ['--input-type=module', '-e', "import('./scripts/clientes.ts').then((m) => console.log(JSON.stringify(m.lerCliente('aurora-seguranca').config)))"], { env }).toString());
    assert.equal(c.marca.cor, '#0f766e'); assert.match(c.marca.logo, /^data:image/); assert.match(c.marca.icone, /^data:image\/png/, 'o ícone do celular já sai pronto'); assert.equal(c.rastreio.ativo, false); assert.ok(c.campos.some((x: any) => x.rotulo === 'Altura da instalação'));
    assert.equal(JSON.parse(readFileSync(join(pasta, 'aurora-seguranca', 'config.json'), 'utf8')).ajustes.rotulos, undefined, 'o que não mudou continua vindo do ramo');
  } finally { await nav.close(); m.kill(); rmSync(pasta, { recursive: true, force: true }); }
});
