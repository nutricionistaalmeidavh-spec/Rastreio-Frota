// Gera dist-central: as telas do montador (já feitas pelo vite) e o pacote que o painel instala na conta de cada cliente.
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { build } from 'esbuild';

const saida = 'dist-central/pacote', TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };
rmSync(saida, { recursive: true, force: true }); mkdirSync(`${saida}/b64`, { recursive: true });
// A configuração do cliente fica fora do código: entra como um arquivo à parte na hora de publicar.
await build({ entryPoints: ['api/index.ts'], outfile: `${saida}/worker.js`, bundle: true, minify: true, format: 'esm', target: 'es2024', conditions: ['workerd', 'worker', 'browser'], external: ['cloudflare:*'],
  plugins: [{ name: 'config', setup: (b) => b.onResolve({ filter: /gerado\/config\.json$/ }, () => ({ path: './config.js', external: true })) }] });
const arquivos = {};
for (const f of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (!f.isFile() || f.name === '_headers') continue;
  const p = join(f.parentPath, f.name), b = readFileSync(p), texto = b.toString('base64'), tipo = TIPOS[extname(p)];
  if (!tipo) throw new Error(`Tipo de arquivo sem definição: ${p}`);
  const hash = createHash('sha256').update(texto).update(extname(p)).digest('hex').slice(0, 32);
  arquivos[p.slice('dist'.length).replaceAll('\\', '/')] = { hash, size: b.length, tipo }; writeFileSync(`${saida}/b64/${hash}.txt`, texto);
}
const migracoes = readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort().map((nome) => ({ nome, sql: readFileSync(`migrations/${nome}`, 'utf8') }));
const versao = JSON.parse(readFileSync('package.json', 'utf8')).version, compatibilidade = JSON.parse(readFileSync('wrangler.gerado.json', 'utf8')).compatibility_date;
writeFileSync(`${saida}/pacote.json`, JSON.stringify({ versao, compatibilidade, headers: readFileSync('dist/_headers', 'utf8'), arquivos, migracoes }));
console.log(`Pacote ${versao}: ${Object.keys(arquivos).length} arquivos, ${migracoes.length} migrações.`);
