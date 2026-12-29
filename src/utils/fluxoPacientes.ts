import { Paciente, StatusAtendimentoPaciente } from '../types/paciente';

/**
 * Regras puras da fila do dia (separação Paciente x Consulta).
 * Paciente = cadastro (recepção). Consulta = sessão do dia.
 * Status: aguardando -> em_atendimento -> finalizado.
 * Pacientes antigos sem status NÃO entram na fila automaticamente
 * (senão dezenas de cadastros antigos viram "aguardando" de uma vez);
 * eles voltam para a fila ao marcar chegada ou iniciar nova consulta.
 */

export type EstadoFilaPaciente = StatusAtendimentoPaciente | 'cadastrado';

function mesmoDia(iso: string | undefined, referencia: Date): boolean {
  if (!iso) return false;
  const data = new Date(iso);
  if (isNaN(data.getTime())) return false;
  return (
    data.getFullYear() === referencia.getFullYear() &&
    data.getMonth() === referencia.getMonth() &&
    data.getDate() === referencia.getDate()
  );
}

export function estadoFilaPaciente(paciente: Paciente, agora: Date = new Date()): EstadoFilaPaciente {
  if (paciente.statusAtendimento === 'em_atendimento') return 'em_atendimento';
  if (paciente.statusAtendimento === 'aguardando') return 'aguardando';
  if (paciente.statusAtendimento === 'finalizado') {
    // Finalizado em outro dia volta a ser só "cadastrado" (não polui o dia seguinte)
    return mesmoDia(paciente.ultimaConsultaFinalizadaEm, agora) ? 'finalizado' : 'cadastrado';
  }
  return 'cadastrado';
}

export const ROTULO_ESTADO_FILA: Record<EstadoFilaPaciente, string> = {
  aguardando: 'Aguardando',
  em_atendimento: 'Em atendimento',
  finalizado: 'Finalizado hoje',
  cadastrado: 'Cadastrado'
};

/** Normaliza para busca: sem acento, minúsculo, só dígitos no telefone. */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function pacienteCombinaBusca(paciente: Paciente, termo: string): boolean {
  const q = normalizarBusca(termo);
  if (!q) return true;
  const digitos = q.replace(/\D/g, '');
  return (
    normalizarBusca(paciente.nome).includes(q) ||
    (!!digitos && (paciente.telefone || '').replace(/\D/g, '').includes(digitos)) ||
    (!!paciente.queixaPrincipal && normalizarBusca(paciente.queixaPrincipal).includes(q))
  );
}

const PESO_ESTADO: Record<EstadoFilaPaciente, number> = {
  em_atendimento: 0,
  aguardando: 1,
  finalizado: 2,
  cadastrado: 3
};

/**
 * Ordem de exibição com dezenas de pacientes:
 * em atendimento primeiro, depois a fila por ordem de chegada
 * (quem chegou primeiro no topo), finalizados de hoje e o resto A-Z.
 */
export function ordenarPacientesFila(pacientes: Paciente[], agora: Date = new Date()): Paciente[] {
  return [...pacientes].sort((a, b) => {
    const estadoA = estadoFilaPaciente(a, agora);
    const estadoB = estadoFilaPaciente(b, agora);
    if (PESO_ESTADO[estadoA] !== PESO_ESTADO[estadoB]) {
      return PESO_ESTADO[estadoA] - PESO_ESTADO[estadoB];
    }
    if (estadoA === 'aguardando') {
      const chegadaA = a.chegouEm || a.createdAt || '';
      const chegadaB = b.chegouEm || b.createdAt || '';
      if (chegadaA !== chegadaB) return chegadaA.localeCompare(chegadaB);
    }
    if (estadoA === 'finalizado') {
      const fimA = a.ultimaConsultaFinalizadaEm || '';
      const fimB = b.ultimaConsultaFinalizadaEm || '';
      if (fimA !== fimB) return fimB.localeCompare(fimA);
    }
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

export function filaAguardando(pacientes: Paciente[], agora: Date = new Date()): Paciente[] {
  return ordenarPacientesFila(
    pacientes.filter((p) => estadoFilaPaciente(p, agora) === 'aguardando'),
    agora
  );
}

/**
 * Paciente que pode aparecer na tela da consulta (anamnese, captura e
 * barra do fluxo). Só aparece quem foi escolhido explicitamente NESTA
 * sessão (seletor, fila ou Nova consulta). Paciente restaurado do
 * aparelho ou de uma consulta já encerrada NÃO pré-preenche a tela:
 * abrir a anamnese mostra o seletor vazio, sem nome de outro paciente.
 */
export function pacienteVisivelNaConsulta<T>(
  paciente: T | null | undefined,
  consultaAbertaNestaSessao: boolean
): T | null {
  return consultaAbertaNestaSessao ? paciente ?? null : null;
}

/** Minutos esperando desde a chegada (para a tricologista ver quem espera há mais tempo). */
export function minutosAguardando(paciente: Paciente, agora: Date = new Date()): number | null {
  const chegada = paciente.chegouEm || paciente.createdAt;
  if (!chegada) return null;
  const diff = agora.getTime() - new Date(chegada).getTime();
  if (isNaN(diff) || diff < 0) return null;
  return Math.floor(diff / 60000);
}

export function rotuloEspera(paciente: Paciente, agora: Date = new Date()): string | null {
  const minutos = minutosAguardando(paciente, agora);
  if (minutos === null) return null;
  if (minutos < 1) return 'chegou agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto > 0 ? `há ${horas}h${String(resto).padStart(2, '0')}` : `há ${horas}h`;
}
