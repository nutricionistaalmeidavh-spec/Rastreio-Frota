import { useEffect, useRef, useState } from 'react';
import { LngLatBounds, Map as MapaGL, Marker, NavigationControl, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import trabalhador from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(trabalhador);
// Mapa aberto, sem chave e sem cobrança. Se cair, os pontos e o trajeto continuam aparecendo sobre fundo liso.
const ESTILO = 'https://tiles.openfreemap.org/styles/liberty';
const LISO: StyleSpecification = { version: 8, sources: {}, layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#e9edf3' } }] };

export default function TelaMapa({ pessoas, escolhido, escolher, trajeto }: { pessoas: any[]; escolhido: string | null; escolher: (id: string) => void; trajeto: any | null }) {
  const caixa = useRef<HTMLDivElement>(null), [mapa, setMapa] = useState<MapaGL | null>(null), [liso, setLiso] = useState(false), marcas = useRef<Marker[]>([]), enquadrado = useRef('');
  useEffect(() => {
    let vivo = true, m: MapaGL | null = null;
    void (async () => {
      const estilo = await fetch(ESTILO, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? (r.json() as Promise<StyleSpecification>) : Promise.reject())).catch(() => null);
      if (!vivo || !caixa.current) return;
      setLiso(!estilo);
      // Nomes de cidades e ruas em português, quando o mapa tiver.
      for (const l of estilo?.layers ?? []) if (l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name')) l.layout!['text-field'] = ['coalesce', ['get', 'name:pt'], ['get', 'name']];
      m = new MapaGL({ container: caixa.current, style: estilo ?? LISO, center: [-47.8, -15.8], zoom: 3.4, attributionControl: { compact: true }, locale: { 'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar' } });
      m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      m.once('style.load', () => { if (vivo) setMapa(m); });
    })();
    return () => { vivo = false; m?.remove(); setMapa(null); };
  }, []);
  useEffect(() => {
    if (!mapa) return;
    marcas.current.forEach((x) => x.remove()); marcas.current = [];
    const lim = new LngLatBounds(), marcar = (lng: number, lat: number, classe: string, texto: string, nome: string, clique?: () => void) => {
      const e = document.createElement(clique ? 'button' : 'div'); e.className = `ponto ${classe}`; e.textContent = texto; e.setAttribute('aria-label', nome); e.title = nome; if (clique) e.addEventListener('click', clique);
      marcas.current.push(new Marker({ element: e }).setLngLat([lng, lat]).addTo(mapa)); lim.extend([lng, lat]);
    };
    if (mapa.getLayer('trajeto')) mapa.removeLayer('trajeto'); if (mapa.getSource('trajeto')) mapa.removeSource('trajeto');
    if (trajeto) {
      const pts = trajeto.posicoes.filter((x: any) => (x.precisao ?? 0) <= 100).map((x: any) => [x.lng, x.lat]);
      if (pts.length > 1) { mapa.addSource('trajeto', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } } }); mapa.addLayer({ id: 'trajeto', type: 'line', source: 'trajeto', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': getComputedStyle(document.documentElement).getPropertyValue('--cor-texto').trim() || '#0b5ad6', 'line-width': 5, 'line-opacity': 0.85 } }); }
      pts.forEach((x: [number, number]) => lim.extend(x));
      if (pts[0]) marcar(pts[0][0], pts[0][1], 'ponta', 'Início', 'Início do trajeto'); if (pts.length > 1) marcar(pts.at(-1)[0], pts.at(-1)[1], 'ponta', 'Fim', 'Última posição do trajeto');
      for (const e of trajeto.eventos) if (e.lat != null) marcar(e.lng, e.lat, e.tipo, e.tipo === 'check_in' ? 'Entrada' : 'Saída', `${e.tipo === 'check_in' ? 'Check-in' : 'Check-out'} em ${e.cliente}`);
    } else for (const p of pessoas) marcar(p.posicao.lng, p.posicao.lat, `pessoa ${p.estado}${p.id === escolhido ? ' escolhida' : ''}`, p.nome.split(' ')[0], `${p.nome}, ${p.estado === 'ao_vivo' ? 'ao vivo' : 'sem sinal'}`, () => escolher(p.id));
    // Só reenquadra quando muda o que está em foco, para não brigar com quem está arrastando o mapa.
    const foco = trajeto ? `t${escolhido}${trajeto.posicoes[0]?.em ?? ''}` : escolhido ?? `todos${pessoas.map((x) => x.id).join()}`, so = pessoas.find((x) => x.id === escolhido);
    if (foco !== enquadrado.current && !lim.isEmpty()) { enquadrado.current = foco; const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500; if (!trajeto && so) mapa.easeTo({ center: [so.posicao.lng, so.posicao.lat], zoom: 15, duration }); else mapa.fitBounds(lim, { padding: 60, maxZoom: 15, duration }); }
  }, [mapa, pessoas, escolhido, trajeto, escolher]);
  return <><div ref={caixa} className="mapa-gl" role="region" aria-label="Mapa da equipe" />{liso && <p className="mapa-aviso">O desenho das ruas não carregou. Os pontos estão corretos.</p>}</>;
}
