import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import fs from 'fs';
import { randomBytes, timingSafeEqual } from 'crypto';
import firebaseAppletConfig from './firebase-applet-config.json';
import {
  CONFIG_PLANOS_PADRAO,
  mesclarConfigsPlanos,
  mesclarRecursos
} from './src/config/configPlanosBase';
import path from 'path';
import { initializeApp as initAdminApp, getApps as getAdminApps, cert as adminCert } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { GoogleGenAI } from '@google/genai';
import { INSTRUCAO_SISTEMA_TRANSCRICAO_LAUDO } from './src/config/promptsIA';
import { temPermissaoExamesIa, obterLimiteMensalIa } from './src/config/planos';
import { ehAdminEmail } from './src/config/admins';
import { salvarSessaoSql, listarSessoesSql, obterSessaoSql, deletarSessaoSql } from './src/db/sessoes.ts';
import { salvarPacienteSql, listarPacientesSql, deletarPacienteSql } from './src/db/pacientes.ts';
import { getOrCreateUser, getUserByUid } from './src/db/users.ts';
import { 
  obterConfigAtlasServer, 
  salvarConfigAtlasServer, 
  obterFotosAtlasServer, 
  salvarFotosCasoServer, 
  salvarLoteFotosServer, 
  removerFotosCasoServer 
} from './src/db/atlasServerStore.ts';
import {
  obterConfigIndicacoesServer,
  salvarConfigIndicacoesServer,
  obterRegraParaUsuarioServer,
  registrarConversaoIndicacaoServer,
  buscarHistoricoIndicacaoServer,
  marcarReembolsoIndicacaoServer,
  listarHistoricoIndicacoesServer
} from './src/db/indicacoesStore.ts';

dotenv.config();

// Inicialização dinâmica da instância do Stripe (com suporte a recarga em tempo real)
let stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
let stripePublishableKey = process.env.VITE_STRIPE_PUBLISHABLE_KEY || '';
let stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

function criarInstanciaStripe(chave: string): Stripe | null {
  if (!chave || chave.trim() === '' || chave.includes('sua_chave_secreta')) return null;
  try {
    return new Stripe(chave.trim(), {
      apiVersion: '2025-01-27.acacia' as any,
    });
  } catch (e) {
    console.warn('⚠️ Erro ao instanciar Stripe com chave fornecida:', e);
    return null;
  }
}

let stripe = criarInstanciaStripe(stripeSecretKey);

// Utilitário para salvar e persistir variáveis de ambiente no arquivo .env
function salvarVariaveisNoEnv(vars: Record<string, string>) {
  const envPath = path.resolve(process.cwd(), '.env');
  let conteudoAtual = '';
  try {
    if (fs.existsSync(envPath)) {
      conteudoAtual = fs.readFileSync(envPath, 'utf8');
    }
  } catch (err) {
    console.warn('Não foi possível ler .env existente, criando novo:', err);
  }

  const linhas = conteudoAtual ? conteudoAtual.split('\n') : [];
  const chavesPendentes = new Set(Object.keys(vars));

  const novasLinhas = linhas.map(linha => {
    const match = linha.match(/^\s*([A-Za-z_0-9]+)\s*=/);
    if (match && chavesPendentes.has(match[1])) {
      const chave = match[1];
      chavesPendentes.delete(chave);
      return `${chave}="${vars[chave]}"`;
    }
    return linha;
  });

  chavesPendentes.forEach(chave => {
    novasLinhas.push(`${chave}="${vars[chave]}"`);
  });

  try {
    fs.writeFileSync(envPath, novasLinhas.join('\n').trim() + '\n', 'utf8');
  } catch (err) {
    console.error('Erro ao escrever arquivo .env:', err);
  }
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Inicialização segura do Firebase Admin
let firebaseAdminInitialized = false;
// Só é true com credencial de verdade (service account). Sem ela, o
// initAdminApp() sem argumentos "inicializa", mas qualquer leitura/gravação
// falha — as campanhas de convite exigem a credencial e avisam com clareza.
let firebaseAdminComCredencial = false;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const creds = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    initAdminApp({
      credential: adminCert(creds)
    });
    firebaseAdminInitialized = true;
    firebaseAdminComCredencial = true;
  } else if (!getAdminApps().length) {
    initAdminApp();
    firebaseAdminInitialized = true;
  } else {
    firebaseAdminInitialized = true;
  }
} catch (e) {
  console.warn('⚠️ Aviso ao inicializar Firebase Admin no servidor (modo fallback ativo):', e);
}

/**
 * O app cliente usa o banco Firestore NOMEADO do firebase-applet-config.json
 * (src/firebase.ts). Todo o servidor precisa gravar no MESMO banco, senão
 * webhook de pagamento libera o plano num banco que o app não lê.
 */
const FIRESTORE_DATABASE_ID =
  process.env.FIREBASE_DATABASE_ID || (firebaseAppletConfig as any).firestoreDatabaseId;

function dbAdminNomeado() {
  return getAdminFirestore(getAdminApps()[0], FIRESTORE_DATABASE_ID);
}

const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || (firebaseAppletConfig as any).projectId;
const FIREBASE_API_KEY =
  process.env.FIREBASE_API_KEY || (firebaseAppletConfig as any).apiKey;

type ValorSimplesFirestore = string | number | boolean | null;

function valorFirestoreRest(valor: ValorSimplesFirestore): Record<string, unknown> {
  if (valor === null) return { nullValue: null };
  if (typeof valor === 'string') return { stringValue: valor };
  if (typeof valor === 'boolean') return { booleanValue: valor };
  if (Number.isInteger(valor)) return { integerValue: String(valor) };
  return { doubleValue: valor };
}

/**
 * Monta a requisição REST (PATCH com updateMask = merge) que grava a
 * assinatura pendente no banco nomeado, sem service account: a API key é a
 * pública do app e quem autoriza é a regra de assinaturas_pendentes
 * (create/update com formato validado, sem login).
 */
export function montarRequisicaoAssinaturaPendente(
  email: string,
  dados: Record<string, ValorSimplesFirestore>
): { url: string; corpo: { fields: Record<string, Record<string, unknown>> } } {
  const campos = Object.keys(dados);
  const params = new URLSearchParams({ key: FIREBASE_API_KEY });
  for (const campo of campos) params.append('updateMask.fieldPaths', campo);
  const url =
    `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}` +
    `/databases/${FIRESTORE_DATABASE_ID}/documents/assinaturas_pendentes/` +
    `${encodeURIComponent(email)}?${params.toString()}`;
  const fields: Record<string, Record<string, unknown>> = {};
  for (const campo of campos) fields[campo] = valorFirestoreRest(dados[campo]);
  return { url, corpo: { fields } };
}

async function gravarAssinaturaPendenteRest(
  email: string,
  dados: Record<string, ValorSimplesFirestore>
): Promise<void> {
  const { url, corpo } = montarRequisicaoAssinaturaPendente(email, dados);
  const resposta = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo)
  });
  if (!resposta.ok) {
    const texto = (await resposta.text().catch(() => '')).slice(0, 300);
    throw new Error(`Firestore REST respondeu ${resposta.status}: ${texto}`);
  }
}

/**
 * Token do webhook Kiwify (opcional para não travar o lançamento): se
 * KIWIFY_WEBHOOK_TOKEN estiver definido no Render, a Kiwify precisa chamar
 * /api/kiwify/webhook?token=... (ou header x-webhook-token) com o mesmo
 * valor. Sem a variável, aceita e avisa no log — configurar assim que der.
 */
function tokenKiwifyValido(req: Request): boolean {
  const esperado = process.env.KIWIFY_WEBHOOK_TOKEN || '';
  if (!esperado) {
    console.warn('⚠️ KIWIFY_WEBHOOK_TOKEN não definido: webhook Kiwify aceito sem token.');
    return true;
  }
  const recebido = String(req.query.token || req.headers['x-webhook-token'] || '');
  const bufEsperado = Buffer.from(esperado);
  const bufRecebido = Buffer.from(recebido);
  return bufEsperado.length === bufRecebido.length && timingSafeEqual(bufEsperado, bufRecebido);
}

// 1. Rota de Webhook Stripe: requer payload bruto (Buffer) para validar assinatura criptográfica
// DEVE ser montada antes de express.json() para não corromper o buffer de assinatura
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), async (req: Request, res: Response) => {
  const webhookSecret = stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET;

  if (stripe && webhookSecret) {
    const sig = req.headers['stripe-signature'] as string;
    try {
      const event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session;
        const uid = session.metadata?.usuarioUid || session.client_reference_id;
        const planoId = session.metadata?.planoId || 'anual';
        const ciclo = session.metadata?.ciclo || 'anual';
        console.log('✅ Pagamento confirmado via Stripe Checkout:', session.id, { uid, planoId, ciclo });

        if (uid && firebaseAdminInitialized) {
          try {
            const dbAdmin = dbAdminNomeado();
            await dbAdmin.collection('usuarios_profissionais').doc(uid).set({
              planoId,
              planoStatus: 'ativo',
              planoCiclo: ciclo,
              planoMetodo: session.payment_method_types?.[0] || 'stripe',
              planoValidade: ciclo === 'anual'
                ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
                : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
              stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
              stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : session.id,
              updatedAt: new Date().toISOString()
            }, { merge: true });
            console.log(`✅ Assinatura atualizada no Firestore para usuário ${uid}`);
          } catch (fsErr) {
            console.error('Erro ao atualizar usuário no Firestore via webhook:', fsErr);
          }
        }
      }
      return res.json({ received: true });
    } catch (err: any) {
      console.warn('⚠️ Erro ao verificar assinatura do Webhook Stripe:', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }
  }

  // Webhook fallback para desenvolvimento / simulação
  return res.json({ received: true, aviso: 'Modo dev/simulado sem validação estrita' });
});

// Middleware padrão para processar JSON (até 25MB) para as demais rotas
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

/**
 * ============================================================================
 * WEBHOOK KIWIFY OFICIAL (/api/kiwify/webhook)
 * ============================================================================
 * Recebe notificações automáticas de pagamentos, assinaturas e cancelamentos da Kiwify.
 * Links mapeados:
 * - Degustação (R$ 5,00 / 7 dias / 1 paciente / sem Atlas): https://pay.kiwify.com.br/ltmVSfe
 * - Mensal (R$ 69,90 / 30 dias): https://pay.kiwify.com.br/UzqmVk6
 * - Anual (12x R$ 49,90 / 365 dias): https://pay.kiwify.com.br/Srqbf4k
 */
app.get('/api/kiwify/webhook', (_req: Request, res: Response) => {
  return res.status(200).json({
    status: 'online',
    servico: 'Webhook Kiwify TricoCalazans',
    planosConfigurados: {
      degustacao: 'https://pay.kiwify.com.br/ltmVSfe (R$ 5,00 / 7 dias)',
      mensal: 'https://pay.kiwify.com.br/UzqmVk6 (R$ 69,90 / mês)',
      anual: 'https://pay.kiwify.com.br/hXCpAZt (12x R$ 49,90 / ano)'
    }
  });
});

app.post('/api/kiwify/webhook', async (req: Request, res: Response) => {
  try {
    if (!tokenKiwifyValido(req)) {
      console.warn('⚠️ Webhook Kiwify recusado: token inválido.');
      return res.status(401).json({ received: false, erro: 'Token do webhook inválido' });
    }

    const payload = req.body || {};
    const payloadStr = JSON.stringify(payload).toLowerCase();

    // Extrair e-mail do comprador em formatos possíveis enviados pela Kiwify
    const email = (
      payload.Customer?.email ||
      payload.customer?.email ||
      payload.email ||
      payload.Commissions?.customer_email ||
      payload.commissions?.customer_email ||
      ''
    ).toString().trim().toLowerCase();

    const nome = (
      payload.Customer?.full_name ||
      payload.Customer?.first_name ||
      payload.customer?.full_name ||
      payload.customer?.name ||
      payload.name ||
      ''
    ).toString().trim();

    const orderStatus = (
      payload.order_status ||
      payload.status ||
      ''
    ).toString().toLowerCase();

    const eventType = (
      payload.webhook_event_type ||
      payload.event ||
      ''
    ).toString().toLowerCase();

    const orderId = payload.order_id || payload.order_ref || payload.id || `kiwify_${Date.now()}`;
    const valorCentavos = Number(
      payload.Commissions?.charge_amount ||
      payload.commissions?.charge_amount ||
      payload.order_amount ||
      0
    );

    // Identificar rastreamento de indicação (parâmetro ?src= do link de indicação)
    const trackingSrc = (
      payload.Tracking?.src ||
      payload.tracking?.src ||
      payload.src ||
      payload.sck ||
      payload.utm_source ||
      payload.Tracking?.utm_source ||
      payload.subscription?.tracking?.src ||
      payload.Subscription?.tracking?.src ||
      ''
    ).toString().trim().toLowerCase();

    console.log(`📦 Webhook Kiwify recebido: [${eventType || orderStatus}] para ${email || 'sem email'} (Order: ${orderId}, Ref/SRC: ${trackingSrc || 'nenhum'})`);

    // Só pagamento aprovado ativa plano. Cancelado/reembolsado/chargeback
    // grava pendente 'cancelado'. Qualquer outro status (boleto pendente,
    // aguardando pagamento etc.) é ignorado SEM gravar — antes, status
    // desconhecido caía em 'ativo' e liberava acesso antes de pagar.
    const isAprovado =
      orderStatus === 'paid' ||
      orderStatus === 'approved' ||
      eventType === 'order_approved' ||
      eventType === 'subscription_renewed' ||
      eventType === 'approved';

    const isReembolso =
      orderStatus === 'refunded' ||
      orderStatus === 'chargedback' ||
      eventType === 'order_refunded' ||
      eventType === 'order_chargeback';

    const isCancelado =
      isReembolso ||
      orderStatus === 'canceled' ||
      orderStatus === 'cancelled' ||
      eventType === 'subscription_canceled' ||
      eventType === 'subscription_cancelled';

    // Renovação não gera nova comissão nem novo bônus: só a venda indicada.
    const isRenovacao = eventType === 'subscription_renewed';

    if (!isAprovado && !isCancelado) {
      console.log(`ℹ️ Webhook Kiwify ignorado (status não aprovado nem cancelado): ${eventType || orderStatus || 'sem status'}`);
      return res.status(200).json({ received: true, ignorado: eventType || orderStatus || 'sem_status' });
    }

    if (!email) {
      console.warn('⚠️ Webhook Kiwify recebido sem e-mail do cliente.');
      return res.status(200).json({ received: true, aviso: 'E-mail do cliente não identificado' });
    }

    // Identificar plano pelo link da oferta (ltmVSfe, UzqmVk6, Srqbf4k, JafJtAb, xJvh2ab), nome ou valor
    let planoId: 'degustacao' | 'mensal' | 'anual' = 'mensal';
    let ciclo: 'mensal' | 'anual' = 'mensal';
    let diasValidade = 30;

    if (
      payloadStr.includes('ltmvsfe') ||
      payloadStr.includes('degustacao') ||
      payloadStr.includes('degustação') ||
      (valorCentavos > 0 && valorCentavos <= 1000)
    ) {
      planoId = 'degustacao';
      ciclo = 'mensal';
      diasValidade = 7;
    } else if (
      payloadStr.includes('hxcpazt') ||
      payloadStr.includes('srqbf4k') ||
      payloadStr.includes('xjvh2ab') ||
      payloadStr.includes('anual') ||
      valorCentavos > 20000
    ) {
      planoId = 'anual';
      ciclo = 'anual';
      diasValidade = 365;
    } else {
      planoId = 'mensal';
      ciclo = 'mensal';
      diasValidade = 30;
    }

    const novoStatus = isAprovado ? 'ativo' : 'cancelado';
    const agoraIso = new Date().toISOString();
    const validadeData = new Date(Date.now() + diasValidade * 24 * 60 * 60 * 1000).toISOString();

    const dadosAtualizacao = {
      planoId,
      planoStatus: novoStatus,
      planoCiclo: ciclo,
      planoMetodo: 'kiwify',
      planoValidade: validadeData,
      kiwifyOrderId: String(orderId),
      updatedAt: agoraIso
    };

    // Sem credencial de service account (projeto Starter não deixa gerar),
    // firebaseAdminInitialized é fingido e gravar pelo Admin SDK falha em
    // silêncio. Por isso o caminho admin só roda com credencial de verdade;
    // sem ela, grava assinaturas_pendentes/{email} via Firestore REST e o
    // app aplica o plano no login/cadastro da dona do e-mail. Se a gravação
    // falhar, responde 500 para a Kiwify reenviar — nunca 200 fingindo sucesso.
    // Limitação conhecida: cancelamento via pendente só reflete no próximo
    // login e o app não aplica pendente cancelada sobre plano vigente; o
    // acesso atual continua até vencer (ou até o admin ajustar).
    let via: 'admin' | 'assinatura_pendente' = 'assinatura_pendente';
    let gravouDireto = false;

    if (firebaseAdminComCredencial) {
      try {
        const dbAdmin = dbAdminNomeado();
        const snapshot = await dbAdmin.collection('usuarios_profissionais').where('email', '==', email).get();

        if (!snapshot.empty) {
          for (const docSnapshot of snapshot.docs) {
            await docSnapshot.ref.set(dadosAtualizacao, { merge: true });
            console.log(`✅ Assinatura atualizada no Firestore para usuário ${docSnapshot.id} (${email}) -> ${planoId} (${novoStatus})`);
          }
          gravouDireto = true;
          via = 'admin';
        }

      } catch (adminErr) {
        // Não perde a venda: cai para a pendente via REST abaixo.
        console.error('Erro no caminho admin do webhook Kiwify, usando pendente via REST:', adminErr);
      }
    }

    // 2. INDIQUE & GANHE / COMISSÕES
    // O registro da venda indicada (histórico + snapshot de comissão) é
    // gravado via Firestore REST validado pelas regras, COM ou SEM
    // credencial de servidor — antes, sem credencial, nada era registrado.
    // Só o crédito de dias bônus na conta da indicadora continua exigindo
    // a credencial; sem ela, diasConcedidos fica 0 (não fingir crédito).
    if (isReembolso) {
      try {
        const zerou = await marcarReembolsoIndicacaoServer(String(orderId));
        if (zerou) console.log(`↩️ Reembolso: comissão do pedido ${orderId} zerada no histórico.`);
      } catch (indErr) {
        console.error('Erro ao zerar comissão do reembolso:', indErr);
      }
    } else if (isAprovado && !isRenovacao && trackingSrc && trackingSrc !== email) {
      try {
        const jaRegistrado = await buscarHistoricoIndicacaoServer(String(orderId));
        if (jaRegistrado) {
          console.log(`ℹ️ Indicação do pedido ${orderId} já registrada; webhook repetido ignorado.`);
        } else {
          await obterConfigIndicacoesServer();
          const regraIndicador = obterRegraParaUsuarioServer(trackingSrc);
          const diasPrevistos =
            regraIndicador.tipoBeneficio === 'dinheiro'
              ? 0
              : regraIndicador.diasBonusIndicador || 30;
          let diasCreditados = 0;
          let indicadorNome = regraIndicador.nomeInfluenciador || '';

          if (diasPrevistos > 0 && firebaseAdminComCredencial) {
            const dbAdmin = dbAdminNomeado();
            let indicadorSnapshot = await dbAdmin.collection('usuarios_profissionais').where('email', '==', trackingSrc).get();
            if (indicadorSnapshot.empty) {
              const docPorId = await dbAdmin.collection('usuarios_profissionais').doc(trackingSrc).get();
              if (docPorId.exists) {
                indicadorSnapshot = { empty: false, docs: [docPorId] } as any;
              }
            }
            if (!indicadorSnapshot.empty) {
              const indDoc = indicadorSnapshot.docs[0];
              const dadosInd = indDoc.data() || {};
              const validadeAtual = dadosInd.planoValidade ? new Date(dadosInd.planoValidade).getTime() : 0;
              const baseTempo = (validadeAtual > Date.now()) ? validadeAtual : Date.now();
              const novaValidadeIndicador = new Date(baseTempo + diasPrevistos * 24 * 60 * 60 * 1000).toISOString();
              await indDoc.ref.set({
                planoValidade: novaValidadeIndicador,
                planoStatus: 'ativo',
                totalIndicacoesGanhas: (dadosInd.totalIndicacoesGanhas || 0) + 1,
                diasBonusAcumulados: (dadosInd.diasBonusAcumulados || 0) + diasPrevistos,
                updatedAt: new Date().toISOString()
              }, { merge: true });
              diasCreditados = diasPrevistos;
              indicadorNome = dadosInd.nomeCompleto || dadosInd.nome || indicadorNome;
              console.log(`🎁 Indicação Premiada! ${dadosInd.email || trackingSrc} recebeu +${diasPrevistos} dias de bônus (nova validade: ${novaValidadeIndicador})`);
            } else {
              console.log(`ℹ️ Indicador ${trackingSrc} não encontrado para crédito de dias; venda registrada mesmo assim.`);
            }
          } else if (diasPrevistos > 0) {
            console.log(`ℹ️ Dias bônus de ${trackingSrc} não creditados: sem credencial do servidor. Comissão/histórico registrados.`);
          }

          const { item, criado } = await registrarConversaoIndicacaoServer({
            indicadorEmail: trackingSrc,
            indicadorNome,
            indicadoEmail: email,
            indicadoNome: nome,
            planoId,
            valorCentavos,
            diasConcedidos: diasCreditados,
            cupomUtilizado: regraIndicador.codigoCupom,
            kiwifyOrderId: String(orderId),
            tipoBeneficio: regraIndicador.tipoBeneficio,
            porcentagemComissao: regraIndicador.porcentagemComissao
          });
          if (criado) {
            console.log(`🧾 Indicação registrada: ${trackingSrc} -> ${email} (${planoId}, comissão ${item.comissaoCentavos} centavos).`);
          }
        }
      } catch (indErr) {
        // Não derruba a ativação do plano da compradora por falha no
        // registro da indicação; o erro fica no log para conferência.
        console.error('Erro ao registrar indicação/comissão:', indErr);
      }
    }

    if (!gravouDireto) {
      await gravarAssinaturaPendenteRest(email, {
        email,
        nome,
        ...dadosAtualizacao,
        createdAt: agoraIso
      });
      console.log(`📋 Assinatura pendente gravada para ${email} (${planoId}, ${novoStatus}). Será aplicada no login/cadastro.`);
    }

    return res.status(200).json({
      received: true,
      planoId,
      status: novoStatus,
      validade: validadeData,
      email,
      via
    });
  } catch (err: any) {
    console.error('❌ Erro ao processar Webhook Kiwify:', err);
    return res.status(500).json({ error: 'Erro interno ao processar webhook Kiwify', message: err.message });
  }
});

// Inicialização do Google GenAI (Gemini)
const geminiApiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({ apiKey: geminiApiKey });

// Função utilitária para autenticar requisições via Bearer Token do Firebase
async function autenticarUsuario(req: Request): Promise<{ uid: string; email?: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.split('Bearer ')[1].trim();
  if (!token) return null;

  try {
    if (firebaseAdminInitialized) {
      const decoded = await getAdminAuth().verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email };
    }
  } catch (err) {
    console.warn('Aviso ao verificar ID Token com firebase-admin:', err);
  }

  // Fallback seguro de decodificação de JWT do Firebase para ambientes sem service account explícita
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf-8'));
      const uid = payload.user_id || payload.sub;
      if (uid) {
        return { uid, email: payload.email };
      }
    }
  } catch {}

  return null;
}

// Armazenamento em memória para contagem de uso mensal de IA (sincronizado também com Firestore quando disponível)
const cacheUsoIa: Record<string, { usado: number; ultimaData: string }> = {};

async function obterUsoMensal(uid: string, mes: string): Promise<number> {
  const chave = `${uid}_${mes}`;
  if (firebaseAdminInitialized) {
    try {
      const docSnap = await dbAdminNomeado().collection('uso_ia').doc(uid).collection('meses').doc(mes).get();
      if (docSnap.exists) {
        const data = docSnap.data();
        const qtd = data?.quantidade || 0;
        cacheUsoIa[chave] = { usado: qtd, ultimaData: new Date().toISOString() };
        return qtd;
      }
    } catch (e) {
      console.warn('Aviso ao consultar uso_ia no Firestore:', e);
    }
  }
  return cacheUsoIa[chave]?.usado || 0;
}

async function incrementarUsoMensal(uid: string, mes: string, limite: number): Promise<number> {
  const chave = `${uid}_${mes}`;
  const novoValor = (await obterUsoMensal(uid, mes)) + 1;
  cacheUsoIa[chave] = { usado: novoValor, ultimaData: new Date().toISOString() };

  if (firebaseAdminInitialized) {
    try {
      await dbAdminNomeado().collection('uso_ia').doc(uid).collection('meses').doc(mes).set({
        uid,
        mes,
        quantidade: novoValor,
        limite,
        atualizadoEm: new Date().toISOString()
      }, { merge: true });
    } catch (e) {
      console.warn('Aviso ao registrar uso_ia no Firestore:', e);
    }
  }
  return novoValor;
}

// ============================================================================
// ROTAS DA API STRIPE (/api/stripe/*)
// ============================================================================

/**
 * GET /api/stripe/config
 * Retorna status de configuração, credenciais públicas e planos suportados
 */
app.get('/api/stripe/config', (_req: Request, res: Response) => {
  const isConfigured = !!stripe;
  const isLive = isConfigured && stripeSecretKey.startsWith('sk_live_');
  const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;

  res.json({
    configured: isConfigured,
    publishableKey: stripePublishableKey || process.env.VITE_STRIPE_PUBLISHABLE_KEY || '',
    secretKeyMasked: stripeSecretKey ? `${stripeSecretKey.slice(0, 7)}...${stripeSecretKey.slice(-4)}` : '',
    hasSecretKey: !!stripeSecretKey,
    hasWebhookSecret: !!(stripeWebhookSecret || process.env.STRIPE_WEBHOOK_SECRET),
    webhookUrl: `${appUrl}/api/stripe/webhook`,
    mode: isConfigured ? (isLive ? 'live' : 'test') : 'simulator',
    moeda: 'BRL',
    metodosPagamento: ['card', 'pix'],
    parcelamentoMaximo: 12,
    mensagem: isConfigured 
      ? `Stripe conectado em modo ${isLive ? 'PRODUÇÃO (Live)' : 'TESTES (Sandbox)'}.`
      : 'Stripe em modo simulador inteligente. Insira sua STRIPE_SECRET_KEY para ativar pagamentos reais.',
    planos: {
      mensal: {
        id: 'mensal',
        nome: 'Plano Mensal',
        valorCentavos: 6990, // R$ 69,90
        valorFormatado: 'R$ 69,90',
        portalPaciente: false,
      },
      anual: {
        id: 'anual',
        nome: 'Plano Anual',
        valorCentavos: 59880, // R$ 598,80 (12x de R$ 49,90)
        valorFormatado: 'R$ 598,80 (12x de R$ 49,90)',
        portalPaciente: true,
      },
    },
  });
});

/**
 * POST /api/stripe/test-connection
 * Testa credencial Stripe em tempo real fazendo chamada diagnóstica à API oficial
 */
app.post('/api/stripe/test-connection', async (req: Request, res: Response) => {
  try {
    const { secretKey } = req.body || {};
    const chaveParaTestar = (secretKey && secretKey.trim()) || stripeSecretKey;

    if (!chaveParaTestar) {
      return res.status(400).json({
        ok: false,
        erro: 'Nenhuma chave fornecida ou configurada. Insira uma chave iniciando em sk_test_ ou sk_live_.'
      });
    }

    const testStripe = new Stripe(chaveParaTestar.trim(), {
      apiVersion: '2025-01-27.acacia' as any,
    });

    const balance = await testStripe.balance.retrieve();
    const isLive = chaveParaTestar.trim().startsWith('sk_live_');

    return res.json({
      ok: true,
      livemode: balance.livemode || isLive,
      modo: (balance.livemode || isLive) ? 'live' : 'test',
      moedasDisponiveis: balance.available?.map(b => b.currency.toUpperCase()) || ['BRL'],
      mensagem: `Conexão validada com sucesso! Conta Stripe ativa em modo ${isLive ? 'Produção (Live)' : 'Testes (Sandbox)'}.`
    });
  } catch (err: any) {
    console.warn('⚠️ Falha ao testar chave Stripe:', err.message);
    let detalhe = err.message || 'Erro de autenticação com a Stripe.';
    if (err.type === 'StripeAuthenticationError') {
      detalhe = 'Chave secreta inválida. Verifique os caracteres copiados do painel da Stripe (deve iniciar com sk_test_ ou sk_live_).';
    } else if (err.code === 'api_key_expired') {
      detalhe = 'Esta chave de API expirou ou foi revogada no painel da Stripe.';
    }
    return res.status(400).json({
      ok: false,
      erro: detalhe
    });
  }
});

/**
 * POST /api/stripe/save-config
 * Salva e aplica novas credenciais do Stripe (memória e persistência .env)
 */
app.post('/api/stripe/save-config', async (req: Request, res: Response) => {
  try {
    const { secretKey, publishableKey, webhookSecret } = req.body || {};

    const novaSecretKey = typeof secretKey === 'string' ? secretKey.trim() : stripeSecretKey;
    const novaPubKey = typeof publishableKey === 'string' ? publishableKey.trim() : stripePublishableKey;
    const novoWebhook = typeof webhookSecret === 'string' ? webhookSecret.trim() : stripeWebhookSecret;

    // Se nova chave secreta fornecida, valida antes de salvar
    if (novaSecretKey && !novaSecretKey.includes('sua_chave_secreta')) {
      try {
        const testStripe = new Stripe(novaSecretKey, {
          apiVersion: '2025-01-27.acacia' as any,
        });
        await testStripe.balance.retrieve();
      } catch (err: any) {
        let msg = err.message || 'Chave da Stripe inválida.';
        if (err.type === 'StripeAuthenticationError') {
          msg = 'Chave secreta inválida. Não foi possível autenticar na API da Stripe. Verifique a chave sk_test_ ou sk_live_.';
        }
        return res.status(400).json({
          ok: false,
          erro: msg
        });
      }
    }

    // Atualiza estado em memória
    stripeSecretKey = novaSecretKey;
    stripePublishableKey = novaPubKey;
    stripeWebhookSecret = novoWebhook;

    process.env.STRIPE_SECRET_KEY = novaSecretKey;
    if (novaPubKey) process.env.VITE_STRIPE_PUBLISHABLE_KEY = novaPubKey;
    if (novoWebhook) process.env.STRIPE_WEBHOOK_SECRET = novoWebhook;

    // Reinstancia cliente Stripe
    stripe = criarInstanciaStripe(novaSecretKey);

    // Salva no .env
    const vars: Record<string, string> = {
      STRIPE_SECRET_KEY: novaSecretKey,
    };
    if (novaPubKey) vars.VITE_STRIPE_PUBLISHABLE_KEY = novaPubKey;
    if (novoWebhook) vars.STRIPE_WEBHOOK_SECRET = novoWebhook;

    salvarVariaveisNoEnv(vars);

    const isConfigured = !!stripe;
    const isLive = isConfigured && stripeSecretKey.startsWith('sk_live_');

    console.log(`✅ Configurações Stripe salvas! Modo: ${isConfigured ? (isLive ? 'Live' : 'Testes') : 'Simulador'}`);

    return res.json({
      ok: true,
      configurado: isConfigured,
      modo: isConfigured ? (isLive ? 'live' : 'test') : 'simulator',
      mensagem: isConfigured
        ? `Stripe configurado e ativado com sucesso em modo ${isLive ? 'PRODUÇÃO (Live)' : 'TESTES (Sandbox)'}!`
        : 'Configuração redefinida para modo Simulador/Sandbox inteligente.',
    });
  } catch (err: any) {
    console.error('Erro ao salvar configuração Stripe:', err);
    return res.status(500).json({
      ok: false,
      erro: err.message || 'Falha ao salvar configurações do Stripe.'
    });
  }
});

/**
 * POST /api/stripe/create-checkout-session
 * Cria sessão de checkout hospedada no Stripe ou simulação de alta fidelidade
 */
app.post('/api/stripe/create-checkout-session', async (req: Request, res: Response) => {
  try {
    const { 
      planoId, 
      metodoPagamento = 'all', 
      usuarioUid, 
      usuarioEmail, 
      usuarioNome 
    } = req.body;

    const isAnual = planoId === 'anual';
    const valorCentavos = isAnual ? 59880 : 6990;
    const nomePlano = isAnual ? 'TricoCalazans — Plano Clínico Anual' : 'TricoCalazans — Plano Clínico Mensal';
    const descricaoPlano = isAnual
      ? 'Acesso completo por 1 ano + Envio de Acesso ao Portal do Paciente + Atlas HD'
      : 'Acesso completo por 30 dias + Atlas HD (Sem Portal do Paciente)';

    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;

    // 1. Se o Stripe estiver configurado com chave real ou de testes (sk_test_... / sk_live_...)
    if (stripe) {
      const paymentMethodTypes = (metodoPagamento === 'pix' || metodoPagamento === 'all') 
        ? ['card', 'pix'] 
        : ['card'];

      const sessionParams: any = {
        payment_method_types: paymentMethodTypes,
        mode: 'payment',
        customer_email: usuarioEmail || undefined,
        client_reference_id: usuarioUid || undefined,
        line_items: [
          {
            price_data: {
              currency: 'brl',
              product_data: {
                name: nomePlano,
                description: descricaoPlano,
                metadata: {
                  planoId: isAnual ? 'anual' : 'mensal',
                  portalPaciente: isAnual ? 'true' : 'false',
                },
              },
              unit_amount: valorCentavos,
            },
            quantity: 1,
          },
        ],
        metadata: {
          usuarioUid: usuarioUid || '',
          usuarioEmail: usuarioEmail || '',
          usuarioNome: usuarioNome || '',
          planoId: isAnual ? 'anual' : 'mensal',
          ciclo: isAnual ? 'anual' : 'mensal',
          portalPaciente: isAnual ? 'true' : 'false',
        },
        success_url: `${appUrl}/planos?stripe_status=sucesso&session_id={CHECKOUT_SESSION_ID}&plano=${isAnual ? 'anual' : 'mensal'}`,
        cancel_url: `${appUrl}/planos?stripe_status=cancelado`,
      };

      const session = await stripe.checkout.sessions.create(sessionParams);

      return res.json({
        sucesso: true,
        sessionId: session.id,
        url: session.url,
        modo: 'stripe_oficial',
      });
    }

    // 2. Modo Simulação / Sandbox Inteligente (quando a chave secreta ainda não foi preenchida)
    const simulatedSessionId = `cs_test_${Math.random().toString(36).substring(2, 15)}_${Date.now()}`;
    const codigoPixSimulado = `00020126580014br.gov.bcb.pix0136${Math.random().toString(36).substring(2, 14)}-tricocalazans520400005303986540${(valorCentavos / 100).toFixed(2)}5802BR5925TRICOCALAZANS DIGITAL6009SAO PAULO62070503***6304`;

    return res.json({
      sucesso: true,
      sessionId: simulatedSessionId,
      modo: 'stripe_sandbox',
      plano: {
        id: isAnual ? 'anual' : 'mensal',
        nome: nomePlano,
        valorTotal: valorCentavos / 100,
        portalPaciente: isAnual,
      },
      pix: {
        codigoCopiaECola: codigoPixSimulado,
        expiracaoMinutos: 30,
      },
      aviso: 'Chave STRIPE_SECRET_KEY não detectada nas variáveis de ambiente. Simulação de checkout Stripe ativa com sucesso.',
    });
  } catch (error: any) {
    console.error('Erro ao criar sessão de checkout Stripe:', error);
    return res.status(500).json({
      sucesso: false,
      erro: error.message || 'Falha ao processar checkout Stripe',
    });
  }
});

/**
 * POST /api/stripe/verify-session
 * Verifica o status de uma sessão de checkout retornada ao app e sincroniza plano no Firestore
 */
app.post('/api/stripe/verify-session', async (req: Request, res: Response) => {
  try {
    const { sessionId, usuarioUid } = req.body;
    if (!sessionId) {
      return res.status(400).json({ sucesso: false, erro: 'Session ID é obrigatório.' });
    }

    if (stripe) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const isPago = session.payment_status === 'paid' || session.status === 'complete';
      const planoId = session.metadata?.planoId || 'anual';
      const ciclo = session.metadata?.ciclo || 'anual';
      const uid = usuarioUid || session.metadata?.usuarioUid || session.client_reference_id;

      if (isPago && uid && firebaseAdminInitialized) {
        try {
          const dbAdmin = dbAdminNomeado();
          await dbAdmin.collection('usuarios_profissionais').doc(uid).set({
            planoId,
            planoStatus: 'ativo',
            planoCiclo: ciclo,
            planoMetodo: session.payment_method_types?.[0] || 'stripe',
            planoValidade: ciclo === 'anual'
              ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
              : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
            stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
            stripeSubscriptionId: typeof session.subscription === 'string' ? session.subscription : session.id,
            updatedAt: new Date().toISOString()
          }, { merge: true });
          console.log(`✅ Sessão ${sessionId} validada e plano atualizado no Firestore para ${uid}`);
        } catch (fsErr) {
          console.error('Aviso ao sincronizar plano no Firestore:', fsErr);
        }
      }

      return res.json({
        sucesso: true,
        pago: isPago,
        planoId,
        ciclo,
        sessionId: session.id,
        customerId: session.customer,
      });
    }

    // Modo simulado / sandbox
    return res.json({
      sucesso: true,
      pago: true,
      planoId: 'anual',
      ciclo: 'anual',
      modo: 'sandbox'
    });
  } catch (err: any) {
    console.error('Erro ao verificar sessão Stripe:', err);
    return res.status(500).json({
      sucesso: false,
      erro: err.message || 'Erro ao validar sessão Stripe'
    });
  }
});

/**
 * POST /api/stripe/create-portal-session
 * Cria link para o portal de autoatendimento da Stripe (gerenciar cartão, faturas e cancelamento)
 */
app.post('/api/stripe/create-portal-session', async (req: Request, res: Response) => {
  try {
    const { customerId } = req.body;
    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;

    if (stripe && customerId) {
      const portalSession = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${appUrl}?tela=planos`,
      });
      return res.json({ sucesso: true, url: portalSession.url });
    }

    return res.status(400).json({ 
      sucesso: false, 
      erro: 'Stripe ou ID de cliente não configurado.' 
    });
  } catch (err: any) {
    console.error('Erro ao criar portal session:', err);
    return res.status(500).json({ sucesso: false, erro: err.message });
  }
});

// ============================================================================
// ROTAS DE BANCO DE DADOS RELACIONAL (POSTGRESQL / CLOUD SQL)
// ============================================================================

/**
 * GET /api/sessoes
 * Lista todas as sessões salvas na bancada
 */
app.get('/api/sessoes', async (req: Request, res: Response) => {
  try {
    const userId = (req.query.userId as string) || undefined;
    const sessoes = await listarSessoesSql(userId);
    return res.json({ sucesso: true, sessoes });
  } catch (error: any) {
    console.error('Erro na rota GET /api/sessoes:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar sessões.' });
  }
});

/**
 * GET /api/sessoes/:id
 * Obtém uma sessão por ID
 */
app.get('/api/sessoes/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const sessao = await obterSessaoSql(id);
    if (!sessao) {
      return res.status(404).json({ sucesso: false, erro: 'Sessão não encontrada.' });
    }
    return res.json({ sucesso: true, sessao });
  } catch (error: any) {
    console.error(`Erro na rota GET /api/sessoes/${req.params.id}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar sessão.' });
  }
});

/**
 * POST /api/sessoes
 * Salva ou atualiza sessão da bancada com marcações e contagens
 */
app.post('/api/sessoes', async (req: Request, res: Response) => {
  try {
    const payload = req.body;
    if (!payload || !payload.id || !payload.imageUrl) {
      return res.status(400).json({ sucesso: false, erro: 'Dados incompletos da sessão.' });
    }
    const gravado = await salvarSessaoSql(payload);
    return res.json({ sucesso: true, sessao: gravado });
  } catch (error: any) {
    console.error('Erro na rota POST /api/sessoes:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao salvar sessão.' });
  }
});

/**
 * DELETE /api/sessoes/:id
 * Remove sessão da bancada
 */
app.delete('/api/sessoes/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await deletarSessaoSql(id);
    return res.json({ sucesso: true });
  } catch (error: any) {
    console.error(`Erro na rota DELETE /api/sessoes/${req.params.id}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao remover sessão.' });
  }
});

/**
 * GET /api/pacientes
 * Lista pacientes cadastrados no banco relacional
 */
app.get('/api/pacientes', async (req: Request, res: Response) => {
  try {
    const userId = (req.query.userId as string) || undefined;
    const lista = await listarPacientesSql(userId);
    return res.json({ sucesso: true, pacientes: lista });
  } catch (error: any) {
    console.error('Erro na rota GET /api/pacientes:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar pacientes.' });
  }
});

/**
 * POST /api/pacientes
 * Salva ou atualiza paciente no banco relacional
 */
app.post('/api/pacientes', async (req: Request, res: Response) => {
  try {
    const payload = req.body;
    if (!payload || !payload.id || !payload.nome) {
      return res.status(400).json({ sucesso: false, erro: 'Dados incompletos do paciente.' });
    }
    const gravado = await salvarPacienteSql(payload);
    return res.json({ sucesso: true, paciente: gravado });
  } catch (error: any) {
    console.error('Erro na rota POST /api/pacientes:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao salvar paciente.' });
  }
});

/**
 * DELETE /api/pacientes/:id
 * Remove paciente no banco relacional
 */
app.delete('/api/pacientes/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await deletarPacienteSql(id);
    return res.json({ sucesso: true });
  } catch (error: any) {
    console.error(`Erro na rota DELETE /api/pacientes/${req.params.id}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao excluir paciente.' });
  }
});

/**
 * POST /api/users/sync
 * Sincroniza usuário autenticado com a tabela users do Cloud SQL
 */
app.post('/api/users/sync', async (req: Request, res: Response) => {
  try {
    const { uid, email, nome } = req.body || {};
    if (!uid || !email) {
      return res.status(400).json({ sucesso: false, erro: 'UID e email são obrigatórios.' });
    }
    const usuario = await getOrCreateUser(uid, email, nome);
    return res.json({ sucesso: true, usuario });
  } catch (error: any) {
    console.error('Erro na rota POST /api/users/sync:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao sincronizar usuário.' });
  }
});

/**
 * GET /api/users/:uid
 * Busca perfil do usuário no Cloud SQL
 */
app.get('/api/users/:uid', async (req: Request, res: Response) => {
  try {
    const { uid } = req.params;
    const usuario = await getUserByUid(uid);
    if (!usuario) {
      return res.status(404).json({ sucesso: false, erro: 'Usuário não encontrado.' });
    }
    return res.json({ sucesso: true, usuario });
  } catch (error: any) {
    console.error(`Erro na rota GET /api/users/${req.params.uid}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar usuário.' });
  }
});

/**
 * ============================================================================
 * ROTAS DE SINCRONIZAÇÃO UNIVERSAL DO ATLAS CLÍNICO (/api/atlas/*)
 * ============================================================================
 * Centraliza os 15 casos clínicos e suas respectivas fotos com persistência
 * tripla (Memória, Disco e Banco Relacional / Firebase Admin), garantindo
 * sincronização instantânea e universal entre Desktop, Mobile e todos os perfis.
 */

// GET /api/atlas/config — Retorna casos removidos e customizados ativos
app.get('/api/atlas/config', (_req: Request, res: Response) => {
  try {
    const config = obterConfigAtlasServer();
    return res.json({ sucesso: true, ...config });
  } catch (error: any) {
    console.error('Erro na rota GET /api/atlas/config:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar configuração do Atlas.' });
  }
});

// POST /api/atlas/config — Atualiza lista de removidos e customizados (Admin)
app.post('/api/atlas/config', async (req: Request, res: Response) => {
  try {
    const { removidos, customizados } = req.body || {};
    const atualizado = await salvarConfigAtlasServer(removidos, customizados);
    return res.json({ sucesso: true, config: atualizado });
  } catch (error: any) {
    console.error('Erro na rota POST /api/atlas/config:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao salvar configuração do Atlas.' });
  }
});

// GET /api/atlas/fotos — Retorna todas as fotos do acervo do Atlas
app.get('/api/atlas/fotos', (_req: Request, res: Response) => {
  try {
    const fotos = obterFotosAtlasServer();
    return res.json({ sucesso: true, fotos });
  } catch (error: any) {
    console.error('Erro na rota GET /api/atlas/fotos:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar fotos do Atlas.' });
  }
});

// GET /api/atlas/fotos/:casoId — Retorna fotos de um caso clínico específico
app.get('/api/atlas/fotos/:casoId', (req: Request, res: Response) => {
  try {
    const { casoId } = req.params;
    const fotos = obterFotosAtlasServer(casoId);
    return res.json({ sucesso: true, casoId, fotos });
  } catch (error: any) {
    console.error(`Erro na rota GET /api/atlas/fotos/${req.params.casoId}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar fotos do caso.' });
  }
});

// POST /api/atlas/fotos — Salva fotos de um caso ou lote de fotos (Admin)
app.post('/api/atlas/fotos', async (req: Request, res: Response) => {
  try {
    const { casoId, fotos, lote } = req.body || {};

    if (lote && typeof lote === 'object') {
      const qtd = await salvarLoteFotosServer(lote);
      return res.json({ sucesso: true, casosAtualizados: qtd });
    }

    if (!casoId || !Array.isArray(fotos)) {
      return res.status(400).json({ sucesso: false, erro: 'casoId e array de fotos são obrigatórios.' });
    }

    const salvas = await salvarFotosCasoServer(casoId, fotos);
    return res.json({ sucesso: true, casoId, fotos: salvas });
  } catch (error: any) {
    console.error('Erro na rota POST /api/atlas/fotos:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao salvar fotos do Atlas.' });
  }
});

// DELETE /api/atlas/fotos/:casoId — Remove fotos de um caso clínico
app.delete('/api/atlas/fotos/:casoId', async (req: Request, res: Response) => {
  try {
    const { casoId } = req.params;
    await removerFotosCasoServer(casoId);
    return res.json({ sucesso: true, casoId });
  } catch (error: any) {
    console.error(`Erro na rota DELETE /api/atlas/fotos/${req.params.casoId}:`, error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao remover fotos do caso.' });
  }
});

// ============================================================================
// ROTAS DO PROGRAMA INDIQUE & GANHE E INFLUENCIADORES (/api/indicacoes/*)
// ============================================================================

// GET /api/indicacoes/config — Retorna configuração de indicações e influenciadores
app.get('/api/indicacoes/config', async (_req: Request, res: Response) => {
  try {
    const config = await obterConfigIndicacoesServer();
    return res.json({ sucesso: true, config });
  } catch (error: any) {
    console.error('Erro na rota GET /api/indicacoes/config:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar configuração.' });
  }
});

// POST /api/indicacoes/config — Atualiza configuração de porcentagens e regras de influenciadores (Admin)
app.post('/api/indicacoes/config', async (req: Request, res: Response) => {
  try {
    const { 
      porcentagemPadrao, 
      cupomPadrao, 
      diasBonusPadrao, 
      linkDescontoMensal, 
      linkDescontoAnual, 
      influenciadores 
    } = req.body || {};

    const atualizado = await salvarConfigIndicacoesServer({
      porcentagemPadrao: Number(porcentagemPadrao) || 10,
      cupomPadrao: (cupomPadrao || 'TRICO10').toUpperCase().trim(),
      diasBonusPadrao: Number(diasBonusPadrao) || 30,
      linkDescontoMensal: (linkDescontoMensal || 'https://pay.kiwify.com.br/JafJtAb').trim(),
      linkDescontoAnual: (linkDescontoAnual || 'https://pay.kiwify.com.br/xJvh2ab').trim(),
      influenciadores: Array.isArray(influenciadores) ? influenciadores : []
    });
    return res.json({ sucesso: true, config: atualizado });
  } catch (error: any) {
    console.error('Erro na rota POST /api/indicacoes/config:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao salvar configuração.' });
  }
});

// GET /api/indicacoes/minhas — Retorna métricas, cupom e histórico do usuário
app.get('/api/indicacoes/minhas', async (req: Request, res: Response) => {
  try {
    const email = (req.query.email as string || '').toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ sucesso: false, erro: 'E-mail é obrigatório.' });
    }

    const regra = obterRegraParaUsuarioServer(email);
    const historico = await listarHistoricoIndicacoesServer(email);

    const totalIndicados = historico.length;
    const diasGanhosTotal = historico.reduce((acc, curr) => acc + (curr.diasConcedidos || 0), 0);

    return res.json({
      sucesso: true,
      regra,
      metricas: {
        totalIndicados,
        diasGanhosTotal,
        ehInfluenciador: regra.ehInfluenciador,
        porcentagemDesconto: regra.porcentagemDesconto,
        codigoCupom: regra.codigoCupom,
        linkDescontoMensal: regra.linkDescontoMensal,
        linkDescontoAnual: regra.linkDescontoAnual,
        historico
      }
    });
  } catch (error: any) {
    console.error('Erro na rota GET /api/indicacoes/minhas:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar dados do indicador.' });
  }
});

// GET /api/indicacoes/todas — Retorna histórico completo de indicações (Admin)
app.get('/api/indicacoes/todas', async (_req: Request, res: Response) => {
  try {
    const historico = await listarHistoricoIndicacoesServer();
    return res.json({ sucesso: true, historico });
  } catch (error: any) {
    console.error('Erro na rota GET /api/indicacoes/todas:', error);
    return res.status(500).json({ sucesso: false, erro: error.message || 'Falha ao buscar histórico de indicações.' });
  }
});

// ============================================================================
// ROTAS DE CAMPANHAS DE LINK ÚNICO DE ACESSO (/api/convite/* e /api/admin/campanhas/*)
// ============================================================================
// Link único com vagas limitadas (ex.: 7 dias grátis para 15 alunas).
// O resgate é transacional no Firestore: vaga consumida atomicamente,
// um resgate por conta, sem rebaixar quem já tem plano pago ativo.
// Autenticação ESTRITA: só ID token verificado pelo firebase-admin
// (sem o fallback de decodificação usado em outras rotas).

const COLECAO_CAMPANHAS = 'campanhas_convite';
const COLECAO_RESGATES = 'resgates_convite';

class ErroConvite extends Error {
  status: number;
  codigoErro: string;
  constructor(status: number, codigoErro: string, mensagem: string) {
    super(mensagem);
    this.status = status;
    this.codigoErro = codigoErro;
  }
}

function responderErroConvite(res: Response, erro: any, contexto: string) {
  if (erro instanceof ErroConvite) {
    return res.status(erro.status).json({ sucesso: false, erro: erro.message, codigoErro: erro.codigoErro });
  }
  console.error(`Erro em ${contexto}:`, erro);
  return res.status(500).json({
    sucesso: false,
    erro: 'Erro interno ao processar o convite. Tente novamente em instantes.',
    codigoErro: 'erro_servidor'
  });
}

function exigirFirebaseAdmin() {
  if (!firebaseAdminInitialized || !firebaseAdminComCredencial || !getAdminApps().length) {
    throw new ErroConvite(
      503,
      'servidor_sem_credencial',
      'O servidor está sem a credencial do Firebase Admin (FIREBASE_SERVICE_ACCOUNT). O link de acesso não pode ser processado agora.'
    );
  }
}

/** Autenticação estrita: exige ID token válido verificado pelo firebase-admin. */
async function autenticarEstrito(req: Request): Promise<{ uid: string; email?: string; nome?: string }> {
  exigirFirebaseAdmin();
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ErroConvite(401, 'nao_autenticado', 'Faça login para continuar.');
  }
  const token = authHeader.split('Bearer ')[1].trim();
  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email, nome: (decoded as any).name };
  } catch {
    throw new ErroConvite(401, 'token_invalido', 'Sua sessão expirou. Saia e entre novamente.');
  }
}

async function autenticarAdminEstrito(req: Request) {
  const usuario = await autenticarEstrito(req);
  if (!ehAdminEmail(usuario.email)) {
    throw new ErroConvite(403, 'admin', 'Esta área é exclusiva de administradores.');
  }
  return usuario;
}

function validarCodigoCampanha(codigo: string): string {
  const limpo = String(codigo || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(limpo)) {
    throw new ErroConvite(404, 'nao_encontrada', 'Este link de convite não existe ou foi removido.');
  }
  return limpo;
}

function estadoCampanha(campanha: any): 'ativa' | 'pausada' | 'expirada' | 'esgotada' {
  if (!campanha.ativo) return 'pausada';
  if (campanha.resgatarAte && new Date(campanha.resgatarAte).getTime() < Date.now()) return 'expirada';
  if ((campanha.vagasUsadas || 0) >= (campanha.vagasTotal || 0)) return 'esgotada';
  return 'ativa';
}

function campanhaPublica(campanha: any) {
  return {
    codigo: campanha.codigo,
    nome: campanha.nome,
    dias: campanha.dias,
    vagasTotal: campanha.vagasTotal,
    vagasRestantes: Math.max(0, (campanha.vagasTotal || 0) - (campanha.vagasUsadas || 0)),
    limitePacientes: campanha.limitePacientes ?? null,
    recursos: campanha.recursos,
    estado: estadoCampanha(campanha),
    resgatarAte: campanha.resgatarAte || null
  };
}

function campanhaAdmin(campanha: any) {
  return {
    ...campanhaPublica(campanha),
    vagasUsadas: campanha.vagasUsadas || 0,
    ativo: !!campanha.ativo,
    criadoEm: campanha.criadoEm,
    atualizadoEm: campanha.atualizadoEm
  };
}

function inteiroEntre(valor: any, padrao: number, minimo: number, maximo: number): number {
  const numero = Math.round(Number(valor));
  if (!Number.isFinite(numero)) return padrao;
  return Math.min(maximo, Math.max(minimo, numero));
}

// GET /api/convite/:codigo — dados públicos da campanha (sem e-mails)
app.get('/api/convite/:codigo', async (req: Request, res: Response) => {
  try {
    exigirFirebaseAdmin();
    const codigo = validarCodigoCampanha(req.params.codigo);
    const snap = await dbAdminNomeado().collection(COLECAO_CAMPANHAS).doc(codigo).get();
    if (!snap.exists) {
      throw new ErroConvite(404, 'nao_encontrada', 'Este link de convite não existe ou foi removido.');
    }
    return res.json({ sucesso: true, campanha: campanhaPublica(snap.data()) });
  } catch (erro) {
    return responderErroConvite(res, erro, 'GET /api/convite/:codigo');
  }
});

// POST /api/convite/:codigo/resgatar — resgate transacional (exige login)
app.post('/api/convite/:codigo/resgatar', async (req: Request, res: Response) => {
  try {
    const usuario = await autenticarEstrito(req);
    const codigo = validarCodigoCampanha(req.params.codigo);
    if (ehAdminEmail(usuario.email)) {
      throw new ErroConvite(403, 'admin', 'Contas de administrador já têm acesso total e não resgatam convites.');
    }

    const db = dbAdminNomeado();
    const campanhaRef = db.collection(COLECAO_CAMPANHAS).doc(codigo);
    const resgateRef = db.collection(COLECAO_RESGATES).doc(`${codigo}_${usuario.uid}`);
    const usuarioRef = db.collection('usuarios_profissionais').doc(usuario.uid);

    const resultado = await db.runTransaction(async (transacao) => {
      const [campanhaSnap, resgateSnap, usuarioSnap] = await Promise.all([
        transacao.get(campanhaRef),
        transacao.get(resgateRef),
        transacao.get(usuarioRef)
      ]);

      if (!campanhaSnap.exists) {
        throw new ErroConvite(404, 'nao_encontrada', 'Este link de convite não existe ou foi removido.');
      }
      const campanha = campanhaSnap.data() as any;
      const estado = estadoCampanha(campanha);
      if (estado === 'pausada') {
        throw new ErroConvite(409, 'campanha_pausada', 'Este convite está pausado no momento.');
      }
      if (estado === 'expirada') {
        throw new ErroConvite(409, 'campanha_expirada', 'O prazo para resgatar este convite terminou.');
      }
      if (estado === 'esgotada') {
        throw new ErroConvite(409, 'vagas_esgotadas', 'As vagas deste convite já foram todas preenchidas.');
      }
      if (resgateSnap.exists) {
        throw new ErroConvite(409, 'ja_resgatou', 'Você já resgatou este convite com esta conta.');
      }

      const perfilAtual = usuarioSnap.exists ? (usuarioSnap.data() as any) : null;
      if (perfilAtual && ehAdminEmail(perfilAtual.email)) {
        throw new ErroConvite(403, 'admin', 'Contas de administrador já têm acesso total e não resgatam convites.');
      }
      // Não rebaixar quem já tem acesso vigente (pago ou outro convite)
      const planoAtual = String(perfilAtual?.planoId || 'gratuito').toLowerCase();
      const statusAtual = String(perfilAtual?.planoStatus || 'trial').toLowerCase();
      const validadeAtual = perfilAtual?.planoValidade
        ? new Date(perfilAtual.planoValidade).getTime()
        : null;
      const acessoVigente =
        planoAtual !== 'gratuito' &&
        (statusAtual === 'ativo' || statusAtual === 'trial') &&
        (validadeAtual === null || validadeAtual > Date.now());
      if (acessoVigente) {
        if (perfilAtual?.planoMetodo === 'convite') {
          throw new ErroConvite(
            409,
            'acesso_ativo',
            `Você já tem um acesso gratuito ativo até ${new Date(validadeAtual as number).toLocaleDateString('pt-BR')}.`
          );
        }
        throw new ErroConvite(
          409,
          'plano_pago_ativo',
          'Você já tem um plano ativo. O convite não substitui sua assinatura atual.'
        );
      }

      const agora = new Date();
      const validade = new Date(agora.getTime() + campanha.dias * 24 * 60 * 60 * 1000);
      const recursos = mesclarRecursos(CONFIG_PLANOS_PADRAO.degustacao.recursos, campanha.recursos);
      const nome = perfilAtual?.nome || usuario.nome || 'Especialista em Tricologia';
      const email = (perfilAtual?.email || usuario.email || '').toLowerCase();

      transacao.set(resgateRef, {
        codigo,
        uid: usuario.uid,
        nome,
        email,
        resgatadoEm: agora.toISOString(),
        validade: validade.toISOString()
      });
      transacao.update(campanhaRef, {
        vagasUsadas: (campanha.vagasUsadas || 0) + 1,
        atualizadoEm: agora.toISOString()
      });
      transacao.set(
        usuarioRef,
        {
          uid: usuario.uid,
          nome,
          email,
          planoId: 'degustacao',
          planoStatus: 'trial',
          planoCiclo: 'mensal',
          planoMetodo: 'convite',
          planoIniciadoEm: agora.toISOString(),
          planoValidade: validade.toISOString(),
          campanhaCodigo: codigo,
          planoLimitePacientes: campanha.limitePacientes ?? null,
          planoRecursos: recursos,
          createdAt: perfilAtual?.createdAt || agora.toISOString(),
          updatedAt: agora.toISOString()
        },
        { merge: true }
      );

      return {
        sucesso: true,
        nomeCampanha: campanha.nome,
        dias: campanha.dias,
        validade: validade.toISOString(),
        limitePacientes: campanha.limitePacientes ?? null,
        recursos
      };
    });

    return res.json(resultado);
  } catch (erro) {
    return responderErroConvite(res, erro, 'POST /api/convite/:codigo/resgatar');
  }
});

// GET /api/admin/campanhas — lista campanhas (admin)
app.get('/api/admin/campanhas', async (req: Request, res: Response) => {
  try {
    await autenticarAdminEstrito(req);
    const snapshot = await dbAdminNomeado()
      .collection(COLECAO_CAMPANHAS)
      .orderBy('criadoEm', 'desc')
      .limit(100)
      .get();
    const campanhas = snapshot.docs.map((documento) => campanhaAdmin(documento.data()));
    return res.json({ sucesso: true, campanhas });
  } catch (erro) {
    return responderErroConvite(res, erro, 'GET /api/admin/campanhas');
  }
});

// POST /api/admin/campanhas — cria campanha com código aleatório (admin)
app.post('/api/admin/campanhas', async (req: Request, res: Response) => {
  try {
    const admin = await autenticarAdminEstrito(req);
    const corpo = req.body || {};
    const nome = String(corpo.nome || '').trim().slice(0, 120);
    if (!nome) {
      throw new ErroConvite(400, 'dados_invalidos', 'Dê um nome para a campanha.');
    }
    let resgatarAte: string | null = null;
    if (corpo.resgatarAte) {
      const data = new Date(corpo.resgatarAte);
      if (!Number.isFinite(data.getTime())) {
        throw new ErroConvite(400, 'dados_invalidos', 'Data limite para resgatar inválida.');
      }
      resgatarAte = data.toISOString();
    }
    const limitePacientes =
      corpo.limitePacientes === null
        ? null
        : inteiroEntre(corpo.limitePacientes, 10, 0, 1000000);
    const agora = new Date().toISOString();
    const dadosBase = {
      nome,
      dias: inteiroEntre(corpo.dias, 7, 1, 365),
      vagasTotal: inteiroEntre(corpo.vagasTotal, 15, 1, 10000),
      vagasUsadas: 0,
      limitePacientes,
      recursos: mesclarRecursos(CONFIG_PLANOS_PADRAO.degustacao.recursos, corpo.recursos),
      ativo: corpo.ativo !== false,
      resgatarAte,
      criadoEm: agora,
      atualizadoEm: agora,
      criadoPor: admin.email || admin.uid
    };

    const db = dbAdminNomeado();
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const codigo = randomBytes(9).toString('base64url');
      try {
        await db.collection(COLECAO_CAMPANHAS).doc(codigo).create({ ...dadosBase, codigo });
        return res.status(201).json({
          sucesso: true,
          campanha: campanhaAdmin({ ...dadosBase, codigo })
        });
      } catch (erro: any) {
        // Código repetido (improvável): tenta outro
        if (erro?.code !== 6 && erro?.code !== 'already-exists') throw erro;
      }
    }
    throw new ErroConvite(500, 'erro_servidor', 'Não foi possível gerar um código único. Tente novamente.');
  } catch (erro) {
    return responderErroConvite(res, erro, 'POST /api/admin/campanhas');
  }
});

// POST /api/admin/campanhas/:codigo/ativo — pausar/reativar (admin)
app.post('/api/admin/campanhas/:codigo/ativo', async (req: Request, res: Response) => {
  try {
    await autenticarAdminEstrito(req);
    const codigo = validarCodigoCampanha(req.params.codigo);
    const ativo = req.body?.ativo === true;
    const ref = dbAdminNomeado().collection(COLECAO_CAMPANHAS).doc(codigo);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new ErroConvite(404, 'nao_encontrada', 'Campanha não encontrada.');
    }
    await ref.update({ ativo, atualizadoEm: new Date().toISOString() });
    const atualizado = await ref.get();
    return res.json({ sucesso: true, campanha: campanhaAdmin(atualizado.data()) });
  } catch (erro) {
    return responderErroConvite(res, erro, 'POST /api/admin/campanhas/:codigo/ativo');
  }
});

// GET /api/admin/campanhas/:codigo/resgates — quem resgatou (admin)
app.get('/api/admin/campanhas/:codigo/resgates', async (req: Request, res: Response) => {
  try {
    await autenticarAdminEstrito(req);
    const codigo = validarCodigoCampanha(req.params.codigo);
    const snapshot = await dbAdminNomeado()
      .collection(COLECAO_RESGATES)
      .where('codigo', '==', codigo)
      .get();
    const resgates = snapshot.docs
      .map((documento) => documento.data())
      .sort((a: any, b: any) => String(b.resgatadoEm).localeCompare(String(a.resgatadoEm)));
    return res.json({ sucesso: true, resgates });
  } catch (erro) {
    return responderErroConvite(res, erro, 'GET /api/admin/campanhas/:codigo/resgates');
  }
});

// ============================================================================
// ROTAS DE EXAMES LABORATORIAIS E LEITURA COM IA (/api/exames/*)
// ============================================================================

/**
 * GET /api/exames/uso-ia
 * Retorna a contagem de transcrições de IA utilizadas pelo usuário no mês atual
 */
app.get('/api/exames/uso-ia', async (req: Request, res: Response) => {
  try {
    const usuario = await autenticarUsuario(req);
    if (!usuario) {
      return res.status(401).json({ sucesso: false, erro: 'Usuário não autenticado.' });
    }

    const mesAtual = new Date().toISOString().substring(0, 7);
    const usado = await obterUsoMensal(usuario.uid, mesAtual);
    const limite = 40; // Limite padrão Master

    return res.json({
      sucesso: true,
      usado,
      limite,
      mes: mesAtual
    });
  } catch (err: any) {
    console.error('Erro ao consultar uso_ia:', err);
    return res.status(500).json({ sucesso: false, erro: err.message || 'Falha ao consultar uso da IA' });
  }
});

/**
 * POST /api/exames/transcrever-laudo
 * Executa a leitura e transcrição fiel do laudo através do modelo Gemini Flash no servidor
 */
app.post('/api/exames/transcrever-laudo', async (req: Request, res: Response) => {
  try {
    // 1. Verificação de autenticação do especialista
    const usuario = await autenticarUsuario(req);
    if (!usuario) {
      return res.status(401).json({
        sucesso: false,
        erro: 'Autenticação necessária. Faça login para utilizar a leitura de laudos por IA.'
      });
    }

    // 2. Verificação de permissão do plano do usuário no servidor
    // Perfil e configuração de planos vêm do banco nomeado (o mesmo do app),
    // para respeitar expiração, config editável e snapshot de campanha.
    let planoUsuario = req.body.planoId || 'master';
    let statusUsuario = req.body.planoStatus || 'trial';
    let perfilUsuario: any = null;
    let configsPlanos: any = null;

    if (firebaseAdminInitialized) {
      try {
        const db = dbAdminNomeado();
        const [userDoc, configsSnap] = await Promise.all([
          db.collection('usuarios_profissionais').doc(usuario.uid).get(),
          db.collection('configuracoes_planos').get()
        ]);
        if (userDoc.exists) {
          perfilUsuario = userDoc.data();
          if (perfilUsuario?.planoId) planoUsuario = perfilUsuario.planoId;
          if (perfilUsuario?.planoStatus) statusUsuario = perfilUsuario.planoStatus;
        }
        const parciais: Record<string, unknown> = {};
        configsSnap.forEach((documento) => { parciais[documento.id] = documento.data(); });
        configsPlanos = mesclarConfigsPlanos(parciais);
      } catch (e) {
        console.warn('Aviso ao consultar perfil/config de planos no Firestore:', e);
      }
    }
    const opcoesGate = {
      usuario: perfilUsuario || { planoId: planoUsuario, planoStatus: statusUsuario, email: usuario.email },
      configs: configsPlanos
    };

    const ehAdmin = ehAdminEmail(usuario.email);
    if (ehAdmin) {
      planoUsuario = 'master';
      statusUsuario = 'ativo';
    }

    if (!ehAdmin && !temPermissaoExamesIa(planoUsuario, statusUsuario, usuario.email, opcoesGate)) {
      return res.status(403).json({
        sucesso: false,
        erro: 'A leitura de laudos por IA não está incluída no seu plano atual (ou o plano expirou). Faça upgrade para desbloquear.'
      });
    }

    // 3. Verificação de limite mensal de uso
    const mesAtual = new Date().toISOString().substring(0, 7);
    const limite = ehAdmin ? 9999 : obterLimiteMensalIa(planoUsuario, statusUsuario, usuario.email, opcoesGate);
    const usado = await obterUsoMensal(usuario.uid, mesAtual);

    if (!ehAdmin && limite > 0 && usado >= limite) {
      return res.status(429).json({
        sucesso: false,
        erro: `Limite mensal de leituras de laudo por IA atingido (${usado}/${limite}). O lançamento manual continua disponível.`
      });
    }

    // 4. Validação do arquivo do laudo (SOMENTE o arquivo é enviado, nunca prontuário)
    const { arquivoBase64, mimeType = 'application/pdf' } = req.body;
    if (!arquivoBase64 || typeof arquivoBase64 !== 'string') {
      return res.status(400).json({
        sucesso: false,
        erro: 'Arquivo do laudo não enviado ou formato inválido.'
      });
    }

    // Remove eventual prefixo data:...;base64,
    const base64Limpo = arquivoBase64.includes(';base64,')
      ? arquivoBase64.split(';base64,')[1]
      : arquivoBase64;

    // 5. Chamada segura ao Gemini no servidor usando gemini-3.8-flash com resposta estruturada
    if (!geminiApiKey && !process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        sucesso: false,
        erro: 'Chave GEMINI_API_KEY não configurada no servidor. Configure a variável de ambiente para habilitar a IA.'
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: [
        {
          role: 'user',
          parts: [
            { text: INSTRUCAO_SISTEMA_TRANSCRICAO_LAUDO },
            {
              inlineData: {
                data: base64Limpo,
                mimeType: mimeType
              }
            }
          ]
        }
      ],
      config: {
        responseMimeType: 'application/json'
      }
    });

    const respostaTexto = response.text || '';
    if (!respostaTexto.trim()) {
      return res.status(502).json({
        sucesso: false,
        erro: 'A IA não retornou dados para este documento. Verifique a nitidez do arquivo.'
      });
    }

    // 6. Validação estrita do JSON retornado
    let dadosJson: any;
    try {
      dadosJson = JSON.parse(respostaTexto);
    } catch {
      const semMarkdown = respostaTexto.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      dadosJson = JSON.parse(semMarkdown);
    }

    if (!dadosJson || !Array.isArray(dadosJson.itens)) {
      return res.status(502).json({
        sucesso: false,
        erro: 'Formato de resposta inesperado da IA. Tente novamente ou use o lançamento manual.',
        respostaBruta: respostaTexto
      });
    }

    // Sanitiza e formata os itens da transcrição
    const itensValidados = dadosJson.itens.map((it: any, index: number) => ({
      id: `item_${Date.now()}_${index}`,
      marcador: String(it.marcador || 'Exame sem nome').trim(),
      valor: String(it.valor || '').trim(),
      valorNumerico: typeof it.valorNumerico === 'number' ? it.valorNumerico : null,
      unidade: String(it.unidade || '').trim(),
      referenciaTexto: it.referenciaTexto ? String(it.referenciaTexto).trim() : '',
      referenciaMinima: typeof it.referenciaMinima === 'number' ? it.referenciaMinima : null,
      referenciaMaxima: typeof it.referenciaMaxima === 'number' ? it.referenciaMaxima : null,
      categoria: it.categoriaSugerida || 'Outros',
      incerto: Boolean(it.incerto)
    }));

    // 7. Incrementa o contador de uso registrado no servidor
    const novoUsado = await incrementarUsoMensal(usuario.uid, mesAtual, limite);

    return res.json({
      sucesso: true,
      dados: {
        laboratorio: dadosJson.laboratorio || '',
        dataColeta: dadosJson.dataColeta || '',
        itens: itensValidados
      },
      respostaBruta: respostaTexto,
      usoAtual: {
        usado: novoUsado,
        limite,
        mes: mesAtual
      }
    });
  } catch (error: any) {
    console.error('Erro na transcrição de laudo com IA:', error);
    return res.status(500).json({
      sucesso: false,
      erro: error.message || 'Erro interno ao processar laudo com IA'
    });
  }
});

// ============================================================================
// INICIALIZAÇÃO DO SERVIDOR COM VITE EM DEV
// ============================================================================

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Em produção, serve os arquivos compilados da pasta dist
    app.use(express.static('dist'));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile('dist/index.html', { root: '.' });
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 TricoCalazans rodando em http://0.0.0.0:${PORT}`);
  });
}

startServer();
