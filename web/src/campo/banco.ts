// Guarda local do app de campo. A fila só perde um item quando o servidor confirma.
import type { Comando } from '../../../core/campo.ts';

export type ItemFila = {
  seq?: number; usuarioId: string; ordemId: string; numero: number; estado: 'pendente' | 'recusado'; erro?: string; enviando?: boolean;
} & ({ tipo: 'comando'; comando: Comando } | { tipo: 'anexo'; anexo: { id: string; tipo: 'foto' | 'assinatura'; momento: string | null; legenda: string | null; criado_em: string }; arquivo: Blob });

let aberto: Promise<IDBDatabase> | null = null;
const abrir = () => (aberto ??= new Promise((ok, erro) => {
  const r = indexedDB.open('campo', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('guardado'); r.result.createObjectStore('fila', { keyPath: 'seq', autoIncrement: true }); };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
  r.onerror = () => { aberto = null; erro(new Error('Este navegador não deixa guardar dados. Saia do modo anônimo.')); };
}));

/** Transação única: ou tudo é gravado, ou nada. Espera a confirmação do disco. */
export async function gravar<T>(fn: (guardado: IDBObjectStore, fila: IDBObjectStore) => T | Promise<T>): Promise<T> {
  const db = await abrir(), t = db.transaction(['guardado', 'fila'], 'readwrite', { durability: 'strict' });
  const fim = new Promise<void>((ok, erro) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => erro(t.error?.name === 'QuotaExceededError' ? new Error('O celular está sem espaço. Libere espaço para guardar as fotos.') : new Error('Não consegui guardar neste celular.')); });
  fim.catch(() => {});
  let r: T;
  try { r = await fn(t.objectStore('guardado'), t.objectStore('fila')); } catch (e) { try { t.abort(); } catch { /* já encerrada */ } throw e; }
  await fim; return r;
}
export const pedir = <T>(r: IDBRequest<T>) => new Promise<T>((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
export const ler = async <T>(chave: string): Promise<T | undefined> => pedir((await abrir()).transaction('guardado').objectStore('guardado').get(chave));
export const lerFila = async (usuarioId: string): Promise<ItemFila[]> => (await pedir<ItemFila[]>((await abrir()).transaction('fila').objectStore('fila').getAll())).filter((i) => i.usuarioId === usuarioId);
export const esquecerSessao = () => gravar((g) => { g.delete('sessao'); g.delete('pacote'); }).catch(() => {});
