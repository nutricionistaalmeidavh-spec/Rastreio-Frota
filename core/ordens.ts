import type { Campo, Config, Status } from './config.ts';
import { camposDoTipo } from './config.ts';

export type Dados = Record<string, string | number | boolean | string[]>;
export type Perfil = 'admin' | 'tecnico';

/** Caminhos permitidos. O técnico só avança o atendimento; reabrir e cancelar é do administrador. */
const CAMINHOS: Record<Status, Partial<Record<Status, Perfil[]>>> = {
  aberta: { em_deslocamento: ['admin', 'tecnico'], em_atendimento: ['admin', 'tecnico'], cancelada: ['admin'] },
  agendada: { em_deslocamento: ['admin', 'tecnico'], em_atendimento: ['admin', 'tecnico'], cancelada: ['admin'] },
  em_deslocamento: { em_atendimento: ['admin', 'tecnico'], cancelada: ['admin'] },
  em_atendimento: { concluida: ['admin', 'tecnico'], cancelada: ['admin'] },
  concluida: { em_atendimento: ['admin'] },
  cancelada: { aberta: ['admin'] },
};

export const proximosStatus = (de: Status, perfil: Perfil): Status[] =>
  (Object.entries(CAMINHOS[de]) as [Status, Perfil[]][]).filter(([, p]) => p.includes(perfil)).map(([s]) => s);

export const encerrada = (s: Status) => s === 'concluida' || s === 'cancelada';

const vazio = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

function erroNoValor(c: Campo, v: unknown): string | null {
  const lista = c.opcoes;
  switch (c.tipo) {
    case 'texto': return typeof v === 'string' && v.length <= 200 ? null : 'texto de até 200 letras';
    case 'texto_longo': return typeof v === 'string' && v.length <= 4000 ? null : 'texto de até 4.000 letras';
    case 'numero': return typeof v === 'number' && Number.isFinite(v) ? null : 'um número';
    case 'data': return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? null : 'uma data';
    case 'sim_nao': return typeof v === 'boolean' ? null : 'sim ou não';
    case 'selecao': return typeof v === 'string' && lista.includes(v) ? null : 'uma das opções';
    case 'multipla': return Array.isArray(v) && v.every((x) => lista.includes(x)) ? null : 'opções da lista';
  }
}

/** Devolve os erros por campo. `anteriores` permite manter opção antiga que saiu da lista. */
export function validarDados(config: Config, tipo: string, dados: Record<string, unknown>, momento: 'criar' | 'concluir', anteriores: Dados = {}) {
  const campos = camposDoTipo(config, tipo);
  const erros: Record<string, string> = {};
  const limpos: Dados = {};
  for (const c of campos) {
    const v = dados[c.chave];
    if (vazio(v)) {
      if (c.obrigatorio === 'criar' || (c.obrigatorio === 'concluir' && momento === 'concluir')) erros[c.chave] = `Preencha "${c.rotulo}".`;
      continue;
    }
    const igual = JSON.stringify(v) === JSON.stringify(anteriores[c.chave]);
    const e = igual ? null : erroNoValor(c, v);
    if (e) erros[c.chave] = `"${c.rotulo}" precisa ser ${e}.`;
    else limpos[c.chave] = v as Dados[string];
  }
  return { erros, dados: limpos };
}

/** Status que decorre da agenda enquanto o atendimento não começou. */
export const statusPelaAgenda = (atual: Status, temAgenda: boolean): Status =>
  atual === 'aberta' || atual === 'agendada' ? (temAgenda ? 'agendada' : 'aberta') : atual;
