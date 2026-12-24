import { ehAdminEmail } from './admins';
import { usuarioEhAdmin } from '../utils/fotosNuvem';
import { ConfigsPlanos, planoExpirado, recursoLiberado } from './configPlanosBase';

/**
 * Portal do Paciente: por padrão exclusivo do Plano Anual
 * (o Plano Mensal e o Degustação não incluem). O admin pode mudar isso
 * em Administração > Configurações de Planos, e campanhas de convite
 * podem liberar pelo snapshot gravado no usuário.
 */
export const NIVEL_MINIMO_PORTAL: string = 'anual';

export function profissionalTemAcessoPortal(usuario: any, configs?: ConfigsPlanos | null): boolean {
  if (usuarioEhAdmin()) return true;
  if (!usuario) return false;

  // Administradores possuem acesso total ao Portal do Paciente
  if (ehAdminEmail(usuario.email)) {
    return true;
  }

  // Plano vencido ou cancelado perde o envio de acesso ao portal
  if (planoExpirado(usuario)) return false;
  const status = String(usuario.planoStatus || 'trial').toLowerCase().trim();
  if (status !== 'ativo' && status !== 'trial') return false;

  return recursoLiberado(usuario, 'portalPaciente', configs);
}
