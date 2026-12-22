import { Falha } from './falha.ts';
import type { Nuvem } from './cloudflare.ts';
import type { Config } from '../core/config.ts';

export type Cliente = { id: string; nicho: string; nome: string; plano: string; contato: string; ajustes: string; conta_id: string | null; conta_nome: string | null; d1_id: string | null; com_fotos: number; envio: string | null; url: string | null; versao: string | null; publicado_em: string | null; instalacao_id: string | null; revisao: number; publicada_revisao: number | null; criado_em: string; modo: 'artisys' | 'cliente'; fila: 'pedido' | 'fazendo' | null; pedido_em: string | null; pedido_revisao: number | null; etapa: number; falha: string | null; codigo: string | null; chave: string | null };
/** Clientes hospedados pela ArtiSys ganham endereço no domínio dela. */
const DOMINIO = 'artisys.dev', ZONA = 'e5771d288f23172d3fab970d402aaf59';
export type Pacote = { versao: string; compatibilidade: string; headers: string; arquivos: Record<string, { hash: string; size: number; tipo: string }>; migracoes: { nome: string; sql: string }[] };
type Ambiente = { DB: D1Database; ASSETS: Fetcher };
export const PASSOS = ['preparar', 'banco', 'arquivos', 'sistema', 'ativar'] as const;
export type Passo = (typeof PASSOS)[number];

const worker = (c: Cliente) => `campo-${c.id}`, conta = (c: Cliente) => { if (!c.conta_id) throw new Falha(400, 'Escolha a conta Cloudflare do cliente.'); return `/accounts/${c.conta_id}`; };
const ler = async (env: Ambiente, caminho: string) => { const r = await env.ASSETS.fetch(`https://pacote/pacote/${caminho}`); if (!r.ok) throw new Falha(502, 'O pacote desta versão está incompleto. Publique o repositório de novo.'); return r; };
export const lerPacote = async (env: Ambiente) => (await ler(env, 'pacote.json')).json() as Promise<Pacote>;
const guardar = (env: Ambiente, c: Cliente, p: Partial<Cliente>) => { Object.assign(c, p); const k = Object.keys(p); return env.DB.prepare(`UPDATE clientes SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`).bind(...Object.values(p), c.id).run(); };
/** Código que a pessoa digita uma vez: sem letras que se confundem. */
export const codigo = () => { const L = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b: number[] = []; while (b.length < 16) for (const x of crypto.getRandomValues(new Uint8Array(32))) if (x < 248 && b.length < 16) b.push(x % 31); return b.map((x) => L[x]).join('').replace(/(.{4})(?=.)/g, '$1-'); };
const segredo = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Cada passo pode ser repetido sem estragar o anterior: se a internet cair no meio, é só publicar de novo. */
export async function executar(passo: Passo, env: Ambiente, cf: Nuvem, c: Cliente, config: Config, extra: { chave?: string; codigo?: string }): Promise<Record<string, unknown>> {
  const a = conta(c), nome = worker(c), sql = (q: string, params?: unknown[]) => cf.pedir<any[]>('gravar no banco', 'POST', `${a}/d1/database/${c.d1_id}/query`, { sql: q, ...(params ? { params } : {}) });

  if (passo === 'preparar') {
    if (!c.d1_id) {
      const tem = (await cf.pedir<any[]>('consultar os bancos', 'GET', `${a}/d1/database?name=${encodeURIComponent(nome)}&per_page=50`)).find((d) => d.name === nome);
      const d = tem ?? await cf.pedir('criar o banco', 'POST', `${a}/d1/database`, { name: nome });
      await guardar(env, c, { d1_id: d.uuid });
    }
    // Sem armazenamento ativo na conta o sistema funciona, só não guarda fotos e assinaturas.
    const b = await cf.cru('GET', `${a}/r2/buckets/${nome}-fotos`), fotos = b.ok || (await cf.cru('POST', `${a}/r2/buckets`, { name: `${nome}-fotos` })).ok;
    if (!fotos && c.com_fotos) throw new Falha(502, 'O armazenamento de fotos deste cliente não respondeu. Nada foi alterado; tente de novo.');
    await guardar(env, c, { com_fotos: fotos ? 1 : 0 });
    return { fotos };
  }
  if (!c.d1_id) throw new Falha(409, 'Comece a publicação do início.');
  const pacote = await lerPacote(env);

  if (passo === 'banco') {
    await sql('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);');
    const feitas = new Set((await sql('SELECT name FROM d1_migrations'))[0]?.results.map((x: any) => x.name)); let novas = 0;
    for (const m of pacote.migracoes) if (!feitas.has(m.nome)) { await sql(`${m.sql}\n;INSERT INTO d1_migrations (name) VALUES ('${m.nome.replace(/'/g, "''")}');`); novas++; }
    return { novas };
  }
  if (passo === 'arquivos') {
    const s = await cf.pedir<{ jwt: string; buckets?: string[][] }>('enviar as telas', 'POST', `${a}/workers/scripts/${nome}/assets-upload-session`, { manifest: Object.fromEntries(Object.entries(pacote.arquivos).map(([k, v]) => [k, { hash: v.hash, size: v.size }])) });
    const tipos = new Map(Object.values(pacote.arquivos).map((v) => [v.hash, v.tipo])); let fim = s.buckets?.flat().length ? '' : s.jwt;
    for (const lote of s.buckets ?? []) {
      const f = new FormData(); for (const h of lote) f.append(h, new File([await (await ler(env, `b64/${h}.txt`)).text()], h, { type: tipos.get(h) ?? 'application/null' }), h);
      fim = (await cf.pedir<{ jwt?: string }>('enviar as telas', 'POST', `${a}/workers/assets/upload?base64=true`, f, s.jwt))?.jwt || fim;
    }
    if (!fim) throw new Falha(502, 'A Cloudflare não confirmou o envio das telas. Tente de novo.');
    await guardar(env, c, { envio: fim }); return { arquivos: Object.keys(pacote.arquivos).length };
  }
  if (passo === 'sistema') {
    if (!c.envio) throw new Falha(409, 'Comece a publicação do início.');
    // Os segredos nascem uma vez só. Trocar o das senhas depois derrubaria o acesso de todo mundo.
    const s = await cf.cru('GET', `${a}/workers/scripts/${nome}/settings`);
    if (!s.ok && s.status !== 404) throw new Falha(502, 'Não consegui conferir a instalação atual. Nada foi alterado; tente de novo.');
    const tem = (n: string) => !!s.ok && (s.result?.bindings ?? []).some((b: any) => b.name === n), novo = extra.codigo ?? (tem('CODIGO_PRIMEIRO_ACESSO') ? null : codigo());
    if (c.publicado_em && !tem('SEGREDO_SENHAS')) throw new Falha(409, 'O sistema deste cliente não está mais na conta escolhida. Confira na Cloudflare antes de publicar por cima.');
    const meta = {
      main_module: 'worker.js', compatibility_date: pacote.compatibilidade, observability: { enabled: true }, keep_bindings: ['secret_text', 'secret_key', 'plain_text'],
      bindings: [{ type: 'd1', name: 'DB', id: c.d1_id }, ...(c.com_fotos ? [{ type: 'r2_bucket', name: 'FOTOS', bucket_name: `${nome}-fotos` }] : []),
        ...(tem('SEGREDO_SENHAS') ? [] : [{ type: 'secret_text', name: 'SEGREDO_SENHAS', text: segredo() }]), ...(novo ? [{ type: 'secret_text', name: 'CODIGO_PRIMEIRO_ACESSO', text: novo }] : [])],
      assets: { jwt: c.envio, config: { not_found_handling: 'single-page-application', run_worker_first: ['/api/*'], _headers: pacote.headers } },
    };
    const f = new FormData(), js = 'application/javascript+module'; f.append('metadata', new File([JSON.stringify(meta)], 'metadata.json', { type: 'application/json' }));
    f.append('worker.js', new File([await (await ler(env, 'worker.js')).text()], 'worker.js', { type: js })); f.append('config.js', new File([`export default ${JSON.stringify(config)};`], 'config.js', { type: js }));
    await cf.pedir('instalar o sistema', 'PUT', `${a}/workers/scripts/${nome}`, f); await guardar(env, c, { envio: null });
    return { codigo: novo };
  }
  // ativar
  await cf.pedir('ligar a rotina de hora em hora', 'PUT', `${a}/workers/scripts/${nome}/schedules`, [{ cron: '17 * * * *' }]);
  let sub = (await cf.cru('GET', `${a}/workers/subdomain`)).result?.subdomain as string | undefined;
  if (!sub) sub = (await cf.pedir<{ subdomain: string }>('criar o endereço da conta', 'PUT', `${a}/workers/subdomain`, { subdomain: `${c.id}-campo` })).subdomain;
  await cf.pedir('abrir o endereço', 'POST', `${a}/workers/scripts/${nome}/subdomain`, { enabled: true, previews_enabled: false });
  let url = `https://${nome}.${sub}.workers.dev`; const t = new Date().toISOString();
  if (c.modo === 'artisys') {
    const d = await cf.cru('PUT', `${a}/workers/domains`, { hostname: `${nome}.${DOMINIO}`, service: nome, zone_id: ZONA, environment: 'production' });
    if (d.ok) url = `https://${nome}.${DOMINIO}`; else { console.warn(`Domínio: ${d.erros[0]?.message ?? d.status}`); if (c.url) url = c.url; }
  }
  if (extra.chave) await sql('INSERT INTO manutencao (chave, json) VALUES (?1, ?2) ON CONFLICT(chave) DO UPDATE SET json = excluded.json', ['central', JSON.stringify({ chave: extra.chave, url, ligada_em: t })]);
  await guardar(env, c, { url, versao: pacote.versao, publicado_em: t });
  return { url, versao: pacote.versao };
}

export async function trocarCodigo(cf: Nuvem, c: Cliente) {
  if (!c.publicado_em || !c.url) throw new Falha(409, 'Publique o sistema primeiro.');
  const r = await fetch(`${c.url}/api/inicio`, { signal: AbortSignal.timeout(10_000) }).then((x) => x.json() as any).catch(() => null);
  if (r?.primeiroAcesso === false) throw new Falha(409, 'O cliente já criou a conta. O código não é mais necessário.');
  const novo = codigo(); await cf.pedir('trocar o código', 'PUT', `${conta(c)}/workers/scripts/${worker(c)}/secrets`, { name: 'CODIGO_PRIMEIRO_ACESSO', text: novo, type: 'secret_text' }); return novo;
}
