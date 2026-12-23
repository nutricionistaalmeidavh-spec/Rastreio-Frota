/** Formato do que o PDV envia. Dinheiro em centavos, quantidade em milésimos, datas civis AAAA-MM-DD. */
import { z } from 'zod';

export const CHAVE = /^(caixa|contas|os|campo|aprovacoes|estoque_baixo|(vendas|resultado):\d{4}-\d{2}|estoque:\d{1,3})$/;
const n = z.number().int(), t = z.string().max(200), dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ident = z.string().min(1).max(80);
const conta = z.object({ id: z.string().max(80), nome: t, quem: t, vence: dia, falta: n });
export const formatos = {
  caixa: z.object({
    abertos: z.array(z.object({ operador: t, desde: n, vendas: n, dinheiro: n, formas: z.record(z.string(), n) })).max(50),
    fechados: z.array(z.object({ id: z.string().max(80), operador: t, em: n, esperado: n, contado: n, diferenca: n })).max(20),
  }),
  contas: z.object({ pagar: z.object({ total: n, vencidas: n, lista: z.array(conta).max(300) }), receber: z.object({ total: n, vencidas: n, lista: z.array(conta).max(300) }) }),
  os: z.object({ abertas: n, cobrar: n, valorCobrar: n, sinal: n, lista: z.array(z.object({ id: z.string().max(80), numero: n, cliente: t, servico: t, situacao: t, tecnico: t, quando: n.nullable(), agendavel: z.boolean(), total: n, falta: n,
    /** Só em orçamento aberto: o que o dono precisa para decidir. `falta`: o que a regra da loja exige receber antes. */
    orcamento: z.object({ itens: z.array(z.object({ nome: t, qtd: n, valor: n })).max(40), desconto: n.min(0), lucro: n, semCusto: z.boolean(), falta: n.min(0) }).optional() })).max(100) }),
  /** Alguém na loja está esperando o dono responder agora. */
  aprovacoes: z.object({ itens: z.array(z.object({ id: ident, quem: t, motivo: z.string().max(300), dados: z.array(z.object({ nome: z.string().max(40), valor: z.string().max(300) })).max(8), em: n, vence: n })).max(20) }),
  /** OS autorizadas para a equipe da rua. Sem custo nem preço; `receber` só vem quando a loja deixa receber no cliente. */
  campo: z.object({
    os: z.array(z.object({
      id: ident, numero: n.positive(), cliente: z.string().trim().min(1).max(120), telefone: z.string().max(30), endereco: t, servico: z.string().max(1000), tipo: z.string().max(40), tecnico: z.string().max(80),
      quando: n.positive().max(8.64e15).nullable(), rodada: n.min(0), receber: n.min(0).nullable(), conferidos: z.record(z.string().max(64), z.boolean()),
      pecas: z.array(z.object({ sku: ident, nome: t, un: z.enum(['un', 'kg']), qtd: n.min(0), levadas: n.min(0) })).max(100),
    })).max(300),
    encerradas: z.array(z.object({ id: ident, como: z.enum(['concluida', 'cancelada']) })).max(500),
  }),
  estoque_baixo: z.object({ itens: z.array(z.object({ id: z.string().max(80), nome: t, disponivel: n, minimo: n })).max(300) }),
  vendas: z.object({ total: n, custo: n, semCusto: n, quantidade: n, dias: z.array(z.object({ dia, total: n, quantidade: n })).max(31), formas: z.array(z.object({ nome: t, total: n })).max(12), produtos: z.array(z.object({ nome: t, total: n, qtd: n })).max(20) }),
  resultado: z.object({ linhas: z.array(z.object({ id: t, nome: t, valor: n, nivel: n })).max(30), avisos: z.array(z.string().max(300)).max(10) }),
  estoque: z.object({ paginas: n, itens: z.array(z.object({ id: z.string().max(80), codigo: t, nome: t, un: z.enum(['un', 'kg']), prateleira: n, reservado: n, minimo: n })).max(500) }),
};
/** Agendar uma OS da loja. `antes` é o que o dono via: se a loja mudou nesse meio-tempo, o PDV recusa em vez de passar por cima. */
const marcado = z.object({ tecnico: z.string().trim().max(80), quando: n.positive().max(8.64e15).nullable() });
export const pedidoAgendar = z.object({ os: z.string().min(1).max(80), numero: n, novo: marcado, antes: marcado });
/** Serviço novo que o técnico encontrou na rua. A loja recebe como orçamento. */
export const pedidoNova = z.object({ cliente: z.string().trim().min(1, 'Informe o cliente').max(120), telefone: z.string().trim().max(30), endereco: z.string().trim().max(200), servico: z.string().trim().min(3, 'Descreva o serviço').max(1000), tecnico: z.string().max(80).default('') });
/** O dono decide sobre o valor que viu: se a loja mudou o orçamento depois, o PDV recusa e pede para conferir de novo. */
const visto = z.object({ total: n.min(0), desconto: n.min(0) });
const os = { os: z.string().min(1).max(80), numero: n, antes: visto };
export const pedidoDesconto = z.object({ ...os, desconto: n.min(0) });
export const pedidoAutorizar = z.object({ ...os, por: z.string().trim().min(1, 'Informe quem autorizou').max(120), como: z.enum(['loja', 'telefone', 'whatsapp', 'assinatura']), semPagamento: z.boolean().default(false) });
export const pedidoAprovacao = z.object({ aprovacao: ident, aceito: z.boolean(), motivo: z.string().trim().max(200).default('') });
export type PedidoDesconto = z.infer<typeof pedidoDesconto>;
export type PedidoAutorizar = z.input<typeof pedidoAutorizar>;
export type PedidoAprovacao = z.input<typeof pedidoAprovacao>;
export type PedidoAgendar = z.infer<typeof pedidoAgendar>;
export type Copia = { [K in keyof typeof formatos]: z.infer<(typeof formatos)[K]> };
export const formatoDe = (chave: string) => formatos[chave.split(':')[0] as keyof typeof formatos];

export const reais = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export type Aviso = { id: string; dinheiro: boolean; titulo: string; texto: string; rota: string };
const lista = (nomes: string[]) => nomes.slice(0, 3).join(', ') + (nomes.length > 3 ? ` e mais ${nomes.length - 3}` : '');

export function avisosDoCaixa(c: Copia['caixa'], agora: number): Aviso[] {
  return c.fechados.filter((f) => f.diferenca !== 0 && agora - f.em < 48 * 3600e3)
    .map((f) => ({ id: `caixa:${f.id}`, dinheiro: true, titulo: `Caixa fechado com ${f.diferenca < 0 ? 'falta' : 'sobra'}`, texto: `${f.operador}: ${f.diferenca < 0 ? 'faltaram' : 'sobraram'} ${reais(Math.abs(f.diferenca))}.`, rota: '/loja' }));
}
/** Só o que entrou na lista agora: produto que já estava baixo não avisa de novo. */
export function avisosDoEstoque(antes: Copia['estoque_baixo'] | null, depois: Copia['estoque_baixo'], versao: number): Aviso[] {
  if (!antes) return [];
  const ja = new Set(antes.itens.map((i) => i.id)), novos = depois.itens.filter((i) => !ja.has(i.id));
  return novos.length ? [{ id: `estoque:${versao}`, dinheiro: true, titulo: novos.length === 1 ? 'Produto abaixo do mínimo' : `${novos.length} produtos abaixo do mínimo`, texto: lista(novos.map((i) => i.nome)), rota: '/loja/estoque' }] : [];
}
export const avisosDeAprovacao = (c: Copia['aprovacoes'], agora: number): Aviso[] => c.itens.filter((i) => i.vence > agora)
  .map((i) => ({ id: `aprovar:${i.id}`, dinheiro: true, titulo: `${i.quem} pede aprovação`, texto: [i.motivo, i.dados.find((d) => d.nome === 'Fica por') && `Fica por ${i.dados.find((d) => d.nome === 'Fica por')!.valor}`].filter(Boolean).join('. '), rota: '/loja' }));
export function avisosDasContas(c: Copia['contas'], hoje: string): Aviso[] {
  const vence = c.pagar.lista.filter((x) => x.vence === hoje);
  return vence.length ? [{ id: `contas:${hoje}`, dinheiro: true, titulo: vence.length === 1 ? 'Uma conta vence hoje' : `${vence.length} contas vencem hoje`, texto: `${reais(vence.reduce((s, x) => s + x.falta, 0))}: ${lista(vence.map((x) => x.nome))}`, rota: '/loja/contas' }] : [];
}
