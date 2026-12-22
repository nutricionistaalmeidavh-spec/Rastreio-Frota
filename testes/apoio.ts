import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { derivarSenha } from '../core/senha.ts';

export const CODIGO = 'codigo-de-teste';
export async function subir(porta: number, op: { pasta?: string } = {}) {
  const pasta = op.pasta ?? mkdtempSync(join(tmpdir(), 'campo-'));
  writeFileSync('.dev.vars', `CODIGO_PRIMEIRO_ACESSO=${CODIGO}\nSEGREDO_SENHAS=${'x'.repeat(40)}\nCENTRAL_URL=http://localhost:8799\n`);
  execFileSync('node', ['scripts/preparar.mjs'], { stdio: 'pipe' });
  const cfg = ['--config', 'wrangler.gerado.json', '--persist-to', pasta];
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', ...cfg], { stdio: 'pipe', env: { ...process.env, CI: '1' } });
  const p = spawn('npx', ['wrangler', 'dev', '--port', String(porta), '--test-scheduled', '--inspector-port', String(porta + 1000), ...cfg], { stdio: 'pipe', detached: true });
  let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d));
  const base = `http://localhost:${porta}`;
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/api/saude`)).ok) break; } catch { /* ainda subindo */ }
    if (i > 120) throw new Error(`Worker não subiu:\n${log}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  return { base, log: () => log, parar: () => { try { process.kill(-p.pid!); } catch { /* já parou */ } rmSync(pasta, { recursive: true, force: true }); execFileSync('node', ['scripts/preparar.mjs'], { stdio: 'pipe' }); } };
}

/** Faz o papel de uma nova publicação: troca a configuração do cliente e espera o Worker recarregar. */
let vez = 0;
export async function republicar(base: string, mudar: (c: any) => any) {
  const nome = `Empresa Teste ${++vez}`, c = mudar(JSON.parse(readFileSync('gerado/config.json', 'utf8')));
  writeFileSync('gerado/config.json', JSON.stringify({ ...c, marca: { ...c.marca, nome } }));
  for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 200)); try { if (((await (await fetch(`${base}/api/inicio`)).json()) as any).marca.nome === nome) return; } catch { /* recarregando */ } }
  throw new Error('O Worker não recarregou a configuração.');
}

export function cliente(base: string) {
  let cookie = '';
  const chamar = async (metodo: string, rota: string, corpo?: unknown, cab: Record<string, string> = {}) => {
    const r = await fetch(`${base}/api${rota}`, {
      method: metodo, headers: { origin: base, cookie, ...(corpo ? { 'content-type': 'application/json' } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const novo = r.headers.get('set-cookie'); if (novo) cookie = novo.split(';')[0]!;
    return { status: r.status, corpo: (await r.json()) as any, cookie: novo };
  };
  const enviar = async (rota: string, corpo: Uint8Array) => { const r = await fetch(`${base}/api${rota}`, { method: 'PUT', headers: { origin: base, cookie }, body: corpo as BodyInit }); return { status: r.status, corpo: (await r.json()) as any }; };
  const baixar = (rota: string) => fetch(`${base}/api${rota}`, { headers: { cookie } });
  return { chamar, enviar, baixar, entrar: async (email: string, senha: string) => chamar('POST', '/entrar', { email, senha: await derivarSenha(email, senha) }) };
}
