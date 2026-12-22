// Leitura e gravação do que foi combinado com cada cliente. Usado pelo montador, pelo novo-cliente e pelo preparar.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aplicarPersonalizacao, configSchema, personalizacaoSchema, type Config } from '../core/config.ts';

const RAIZ = fileURLToPath(new URL('../', import.meta.url)), PASTA = process.env.PASTA_CLIENTES || join(RAIZ, 'clientes');
export type Arquivo = { nicho: string; ajustes?: any; implantacao: { worker: string; d1Nome: string; d1Id: string; r2Bucket?: string } };
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8')), objeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const idValido = (id: string) => { if (!/^[a-z0-9-]{2,40}$/.test(id)) throw new Error('Identificador inválido.'); return id; };
const caminho = (id: string) => join(PASTA, idValido(id), 'config.json');

export const listarNichos = () => readdirSync(join(RAIZ, 'nichos')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
export const lerNicho = (n: string) => { if (!listarNichos().includes(n)) throw new Error(`O nicho "${n}" não existe em nichos/.`); return json(join(RAIZ, 'nichos', `${n}.json`)); };
export const listarClientes = () => existsSync(PASTA) ? readdirSync(PASTA).filter((d) => existsSync(join(PASTA, d, 'config.json'))) : [];

/** Objetos são mesclados; listas do cliente substituem as do nicho. */
export const juntar = (a: any, b: any): any => b === undefined ? a : !objeto(b) ? b : Object.fromEntries([...new Set([...Object.keys(a ?? {}), ...Object.keys(b)])].map((k) => [k, juntar(a?.[k], b[k])]));
/** Só o que difere do nicho vai para o arquivo do cliente: assim uma melhoria no nicho chega a quem não mudou aquela parte. */
export const diferenca = (a: any, b: any): any => {
  if (!objeto(a) || !objeto(b)) return JSON.stringify(a) === JSON.stringify(b) ? undefined : b;
  const l = Object.keys(b).map((k) => [k, diferenca(a[k], b[k])] as const).filter(([, v]) => v !== undefined);
  return l.length ? Object.fromEntries(l) : undefined;
};

export function lerCliente(id: string): { arquivo: Arquivo; config: Config } {
  if (!existsSync(caminho(id))) throw new Error(`O cliente "${id}" não existe.`);
  const arquivo = json(caminho(id)) as Arquivo; return { arquivo, config: configSchema.parse(juntar(lerNicho(arquivo.nicho), arquivo.ajustes ?? {})) };
}
const gravar = (id: string, a: Arquivo) => writeFileSync(caminho(id), JSON.stringify(a, null, 2) + '\n');

export function criarCliente(id: string, nicho: string, nome: string, cor?: string) {
  if (existsSync(caminho(id))) throw new Error(`O cliente "${id}" já existe.`);
  const ajustes = { marca: { nome, ...(cor ? { cor } : {}) } }; configSchema.parse(juntar(lerNicho(nicho), ajustes));
  mkdirSync(join(PASTA, id), { recursive: true });
  gravar(id, { nicho, ajustes, implantacao: { worker: `campo-${id}`, d1Nome: `campo-${id}`, d1Id: 'PENDENTE', r2Bucket: `campo-${id}-fotos` } });
}
export function salvarCliente(id: string, nova: unknown): Config {
  const { arquivo, config } = lerCliente(id), final = aplicarPersonalizacao(config, personalizacaoSchema.parse(nova));
  if (!final.tiposServico.some((t) => t.ativo)) throw new Error('Deixe pelo menos um tipo de serviço ativo.');
  gravar(id, { ...arquivo, ajustes: diferenca(configSchema.parse(lerNicho(arquivo.nicho)), final) ?? {} }); return final;
}
