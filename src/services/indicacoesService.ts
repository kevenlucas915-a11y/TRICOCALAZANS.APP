import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  ConfigIndicacoes,
  ItemHistoricoIndicacao,
  MetricasIndicadorUsuario,
  RegraInfluenciador
} from '../types/indicacoes.ts';
import { LINKS_KIWIFY_DESCONTO } from '../types/assinatura.ts';
import {
  comissaoDoItem,
  porcentagemComissaoValida,
  tipoBeneficioDaRegra
} from '../utils/comissoesIndicacoes.ts';

/**
 * Indicações/comissões direto no Firestore (banco nomeado do app), sem
 * depender de credencial de servidor — mesmo padrão das campanhas de
 * convite. As firestore.rules travam o acesso:
 * - configuracoes_sistema/indicacoes: leitura pública (sem chave Pix),
 *   escrita só admin. O webhook lê este documento via REST para calcular
 *   dias/comissão na venda.
 * - configuracoes_sistema/indicacoes_privado: só admin (chaves Pix).
 * - historico_indicacoes: admin lê tudo; parceira lê só o dela; criação
 *   pelo webhook (REST, formato validado); marcar pago só admin.
 *
 * Enquanto as regras novas não forem publicadas, as leituras caem para as
 * rotas antigas /api/indicacoes/* (memória do servidor) para não quebrar
 * a tela atual.
 */

const DOC_CONFIG = ['configuracoes_sistema', 'indicacoes'] as const;
const DOC_PRIVADO = ['configuracoes_sistema', 'indicacoes_privado'] as const;
const COLECAO_HISTORICO = 'historico_indicacoes';

const CONFIG_PADRAO_FALLBACK: ConfigIndicacoes = {
  porcentagemPadrao: 10,
  cupomPadrao: 'TRICO10',
  diasBonusPadrao: 30,
  linkDescontoMensal: 'https://pay.kiwify.com.br/JafJtAb',
  linkDescontoAnual: 'https://pay.kiwify.com.br/xJvh2ab',
  influenciadores: []
};

function normalizarConfig(bruta: any): ConfigIndicacoes {
  const config = { ...CONFIG_PADRAO_FALLBACK, ...(bruta || {}) } as ConfigIndicacoes;
  config.influenciadores = Array.isArray(config.influenciadores)
    ? config.influenciadores.map((inf: RegraInfluenciador) => ({
        ...inf,
        tipoBeneficio: tipoBeneficioDaRegra(inf),
        porcentagemComissao: porcentagemComissaoValida(inf.porcentagemComissao)
      }))
    : [];
  return config;
}

async function buscarConfigViaApi(): Promise<ConfigIndicacoes | null> {
  try {
    const res = await fetch('/api/indicacoes/config');
    if (res.ok) {
      const data = await res.json();
      if (data.sucesso && data.config) return normalizarConfig(data.config);
    }
  } catch (err) {
    console.warn('Erro ao carregar configuração de indicações via API:', err);
  }
  return null;
}

/**
 * Config completa para o admin, com as chaves Pix mescladas do documento
 * privado. Para usuário comum, o documento privado é negado pelas regras
 * e as chaves simplesmente não vêm.
 */
export async function buscarConfigIndicacoes(): Promise<ConfigIndicacoes> {
  try {
    const snap = await getDoc(doc(db, ...DOC_CONFIG));
    if (snap.exists()) {
      const config = normalizarConfig(snap.data());
      try {
        const privado = await getDoc(doc(db, ...DOC_PRIVADO));
        const pixPorId = (privado.exists() ? privado.data()?.pixPorInfluenciador : null) || {};
        config.influenciadores = config.influenciadores.map(inf => ({
          ...inf,
          chavePix: pixPorId[inf.id] || inf.chavePix
        }));
      } catch {
        // Sem acesso ao documento privado (usuário comum): segue sem Pix.
      }
      return config;
    }
  } catch (err) {
    console.warn('Config de indicações no Firestore indisponível, usando API:', err);
  }
  return (await buscarConfigViaApi()) || { ...CONFIG_PADRAO_FALLBACK };
}

export async function salvarConfigIndicacoes(
  config: Partial<ConfigIndicacoes>
): Promise<ConfigIndicacoes> {
  const influenciadores = (config.influenciadores || []).map(inf => ({
    ...inf,
    tipoBeneficio: tipoBeneficioDaRegra(inf),
    porcentagemComissao: porcentagemComissaoValida(inf.porcentagemComissao)
  }));

  // Chave Pix nunca vai para o documento público nem para a API antiga.
  const pixPorInfluenciador: Record<string, string> = {};
  const influenciadoresPublicos = influenciadores.map(({ chavePix, ...resto }) => {
    if (chavePix?.trim()) pixPorInfluenciador[resto.id] = chavePix.trim();
    return resto;
  });

  const documentoPublico = {
    porcentagemPadrao: Number(config.porcentagemPadrao) || 10,
    cupomPadrao: (config.cupomPadrao || 'TRICO10').trim().toUpperCase(),
    diasBonusPadrao: Number(config.diasBonusPadrao) || 30,
    linkDescontoMensal: (config.linkDescontoMensal || '').trim(),
    linkDescontoAnual: (config.linkDescontoAnual || '').trim(),
    influenciadores: influenciadoresPublicos,
    atualizadoEm: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, ...DOC_CONFIG), documentoPublico);
    await setDoc(doc(db, ...DOC_PRIVADO), {
      pixPorInfluenciador,
      atualizadoEm: documentoPublico.atualizadoEm
    });
  } catch (err) {
    // Regras novas ainda não publicadas: salva na rota antiga (sem Pix)
    // para não perder a configuração, mas avisa o admin com clareza.
    await salvarConfigViaApi(documentoPublico);
    throw new Error(
      'Configuração salva no servidor, mas NÃO gravou no Firestore ' +
        '(publique as firestore.rules novas). A chave Pix não foi salva. ' +
        `Detalhe: ${(err as any)?.code || (err as any)?.message || err}`
    );
  }

  // Mantém a memória do servidor em sincronia para as rotas antigas.
  salvarConfigViaApi(documentoPublico).catch(() => {});
  return normalizarConfig({ ...documentoPublico, influenciadores });
}

async function salvarConfigViaApi(documentoPublico: Record<string, unknown>): Promise<void> {
  const res = await fetch('/api/indicacoes/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(documentoPublico)
  });
  if (!res.ok) throw new Error('Falha ao salvar configuração no servidor.');
}

function regraParaEmail(config: ConfigIndicacoes, email: string) {
  const limpo = email.toLowerCase().trim();
  const influenciador = config.influenciadores.find(
    inf => inf.ativo && inf.email.toLowerCase().trim() === limpo
  );
  if (influenciador) {
    return {
      ehInfluenciador: true,
      porcentagemDesconto: influenciador.porcentagemDesconto || config.porcentagemPadrao,
      codigoCupom: influenciador.codigoCupom || config.cupomPadrao,
      tipoBeneficio: tipoBeneficioDaRegra(influenciador),
      porcentagemComissao: porcentagemComissaoValida(influenciador.porcentagemComissao),
      diasBonusIndicador: influenciador.diasBonusIndicador || config.diasBonusPadrao,
      linkDescontoMensal: influenciador.linkDescontoMensal || config.linkDescontoMensal,
      linkDescontoAnual: influenciador.linkDescontoAnual || config.linkDescontoAnual
    };
  }
  return {
    ehInfluenciador: false,
    porcentagemDesconto: config.porcentagemPadrao || 10,
    codigoCupom: config.cupomPadrao || 'TRICO10',
    tipoBeneficio: 'dias' as const,
    porcentagemComissao: undefined,
    diasBonusIndicador: config.diasBonusPadrao || 30,
    linkDescontoMensal: config.linkDescontoMensal,
    linkDescontoAnual: config.linkDescontoAnual
  };
}

export async function buscarMinhasIndicacoes(
  email: string
): Promise<MetricasIndicadorUsuario> {
  const limpo = email.toLowerCase().trim();
  try {
    const config = await buscarConfigIndicacoes();
    const regra = regraParaEmail(config, limpo);
    const snap = await getDocs(
      query(
        collection(db, COLECAO_HISTORICO),
        where('indicadorEmail', '==', limpo),
        orderBy('data', 'desc'),
        limit(200)
      )
    );
    const historico = snap.docs.map(
      d => ({ id: d.id, ...(d.data() as any) }) as ItemHistoricoIndicacao
    );
    const aprovadas = historico.filter(h => h.status !== 'reembolsado');
    return {
      totalIndicados: aprovadas.length,
      diasGanhosTotal: aprovadas.reduce((acc, h) => acc + (h.diasConcedidos || 0), 0),
      comissaoPendenteCentavos: historico
        .filter(h => h.comissaoStatus !== 'pago')
        .reduce((acc, h) => acc + comissaoDoItem(h), 0),
      comissaoPagaCentavos: historico
        .filter(h => h.comissaoStatus === 'pago')
        .reduce((acc, h) => acc + comissaoDoItem(h), 0),
      ...regra,
      historico
    };
  } catch (err) {
    console.warn('Minhas indicações no Firestore indisponível, usando API:', err);
  }

  try {
    const res = await fetch(`/api/indicacoes/minhas?email=${encodeURIComponent(limpo)}`);
    if (res.ok) {
      const data = await res.json();
      if (data.sucesso && data.metricas) {
        return {
          tipoBeneficio: 'dias',
          diasBonusIndicador: 30,
          comissaoPendenteCentavos: 0,
          comissaoPagaCentavos: 0,
          ...data.metricas
        };
      }
    }
  } catch (err) {
    console.warn('Erro ao buscar métricas de indicação:', err);
  }

  return {
    totalIndicados: 0,
    diasGanhosTotal: 0,
    ehInfluenciador: false,
    porcentagemDesconto: 10,
    codigoCupom: 'TRICO10',
    tipoBeneficio: 'dias',
    diasBonusIndicador: 30,
    comissaoPendenteCentavos: 0,
    comissaoPagaCentavos: 0,
    historico: []
  };
}

export async function buscarTodasIndicacoes(): Promise<ItemHistoricoIndicacao[]> {
  try {
    const snap = await getDocs(
      query(collection(db, COLECAO_HISTORICO), orderBy('data', 'desc'), limit(500))
    );
    return snap.docs.map(
      d => ({ id: d.id, ...(d.data() as any) }) as ItemHistoricoIndicacao
    );
  } catch (err) {
    console.warn('Histórico no Firestore indisponível, usando API:', err);
  }
  try {
    const res = await fetch('/api/indicacoes/todas');
    if (res.ok) {
      const data = await res.json();
      if (data.sucesso && Array.isArray(data.historico)) return data.historico;
    }
  } catch (err) {
    console.warn('Erro ao buscar histórico total de indicações:', err);
  }
  return [];
}

/** Admin: marca a comissão de uma venda como paga (ou volta para pendente). */
export async function marcarComissaoPaga(
  itemId: string,
  pago: boolean
): Promise<void> {
  await updateDoc(doc(db, COLECAO_HISTORICO, itemId), {
    comissaoStatus: pago ? 'pago' : 'pendente',
    comissaoPagaEm: pago ? new Date().toISOString() : null,
    updatedAt: new Date().toISOString()
  });
}

/** Admin: marca todas as comissões pendentes informadas como pagas. */
export async function marcarComissoesPagas(itemIds: string[]): Promise<void> {
  if (itemIds.length === 0) return;
  const agora = new Date().toISOString();
  const lote = writeBatch(db);
  for (const id of itemIds) {
    lote.update(doc(db, COLECAO_HISTORICO, id), {
      comissaoStatus: 'pago',
      comissaoPagaEm: agora,
      updatedAt: agora
    });
  }
  await lote.commit();
}

/**
 * Gera a URL oficial de checkout da Kiwify contendo a oferta com desconto e o identificador de quem indicou (src)
 */
export function gerarLinkIndicacaoKiwify(
  planoId: 'mensal' | 'anual',
  cupom: string,
  emailOuId: string,
  linkCustomizado?: string
): string {
  const urlBase = (linkCustomizado && linkCustomizado.trim())
    ? linkCustomizado.trim()
    : (LINKS_KIWIFY_DESCONTO[planoId] || LINKS_KIWIFY_DESCONTO.mensal);

  try {
    const url = new URL(urlBase);
    if (cupom && cupom.trim() && cupom.toUpperCase() !== 'TRICO10') {
      url.searchParams.set('cupom', cupom.trim().toUpperCase());
    }
    if (emailOuId && emailOuId.trim()) {
      url.searchParams.set('src', emailOuId.trim().toLowerCase());
    }
    return url.toString();
  } catch {
    const params = [];
    if (cupom && cupom.trim() && cupom.toUpperCase() !== 'TRICO10') {
      params.push(`cupom=${encodeURIComponent(cupom.trim().toUpperCase())}`);
    }
    if (emailOuId) {
      params.push(`src=${encodeURIComponent(emailOuId.trim().toLowerCase())}`);
    }
    const query = params.length > 0 ? `?${params.join('&')}` : '';
    return `${urlBase}${query}`;
  }
}

/**
 * Mensagem recomendada para WhatsApp profissional
 */
export function gerarMensagemWhatsApp(
  nomeUsuario: string,
  porcentagemDesconto: number,
  cupom: string,
  linkCheckout: string
): string {
  const primeiroNome = (nomeUsuario || 'Colega').split(' ')[0];
  return `Olá! Aqui é ${primeiroNome}. Estou utilizando a plataforma *TricoCalazans* para minhas avaliações de fototricoscopia clínica e prontuário digital dos pacientes.\n\nConsegui liberar um desconto exclusivo de *${porcentagemDesconto}% OFF* com o cupom *${cupom}* para você testar a plataforma:\n\n👉 Acesse por este link: ${linkCheckout}\n\nRecomendo muito para modernizar seus atendimentos capilares!`;
}
