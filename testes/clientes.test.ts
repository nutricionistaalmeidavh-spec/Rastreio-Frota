import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pasta = mkdtempSync(join(tmpdir(), 'clientes-')); process.env.PASTA_CLIENTES = pasta; after(() => rmSync(pasta, { recursive: true, force: true }));
const { criarCliente, diferenca, juntar, lerCliente, lerNicho, salvarCliente } = await import('../scripts/clientes.ts');

test('o arquivo do cliente guarda só o que foi combinado de diferente', () => {
  criarCliente('aurora', 'cftv', 'Aurora'); assert.throws(() => criarCliente('aurora', 'cftv', 'Outra'), /já existe/); assert.throws(() => criarCliente('../x', 'cftv', 'X'), /inválido/); assert.throws(() => criarCliente('x1', 'nada', 'X'), /não existe/);
  const { nicho: _n, ...c } = lerCliente('aurora').config;
  salvarCliente('aurora', { ...c, marca: { ...c.marca, cor: '#aa3300' }, conclusao: { ...c.conclusao, fotosMinimas: 2 }, campos: c.campos.slice(1) });
  const a = JSON.parse(readFileSync(join(pasta, 'aurora', 'config.json'), 'utf8')), d = lerCliente('aurora').config;
  assert.deepEqual(Object.keys(a.ajustes).sort(), ['campos', 'conclusao', 'marca']); assert.deepEqual(a.ajustes.marca, { nome: 'Aurora', cor: '#aa3300' }); assert.equal(a.implantacao.d1Id, 'PENDENTE');
  assert.equal(d.conclusao.fotosMinimas, 2); assert.equal(d.campos.find((x) => x.chave === c.campos[0]!.chave)?.ativo, false, 'campo tirado fica arquivado');
  assert.throws(() => salvarCliente('aurora', { ...c, tiposServico: c.tiposServico.map((t) => ({ ...t, ativo: false })) }), /pelo menos um tipo/);
});

test('juntar desfaz a diferença', () => {
  const a = lerNicho('cftv'), b = { ...a, rotulos: { ...a.rotulos, ordem: 'Chamado' }, tiposServico: a.tiposServico.slice(0, 1) };
  assert.deepEqual(juntar(a, diferenca(a, b)), b); assert.equal(diferenca(a, structuredClone(a)), undefined);
});
