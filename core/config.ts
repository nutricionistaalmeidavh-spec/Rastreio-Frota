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

export const checklistSchema = z.object({
  chave, rotulo: texto(120), tipos: z.array(chave).default([]), obrigatorio: z.boolean().default(false), ativo: z.boolean().default(true),
});

const horario = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido');
export const rastreioSchema = z.object({
  ativo: z.boolean().default(true),
  /** 0 = domingo. */
  dias: z.array(z.number().int().min(0).max(6)).max(7).default([1, 2, 3, 4, 5, 6]),
  inicio: horario.default('08:00'), fim: horario.default('18:00'),
  intervaloSeg: z.number().int().min(15).max(3600).default(60),
  semSinalMin: z.number().int().min(2).max(240).default(15),
  retencaoDias: z.number().int().min(1).max(730).default(90),
  fuso: z.enum(['America/Sao_Paulo', 'America/Manaus', 'America/Cuiaba', 'America/Rio_Branco', 'America/Noronha', 'America/Fortaleza', 'America/Bahia', 'America/Belem']).default('America/Sao_Paulo'),
}).refine((r) => r.inicio < r.fim, { message: 'O fim do expediente precisa ser depois do início', path: ['fim'] });

export const marcaSchema = z.object({
  nome: texto(60),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida'),
  logo: z.string().max(200_000, 'Logo muito grande').regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Logo inválida').nullable().default(null),
  /** Ícone do app no celular, gerado pelo painel a partir da logo ou da inicial. */
  icone: z.string().max(200_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).nullable().default(null),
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
  checklist: z.array(checklistSchema).max(80).refine(unicas, 'Itens repetidos').default([]),
  conclusao: z.object({
    assinatura: z.enum(['nao', 'opcional', 'obrigatoria']).default('opcional'),
    fotosMinimas: z.number().int().min(0).max(20).default(0),
  }).default({ assinatura: 'opcional', fotosMinimas: 0 }),
  rastreio: rastreioSchema.default(() => rastreioSchema.parse({})),
});

/** A parte do rastreio que o próprio cliente ajusta. O resto da configuração é da ArtiSys. */
export const expedienteSchema = z.object({ dias: z.array(z.number().int().min(0).max(6)).max(7).transform((d) => [...new Set(d)].sort()), inicio: horario, fim: horario })
  .refine((r) => r.inicio < r.fim, { message: 'O fim precisa ser depois do início', path: ['fim'] });

export type Campo = z.infer<typeof campoSchema>;
export type TipoServico = z.infer<typeof tipoServicoSchema>;
export type ItemChecklist = z.infer<typeof checklistSchema>;
export type Rastreio = z.infer<typeof rastreioSchema>;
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
    checklist: manter(atual.checklist, nova.checklist),
  });
}

export const camposDoTipo = (config: Config, tipo: string) =>
  config.campos.filter((c) => c.ativo && (c.tipos.length === 0 || c.tipos.includes(tipo)));

export const checklistDoTipo = (config: Config, tipo: string) =>
  config.checklist.filter((c) => c.ativo && (c.tipos.length === 0 || c.tipos.includes(tipo)));
