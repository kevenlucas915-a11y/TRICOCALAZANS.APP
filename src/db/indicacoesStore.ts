/**
 * TRICOCALAZANS.APP — Módulo Servidor de Gerenciamento de Indicações & Influenciadores
 * 
 * Camadas de Persistência:
 * 1. Cache em Memória
 * 2. Arquivo Local JSON (.indicacoes_store.json)
 * 3. Firebase Cloud Firestore (Admin SDK)
 */

import fs from 'fs';
import path from 'path';
import { getApps as getAdminApps } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';

// Mesmo banco nomeado que o app cliente lê (src/firebase.ts).
const FIRESTORE_DATABASE_ID =
  process.env.FIREBASE_DATABASE_ID || (firebaseAppletConfig as any).firestoreDatabaseId;

function dbAdminNomeado() {
  return getAdminFirestore(getAdminApps()[0], FIRESTORE_DATABASE_ID);
}

/**
 * Acesso ao Firestore via REST sem service account (mesmo padrão de
 * assinaturas_pendentes no server.ts): a API key é a pública do app e quem
 * autoriza são as firestore.rules — leitura pública da config de
 * indicações (sem chave Pix) e criação validada no histórico. É o que
 * torna config/histórico duráveis sem credencial de servidor.
 */
const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || (firebaseAppletConfig as any).projectId;
const FIREBASE_API_KEY =
  process.env.FIREBASE_API_KEY || (firebaseAppletConfig as any).apiKey;

function urlDocumentoRest(caminho: string): string {
  return (
    `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}` +
    `/databases/${FIRESTORE_DATABASE_ID}/documents/${caminho}` +
    `?key=${FIREBASE_API_KEY}`
  );
}

function deValorRest(valor: any): any {
  if (!valor || typeof valor !== 'object') return undefined;
  if ('stringValue' in valor) return valor.stringValue;
  if ('integerValue' in valor) return Number(valor.integerValue);
  if ('doubleValue' in valor) return Number(valor.doubleValue);
  if ('booleanValue' in valor) return valor.booleanValue;
  if ('nullValue' in valor) return null;
  if ('timestampValue' in valor) return valor.timestampValue;
  if ('arrayValue' in valor) return (valor.arrayValue.values || []).map(deValorRest);
  if ('mapValue' in valor) return deCamposRest(valor.mapValue.fields || {});
  return undefined;
}

function deCamposRest(fields: Record<string, any>): Record<string, any> {
  const saida: Record<string, any> = {};
  for (const [chave, valor] of Object.entries(fields || {})) saida[chave] = deValorRest(valor);
  return saida;
}

function paraValorRest(valor: any): Record<string, unknown> {
  if (valor === null || valor === undefined) return { nullValue: null };
  if (typeof valor === 'string') return { stringValue: valor };
  if (typeof valor === 'boolean') return { booleanValue: valor };
  if (typeof valor === 'number') {
    return Number.isInteger(valor)
      ? { integerValue: String(valor) }
      : { doubleValue: valor };
  }
  if (Array.isArray(valor)) return { arrayValue: { values: valor.map(paraValorRest) } };
  if (typeof valor === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [chave, v] of Object.entries(valor)) {
      if (v !== undefined) fields[chave] = paraValorRest(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(valor) };
}

async function lerDocumentoRest(caminho: string): Promise<Record<string, any> | null> {
  const resposta = await fetch(urlDocumentoRest(caminho));
  if (resposta.status === 404) return null;
  if (!resposta.ok) {
    throw new Error(`Firestore REST GET ${caminho} respondeu ${resposta.status}`);
  }
  const corpo = await resposta.json();
  return deCamposRest(corpo.fields || {});
}

async function gravarDocumentoRest(
  caminho: string,
  dados: Record<string, any>,
  somenteSeNaoExistir = false
): Promise<void> {
  const campos = Object.keys(dados).filter(c => dados[c] !== undefined);
  const params = new URLSearchParams({ key: FIREBASE_API_KEY });
  for (const campo of campos) params.append('updateMask.fieldPaths', campo);
  if (somenteSeNaoExistir) params.set('currentDocument.exists', 'false');
  const url =
    `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}` +
    `/databases/${FIRESTORE_DATABASE_ID}/documents/${caminho}?${params.toString()}`;
  const fields: Record<string, unknown> = {};
  for (const campo of campos) fields[campo] = paraValorRest(dados[campo]);
  const resposta = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  if (!resposta.ok) {
    const texto = (await resposta.text().catch(() => '')).slice(0, 300);
    throw new Error(`Firestore REST PATCH ${caminho} respondeu ${resposta.status}: ${texto}`);
  }
}
import type { ConfigIndicacoes, RegraInfluenciador, ItemHistoricoIndicacao, TipoBeneficioIndicacao } from '../types/indicacoes.ts';
import {
  calcularComissaoCentavos,
  ganhaDias,
  porcentagemComissaoValida,
  tipoBeneficioDaRegra
} from '../utils/comissoesIndicacoes.ts';

interface IndicacoesStoreSchema {
  config: ConfigIndicacoes;
  historico: ItemHistoricoIndicacao[];
}

const CONFIG_PADRAO: ConfigIndicacoes = {
  porcentagemPadrao: 10,
  cupomPadrao: 'TRICO10',
  diasBonusPadrao: 30,
  linkDescontoMensal: 'https://pay.kiwify.com.br/JafJtAb',
  linkDescontoAnual: 'https://pay.kiwify.com.br/hXCpAZt',
  influenciadores: [],
  atualizadoEm: new Date().toISOString()
};

let storeEmMemoria: IndicacoesStoreSchema = {
  config: { ...CONFIG_PADRAO },
  historico: []
};

const CAMINHO_ARQUIVO_LOCAL = path.resolve(process.cwd(), '.indicacoes_store.json');
const CAMINHO_ARQUIVO_TMP = path.join('/tmp', '.tricocalazans_indicacoes_store.json');

function salvarArquivoDisco(dados: IndicacoesStoreSchema): void {
  const json = JSON.stringify(dados, null, 2);
  try {
    fs.writeFileSync(CAMINHO_ARQUIVO_LOCAL, json, 'utf8');
  } catch (err) {
    try {
      fs.writeFileSync(CAMINHO_ARQUIVO_TMP, json, 'utf8');
    } catch {}
  }
}

function carregarArquivoDisco(): IndicacoesStoreSchema | null {
  try {
    if (fs.existsSync(CAMINHO_ARQUIVO_LOCAL)) {
      const conteudo = fs.readFileSync(CAMINHO_ARQUIVO_LOCAL, 'utf8');
      if (conteudo && conteudo.trim().length > 0) {
        return JSON.parse(conteudo);
      }
    }
  } catch {}

  try {
    if (fs.existsSync(CAMINHO_ARQUIVO_TMP)) {
      const conteudo = fs.readFileSync(CAMINHO_ARQUIVO_TMP, 'utf8');
      if (conteudo && conteudo.trim().length > 0) {
        return JSON.parse(conteudo);
      }
    }
  } catch {}

  return null;
}

// Inicializar do disco ao iniciar
const dadosIniciais = carregarArquivoDisco();
if (dadosIniciais && dadosIniciais.config) {
  storeEmMemoria = {
    config: {
      ...CONFIG_PADRAO,
      ...dadosIniciais.config
    },
    historico: Array.isArray(dadosIniciais.historico) ? dadosIniciais.historico : []
  };
}

export async function obterConfigIndicacoesServer(): Promise<ConfigIndicacoes> {
  // Fonte durável: documento público no Firestore (admin grava pelo app).
  try {
    const dados = await lerDocumentoRest('configuracoes_sistema/indicacoes');
    if (dados) {
      storeEmMemoria.config = {
        ...CONFIG_PADRAO,
        ...dados,
        influenciadores: Array.isArray(dados.influenciadores) ? dados.influenciadores : []
      } as ConfigIndicacoes;
      return storeEmMemoria.config;
    }
  } catch (e) {
    console.warn('Não foi possível ler config de indicações via REST:', e);
  }
  // Fallback legado: Admin SDK (só funciona com service account).
  try {
    if (getAdminApps().length > 0) {
      const db = dbAdminNomeado();
      const doc = await db.collection('configuracoes_sistema').doc('indicacoes').get();
      if (doc.exists) {
        const dados = doc.data() as ConfigIndicacoes;
        storeEmMemoria.config = {
          ...storeEmMemoria.config,
          ...dados
        };
      }
    }
  } catch (e) {
    console.warn('Não foi possível sincronizar config de indicações com o Firestore:', e);
  }

  return storeEmMemoria.config;
}

export async function salvarConfigIndicacoesServer(novaConfig: Partial<ConfigIndicacoes>): Promise<ConfigIndicacoes> {
  storeEmMemoria.config = {
    ...storeEmMemoria.config,
    ...novaConfig,
    atualizadoEm: new Date().toISOString()
  };

  salvarArquivoDisco(storeEmMemoria);

  try {
    if (getAdminApps().length > 0) {
      const db = dbAdminNomeado();
      await db.collection('configuracoes_sistema').doc('indicacoes').set(storeEmMemoria.config, { merge: true });
    }
  } catch (e) {
    console.error('Erro ao persistir config de indicações no Firestore:', e);
  }

  return storeEmMemoria.config;
}

export interface RegraIndicadorServer {
  ehInfluenciador: boolean;
  porcentagemDesconto: number;
  codigoCupom: string;
  diasBonusIndicador: number;
  tipoBeneficio: TipoBeneficioIndicacao;
  porcentagemComissao?: number;
  linkDescontoMensal: string;
  linkDescontoAnual: string;
  nomeInfluenciador?: string;
}

export function obterRegraParaUsuarioServer(email?: string | null): RegraIndicadorServer {
  const config = storeEmMemoria.config;
  const limpo = (email || '').toLowerCase().trim();

  const linkMensalPadrao = config.linkDescontoMensal || 'https://pay.kiwify.com.br/JafJtAb';
  const linkAnualPadrao = config.linkDescontoAnual || 'https://pay.kiwify.com.br/hXCpAZt';

  if (limpo && Array.isArray(config.influenciadores)) {
    const influenciador = config.influenciadores.find(
      inf => inf.ativo && inf.email.toLowerCase().trim() === limpo
    );

    if (influenciador) {
      return {
        ehInfluenciador: true,
        porcentagemDesconto: influenciador.porcentagemDesconto || config.porcentagemPadrao,
        codigoCupom: influenciador.codigoCupom || config.cupomPadrao,
        diasBonusIndicador: influenciador.diasBonusIndicador || config.diasBonusPadrao,
        tipoBeneficio: tipoBeneficioDaRegra(influenciador),
        porcentagemComissao: porcentagemComissaoValida(influenciador.porcentagemComissao),
        linkDescontoMensal: influenciador.linkDescontoMensal || linkMensalPadrao,
        linkDescontoAnual: influenciador.linkDescontoAnual || linkAnualPadrao,
        nomeInfluenciador: influenciador.nome
      };
    }
  }

  return {
    ehInfluenciador: false,
    porcentagemDesconto: config.porcentagemPadrao || 10,
    codigoCupom: config.cupomPadrao || 'TRICO10',
    diasBonusIndicador: config.diasBonusPadrao || 30,
    // Usuário comum (sem regra de parceira): só dias, nunca comissão.
    tipoBeneficio: 'dias',
    porcentagemComissao: undefined,
    linkDescontoMensal: linkMensalPadrao,
    linkDescontoAnual: linkAnualPadrao
  };
}

/**
 * Registra a venda indicada com snapshot de benefício/comissão.
 * Idempotente pelo pedido Kiwify: o documento é historico_indicacoes/{orderId}
 * e webhook repetido (ou renovação do mesmo pedido) não duplica comissão.
 * Retorna o item e se ele foi criado agora (false = já existia).
 */
export async function registrarConversaoIndicacaoServer(
  item: Omit<ItemHistoricoIndicacao, 'id' | 'data' | 'status' | 'comissaoCentavos' | 'comissaoStatus'>
): Promise<{ item: ItemHistoricoIndicacao; criado: boolean }> {
  const tipoBeneficio = item.tipoBeneficio ?? 'dias';
  const porcentagemComissao = porcentagemComissaoValida(item.porcentagemComissao);
  const comissaoCentavos = calcularComissaoCentavos({
    planoId: item.planoId,
    valorCentavos: item.valorCentavos,
    tipoBeneficio,
    porcentagemComissao
  });
  const orderId = (item.kiwifyOrderId || '').trim();
  const novoItem: ItemHistoricoIndicacao = {
    ...item,
    id: orderId || `ind_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    data: new Date().toISOString(),
    status: 'aprovado',
    tipoBeneficio,
    porcentagemComissao,
    comissaoCentavos,
    comissaoStatus: comissaoCentavos > 0 ? 'pendente' : 'sem_comissao',
    diasConcedidos: ganhaDias(tipoBeneficio) ? item.diasConcedidos : 0
  };

  if (orderId) {
    const existente = await lerDocumentoRest(`historico_indicacoes/${encodeURIComponent(orderId)}`)
      .catch(() => null);
    if (existente) {
      return { item: { id: orderId, ...(existente as any) }, criado: false };
    }
  }

  // Durável primeiro (REST validado pelas regras); memória/arquivo é cache.
  await gravarDocumentoRest(
    `historico_indicacoes/${encodeURIComponent(novoItem.id)}`,
    { ...novoItem },
    Boolean(orderId)
  );
  storeEmMemoria.historico = [
    novoItem,
    ...storeEmMemoria.historico.filter(h => h.id !== novoItem.id)
  ];
  salvarArquivoDisco(storeEmMemoria);
  return { item: novoItem, criado: true };
}

export async function buscarHistoricoIndicacaoServer(
  orderId: string
): Promise<ItemHistoricoIndicacao | null> {
  const limpo = (orderId || '').trim();
  if (!limpo) return null;
  const dados = await lerDocumentoRest(`historico_indicacoes/${encodeURIComponent(limpo)}`)
    .catch(() => null);
  return dados ? ({ id: limpo, ...(dados as any) } as ItemHistoricoIndicacao) : null;
}

/**
 * Reembolso/chargeback: zera a comissão da venda daquele pedido.
 * Sem documento (venda anterior a este registro) não faz nada.
 */
export async function marcarReembolsoIndicacaoServer(orderId: string): Promise<boolean> {
  const limpo = (orderId || '').trim();
  if (!limpo) return false;
  const existente = await lerDocumentoRest(`historico_indicacoes/${encodeURIComponent(limpo)}`)
    .catch(() => null);
  if (!existente) return false;
  if (existente.status === 'reembolsado') return true;
  const agora = new Date().toISOString();
  await gravarDocumentoRest(`historico_indicacoes/${encodeURIComponent(limpo)}`, {
    status: 'reembolsado',
    comissaoCentavos: 0,
    comissaoStatus: 'sem_comissao',
    comissaoPagaEm: null,
    updatedAt: agora
  });
  const emMemoria = storeEmMemoria.historico.find(h => h.id === limpo);
  if (emMemoria) {
    emMemoria.status = 'reembolsado';
    emMemoria.comissaoCentavos = 0;
    emMemoria.comissaoStatus = 'sem_comissao';
    emMemoria.updatedAt = agora;
    salvarArquivoDisco(storeEmMemoria);
  }
  return true;
}

export async function listarHistoricoIndicacoesServer(filtroEmail?: string): Promise<ItemHistoricoIndicacao[]> {
  // Sincronizar histórico do Firestore se possível
  try {
    if (getAdminApps().length > 0) {
      const db = dbAdminNomeado();
      let query: any = db.collection('historico_indicacoes').orderBy('data', 'desc').limit(100);
      if (filtroEmail) {
        query = db.collection('historico_indicacoes')
          .where('indicadorEmail', '==', filtroEmail.toLowerCase().trim())
          .orderBy('data', 'desc')
          .limit(100);
      }
      const snapshot = await query.get();
      if (!snapshot.empty) {
        const itens: ItemHistoricoIndicacao[] = [];
        snapshot.forEach((doc: any) => itens.push(doc.data() as ItemHistoricoIndicacao));
        if (itens.length > 0) {
          if (!filtroEmail) {
            storeEmMemoria.historico = itens;
          }
          return itens;
        }
      }
    }
  } catch (e) {
    console.warn('Aviso: busca no Firestore para histórico de indicações utilizou cache local:', e);
  }

  if (filtroEmail) {
    const limpo = filtroEmail.toLowerCase().trim();
    return storeEmMemoria.historico.filter(h => h.indicadorEmail.toLowerCase().trim() === limpo);
  }

  return storeEmMemoria.historico;
}

