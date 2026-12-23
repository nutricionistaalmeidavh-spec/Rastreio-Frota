import { useSyncExternalStore } from 'react';
import type { Config } from '../../../core/config.ts';
import { aplicarComando, juntarDados, type Comando, type Gps, type TipoComando } from '../../../core/campo.ts';
import { api, ErroApi } from '../api.ts';
import { gravar, ler, lerFila, pedir, type ItemFila } from './banco.ts';

export type Pacote = { em: string; usuario: { id: string; nome: string }; config: Config; comFotos: boolean; ordens: any[]; cortado?: boolean; temLoja?: boolean; marcaConfig?: string; marcaOrdens?: string };
type Estado = { pacote: Pacote | null; fila: ItemFila[]; situacao: 'ok' | 'enviando' | 'sem_internet'; carregado: boolean; erro: string | null };

let estado: Estado = { pacote: null, fila: [], situacao: 'ok', carregado: false, erro: null }, usuario = '', rodando = false, denovo = false;
const ouvintes = new Set<() => void>(), canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('campo') : null;
const mudar = (p: Partial<Estado>) => { estado = { ...estado, ...p }; ouvintes.forEach((f) => f()); };
export const useCampo = () => useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => estado);

async function recarregar() {
  const [p, fila] = await Promise.all([ler<Pacote>('pacote'), lerFila(usuario)]);
  mudar({ pacote: p?.usuario.id === usuario ? p : null, fila, carregado: true });
}
const avisar = async () => { await recarregar(); canal?.postMessage(1); };
canal?.addEventListener('message', () => { if (usuario) void recarregar(); });

export async function iniciar(id: string) {
  usuario = id; mudar({ pacote: null, fila: [], carregado: false, erro: null });
  try { await recarregar(); } catch (e) { mudar({ carregado: true, erro: (e as Error).message }); return; }
  void navigator.storage?.persist?.();
  void sincronizar();
}
export const parar = () => { usuario = ''; };

const trancar = (fn: () => Promise<void>) => navigator.locks ? navigator.locks.request('campo-fila', { ifAvailable: true }, async (l) => { if (l) await fn(); }) : fn();

/** Envia na ordem em que aconteceu. Falha de rede para tudo e tenta depois; recusa do servidor fica visível para a pessoa resolver. */
export async function sincronizar() {
  if (!usuario) return;
  if (rodando) { denovo = true; return; }
  rodando = true; const dono = usuario;
  try {
    await trancar(async () => {
      mudar({ situacao: 'enviando' });
      for (;;) {
        denovo = false;
        const item = await gravar(async (_g, f) => {
          const i = (await pedir<ItemFila[]>(f.getAll())).find((x) => x.usuarioId === dono && x.estado === 'pendente');
          if (i) f.put({ ...i, enviando: true }); return i;
        });
        if (!item || usuario !== dono) break;
        try {
          const nova = item.tipo === 'comando' ? await api(`/ordens/${item.ordemId}/comandos`, 'POST', item.comando)
            : await api(`/ordens/${item.ordemId}/anexos/${item.anexo.id}?${new URLSearchParams({ tipo: item.anexo.tipo, em: item.anexo.criado_em, ...(item.anexo.momento ? { momento: item.anexo.momento } : {}), ...(item.anexo.legenda ? { legenda: item.anexo.legenda } : {}) })}`, 'PUT', item.arquivo);
          await gravar(async (g, f) => {
            const p = await pedir<Pacote | undefined>(g.get('pacote'));
            if (p) g.put({ ...p, marcaOrdens: undefined, ordens: p.ordens.map((o) => (o.id === item.ordemId ? { ...o, ...nova } : o)) }, 'pacote');
            f.delete(item.seq!);
          });
        } catch (e) {
          const x = e as ErroApi, recusou = x instanceof ErroApi && [400, 403, 404, 409, 413].includes(x.status) && x.codigo !== 'TROCAR_SENHA';
          if (!recusou) throw e;
          await gravar((_g, f) => { f.put({ ...item, enviando: false, estado: 'recusado', erro: [x.message, ...Object.values(x.campos)].join(' ') }); });
        }
        await avisar();
      }
      // Diz o que já tem guardado; o servidor devolve só o que mudou.
      const tem = estado.pacote?.usuario.id === dono ? estado.pacote : null;
      const p = await api<Partial<Pacote>>(`/campo?${new URLSearchParams({ config: tem?.marcaConfig ?? '', ordens: tem?.marcaOrdens ?? '' })}`);
      if (usuario === dono) { await gravar((g) => { g.put({ ...(tem ?? {}), ...p }, 'pacote'); }); await avisar(); }
      mudar({ situacao: 'ok', erro: null });
    });
    if (estado.situacao === 'enviando') mudar({ situacao: 'ok' });
  } catch (e) { mudar(e instanceof ErroApi ? { situacao: 'sem_internet' } : { situacao: 'ok', erro: (e as Error).message }); }
  finally { rodando = false; if (denovo && estado.situacao === 'ok') { denovo = false; void sincronizar(); } }
}
addEventListener('online', () => void sincronizar());
document.addEventListener('visibilitychange', () => { if (!document.hidden) void sincronizar(); });
setInterval(() => { if (usuario && !document.hidden && (estado.fila.some((i) => i.estado === 'pendente') || estado.situacao === 'sem_internet')) void sincronizar(); }, 20_000);
setInterval(() => { if (usuario && !document.hidden) void sincronizar(); }, 180_000);

type Ordem = { id: string; numero: number };
export async function comandar(o: Ordem, tipo: TipoComando, x: Partial<Comando> = {}) {
  const novo: Comando = { em: new Date().toISOString(), ...x, id: crypto.randomUUID(), tipo };
  await gravar(async (_g, f) => {
    const meus = (await pedir<ItemFila[]>(f.getAll())).filter((i) => i.usuarioId === usuario && i.ordemId === o.id), ult = meus.at(-1);
    // Preenchimento seguido vira um envio só, desde que o anterior ainda não tenha saído.
    if (tipo === 'salvar' && ult?.tipo === 'comando' && ult.estado === 'pendente' && !ult.enviando && ult.comando.tipo === 'salvar') {
      f.put({ ...ult, comando: { ...ult.comando, em: novo.em, dados: { ...ult.comando.dados, ...novo.dados }, checklist: { ...ult.comando.checklist, ...novo.checklist }, ...(novo.pecas ? { pecas: novo.pecas } : {}) } }); return;
    }
    if (tipo === 'check_out') for (const i of meus) if (i.estado === 'recusado' && i.tipo === 'comando' && i.comando.tipo === 'check_out') f.delete(i.seq!);
    f.add({ usuarioId: usuario, ordemId: o.id, numero: o.numero, estado: 'pendente', tipo: 'comando', comando: novo } satisfies ItemFila);
  });
  await avisar(); void sincronizar();
}
export async function anexar(o: Ordem, arquivo: Blob, tipo: 'foto' | 'assinatura', momento: string | null, legenda: string | null = null) {
  await gravar((_g, f) => { f.add({ usuarioId: usuario, ordemId: o.id, numero: o.numero, estado: 'pendente', tipo: 'anexo', arquivo, anexo: { id: crypto.randomUUID(), tipo, momento, legenda, criado_em: new Date().toISOString() } } satisfies ItemFila); });
  await avisar(); void sincronizar();
}
export async function descartar(seq: number) { await gravar((_g, f) => { f.delete(seq); }); await avisar(); }
export async function tentarDeNovo(seq: number) { await gravar(async (_g, f) => { const i = await pedir<ItemFila | undefined>(f.get(seq)); if (i) f.put({ ...i, estado: 'pendente', erro: undefined }); }); await avisar(); void sincronizar(); }

/** A ordem como a pessoa deve ver agora: o que veio do servidor mais o que ainda está na fila. */
export function verOrdem(e: Estado, id: string): any | null {
  let o = e.pacote?.ordens.find((x) => x.id === id); if (!o) return null;
  const recusado: Record<string, any> = {};
  for (const i of e.fila) {
    if (i.ordemId !== id) continue;
    if (i.estado === 'pendente') {
      if (i.tipo === 'comando') o = aplicarComando(o, i.comando);
      else if (!o.anexos.some((a: any) => a.id === i.anexo.id)) o = { ...o, anexos: [...o.anexos, { ...i.anexo, arquivo: i.arquivo, seq: i.seq }] };
    } else if (i.tipo === 'comando' && i.comando.tipo === 'check_out') Object.assign(recusado, i.comando.dados);
  }
  // Conclusão recusada não perde o que foi digitado.
  return Object.keys(recusado).length && o.status === 'em_atendimento' ? { ...o, dados: juntarDados(o.dados, recusado) } : o;
}

export const localizar = () => new Promise<Gps | null>((ok) => {
  if (!navigator.geolocation) return ok(null);
  const t = setTimeout(() => ok(null), 13_000), fim = (g: Gps | null) => { clearTimeout(t); ok(g); };
  navigator.geolocation.getCurrentPosition((p) => fim({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) }), () => fim(null), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 });
});

export async function reduzirFoto(arquivo: Blob): Promise<Blob> {
  const img = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Não consegui abrir essa foto. Tente tirar outra.'); });
  const f = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * f); c.height = Math.round(img.height * f); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); img.close();
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.8));
  if (!b) throw new Error('Não consegui preparar essa foto.');
  return b;
}
