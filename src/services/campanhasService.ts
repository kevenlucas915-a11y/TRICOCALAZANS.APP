import { auth } from '../firebase';
import {
  CampanhaConvite,
  CampanhaPublica,
  NovaCampanhaDTO,
  ResgateConvite,
  ResultadoResgate
} from '../types/campanha';

/**
 * Cliente das campanhas de link de acesso. Toda a regra de vagas e
 * resgate fica no servidor (server.ts) com transação no Firestore;
 * aqui só chamamos a API e traduzimos o erro para a tela.
 */

export const CHAVE_CONVITE_PENDENTE = 'trico_convite_pendente_v1';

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

async function chamarApi<T>(caminho: string, opcoes: RequestInit = {}, exigirLogin = false): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opcoes.headers as Record<string, string>) || {})
  };
  if (exigirLogin) {
    const usuario = auth.currentUser;
    if (!usuario) {
      throw new ErroCampanha('Faça login para continuar.', 'nao_autenticado', 401);
    }
    headers.Authorization = `Bearer ${await usuario.getIdToken()}`;
  }
  let resposta: Response;
  try {
    resposta = await fetch(caminho, { ...opcoes, headers });
  } catch {
    throw new ErroCampanha(
      'Não foi possível falar com o servidor. Confira sua conexão e tente novamente.',
      'rede',
      0
    );
  }
  const dados = await resposta.json().catch(() => ({} as any));
  if (!resposta.ok || dados?.sucesso === false) {
    throw new ErroCampanha(
      dados?.erro || 'Algo deu errado. Tente novamente em instantes.',
      dados?.codigoErro || 'erro_servidor',
      resposta.status
    );
  }
  return dados as T;
}

export async function buscarCampanhaPublica(codigo: string): Promise<CampanhaPublica> {
  const dados = await chamarApi<{ campanha: CampanhaPublica }>(
    `/api/convite/${encodeURIComponent(codigo)}`
  );
  return dados.campanha;
}

export async function resgatarConvite(codigo: string): Promise<ResultadoResgate> {
  return chamarApi<ResultadoResgate>(
    `/api/convite/${encodeURIComponent(codigo)}/resgatar`,
    { method: 'POST', body: JSON.stringify({}) },
    true
  );
}

// ---- Administração (exige login de admin; o servidor confere o e-mail) ----

export async function listarCampanhasAdmin(): Promise<CampanhaConvite[]> {
  const dados = await chamarApi<{ campanhas: CampanhaConvite[] }>('/api/admin/campanhas', {}, true);
  return dados.campanhas;
}

export async function criarCampanhaAdmin(dto: NovaCampanhaDTO): Promise<CampanhaConvite> {
  const dados = await chamarApi<{ campanha: CampanhaConvite }>(
    '/api/admin/campanhas',
    { method: 'POST', body: JSON.stringify(dto) },
    true
  );
  return dados.campanha;
}

export async function definirCampanhaAtivaAdmin(codigo: string, ativo: boolean): Promise<CampanhaConvite> {
  const dados = await chamarApi<{ campanha: CampanhaConvite }>(
    `/api/admin/campanhas/${encodeURIComponent(codigo)}/ativo`,
    { method: 'POST', body: JSON.stringify({ ativo }) },
    true
  );
  return dados.campanha;
}

export async function listarResgatesAdmin(codigo: string): Promise<ResgateConvite[]> {
  const dados = await chamarApi<{ resgates: ResgateConvite[] }>(
    `/api/admin/campanhas/${encodeURIComponent(codigo)}/resgates`,
    {},
    true
  );
  return dados.resgates;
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
