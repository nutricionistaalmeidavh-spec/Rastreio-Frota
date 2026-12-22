import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { aplicarPersonalizacao, configSchema } from '../core/config.ts';
import { proximosStatus, validarDados } from '../core/ordens.ts';

const ler = (n: string) => configSchema.parse(JSON.parse(readFileSync(`nichos/${n}`, 'utf8')));
const cftv = ler('cftv.json');

test('todos os nichos são válidos e só citam tipos que existem', () => {
  for (const f of readdirSync('nichos')) {
    const c = ler(f), tipos = new Set(c.tiposServico.map((t) => t.chave));
    for (const campo of c.campos) for (const t of campo.tipos) assert.ok(tipos.has(t), `${f}: ${campo.chave} cita ${t}`);
  }
});

test('campos são exigidos no momento e no tipo certos', () => {
  assert.deepEqual(Object.keys(validarDados(cftv, 'manutencao', {}, 'criar').erros), ['defeito']);
  assert.deepEqual(Object.keys(validarDados(cftv, 'instalacao', {}, 'criar').erros), []);
  assert.deepEqual(Object.keys(validarDados(cftv, 'instalacao', {}, 'concluir').erros), ['qtd_cameras', 'servico_feito']);
  assert.ok(validarDados(cftv, 'instalacao', { canais: '5' }, 'criar').erros.canais);
  assert.ok(validarDados(cftv, 'instalacao', { qtd_cameras: '8' }, 'criar').erros.qtd_cameras);
  assert.deepEqual(validarDados(cftv, 'instalacao', { canais: '5' }, 'criar', { canais: '5' }).erros, {}, 'opção antiga continua valendo');
  assert.deepEqual(validarDados(cftv, 'instalacao', { invasor: 1 }, 'criar').dados, {});
});

test('personalizar arquiva em vez de apagar e não muda o tipo de um campo', () => {
  const { nicho: _n, ...p } = cftv;
  const nova = aplicarPersonalizacao(cftv, { ...p, campos: p.campos.slice(1) });
  assert.equal(nova.campos.find((c) => c.chave === 'local_tipo')?.ativo, false);
  assert.throws(() => aplicarPersonalizacao(cftv, { ...p, campos: p.campos.map((c) => c.chave === 'gravador' ? { ...c, tipo: 'numero' as const } : c) }), /não pode mudar/);
});

test('técnico não cancela nem reabre', () => {
  assert.deepEqual(proximosStatus('em_atendimento', 'tecnico'), ['concluida']);
  assert.deepEqual(proximosStatus('concluida', 'tecnico'), []);
  assert.deepEqual(proximosStatus('concluida', 'admin'), ['em_atendimento']);
});
