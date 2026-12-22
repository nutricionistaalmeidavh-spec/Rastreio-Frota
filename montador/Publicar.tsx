import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, LoaderCircle, X } from 'lucide-react';
import { ErroApi, useVigia } from '../web/src/api.ts';
import { Alerta, Botao, Campo, feito, useEnvio } from '../web/src/ui.tsx';
import { dados, PAINEL, pedir, type Ficha } from './dados.ts';

const PASSOS = [['preparar', 'Criar o banco e o espaço das fotos'], ['banco', 'Montar as tabelas'], ['arquivos', 'Enviar as telas'], ['sistema', 'Instalar com o que foi combinado'], ['ativar', 'Abrir o endereço'], ['no-ar', 'Conferir se está no ar']] as const;
export const Copiar = ({ texto, rotulo = 'Copiar' }: { texto: string; rotulo?: string }) => { const [ok, setOk] = useState(false); return <Botao tipo="leve" onClick={() => void navigator.clipboard.writeText(texto).then(() => { setOk(true); setTimeout(() => setOk(false), 2500); })}>{ok ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{ok ? 'Copiado' : rotulo}</Botao>; };
const Etapas = ({ nomes, passo, falhou }: { nomes: string[]; passo: number; falhou: boolean }) => <ol className="etapas">{nomes.map((n, i) => <li key={n} className={i < passo ? 'ok' : i === passo ? falhou ? 'erro' : 'agora' : ''}><i aria-hidden>{i < passo ? <Check size={15} /> : i === passo ? falhou ? <X size={15} /> : <LoaderCircle size={15} className="gira" /> : null}</i>{n}</li>)}</ol>;
const convite = (f: Ficha, url: string, codigo: string) => `Olá! O sistema da ${f.config.marca.nome} está pronto.\n\n1. Abra: ${url}\n2. Código de primeiro acesso: ${codigo}\n3. Crie sua conta com seu e-mail e uma senha\n\nO código serve uma vez só.`;

const PERMISSOES = `https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=${encodeURIComponent(JSON.stringify([{ key: 'workers_scripts', type: 'edit' }, { key: 'd1', type: 'edit' }, { key: 'workers_r2', type: 'edit' }, { key: 'account_settings', type: 'read' }]))}&accountId=*&zoneId=all&name=${encodeURIComponent('Montador ArtiSys Campo')}`;

function Ligar({ pronto }: { pronto: () => void }) {
  const [token, setToken] = useState('');
  const { ocupado, erro, submeter } = useEnvio(async () => { const { contas } = await dados('/acesso', 'PUT', { token }); setToken(''); feito(`Ligado: ${contas} ${contas === 1 ? 'conta' : 'contas'}`); pronto(); });
  return <div className="convite ligar"><strong>Ligue o montador à Cloudflare</strong><p>Só na primeira vez. É com esse acesso que o botão Publicar instala o sistema na conta de cada cliente.</p>
    <ol className="passos"><li>Abra a página da Cloudflare. As permissões já vêm marcadas.</li><li>Toque em <strong>Continue to summary</strong> e <strong>Create Token</strong>.</li><li>Copie o código e cole aqui.</li></ol>
    <div className="barra"><a className="btn leve" href={PERMISSOES} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Abrir Cloudflare</a></div>
    <form className="form" onSubmit={submeter}><Campo rotulo="Código de acesso da Cloudflare" dica="Fica cifrado e não aparece de novo.">{(p) => <input {...p} type="password" autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value)} />}</Campo>{erro && <Alerta>{erro.message}</Alerta>}<div className="barra"><Botao type="submit" ocupado={ocupado}>Ligar</Botao></div></form></div>;
}

function NaContaDoCliente({ f, pendente, mudou }: { f: Ficha; pendente: boolean; mudou: () => Promise<void> }) {
  const [contas, setContas] = useState<{ id: string; nome: string }[] | null>(null), [conta, setConta] = useState(f.conta_id ?? ''), [passo, setPasso] = useState(-1), [falhou, setFalhou] = useState(''), [codigo, setCodigo] = useState(''), [aviso, setAviso] = useState(''), [url, setUrl] = useState(f.url ?? '');
  const andando = passo >= 0 && passo < PASSOS.length && !falhou; useVigia(andando || !!codigo);
  const [ligar, setLigar] = useState(false), listar = () => void dados('/contas').then(setContas, (e) => /Ligue o montador/.test(e.message) ? setLigar(true) : setFalhou(e.message));
  useEffect(() => { if (!f.publicado_em) listar(); }, [f.id]);
  const trocar = useEnvio(async () => { setCodigo((await dados(`/clientes/${f.id}/codigo`, 'POST', {})).codigo); feito('Código novo criado'); });

  const publicar = async () => {
    setFalhou(''); setAviso(''); setPasso(0); let novo = codigo;
    try {
      if (conta !== f.conta_id) await dados(`/clientes/${f.id}/destino`, 'PUT', { conta_id: conta });
      for (const [i, [p]] of PASSOS.entries()) {
        setPasso(i);
        if (p === 'no-ar') { let ok = false; for (let n = 0; n < 10 && !ok; n++) { if (n) await new Promise((r) => setTimeout(r, 4000)); ok = (await dados(`/clientes/${f.id}/no-ar`)).ok; } if (!ok) setAviso('A instalação terminou, mas o endereço ainda não respondeu. Um endereço novo pode levar alguns minutos.'); break; }
        const corpo: any = { revisao: f.revisao };
        // Na primeira vez, a instalação já nasce ligada à Central: ninguém precisa colar chave.
        if (p === 'ativar' && !f.publicado_em) {
          const atual = (await dados<Ficha>(`/clientes/${f.id}`)).instalacao_id, r = await pedir(atual ? `${PAINEL}/${atual}/chave` : PAINEL, 'POST', atual ? {} : { nome: f.config.marca.nome, plano: f.plano, contato: f.contato });
          if (!atual) await dados(`/clientes/${f.id}/instalacao`, 'PUT', { instalacao_id: r.id }); corpo.chave = r.chave;
        }
        const r = await dados(`/clientes/${f.id}/publicar/${p}`, 'POST', corpo);
        if (r.codigo) { novo = r.codigo; setCodigo(novo); } if (r.url) setUrl(r.url);
        if (p === 'preparar' && !r.fotos) setAviso('Esta conta não tem o armazenamento R2 ativo: o sistema vai funcionar sem fotos e assinaturas. Para ligar depois, ative o R2 na conta do cliente e publique de novo.');
      }
      setPasso(PASSOS.length); feito('Publicado'); await mudou();
    } catch (e) { setFalhou(e instanceof ErroApi || e instanceof Error ? e.message : 'Não foi possível publicar.'); }
  };

  if (ligar) return <Ligar pronto={() => { setLigar(false); setFalhou(''); listar(); }} />;
  return <>
    {f.publicado_em ? <p className="sub">Conta Cloudflare: {f.conta_nome}</p> : contas && <Campo rotulo="Conta Cloudflare do cliente" dica="Não apareceu? Peça para o cliente convidar você como Administrador na conta dele e recarregue.">{(p) => <select {...p} value={conta} disabled={andando} onChange={(e) => setConta(e.target.value)}><option value="">Escolha a conta</option>{contas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>}</Campo>}
    {passo >= 0 && <Etapas nomes={PASSOS.map(([, n]) => n)} passo={passo} falhou={!!falhou} />}
    {falhou && <Alerta>{falhou}</Alerta>}{aviso && <p className="aviso">{aviso}</p>}
    {codigo && url && passo !== 4 && <div className="convite"><strong>Mensagem para o cliente</strong><p className="sub">O código aparece só agora. Copie antes de sair.</p><pre>{convite(f, url, codigo)}</pre><Copiar texto={convite(f, url, codigo)} rotulo="Copiar mensagem" /></div>}
    {trocar.erro && <Alerta>{trocar.erro.message}</Alerta>}
    <div className="barra"><Botao ocupado={andando} disabled={pendente || !conta} onClick={() => void publicar()}>{falhou ? 'Tentar de novo' : f.publicado_em ? 'Publicar de novo' : 'Publicar'}</Botao>
      {f.url && <a className="btn leve" href={f.url} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Abrir sistema</a>}
      {f.publicado_em && !codigo && <Botao tipo="leve" ocupado={trocar.ocupado} onClick={() => trocar.submeter()}>Novo código de acesso</Botao>}</div>
    {pendente && <p className="sub">Salve as mudanças antes de publicar.</p>}</>;
}

const ETAPAS = ['Preparar a instalação', ...PASSOS.map(([, n]) => n)];
/** Na conta da ArtiSys não há nada para cadastrar: o pedido entra na fila e a instalação roda sozinha. */
function NaArtisys({ f, pendente, mudou }: { f: Ficha; pendente: boolean; mudou: () => Promise<void> }) {
  const [acompanhou, setAcompanhou] = useState(false), [conferindo, setConferindo] = useState(false), [aviso, setAviso] = useState(''), andando = !!f.fila, demorou = andando && Date.now() - Date.parse(f.pedido_em ?? '') > 12 * 60e3;
  const pedir_ = useEnvio(async () => { await instalar(false); }), trocar = useEnvio(async () => { await instalar(true); });
  const instalar = async (novoCodigo: boolean) => {
    setAviso(''); setAcompanhou(true); const corpo: any = { revisao: f.revisao, novoCodigo };
    if (!f.publicado_em) { const r = await pedir(f.instalacao_id ? `${PAINEL}/${f.instalacao_id}/chave` : PAINEL, 'POST', f.instalacao_id ? {} : { nome: f.config.marca.nome, plano: f.plano, contato: f.contato }); if (!f.instalacao_id) await dados(`/clientes/${f.id}/instalacao`, 'PUT', { instalacao_id: r.id }); corpo.chave = r.chave; }
    try { await dados(`/clientes/${f.id}/instalar`, 'POST', corpo); } finally { await mudou(); }
  };
  useEffect(() => { if (!andando) return; const t = setInterval(() => void mudou().catch(() => {}), 4000); return () => clearInterval(t); }, [andando, f.id]);
  useEffect(() => {
    if (andando || !f.url || f.falha) return; let vale = true;
    void (async () => { if (acompanhou) setConferindo(true); let ok = false; for (let n = 0; n < (acompanhou ? 20 : 1) && !ok && vale; n++) { if (n) await new Promise((r) => setTimeout(r, 5000)); ok = !!(await dados(`/clientes/${f.id}/no-ar`).catch(() => null))?.ok; } if (!vale) return; setConferindo(false); if (acompanhou) { if (ok) feito('Publicado'); else setAviso('A instalação terminou, mas o endereço ainda não respondeu. Um endereço novo pode levar alguns minutos.'); } if (ok) await mudou(); })();
    return () => { vale = false; };
  }, [andando, f.publicado_em, f.id]);
  const passo = f.fila === 'pedido' ? 0 : andando || f.falha ? f.etapa + 1 : conferindo ? ETAPAS.length - 1 : ETAPAS.length, erro = pedir_.erro ?? trocar.erro;
  return <>{(andando || acompanhou || f.falha) && <Etapas nomes={ETAPAS} passo={passo} falhou={!!f.falha} />}
    {andando && <p className="sub">Leva cerca de 2 minutos. Você pode sair desta página; a instalação continua.</p>}
    {f.falha && <Alerta>{f.falha}</Alerta>}{erro && <Alerta>{erro.message}</Alerta>}{aviso && <p className="aviso">{aviso}</p>}
    {f.codigo && f.url && !conferindo && <div className="convite"><strong>Mensagem para o cliente</strong><p className="sub">Fica aqui até ele criar a conta.</p><pre>{convite(f, f.url, f.codigo)}</pre><Copiar texto={convite(f, f.url, f.codigo)} rotulo="Copiar mensagem" /></div>}
    <div className="barra"><Botao ocupado={pedir_.ocupado || (andando && !demorou)} disabled={pendente} onClick={() => pedir_.submeter()}>{f.falha || demorou ? 'Tentar de novo' : f.publicado_em ? 'Publicar de novo' : 'Publicar'}</Botao>
      {f.url && !andando && <a className="btn leve" href={f.url} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Abrir sistema</a>}
      {f.codigo && f.publicado_em && !andando && <Botao tipo="leve" ocupado={trocar.ocupado} onClick={() => trocar.submeter()}>Trocar código</Botao>}</div>
    {pendente && <p className="sub">Salve as mudanças antes de publicar.</p>}</>;
}

export function Publicar(p: { f: Ficha; pendente: boolean; mudou: () => Promise<void> }) {
  const { f, mudou } = p, modo = useEnvio(async () => {}), trocar = async (m: string) => { modo.setErro(null); try { await dados(`/clientes/${f.id}/modo`, 'PUT', { modo: m }); await mudou(); } catch (e) { modo.setErro(e as ErroApi); } };
  const texto = { rascunho: 'Ainda não publicado.', mudou: 'Há mudanças salvas que o cliente ainda não recebeu.', versao_nova: `O cliente está na versão ${f.versao}. A mais nova é a ${f.versaoNova}.`, em_dia: `Em dia, na versão ${f.versao}.` }[f.situacao];
  return <section className="cartao"><h2>Publicar</h2><p>{texto}</p>
    {!f.publicado_em && !f.fila && !f.conta_id && <Campo rotulo="Como foi vendido" dica={f.modo === 'artisys' ? 'O cliente não precisa criar conta em lugar nenhum.' : 'O sistema e os dados ficam com ele. O cliente cria a conta e convida você como Administrador.'}>{(x) => <select {...x} value={f.modo} onChange={(e) => void trocar(e.target.value)}><option value="artisys">Assinatura: na Cloudflare da ArtiSys</option><option value="cliente">Venda: na Cloudflare do cliente</option></select>}</Campo>}
    {modo.erro && <Alerta>{modo.erro.message}</Alerta>}{f.modo === 'artisys' ? <NaArtisys {...p} /> : <NaContaDoCliente {...p} />}</section>;
}
