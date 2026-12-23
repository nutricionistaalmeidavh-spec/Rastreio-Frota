/** OS da loja no Campo. Tudo em poucos comandos sobre a lista inteira: o plano grátis limita as consultas por pedido. */
import type { z } from 'zod';
import { camposDoTipo, type Config } from '../core/config.ts';
import type { formatos } from '../core/loja.ts';
import { semAcento } from './base.ts';
import { sha256 } from './seguranca.ts';

type Lista = z.infer<(typeof formatos)['campo']>;
/** Mesmo texto, mesmo id: reenviar não cria cliente, endereço nem ordem repetida. */
const idDe = async (...p: string[]) => { const h = await sha256(p.join('\u0000')); return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; };

/** Acrescenta o que o banco precisa para criar as ordens. */
export async function prepararCampo(d: Lista, config: Config, loja: string) {
  const ativos = config.tiposServico.filter((t) => t.ativo);
  return { ...d, os: await Promise.all(d.os.map(async (o) => {
    const tipo = ativos.find((t) => t.chave === o.tipo) ?? ativos[0] ?? config.tiposServico[0]!, nome = o.cliente.toLowerCase(), endereco = o.endereco.trim();
    const novo = {
      ...o, endereco, tipo: tipo.chave, ordem: await idDe('ordem', loja, o.id), clienteId: await idDe('cliente', nome), localId: await idDe('local', nome, endereco.toLowerCase()),
      buscaCliente: semAcento([o.cliente, o.telefone, o.telefone.replace(/\D/g, '')].filter(Boolean).join(' ')), busca: semAcento([o.cliente, endereco, o.servico, `loja ${o.numero}`].filter(Boolean).join(' ')),
      inicio: o.quando ? new Date(o.quando).toISOString() : null, fim: o.quando ? new Date(o.quando + tipo.duracaoMin * 60e3).toISOString() : null,
      // Campo de texto exigido ao abrir (por exemplo, o defeito) já nasce com a descrição da loja.
      dados: Object.fromEntries(camposDoTipo(config, tipo.chave).filter((c) => c.obrigatorio === 'criar' && c.tipo.startsWith('texto')).map((c) => [c.chave, o.servico.slice(0, c.tipo === 'texto' ? 200 : 1000)])),
      loja: { receber: o.receber, conferidos: o.conferidos, pecas: o.pecas },
    };
    return { ...novo, marca: await sha256(JSON.stringify(novo)) };
  })) };
}

/** Lê da própria cópia gravada, e só se for esta versão: uma lista atrasada não desfaz uma mais nova. */
export function aplicarCampo(db: D1Database, versao: number, t: string): D1PreparedStatement[] {
  const J = "FROM loja_copia lc, json_each(lc.json, '$.os') j", V = "lc.chave = 'campo' AND lc.versao = ?1", v = (c: string) => `j.value ->> '${c}'`;
  const CLIENTE = `COALESCE((SELECT id FROM clientes WHERE lower(nome) = lower(${v('cliente')}) AND ativo = 1 ORDER BY id = ${v('clienteId')} DESC LIMIT 1), ${v('clienteId')})`;
  const LOCAL = `(SELECT l.id FROM locais l WHERE l.cliente_id = ${CLIENTE} AND lower(l.endereco) = lower(${v('endereco')}) AND l.ativo = 1 LIMIT 1)`;
  const TECNICO = `(SELECT id FROM usuarios WHERE ativo = 1 AND senha_hash <> 'sem-senha' AND lower(nome) = lower(${v('tecnico')}) ORDER BY perfil = 'tecnico' DESC LIMIT 1)`;
  // Quem assina a criação no histórico: o administrador mais antigo.
  const DONO = "(SELECT id FROM usuarios WHERE perfil = 'admin' AND senha_hash <> 'sem-senha' ORDER BY ativo DESC, criado_em LIMIT 1)";
  const evento = (tipo: string, de: string, para: string, obs: string, resto: string) => `INSERT INTO ordem_eventos (ordem_id, usuario_id, tipo, de, para, observacao, em) SELECT o.id, ${DONO}, '${tipo}', ${de}, ${para}, ${obs}, ?2 ${resto}`;
  const NOVO_STATUS = `CASE WHEN o.status = 'concluida' AND ${v('rodada')} > o.loja_rodada THEN 'em_atendimento' WHEN o.status IN ('aberta','agendada') THEN iif(${v('inicio')} IS NULL, 'aberta', 'agendada') ELSE o.status END`;
  const E = "FROM loja_copia lc, json_each(lc.json, '$.encerradas') j JOIN ordens o ON o.loja_os = j.value ->> 'id'";
  const sql = [
    `INSERT INTO clientes (id, nome, busca, telefone, criado_em) SELECT ${v('clienteId')}, ${v('cliente')}, ${v('buscaCliente')}, nullif(${v('telefone')}, ''), ?2 ${J} WHERE ${V} AND NOT EXISTS (SELECT 1 FROM clientes c WHERE lower(c.nome) = lower(${v('cliente')}) AND c.ativo = 1) ON CONFLICT(id) DO UPDATE SET ativo = 1`,
    `INSERT INTO locais (id, cliente_id, apelido, endereco) SELECT ${v('localId')}, ${CLIENTE}, 'Endereço da OS', ${v('endereco')} ${J} WHERE ${V} AND ${v('endereco')} <> '' AND ${LOCAL} IS NULL AND ?2 IS NOT NULL ON CONFLICT(id) DO UPDATE SET ativo = 1, cliente_id = excluded.cliente_id`,
    evento('loja', 'o.status', NOVO_STATUS, `CASE WHEN o.status = 'concluida' THEN 'Reaberta pela loja' ELSE 'Atualizada pela loja' END`, `${J} JOIN ordens o ON o.loja_os = ${v('id')} WHERE ${V} AND o.loja_marca IS NOT ${v('marca')} AND (o.status NOT IN ('concluida','cancelada') OR ${v('rodada')} > o.loja_rodada) AND (o.inicio_previsto IS NOT ${v('inicio')} OR o.tecnico_id IS NOT ${TECNICO} OR o.descricao IS NOT ${v('servico')} OR ${v('rodada')} > o.loja_rodada)`),
    `UPDATE ordens AS o SET cliente_id = ${CLIENTE}, local_id = ${LOCAL}, tipo = ${v('tipo')}, descricao = ${v('servico')}, busca = ${v('busca')}, tecnico_id = ${TECNICO}, equipe_id = NULL, inicio_previsto = ${v('inicio')}, fim_previsto = ${v('fim')},
      status = ${NOVO_STATUS}, concluida_em = iif(${v('rodada')} > o.loja_rodada, NULL, o.concluida_em), check_out_em = iif(${v('rodada')} > o.loja_rodada, NULL, o.check_out_em),
      loja = j.value -> 'loja', loja_marca = ${v('marca')}, loja_rodada = ${v('rodada')}, atualizado_em = ?2, revisao = o.revisao + 1
      ${J} WHERE ${V} AND o.loja_os = ${v('id')} AND o.loja_marca IS NOT ${v('marca')} AND o.status <> 'cancelada'`,
    `INSERT INTO ordens (id, numero, cliente_id, local_id, tipo, status, descricao, dados, busca, tecnico_id, inicio_previsto, fim_previsto, criado_por, criado_em, atualizado_em, loja_os, loja_numero, loja, loja_marca, loja_rodada)
      SELECT ${v('ordem')}, (SELECT COALESCE(MAX(numero), 0) FROM ordens) + row_number() OVER (ORDER BY ${v('numero')}), ${CLIENTE}, ${LOCAL}, ${v('tipo')}, iif(${v('inicio')} IS NULL, 'aberta', 'agendada'), ${v('servico')}, j.value -> 'dados', ${v('busca')}, ${TECNICO}, ${v('inicio')}, ${v('fim')}, ${DONO}, ?2, ?2, ${v('id')}, ${v('numero')}, j.value -> 'loja', ${v('marca')}, ${v('rodada')}
      ${J} WHERE ${V} AND NOT EXISTS (SELECT 1 FROM ordens o WHERE o.loja_os = ${v('id')})`,
    evento('criada', 'NULL', 'o.status', "'Enviada pela loja'", `${J} JOIN ordens o ON o.loja_os = ${v('id')} WHERE ${V} AND o.criado_em = ?2 AND NOT EXISTS (SELECT 1 FROM ordem_eventos e WHERE e.ordem_id = o.id)`),
    evento('loja', 'o.status', "j.value ->> 'como'", "CASE j.value ->> 'como' WHEN 'concluida' THEN 'Concluída na loja' ELSE 'Cancelada na loja' END", `${E} WHERE ${V} AND o.status NOT IN ('concluida','cancelada')`),
    `UPDATE ordens AS o SET status = j.value ->> 'como', concluida_em = iif(j.value ->> 'como' = 'concluida', ?2, NULL), atualizado_em = ?2, revisao = o.revisao + 1 FROM loja_copia lc, json_each(lc.json, '$.encerradas') j WHERE ${V} AND o.loja_os = j.value ->> 'id' AND o.status NOT IN ('concluida','cancelada')`,
    // Aberta aqui e desconhecida na loja (outro PDV, backup antigo): ninguém mais vai encerrar.
    `UPDATE ordens SET status = 'cancelada', atualizado_em = ?2, revisao = revisao + 1 WHERE loja_os IS NOT NULL AND status NOT IN ('concluida','cancelada') AND EXISTS (SELECT 1 FROM loja_copia lc WHERE ${V})
      AND loja_os NOT IN (SELECT ${v('id')} ${J} WHERE ${V}) AND loja_os NOT IN (SELECT j.value ->> 'id' FROM loja_copia lc, json_each(lc.json, '$.encerradas') j WHERE ${V})`,
  ];
  return sql.map((x) => db.prepare(x).bind(versao, t));
}

const texto = (v: unknown) => typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : Array.isArray(v) ? v.join(', ') : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : String(v);

/** O que mudou na rua desde a última confirmação do PDV. Vai o retrato inteiro de cada ordem: receber duas vezes não soma nada. */
export async function execucao(db: D1Database, config: Config) {
  const { results: os } = await db.prepare(`SELECT o.*, t.nome tecnico FROM ordens o LEFT JOIN usuarios t ON t.id = o.tecnico_id WHERE o.loja_os IS NOT NULL AND o.loja_seq > o.loja_vista ORDER BY o.atualizado_em LIMIT 10`).all<any>();
  if (!os.length) return [];
  const ids = JSON.stringify(os.map((o) => o.id)), em = 'IN (SELECT value FROM json_each(?))';
  const [an, rec, ev] = await db.batch<any>([
    db.prepare(`SELECT id, ordem_id, tipo, momento, legenda, criado_em em FROM anexos WHERE ordem_id ${em} ORDER BY criado_em`).bind(ids),
    db.prepare(`SELECT r.id, r.ordem_id, r.valor, r.forma, r.em, u.nome quem FROM loja_recebimentos r JOIN usuarios u ON u.id = r.usuario_id WHERE r.ordem_id ${em} ORDER BY r.em`).bind(ids),
    db.prepare(`SELECT ordem_id, observacao FROM ordem_eventos WHERE ordem_id ${em} AND tipo IN ('check_out','status') AND observacao IS NOT NULL ORDER BY id`).bind(ids),
  ]);
  const de = (l: any[], id: string) => l.filter((x) => x.ordem_id === id).map(({ ordem_id: _o, ...x }) => x);
  return os.map((o) => {
    const dados = JSON.parse(o.dados), marcados = JSON.parse(o.checklist);
    return {
      os: o.loja_os, seq: o.loja_seq, rodada: o.loja_rodada, status: o.status, tecnico: o.tecnico ?? '', checkIn: o.check_in_em, checkOut: o.check_out_em ?? o.concluida_em, observacao: ev!.results.filter((x) => x.ordem_id === o.id).at(-1)?.observacao ?? '',
      respostas: config.campos.filter((c) => dados[c.chave] !== undefined).map((c) => ({ rotulo: c.rotulo, valor: texto(dados[c.chave]) })),
      checklist: config.checklist.filter((c) => marcados[c.chave] !== undefined).map((c) => ({ rotulo: c.rotulo, feito: !!marcados[c.chave] })),
      pecas: o.loja_uso ? JSON.parse(o.loja_uso) : null, anexos: de(an!.results, o.id), recebimentos: de(rec!.results, o.id),
    };
  });
}
export const confirmar = (db: D1Database, vistos: { os: string; seq: number }[]) =>
  db.prepare("UPDATE ordens AS o SET loja_vista = MAX(o.loja_vista, j.value ->> 'seq') FROM json_each(?) j WHERE o.loja_os = j.value ->> 'os'").bind(JSON.stringify(vistos));
