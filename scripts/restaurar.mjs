// Restaura um backup baixado do painel em um banco VAZIO, já com as migrations aplicadas.
// Uso: node scripts/restaurar.mjs backup.json --remote   (ou --local)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [arquivo, ...extra] = process.argv.slice(2);
if (!arquivo || !extra.some((x) => x === '--remote' || x === '--local')) { console.error('Uso: node scripts/restaurar.mjs backup.json --remote'); process.exit(1); }
const b = JSON.parse(readFileSync(arquivo, 'utf8'));
if (b.formato !== 1 || !b.tabelas) { console.error('Este arquivo não é um backup do sistema.'); process.exit(1); }
const PAIS_PRIMEIRO = ['personalizacao', 'equipes', 'usuarios', 'auditoria', 'jornadas', 'dispositivos', 'clientes', 'locais', 'ordens', 'anexos', 'ordem_eventos'];
const estranha = Object.keys(b.tabelas).find((t) => !PAIS_PRIMEIRO.includes(t)); if (estranha) { console.error(`Tabela desconhecida: ${estranha}`); process.exit(1); }
const wr = (args) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--config', 'wrangler.gerado.json', '--yes', ...extra, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e8, env: { ...process.env, CI: '1' } });
const ja = JSON.parse(wr(['--json', '--command', 'SELECT (SELECT COUNT(*) FROM usuarios) + (SELECT COUNT(*) FROM clientes) AS n']))[0].results[0].n;
if (ja > 0) { console.error('O banco de destino já tem dados. Restaure em um banco novo e vazio.'); process.exit(1); }

const valor = (v) => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const sql = [];
for (const t of PAIS_PRIMEIRO) for (const l of b.tabelas[t] ?? []) {
  const cs = Object.keys(l); if (cs.some((c) => !/^[a-z_]+$/.test(c))) throw new Error('Coluna inválida');
  sql.push(`INSERT INTO ${t} (${cs.join(',')}) VALUES (${cs.map((c) => valor(l[c])).join(',')});`);
}
const pasta = mkdtempSync(join(tmpdir(), 'restaurar-')), f = join(pasta, 'dados.sql');
try { writeFileSync(f, sql.join('\n')); wr(['--file', f]); } finally { rmSync(pasta, { recursive: true, force: true }); }
const n = JSON.parse(wr(['--json', '--command', `SELECT ${PAIS_PRIMEIRO.map((t) => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(', ')}`]))[0].results[0];
let ok = true; for (const t of PAIS_PRIMEIRO) { const e = (b.tabelas[t] ?? []).length; if (n[t] !== e) { ok = false; console.error(`${t}: esperado ${e}, encontrado ${n[t]}`); } }
if (!ok) process.exit(1);
console.log(`Restaurado: ${sql.length} registros conferidos.`);
