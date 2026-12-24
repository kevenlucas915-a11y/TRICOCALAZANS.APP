import { RecursosPlano } from '../config/configPlanosBase';

/** Campanha de link único de acesso (ex.: 7 dias grátis, 15 vagas). */
export interface CampanhaConvite {
  codigo: string;
  nome: string;
  dias: number;
  vagasTotal: number;
  vagasUsadas: number;
  vagasRestantes: number;
  limitePacientes: number | null; // null = ilimitado
  recursos: RecursosPlano;
  ativo: boolean;
  /** Data limite para resgatar (ISO) ou null sem prazo. */
  resgatarAte: string | null;
  criadoEm: string;
  atualizadoEm?: string;
}

/** Visão pública da campanha (sem dados de quem resgatou). */
export interface CampanhaPublica {
  codigo: string;
  nome: string;
  dias: number;
  vagasTotal: number;
  vagasRestantes: number;
  limitePacientes: number | null;
  recursos: RecursosPlano;
  estado: 'ativa' | 'pausada' | 'expirada' | 'esgotada';
  resgatarAte: string | null;
}

export interface ResgateConvite {
  codigo: string;
  uid: string;
  nome: string;
  email: string;
  resgatadoEm: string;
  validade: string;
}

export interface ResultadoResgate {
  sucesso: true;
  nomeCampanha: string;
  dias: number;
  validade: string;
  limitePacientes: number | null;
  recursos: RecursosPlano;
}

export interface NovaCampanhaDTO {
  nome: string;
  dias: number;
  vagasTotal: number;
  limitePacientes: number | null;
  recursos: RecursosPlano;
  ativo: boolean;
  resgatarAte: string | null;
}
