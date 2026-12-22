// Gera a configuração da demonstração. Os clientes de verdade são montados e publicados pelo painel de licenças (pasta central/).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { configSchema } from '../core/config.ts';
import { juntar } from '../core/juntar.ts';

const ler = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const c = ler('clientes/demo/config.json'), config = configSchema.parse(juntar(ler(`nichos/${c.nicho}.json`), c.ajustes)), { version: versao } = ler('package.json');

const raiz = new URL('../', import.meta.url);
mkdirSync(new URL('gerado/', raiz), { recursive: true });
writeFileSync(new URL('gerado/config.json', raiz), JSON.stringify(config, null, 2));
writeFileSync(new URL('gerado/versao.json', raiz), JSON.stringify({ versao }));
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
console.log(`Demonstração (${config.nicho}) preparada para o Worker ${i.worker}.`);
