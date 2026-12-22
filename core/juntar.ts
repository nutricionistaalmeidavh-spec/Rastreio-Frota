const objeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** Objetos são mesclados; listas do cliente substituem as do nicho. */
export const juntar = (a: any, b: any): any => b === undefined ? a : !objeto(b) ? b : Object.fromEntries([...new Set([...Object.keys(a ?? {}), ...Object.keys(b)])].map((k) => [k, juntar(a?.[k], b[k])]));
/** Só o que difere do nicho fica guardado no cliente: assim uma melhoria no nicho chega a quem não mudou aquela parte. */
export const diferenca = (a: any, b: any): any => {
  if (!objeto(a) || !objeto(b)) return JSON.stringify(a) === JSON.stringify(b) ? undefined : b;
  const l = Object.keys(b).map((k) => [k, diferenca(a[k], b[k])] as const).filter(([, v]) => v !== undefined);
  return l.length ? Object.fromEntries(l) : undefined;
};
