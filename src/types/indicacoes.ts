export type TipoBeneficioIndicacao = 'dias' | 'dinheiro' | 'ambos';

export interface RegraInfluenciador {
  id: string;
  nome: string;
  email: string; // e-mail do usuário no app
  codigoCupom: string; // ex: CAMILA20
  porcentagemDesconto: number; // ex: 20 (%)
  diasBonusIndicador: number; // ex: 30 (dias somados à assinatura)
  /**
   * Como a parceira é recompensada. Ausente em regras antigas = 'dias'
   * (comportamento histórico, sem comissão em dinheiro).
   */
  tipoBeneficio?: TipoBeneficioIndicacao;
  /**
   * % de comissão sobre o valor pago (mensal/anual), 100% alterável por
   * parceira no admin, SEM padrão travado no código. Ausente/vazio/0 =
   * nenhuma comissão é gerada até o admin preencher.
   */
  porcentagemComissao?: number;
  /**
   * Chave Pix para pagamento manual. Só admin vê: no Firestore ela NÃO fica
   * no documento público de configuração, e sim em
   * configuracoes_sistema/indicacoes_privado (ver indicacoesService).
   */
  chavePix?: string;
  linkDescontoMensal?: string;
  linkDescontoAnual?: string;
  ativo: boolean;
  criadoEm: string;
}

export interface ConfigIndicacoes {
  porcentagemPadrao: number; // ex: 10 (%)
  cupomPadrao: string; // ex: TRICO10
  diasBonusPadrao: number; // ex: 30
  linkDescontoMensal?: string; // ex: https://pay.kiwify.com.br/JafJtAb
  linkDescontoAnual?: string; // ex: https://pay.kiwify.com.br/xJvh2ab
  influenciadores: RegraInfluenciador[];
  atualizadoEm?: string;
}

export type StatusComissao = 'pendente' | 'pago' | 'sem_comissao';

export interface ItemHistoricoIndicacao {
  id: string;
  data: string;
  indicadorEmail: string;
  indicadorNome?: string;
  indicadoEmail: string;
  indicadoNome?: string;
  planoId: string;
  valorCentavos?: number;
  diasConcedidos: number;
  cupomUtilizado?: string;
  status: 'aprovado' | 'reembolsado';
  /** Pedido Kiwify que gerou a venda; também é o ID do documento (idempotência). */
  kiwifyOrderId?: string;
  /** Snapshot do benefício vigente na hora da venda. */
  tipoBeneficio?: TipoBeneficioIndicacao;
  /** Snapshot da % de comissão vigente na hora da venda. */
  porcentagemComissao?: number;
  /** Comissão calculada na venda, em centavos. Reembolso zera. */
  comissaoCentavos?: number;
  /** pendente/pago só quando comissaoCentavos > 0; senão 'sem_comissao'. */
  comissaoStatus?: StatusComissao;
  comissaoPagaEm?: string;
  updatedAt?: string;
}

export interface MetricasIndicadorUsuario {
  totalIndicados: number;
  diasGanhosTotal: number;
  ehInfluenciador: boolean;
  porcentagemDesconto: number;
  codigoCupom: string;
  tipoBeneficio: TipoBeneficioIndicacao;
  porcentagemComissao?: number;
  diasBonusIndicador: number;
  comissaoPendenteCentavos: number;
  comissaoPagaCentavos: number;
  linkDescontoMensal?: string;
  linkDescontoAnual?: string;
  historico: ItemHistoricoIndicacao[];
}
