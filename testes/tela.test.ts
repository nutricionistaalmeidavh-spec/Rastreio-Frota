// Fluxo completo no navegador, com dados fictícios. Precisa do Chrome instalado. Rode "npm run build" antes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { CODIGO, subir } from './apoio.ts';

const PASTA = 'test-results'; mkdirSync(PASTA, { recursive: true });
const semRolagemLateral = async (p: Page, onde: string) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${onde}`);

test('da primeira conta à OS concluída', { timeout: 300_000 }, async () => {
  const s = await subir(8795), nav = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  try {
    const ctx = await nav.newContext({ viewport: { width: 1360, height: 860 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }), p = await ctx.newPage(), erros: string[] = [];
    p.setDefaultTimeout(10_000);
    // O servidor de mapas é de fora: aqui entra um estilo mínimo, com a mesma política de segurança valendo.
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ json: { version: 8, sources: {}, layers: [{ id: 'f', type: 'background', paint: { 'background-color': '#dfe8d8' } }] }, headers: { 'access-control-allow-origin': '*' } })); p.on('pageerror', (e) => erros.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/status of (400|401|403|409)/.test(m.text())) erros.push(m.text()); });
    const foto = (n: string) => p.screenshot({ path: `${PASTA}/${n}.png` }), b = (n: string | RegExp) => p.getByRole('button', { name: n });
    await p.goto(s.base);
    await p.getByLabel('Código de primeiro acesso').fill(CODIGO); await p.getByLabel('Seu nome').fill('Helena Prado'); await p.getByLabel('E-mail').fill('helena@exemplo.com');
    await p.getByLabel('Senha', { exact: true }).fill('senha-forte-2026'); await p.getByLabel('Repita a senha').fill('senha-forte-2026'); await foto('01-primeiro-acesso'); await b('Criar conta e entrar').click();
    await p.getByRole('heading', { name: 'Olá, Helena' }).waitFor();

    await p.getByRole('link', { name: 'Equipe' }).click(); await b('Adicionar pessoa').click();
    await p.getByLabel('Nome *').fill('Rafael Nunes'); await p.getByLabel('E-mail *').fill('rafael@exemplo.com'); await b('Salvar').click();
    const acesso = await p.locator('pre').innerText(), provisoria = acesso.match(/provisória: (\S+)/)![1]!; await b('Fechar').click();

    await p.getByRole('link', { name: 'Ordens de serviço' }).click(); await b('Criar OS').first().click();
    await p.getByLabel('Cliente *').fill('Mercado Aurora'); await b(/Cadastrar "Mercado Aurora"/).click();
    const cad = p.getByRole('dialog', { name: 'Cadastrar cliente' });
    await cad.getByLabel('Telefone').fill('(16) 3333-0000'); await cad.getByLabel('Endereço').fill('Rua das Palmeiras, 120'); await cad.getByLabel('Cidade').fill('Ribeirão Preto'); await cad.getByRole('button', { name: 'Salvar' }).click();
    await p.getByLabel('Local', { exact: true }).selectOption({ index: 1 }); await p.getByLabel('Responsável').selectOption({ label: 'Rafael Nunes' });
    const h = new Date(); const dia = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
    await p.getByLabel('Início').fill(`${dia}T09:00`); await p.getByLabel('Gravador (marca e modelo)').fill('Intelbras 1108'); await foto('02-criar-os'); await b('Criar OS').last().click();
    await p.getByRole('heading', { name: 'Mercado Aurora' }).waitFor(); await foto('03-os');

    // Conflito: mesma pessoa, mesmo horário.
    await p.getByRole('link', { name: 'Ordens de serviço' }).click(); await b('Criar OS').first().click(); await b(/Mercado Aurora/).click();
    await p.getByLabel('Tipo de serviço *').selectOption({ label: 'Manutenção' }); await p.getByLabel('Responsável').selectOption({ label: 'Rafael Nunes' }); await p.getByLabel('Início').fill(`${dia}T10:00`); await p.getByLabel('Prioridade').selectOption('urgente');
    await b('Criar OS').last().click(); await p.getByText('Preencha "Defeito relatado".').waitFor();
    await p.getByLabel('Defeito relatado').fill('Duas câmeras sem imagem'); await b('Criar OS').last().click(); await p.getByText('Esse horário já está ocupado.').waitFor(); assert.ok(await p.getByRole('alert').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'aviso fora da tela'); await foto('04-conflito');
    await b('Salvar mesmo assim').click(); await p.getByText('OS #2').waitFor();
    await p.getByRole('link', { name: 'Agenda' }).click(); await p.locator('.evento:visible').first().waitFor(); assert.equal(await p.locator('.evento:visible').count(), 2); await foto('05-agenda');

    // Personalizar é da ArtiSys: não aparece para o cliente, só para quem entra pelo link que ele autorizou.
    assert.equal(await p.getByRole('link', { name: 'Personalizar' }).count(), 0); await p.goto(`${s.base}/personalizar`); await p.getByText('Página não encontrada').waitFor();
    await p.goto(`${s.base}/dados`); await b('Autorizar').click(); const entrada = await p.locator('pre').innerText(), ca = await nav.newContext({ locale: 'pt-BR' }), a = await ca.newPage(), ba = (n: string) => a.getByRole('button', { name: n, exact: true }); a.setDefaultTimeout(15_000); await a.goto(entrada); await a.getByText('Acesso de suporte ArtiSys').waitFor();
    await a.getByRole('link', { name: 'Personalizar' }).click(); await a.getByLabel('Nome da empresa').fill('Aurora Segurança'); await a.getByLabel('Cor principal').fill('#f2b705');
    await a.getByRole('tab', { name: 'Campos' }).click(); await ba('Criar campo').click(); await a.getByLabel('Nome do campo').fill('Altura da instalação'); await ba('Pronto').click(); await a.screenshot({ path: `${PASTA}/06-personalizar.png`, fullPage: true }); await ba('Salvar').click(); await a.getByText('Personalização salva').waitFor();
    await ca.close(); await b('Encerrar acesso agora').click(); await b('Autorizar').waitFor(); await p.goto(s.base); await p.getByText('Aurora Segurança').first().waitFor();
    await p.getByRole('link', { name: 'Clientes' }).click(); await b(/Mercado Aurora/).click(); await p.getByText('Rua das Palmeiras, 120').waitFor(); await b('Fechar').click();

    // Técnico no celular.
    const cel = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: { latitude: -21.1767, longitude: -47.8208, accuracy: 8 }, permissions: ['geolocation'], userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }), t = await cel.newPage(); t.setDefaultTimeout(10_000); t.on('pageerror', (e) => erros.push(e.message));
    const fotoCel = (n: string, inteira = false) => t.screenshot({ path: `${PASTA}/${n}.png`, fullPage: inteira });
    await t.goto(s.base); await t.getByLabel('E-mail').fill('rafael@exemplo.com'); await t.getByLabel('Senha').fill(provisoria); await t.getByRole('button', { name: 'Entrar' }).click();
    await t.getByLabel('Senha provisória').fill(provisoria); await t.getByLabel('Nova senha', { exact: true }).fill('minha-senha-2026'); await t.getByLabel('Repita a nova senha').fill('minha-senha-2026'); await t.getByRole('button', { name: 'Salvar senha' }).click();
    await t.getByRole('heading', { name: 'Meu dia' }).waitFor(); await t.getByText('Tudo enviado').waitFor(); await semRolagemLateral(t, 'meu dia'); await fotoCel('07-celular-meu-dia');
    assert.equal(await t.getByRole('link', { name: 'Clientes' }).count(), 0);
    await t.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise((r) => setTimeout(r, 800))));

    // Modo avião do check-in ao check-out, com o app fechado e reaberto no meio.
    await cel.setOffline(true);
    await t.getByRole('button', { name: /Instalação/ }).click(); await t.getByRole('button', { name: 'Fazer check-in' }).click(); await t.getByText(/Sem internet\. 1 para enviar/).waitFor();
    await t.getByLabel(/Imagem de todas as câmeras/).check(); await t.getByLabel(/Gravação testada/).check();
    await t.getByRole('button', { name: 'Antes' }).click(); await t.getByLabel('Galeria').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(await t.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; const x = c.getContext('2d')!; x.fillStyle = '#7a8ca8'; x.fillRect(0, 0, 2400, 1800); x.fillStyle = '#1d2b45'; x.fillRect(700, 500, 900, 700); return c.toDataURL('image/png').split(',')[1]!; }), 'base64') });
    await t.locator('.galeria img').waitFor(); await t.getByLabel('Quantidade de câmeras *').fill('8'); await fotoCel('08-celular-sem-internet', true);
    await t.waitForTimeout(1300); await t.reload(); await t.getByRole('heading', { name: 'Mercado Aurora' }).waitFor();
    assert.equal(await t.getByLabel('Quantidade de câmeras *').inputValue(), '8', 'digitado sobrevive ao fechar'); assert.ok(await t.getByLabel(/Gravação testada/).isChecked()); await t.locator('.galeria img').waitFor();
    await t.getByRole('button', { name: 'Concluir atendimento' }).click(); await t.getByText('Preencha "Serviço realizado".').waitFor(); assert.ok(await t.getByRole('button', { name: 'Fazer check-out' }).isDisabled()); await t.getByRole('button', { name: 'Voltar' }).click();
    await t.getByLabel('Serviço realizado *').fill('Instalação completa e testada'); await t.getByRole('button', { name: 'Concluir atendimento' }).click();
    await t.waitForTimeout(400); const area = (await t.locator('.assinar canvas').boundingBox())!; await t.mouse.move(area.x + 40, area.y + 100); await t.mouse.down(); await t.mouse.move(area.x + 120, area.y + 50, { steps: 6 }); await t.mouse.move(area.x + 220, area.y + 120, { steps: 6 }); await t.mouse.up();
    await t.getByLabel('Nome de quem assinou *').fill('Marta Lima'); await fotoCel('09-celular-concluir'); await t.getByRole('button', { name: 'Fazer check-out' }).click();
    await t.locator('.percurso [aria-current]', { hasText: 'Concluída' }).waitFor(); await semRolagemLateral(t, 'atendimento');
    await p.goto(`${s.base}/ordens`); await p.getByRole('link', { name: /Mercado Aurora/ }).first().waitFor(); assert.equal(await p.locator('.linha', { hasText: '#1' }).getByText('Concluída').count(), 0, 'servidor ainda não sabe');
    await cel.setOffline(false); await t.getByText('Tudo enviado').waitFor({ timeout: 30_000 });
    await p.getByLabel('Situação').selectOption(''); await p.locator('.linha', { hasText: '#1' }).click(); await p.locator('.percurso [aria-current]', { hasText: 'Concluída' }).waitFor();
    await p.getByRole('link', { name: /Ver no mapa/ }).first().waitFor(); assert.equal(await p.locator('.galeria img').count(), 2); await p.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.galeria img')].every((i) => i.complete && i.naturalWidth > 0));
    for (const x of ['Check-in', 'Check-out']) assert.equal(await p.locator('.historico strong', { hasText: x }).count(), 1); await p.screenshot({ path: `${PASTA}/10-os-concluida.png`, fullPage: true });

    // Rastreio: expediente o dia todo para o teste valer a qualquer hora.
    await p.getByRole('link', { name: 'Expediente' }).click(); for (const d of ['Dom']) await p.getByLabel(d, { exact: true }).check(); await p.getByLabel('Início do expediente').fill('00:00'); await p.getByLabel('Fim do expediente').fill('23:59'); await foto('11-expediente'); await b('Salvar').click(); await p.getByText('Expediente salvo').waitFor();
    await t.getByRole('link', { name: 'Rastreio' }).click(); await t.getByLabel(/Li e entendi/).check(); await fotoCel('11-celular-rastreio'); await t.getByRole('button', { name: 'Conectar este celular' }).click();
    const link = (await t.getByRole('link', { name: 'Configurar o app' }).getAttribute('href'))!, cfg = new URLSearchParams(link.split('?')[1]!.split('#')[0]);
    assert.match(link, /^intent:\/\/config\?.*scheme=org\.traccar\.client/); assert.equal(cfg.get('url'), `${s.base}/api/gps`); await fotoCel('12-celular-conectar');
    for (let i = 8; i >= 0; i--) assert.equal((await fetch(cfg.get('url')!, { method: 'POST', body: new URLSearchParams({ id: cfg.get('id')!, timestamp: String(Math.floor(Date.now() / 1000) - i * 60), lat: String(-21.17 - i * 0.002), lon: String(-47.81 + (i % 3) * 0.003), speed: '15', batt: '72', accuracy: '9' }) })).status, 200);
    await t.getByText('Pronto: o primeiro sinal chegou.').waitFor();
    await p.getByRole('link', { name: 'Mapa' }).click(); await p.getByRole('button', { name: /Rafael Nunes, ao vivo/ }).click(); await p.getByText('72%').waitFor();
    await p.getByLabel('Trajeto do dia').fill(dia); await p.getByText(/km aproximados/).waitFor(); await p.getByLabel('Início do trajeto').waitFor(); await p.waitForTimeout(900); await foto('13-mapa-trajeto');

    // Entrega: PDF, termo, relatório, planilha, importação, backup e suporte.
    const baixou = async (clique: () => Promise<void>) => { const [d] = await Promise.all([p.waitForEvent('download'), clique()]); const c = `${PASTA}/${d.suggestedFilename()}`; await d.saveAs(c); return c; };
    await p.goto(`${s.base}/ordens`); await p.getByLabel('Situação').selectOption(''); await p.locator('.linha', { hasText: '#1' }).click();
    const os = await baixou(() => b('Gerar PDF').click()); assert.match(os, /OS-1-Mercado-Aurora\.pdf$/); assert.ok(readFileSync(os).length > 8000);
    await p.getByRole('link', { name: 'Equipe' }).click(); await b(/Rafael Nunes/).click(); await baixou(() => b('Termo de localização em PDF').click()); await b('Fechar').click();
    await p.getByRole('link', { name: 'Relatórios' }).click(); await p.locator('.tabela').getByText('Rafael Nunes').waitFor(); await foto('15-relatorios'); const plan = readFileSync(await baixou(() => b('Baixar planilha').click()), 'utf8'); assert.match(plan, /Mercado Aurora/); assert.match(plan, /Quantidade de câmeras/);
    await p.getByRole('link', { name: 'Dados e suporte' }).click(); await b('Fazer cópia agora').click(); await p.getByText(/Última:/).first().waitFor(); await foto('16-dados');
    await p.getByRole('button', { name: 'Importar', exact: true }).click(); await p.getByLabel('Arquivo CSV').setInputFiles({ name: 'lista.csv', mimeType: 'text/csv', buffer: Buffer.from('Cliente;Celular;Rua;Cidade\r\nFarmácia Boa Vista;16 98888-0000;"Av. Central, 50; loja 2";Franca\r\n;1;;\r\nMercado Aurora;(16) 3333-0000;;', 'latin1') });
    await p.getByText('2 prontos para importar.').waitFor(); await p.getByText('Sem nome').waitFor(); await foto('17-importar'); await p.getByRole('dialog').getByRole('button', { name: 'Importar' }).click(); await p.getByText('1 cadastro importado.').waitFor(); await p.getByText(/1 já existiam/).waitFor(); await b('Concluir').click();
    await b('Autorizar').click(); const convite = await p.locator('pre').innerText(), sup = await (await nav.newContext({ locale: 'pt-BR' })).newPage(); await sup.goto(convite); await sup.getByText('Acesso de suporte ArtiSys').waitFor(); assert.ok(!sup.url().includes('#')); await b('Encerrar acesso agora').click(); await p.getByText('Há um acesso autorizado').waitFor({ state: 'detached' }); await sup.reload(); await sup.getByRole('heading', { name: 'Entrar' }).waitFor();

    // Voltar não perde nada: filtro e rolagem continuam, e janela com texto pergunta antes de fechar.
    await p.setViewportSize({ width: 390, height: 640 });
    await p.goto(`${s.base}/ordens`); await p.getByLabel('Situação').selectOption(''); await p.locator('.linha').nth(1).waitFor(); await p.evaluate(() => scrollTo(0, 60)); const rolou = await p.evaluate(() => scrollY);
    await p.locator('.linha').nth(1).click(); await p.locator('.topo h1', { hasText: 'Mercado Aurora' }).waitFor(); await p.goBack(); await p.locator('.linha').nth(1).waitFor();
    assert.equal(await p.getByLabel('Situação').inputValue(), ''); await p.waitForFunction((y) => Math.abs(scrollY - y) < 3, rolou);
    await p.locator('.linha').first().click(); await p.locator('button.voltar').click(); assert.equal(await p.getByLabel('Situação').inputValue(), '');
    await b('Criar OS').first().click(); await p.getByLabel('Observações').fill('Texto importante'); await p.goBack(); await b('Continuar aqui').click(); assert.equal(await p.getByLabel('Observações').inputValue(), 'Texto importante');
    await p.keyboard.press('Escape'); await b('Descartar').click(); await p.locator('dialog').waitFor({ state: 'detached' }); assert.equal(new URL(p.url()).pathname, '/ordens');
    await b('Criar OS').first().click(); await p.locator('dialog').waitFor(); await p.goBack(); await p.locator('dialog').waitFor({ state: 'detached' }); assert.equal(new URL(p.url()).pathname, '/ordens');
    await p.goto(s.base); await p.locator('.numeros button', { hasText: 'Agendada' }).click(); await p.getByLabel('Situação').waitFor(); assert.equal(await p.getByLabel('Situação').inputValue(), 'agendada');
    // Tela já vista reabre com o conteúdo, sem o carregamento cinza, mesmo com a internet lenta.
    await p.goto(`${s.base}/ordens`); await p.locator('.linha').first().waitFor(); await p.locator('aside nav a', { hasText: 'Agenda' }).click(); await p.locator('.dias').waitFor();
    await ctx.route('**/api/ordens?*', async (r) => { await new Promise((x) => setTimeout(x, 1500)); await r.continue(); });
    await p.locator('aside nav a', { hasText: 'Ordens' }).click(); await p.locator('.linha').first().waitFor({ timeout: 700 }); assert.equal(await p.locator('.carregando').count(), 0); await ctx.unroute('**/api/ordens?*');
    await p.goto(`${s.base}/dados`); await b('Saiba mais sobre o acesso de suporte').click(); await p.getByText(/não pode criar usuários/).waitFor(); await foto('18-explicacao'); await p.keyboard.press('Escape');

    // Administrador no celular: todas as telas cabem.
    await p.setViewportSize({ width: 390, height: 844 });
    for (const r of ['/', '/ordens', '/agenda', '/clientes', '/equipe', '/expediente', '/mapa', '/campo', '/rastreio', '/relatorios', '/dados']) { await p.goto(s.base + r); await p.locator('#conteudo h1').waitFor(); await semRolagemLateral(p, r); }
    await p.goto(s.base); await b('Mais').click(); await p.getByRole('button', { name: 'Expediente' }).click(); await p.locator('h1', { hasText: 'Expediente' }).waitFor(); await foto('14-celular-expediente');
    assert.deepEqual(erros, []);
  } catch (e) { for (const [i, c] of nav.contexts().entries()) for (const pg of c.pages()) await pg.screenshot({ path: `${PASTA}/falha-${i}.png` }); throw e;
  } finally { await nav.close(); s.parar(); }
});
