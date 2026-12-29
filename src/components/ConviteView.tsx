import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  X,
  Sparkles,
  Users,
  Calendar,
  Lock,
  AlertCircle,
  CheckCircle2,
  ChevronRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  buscarCampanhaPublica,
  resgatarConvite,
  guardarConvitePendente,
  limparConvitePendente,
  ErroCampanha,
  ERROS_DEFINITIVOS_CONVITE
} from '../services/campanhasService';
import { CampanhaPublica, ResultadoResgate } from '../types/campanha';

interface ConviteViewProps {
  codigo: string;
  onEntrar: () => void;
  onIrParaPainel: () => void;
  onNavegarParaPlanos: () => void;
}

const ROTULOS: { campo: string; rotulo: string }[] = [
  { campo: 'atlas', rotulo: 'Atlas Clínico HD' },
  { campo: 'portalPaciente', rotulo: 'Portal do Paciente' },
  { campo: 'examesManual', rotulo: 'Exames laboratoriais' },
  { campo: 'examesIa', rotulo: 'Leitura de laudos por IA' },
  { campo: 'comparadorAvancado', rotulo: 'Comparador Antes & Depois' },
  { campo: 'laudoSemMarca', rotulo: 'Laudos em PDF sem marca' },
  { campo: 'modelosPersonalizados', rotulo: 'Modelos personalizados de anamnese' },
  { campo: 'suportePrioritario', rotulo: 'Suporte prioritário' }
];

export const ConviteView: React.FC<ConviteViewProps> = ({
  codigo,
  onEntrar,
  onIrParaPainel,
  onNavegarParaPlanos
}) => {
  const { estaAutenticado, usuarioAtual, recarregarPerfil } = useAuth();
  const [campanha, setCampanha] = useState<CampanhaPublica | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [resgatando, setResgatando] = useState(false);
  const [sucesso, setSucesso] = useState<ResultadoResgate | null>(null);
  const [erro, setErro] = useState<{ mensagem: string; codigoErro: string } | null>(null);
  const tentativaRef = useRef<string | null>(null);

  // Guarda o código para resgatar depois do login/cadastro, se precisar
  useEffect(() => {
    if (codigo) guardarConvitePendente(codigo);
  }, [codigo]);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    buscarCampanhaPublica(codigo)
      .then((dados) => {
        if (ativo) setCampanha(dados);
      })
      .catch((e: any) => {
        if (!ativo) return;
        const codigoErro = e instanceof ErroCampanha ? e.codigoErro : 'erro_servidor';
        setErro({ mensagem: e?.message || 'Não foi possível carregar este convite.', codigoErro });
        if (ERROS_DEFINITIVOS_CONVITE.has(codigoErro)) limparConvitePendente();
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [codigo]);

  // Já logada e campanha ativa: resgata automaticamente, uma vez
  useEffect(() => {
    if (!estaAutenticado || !usuarioAtual || !campanha || campanha.estado !== 'ativa') return;
    const chave = `${codigo}:${usuarioAtual.uid}`;
    if (tentativaRef.current === chave || sucesso || erro) return;
    tentativaRef.current = chave;
    setResgatando(true);
    resgatarConvite(codigo)
      .then(async (resultado) => {
        limparConvitePendente();
        setSucesso(resultado);
        try {
          await recarregarPerfil();
        } catch {}
      })
      .catch((e: any) => {
        const codigoErro = e instanceof ErroCampanha ? e.codigoErro : 'erro_servidor';
        setErro({ mensagem: e?.message || 'Não foi possível resgatar o convite.', codigoErro });
        if (ERROS_DEFINITIVOS_CONVITE.has(codigoErro)) limparConvitePendente();
      })
      .finally(() => setResgatando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estaAutenticado, usuarioAtual?.uid, campanha?.estado, codigo]);

  // Sucesso ou erro definitivo (ex.: já tem plano ativo): vai direto ao painel,
  // sem ficar preso no spinner da página do convite
  useEffect(() => {
    if (!estaAutenticado) return;
    if (sucesso) {
      onIrParaPainel();
      return;
    }
    if (erro && ERROS_DEFINITIVOS_CONVITE.has(erro.codigoErro)) {
      onIrParaPainel();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estaAutenticado, sucesso, erro]);

  const estadoBloqueado = campanha && campanha.estado !== 'ativa';
  const textoEstado =
    campanha?.estado === 'esgotada'
      ? 'As vagas deste convite já foram todas preenchidas.'
      : campanha?.estado === 'pausada'
        ? 'Este convite está pausado no momento.'
        : campanha?.estado === 'expirada'
          ? 'O prazo para resgatar este convite terminou.'
          : null;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 font-sans">
      <div className="w-full max-w-lg glass-card rounded-3xl border border-teal-200/70 dark:border-teal-500/20 p-6 sm:p-8 space-y-6 animate-fadeIn">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl overflow-hidden border border-teal-600/30 bg-[#0294a5] shrink-0">
            <img src="/logo.png" alt="TricoCalazans" className="w-full h-full object-cover" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
              TricoCalazans
            </h1>
            <p className="text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
              Convite de acesso à plataforma
            </p>
          </div>
        </div>

        {carregando ? (
          <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-3">
            <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
            <span>Carregando seu convite...</span>
          </div>
        ) : sucesso ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Acesso liberado por {sucesso.dias} dias!
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {sucesso.nomeCampanha} · válido até{' '}
                {new Date(sucesso.validade).toLocaleDateString('pt-BR')}. Seus dados ficam salvos
                mesmo depois do período gratuito.
              </p>
            </div>
            <button
              onClick={onIrParaPainel}
              className="w-full py-3.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              Entrar na plataforma
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : erro && !campanha ? (
          <div className="space-y-4 text-center">
            <AlertCircle className="w-12 h-12 text-amber-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{erro.mensagem}</p>
            <button
              onClick={onNavegarParaPlanos}
              className="w-full py-3.5 rounded-2xl glass-button text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
            >
              Conhecer os planos
            </button>
          </div>
        ) : campanha ? (
          <>
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/15 text-teal-800 dark:text-teal-300 text-[11px] font-bold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                {campanha.dias} dias grátis, sem pagar nada
              </span>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                {campanha.nome}
              </h2>
              <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300">
                  <Users className="w-3.5 h-3.5 text-teal-600" />
                  {campanha.vagasRestantes} de {campanha.vagasTotal} vagas restantes
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300">
                  {campanha.limitePacientes === null
                    ? 'Pacientes ilimitados'
                    : `Até ${campanha.limitePacientes} pacientes`}
                </span>
                {campanha.resgatarAte && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-300">
                    <Calendar className="w-3.5 h-3.5 text-teal-600" />
                    Resgate até {new Date(campanha.resgatarAte).toLocaleDateString('pt-BR')}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                O que você pode usar
              </span>
              {ROTULOS.map(({ campo, rotulo }) => {
                const incluso = (campanha.recursos as any)[campo] === true;
                return (
                  <div key={campo} className="flex items-start gap-2.5">
                    {incluso ? (
                      <span className="w-4 h-4 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="w-3 h-3 stroke-[2.5]" />
                      </span>
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                        <X className="w-3 h-3 stroke-[2.5]" />
                      </span>
                    )}
                    <span className={incluso ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 line-through'}>
                      {rotulo}
                    </span>
                  </div>
                );
              })}
            </div>

            {erro && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{erro.mensagem}</span>
              </div>
            )}

            {estadoBloqueado ? (
              <div className="space-y-3">
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs font-semibold text-amber-900 dark:text-amber-200 text-center">
                  {textoEstado}
                </div>
                <button
                  onClick={onNavegarParaPlanos}
                  className="w-full py-3.5 rounded-2xl glass-button text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
                >
                  Conhecer os planos
                </button>
              </div>
            ) : estaAutenticado && erro ? (
                <button
                  onClick={onIrParaPainel}
                  className="w-full py-3.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  Entrar na plataforma
                </button>
              ) : estaAutenticado ? (
              <div className="py-4 text-center text-slate-400 text-xs flex flex-col items-center gap-3">
                <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                <span>{resgatando ? 'Liberando seu acesso...' : 'Preparando seu acesso...'}</span>
              </div>
            ) : (
              <div className="space-y-3">
                <button
                  onClick={onEntrar}
                  className="w-full py-3.5 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  Criar conta grátis e ativar
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={onEntrar}
                  className="w-full py-3 rounded-2xl glass-button text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
                >
                  Já tenho conta — entrar
                </button>
                <p className="text-[11px] text-slate-400 text-center">
                  Ao criar a conta por este link, sua vaga é reservada e os {campanha.dias} dias
                  começam a contar da ativação.
                </p>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};
