// Uso: npm run novo-cliente -- <identificador> <nicho> "<Nome da empresa>" [#cor]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
const [id, nicho, nome, cor] = process.argv.slice(2);
const raiz = new URL('../', import.meta.url);
if (!id || !nicho || !nome || !/^[a-z0-9-]{2,40}$/.test(id)) { console.error('Uso: npm run novo-cliente -- minha-empresa cftv "Minha Empresa" "#0b6cff"'); process.exit(1); }
if (!existsSync(new URL(`nichos/${nicho}.json`, raiz))) { console.error(`O nicho "${nicho}" não existe em nichos/.`); process.exit(1); }
const pasta = new URL(`clientes/${id}/`, raiz);
if (existsSync(pasta)) { console.error(`O cliente "${id}" já existe.`); process.exit(1); }
mkdirSync(pasta, { recursive: true });
writeFileSync(new URL('config.json', pasta), JSON.stringify({
  nicho, ajustes: { marca: { nome, ...(cor ? { cor } : {}) } },
  implantacao: { worker: `campo-${id}`, d1Nome: `campo-${id}`, d1Id: 'PENDENTE', r2Bucket: `campo-${id}-fotos` },
}, null, 2) + '\n');
console.log(`Criado clientes/${id}/config.json. Próximo passo: docs/NOVO-CLIENTE.md`);
