// O que o técnico faz em campo. Cada ação vira um comando com identificador próprio, guardado na fila do celular
// e reenviado até o servidor confirmar. O servidor aplica cada identificador uma vez só.
import { checklistDoTipo, type Config, type Status } from './config.ts';
import { validarDados, type Dados } from './ordens.ts';

export const TIPOS_COMANDO = ['a_caminho', 'check_in', 'salvar', 'check_out', 'receber'] as const;
export type TipoComando = (typeof TIPOS_COMANDO)[number];
export type Gps = { lat: number; lng: number; precisao: number | null };
export type Comando = {
  id: string; tipo: TipoComando; em: string; gps?: Gps | null;
  /** Só o que mudou. null apaga a resposta. */
  dados?: Record<string, Dados[string] | null>; checklist?: Record<string, boolean>; observacao?: string | null;
  /** Peças da loja: quanto foi usado de cada uma e o que foi usado além da OS. Manda sempre a lista inteira. */
  pecas?: UsoPecas; recebimento?: { valor: number; forma: Forma };
};
export const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Cartão de débito', credito: 'Cartão de crédito' } as const;
export type Forma = keyof typeof FORMAS;
/** Quantidades em milésimos. */
export type UsoPecas = { usadas: Record<string, number>; extras: { id: string; nome: string; qtd: number }[] };
export type DaLoja = { receber: number | null; conferidos: Record<string, boolean>; pecas: { sku: string; nome: string; un: 'un' | 'kg'; qtd: number; levadas: number }[] };
export type Recebimento = { id: string; valor: number; forma: Forma; em: string };
/** O que falta receber do cliente. O que a loja já conferiu veio descontado em `receber`; o resto desconta aqui. */
export const faltaReceber = (l: DaLoja, r: Recebimento[]) => l.receber === null ? null : Math.max(0, l.receber - r.filter((x) => !(x.id in l.conferidos)).reduce((s, x) => s + x.valor, 0));
export const sobraDe = (p: DaLoja['pecas'][number], u: UsoPecas | null) => Math.max(0, p.levadas - (u?.usadas[p.sku] ?? p.levadas));
export type Anexo = { id: string; tipo: 'foto' | 'assinatura'; momento: string | null; legenda: string | null; criado_em: string };

export const DESTINO: Partial<Record<TipoComando, Status>> = { a_caminho: 'em_deslocamento', check_in: 'em_atendimento', check_out: 'concluida' };

export function juntarDados(atual: Dados, mudancas: Comando['dados']): Dados {
  const r = { ...atual };
  for (const [k, v] of Object.entries(mudancas ?? {})) if (v === null) delete r[k]; else r[k] = v;
  return r;
}

/** O que falta para concluir. A mesma regra vale no celular sem internet e no servidor. */
export function faltaParaConcluir(config: Config, o: { tipo: string; dados: Dados; checklist: Record<string, boolean>; anexos: Pick<Anexo, 'tipo'>[] }, comFotos = true) {
  const campos: Record<string, string> = Object.fromEntries(Object.entries(validarDados(config, o.tipo, o.dados, 'concluir', o.dados).erros).map(([k, v]) => [`dados.${k}`, v]));
  for (const i of checklistDoTipo(config, o.tipo)) if (i.obrigatorio && !o.checklist[i.chave]) campos[`checklist.${i.chave}`] = 'Confirme este item.';
  if (comFotos) {
    const fotos = o.anexos.filter((a) => a.tipo === 'foto').length, min = config.conclusao.fotosMinimas;
    if (fotos < min) campos.fotos = min === 1 ? 'Inclua pelo menos uma foto.' : `Inclua pelo menos ${min} fotos.`;
    if (config.conclusao.assinatura === 'obrigatoria' && !o.anexos.some((a) => a.tipo === 'assinatura')) campos.assinatura = 'Colha a assinatura.';
  }
  return campos;
}

/** Mostra na tela, na hora, o efeito do que ainda está na fila. */
export function aplicarComando<T extends { status: Status; dados: Dados; checklist: Record<string, boolean> }>(o: T, c: Comando): T {
  const para = DESTINO[c.tipo];
  return {
    ...o, status: para ?? o.status, dados: juntarDados(o.dados, c.dados), checklist: { ...o.checklist, ...c.checklist },
    ...(c.pecas ? { loja_uso: c.pecas } : {}), ...(c.recebimento ? { recebimentos: [...((o as { recebimentos?: Recebimento[] }).recebimentos ?? []), { id: c.id, em: c.em, ...c.recebimento }] } : {}),
    ...(c.tipo === 'check_in' ? { check_in_em: c.em, iniciada_em: c.em } : {}), ...(c.tipo === 'check_out' ? { check_out_em: c.em, concluida_em: c.em } : {}),
  };
}
