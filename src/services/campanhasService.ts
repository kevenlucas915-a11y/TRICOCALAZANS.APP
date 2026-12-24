import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { ehAdminEmail } from '../config/admins';
import { CONFIG_PLANOS_PADRAO, mesclarRecursos } from '../config/configPlanosBase';
import {
  CampanhaConvite,
  CampanhaPublica,
  NovaCampanhaDTO,
  ResgateConvite,
  ResultadoResgate
} from '../types/campanha';

/**
 * Campanhas de link de acesso direto no Firestore (banco nomeado do app).
 *
 * Sem dependência de credencial de servidor: o resgate é uma transação do
 * client SDK e as firestore.rules travam o que cada um pode fazer — usuário
 * logado só incrementa vagasUsadas em 1 numa campanha ativa com vaga, cria o
 * próprio resgate e atualiza o próprio perfil; criar/pausar/listar campanhas
 * e ver resgates é só admin.
 */

export const CHAVE_CONVITE_PENDENTE = 'trico_convite_pendente_v1';

const COLECAO_CAMPANHAS = 'campanhas_convite';
const COLECAO_RESGATES = 'resgates_convite';

export class ErroCampanha extends Error {
  codigoErro: string;
  status: number;
  constructor(mensagem: string, codigoErro: string, status: number) {
    super(mensagem);
    this.codigoErro = codigoErro;
    this.status = status;
  }
}

/** Erros em que tentar de novo com o mesmo código não adianta. */
export const ERROS_DEFINITIVOS_CONVITE = new Set([
  'nao_encontrada',
  'campanha_pausada',
  'campanha_expirada',
  'vagas_esgotadas',
  'ja_resgatou',
  'plano_pago_ativo',
  'acesso_ativo',
  'admin'
]);

function traduzirErro(erro: unknown): never {
  if (erro instanceof ErroCampanha) throw erro;
  const codigo = String((erro as any)?.code || '');
  if (codigo === 'permission-denied') {
    throw new ErroCampanha(
      'Sem permissão no banco de dados para esta ação. Se você é o administrador, confira se as regras do Firestore foram publicadas e se entrou com a conta admin.',
      'sem_permissao',
      403
    );
  }
  if (codigo === 'unavailable' || codigo === 'deadline-exceeded') {
    throw new ErroCampanha(
      'Não foi possível falar com o banco de dados. Confira sua conexão e tente novamente.',
      'rede',
      0
    );
  }
  console.error('Erro em campanhasService:', erro);
  throw new ErroCampanha(
    'Algo deu errado. Tente novamente em instantes.',
    'erro_servidor',
    500
  );
}

function validarCodigoCampanha(codigo: string): string {
  const limpo = String(codigo || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(limpo)) {
    throw new ErroCampanha(
      'Este link de convite não existe ou foi removido.',
      'nao_encontrada',
      404
    );
  }
  return limpo;
}

function estadoCampanha(campanha: any): CampanhaPublica['estado'] {
  if (!campanha.ativo) return 'pausada';
  if (campanha.resgatarAte && new Date(campanha.resgatarAte).getTime() < Date.now()) {
    return 'expirada';
  }
  if ((campanha.vagasUsadas || 0) >= (campanha.vagasTotal || 0)) return 'esgotada';
  return 'ativa';
}

function campanhaPublica(campanha: any): CampanhaPublica {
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

function campanhaAdmin(campanha: any): CampanhaConvite {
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

function exigirLogin() {
  const usuario = auth.currentUser;
  if (!usuario) {
    throw new ErroCampanha('Faça login para continuar.', 'nao_autenticado', 401);
  }
  return usuario;
}

function exigirAdmin() {
  const usuario = exigirLogin();
  if (!ehAdminEmail(usuario.email)) {
    throw new ErroCampanha('Esta área é exclusiva de administradores.', 'admin', 403);
  }
  return usuario;
}

export async function buscarCampanhaPublica(codigo: string): Promise<CampanhaPublica> {
  try {
    const codigoLimpo = validarCodigoCampanha(codigo);
    const snap = await getDoc(doc(db, COLECAO_CAMPANHAS, codigoLimpo));
    if (!snap.exists()) {
      throw new ErroCampanha(
        'Este link de convite não existe ou foi removido.',
        'nao_encontrada',
        404
      );
    }
    return campanhaPublica(snap.data());
  } catch (erro) {
    return traduzirErro(erro);
  }
}

export async function resgatarConvite(codigo: string): Promise<ResultadoResgate> {
  try {
    const usuario = exigirLogin();
    const codigoLimpo = validarCodigoCampanha(codigo);
    if (ehAdminEmail(usuario.email)) {
      throw new ErroCampanha(
        'Contas de administrador já têm acesso total e não resgatam convites.',
        'admin',
        403
      );
    }

    const campanhaRef = doc(db, COLECAO_CAMPANHAS, codigoLimpo);
    const resgateRef = doc(db, COLECAO_RESGATES, `${codigoLimpo}_${usuario.uid}`);
    const usuarioRef = doc(db, 'usuarios_profissionais', usuario.uid);

    return await runTransaction(db, async (transacao) => {
      const [campanhaSnap, resgateSnap, usuarioSnap] = await Promise.all([
        transacao.get(campanhaRef),
        transacao.get(resgateRef),
        transacao.get(usuarioRef)
      ]);

      if (!campanhaSnap.exists()) {
        throw new ErroCampanha(
          'Este link de convite não existe ou foi removido.',
          'nao_encontrada',
          404
        );
      }
      const campanha = campanhaSnap.data() as any;
      const estado = estadoCampanha(campanha);
      if (estado === 'pausada') {
        throw new ErroCampanha('Este convite está pausado no momento.', 'campanha_pausada', 409);
      }
      if (estado === 'expirada') {
        throw new ErroCampanha(
          'O prazo para resgatar este convite terminou.',
          'campanha_expirada',
          409
        );
      }
      if (estado === 'esgotada') {
        throw new ErroCampanha(
          'As vagas deste convite já foram todas preenchidas.',
          'vagas_esgotadas',
          409
        );
      }
      if (resgateSnap.exists()) {
        throw new ErroCampanha(
          'Você já resgatou este convite com esta conta.',
          'ja_resgatou',
          409
        );
      }

      const perfilAtual = usuarioSnap.exists() ? (usuarioSnap.data() as any) : null;
      if (perfilAtual && ehAdminEmail(perfilAtual.email)) {
        throw new ErroCampanha(
          'Contas de administrador já têm acesso total e não resgatam convites.',
          'admin',
          403
        );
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
          throw new ErroCampanha(
            `Você já tem um acesso gratuito ativo até ${new Date(
              validadeAtual as number
            ).toLocaleDateString('pt-BR')}.`,
            'acesso_ativo',
            409
          );
        }
        throw new ErroCampanha(
          'Você já tem um plano ativo. O convite não substitui sua assinatura atual.',
          'plano_pago_ativo',
          409
        );
      }

      const agora = new Date();
      const validade = new Date(agora.getTime() + campanha.dias * 24 * 60 * 60 * 1000);
      const recursos = mesclarRecursos(CONFIG_PLANOS_PADRAO.degustacao.recursos, campanha.recursos);
      const nome = perfilAtual?.nome || usuario.displayName || 'Especialista em Tricologia';
      const email = (perfilAtual?.email || usuario.email || '').toLowerCase();

      transacao.set(resgateRef, {
        codigo: codigoLimpo,
        uid: usuario.uid,
        nome,
        email,
        resgatadoEm: agora.toISOString(),
        validade: validade.toISOString()
      });
      // Só vagasUsadas: é o único campo que as regras deixam o usuário tocar
      transacao.update(campanhaRef, {
        vagasUsadas: (campanha.vagasUsadas || 0) + 1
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
          campanhaCodigo: codigoLimpo,
          planoLimitePacientes: campanha.limitePacientes ?? null,
          planoRecursos: recursos,
          createdAt: perfilAtual?.createdAt || agora.toISOString(),
          updatedAt: agora.toISOString()
        },
        { merge: true }
      );

      return {
        sucesso: true as const,
        nomeCampanha: campanha.nome,
        dias: campanha.dias,
        validade: validade.toISOString(),
        limitePacientes: campanha.limitePacientes ?? null,
        recursos
      };
    });
  } catch (erro) {
    return traduzirErro(erro);
  }
}

// ---- Administração (login de admin; as regras do Firestore conferem) ----

export async function listarCampanhasAdmin(): Promise<CampanhaConvite[]> {
  try {
    exigirAdmin();
    let documentos;
    try {
      const snapshot = await getDocs(
        query(collection(db, COLECAO_CAMPANHAS), orderBy('criadoEm', 'desc'), limit(100))
      );
      documentos = snapshot.docs;
    } catch {
      // Sem índice ou coleção nova: busca tudo e ordena aqui
      const snapshot = await getDocs(collection(db, COLECAO_CAMPANHAS));
      documentos = snapshot.docs
        .slice()
        .sort((a, b) =>
          String(b.data().criadoEm || '').localeCompare(String(a.data().criadoEm || ''))
        )
        .slice(0, 100);
    }
    return documentos.map((documento) => campanhaAdmin(documento.data()));
  } catch (erro) {
    return traduzirErro(erro);
  }
}

function gerarCodigoCampanha(): string {
  // 12 chars sem ambíguos (sem 0/O, 1/l/I) pra ditar/colar sem erro
  const alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const aleatorios = new Uint32Array(12);
  crypto.getRandomValues(aleatorios);
  return Array.from(aleatorios, (numero) => alfabeto[numero % alfabeto.length]).join('');
}

export async function criarCampanhaAdmin(dto: NovaCampanhaDTO): Promise<CampanhaConvite> {
  try {
    const admin = exigirAdmin();
    const nome = String(dto.nome || '').trim().slice(0, 120);
    if (!nome) {
      throw new ErroCampanha('Dê um nome para a campanha.', 'dados_invalidos', 400);
    }
    let resgatarAte: string | null = null;
    if (dto.resgatarAte) {
      const data = new Date(dto.resgatarAte);
      if (!Number.isFinite(data.getTime())) {
        throw new ErroCampanha('Data limite para resgatar inválida.', 'dados_invalidos', 400);
      }
      resgatarAte = data.toISOString();
    }
    const limitePacientes =
      dto.limitePacientes === null ? null : inteiroEntre(dto.limitePacientes, 10, 0, 1000000);
    const agora = new Date().toISOString();
    const dadosBase = {
      nome,
      dias: inteiroEntre(dto.dias, 7, 1, 365),
      vagasTotal: inteiroEntre(dto.vagasTotal, 15, 1, 10000),
      vagasUsadas: 0,
      limitePacientes,
      recursos: mesclarRecursos(CONFIG_PLANOS_PADRAO.degustacao.recursos, dto.recursos),
      ativo: dto.ativo !== false,
      resgatarAte,
      criadoEm: agora,
      atualizadoEm: agora,
      criadoPor: admin.email || admin.uid
    };

    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const codigo = gerarCodigoCampanha();
      const ref = doc(db, COLECAO_CAMPANHAS, codigo);
      const existente = await getDoc(ref);
      if (existente.exists()) continue; // código repetido (improvável): tenta outro
      await setDoc(ref, { ...dadosBase, codigo });
      return campanhaAdmin({ ...dadosBase, codigo });
    }
    throw new ErroCampanha(
      'Não foi possível gerar um código único. Tente novamente.',
      'erro_servidor',
      500
    );
  } catch (erro) {
    return traduzirErro(erro);
  }
}

export async function definirCampanhaAtivaAdmin(
  codigo: string,
  ativo: boolean
): Promise<CampanhaConvite> {
  try {
    exigirAdmin();
    const codigoLimpo = validarCodigoCampanha(codigo);
    const ref = doc(db, COLECAO_CAMPANHAS, codigoLimpo);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new ErroCampanha('Campanha não encontrada.', 'nao_encontrada', 404);
    }
    await updateDoc(ref, { ativo: ativo === true, atualizadoEm: new Date().toISOString() });
    const atualizado = await getDoc(ref);
    return campanhaAdmin(atualizado.data());
  } catch (erro) {
    return traduzirErro(erro);
  }
}

export async function listarResgatesAdmin(codigo: string): Promise<ResgateConvite[]> {
  try {
    exigirAdmin();
    const codigoLimpo = validarCodigoCampanha(codigo);
    let resgates: ResgateConvite[];
    try {
      const snapshot = await getDocs(
        query(
          collection(db, COLECAO_RESGATES),
          where('codigo', '==', codigoLimpo),
          orderBy('resgatadoEm', 'desc')
        )
      );
      resgates = snapshot.docs.map((documento) => documento.data() as ResgateConvite);
    } catch {
      // Sem índice composto: busca por código e ordena aqui
      const snapshot = await getDocs(
        query(collection(db, COLECAO_RESGATES), where('codigo', '==', codigoLimpo))
      );
      resgates = snapshot.docs
        .map((documento) => documento.data() as ResgateConvite)
        .sort((a, b) => String(b.resgatadoEm).localeCompare(String(a.resgatadoEm)));
    }
    return resgates;
  } catch (erro) {
    return traduzirErro(erro);
  }
}

// ---- Código pendente entre abrir o link e concluir login/cadastro ----

export function guardarConvitePendente(codigo: string): void {
  try {
    window.localStorage.setItem(CHAVE_CONVITE_PENDENTE, codigo);
  } catch {}
}

export function obterConvitePendente(): string | null {
  try {
    return window.localStorage.getItem(CHAVE_CONVITE_PENDENTE);
  } catch {
    return null;
  }
}

export function limparConvitePendente(): void {
  try {
    window.localStorage.removeItem(CHAVE_CONVITE_PENDENTE);
  } catch {}
}

export function linkDaCampanha(codigo: string): string {
  const origem = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origem}/convite/${codigo}`;
}
