/** Planilha para o Excel em português: ponto e vírgula, acentos e proteção contra fórmula escondida em texto. */
export function montarCsv(cabecalho: string[], linhas: unknown[][]) {
  const cel = (v: unknown) => { let s = v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v); if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s().-]*$)/.test(s)) s = `'${s}`; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + [cabecalho, ...linhas].map((l) => l.map(cel).join(';')).join('\r\n');
}
export function lerCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, ''), prim = t.split(/\r?\n/, 1)[0] ?? '', conta = (c: string) => prim.split(c).length, sep = [';', '\t', ','].sort((a, b) => conta(b) - conta(a))[0]!;
  const linhas: string[][] = []; let l: string[] = [], c = '', asp = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i]!;
    if (asp) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else asp = false; } else c += x; }
    else if (x === '"' && c === '') asp = true;
    else if (x === sep) { l.push(c); c = ''; }
    else if (x === '\n' || x === '\r') { if (x === '\r' && t[i + 1] === '\n') i++; l.push(c); linhas.push(l); l = []; c = ''; }
    else c += x;
  }
  if (c || l.length) { l.push(c); linhas.push(l); }
  return linhas.map((x) => x.map((y) => y.trim())).filter((x) => x.some(Boolean));
}
/** Planilhas antigas do Excel saem em Windows-1252. */
export async function textoDoArquivo(a: File) { const b = await a.arrayBuffer(); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } }
export function baixar(nome: string, conteudo: Blob | string, tipo = 'text/csv;charset=utf-8') {
  const u = URL.createObjectURL(typeof conteudo === 'string' ? new Blob([conteudo], { type: tipo }) : conteudo), a = document.createElement('a');
  a.href = u; a.download = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10_000);
}
