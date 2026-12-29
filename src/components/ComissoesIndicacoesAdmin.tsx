import React, { useMemo, useState } from 'react';
import { BadgeDollarSign, Check, Copy, Users, Wallet } from 'lucide-react';
import type {
  ItemHistoricoIndicacao,
  RegraInfluenciador
} from '../types/indicacoes.ts';
import {
  comissaoDoItem,
  filtrarPorMes,
  formatarReais,
  resumirPorParceira
} from '../utils/comissoesIndicacoes.ts';

interface ComissoesIndicacoesAdminProps {
  historico: ItemHistoricoIndicacao[];
  influenciadores: RegraInfluenciador[];
  /** Marca as vendas informadas como pagas; deve recarregar o histórico. */
  onMarcarPagas: (itemIds: string[]) => Promise<void>;
  onMarcarPaga: (itemId: string, pago: boolean) => Promise<void>;
}

const ROTULO_BENEFICIO: Record<string, string> = {
  dias: 'Dias bônus',
  dinheiro: 'Comissão em dinheiro',
  ambos: 'Dias + comissão'
};

function rotuloMes(mes: string): string {
  if (!mes) return 'Todo o período';
  const [ano, mesNumero] = mes.split('-').map(Number);
  const data = new Date(ano, (mesNumero || 1) - 1, 1);
  return data.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

/**
 * Visão admin de comissões: por parceira, pessoas/planos/receita/valor a
 * pagar, lista de vendas, marcar pago e cartão-resumo limpo para print
 * (o Keven manda o print para a parceira e paga direto via Pix).
 */
export const ComissoesIndicacoesAdmin: React.FC<ComissoesIndicacoesAdminProps> = ({
  historico,
  influenciadores,
  onMarcarPagas,
  onMarcarPaga
}) => {
  const [mes, setMes] = useState('');
  const [parceiraSelecionada, setParceiraSelecionada] = useState<string>('');
  const [processando, setProcessando] = useState(false);
  const [pixCopiado, setPixCopiado] = useState(false);

  const historicoPeriodo = useMemo(
    () => filtrarPorMes(historico, mes),
    [historico, mes]
  );
  const resumos = useMemo(
    () => resumirPorParceira(historicoPeriodo, influenciadores),
    [historicoPeriodo, influenciadores]
  );
  const selecionada =
    resumos.find(r => r.indicadorEmail === parceiraSelecionada) || resumos[0];

  const totalPendente = resumos.reduce(
    (acc, r) => acc + r.comissaoPendenteCentavos,
    0
  );
  const totalPago = resumos.reduce((acc, r) => acc + r.comissaoPagaCentavos, 0);

  const marcarPagasDaSelecionada = async () => {
    if (!selecionada) return;
    const pendentes = selecionada.vendas
      .filter(v => v.status !== 'reembolsado' && comissaoDoItem(v) > 0 && v.comissaoStatus !== 'pago')
      .map(v => v.id);
    if (pendentes.length === 0) return;
    if (
      !window.confirm(
        `Marcar ${formatarReais(selecionada.comissaoPendenteCentavos)} de ${selecionada.indicadorNome} como pago?`
      )
    ) {
      return;
    }
    setProcessando(true);
    try {
      await onMarcarPagas(pendentes);
    } finally {
      setProcessando(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Comissões por Parceira
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Comissão só em mensal/anual, sobre o valor pago. Pagamento manual
            via Pix — marque como pago depois de transferir.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[11px] font-bold text-slate-500">Período</label>
          <input
            type="month"
            value={mes}
            onChange={e => setMes(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
          />
          {mes && (
            <button
              onClick={() => setMes('')}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              Todos
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/40">
          <span className="text-[11px] font-semibold text-slate-500 block">
            A pagar ({rotuloMes(mes)})
          </span>
          <span className="text-xl font-extrabold text-amber-700 dark:text-amber-300">
            {formatarReais(totalPendente)}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/40">
          <span className="text-[11px] font-semibold text-slate-500 block">
            Já pago ({rotuloMes(mes)})
          </span>
          <span className="text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
            {formatarReais(totalPago)}
          </span>
        </div>
      </div>

      {resumos.length === 0 ? (
        <div className="py-12 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-center p-6">
          <p className="text-xs text-slate-500">
            Nenhuma parceira cadastrada e nenhuma venda indicada no período.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-start">
          {/* Lista de parceiras */}
          <div className="lg:col-span-2 space-y-2">
            {resumos.map(resumo => (
              <button
                key={resumo.indicadorEmail}
                onClick={() => setParceiraSelecionada(resumo.indicadorEmail)}
                className={`w-full text-left p-3.5 rounded-2xl border transition-all ${
                  selecionada?.indicadorEmail === resumo.indicadorEmail
                    ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700/60 bg-white dark:bg-slate-800/80 hover:border-teal-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {resumo.indicadorNome}
                  </span>
                  {resumo.comissaoPendenteCentavos > 0 && (
                    <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                      {formatarReais(resumo.comissaoPendenteCentavos)} a pagar
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-500 flex items-center gap-1 mt-1">
                  <Users className="w-3 h-3" />
                  {resumo.totalPessoas} pessoa(s) • receita{' '}
                  {formatarReais(resumo.receitaCentavos)}
                  {resumo.codigoCupom ? ` • ${resumo.codigoCupom}` : ''}
                </span>
              </button>
            ))}
          </div>

          {/* Cartão-resumo para print + vendas */}
          {selecionada && (
            <div className="lg:col-span-3 space-y-4">
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-800 border-2 border-teal-500/40 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-teal-600">
                      TricoCalazans • Indicações
                    </span>
                    <h4 className="text-lg font-extrabold text-slate-900 dark:text-white">
                      {selecionada.indicadorNome}
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      {selecionada.codigoCupom ? `Cupom ${selecionada.codigoCupom} • ` : ''}
                      {ROTULO_BENEFICIO[selecionada.tipoBeneficio]}
                      {selecionada.porcentagemComissao
                        ? ` de ${selecionada.porcentagemComissao}%`
                        : ''}
                      {' • '}
                      {rotuloMes(mes)}
                    </span>
                  </div>
                  <BadgeDollarSign className="w-7 h-7 text-teal-600 shrink-0" />
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60">
                    <span className="text-lg font-extrabold text-slate-900 dark:text-white block">
                      {selecionada.totalPessoas}
                    </span>
                    <span className="text-[10px] text-slate-500">pessoas indicadas</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white block">
                      {selecionada.porPlano.mensal} mensal • {selecionada.porPlano.anual} anual
                      {selecionada.porPlano.degustacao > 0
                        ? ` • ${selecionada.porPlano.degustacao} degustação`
                        : ''}
                    </span>
                    <span className="text-[10px] text-slate-500">planos obtidos</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/60">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white block">
                      {formatarReais(selecionada.receitaCentavos)}
                    </span>
                    <span className="text-[10px] text-slate-500">receita gerada</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Valor a receber</span>
                    <span className="text-2xl font-extrabold text-teal-700 dark:text-teal-300">
                      {formatarReais(selecionada.comissaoPendenteCentavos)}
                    </span>
                    {selecionada.comissaoPagaCentavos > 0 && (
                      <span className="text-[11px] text-emerald-600 block">
                        Já pago no período: {formatarReais(selecionada.comissaoPagaCentavos)}
                      </span>
                    )}
                  </div>
                  {selecionada.chavePix && (
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(selecionada.chavePix || '');
                        setPixCopiado(true);
                        setTimeout(() => setPixCopiado(false), 2500);
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                      title="Copiar chave Pix (só aparece para admin; apague do print se for enviar)"
                    >
                      {pixCopiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Chave Pix
                    </button>
                  )}
                </div>
              </div>

              <button
                onClick={marcarPagasDaSelecionada}
                disabled={processando || selecionada.comissaoPendenteCentavos <= 0}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all"
              >
                <Wallet className="w-4 h-4" />
                Marcar {formatarReais(selecionada.comissaoPendenteCentavos)} como pago
              </button>

              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 border-b border-slate-200 dark:border-slate-800 font-semibold">
                    <tr>
                      <th className="p-3">Data</th>
                      <th className="p-3">Assinante</th>
                      <th className="p-3">Plano</th>
                      <th className="p-3">Valor</th>
                      <th className="p-3">Comissão</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {selecionada.vendas.length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-4 text-center text-slate-400">
                          Nenhuma venda indicada no período.
                        </td>
                      </tr>
                    )}
                    {selecionada.vendas.map(venda => {
                      const comissao = comissaoDoItem(venda);
                      const pago = venda.comissaoStatus === 'pago';
                      return (
                        <tr key={venda.id} className={venda.status === 'reembolsado' ? 'opacity-50' : ''}>
                          <td className="p-3 text-slate-500 font-mono text-[11px]">
                            {new Date(venda.data).toLocaleDateString('pt-BR')}
                          </td>
                          <td className="p-3 text-slate-700 dark:text-slate-300">
                            {venda.indicadoNome || venda.indicadoEmail}
                          </td>
                          <td className="p-3 uppercase text-[11px] font-bold text-teal-700 dark:text-teal-400">
                            {venda.planoId}
                          </td>
                          <td className="p-3">{formatarReais(venda.valorCentavos)}</td>
                          <td className="p-3 font-bold">
                            {venda.status === 'reembolsado'
                              ? 'reembolsado'
                              : comissao > 0
                                ? `${formatarReais(comissao)}${venda.porcentagemComissao ? ` (${venda.porcentagemComissao}%)` : ''}`
                                : '—'}
                          </td>
                          <td className="p-3">
                            {comissao > 0 && venda.status !== 'reembolsado' ? (
                              <button
                                onClick={() => onMarcarPaga(venda.id, !pago)}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  pago
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                }`}
                                title={pago ? 'Voltar para pendente' : 'Marcar como pago'}
                              >
                                {pago ? 'pago' : 'pendente'}
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400">
                                {venda.diasConcedidos > 0
                                  ? `+${venda.diasConcedidos} dias`
                                  : 'sem comissão'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
