import type {
  ItemHistoricoIndicacao,
  RegraInfluenciador,
  TipoBeneficioIndicacao
} from '../types/indicacoes.ts';

/**
 * Regras puras de comissão das indicações (cliente e servidor usam as
 * mesmas funções). Decisões do Keven (2026-12-28):
 * - % de comissão 100% alterável por parceira, sem padrão travado;
 *   vazio/ausente = nenhuma comissão até o admin preencher.
 * - Comissão só em plano mensal/anual; degustação conta como indicação,
 *   mas gera comissão zero.
 * - Snapshot na venda: mudar a % depois não altera venda antiga.
 * - Reembolso zera a comissão daquela venda.
 */

export function tipoBeneficioDaRegra(
  regra?: Pick<RegraInfluenciador, 'tipoBeneficio'> | null
): TipoBeneficioIndicacao {
  const tipo = regra?.tipoBeneficio;
  return tipo === 'dinheiro' || tipo === 'ambos' ? tipo : 'dias';
}

export function ganhaDias(tipo: TipoBeneficioIndicacao): boolean {
  return tipo === 'dias' || tipo === 'ambos';
}

export function ganhaDinheiro(tipo: TipoBeneficioIndicacao): boolean {
  return tipo === 'dinheiro' || tipo === 'ambos';
}

/** % válida para comissão: número finito entre 0 (exclusive) e 100. */
export function porcentagemComissaoValida(valor: unknown): number | undefined {
  const numero = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(numero) || numero <= 0 || numero > 100) return undefined;
  return numero;
}

export function planoGeraComissao(planoId: string): boolean {
  return planoId === 'mensal' || planoId === 'anual';
}

/**
 * Comissão de uma venda, em centavos (arredondada). Zero quando: plano
 * degustação, benefício só em dias, % não definida ou valor inválido.
 */
export function calcularComissaoCentavos(params: {
  planoId: string;
  valorCentavos?: number | null;
  tipoBeneficio?: TipoBeneficioIndicacao | null;
  porcentagemComissao?: number | null;
}): number {
  const tipo = params.tipoBeneficio ?? 'dias';
  if (!ganhaDinheiro(tipo)) return 0;
  if (!planoGeraComissao(params.planoId)) return 0;
  const porcentagem = porcentagemComissaoValida(params.porcentagemComissao);
  if (porcentagem === undefined) return 0;
  const valor = Number(params.valorCentavos);
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  return Math.round((valor * porcentagem) / 100);
}

/** Comissão efetiva de um item do histórico (reembolso e legado = 0). */
export function comissaoDoItem(item: ItemHistoricoIndicacao): number {
  if (item.status === 'reembolsado') return 0;
  const valor = Number(item.comissaoCentavos);
  return Number.isFinite(valor) && valor > 0 ? Math.round(valor) : 0;
}

export function formatarReais(centavos?: number | null): string {
  const valor = Number(centavos);
  const reais = Number.isFinite(valor) ? valor / 100 : 0;
  return reais.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Filtro de período 'YYYY-MM' (mês da venda). Vazio = todos. */
export function filtrarPorMes(
  historico: ItemHistoricoIndicacao[],
  mes: string
): ItemHistoricoIndicacao[] {
  if (!mes) return historico;
  return historico.filter(item => (item.data || '').startsWith(mes));
}

export interface ResumoParceira {
  indicadorEmail: string;
  indicadorNome: string;
  codigoCupom?: string;
  tipoBeneficio: TipoBeneficioIndicacao;
  porcentagemComissao?: number;
  chavePix?: string;
  totalPessoas: number;
  porPlano: { degustacao: number; mensal: number; anual: number; outros: number };
  receitaCentavos: number;
  comissaoPendenteCentavos: number;
  comissaoPagaCentavos: number;
  diasGanhosTotal: number;
  vendas: ItemHistoricoIndicacao[];
}

/**
 * Agrupa o histórico por parceira (e-mail do indicador), juntando a regra
 * cadastrada quando existe. Vendas reembolsadas não contam pessoa, receita
 * nem comissão. Parceira cadastrada sem venda aparece zerada.
 */
export function resumirPorParceira(
  historico: ItemHistoricoIndicacao[],
  influenciadores: RegraInfluenciador[] = []
): ResumoParceira[] {
  const mapa = new Map<string, ResumoParceira>();

  const garantir = (email: string): ResumoParceira => {
    const chave = email.toLowerCase().trim();
    let resumo = mapa.get(chave);
    if (!resumo) {
      resumo = {
        indicadorEmail: chave,
        indicadorNome: chave,
        tipoBeneficio: 'dias',
        totalPessoas: 0,
        porPlano: { degustacao: 0, mensal: 0, anual: 0, outros: 0 },
        receitaCentavos: 0,
        comissaoPendenteCentavos: 0,
        comissaoPagaCentavos: 0,
        diasGanhosTotal: 0,
        vendas: []
      };
      mapa.set(chave, resumo);
    }
    return resumo;
  };

  for (const inf of influenciadores) {
    if (!inf.email) continue;
    const resumo = garantir(inf.email);
    resumo.indicadorNome = inf.nome || resumo.indicadorNome;
    resumo.codigoCupom = inf.codigoCupom;
    resumo.tipoBeneficio = tipoBeneficioDaRegra(inf);
    resumo.porcentagemComissao = porcentagemComissaoValida(inf.porcentagemComissao);
    resumo.chavePix = inf.chavePix;
  }

  const ordenado = [...historico].sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  for (const item of ordenado) {
    if (!item.indicadorEmail) continue;
    const resumo = garantir(item.indicadorEmail);
    if (!resumo.codigoCupom && item.cupomUtilizado) resumo.codigoCupom = item.cupomUtilizado;
    if (resumo.indicadorNome === resumo.indicadorEmail && item.indicadorNome) {
      resumo.indicadorNome = item.indicadorNome;
    }
    resumo.vendas.push(item);
    if (item.status === 'reembolsado') continue;

    resumo.totalPessoas += 1;
    if (item.planoId === 'degustacao') resumo.porPlano.degustacao += 1;
    else if (item.planoId === 'mensal') resumo.porPlano.mensal += 1;
    else if (item.planoId === 'anual') resumo.porPlano.anual += 1;
    else resumo.porPlano.outros += 1;

    const valor = Number(item.valorCentavos);
    if (Number.isFinite(valor) && valor > 0) resumo.receitaCentavos += Math.round(valor);
    resumo.diasGanhosTotal += item.diasConcedidos || 0;

    const comissao = comissaoDoItem(item);
    if (comissao > 0) {
      if (item.comissaoStatus === 'pago') resumo.comissaoPagaCentavos += comissao;
      else resumo.comissaoPendenteCentavos += comissao;
    }
  }

  return [...mapa.values()].sort(
    (a, b) =>
      b.comissaoPendenteCentavos - a.comissaoPendenteCentavos ||
      b.totalPessoas - a.totalPessoas ||
      a.indicadorNome.localeCompare(b.indicadorNome)
  );
}
