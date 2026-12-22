// Fluxo completo no navegador, com dados fictícios. Precisa do Chrome instalado. Rode "npm run build" antes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { CODIGO, subir } from './apoio.ts';

const PASTA = 'test-results'; mkdirSync(PASTA, { recursive: true });
const semRolagemLateral = async (p: Page, onde: string) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `rolagem lateral em ${onde}`);

test('da primeira conta à OS concluída', { timeout: 180_000 }, async () => {
  const s = await subir(8795), nav = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] });
  try {
    const ctx = await nav.newContext({ viewport: { width: 1360, height: 860 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }), p = await ctx.newPage(), erros: string[] = [];
    p.setDefaultTimeout(10_000); p.on('pageerror', (e) => erros.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/status of (400|401|409)/.test(m.text())) erros.push(m.text()); });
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

    await p.getByRole('link', { name: 'Personalizar' }).click(); await p.getByLabel('Nome da empresa').fill('Aurora Segurança'); await p.getByLabel('Cor principal').fill('#f2b705');
    await b('Criar campo').click(); await p.getByLabel('Nome do campo').fill('Altura da instalação'); await b('Pronto').click(); await foto('06-personalizar'); await b('Salvar').click(); await p.getByText('Personalização salva.').waitFor();
    await p.getByRole('link', { name: 'Clientes' }).click(); await b(/Mercado Aurora/).click(); await p.getByText('Rua das Palmeiras, 120').waitFor(); await b('Fechar').click();

    // Técnico no celular.
    const cel = await nav.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' }), t = await cel.newPage(); t.setDefaultTimeout(10_000); t.on('pageerror', (e) => erros.push(e.message));
    await t.goto(s.base); await t.getByLabel('E-mail').fill('rafael@exemplo.com'); await t.getByLabel('Senha').fill(provisoria); await t.getByRole('button', { name: 'Entrar' }).click();
    await t.getByLabel('Senha provisória').fill(provisoria); await t.getByLabel('Nova senha', { exact: true }).fill('minha-senha-2026'); await t.getByLabel('Repita a nova senha').fill('minha-senha-2026'); await t.getByRole('button', { name: 'Salvar senha' }).click();
    await t.getByRole('heading', { name: 'Olá, Rafael' }).waitFor(); await semRolagemLateral(t, 'início'); await t.screenshot({ path: `${PASTA}/07-celular-inicio.png` });
    assert.equal(await t.getByRole('link', { name: 'Clientes' }).count(), 0);
    await t.getByRole('link', { name: 'Agenda', exact: true }).click(); await t.locator('.evento:visible').first().waitFor(); await semRolagemLateral(t, 'agenda'); await t.screenshot({ path: `${PASTA}/08-celular-agenda.png` });
    await t.locator('.evento:visible').first().click(); await t.getByRole('button', { name: /Em atendimento/ }).click(); await t.getByRole('button', { name: 'Concluir' }).click();
    await t.getByRole('dialog').getByRole('button', { name: 'Concluir' }).click(); await t.getByText('Preencha "Quantidade de câmeras".').waitFor(); await t.screenshot({ path: `${PASTA}/09-celular-concluir.png` });
    await t.getByLabel('Quantidade de câmeras *').fill('8'); await t.getByLabel('Serviço realizado *').fill('Instalação completa e testada'); await t.getByRole('dialog').getByRole('button', { name: 'Concluir' }).click();
    await t.getByRole('dialog').waitFor({ state: 'detached' }); await t.locator('.topo .etiqueta', { hasText: 'Concluída' }).waitFor(); await semRolagemLateral(t, 'OS'); await t.screenshot({ path: `${PASTA}/10-celular-concluida.png` });

    // Administrador no celular: todas as telas cabem.
    await p.setViewportSize({ width: 390, height: 844 });
    for (const r of ['/', '/ordens', '/agenda', '/clientes', '/equipe', '/personalizar']) { await p.goto(s.base + r); await p.locator('#conteudo h1').waitFor(); await semRolagemLateral(p, r); }
    await foto('11-celular-personalizar');
    assert.deepEqual(erros, []);
  } catch (e) { for (const [i, c] of nav.contexts().entries()) for (const pg of c.pages()) await pg.screenshot({ path: `${PASTA}/falha-${i}.png` }); throw e;
  } finally { await nav.close(); s.parar(); }
});
