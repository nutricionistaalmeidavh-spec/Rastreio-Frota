// Relatório por período. Meses fechados ficam guardados em relatorio_meses e os gatilhos do banco apagam o mês
// quando uma ordem dele muda. As pontas do período e o mês atual são sempre contados na hora.
import { trechos } from '../core/relatorio.ts';
import { agora } from './base.ts';

type Grupo = [tecnico: string | null, equipe: string | null, tipo: string, n: number, minutos: number, comTempo: number, atrasadas: number, comAgenda: number];
type Trecho = { criadas: number; grupos: string; clientes: string };

const FIM = "o.status = 'concluida' AND o.concluida_em >= ?1 AND o.concluida_em < ?2", DAS = 'FROM ordens o INDEXED BY idx_ordens_concluida', TEMPO = 'o.iniciada_em IS NOT NULL AND o.concluida_em > o.iniciada_em';
/** Um comando só: conta e guarda no mesmo instante, sem brecha para uma mudança entrar no meio. */
const CONTAR = `SELECT ?1 de, ?2 ate, (SELECT COUNT(*) FROM ordens WHERE criado_em >= ?1 AND criado_em < ?2) criadas,
  (SELECT COALESCE(json_group_array(json_array(tecnico_id, equipe_id, tipo, n, minutos, tempo, atrasadas, agenda)), '[]') FROM (SELECT o.tecnico_id, o.equipe_id, o.tipo, COUNT(*) n,
    COALESCE(SUM(CASE WHEN ${TEMPO} THEN (julianday(o.concluida_em) - julianday(o.iniciada_em)) * 1440 END), 0) minutos, SUM(${TEMPO}) tempo,
    SUM(o.inicio_previsto IS NOT NULL AND o.iniciada_em IS NOT NULL AND julianday(o.iniciada_em) - julianday(o.inicio_previsto) > 15.0 / 1440) atrasadas, SUM(o.inicio_previsto IS NOT NULL AND o.iniciada_em IS NOT NULL) agenda
    ${DAS} WHERE ${FIM} GROUP BY o.tecnico_id, o.equipe_id, o.tipo)) grupos,
  (SELECT COALESCE(json_group_array(json_array(cliente_id, n)), '[]') FROM (SELECT o.cliente_id, COUNT(*) n ${DAS} WHERE ${FIM} GROUP BY o.cliente_id)) clientes`;

export async function relatorio(db: D1Database, de: string, ate: string, fuso: string) {
  const ts = trechos(de, ate, fuso, agora()), fechados = ts.filter((t) => t.fechado);
  const tem = new Map<string, Trecho>();
  if (fechados.length) for (const x of (await db.prepare('SELECT * FROM relatorio_meses WHERE de >= ? AND de < ?').bind(de, ate).all<Trecho & { de: string; ate: string }>()).results) tem.set(`${x.de}|${x.ate}`, x);
  const falta = ts.filter((t) => !tem.has(`${t.de}|${t.ate}`));
  const r = await db.batch<any>([
    db.prepare(`SELECT COUNT(DISTINCT h.ordem_id) n FROM ordem_eventos h INDEXED BY idx_eventos_cancelada JOIN ordens o ON o.id = h.ordem_id WHERE h.para = 'cancelada' AND h.em >= ? AND h.em < ? AND o.status = 'cancelada'`).bind(de, ate),
    db.prepare("SELECT id, nome FROM usuarios"), db.prepare('SELECT id, nome FROM equipes'),
    ...falta.map((t) => db.prepare(t.fechado ? `INSERT INTO relatorio_meses (de, ate, criadas, grupos, clientes) ${CONTAR} WHERE true ON CONFLICT(de, ate) DO UPDATE SET criadas = excluded.criadas, grupos = excluded.grupos, clientes = excluded.clientes RETURNING *` : CONTAR).bind(t.de, t.ate)),
  ]);
  const nomes = new Map<string, string>([...r[1]!.results, ...r[2]!.results].map((x: any) => [x.id, x.nome])), partes = [...ts.flatMap((t) => tem.get(`${t.de}|${t.ate}`) ?? []), ...r.slice(3).map((x) => x.results[0] as Trecho)];

  const soma = () => ({ concluidas: 0, minutos: 0, tempo: 0, atrasadas: 0, comAgenda: 0 }), geral = soma(), resp = new Map<string, ReturnType<typeof soma> & { nome: string }>(), tipos = new Map<string, ReturnType<typeof soma>>(), cli = new Map<string, number>();
  let criadas = 0;
  for (const p of partes) {
    criadas += p.criadas;
    for (const [t, e, tipo, n, min, tempo, atr, ag] of JSON.parse(p.grupos) as Grupo[]) {
      const k = t ?? e ?? '-'; if (!resp.has(k)) resp.set(k, { nome: nomes.get(k) ?? 'Sem responsável', ...soma() }); if (!tipos.has(tipo)) tipos.set(tipo, soma());
      for (const x of [geral, resp.get(k)!, tipos.get(tipo)!]) { x.concluidas += n; x.minutos += min; x.tempo += tempo; x.atrasadas += atr; x.comAgenda += ag; }
    }
    for (const [id, n] of JSON.parse(p.clientes) as [string, number][]) cli.set(id, (cli.get(id) ?? 0) + n);
  }
  const media = <T extends { minutos: number; tempo: number }>({ minutos, tempo, ...x }: T) => ({ ...x, minutos: tempo ? minutos / tempo : null }), ordem = (a: any, b: any) => b.concluidas - a.concluidas || (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR');
  // Empate na décima posição se resolve pelo nome; por isso busca alguns a mais.
  const topo = [...cli].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60), nc = topo.length ? (await db.prepare('SELECT id, nome FROM clientes WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(topo.map((x) => x[0]))).all<{ id: string; nome: string }>()).results : [], nomeCli = new Map(nc.map((x) => [x.id, x.nome]));
  return {
    geral: { criadas, canceladas: r[0]!.results[0].n as number, ...media(geral) }, porResponsavel: [...resp.values()].map(media).sort(ordem),
    porTipo: [...tipos].map(([tipo, x]) => ({ tipo, ...media(x) })).sort(ordem), porCliente: topo.map(([id, n]) => ({ nome: nomeCli.get(id) ?? '', concluidas: n })).sort(ordem).slice(0, 10),
  };
}
