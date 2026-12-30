import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  updatePassword,
  updateProfile,
  sendPasswordResetEmail,
  User as FirebaseUser
} from 'firebase/auth';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { UsuarioProfissional } from '../types/usuario';
import { PlanoId, CicloCobranca, MetodoPagamento } from '../types/assinatura';
import { ehAdminEmail } from '../config/admins';
import { ehPlanoConfiguravel, planoExpirado } from '../config/configPlanosBase';
import { obterConfigPlanosCache } from '../services/configPlanosService';

const LOCAL_STORAGE_AUTH_KEY = 'trico_auth_user_active_v1';

export interface CadastroProfissionalDTO {
  nome: string;
  email: string;
  senha: string;
  titulo?: string;
  registro?: string;
  clinica?: string;
  telefone?: string;
}

interface AuthContextType {
  usuarioAtual: UsuarioProfissional | null;
  estaAutenticado: boolean;
  carregandoAuth: boolean;
  loginComEmailESenha: (email: string, senha: string) => Promise<UsuarioProfissional>;
  cadastrarComEmailESenha: (dados: CadastroProfissionalDTO) => Promise<UsuarioProfissional>;
  loginComGoogle: () => Promise<UsuarioProfissional>;
  atualizarPerfil: (dados: Partial<UsuarioProfissional>) => Promise<void>;
  recarregarPerfil: () => Promise<UsuarioProfissional | null>;
  atualizarAssinatura: (planoId: PlanoId, ciclo: CicloCobranca, metodo: MetodoPagamento) => Promise<void>;
  alterarSenha: (novaSenha: string) => Promise<{ sucesso: boolean; mensagem: string }>;
  enviarEmailRedefinicao: (email: string) => Promise<{ sucesso: boolean; mensagem: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Assinatura Kiwify pendente (gravada pelo webhook em
 * assinaturas_pendentes/{email}) só é aplicada se estiver ativa e não
 * rebaixar um plano vigente melhor: aplica quando a validade pendente é
 * maior que a atual, ou o plano atual está expirado/cancelado, é gratuito
 * ou é trial de convite das alunas. Pendente cancelada nunca é aplicada
 * sobre plano vigente (limitação conhecida do cancelamento sem servidor
 * com credencial — o acesso continua até vencer).
 */
function deveAplicarAssinaturaPendente(perfil: UsuarioProfissional | null, pendente: any): boolean {
  if (!pendente || pendente.planoStatus !== 'ativo') return false;
  if (!ehPlanoConfiguravel(String(pendente.planoId || '').toLowerCase())) return false;
  const validadePendente = pendente.planoValidade ? new Date(pendente.planoValidade).getTime() : NaN;
  if (!Number.isFinite(validadePendente) || validadePendente <= Date.now()) return false;
  if (!perfil) return true;
  if (perfil.planoMetodo === 'convite') return true;
  if (!perfil.planoId || perfil.planoId === 'gratuito') return true;
  if (perfil.planoStatus === 'expirado' || perfil.planoStatus === 'cancelado') return true;
  if (planoExpirado(perfil)) return true;
  const validadeAtual = perfil.planoValidade ? new Date(perfil.planoValidade).getTime() : NaN;
  if (!Number.isFinite(validadeAtual)) return false; // vigente sem validade: não rebaixa
  return validadePendente > validadeAtual;
}

/** Campos do plano pago; limpa o snapshot do convite para não limitar o plano pago. */
function camposAssinaturaPendente(pendente: any) {
  return {
    planoId: pendente.planoId,
    planoStatus: 'ativo' as const,
    planoCiclo: pendente.planoCiclo || 'mensal',
    planoMetodo: 'kiwify' as const,
    planoValidade: pendente.planoValidade,
    campanhaCodigo: null,
    planoLimitePacientes: null,
    planoRecursos: null,
    updatedAt: new Date().toISOString()
  };
}


export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [usuarioAtual, setUsuarioAtual] = useState<UsuarioProfissional | null>(() => {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const saved = window.localStorage.getItem(LOCAL_STORAGE_AUTH_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      // Corrige sessão local de contas antigas ou administradores vitalícios
      if (parsed) {
        if (ehAdminEmail(parsed.email)) {
          parsed.planoId = 'master';
          parsed.planoStatus = 'ativo';
          parsed.planoCiclo = 'anual';
          parsed.planoMetodo = 'admin_vitalicio';
          window.localStorage.setItem(LOCAL_STORAGE_AUTH_KEY, JSON.stringify(parsed));
        } else if (!parsed.planoId || (parsed.planoId === 'anual' && parsed.planoStatus === 'trial' && !parsed.planoMetodo)) {
          parsed.planoId = 'gratuito';
          parsed.planoCiclo = 'mensal';
          window.localStorage.setItem(LOCAL_STORAGE_AUTH_KEY, JSON.stringify(parsed));
        }
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [carregandoAuth, setCarregandoAuth] = useState<boolean>(true);

  // Sincronizar estado com localStorage
  const salvarUsuarioLocal = (user: UsuarioProfissional | null) => {
    setUsuarioAtual(user);
    if (typeof window !== 'undefined' && window.localStorage) {
      if (user) {
        window.localStorage.setItem(LOCAL_STORAGE_AUTH_KEY, JSON.stringify(user));
      } else {
        window.localStorage.removeItem(LOCAL_STORAGE_AUTH_KEY);
      }
    }
  };

  // Plano vencido: marca planoStatus='expirado' no banco e no estado local,
  // sem apagar planoId/validade nem os dados. Renovação (webhook) volta
  // para 'ativo' com validade futura e reativa o acesso.
  const aplicarExpiracao = async (perfil: UsuarioProfissional): Promise<UsuarioProfissional> => {
    if (!planoExpirado(perfil) || perfil.planoStatus === 'expirado') return perfil;
    const atualizado: UsuarioProfissional = {
      ...perfil,
      planoStatus: 'expirado',
      updatedAt: new Date().toISOString()
    };
    try {
      await setDoc(
        doc(db, 'usuarios_profissionais', perfil.uid),
        { planoStatus: 'expirado', updatedAt: atualizado.updatedAt },
        { merge: true }
      );
    } catch (err) {
      // Os gates já bloqueiam pela validade; a persistência é o registro.
      console.warn('Não foi possível registrar a expiração do plano no banco:', err);
    }
    return atualizado;
  };

  // Busca a assinatura Kiwify pendente do e-mail (resgate do pagamento).
  const buscarAssinaturaPendente = async (email?: string | null) => {
    if (!email) return { pendente: null as any, pendenteRef: null as ReturnType<typeof doc> | null };
    const pendenteRef = doc(db, 'assinaturas_pendentes', email.toLowerCase().trim());
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      try {
        const snap = await getDoc(pendenteRef);
        return { pendente: snap.exists() ? snap.data() : null, pendenteRef };
      } catch (err) {
        // Nunca engolir o erro em silêncio: compra paga precisa resgatar.
        console.error('Erro ao buscar assinatura pendente (tentativa ' + (tentativa + 1) + '):', err);
        if (tentativa < 2) await new Promise(r => setTimeout(r, 1200));
      }
    }
    return { pendente: null as any, pendenteRef };
  };

  // Aplica a pendente sobre um perfil existente e só apaga a pendente
  // depois de gravar o plano no perfil. Usado em TODOS os caminhos de
  // entrada (sessão restaurada, login e-mail, Google, cadastro): antes
  // só o observador de sessão resgatava, e a função de login sobrescrevia
  // o estado/perfil com o plano gratuito por cima do resgate.
  const aplicarAssinaturaPendente = async (
    uid: string,
    perfil: UsuarioProfissional,
    pendente: any,
    pendenteRef: ReturnType<typeof doc> | null
  ): Promise<UsuarioProfissional> => {
    if (!deveAplicarAssinaturaPendente(perfil, pendente)) return perfil;
    const campos = camposAssinaturaPendente(pendente);
    await setDoc(doc(db, 'usuarios_profissionais', uid), campos, { merge: true });
    if (pendenteRef) {
      try { await deleteDoc(pendenteRef); } catch { }
    }
    return { ...perfil, ...campos };
  };

  // Monitorar Firebase Auth para garantir que apenas a sessão do usuário autenticado seja mantida
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const docRef = doc(db, 'usuarios_profissionais', fbUser.uid);
          const docSnap = await getDoc(docRef);

          // Verificar se há uma assinatura Kiwify recém-paga pendente para este e-mail
          const { pendente: assinaturaPendente, pendenteRef } = await buscarAssinaturaPendente(fbUser.email);

          const ehAdmin = ehAdminEmail(fbUser.email);

          if (docSnap.exists()) {
            let data = docSnap.data() as UsuarioProfissional;
            if (ehAdmin) {
              data = {
                ...data,
                planoId: 'master',
                planoStatus: 'ativo',
                planoCiclo: 'anual',
                planoMetodo: 'admin_vitalicio',
                updatedAt: new Date().toISOString()
              };
              try {
                await setDoc(docRef, {
                  planoId: 'master',
                  planoStatus: 'ativo',
                  planoCiclo: 'anual',
                  planoMetodo: 'admin_vitalicio'
                }, { merge: true });
              } catch {}
            } else if (deveAplicarAssinaturaPendente(data, assinaturaPendente)) {
              data = await aplicarAssinaturaPendente(fbUser.uid, data, assinaturaPendente, pendenteRef);
            } else if ((!data.planoId || (data.planoId === 'anual' && data.planoStatus === 'trial')) && !data.planoMetodo) {
              // Converte cadastros legados com plano anual automático para o modo gratuito
              data = {
                ...data,
                planoId: 'gratuito',
                planoStatus: 'trial',
                planoCiclo: 'mensal',
                updatedAt: new Date().toISOString()
              };
              try {
                await setDoc(docRef, { planoId: 'gratuito', planoCiclo: 'mensal' }, { merge: true });
              } catch {}
            }
            salvarUsuarioLocal(await aplicarExpiracao(data));
          } else {
            // Perfil inicial no Firestore vinculado estritamente ao UID do usuário autenticado
            const agora = new Date();
            const validadeTrial = new Date(agora);
            validadeTrial.setDate(validadeTrial.getDate() + 14);

            const nomePadrao = fbUser.displayName || (ehAdmin && fbUser.email?.toLowerCase().includes('damiana') ? 'Profa. Damiana Calazans' : (ehAdmin && fbUser.email?.toLowerCase().includes('keven') ? 'Dr. Keven Lucas' : assinaturaPendente?.nome || 'Especialista em Tricologia'));

            const novoPerfil: UsuarioProfissional = {
              uid: fbUser.uid,
              nome: nomePadrao,
              email: fbUser.email || '',
              titulo: ehAdmin ? (fbUser.email?.toLowerCase().includes('damiana') ? 'Especialista & Autora — TricoCalazans' : 'Administrador & Especialista Clínico') : 'Especialista em Tricoscopia & Saúde Capilar',
              registro: '',
              clinica: 'Consultório Clínico Particular',
              nomeDoEspaco: 'Consultório Clínico Particular',
              fotoUrl: fbUser.photoURL || undefined,
              planoId: ehAdmin ? 'master' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoId : 'gratuito'),
              planoStatus: ehAdmin ? 'ativo' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'ativo' : 'trial'),
              planoCiclo: ehAdmin ? 'anual' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? (assinaturaPendente.planoCiclo || 'mensal') : 'mensal'),
              planoIniciadoEm: agora.toISOString(),
              planoValidade: ehAdmin ? undefined : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoValidade : undefined),
              planoMetodo: ehAdmin ? 'admin_vitalicio' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'kiwify' : undefined),
              createdAt: agora.toISOString(),
              updatedAt: agora.toISOString()
            };
            await setDoc(docRef, novoPerfil);
            if (pendenteRef && deveAplicarAssinaturaPendente(null, assinaturaPendente)) {
              try { await deleteDoc(pendenteRef); } catch { }
            }
            salvarUsuarioLocal(await aplicarExpiracao(novoPerfil));
          }
        } catch (err) {
          console.warn('Aviso ao sincronizar perfil do Firestore:', err);
          const ehAdmin = ehAdminEmail(fbUser.email);
          const fallbackUser: UsuarioProfissional = {
            uid: fbUser.uid,
            nome: fbUser.displayName || (ehAdmin && fbUser.email?.toLowerCase().includes('damiana') ? 'Profa. Damiana Calazans' : 'Especialista'),
            email: fbUser.email || '',
            titulo: ehAdmin ? 'Especialista & Autora — TricoCalazans' : 'Especialista em Tricologia',
            clinica: 'Consultório Clínico',
            nomeDoEspaco: 'Consultório Clínico',
            planoId: ehAdmin ? 'master' : 'gratuito',
            planoStatus: ehAdmin ? 'ativo' : 'trial',
            planoCiclo: ehAdmin ? 'anual' : 'mensal',
            planoMetodo: ehAdmin ? 'admin_vitalicio' : undefined,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          salvarUsuarioLocal(fallbackUser);
        }
      } else {
        // Usuário deslogado: limpar estritamente qualquer dado da sessão
        salvarUsuarioLocal(null);
      }
      setCarregandoAuth(false);
    });

    return () => unsubscribe();
  }, []);

  // 1. Login com E-mail e Senha
  const loginComEmailESenha = async (email: string, senha: string): Promise<UsuarioProfissional> => {
    setCarregandoAuth(true);
    const emailLimpo = email.trim().toLowerCase();
    try {
      let userCredential;
      try {
        userCredential = await signInWithEmailAndPassword(auth, emailLimpo, senha);
      } catch (primeiraTentativa: any) {
        // Se falhou com e-mail em minúsculas e o original continha maiúsculas, tenta com a grafia exata
        if (email.trim() !== emailLimpo) {
          try {
            userCredential = await signInWithEmailAndPassword(auth, email.trim(), senha);
          } catch {
            throw primeiraTentativa;
          }
        } else {
          throw primeiraTentativa;
        }
      }
      const fbUser = userCredential.user;
      const ehAdmin = ehAdminEmail(fbUser.email || emailLimpo);

      let perfil: UsuarioProfissional;
      try {
        const docRef = doc(db, 'usuarios_profissionais', fbUser.uid);
        const docSnap = await getDoc(docRef);
        const { pendente: assinaturaPendente, pendenteRef } = await buscarAssinaturaPendente(fbUser.email || emailLimpo);

        if (docSnap.exists()) {
          perfil = docSnap.data() as UsuarioProfissional;
          if (ehAdmin) {
            perfil = {
              ...perfil,
              planoId: 'master',
              planoStatus: 'ativo',
              planoCiclo: 'anual',
              planoMetodo: 'admin_vitalicio'
            };
            try {
              await setDoc(docRef, {
                planoId: 'master',
                planoStatus: 'ativo',
                planoCiclo: 'anual',
                planoMetodo: 'admin_vitalicio'
              }, { merge: true });
            } catch {}
          } else if (deveAplicarAssinaturaPendente(perfil, assinaturaPendente)) {
            perfil = await aplicarAssinaturaPendente(fbUser.uid, perfil, assinaturaPendente, pendenteRef);
          } else if ((!perfil.planoId || (perfil.planoId === 'anual' && perfil.planoStatus === 'trial')) && !perfil.planoMetodo) {
            perfil.planoId = 'gratuito';
            perfil.planoCiclo = 'mensal';
            try {
              await setDoc(docRef, { planoId: 'gratuito', planoCiclo: 'mensal' }, { merge: true });
            } catch {}
          }
        } else {
          const agora = new Date();
          const validadeTrial = new Date(agora);
          validadeTrial.setDate(validadeTrial.getDate() + 14);

          const nomePadrao = fbUser.displayName || (ehAdmin && emailLimpo.includes('damiana') ? 'Profa. Damiana Calazans' : (ehAdmin && emailLimpo.includes('keven') ? 'Dr. Keven Lucas' : emailLimpo.split('@')[0]));

          perfil = {
            uid: fbUser.uid,
            nome: nomePadrao,
            email: fbUser.email || emailLimpo,
            titulo: ehAdmin ? (emailLimpo.includes('damiana') ? 'Especialista & Autora — TricoCalazans' : 'Administrador & Especialista Clínico') : 'Especialista em Tricologia',
            registro: '',
            clinica: 'Consultório Particular',
            nomeDoEspaco: 'Consultório Particular',
            planoId: ehAdmin ? 'master' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoId : 'gratuito'),
            planoStatus: ehAdmin ? 'ativo' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'ativo' : 'trial'),
            planoCiclo: ehAdmin ? 'anual' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? (assinaturaPendente.planoCiclo || 'mensal') : 'mensal'),
            planoMetodo: ehAdmin ? 'admin_vitalicio' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'kiwify' : undefined),
            planoIniciadoEm: agora.toISOString(),
            planoValidade: ehAdmin ? undefined : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoValidade : undefined),
            createdAt: agora.toISOString(),
            updatedAt: agora.toISOString()
          };
          const jaExiste = await getDoc(docRef);
          if (jaExiste.exists()) {
            // O observador de sessão criou o perfil primeiro: usa o dele
            // (com resgate) em vez de sobrescrever com um novo.
            perfil = jaExiste.data() as UsuarioProfissional;
            if (!ehAdmin) {
              perfil = await aplicarAssinaturaPendente(fbUser.uid, perfil, assinaturaPendente, pendenteRef);
            }
          } else {
            await setDoc(docRef, perfil);
            if (pendenteRef && deveAplicarAssinaturaPendente(null, assinaturaPendente)) {
              try { await deleteDoc(pendenteRef); } catch { }
            }
          }
        }
      } catch (firestoreErr) {
        console.warn('Aviso ao sincronizar perfil do Firestore no login (fallback ativo):', firestoreErr);
        perfil = {
          uid: fbUser.uid,
          nome: fbUser.displayName || (ehAdmin && emailLimpo.includes('damiana') ? 'Profa. Damiana Calazans' : emailLimpo.split('@')[0]),
          email: fbUser.email || emailLimpo,
          titulo: ehAdmin ? 'Especialista & Autora — TricoCalazans' : 'Especialista em Tricologia',
          registro: '',
          clinica: 'Consultório Particular',
          nomeDoEspaco: 'Consultório Particular',
          planoId: ehAdmin ? 'master' : 'gratuito',
          planoStatus: ehAdmin ? 'ativo' : 'trial',
          planoCiclo: ehAdmin ? 'anual' : 'mensal',
          planoMetodo: ehAdmin ? 'admin_vitalicio' : undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
      }

      perfil = await aplicarExpiracao(perfil);
      salvarUsuarioLocal(perfil);
      setCarregandoAuth(false);
      return perfil;
    } catch (error) {
      setCarregandoAuth(false);
      throw error;
    }
  };

  // 2. Cadastro com E-mail e Senha (Conta Nova e Individual)
  const cadastrarComEmailESenha = async (dados: CadastroProfissionalDTO): Promise<UsuarioProfissional> => {
    setCarregandoAuth(true);
    try {
      const emailLimpo = dados.email.trim().toLowerCase();
      const userCredential = await createUserWithEmailAndPassword(auth, emailLimpo, dados.senha);
      const fbUser = userCredential.user;

      // Atualiza nome de exibição no Firebase Auth sem quebrar caso ocorra erro transitório
      try {
        await updateProfile(fbUser, {
          displayName: dados.nome.trim()
        });
      } catch (updateErr) {
        console.warn('Aviso ao atualizar displayName no Firebase Auth:', updateErr);
      }

      const agora = new Date();

      // Verificar se há uma assinatura Kiwify recém-paga pendente para este e-mail
      let assinaturaPendente: any = null;
      const pendenteRef = doc(db, 'assinaturas_pendentes', emailLimpo);
      try {
        const pendenteSnap = await getDoc(pendenteRef);
        if (pendenteSnap.exists()) {
          assinaturaPendente = pendenteSnap.data();
        }
      } catch {}

      const ehAdmin = ehAdminEmail(emailLimpo);

      const novoPerfil: UsuarioProfissional = {
        uid: fbUser.uid,
        nome: dados.nome.trim(),
        email: emailLimpo,
        titulo: dados.titulo?.trim() || (ehAdmin ? 'Especialista & Autora — TricoCalazans' : 'Especialista em Tricologia'),
        registro: dados.registro?.trim() || '',
        clinica: dados.clinica?.trim() || 'Consultório Clínico',
        nomeDoEspaco: dados.clinica?.trim() || 'Consultório Clínico',
        telefone: dados.telefone?.trim() || '',
        planoId: ehAdmin ? 'master' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoId : 'gratuito'),
        planoStatus: ehAdmin ? 'ativo' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'ativo' : 'trial'),
        planoCiclo: ehAdmin ? 'anual' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? (assinaturaPendente.planoCiclo || 'mensal') : 'mensal'),
        planoIniciadoEm: agora.toISOString(),
        planoValidade: ehAdmin ? undefined : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoValidade : undefined),
        planoMetodo: ehAdmin ? 'admin_vitalicio' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'kiwify' : undefined),
        createdAt: agora.toISOString(),
        updatedAt: agora.toISOString()
      };

      // Salva dados individuais do profissional no Firestore com resiliência
      let perfilCadastro = novoPerfil;
      try {
        const docRef = doc(db, 'usuarios_profissionais', fbUser.uid);
        const jaExiste = await getDoc(docRef);
        if (jaExiste.exists()) {
          // Observador de sessão criou primeiro (já com resgate, se havia
          // pendente): preserva o plano dele e só completa nome/clínica.
          const existente = jaExiste.data() as UsuarioProfissional;
          perfilCadastro = {
            ...existente,
            nome: dados.nome.trim(),
            telefone: dados.telefone?.trim() || existente.telefone || '',
            clinica: dados.clinica?.trim() || existente.clinica,
            nomeDoEspaco: dados.clinica?.trim() || existente.nomeDoEspaco,
            updatedAt: new Date().toISOString()
          };
          await setDoc(docRef, perfilCadastro, { merge: true });
          if (!ehAdmin) {
            perfilCadastro = await aplicarAssinaturaPendente(fbUser.uid, perfilCadastro, assinaturaPendente, pendenteRef);
          }
        } else {
          await setDoc(docRef, novoPerfil);
          if (deveAplicarAssinaturaPendente(null, assinaturaPendente)) {
            try { await deleteDoc(pendenteRef); } catch {}
          }
        }
      } catch (firestoreErr) {
        console.warn('Aviso ao sincronizar perfil cadastrado no Firestore:', firestoreErr);
      }

      const perfilFinal = await aplicarExpiracao(perfilCadastro);
      salvarUsuarioLocal(perfilFinal);
      setCarregandoAuth(false);
      return perfilFinal;
    } catch (error) {
      setCarregandoAuth(false);
      throw error;
    }
  };

  // 3. Login com Conta Google
  const loginComGoogle = async (): Promise<UsuarioProfissional> => {
    setCarregandoAuth(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const fbUser = result.user;
      const ehAdmin = ehAdminEmail(fbUser.email);

      let perfil: UsuarioProfissional;
      try {
        const docRef = doc(db, 'usuarios_profissionais', fbUser.uid);
        const docSnap = await getDoc(docRef);
        const { pendente: assinaturaPendente, pendenteRef } = await buscarAssinaturaPendente(fbUser.email);

        if (docSnap.exists()) {
          perfil = docSnap.data() as UsuarioProfissional;
          if (ehAdmin) {
            perfil = {
              ...perfil,
              planoId: 'master',
              planoStatus: 'ativo',
              planoCiclo: 'anual',
              planoMetodo: 'admin_vitalicio'
            };
            try {
              await setDoc(docRef, {
                planoId: 'master',
                planoStatus: 'ativo',
                planoCiclo: 'anual',
                planoMetodo: 'admin_vitalicio'
              }, { merge: true });
            } catch {}
          } else if (deveAplicarAssinaturaPendente(perfil, assinaturaPendente)) {
            perfil = await aplicarAssinaturaPendente(fbUser.uid, perfil, assinaturaPendente, pendenteRef);
          } else if ((!perfil.planoId || (perfil.planoId === 'anual' && perfil.planoStatus === 'trial')) && !perfil.planoMetodo) {
            perfil.planoId = 'gratuito';
            perfil.planoCiclo = 'mensal';
            try {
              await setDoc(docRef, { planoId: 'gratuito', planoCiclo: 'mensal' }, { merge: true });
            } catch {}
          }
        } else {
          const agora = new Date();
          const validadeTrial = new Date(agora);
          validadeTrial.setDate(validadeTrial.getDate() + 14);

          const nomePadrao = fbUser.displayName || (ehAdmin && fbUser.email?.toLowerCase().includes('damiana') ? 'Profa. Damiana Calazans' : (ehAdmin && fbUser.email?.toLowerCase().includes('keven') ? 'Dr. Keven Lucas' : 'Especialista em Tricoscopia'));

          perfil = {
            uid: fbUser.uid,
            nome: nomePadrao,
            email: fbUser.email || '',
            titulo: ehAdmin ? (fbUser.email?.toLowerCase().includes('damiana') ? 'Especialista & Autora — TricoCalazans' : 'Administrador & Especialista Clínico') : 'Especialista em Tricoscopia & Saúde Capilar',
            registro: '',
            clinica: 'Consultório Clínico Particular',
            nomeDoEspaco: 'Consultório Clínico Particular',
            fotoUrl: fbUser.photoURL || undefined,
            planoId: ehAdmin ? 'master' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoId : 'gratuito'),
            planoStatus: ehAdmin ? 'ativo' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'ativo' : 'trial'),
            planoCiclo: ehAdmin ? 'anual' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? (assinaturaPendente.planoCiclo || 'mensal') : 'mensal'),
            planoMetodo: ehAdmin ? 'admin_vitalicio' : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? 'kiwify' : undefined),
            planoIniciadoEm: agora.toISOString(),
            planoValidade: ehAdmin ? undefined : (deveAplicarAssinaturaPendente(null, assinaturaPendente) ? assinaturaPendente.planoValidade : undefined),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          const jaExiste = await getDoc(docRef);
          if (jaExiste.exists()) {
            perfil = jaExiste.data() as UsuarioProfissional;
            if (!ehAdmin) {
              perfil = await aplicarAssinaturaPendente(fbUser.uid, perfil, assinaturaPendente, pendenteRef);
            }
          } else {
            await setDoc(docRef, perfil);
            if (pendenteRef && deveAplicarAssinaturaPendente(null, assinaturaPendente)) {
              try { await deleteDoc(pendenteRef); } catch { }
            }
          }
        }
      } catch (firestoreErr) {
        console.warn('Aviso ao sincronizar perfil do Firestore no login Google:', firestoreErr);
        perfil = {
          uid: fbUser.uid,
          nome: fbUser.displayName || (ehAdmin && fbUser.email?.toLowerCase().includes('damiana') ? 'Profa. Damiana Calazans' : 'Especialista em Tricoscopia'),
          email: fbUser.email || '',
          titulo: ehAdmin ? 'Especialista & Autora — TricoCalazans' : 'Especialista em Tricoscopia & Saúde Capilar',
          registro: '',
          clinica: 'Consultório Clínico Particular',
          nomeDoEspaco: 'Consultório Clínico Particular',
          fotoUrl: fbUser.photoURL || undefined,
          planoId: ehAdmin ? 'master' : 'gratuito',
          planoStatus: ehAdmin ? 'ativo' : 'trial',
          planoCiclo: ehAdmin ? 'anual' : 'mensal',
          planoMetodo: ehAdmin ? 'admin_vitalicio' : undefined,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
      }

      perfil = await aplicarExpiracao(perfil);
      salvarUsuarioLocal(perfil);
      setCarregandoAuth(false);
      return perfil;
    } catch (error) {
      setCarregandoAuth(false);
      throw error;
    }
  };

  // 4. Atualizar Perfil do Usuário Atual (Somente o próprio usuário)
  // Propaga erro do Firestore: estado/local só mudam após o banco confirmar,
  // para a tela nunca mostrar "salvo" do que só ficou neste aparelho.
  const atualizarPerfil = async (dados: Partial<UsuarioProfissional>): Promise<void> => {
    if (!usuarioAtual) {
      throw new Error('Nenhum usuário conectado para atualizar o perfil.');
    }

    const atualizado: UsuarioProfissional = {
      ...usuarioAtual,
      ...dados,
      updatedAt: new Date().toISOString()
    };

    // Grava só os campos aceitos pelas regras do Firestore (whitelist de
    // isValidUsuarioProfissional), sem valores undefined. Os campos da
    // campanha (campanhaCodigo/planoLimitePacientes/planoRecursos) ficam
    // fora de propósito: quem grava é o servidor, no resgate do convite.
    const camposPermitidos: (keyof UsuarioProfissional)[] = [
      'uid', 'papel', 'nome', 'email', 'telefone', 'endereco', 'nomeDoEspaco',
      'titulo', 'registro', 'clinica', 'fotoUrl', 'logoClinicaUrl',
      'logoClinicaPath', 'senhaAlteradaEm', 'planoId', 'planoStatus',
      'planoCiclo', 'planoValidade', 'planoIniciadoEm', 'planoMetodo',
      'createdAt', 'updatedAt'
    ];
    const paraGravar: Record<string, unknown> = {};
    for (const campo of camposPermitidos) {
      const valor = atualizado[campo];
      if (valor !== undefined) {
        paraGravar[campo] = valor;
      }
    }

    const docRef = doc(db, 'usuarios_profissionais', atualizado.uid);
    await setDoc(docRef, paraGravar, { merge: true });

    salvarUsuarioLocal(atualizado);
  };

  // 4.1 Atualizar Assinatura e Plano
  const atualizarAssinatura = async (planoId: PlanoId, ciclo: CicloCobranca, metodo: MetodoPagamento): Promise<void> => {
    const agora = new Date();
    const validade = new Date(agora);
    if (ehPlanoConfiguravel(planoId)) {
      // Dias de validade definidos pelo admin em Configurações de Planos
      const dias = obterConfigPlanosCache().configs[planoId].diasValidade;
      validade.setDate(validade.getDate() + dias);
    } else if (ciclo === 'anual') {
      validade.setFullYear(validade.getFullYear() + 1);
    } else {
      validade.setMonth(validade.getMonth() + 1);
    }

    await atualizarPerfil({
      planoId,
      planoStatus: 'ativo',
      planoCiclo: ciclo,
      planoMetodo: metodo,
      planoIniciadoEm: agora.toISOString(),
      planoValidade: validade.toISOString()
    });
  };

  // 4.2 Recarregar o perfil do banco (ex.: após resgatar link de campanha)
  const recarregarPerfil = async (): Promise<UsuarioProfissional | null> => {
    const fbUser = auth.currentUser;
    if (!fbUser) return usuarioAtual;
    const docSnap = await getDoc(doc(db, 'usuarios_profissionais', fbUser.uid));
    if (!docSnap.exists()) return usuarioAtual;
    let perfilBase = docSnap.data() as UsuarioProfissional;
    if (!ehAdminEmail(fbUser.email)) {
      const { pendente, pendenteRef } = await buscarAssinaturaPendente(fbUser.email);
      perfilBase = await aplicarAssinaturaPendente(fbUser.uid, perfilBase, pendente, pendenteRef);
    }
    const perfil = await aplicarExpiracao(perfilBase);
    salvarUsuarioLocal(perfil);
    return perfil;
  };

  // 5. Alterar Senha
  const alterarSenha = async (novaSenha: string): Promise<{ sucesso: boolean; mensagem: string }> => {
    if (!usuarioAtual) {
      return { sucesso: false, mensagem: 'Nenhum usuário conectado.' };
    }
    if (novaSenha.length < 6) {
      return { sucesso: false, mensagem: 'A nova senha deve ter no mínimo 6 caracteres.' };
    }

    try {
      if (!auth.currentUser) {
        return { sucesso: false, mensagem: 'Sessão expirada. Saia e entre novamente antes de alterar a senha.' };
      }
      await updatePassword(auth.currentUser, novaSenha);
    } catch (err: any) {
      if (err?.code === 'auth/requires-recent-login') {
        try {
          if (usuarioAtual.email) {
            await sendPasswordResetEmail(auth, usuarioAtual.email);
            return {
              sucesso: true,
              mensagem: 'Por segurança do provedor, enviamos um link para o seu e-mail confirmar a nova senha!'
            };
          }
        } catch { }
        return {
          sucesso: false,
          mensagem: 'Para segurança da sua conta, saia e entre novamente antes de alterar a senha.'
        };
      }
      return {
        sucesso: false,
        mensagem: 'Não foi possível alterar a senha. Confira a senha atual da conta e tente novamente.'
      };
    }

    // Senha já alterada no Auth; registrar a data no perfil é secundário
    // e não pode transformar uma troca feita em erro (nem o contrário).
    try {
      await atualizarPerfil({ senhaAlteradaEm: new Date().toISOString() });
    } catch (err) {
      console.warn('Senha alterada, mas não foi possível registrar a data no perfil:', err);
    }
    return { sucesso: true, mensagem: 'Senha alterada com sucesso!' };
  };

  // 6. Enviar e-mail de redefinição de senha
  const enviarEmailRedefinicao = async (email: string): Promise<{ sucesso: boolean; mensagem: string }> => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { sucesso: true, mensagem: 'E-mail de redefinição de senha enviado com sucesso! Verifique sua caixa de entrada.' };
    } catch (err: any) {
      return { sucesso: false, mensagem: err?.message || 'Não foi possível enviar o e-mail de redefinição.' };
    }
  };

  // 7. Logout Seguro
  const logout = async (): Promise<void> => {
    setCarregandoAuth(true);
    try {
      await signOut(auth);
    } catch (err) {
      console.warn('Erro ao desconectar do Firebase Auth:', err);
    }
    salvarUsuarioLocal(null);
    setCarregandoAuth(false);
  };

  return (
    <AuthContext.Provider
      value={{
        usuarioAtual,
        estaAutenticado: !!usuarioAtual,
        carregandoAuth,
        loginComEmailESenha,
        cadastrarComEmailESenha,
        loginComGoogle,
        atualizarPerfil,
        recarregarPerfil,
        atualizarAssinatura,
        alterarSenha,
        enviarEmailRedefinicao,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser utilizado dentro de um AuthProvider');
  }
  return context;
};
