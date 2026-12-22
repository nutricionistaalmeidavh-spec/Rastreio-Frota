import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { derivarSenha } from '../core/senha.ts';

export const CODIGO = 'codigo-de-teste';
export async function subir(porta: number, op: { pasta?: string } = {}) {
  const pasta = op.pasta ?? mkdtempSync(join(tmpdir(), 'campo-'));
  writeFileSync('.dev.vars', `CODIGO_PRIMEIRO_ACESSO=${CODIGO}\nSEGREDO_SENHAS=${'x'.repeat(40)}\nCENTRAL_URL=http://localhost:8799\n`);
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
  return { base, log: () => log, parar: () => { try { process.kill(-p.pid!); } catch { /* já parou */ } rmSync(pasta, { recursive: true, force: true }); } };
}

/** Sessão de suporte: é com ela que a ArtiSys personaliza. */
export async function suporte(base: string, adm: ReturnType<typeof cliente>) {
  const x = cliente(base), link = (await adm.chamar('POST', '/suporte', { horas: 1 })).corpo.link as string;
  await x.chamar('POST', '/suporte/entrar', { token: link.split('#')[1] }); return x;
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
