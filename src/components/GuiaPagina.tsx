import React, { useState } from 'react';
import { HelpCircle, X, Check } from 'lucide-react';

const GUIAS: Record<string, { titulo: string; passos: string[] }> = {
  painel: { titulo: 'Painel', passos: [
    'Aqui você vê o resumo do seu consultório: pacientes, sessões e seu plano.',
    'Use os atalhos para ir direto à bancada, à agenda ou aos pacientes.',
    'Se o plano estiver vencendo, o aviso aparece aqui primeiro.',
  ]},
  pacientes: { titulo: 'Pacientes', passos: [
    'Na recepção, cadastre só nome, telefone e nascimento. A paciente entra na fila de hoje.',
    'Abra a consulta da paciente para preencher a anamnese completa.',
    'Dentro da consulta você registra fotos, contagem e laudo.',
    'Ao finalizar, salve e saia: o prontuário fica guardado e a fila destrava para a próxima.',
  ]},
  calendario: { titulo: 'Agenda', passos: [
    'Toque em um horário livre para marcar a consulta.',
    'Escolha a paciente e o tipo de atendimento.',
    'No dia, abra a consulta direto da agenda para começar o atendimento.',
  ]},
  anamnese: { titulo: 'Anamnese', passos: [
    'Preencha com a paciente ao lado: queixa, histórico, medicamentos e hábitos.',
    'Os campos vazios são intencionais: nada vem pré-preenchido de outra paciente.',
    'Salve antes de sair. A anamnese fica dentro da consulta aberta.',
  ]},
  captura: { titulo: 'Bancada de Tricoscopia', passos: [
    'Escolha a paciente e a região do couro cabeludo.',
    'Fotografe com o tricoscópio na câmera ao vivo ou envie a foto do aparelho. Se já houver sessão anterior da mesma área, a foto antiga aparece transparente para você alinhar o enquadramento.',
    'Informe a área do campo uma vez: ela fica salva para as próximas sessões.',
    'Marque cada unidade folicular: 1, 2 ou 3 fios, ou óstio vazio. O sistema calcula total, média e densidade.',
    'Salve e confira a confirmação verde: ela só aparece quando gravou no banco.',
  ]},
  comparador: { titulo: 'Comparador', passos: [
    'Escolha a foto de antes e a de hoje, da mesma região.',
    'Confira fios, unidades foliculares, óstios vazios e densidade em fios/cm².',
    'Se aparecer o aviso de sessões não comparáveis, a área ou o campo foram diferentes: os números são referência, não evolução.',
    'Gere o PDF ou envie pelo WhatsApp para a paciente acompanhar.',
  ]},
  atlas: { titulo: 'Atlas Clínico', passos: [
    'Busque pelo achado que você viu na tricoscopia.',
    'Compare a imagem de referência com a da sua paciente.',
    'Use como apoio visual na explicação para a paciente. Não substitui seu julgamento clínico.',
  ]},
  planos: { titulo: 'Planos & Assinatura', passos: [
    'Aqui você vê seu plano atual, vencimento e limites.',
    'Para assinar ou trocar de plano, toque no botão do plano: o pagamento é na Kiwify, Pix ou cartão.',
    'Pagou com o mesmo e-mail da conta? O plano libera sozinho ao entrar. Se não liberar, saia e entre de novo.',
  ]},
  perfil: { titulo: 'Meu Perfil', passos: [
    'Confira nome, clínica e logo: a logo aparece nos seus laudos em PDF.',
    'Mantenha o e-mail da conta igual ao usado na compra do plano.',
  ]},
};

export const GuiaPagina: React.FC<{ telaAtiva: string }> = ({ telaAtiva }) => {
  const [aberto, setAberto] = useState(false);
  const guia = GUIAS[telaAtiva];
  if (!guia) return null;
  return (
    <>
      <button
        onClick={() => setAberto(true)}
        aria-label={`Guia de uso: ${guia.titulo}`}
        className="fixed bottom-16 right-5 z-[60] flex items-center gap-1.5 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold pl-3 pr-4 py-3 rounded-full shadow-lg shadow-teal-700/30 active:scale-95 transition-all"
      >
        <HelpCircle className="w-5 h-5" />
        Guia
      </button>
      {aberto && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-3" onClick={() => setAberto(false)}>
          <div className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-md p-5 space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">Guia desta página</p>
                <h3 className="text-lg font-extrabold text-stone-900 dark:text-slate-100">{guia.titulo}</h3>
              </div>
              <button onClick={() => setAberto(false)} className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-slate-200" aria-label="Fechar guia">
                <X className="w-5 h-5" />
              </button>
            </div>
            <ol className="space-y-3">
              {guia.passos.map((passo, i) => (
                <li key={i} className="flex gap-3 text-sm text-stone-700 dark:text-slate-300 leading-relaxed">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-teal-700 text-white text-xs font-extrabold flex items-center justify-center">{i + 1}</span>
                  <span>{passo}</span>
                </li>
              ))}
            </ol>
            <button onClick={() => setAberto(false)} className="w-full py-3 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold flex items-center justify-center gap-2">
              <Check className="w-4 h-4" /> Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};
