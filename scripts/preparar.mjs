// Junta nicho + cliente e gera a configuração do Worker. Uso: CLIENTE=demo npm run preparar
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { configSchema } from '../core/config.ts';

const cliente = process.env.CLIENTE || 'demo';
if (!/^[a-z0-9-]+$/.test(cliente)) throw new Error('CLIENTE inválido');
const ler = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const c = ler(`clientes/${cliente}/config.json`);
const base = ler(`nichos/${c.nicho}.json`);

// Objetos são mesclados; listas do cliente substituem as do nicho.
const juntar = (a, b) => {
  if (b === undefined) return a;
  if (Array.isArray(b) || b === null || typeof b !== 'object') return b;
  return Object.fromEntries([...new Set([...Object.keys(a ?? {}), ...Object.keys(b)])].map((k) => [k, juntar(a?.[k], b[k])]));
};
const config = configSchema.parse(juntar(base, c.ajustes ?? {}));

const raiz = new URL('../', import.meta.url);
mkdirSync(new URL('gerado/', raiz), { recursive: true });
writeFileSync(new URL('gerado/config.json', raiz), JSON.stringify(config, null, 2));
writeFileSync(new URL('gerado/versao.json', raiz), JSON.stringify({ versao: ler('package.json').version }));
const i = c.implantacao;
writeFileSync(new URL('wrangler.gerado.json', raiz), JSON.stringify({
  name: i.worker, main: 'api/index.ts', compatibility_date: '2026-12-01',
  workers_dev: true, preview_urls: false, keep_vars: true, observability: { enabled: true },
  assets: { directory: './dist', not_found_handling: 'single-page-application', run_worker_first: ['/api/*'] },
  d1_databases: [{ binding: 'DB', database_name: i.d1Nome, database_id: i.d1Id, migrations_dir: 'migrations' }],
  // Sem bucket o sistema funciona, mas sem fotos nem assinatura.
  ...(i.r2Bucket ? { r2_buckets: [{ binding: 'FOTOS', bucket_name: i.r2Bucket }] } : {}),
  triggers: { crons: ['17 * * * *'] },
}, null, 2));
console.log(`Cliente "${cliente}" (${config.nicho}) preparado para o Worker ${i.worker}.`);
