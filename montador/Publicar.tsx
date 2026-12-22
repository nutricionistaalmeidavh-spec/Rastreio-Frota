import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, LoaderCircle, X } from 'lucide-react';
import { ErroApi, useVigia } from '../web/src/api.ts';
import { Alerta, Botao, Campo, feito, useEnvio } from '../web/src/ui.tsx';
import { dados, PAINEL, pedir, type Ficha } from './dados.ts';

const PASSOS = [['preparar', 'Criar o banco e o espaço das fotos'], ['banco', 'Montar as tabelas'], ['arquivos', 'Enviar as telas'], ['sistema', 'Instalar com o que foi combinado'], ['ativar', 'Abrir o endereço'], ['no-ar', 'Conferir se está no ar']] as const;
export const Copiar = ({ texto, rotulo = 'Copiar' }: { texto: string; rotulo?: string }) => { const [ok, setOk] = useState(false); return <Botao tipo="leve" onClick={() => void navigator.clipboard.writeText(texto).then(() => { setOk(true); setTimeout(() => setOk(false), 2500); })}>{ok ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{ok ? 'Copiado' : rotulo}</Botao>; };
const convite = (f: Ficha, url: string, codigo: string) => `Olá! O sistema da ${f.config.marca.nome} está pronto.\n\n1. Abra: ${url}\n2. Código de primeiro acesso: ${codigo}\n3. Crie sua conta com seu e-mail e uma senha\n\nO código serve uma vez só.`;

export function Publicar({ f, pendente, mudou }: { f: Ficha; pendente: boolean; mudou: () => Promise<void> }) {
  const [contas, setContas] = useState<{ id: string; nome: string }[] | null>(null), [conta, setConta] = useState(f.conta_id ?? ''), [passo, setPasso] = useState(-1), [falhou, setFalhou] = useState(''), [codigo, setCodigo] = useState(''), [aviso, setAviso] = useState(''), [url, setUrl] = useState(f.url ?? '');
  const andando = passo >= 0 && passo < PASSOS.length && !falhou; useVigia(andando || !!codigo);
  useEffect(() => { if (!f.publicado_em) dados('/contas').then(setContas, (e) => setFalhou(e.message)); }, [f.id]);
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
  const texto = { rascunho: 'Ainda não publicado.', mudou: 'Há mudanças salvas que o cliente ainda não recebeu.', versao_nova: `O cliente está na versão ${f.versao}. A mais nova é a ${f.versaoNova}.`, em_dia: `Em dia, na versão ${f.versao}.` }[f.situacao];

  return <section className="cartao"><h2>Publicar</h2><p>{texto}</p>
    {f.publicado_em ? <p className="sub">Conta Cloudflare: {f.conta_nome}</p> : contas && <Campo rotulo="Conta Cloudflare do cliente" dica="Não apareceu? Peça para o cliente convidar você como Administrador na conta dele e recarregue.">{(p) => <select {...p} value={conta} disabled={andando} onChange={(e) => setConta(e.target.value)}><option value="">Escolha a conta</option>{contas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>}</Campo>}
    {passo >= 0 && <ol className="etapas">{PASSOS.map(([k, n], i) => <li key={k} className={i < passo ? 'ok' : i === passo ? falhou ? 'erro' : 'agora' : ''}><i aria-hidden>{i < passo ? <Check size={15} /> : i === passo ? falhou ? <X size={15} /> : <LoaderCircle size={15} className="gira" /> : null}</i>{n}</li>)}</ol>}
    {falhou && <Alerta>{falhou}</Alerta>}{aviso && <p className="aviso">{aviso}</p>}
    {codigo && url && passo !== 4 && <div className="convite"><strong>Mensagem para o cliente</strong><p className="sub">O código aparece só agora. Copie antes de sair.</p><pre>{convite(f, url, codigo)}</pre><Copiar texto={convite(f, url, codigo)} rotulo="Copiar mensagem" /></div>}
    {trocar.erro && <Alerta>{trocar.erro.message}</Alerta>}
    <div className="barra"><Botao ocupado={andando} disabled={pendente || !conta} onClick={() => void publicar()}>{falhou ? 'Tentar de novo' : f.publicado_em ? 'Publicar de novo' : 'Publicar'}</Botao>
      {f.url && <a className="btn leve" href={f.url} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Abrir sistema</a>}
      {f.publicado_em && !codigo && <Botao tipo="leve" ocupado={trocar.ocupado} onClick={() => trocar.submeter()}>Novo código de acesso</Botao>}</div>
    {pendente && <p className="sub">Salve as mudanças antes de publicar.</p>}</section>;
}
