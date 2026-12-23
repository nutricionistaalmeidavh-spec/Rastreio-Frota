import test from 'node:test';
import assert from 'node:assert/strict';
import { trechos } from '../core/relatorio.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { aplicarPersonalizacao, configSchema } from '../core/config.ts';
import { lerCsv, montarCsv } from '../web/src/csv.ts';
import { situacao, distanciaTrajeto, lerTraccar } from '../core/rastreio.ts';
import { proximosStatus, validarDados } from '../core/ordens.ts';

const ler = (n: string) => configSchema.parse(JSON.parse(readFileSync(`nichos/${n}`, 'utf8')));
const cftv = ler('cftv.json');

test('todos os nichos são válidos e só citam tipos que existem', () => {
  for (const f of readdirSync('nichos')) {
    const c = ler(f), tipos = new Set(c.tiposServico.map((t) => t.chave));
    for (const campo of c.campos) for (const t of campo.tipos) assert.ok(tipos.has(t), `${f}: ${campo.chave} cita ${t}`);
    for (const i of c.checklist) for (const t of i.tipos) assert.ok(tipos.has(t), `${f}: ${i.chave} cita ${t}`);
    assert.equal(c.nicho, f.replace('.json', ''));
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

test('expediente segue o fuso da empresa e o horário da posição', () => {
  const r = cftv.rastreio, em = (h: string) => new Date(`2027-01-11T${h}:00-03:00`); // segunda-feira
  assert.equal(situacao(r, em('07:59'), []), 'fora'); assert.equal(situacao(r, em('08:00'), []), 'expediente'); assert.equal(situacao(r, em('18:00'), []), 'fora');
  assert.equal(situacao(r, new Date('2027-01-10T12:00:00-03:00'), []), 'fora', 'domingo');
  const pausa = { tipo: 'pausa' as const, inicio: em('12:00').toISOString(), fim: em('13:00').toISOString() };
  assert.equal(situacao(r, em('12:30'), [pausa]), 'pausa'); assert.equal(situacao(r, em('13:00'), [pausa]), 'expediente');
  assert.equal(situacao(r, em('21:00'), [{ tipo: 'extra', inicio: em('20:00').toISOString(), fim: null }]), 'extra');
  assert.equal(situacao(r, new Date(+em('20:00') + 13 * 3600e3 - 6 * 3600e3), [{ tipo: 'extra', inicio: em('07:00').toISOString(), fim: null }]), 'fora', 'hora extra esquecida acaba em 12 h');
});

test('leitura do GPS ignora lixo e o trajeto ignora tremor parado', () => {
  const q = (s: string) => lerTraccar(new URLSearchParams(s), null).posicoes;
  assert.equal(q('id=a&lat=0&lon=0&timestamp=1700000000').length, 0); assert.equal(q('id=a&lat=95&lon=1&timestamp=1700000000').length, 0); assert.equal(q('id=a&lat=1&lon=1').length, 0);
  assert.equal(q('id=a&location=1,2&timestamp=2026-12-01 10:00:00')[0]!.em, '2026-12-01T10:00:00.000Z');
  const p = (lat: number) => ({ em: '', lat, lng: 0, velocidade: null, precisao: 5, bateria: null });
  assert.equal(distanciaTrajeto([p(1), p(1.00005), p(1), p(1.0001)]), 0); assert.ok(Math.abs(distanciaTrajeto([p(1), p(1.01)]) - 1112) < 2);
});

test('planilha vai e volta sem perder nada e não deixa passar fórmula', () => {
  const l = [['A; "b"', 'linha\n2'], ['=1+1', '+55 (16) 99999-0000'], ['-cmd|x', '1,5']];
  assert.deepEqual(lerCsv(montarCsv(['x', 'y'], l)), [['x', 'y'], l[0], ["'=1+1", '+55 (16) 99999-0000'], ["'-cmd|x", '1,5']]);
  assert.deepEqual(lerCsv('nome,tel\nAna,1\n\n'), [['nome', 'tel'], ['Ana', '1']]);
});

test('período do relatório é cortado nas viradas de mês do fuso da empresa', () => {
  const t = trechos('2025-11-10T03:00:00.000Z', '2026-02-15T03:00:00.000Z', 'America/Sao_Paulo', '2026-01-20T00:00:00.000Z');
  assert.deepEqual(t.map((x) => [x.de.slice(0, 13), x.ate.slice(0, 13), x.fechado]), [['2025-11-10T03', '2025-12-01T03', false], ['2025-12-01T03', '2026-01-01T03', true], ['2026-01-01T03', '2026-02-01T03', false], ['2026-02-01T03', '2026-02-15T03', false]]);
  const m = trechos('2026-06-01T04:00:00.000Z', '2026-07-01T04:00:00.000Z', 'America/Manaus', '2026-12-01T00:00:00.000Z'); assert.equal(m.length, 1); assert.equal(m[0]!.fechado, true);
  assert.equal(trechos('2026-01-01T03:00:00.000Z', '2026-01-01T05:00:00.000Z', 'America/Sao_Paulo', '2027-01-01T00:00:00.000Z').length, 1);
});
