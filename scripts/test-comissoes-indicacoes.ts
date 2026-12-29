/**
 * Testes das regras puras de comissão (sem rede, sem banco).
 * Rodar: npx tsx scripts/test-comissoes-indicacoes.ts
 */
import assert from 'node:assert';
import {
  calcularComissaoCentavos,
  filtrarPorMes,
  resumirPorParceira
} from '../src/utils/comissoesIndicacoes.ts';
import type { ItemHistoricoIndicacao } from '../src/types/indicacoes.ts';

// Mensal R$ 69,90 com 20% = R$ 13,98
assert.equal(
  calcularComissaoCentavos({
    planoId: 'mensal',
    valorCentavos: 6990,
    tipoBeneficio: 'dinheiro',
    porcentagemComissao: 20
  }),
  1398
);
// Anual com desconto: valor pago manda, % alterável qualquer
assert.equal(
  calcularComissaoCentavos({
    planoId: 'anual',
    valorCentavos: 53892,
    tipoBeneficio: 'ambos',
    porcentagemComissao: 15
  }),
  8084
);
// Degustação conta como indicação, comissão zero
assert.equal(
  calcularComissaoCentavos({
    planoId: 'degustacao',
    valorCentavos: 500,
    tipoBeneficio: 'dinheiro',
    porcentagemComissao: 50
  }),
  0
);
// Sem % definida = sem comissão (nada de padrão travado)
assert.equal(
  calcularComissaoCentavos({
    planoId: 'mensal',
    valorCentavos: 6990,
    tipoBeneficio: 'dinheiro',
    porcentagemComissao: undefined
  }),
  0
);
// Benefício só em dias = sem comissão, mesmo com % preenchida
assert.equal(
  calcularComissaoCentavos({
    planoId: 'anual',
    valorCentavos: 59880,
    tipoBeneficio: 'dias',
    porcentagemComissao: 30
  }),
  0
);
// % inválida / valor inválido
assert.equal(
  calcularComissaoCentavos({
    planoId: 'mensal',
    valorCentavos: 6990,
    tipoBeneficio: 'dinheiro',
    porcentagemComissao: 150
  }),
  0
);
assert.equal(
  calcularComissaoCentavos({
    planoId: 'mensal',
    valorCentavos: 0,
    tipoBeneficio: 'dinheiro',
    porcentagemComissao: 20
  }),
  0
);

const historico: ItemHistoricoIndicacao[] = [
  {
    id: 'ord1', data: '2026-12-10T12:00:00.000Z',
    indicadorEmail: 'debora@exemplo.com', indicadoEmail: 'a@exemplo.com',
    planoId: 'mensal', valorCentavos: 6990, diasConcedidos: 0,
    status: 'aprovado', tipoBeneficio: 'dinheiro',
    porcentagemComissao: 20, comissaoCentavos: 1398, comissaoStatus: 'pendente'
  },
  {
    id: 'ord2', data: '2026-12-11T12:00:00.000Z',
    indicadorEmail: 'debora@exemplo.com', indicadoEmail: 'b@exemplo.com',
    planoId: 'anual', valorCentavos: 59880, diasConcedidos: 0,
    status: 'aprovado', tipoBeneficio: 'dinheiro',
    porcentagemComissao: 20, comissaoCentavos: 11976, comissaoStatus: 'pago',
    comissaoPagaEm: '2026-12-20T12:00:00.000Z'
  },
  {
    id: 'ord3', data: '2026-12-12T12:00:00.000Z',
    indicadorEmail: 'debora@exemplo.com', indicadoEmail: 'c@exemplo.com',
    planoId: 'degustacao', valorCentavos: 500, diasConcedidos: 0,
    status: 'aprovado', tipoBeneficio: 'dinheiro',
    porcentagemComissao: 20, comissaoCentavos: 0, comissaoStatus: 'sem_comissao'
  },
  {
    // Reembolsada: não conta pessoa, receita nem comissão
    id: 'ord4', data: '2026-12-13T12:00:00.000Z',
    indicadorEmail: 'debora@exemplo.com', indicadoEmail: 'd@exemplo.com',
    planoId: 'mensal', valorCentavos: 6990, diasConcedidos: 0,
    status: 'reembolsado', tipoBeneficio: 'dinheiro',
    porcentagemComissao: 20, comissaoCentavos: 0, comissaoStatus: 'sem_comissao'
  },
  {
    // Legado sem campos novos: dias como antes, comissão zero
    id: 'ind_legado', data: '2026-11-01T12:00:00.000Z',
    indicadorEmail: 'comum@exemplo.com', indicadoEmail: 'e@exemplo.com',
    planoId: 'mensal', valorCentavos: 6290, diasConcedidos: 30,
    status: 'aprovado'
  }
];

const resumos = resumirPorParceira(historico, [
  {
    id: 'inf_debora', nome: 'Débora', email: 'debora@exemplo.com',
    codigoCupom: 'DEBORA15', porcentagemDesconto: 15, diasBonusIndicador: 30,
    tipoBeneficio: 'dinheiro', porcentagemComissao: 20, chavePix: 'debora@exemplo.com',
    ativo: true, criadoEm: '2026-12-01T00:00:00.000Z'
  },
  {
    // Parceira cadastrada sem venda aparece zerada
    id: 'inf_sem_venda', nome: 'Sem Venda', email: 'semvenda@exemplo.com',
    codigoCupom: 'SEM10', porcentagemDesconto: 10, diasBonusIndicador: 30,
    ativo: true, criadoEm: '2026-12-01T00:00:00.000Z'
  }
]);

const debora = resumos.find(r => r.indicadorEmail === 'debora@exemplo.com')!;
assert.equal(debora.totalPessoas, 3);
assert.deepEqual(debora.porPlano, { degustacao: 1, mensal: 1, anual: 1, outros: 0 });
assert.equal(debora.receitaCentavos, 6990 + 59880 + 500);
assert.equal(debora.comissaoPendenteCentavos, 1398);
assert.equal(debora.comissaoPagaCentavos, 11976);
assert.equal(debora.codigoCupom, 'DEBORA15');
assert.equal(debora.chavePix, 'debora@exemplo.com');

const comum = resumos.find(r => r.indicadorEmail === 'comum@exemplo.com')!;
assert.equal(comum.totalPessoas, 1);
assert.equal(comum.diasGanhosTotal, 30);
assert.equal(comum.comissaoPendenteCentavos, 0);
assert.equal(comum.tipoBeneficio, 'dias');

const semVenda = resumos.find(r => r.indicadorEmail === 'semvenda@exemplo.com')!;
assert.equal(semVenda.totalPessoas, 0);
assert.equal(semVenda.comissaoPendenteCentavos, 0);

// Filtro de período
assert.equal(filtrarPorMes(historico, '2026-12').length, 4);
assert.equal(filtrarPorMes(historico, '').length, 5);

console.log('OK: todos os testes de comissão passaram.');
