import type { Rastreio } from './config.ts';

export type Posicao = { em: string; lat: number; lng: number; velocidade: number | null; precisao: number | null; bateria: number | null };
export type Ajuste = { tipo: 'pausa' | 'extra'; inicio: string; fim: string | null };

const formatos = new Map<string, Intl.DateTimeFormat>();
function local(em: Date, fuso: string) {
  let f = formatos.get(fuso);
  if (!f) formatos.set(fuso, (f = new Intl.DateTimeFormat('en-US', { timeZone: fuso, hourCycle: 'h23', weekday: 'short', hour: '2-digit', minute: '2-digit' })));
  const p = Object.fromEntries(f.formatToParts(em).map((x) => [x.type, x.value]));
  return { dia: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday!), hora: `${p.hour}:${p.minute}` };
}

/** Pausa ou hora extra esquecida aberta não vale para sempre. */
export const LIMITE_AJUSTE_MS = 12 * 3600e3;
const cobre = (a: Ajuste, t: number) => t >= Date.parse(a.inicio) && t < (a.fim ? Date.parse(a.fim) : Date.parse(a.inicio) + LIMITE_AJUSTE_MS);

/** Decide pelo horário da posição, nunca pela hora em que ela chegou. Pausa vence hora extra, que vence o horário fixo. */
export function situacao(r: Rastreio, em: Date, ajustes: Ajuste[]): 'expediente' | 'extra' | 'pausa' | 'fora' {
  const t = em.getTime();
  if (ajustes.some((a) => a.tipo === 'pausa' && cobre(a, t))) return 'pausa';
  if (ajustes.some((a) => a.tipo === 'extra' && cobre(a, t))) return 'extra';
  const l = local(em, r.fuso);
  return r.dias.includes(l.dia) && l.hora >= r.inicio && l.hora < r.fim ? 'expediente' : 'fora';
}

const num = (v: unknown) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
function instante(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim(), n = Number(s);
  const d = Number.isFinite(n) ? new Date(n < 1e11 ? n * 1000 : n) : new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? s.replace(' ', 'T') + 'Z' : s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
const arred = (n: number | null, c: number) => (n === null || n < 0 ? null : Math.round(n * c) / c);

function montar(em: unknown, lat: unknown, lng: unknown, kmh: number | null, precisao: unknown, bateria: number | null): Posicao | null {
  const i = instante(em), a = num(lat), o = num(lng);
  if (!i || a === null || o === null || Math.abs(a) > 90 || Math.abs(o) > 180 || (a === 0 && o === 0)) return null;
  return { em: i, lat: Math.round(a * 1e6) / 1e6, lng: Math.round(o * 1e6) / 1e6, velocidade: arred(kmh, 10), precisao: arred(num(precisao), 1), bateria: bateria === null || bateria < 0 ? null : Math.min(100, Math.round(bateria)) };
}

/** Traccar Client: versões antigas e recentes mandam parâmetros (nós); algumas mandam JSON (metros por segundo, bateria de 0 a 1). */
export function lerTraccar(parametros: URLSearchParams, json: any): { credencial: string | null; posicoes: Posicao[] } {
  if (json && typeof json === 'object') {
    const lista = Array.isArray(json.location) ? json.location : json.location ? [json.location] : [];
    const posicoes = lista.slice(0, 200).map((l: any) => {
      const v = num(l?.coords?.speed), b = num(l?.battery?.level);
      return montar(l?.timestamp, l?.coords?.latitude, l?.coords?.longitude, v === null ? null : v * 3.6, l?.coords?.accuracy, b === null || b < 0 ? null : b * 100);
    }).filter((x: Posicao | null): x is Posicao => !!x);
    const c = json.device_id ?? json.id ?? parametros.get('id');
    return { credencial: typeof c === 'string' ? c : null, posicoes };
  }
  const [la, lo] = (parametros.get('location') ?? '').split(','), v = num(parametros.get('speed'));
  const p = parametros.get('valid') === 'false' || parametros.get('valid') === '0' ? null
    : montar(parametros.get('timestamp'), parametros.get('lat') ?? la, parametros.get('lon') ?? lo, v === null ? null : v * 1.852, parametros.get('accuracy'), num(parametros.get('batt')));
  return { credencial: parametros.get('id') ?? parametros.get('deviceid'), posicoes: p ? [p] : [] };
}

export function distanciaMetros(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const g = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * g) / 2) ** 2 + Math.cos(a.lat * g) * Math.cos(b.lat * g) * Math.sin(((b.lng - a.lng) * g) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(x));
}
/** Soma o trajeto sem contar o tremor do GPS parado nem posições imprecisas. */
export function distanciaTrajeto(ps: Posicao[]) {
  let total = 0, ult: Posicao | null = null;
  for (const p of ps) { if ((p.precisao ?? 0) > 100) continue; if (!ult) { ult = p; continue; } const d = distanciaMetros(ult, p); if (d >= 30) { total += d; ult = p; } }
  return Math.round(total);
}
