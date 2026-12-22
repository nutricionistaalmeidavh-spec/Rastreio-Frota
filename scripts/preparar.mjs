// Junta nicho + cliente e gera a configuração do Worker. Uso: CLIENTE=demo npm run preparar
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { lerCliente } from './clientes.ts';

const cliente = process.env.CLIENTE || 'demo', { arquivo: c, config } = lerCliente(cliente);
const versao = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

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
console.log(`Cliente "${cliente}" (${config.nicho}) preparado para o Worker ${i.worker}.`);
