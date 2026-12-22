// Uso: npm run novo-cliente -- <identificador> <nicho> "<Nome da empresa>" [#cor]. O mesmo que "Montar novo cliente" no montador.
import { criarCliente } from './clientes.ts';
const [id, nicho, nome, cor] = process.argv.slice(2);
if (!id || !nicho || !nome) { console.error('Uso: npm run novo-cliente -- minha-empresa cftv "Minha Empresa"'); process.exit(1); }
try { criarCliente(id, nicho, nome, cor); console.log(`Criado clientes/${id}/config.json. Defina o combinado com: npm run montar`); } catch (e) { console.error(e.message); process.exit(1); }
