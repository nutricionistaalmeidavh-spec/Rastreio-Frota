import { lazy, Suspense, useEffect, useState } from 'react';
import { BatteryMedium, MapPinOff } from 'lucide-react';
import { api, dataFalada, quandoFoi, hora, navegar, useDados } from '../api.ts';
import { Alerta, Botao, Carregando, Falhou, Pessoa, Vazio } from '../ui.tsx';

const Tela = lazy(() => import('./TelaMapa.tsx'));
const ESTADO: Record<string, string> = { ao_vivo: 'Ao vivo', sem_sinal: 'Sem sinal', pausa: 'Pausado', fora: 'Fora do expediente', sem_aparelho: 'Sem celular' };
const ORDEM = ['ao_vivo', 'sem_sinal', 'pausa', 'fora', 'sem_aparelho'];
const diaLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10);

export function Mapa() {
  const { dados: d, erro, recarregar } = useDados('/rastreio/agora'), [sel, setSel] = useState<string | null>(null), [dia, setDia] = useState(''), [aviso, setAviso] = useState('');
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void recarregar(); }, 20_000); return () => clearInterval(t); }, [recarregar]);
  const ini = dia ? new Date(`${dia}T00:00:00`) : null, h = useDados(sel && ini ? `/rastreio/historico?${new URLSearchParams({ usuario: sel, de: ini.toISOString(), ate: new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 1).toISOString() })}` : null);
  if (erro && !d) return <Falhou erro={erro} tentar={recarregar} />;
  if (!d) return <Carregando />;
  const gente = [...d.pessoas].sort((a: any, b: any) => ORDEM.indexOf(a.estado) - ORDEM.indexOf(b.estado)), p = gente.find((x) => x.id === sel), trajeto = dia && h.dados ? h.dados : null;
  const mostrar = p && dia ? [] : gente.filter((x) => x.posicao && ['ao_vivo', 'sem_sinal'].includes(x.estado));
  return <>
    <header className="topo"><div><h1>Mapa</h1><p className="sub">{erro ? 'Sem conexão. Mostrando a última atualização.' : `Atualizado às ${hora(d.em)}`}</p></div></header>
    {!d.ativo && <Alerta>O rastreio está desligado nesta instalação. Fale com a ArtiSys para ligar.</Alerta>}{aviso && <Alerta>{aviso}</Alerta>}
    <div className="mapa-tela">{mostrar.length || trajeto?.posicoes.length || trajeto?.eventos.length ? <div className="mapa"><Suspense fallback={<div className="mapa-espera" />}><Tela pessoas={mostrar} escolhido={sel} escolher={setSel} trajeto={trajeto} /></Suspense></div>
      : <div className="mapa sem"><MapPinOff size={30} aria-hidden /><strong>{p && dia ? 'Escolha um dia com posições' : 'Ninguém com sinal agora'}</strong><p>{p && dia ? '' : 'O mapa abre quando alguém da equipe estiver no expediente com o celular conectado.'}</p></div>}
      <div className="mapa-lado">{p ? <section className="cartao"><button className="link voltar" onClick={() => { setSel(null); setDia(''); }}>Ver todos</button><h2>{p.nome}</h2><span className={`etiqueta e-${p.estado}`}>{ESTADO[p.estado]}</span>
        <dl>{p.posicao && <div><dt>Última posição</dt><dd>{dataFalada(p.posicao.em)}{p.posicao.precisao ? `, precisão de ${p.posicao.precisao} m` : ''}</dd></div>}{p.posicao?.bateria != null && <div><dt>Bateria</dt><dd>{p.posicao.bateria}%</dd></div>}{p.sinal && <div><dt>Último sinal do app</dt><dd>{dataFalada(p.sinal)}</dd></div>}{p.ordem && <div><dt>Atendimento</dt><dd><button className="link" onClick={() => navegar(`/ordens/${p.ordem.id}`)}>#{p.ordem.numero} {p.ordem.cliente}</button></dd></div>}</dl>
        <div className="campo"><label htmlFor="dia-trajeto">Trajeto do dia</label><input id="dia-trajeto" type="date" max={diaLocal(new Date())} value={dia} onChange={(e) => setDia(e.target.value)} /></div>
        {dia && (h.erro ? <Alerta>{h.erro}</Alerta> : !h.dados ? <Carregando /> : !h.dados.posicoes.length && !h.dados.eventos.length ? <Vazio titulo="Nenhuma posição neste dia" /> : <><p><strong>{(h.dados.metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km</strong> aproximados{h.dados.posicoes.length ? `, das ${hora(h.dados.posicoes[0].em)} às ${hora(h.dados.posicoes.at(-1).em)}` : ''}</p>
          <ol className="historico">{h.dados.eventos.map((e: any, i: number) => <li key={i}><strong>{e.tipo === 'check_in' ? 'Check-in' : 'Check-out'}, {e.cliente}</strong><small>{hora(e.em)}{e.lat == null ? ', sem localização' : ''}</small></li>)}</ol></>)}
        {p.estado !== 'sem_aparelho' && <Botao tipo="leve" onClick={async () => { if (!window.confirm(`Desconectar o celular de ${p.nome}? Ele para de enviar a localização.`)) return; try { await api(`/rastreio/aparelhos/${p.id}`, 'DELETE'); setAviso(''); await recarregar(); } catch (e) { setAviso((e as Error).message); } }}>Desconectar celular</Botao>}</section>
      : gente.length ? <div className="lista">{gente.map((x) => <button key={x.id} className="linha simples gente" onClick={() => setSel(x.id)}><Pessoa nome={x.nome} ponto={x.estado} /><span className="quem"><strong>{x.nome}</strong><small>{x.ordem ? `#${x.ordem.numero} ${x.ordem.cliente}` : x.posicao ? `Visto ${quandoFoi(x.posicao.em)}` : x.equipe ?? 'Sem posição hoje'}</small></span><span className="sinais"><span className={`etiqueta e-${x.estado}`}>{ESTADO[x.estado]}</span>{x.posicao?.bateria != null && x.posicao.bateria <= 20 && <span className="bateria"><BatteryMedium size={16} aria-hidden />{x.posicao.bateria}%</span>}</span></button>)}</div> : <Vazio titulo="Ninguém para acompanhar ainda" texto="Cadastre a equipe. Cada pessoa conecta o próprio celular na tela Rastreio." />}</div></div>
  </>;
}
