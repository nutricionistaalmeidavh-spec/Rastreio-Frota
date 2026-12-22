import { useEffect, useState } from 'react';
import { CalendarClock, EyeOff, Trash2 } from 'lucide-react';
import { api, quandoFoi, useDados } from '../api.ts';
import { Alerta, Botao, Carregando, Falhou, useEnvio } from '../ui.tsx';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
/** "de seg a sáb" quando os dias são seguidos. */
const seguidos = (d: number[]) => d.length > 2 && d.every((x, i) => !i || x === d[i - 1]! + 1) ? `de ${DIAS[d[0]!]} a ${DIAS[d.at(-1)!]}` : `em ${d.map((x) => DIAS[x]).join(', ')}`;
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const FRASE: Record<string, string> = { expediente: 'Registrando: você está no expediente.', extra: 'Registrando: hora extra em andamento.', pausa: 'Pausado: nada está sendo gravado.', fora: 'Fora do expediente: nada está sendo gravado.' };

export function MeuRastreio() {
  const { dados: d, erro, recarregar } = useDados('/rastreio/meu'), [ciente, setCiente] = useState(false), [novo, setNovo] = useState<{ credencial: string; servidor: string; intervalo: number } | null>(null);
  const conectar = useEnvio(async () => { setNovo(await api('/rastreio/meu/conectar', 'POST', { ciente: true })); await recarregar(); });
  const ajuste = useEnvio(async () => {}), agir = async (acao: string) => { ajuste.setErro(null); try { await api('/rastreio/meu/ajuste', 'POST', { acao }); await recarregar(); } catch (e) { ajuste.setErro(e as any); } };
  const esperando = !!novo && !d?.aparelho?.ultimo_sinal_em;
  useEffect(() => { if (!esperando) return; const t = setInterval(() => void recarregar(), 5000); return () => clearInterval(t); }, [esperando, recarregar]);
  if (erro && !d) return <Falhou erro={erro} tentar={recarregar} />;
  if (!d) return <Carregando />;
  const r = d.rastreio, param = novo && new URLSearchParams({ url: novo.servidor, id: novo.credencial, interval: String(novo.intervalo), distance: '0', accuracy: 'high', heartbeat: String(Math.min(300, r.semSinalMin * 20)), buffer: 'true' }).toString();
  const link = param && (iphone() ? `org.traccar.client://config?${param}` : `intent://config?${param}#Intent;scheme=org.traccar.client;package=org.traccar.client;end`);
  const regra = <ul className="regra">
    <li><CalendarClock size={20} aria-hidden /><span><strong>A empresa vê sua localização</strong> {seguidos(r.dias)}, das {r.inicio} às {r.fim}, e na hora extra que você iniciar.</span></li>
    <li><EyeOff size={20} aria-hidden /><span><strong>Fora disso, ou em pausa,</strong> nada é gravado.</span></li>
    <li><Trash2 size={20} aria-hidden /><span><strong>Os registros são apagados</strong> depois de {r.retencaoDias} dias.</span></li></ul>;
  return <>
    <header className="topo"><h1>Rastreio</h1></header>
    {!r.ativo ? <section className="cartao"><p>O rastreio está desligado nesta empresa.</p></section> : novo ? <section className="cartao"><h2>Configure o app de localização</h2><ol className="passos">
      <li><strong>Instale o Traccar Client.</strong><br /><a className="link" target="_blank" rel="noreferrer" href={iphone() ? 'https://apps.apple.com/app/traccar-client/id843156974' : 'https://play.google.com/store/apps/details?id=org.traccar.client'}>Abrir a loja</a></li>
      <li><strong>Volte aqui e toque para preencher tudo.</strong><br /><a className="btn principal" href={link!}>Configurar o app</a></li>
      <li><strong>No Traccar Client, ligue o rastreamento</strong> e permita a localização o tempo todo.{!iphone() && ' Deixe a bateria do app como “sem restrição”.'}</li></ol>
      <p role="status" className={d.aparelho?.ultimo_sinal_em ? 'aviso bom' : 'aviso'}>{d.aparelho?.ultimo_sinal_em ? 'Pronto: o primeiro sinal chegou.' : 'Esperando o primeiro sinal deste celular.'}</p>
      <details><summary>Preencher à mão</summary><dl><div><dt>Endereço do servidor</dt><dd>{novo.servidor}</dd></div><div><dt>Identificador</dt><dd>{novo.credencial}</dd></div><div><dt>Intervalo</dt><dd>{novo.intervalo} segundos</dd></div></dl></details>
      <div className="acoes"><Botao tipo="leve" onClick={() => setNovo(null)}>Fechar</Botao></div></section>
    : d.aparelho ? <section className="cartao"><h2 className={`situacao${['expediente', 'extra'].includes(d.situacao) ? ' viva' : ''}`}>{FRASE[d.situacao]}</h2>{regra}<p className="sub">{d.aparelho.ultimo_sinal_em ? `Último sinal: ${quandoFoi(d.aparelho.ultimo_sinal_em)}.` : 'Nenhum sinal recebido ainda. Confira se o rastreamento está ligado no Traccar Client.'}</p>
      {ajuste.erro && <Alerta>{ajuste.erro.message}</Alerta>}
      <div className="barra">{d.ajuste ? <Botao onClick={() => agir('encerrar')}>{d.situacao === 'pausa' ? 'Retomar rastreio' : 'Encerrar hora extra'}</Botao> : null}{['expediente', 'extra'].includes(d.situacao) && <Botao tipo="leve" onClick={() => agir('pausar')}>Pausar rastreio</Botao>}{d.situacao === 'fora' && <Botao tipo="leve" onClick={() => agir('extra')}>Iniciar hora extra</Botao>}</div>
      <details><summary>Trocar de celular ou configurar de novo</summary><p className="sub">O aparelho anterior para de funcionar.</p><Botao tipo="leve" ocupado={conectar.ocupado} onClick={() => conectar.submeter()}>Conectar este celular</Botao></details>{conectar.erro && <Alerta>{conectar.erro.message}</Alerta>}</section>
    : <section className="cartao"><h2>Conectar este celular</h2>{regra}<label className="chave"><input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} />Li e entendi como a localização é usada</label>{conectar.erro && <Alerta>{conectar.erro.message}</Alerta>}<div className="acoes"><Botao disabled={!ciente} ocupado={conectar.ocupado} onClick={() => conectar.submeter()}>Conectar este celular</Botao></div></section>}
  </>;
}
