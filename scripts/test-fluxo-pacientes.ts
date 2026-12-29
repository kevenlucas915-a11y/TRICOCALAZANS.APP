import assert from 'node:assert';
import { Paciente } from '../src/types/paciente';
import {
  estadoFilaPaciente,
  ordenarPacientesFila,
  filaAguardando,
  pacienteCombinaBusca,
  pacienteVisivelNaConsulta,
  rotuloEspera
} from '../src/utils/fluxoPacientes';

const agora = new Date('2026-12-29T15:00:00-03:00');
const base = (parcial: Partial<Paciente>): Paciente => ({
  id: parcial.id || 'x',
  nome: parcial.nome || 'Paciente',
  createdAt: parcial.createdAt || '2026-01-01T10:00:00-03:00',
  updatedAt: parcial.updatedAt || '2026-01-01T10:00:00-03:00',
  ...parcial
});

const pacientes: Paciente[] = [
  base({ id: 'antigo1', nome: 'Zuleica Antiga' }),
  base({ id: 'antigo2', nome: 'Ana Antiga' }),
  base({ id: 'fila2', nome: 'Beatriz Fila', statusAtendimento: 'aguardando', chegouEm: '2026-12-29T14:40:00-03:00', telefone: '(11) 98765-0002' }),
  base({ id: 'fila1', nome: 'João Fila', statusAtendimento: 'aguardando', chegouEm: '2026-12-29T14:10:00-03:00' }),
  base({ id: 'fila3', nome: 'Maria Fila', statusAtendimento: 'aguardando', chegouEm: '2026-12-29T14:55:00-03:00' }),
  base({ id: 'atendendo', nome: 'Carlos Atendimento', statusAtendimento: 'em_atendimento', atendimentoIniciadoEm: '2026-12-29T14:30:00-03:00' }),
  base({ id: 'fimhoje', nome: 'Paula Finalizada', statusAtendimento: 'finalizado', ultimaConsultaFinalizadaEm: '2026-12-29T13:00:00-03:00' }),
  base({ id: 'fimontem', nome: 'Rita Ontem', statusAtendimento: 'finalizado', ultimaConsultaFinalizadaEm: '2026-12-28T13:00:00-03:00' })
];

// Estados
assert.equal(estadoFilaPaciente(pacientes[0], agora), 'cadastrado', 'antigo sem status não entra na fila');
assert.equal(estadoFilaPaciente(pacientes[6], agora), 'finalizado');
assert.equal(estadoFilaPaciente(pacientes[7], agora), 'cadastrado', 'finalizado ontem não polui hoje');

// Ordem: em atendimento, fila por chegada, finalizado hoje, resto A-Z
const ordenados = ordenarPacientesFila(pacientes, agora).map((p) => p.id);
assert.deepEqual(ordenados, ['atendendo', 'fila1', 'fila2', 'fila3', 'fimhoje', 'antigo2', 'fimontem', 'antigo1']);

// Fila pura
assert.deepEqual(filaAguardando(pacientes, agora).map((p) => p.id), ['fila1', 'fila2', 'fila3']);

// Busca sem acento e por telefone
assert.equal(pacienteCombinaBusca(pacientes[3], 'joao'), true);
assert.equal(pacienteCombinaBusca(pacientes[2], '987650002'), true);
assert.equal(pacienteCombinaBusca(pacientes[2], 'maria'), false);

// Espera
assert.equal(rotuloEspera(pacientes[3], agora), 'há 50 min');
assert.equal(rotuloEspera(pacientes[4], agora), 'há 5 min');

// Anamnese neutra: sem consulta aberta nesta sessão, nenhum nome aparece
// (paciente restaurado do aparelho ou de consulta encerrada não pré-preenche)
assert.equal(pacienteVisivelNaConsulta(pacientes[5], false), null, 'sem consulta aberta, seletor vazio');
assert.equal(pacienteVisivelNaConsulta(pacientes[5], true)?.id, 'atendendo', 'consulta aberta mostra o paciente');
assert.equal(pacienteVisivelNaConsulta(null, true), null);
assert.equal(pacienteVisivelNaConsulta(undefined, false), null);

console.log('test-fluxo-pacientes: OK (estados, ordem da fila, busca, espera, anamnese neutra)');
