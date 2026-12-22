// Montador: abre no navegador deste computador a tela em que a ArtiSys define cada cliente antes de publicar. Uso: npm run montar
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { ZodError } from 'zod';
import { criarCliente, lerCliente, listarClientes, listarNichos, salvarCliente } from './clientes.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url)), porta = Number(process.env.PORTA || 5180);
const corpo = async (q: IncomingMessage) => { let t = ''; for await (const p of q) { t += p; if (t.length > 2e6) throw new Error('Arquivo grande demais.'); } return JSON.parse(t); };
const resumo = (id: string) => { const { arquivo: a, config: c } = lerCliente(id); return { id, nicho: a.nicho, nome: c.marca.nome, cor: c.marca.cor, comBanco: a.implantacao.d1Id !== 'PENDENTE' }; };

async function atender(q: IncomingMessage, r: ServerResponse) {
  const sair = (s: number, x: unknown) => { r.writeHead(s, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(x)); };
  // Só este computador, e alterações só a partir da própria página.
  const host = q.headers.host ?? '';
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || (q.method !== 'GET' && q.headers.origin !== `http://${host}`)) return sair(403, { erro: 'Origem não permitida.' });
  const id = q.url!.match(/^\/clientes\/([a-z0-9-]+)$/)?.[1];
  try {
    if (q.method === 'GET' && q.url === '/clientes') return sair(200, { clientes: listarClientes().map(resumo), nichos: listarNichos() });
    if (q.method === 'POST' && q.url === '/clientes') { const d = await corpo(q); criarCliente(String(d.id), String(d.nicho), String(d.nome).trim()); return sair(201, resumo(d.id)); }
    if (q.method === 'GET' && id) return sair(200, { ...resumo(id), config: lerCliente(id).config });
    if (q.method === 'PUT' && id) { const config = salvarCliente(id, (await corpo(q)).config); return sair(200, { ...resumo(id), config }); }
    sair(404, { erro: 'Endereço não encontrado.' });
  } catch (e) { sair(400, { erro: e instanceof ZodError ? e.issues[0]?.message ?? 'Confira os campos.' : (e as Error).message }); }
}

const s = await createServer({
  configFile: false, root: `${raiz}montador`, cacheDir: `${raiz}node_modules/.vite-montador`, logLevel: 'warn',
  plugins: [react(), { name: 'clientes', configureServer: (v) => { v.middlewares.use('/api', (q, r) => void atender(q, r)); } }],
  server: { host: '127.0.0.1', port: porta, strictPort: true, open: !process.env.SEM_ABRIR, cors: false, fs: { allow: [raiz] } },
});
await s.listen();
console.log(`Montador aberto em http://localhost:${porta}  (Ctrl+C para fechar)`);
