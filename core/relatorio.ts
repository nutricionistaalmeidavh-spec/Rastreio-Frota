// Regras de período do relatório.
/** Início do mês no fuso da empresa, em UTC. */
function inicioDoMes(ano: number, mes: number, fuso: string) {
  const alvo = Date.UTC(ano, mes, 1), p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(alvo).map((x) => [x.type, Number(x.value)]));
  return new Date(alvo + (alvo - Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute))).toISOString();
}
/** Corta o período nas viradas de mês. Só mês inteiro e já encerrado pode ser guardado. */
export function trechos(de: string, ate: string, fuso: string, hoje: string) {
  const l: { de: string; ate: string; fechado: boolean }[] = [], d = new Date(de);
  for (let ano = d.getUTCFullYear(), m = d.getUTCMonth() - 1; ; m++) {
    const a = inicioDoMes(ano, m, fuso), b = inicioDoMes(ano, m + 1, fuso);
    if (a >= ate) return l;
    if (b > de) l.push({ de: a > de ? a : de, ate: b < ate ? b : ate, fechado: a >= de && b <= ate && b <= hoje });
  }
}
