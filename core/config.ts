// Contrato de configuração: nicho (modelo pronto) + cliente (ajustes) + personalização feita no painel.
import { z } from 'zod';

// Sem gerar código em tempo de execução: a política de segurança do site e o Worker não permitem.
z.config({ jitless: true });

const chave = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'Chave inválida');
const texto = (max: number) => z.string().trim().min(1).max(max);

export const TIPOS_CAMPO = ['texto', 'texto_longo', 'numero', 'data', 'selecao', 'multipla', 'sim_nao'] as const;
export const STATUS = ['aberta', 'agendada', 'em_deslocamento', 'em_atendimento', 'concluida', 'cancelada'] as const;
export type Status = (typeof STATUS)[number];

export const campoSchema = z.object({
  chave,
  rotulo: texto(60),
  tipo: z.enum(TIPOS_CAMPO),
  grupo: z.string().trim().max(40).default('Detalhes'),
  opcoes: z.array(texto(60)).max(50).default([]),
  /** Quando o preenchimento passa a ser exigido. */
  obrigatorio: z.enum(['nunca', 'criar', 'concluir']).default('nunca'),
  /** Vazio = aparece em todos os tipos de serviço. */
  tipos: z.array(chave).default([]),
  ativo: z.boolean().default(true),
}).refine((c) => !['selecao', 'multipla'].includes(c.tipo) || c.opcoes.length > 0, { message: 'Campos de lista precisam de opções' });

export const tipoServicoSchema = z.object({
  chave, rotulo: texto(60),
  duracaoMin: z.number().int().min(15).max(1440).default(60),
  ativo: z.boolean().default(true),
});

export const marcaSchema = z.object({
  nome: texto(60),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida'),
  logo: z.string().max(200_000, 'Logo muito grande').regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Logo inválida').nullable().default(null),
});

export const rotulosSchema = z.object({
  ordem: texto(30), ordens: texto(40), tecnico: texto(30), tecnicos: texto(30), cliente: texto(30), clientes: texto(30),
  status: z.record(z.enum(STATUS), texto(30)),
});

const unicas = (l: { chave: string }[]) => new Set(l.map((x) => x.chave)).size === l.length;

export const configSchema = z.object({
  nicho: chave,
  marca: marcaSchema,
  rotulos: rotulosSchema,
  tiposServico: z.array(tipoServicoSchema).min(1).max(40).refine(unicas, 'Tipos repetidos'),
  campos: z.array(campoSchema).max(80).refine(unicas, 'Campos repetidos'),
});

export type Campo = z.infer<typeof campoSchema>;
export type TipoServico = z.infer<typeof tipoServicoSchema>;
export type Config = z.infer<typeof configSchema>;

export const personalizacaoSchema = configSchema.omit({ nicho: true });
export type Personalizacao = z.infer<typeof personalizacaoSchema>;

/**
 * Une o que já existe com o que veio do painel. Nada que já foi usado some:
 * campo ou tipo retirado fica inativo, para as ordens antigas continuarem legíveis.
 */
export function aplicarPersonalizacao(atual: Config, nova: Personalizacao): Config {
  for (const c of nova.campos) {
    const antes = atual.campos.find((x) => x.chave === c.chave);
    if (antes && antes.tipo !== c.tipo) throw new Error(`O tipo do campo "${antes.rotulo}" não pode mudar. Crie um campo novo.`);
  }
  const manter = <T extends { chave: string; ativo: boolean }>(antes: T[], depois: T[]): T[] => [
    ...depois,
    ...antes.filter((a) => !depois.some((d) => d.chave === a.chave)).map((a) => ({ ...a, ativo: false })),
  ];
  return configSchema.parse({
    ...nova, nicho: atual.nicho,
    campos: manter(atual.campos, nova.campos),
    tiposServico: manter(atual.tiposServico, nova.tiposServico),
  });
}

export const camposDoTipo = (config: Config, tipo: string) =>
  config.campos.filter((c) => c.ativo && (c.tipos.length === 0 || c.tipos.includes(tipo)));
