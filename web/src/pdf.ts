import type { jsPDF as Pdf } from 'jspdf';
import type { Config } from '../../core/config.ts';
import { dataHora } from './api.ts';
import { baixar } from './csv.ts';
import { mostrarValor } from './telas/CamposOS.tsx';

const M = 16, L = 210 - M * 2, FIM = 280;
async function folha(marca: Config['marca'], titulo: string, sub: string) {
  const { jsPDF } = await import('jspdf'), d = new jsPDF({ unit: 'mm', format: 'a4', compress: true }); let y = M;
  const nova = (alt: number) => { if (y + alt > FIM) { d.addPage(); y = M; } };
  const escrever = (t: string, x: number, larg: number, o: { tam?: number; forte?: boolean; cor?: number } = {}) => {
    d.setFont('helvetica', o.forte ? 'bold' : 'normal').setFontSize(o.tam ?? 10.5).setTextColor(o.cor ?? 20); const passo = (o.tam ?? 10.5) * 0.48;
    // A fonte padrão do PDF cobre o português; símbolos fora dela viram "?" em vez de lixo.
    for (const linha of d.splitTextToSize(t.replace(/[\u2013\u2014]/g, '-').replace(/[^\n\x20-\xff\u2018-\u201d\u2022]/g, '?'), larg) as string[]) { nova(passo); d.text(linha, x, y + passo * 0.75); y += passo; }
  };
  if (marca.logo) { const p = d.getImageProperties(marca.logo), f = Math.min(34 / p.width, 17 / p.height); d.addImage(marca.logo, 210 - M - p.width * f, y, p.width * f, p.height * f); }
  escrever(marca.nome, M, L - 40, { tam: 11, cor: 90 }); escrever(titulo, M, L - 40, { tam: 18, forte: true }); escrever(sub, M, L - 40, { cor: 90 }); y = Math.max(y + 3, M + 21);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(marca.cor.slice(i, i + 2), 16)); d.setDrawColor(r!, g!, b!).setLineWidth(0.8).line(M, y, 210 - M, y); y += 5;
  return {
    d, escrever, nova, espaco: (n: number) => { y += n; }, y: () => y,
    secao: (t: string) => { nova(16); y += 3; escrever(t, M, L, { tam: 12.5, forte: true }); y += 1.5; },
    par: (rot: string, v: string) => { nova(8); const y0 = y; escrever(rot, M, 52, { tam: 9.5, cor: 95 }); const y1 = y, pag = d.getNumberOfPages(); y = y0; escrever(v, M + 56, L - 56); if (d.getNumberOfPages() === pag) y = Math.max(y, y1); y += 1.2; },
    fim: () => { const n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i).setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(120); d.text(`${marca.nome}, ${titulo}`, M, 290); d.text(`${i} de ${n}`, 210 - M, 290, { align: 'right' }); } return d; },
  };
}
async function imagem(url: string) {
  const r = await fetch(url); if (!r.ok) throw new Error('Não consegui carregar as fotos. Confira a internet e tente de novo.');
  const i = await createImageBitmap(await r.blob()), f = Math.min(1, 1000 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * f; c.height = i.height * f;
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); return { dado: c.toDataURL('image/jpeg', 0.75), prop: i.height / i.width };
}
/** No celular abre o compartilhar (WhatsApp); no computador baixa o arquivo. */
async function entregar(d: Pdf, nome: string) {
  const a = new File([d.output('blob')], nome, { type: 'application/pdf' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [a] })) { try { await navigator.share({ files: [a], title: nome }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  baixar(nome, a);
}
const limpo = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export async function pdfOrdem(o: any, config: Config) {
  const r = config.rotulos, tipo = config.tiposServico.find((t) => t.chave === o.tipo)?.rotulo ?? o.tipo, p = await folha(config.marca, `${r.ordem} nº ${o.loja_numero ?? o.numero}`, `${tipo}, ${r.status[o.status as keyof typeof r.status]}`);
  p.secao(r.cliente); p.par('Nome', o.cliente); if (o.cliente_telefone) p.par('Telefone', o.cliente_telefone); if (o.endereco) p.par('Endereço', [o.endereco, o.cidade].filter(Boolean).join(', '));
  p.secao('Atendimento'); p.par('Responsável', o.tecnico ?? o.equipe ?? 'Não definido'); if (o.inicio_previsto) p.par('Previsto', `${dataHora(o.inicio_previsto)} até ${dataHora(o.fim_previsto)}`);
  if (o.check_in_em ?? o.iniciada_em) p.par('Início', dataHora(o.check_in_em ?? o.iniciada_em)); if (o.check_out_em ?? o.concluida_em) p.par('Término', dataHora(o.check_out_em ?? o.concluida_em)); if (o.descricao) p.par('Observações', o.descricao);
  const resp = config.campos.filter((c) => o.dados[c.chave] !== undefined); if (resp.length) { p.secao('Detalhes do serviço'); for (const c of resp) p.par(c.rotulo, mostrarValor(o.dados[c.chave])); }
  const itens = config.checklist.filter((c) => o.checklist?.[c.chave]); if (itens.length) { p.secao('Verificado'); for (const c of itens) p.escrever(`•  ${c.rotulo}`, M, L); }
  const fotos = o.anexos.filter((a: any) => a.tipo === 'foto'), nome: Record<string, string> = { antes: 'Antes', durante: 'Durante', depois: 'Depois' };
  if (fotos.length) {
    p.secao('Fotos'); const lado = (L - 8) / 3, alt = 44; let y0 = p.y();
    for (const [i, f] of fotos.entries()) {
      const col = i % 3; if (!col) { if (i) p.espaco(alt + 7); p.nova(alt + 7); y0 = p.y(); }
      const im = await imagem(`/api/ordens/${o.id}/anexos/${f.id}`), esc = Math.min(lado, alt / im.prop); p.d.addImage(im.dado, 'JPEG', M + col * (lado + 4), y0, esc, esc * im.prop); p.d.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(95).text(nome[f.momento] ?? 'Foto', M + col * (lado + 4), y0 + alt + 3.5);
    }
    p.espaco(alt + 8);
  }
  const as = o.anexos.findLast((a: any) => a.tipo === 'assinatura');
  if (as) { p.secao('Assinatura'); p.nova(38); const im = await imagem(`/api/ordens/${o.id}/anexos/${as.id}`), w = Math.min(75, 28 / im.prop), y = p.y(); p.d.addImage(im.dado, 'JPEG', M, y, w, w * im.prop); p.espaco(w * im.prop + 1); p.escrever(`${as.legenda ?? ''}, ${dataHora(as.criado_em)}`, M, L, { tam: 9.5, cor: 80 }); }
  await entregar(p.fim(), `${limpo(r.ordem)}-${o.loja_numero ?? o.numero}-${limpo(o.cliente)}.pdf`);
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export async function pdfTermo(pessoa: string, config: Config) {
  const r = config.rastreio, p = await folha(config.marca, 'Termo de ciência', 'Uso da localização durante o trabalho');
  const t = (s: string) => { p.escrever(s, M, L); p.espaco(2.5); };
  t(`${config.marca.nome} registra a localização do celular de quem atende em campo para organizar as visitas, comprovar os atendimentos e apoiar a segurança da equipe.`);
  p.secao('O que é registrado'); t('Posição, data e hora, velocidade, precisão do sinal e nível de bateria do celular conectado ao sistema. Também são registradas a hora e a posição do check-in e do check-out de cada atendimento.');
  p.secao('Quando é registrado'); t(`Somente em ${r.dias.map((d) => DIAS[d]).join(', ')}, das ${r.inicio} às ${r.fim}, e nas horas extras iniciadas pela própria pessoa no aplicativo. Fora desses períodos, e enquanto o rastreio estiver pausado, as posições são descartadas e não ficam gravadas.`);
  p.secao('Quem vê e por quanto tempo'); t(`Somente os administradores do sistema na empresa. As posições são apagadas automaticamente depois de ${r.retencaoDias} dias. As consultas ao trajeto ficam registradas.`);
  p.secao('Direitos'); t('A pessoa pode perguntar quais dados existem sobre ela, pedir correção e tirar dúvidas com a empresa, conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018).');
  t('Declaro que li e entendi como a localização é usada.'); p.espaco(6); p.nova(45); p.par('Nome', pessoa); p.par('Local e data', '_______________________, ____/____/________'); p.espaco(18);
  const y = p.y(); p.d.setDrawColor(90).setLineWidth(0.3).line(M, y, M + 78, y).line(M + 100, y, 210 - M, y); p.d.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(80).text(pessoa, M, y + 5).text(config.marca.nome, M + 100, y + 5);
  await entregar(p.fim(), `termo-localizacao-${limpo(pessoa)}.pdf`);
}
