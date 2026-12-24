import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Settings,
  Link2,
  Check,
  Save,
  Plus,
  Copy,
  Pause,
  Play,
  AlertCircle,
  ShieldCheck,
  Users,
  Calendar,
  RotateCcw,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ehAdminEmail } from '../config/admins';
import { usuarioEhAdmin } from '../utils/fotosNuvem';
import {
  ConfigPlano,
  ConfigsPlanos,
  PlanoIdConfiguravel,
  RecursosPlano,
  PLANOS_CONFIGURAVEIS,
  clonarConfigPlano,
  CONFIG_PLANOS_PADRAO
} from '../config/configPlanosBase';
import {
  useConfigPlanos,
  salvarConfigPlano,
  restaurarConfigPlanosPadrao
} from '../services/configPlanosService';
import {
  listarCampanhasAdmin,
  criarCampanhaAdmin,
  definirCampanhaAtivaAdmin,
  listarResgatesAdmin,
  linkDaCampanha
} from '../services/campanhasService';
import { CampanhaConvite, ResgateConvite } from '../types/campanha';

interface ModalConfigurarPlanosProps {
  isOpen: boolean;
  onClose: () => void;
}

const ROTULOS_RECURSOS: { campo: Exclude<keyof RecursosPlano, 'limiteIaMes'>; rotulo: string }[] = [
  { campo: 'atlas', rotulo: 'Atlas Clínico HD' },
  { campo: 'portalPaciente', rotulo: 'Portal do Paciente (envio de acesso)' },
  { campo: 'examesManual', rotulo: 'Exames laboratoriais (lançamento manual)' },
  { campo: 'examesIa', rotulo: 'Leitura de laudos por IA' },
  { campo: 'comparadorAvancado', rotulo: 'Comparador Antes & Depois avançado' },
  { campo: 'laudoSemMarca', rotulo: 'Laudo em PDF sem marca' },
  { campo: 'modelosPersonalizados', rotulo: 'Modelos personalizados de anamnese' },
  { campo: 'suportePrioritario', rotulo: 'Suporte prioritário' }
];

const classeInput =
  'w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 outline-none';
const classeRotulo = 'text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1';

const Interruptor: React.FC<{
  rotulo: string;
  ligado: boolean;
  onAlternar: (ligado: boolean) => void;
}> = ({ rotulo, ligado, onAlternar }) => (
  <button
    type="button"
    onClick={() => onAlternar(!ligado)}
    className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] text-left cursor-pointer"
    aria-pressed={ligado}
  >
    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{rotulo}</span>
    <span
      className={`relative w-10 h-5.5 shrink-0 rounded-full transition-colors ${ligado ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-600'}`}
      style={{ height: '22px' }}
    >
      <span
        className={`absolute top-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-all ${ligado ? 'right-0.5' : 'left-0.5'}`}
        style={{ width: '18px', height: '18px' }}
      />
    </span>
  </button>
);

function formatarDataHora(iso?: string | null): string {
  if (!iso) return '—';
  const data = new Date(iso);
  return Number.isFinite(data.getTime()) ? data.toLocaleString('pt-BR') : '—';
}

export const ModalConfigurarPlanos: React.FC<ModalConfigurarPlanosProps> = ({ isOpen, onClose }) => {
  const { usuarioAtual } = useAuth();
  const ehAdmin = usuarioEhAdmin() || ehAdminEmail(usuarioAtual?.email);
  const { configs, fonte, erroCarga, carregando: carregandoConfigs } = useConfigPlanos();

  const [abaAtiva, setAbaAtiva] = useState<'planos' | 'campanhas'>('planos');
  const [editaveis, setEditaveis] = useState<ConfigsPlanos | null>(null);
  const [salvandoPlano, setSalvandoPlano] = useState<PlanoIdConfiguravel | null>(null);
  const [restaurando, setRestaurando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);

  // Campanhas
  const [campanhas, setCampanhas] = useState<CampanhaConvite[]>([]);
  const [carregandoCampanhas, setCarregandoCampanhas] = useState(false);
  const [criandoCampanha, setCriandoCampanha] = useState(false);
  const [copiadoCodigo, setCopiadoCodigo] = useState<string | null>(null);
  const [resgatesAbertos, setResgatesAbertos] = useState<string | null>(null);
  const [resgates, setResgates] = useState<Record<string, ResgateConvite[]>>({});

  const [novaNome, setNovaNome] = useState('Acesso das alunas — 7 dias grátis');
  const [novaDias, setNovaDias] = useState(7);
  const [novaVagas, setNovaVagas] = useState(15);
  const [novaLimite, setNovaLimite] = useState(10);
  const [novaIlimitado, setNovaIlimitado] = useState(false);
  const [novaRecursos, setNovaRecursos] = useState<RecursosPlano>({
    ...CONFIG_PLANOS_PADRAO.degustacao.recursos
  });
  const [novaResgatarAte, setNovaResgatarAte] = useState('');
  const [novaAtiva, setNovaAtiva] = useState(true);

  // Ao abrir, copia a config vigente para edição local
  useEffect(() => {
    if (isOpen) {
      setEditaveis({
        degustacao: clonarConfigPlano(configs.degustacao),
        mensal: clonarConfigPlano(configs.mensal),
        anual: clonarConfigPlano(configs.anual)
      });
      setMensagem(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const carregarCampanhas = useCallback(async () => {
    setCarregandoCampanhas(true);
    try {
      setCampanhas(await listarCampanhasAdmin());
    } catch (erro: any) {
      setMensagem({ tipo: 'erro', texto: erro?.message || 'Erro ao carregar as campanhas.' });
    } finally {
      setCarregandoCampanhas(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && ehAdmin && abaAtiva === 'campanhas') {
      carregarCampanhas();
    }
  }, [isOpen, ehAdmin, abaAtiva, carregarCampanhas]);

  if (!isOpen) return null;

  const atualizarPlano = (planoId: PlanoIdConfiguravel, mudanca: Partial<ConfigPlano>) => {
    setEditaveis((atual) =>
      atual ? { ...atual, [planoId]: { ...atual[planoId], ...mudanca } } : atual
    );
  };

  const atualizarRecursoPlano = (
    planoId: PlanoIdConfiguravel,
    campo: keyof RecursosPlano,
    valor: boolean | number
  ) => {
    setEditaveis((atual) =>
      atual
        ? {
            ...atual,
            [planoId]: {
              ...atual[planoId],
              recursos: { ...atual[planoId].recursos, [campo]: valor }
            }
          }
        : atual
    );
  };

  const salvarPlano = async (planoId: PlanoIdConfiguravel) => {
    if (!editaveis) return;
    const config = editaveis[planoId];
    if (!config.nome.trim() || !(config.preco >= 0) || !(config.diasValidade >= 1)) {
      setMensagem({ tipo: 'erro', texto: 'Confira nome, preço e dias de validade do plano.' });
      return;
    }
    setSalvandoPlano(planoId);
    setMensagem(null);
    try {
      await salvarConfigPlano(planoId, config);
      setMensagem({
        tipo: 'sucesso',
        texto: `${config.nome} salvo no banco e já valendo para todos os usuários.`
      });
    } catch (erro: any) {
      setMensagem({
        tipo: 'erro',
        texto: erro?.message || 'Não foi possível salvar. Nada foi alterado.'
      });
    } finally {
      setSalvandoPlano(null);
    }
  };

  const restaurarPadroes = async () => {
    if (!window.confirm('Restaurar os três planos para os valores padrão do sistema?')) return;
    setRestaurando(true);
    setMensagem(null);
    try {
      const padroes = await restaurarConfigPlanosPadrao();
      setEditaveis({
        degustacao: clonarConfigPlano(padroes.degustacao),
        mensal: clonarConfigPlano(padroes.mensal),
        anual: clonarConfigPlano(padroes.anual)
      });
      setMensagem({ tipo: 'sucesso', texto: 'Planos restaurados para os padrões e salvos no banco.' });
    } catch (erro: any) {
      setMensagem({ tipo: 'erro', texto: erro?.message || 'Não foi possível restaurar os padrões.' });
    } finally {
      setRestaurando(false);
    }
  };

  const criarCampanha = async () => {
    if (!novaNome.trim()) {
      setMensagem({ tipo: 'erro', texto: 'Dê um nome para a campanha.' });
      return;
    }
    setCriandoCampanha(true);
    setMensagem(null);
    try {
      const campanha = await criarCampanhaAdmin({
        nome: novaNome.trim(),
        dias: Math.max(1, Math.round(novaDias) || 7),
        vagasTotal: Math.max(1, Math.round(novaVagas) || 15),
        limitePacientes: novaIlimitado ? null : Math.max(0, Math.round(novaLimite) || 0),
        recursos: novaRecursos,
        ativo: novaAtiva,
        resgatarAte: novaResgatarAte ? new Date(novaResgatarAte).toISOString() : null
      });
      setCampanhas((atual) => [campanha, ...atual]);
      setMensagem({
        tipo: 'sucesso',
        texto: `Campanha criada. Link pronto para copiar: ${linkDaCampanha(campanha.codigo)}`
      });
    } catch (erro: any) {
      setMensagem({ tipo: 'erro', texto: erro?.message || 'Não foi possível criar a campanha.' });
    } finally {
      setCriandoCampanha(false);
    }
  };

  const alternarAtiva = async (campanha: CampanhaConvite) => {
    setMensagem(null);
    try {
      const atualizada = await definirCampanhaAtivaAdmin(campanha.codigo, !campanha.ativo);
      setCampanhas((atual) => atual.map((c) => (c.codigo === atualizada.codigo ? atualizada : c)));
      setMensagem({
        tipo: 'sucesso',
        texto: atualizada.ativo ? 'Campanha reativada.' : 'Campanha pausada. O link não aceita novos resgates.'
      });
    } catch (erro: any) {
      setMensagem({ tipo: 'erro', texto: erro?.message || 'Não foi possível alterar a campanha.' });
    }
  };

  const copiarLink = async (codigo: string) => {
    try {
      await navigator.clipboard.writeText(linkDaCampanha(codigo));
      setCopiadoCodigo(codigo);
      setTimeout(() => setCopiadoCodigo(null), 2500);
    } catch {
      setMensagem({ tipo: 'erro', texto: `Copie manualmente: ${linkDaCampanha(codigo)}` });
    }
  };

  const alternarResgates = async (codigo: string) => {
    if (resgatesAbertos === codigo) {
      setResgatesAbertos(null);
      return;
    }
    setResgatesAbertos(codigo);
    if (!resgates[codigo]) {
      try {
        const lista = await listarResgatesAdmin(codigo);
        setResgates((atual) => ({ ...atual, [codigo]: lista }));
      } catch (erro: any) {
        setMensagem({ tipo: 'erro', texto: erro?.message || 'Erro ao carregar quem resgatou.' });
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-white dark:bg-slate-900 border border-teal-200/60 dark:border-teal-500/20 rounded-3xl w-full max-w-5xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-6 py-4 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                Configurações de Planos
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                O que cada plano inclui, limites e links de acesso — só administradores veem esta área.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!ehAdmin ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400 flex flex-col items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-teal-600" />
            Esta área é exclusiva de administradores.
          </div>
        ) : (
          <>
            {/* Abas */}
            <div className="px-6 pt-3 border-b border-slate-200/70 dark:border-slate-800 flex items-center gap-2 bg-slate-50/50 dark:bg-slate-900/40 overflow-x-auto">
              <button
                onClick={() => setAbaAtiva('planos')}
                className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  abaAtiva === 'planos'
                    ? 'border-teal-600 text-teal-700 dark:text-teal-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Settings className="w-4 h-4" />
                Planos e limites
              </button>
              <button
                onClick={() => setAbaAtiva('campanhas')}
                className={`px-4 py-2.5 text-xs font-semibold rounded-t-xl border-b-2 transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  abaAtiva === 'campanhas'
                    ? 'border-teal-600 text-teal-700 dark:text-teal-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Link2 className="w-4 h-4" />
                Links de Acesso / Campanhas
              </button>
            </div>

            {mensagem && (
              <div
                className={`mx-6 mt-4 p-3 rounded-2xl border text-xs flex items-center gap-2 ${
                  mensagem.tipo === 'sucesso'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/40 text-rose-800 dark:text-rose-300'
                }`}
              >
                {mensagem.tipo === 'sucesso' ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span className="break-all">{mensagem.texto}</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {abaAtiva === 'planos' ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
                      {fonte === 'banco'
                        ? 'Valores carregados do banco de dados. Ao salvar, passam a valer para todos os usuários.'
                        : 'Ainda não há configuração salva no banco: estão valendo os padrões do sistema. Salve um plano para gravar.'}
                      {erroCarga ? ` ${erroCarga}` : ''}
                    </p>
                    <button
                      onClick={restaurarPadroes}
                      disabled={restaurando}
                      className="shrink-0 px-4 py-2 rounded-xl glass-button text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {restaurando ? 'Restaurando...' : 'Restaurar padrões'}
                    </button>
                  </div>

                  {carregandoConfigs || !editaveis ? (
                    <div className="py-12 text-center text-slate-400 text-xs flex flex-col items-center gap-3">
                      <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                      <span>Carregando configurações de planos...</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                      {PLANOS_CONFIGURAVEIS.map((planoId) => {
                        const config = editaveis[planoId];
                        return (
                          <div
                            key={planoId}
                            className="glass-card rounded-3xl border border-teal-200/70 dark:border-teal-500/20 p-5 space-y-4"
                          >
                            <div>
                              <label className={classeRotulo}>Nome do plano</label>
                              <input
                                className={classeInput}
                                value={config.nome}
                                onChange={(e) => atualizarPlano(planoId, { nome: e.target.value })}
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className={classeRotulo}>
                                  Preço do ciclo (R$){planoId === 'anual' ? ' — total do ano' : ''}
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  className={classeInput}
                                  value={config.preco}
                                  onChange={(e) =>
                                    atualizarPlano(planoId, { preco: Number(e.target.value) })
                                  }
                                />
                              </div>
                              <div>
                                <label className={classeRotulo}>Dias de validade</label>
                                <input
                                  type="number"
                                  min={1}
                                  className={classeInput}
                                  value={config.diasValidade}
                                  onChange={(e) =>
                                    atualizarPlano(planoId, { diasValidade: Number(e.target.value) })
                                  }
                                />
                              </div>
                            </div>

                            <div>
                              <label className={classeRotulo}>Limite de pacientes</label>
                              <div className="flex items-center gap-3">
                                <input
                                  type="number"
                                  min={0}
                                  className={classeInput}
                                  disabled={config.limitePacientes === null}
                                  value={config.limitePacientes ?? ''}
                                  placeholder="Ilimitado"
                                  onChange={(e) =>
                                    atualizarPlano(planoId, {
                                      limitePacientes: Math.max(0, Math.round(Number(e.target.value)) || 0)
                                    })
                                  }
                                />
                                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer">
                                  <input
                                    type="checkbox"
                                    className="accent-teal-600 w-4 h-4"
                                    checked={config.limitePacientes === null}
                                    onChange={(e) =>
                                      atualizarPlano(planoId, {
                                        limitePacientes: e.target.checked ? null : 10
                                      })
                                    }
                                  />
                                  Ilimitado
                                </label>
                              </div>
                            </div>

                            <div className="space-y-2">
                              <span className={classeRotulo}>O que este plano inclui</span>
                              {ROTULOS_RECURSOS.map(({ campo, rotulo }) => (
                                <Interruptor
                                  key={campo}
                                  rotulo={rotulo}
                                  ligado={config.recursos[campo]}
                                  onAlternar={(ligado) => atualizarRecursoPlano(planoId, campo, ligado)}
                                />
                              ))}
                              <div>
                                <label className={classeRotulo}>Leituras de IA por mês</label>
                                <input
                                  type="number"
                                  min={0}
                                  className={classeInput}
                                  value={config.recursos.limiteIaMes}
                                  onChange={(e) =>
                                    atualizarRecursoPlano(
                                      planoId,
                                      'limiteIaMes',
                                      Math.max(0, Math.round(Number(e.target.value)) || 0)
                                    )
                                  }
                                />
                              </div>
                            </div>

                            <button
                              onClick={() => salvarPlano(planoId)}
                              disabled={salvandoPlano === planoId}
                              className="w-full py-3 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                            >
                              <Save className="w-4 h-4" />
                              {salvandoPlano === planoId ? 'Salvando no banco...' : `Salvar ${config.nome}`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-400">
                    Atenção: mudar o preço aqui muda o que o app exibe e os limites aplicados, mas o valor
                    cobrado no checkout da Kiwify continua o da oferta lá. Mantenha os dois iguais.
                  </p>
                </>
              ) : (
                <>
                  {/* Criar campanha */}
                  <div className="glass-card rounded-3xl border border-teal-200/70 dark:border-teal-500/20 p-5 space-y-4">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-teal-600" />
                      Nova campanha de link único
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Um link só para enviar a todas: cada conta resgata uma vez, a vaga é consumida na
                      hora e o link fecha sozinho quando as vagas acabam.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="sm:col-span-2">
                        <label className={classeRotulo}>Nome da campanha</label>
                        <input
                          className={classeInput}
                          value={novaNome}
                          onChange={(e) => setNovaNome(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className={classeRotulo}>Dias grátis</label>
                        <input
                          type="number"
                          min={1}
                          className={classeInput}
                          value={novaDias}
                          onChange={(e) => setNovaDias(Number(e.target.value))}
                        />
                      </div>
                      <div>
                        <label className={classeRotulo}>Vagas</label>
                        <input
                          type="number"
                          min={1}
                          className={classeInput}
                          value={novaVagas}
                          onChange={(e) => setNovaVagas(Number(e.target.value))}
                        />
                      </div>
                      <div>
                        <label className={classeRotulo}>Limite de pacientes</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            className={classeInput}
                            disabled={novaIlimitado}
                            value={novaIlimitado ? '' : novaLimite}
                            placeholder="Ilimitado"
                            onChange={(e) => setNovaLimite(Number(e.target.value))}
                          />
                          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer">
                            <input
                              type="checkbox"
                              className="accent-teal-600 w-4 h-4"
                              checked={novaIlimitado}
                              onChange={(e) => setNovaIlimitado(e.target.checked)}
                            />
                            Ilimitado
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className={classeRotulo}>Resgatar até (opcional)</label>
                        <input
                          type="datetime-local"
                          className={classeInput}
                          value={novaResgatarAte}
                          onChange={(e) => setNovaResgatarAte(e.target.value)}
                        />
                      </div>
                      <div className="flex items-end pb-1">
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            className="accent-teal-600 w-4 h-4"
                            checked={novaAtiva}
                            onChange={(e) => setNovaAtiva(e.target.checked)}
                          />
                          Começar ativa
                        </label>
                      </div>
                    </div>
                    <div>
                      <span className={classeRotulo}>Recursos liberados na campanha</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ROTULOS_RECURSOS.map(({ campo, rotulo }) => (
                          <Interruptor
                            key={campo}
                            rotulo={rotulo}
                            ligado={novaRecursos[campo]}
                            onAlternar={(ligado) =>
                              setNovaRecursos((atual) => ({ ...atual, [campo]: ligado }))
                            }
                          />
                        ))}
                        <div>
                          <label className={classeRotulo}>Leituras de IA por mês</label>
                          <input
                            type="number"
                            min={0}
                            className={classeInput}
                            value={novaRecursos.limiteIaMes}
                            onChange={(e) =>
                              setNovaRecursos((atual) => ({
                                ...atual,
                                limiteIaMes: Math.max(0, Math.round(Number(e.target.value)) || 0)
                              }))
                            }
                          />
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={criarCampanha}
                      disabled={criandoCampanha}
                      className="px-5 py-3 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Link2 className="w-4 h-4" />
                      {criandoCampanha ? 'Criando campanha...' : 'Criar campanha e gerar link'}
                    </button>
                  </div>

                  {/* Lista de campanhas */}
                  {carregandoCampanhas ? (
                    <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-3">
                      <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                      <span>Carregando campanhas...</span>
                    </div>
                  ) : campanhas.length === 0 ? (
                    <div className="py-10 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-center text-xs text-slate-400">
                      Nenhuma campanha criada ainda.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {campanhas.map((campanha) => (
                        <div
                          key={campanha.codigo}
                          className="glass-card rounded-3xl border border-slate-200/80 dark:border-white/10 p-5 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                                {campanha.nome}
                              </h4>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                                <span className="flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5" />
                                  {campanha.vagasUsadas}/{campanha.vagasTotal} vagas usadas ·{' '}
                                  {campanha.vagasRestantes} restantes
                                </span>
                                <span>{campanha.dias} dias grátis</span>
                                <span>
                                  Limite:{' '}
                                  {campanha.limitePacientes === null
                                    ? 'pacientes ilimitados'
                                    : `${campanha.limitePacientes} pacientes`}
                                </span>
                                {campanha.resgatarAte && (
                                  <span className="flex items-center gap-1">
                                    <Calendar className="w-3.5 h-3.5" />
                                    Resgatar até {formatarDataHora(campanha.resgatarAte)}
                                  </span>
                                )}
                              </p>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider self-start ${
                                campanha.ativo
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {campanha.ativo ? 'Ativa' : 'Pausada'}
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              readOnly
                              value={linkDaCampanha(campanha.codigo)}
                              className={`${classeInput} font-mono text-xs`}
                              onFocus={(e) => e.target.select()}
                            />
                            <button
                              onClick={() => copiarLink(campanha.codigo)}
                              className="shrink-0 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                            >
                              {copiadoCodigo === campanha.codigo ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                              {copiadoCodigo === campanha.codigo ? 'Copiado!' : 'Copiar link'}
                            </button>
                            <button
                              onClick={() => alternarAtiva(campanha)}
                              className="shrink-0 px-4 py-2 rounded-xl glass-button text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              {campanha.ativo ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                              {campanha.ativo ? 'Pausar' : 'Reativar'}
                            </button>
                            <button
                              onClick={() => alternarResgates(campanha.codigo)}
                              className="shrink-0 px-4 py-2 rounded-xl glass-button text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              Quem resgatou
                              {resgatesAbertos === campanha.codigo ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>

                          {resgatesAbertos === campanha.codigo && (
                            <div className="border-t border-slate-200/60 dark:border-white/[0.08] pt-3">
                              {!resgates[campanha.codigo] ? (
                                <p className="text-xs text-slate-400">Carregando resgates...</p>
                              ) : resgates[campanha.codigo].length === 0 ? (
                                <p className="text-xs text-slate-400">Ninguém resgatou ainda.</p>
                              ) : (
                                <ul className="space-y-1.5">
                                  {resgates[campanha.codigo].map((resgate) => (
                                    <li
                                      key={resgate.uid}
                                      className="text-xs text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row sm:justify-between gap-0.5"
                                    >
                                      <span>
                                        <strong className="text-slate-900 dark:text-white">
                                          {resgate.nome || 'Sem nome'}
                                        </strong>{' '}
                                        · {resgate.email}
                                      </span>
                                      <span className="text-slate-400">
                                        Resgatou em {formatarDataHora(resgate.resgatadoEm)} · vence{' '}
                                        {formatarDataHora(resgate.validade)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
