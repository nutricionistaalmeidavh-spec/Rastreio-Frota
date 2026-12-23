import { avisosDasContas, type Aviso, type Copia } from '../core/loja.ts';
import { agora, ESPERANDO, lerConfig, type Env } from './base.ts';
import { acordar } from './push.ts';

/** Grava só o que ainda não tinha sido avisado e acorda os celulares uma vez por grupo. */
export async function avisar(env: Env, lista: Aviso[]) {
  if (!lista.length) return;
  const r = await env.DB.batch<{ id: string }>(lista.map((a) => env.DB.prepare('INSERT INTO avisos (id, dinheiro, titulo, texto, rota, em) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id').bind(a.id, +a.dinheiro, a.titulo.slice(0, 120), a.texto.slice(0, 300), a.rota, agora())));
  const novos = lista.filter((_, i) => r[i]!.results.length);
  if (novos.length) await acordar(env, novos.every((a) => a.dinheiro));
}
export const horaLocal = (fuso: string, d: Date) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value])); return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) }; };

/** De hora em hora, das 7h às 21h: conta que vence hoje e atendimento atrasado. Funciona com o PC da loja desligado. */
export async function rotinaAvisos(env: Env, quando: Date) {
  const { config } = await lerConfig(env.DB), { dia, hora } = horaLocal(config.rastreio.fuso, quando);
  if (hora === 3) await env.DB.prepare('DELETE FROM avisos WHERE em < ?').bind(new Date(quando.getTime() - 60 * 864e5).toISOString()).run();
  if (hora < 7 || hora > 21) return;
  const contas = await env.DB.prepare("SELECT json FROM loja_copia WHERE chave = 'contas'").first<{ json: string }>();
  const { results } = await env.DB.prepare(`SELECT o.id, COALESCE(o.loja_numero || ' da loja', '#' || o.numero) numero, c.nome cliente FROM ordens o JOIN clientes c ON c.id = o.cliente_id WHERE o.status IN ${ESPERANDO} AND o.inicio_previsto < ? AND o.inicio_previsto > ? ORDER BY o.inicio_previsto LIMIT 10`)
    .bind(new Date(quando.getTime() - 15 * 60e3).toISOString(), new Date(quando.getTime() - 864e5).toISOString()).all<{ id: string; numero: string; cliente: string }>();
  await avisar(env, [
    ...(contas ? avisosDasContas(JSON.parse(contas.json) as Copia['contas'], dia) : []),
    ...results.map((o) => ({ id: `ordem:${o.id}`, dinheiro: false, titulo: 'Atendimento atrasado', texto: `${o.numero}, ${o.cliente}: passou do horário e ninguém começou.`, rota: `/ordens/${o.id}` })),
  ]);
}
