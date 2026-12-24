import { ehAdminEmail } from './admins';
import { usuarioEhAdmin } from '../utils/fotosNuvem';
import {
  ConfigsPlanos,
  limiteIaDoUsuario,
  planoExpirado,
  recursoLiberado
} from './configPlanosBase';

/**
 * Acesso e limites da funcionalidade de Exames Laboratoriais e IA.
 * Os valores vêm da configuração editável de planos
 * (configuracoes_planos no Firestore, padrões em configPlanosBase)
 * e do snapshot da campanha de convite, quando houver.
 */

// Plano mínimo histórico para lançamento manual (mantido para referência)
export const PLANO_MINIMO_EXAMES_MANUAL = 'pro';

// Plano mínimo histórico para o transcriptor de laudos por IA
export const PLANO_MINIMO_IA = 'master';

// Limites mensais históricos de leituras de laudo por IA (padrões atuais)
export const LIMITES_MENSAIS_IA: Record<string, number> = {
  master: 40,
  anual: 40,
  pro: 0,
  mensal: 0,
  gratuito: 0,
  starter: 0
};

// Tolerância percentual configurável para o status "Próximo do limite" (10% padrão)
export const PERCENTUAL_PROXIMO_LIMITE = 10;

export interface OpcoesGateExames {
  /** Perfil completo (necessário para expiração e snapshot da campanha). */
  usuario?: any;
  /** Configuração editável de planos já carregada. */
  configs?: ConfigsPlanos | null;
}

function montarUsuario(planoId?: string, status?: string, email?: string, opcoes?: OpcoesGateExames): any {
  if (opcoes?.usuario) return opcoes.usuario;
  return { planoId, planoStatus: status, email };
}

function statusPermiteUso(usuario: any): boolean {
  if (planoExpirado(usuario)) return false;
  const status = String(usuario?.planoStatus || 'trial').toLowerCase().trim();
  return status === 'ativo' || status === 'trial';
}

/**
 * Verifica se o usuário tem permissão para a aba de Exames (manual / tabela)
 */
export function temPermissaoExamesManual(
  planoId?: string,
  status?: string,
  email?: string,
  opcoes?: OpcoesGateExames
): boolean {
  if (usuarioEhAdmin() || ehAdminEmail(email)) return true;
  const usuario = montarUsuario(planoId, status, email, opcoes);
  if (!usuario.planoId || usuario.planoId === 'gratuito') return false;
  if (!statusPermiteUso(usuario)) return false;
  return recursoLiberado(usuario, 'examesManual', opcoes?.configs);
}

/**
 * Verifica se o usuário tem permissão para a leitura de laudos com IA
 */
export function temPermissaoExamesIa(
  planoId?: string,
  status?: string,
  email?: string,
  opcoes?: OpcoesGateExames
): boolean {
  if (usuarioEhAdmin() || ehAdminEmail(email)) return true;
  const usuario = montarUsuario(planoId, status, email, opcoes);
  if (!usuario.planoId || usuario.planoId === 'gratuito') return false;
  if (!statusPermiteUso(usuario)) return false;
  return recursoLiberado(usuario, 'examesIa', opcoes?.configs);
}

/**
 * Retorna o limite mensal de transcrições por IA
 */
export function obterLimiteMensalIa(
  planoId?: string,
  status?: string,
  email?: string,
  opcoes?: OpcoesGateExames
): number {
  if (usuarioEhAdmin() || ehAdminEmail(email)) return 9999;
  const usuario = montarUsuario(planoId, status, email, opcoes);
  if (!usuario.planoId || usuario.planoId === 'gratuito') return 0;
  return limiteIaDoUsuario(usuario, opcoes?.configs);
}
