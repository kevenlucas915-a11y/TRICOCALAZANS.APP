import { PlanoId, StatusAssinatura, CicloCobranca, MetodoPagamento } from './assinatura';
import { RecursosPlano } from '../config/configPlanosBase';

export type PapelUsuario = 'profissional' | 'paciente';

export interface UsuarioProfissional {
  uid: string;
  papel?: PapelUsuario; // 'profissional' ou 'paciente' (padrão 'profissional')
  nome: string;
  email: string;
  telefone?: string;
  endereco?: string;
  nomeDoEspaco?: string; // Nome do Espaço / Clínica / Studio
  titulo?: string; // ex: 'Tricologista', 'Dermatologista'
  registro?: string; // ex: 'CRBM 12345', 'CRM 67890'
  clinica?: string; // Mantido para compatibilidade, sincronizado com nomeDoEspaco
  fotoUrl?: string;
  logoClinicaUrl?: string | null; // Legado (URL antiga); no fluxo atual fica null
  logoClinicaPath?: string | null; // Vínculo da logo no Firestore: logos_clinicas/{uid}
  createdAt: string;
  updatedAt: string;
  senhaAlteradaEm?: string;

  // Gestão de Planos & Assinatura
  planoId?: PlanoId;
  planoStatus?: StatusAssinatura;
  planoCiclo?: CicloCobranca;
  planoValidade?: string;
  planoIniciadoEm?: string;
  planoMetodo?: MetodoPagamento;

  // Campanha de convite (link de acesso) — gravado pelo servidor no resgate.
  // O snapshot só vale enquanto planoMetodo === 'convite'.
  campanhaCodigo?: string | null;
  planoLimitePacientes?: number | null; // null = ilimitado
  planoRecursos?: RecursosPlano | null;
}
