import { useCallback, useEffect, useState } from 'react';
import type { jsPDF } from 'jspdf';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { UsuarioProfissional } from '../types/usuario';

/**
 * Logo da clínica: fonte única da verdade é a conta do profissional,
 * salva no Firestore (sem custo de Cloud Storage):
 * - Imagem: documento `logos_clinicas/{uid}` com { uid, dataUrl, largura, altura, updatedAt }
 * - Vínculo: `logoClinicaPath = 'logos_clinicas/{uid}'` e `logoClinicaUrl = null`
 *   em usuarios_profissionais/{uid} (compatível com as regras já publicadas).
 * `logoClinicaUrl` com http/data só é lido como legado, se existir.
 * A chave legada abaixo só existe para migração explícita da logo antiga
 * que ficava presa no navegador (localStorage).
 */
export const LOGO_LEGADA_LOCAL_KEY = 'tricoview_logo_png';
export const COLECAO_LOGOS_CLINICAS = 'logos_clinicas';

const TIPOS_ACEITOS = ['image/png', 'image/jpeg', 'image/webp'];
const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024;
const DIMENSAO_MAXIMA_PX = 800;
/** Teto do dataUrl gravado, com folga para o limite de 1 MB do documento. */
const LIMITE_DATA_URL_CARACTERES = 750_000;
const CHAVE_CACHE_LOGO = 'trico_logo_clinica_cache_v1';

export interface LogoClinicaCarregada {
  dataUrl: string;
  formato: 'PNG' | 'JPEG' | 'WEBP';
  largura: number;
  altura: number;
}

export interface LogoClinicaPreparada {
  dataUrl: string;
  largura: number;
  altura: number;
}

type AtualizarPerfilFn = (dados: Partial<UsuarioProfissional>) => Promise<void>;

export function caminhoLogoClinica(uid: string): string {
  return `${COLECAO_LOGOS_CLINICAS}/${uid}`;
}

/** Tem logo vinculada na conta (Firestore novo ou URL legada)? */
export function temLogoClinicaNaConta(profissional?: UsuarioProfissional | null): boolean {
  if (!profissional) return false;
  if (profissional.logoClinicaPath?.startsWith(`${COLECAO_LOGOS_CLINICAS}/`)) return true;
  const url = profissional.logoClinicaUrl;
  return !!url && (url.startsWith('data:image') || url.startsWith('http'));
}

/** URL legada da logo, se existir (compatibilidade de chamadas antigas). */
export function obterUrlLogoClinica(
  profissional?: UsuarioProfissional | null,
  logoPngUrl?: string
): string | null {
  const daConta = profissional?.logoClinicaUrl;
  if (daConta && (daConta.startsWith('data:image') || daConta.startsWith('http'))) {
    return daConta;
  }
  if (logoPngUrl && (logoPngUrl.startsWith('data:image') || logoPngUrl.startsWith('http'))) {
    return logoPngUrl;
  }
  return null;
}

export function obterLogoLegadaLocal(): string | null {
  try {
    const salvo = localStorage.getItem(LOGO_LEGADA_LOCAL_KEY);
    return salvo && salvo.startsWith('data:image') ? salvo : null;
  } catch {
    return null;
  }
}

export function limparLogoLegadaLocal(): void {
  try {
    localStorage.removeItem(LOGO_LEGADA_LOCAL_KEY);
  } catch {
    /* navegador sem acesso ao localStorage */
  }
}

// ---- Cache local (a fonte da verdade continua sendo o Firestore) ----

interface CacheLogo {
  dataUrl: string;
  updatedAt: string;
}

const cacheMemoria = new Map<string, CacheLogo>();

function lerCacheLogo(uid: string): CacheLogo | null {
  const emMemoria = cacheMemoria.get(uid);
  if (emMemoria) return emMemoria;
  try {
    const salvo = localStorage.getItem(`${CHAVE_CACHE_LOGO}:${uid}`);
    if (!salvo) return null;
    const parsed = JSON.parse(salvo);
    if (parsed?.dataUrl?.startsWith('data:image')) {
      cacheMemoria.set(uid, parsed);
      return parsed;
    }
  } catch {}
  return null;
}

function gravarCacheLogo(uid: string, cache: CacheLogo): void {
  cacheMemoria.set(uid, cache);
  try {
    localStorage.setItem(`${CHAVE_CACHE_LOGO}:${uid}`, JSON.stringify(cache));
  } catch {}
}

function limparCacheLogo(uid: string): void {
  cacheMemoria.delete(uid);
  try {
    localStorage.removeItem(`${CHAVE_CACHE_LOGO}:${uid}`);
  } catch {}
}

function comTimeout<T>(promessa: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promessa,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('tempo esgotado')), ms))
  ]);
}

/**
 * Busca o dataUrl da logo no Firestore pelo uid. Em falha de rede,
 * usa o cache local se houver; sem logo no banco, limpa o cache.
 */
export async function buscarLogoClinicaDataUrl(uid?: string | null): Promise<string | null> {
  if (!uid) return null;
  try {
    const snap = await comTimeout(getDoc(doc(db, COLECAO_LOGOS_CLINICAS, uid)), 8000);
    if (!snap.exists()) {
      limparCacheLogo(uid);
      return null;
    }
    const dados = snap.data();
    const dataUrl = typeof dados?.dataUrl === 'string' && dados.dataUrl.startsWith('data:image')
      ? dados.dataUrl
      : null;
    if (dataUrl) {
      gravarCacheLogo(uid, { dataUrl, updatedAt: String(dados.updatedAt || '') });
    }
    return dataUrl;
  } catch (err) {
    console.warn('Não foi possível buscar a logo da clínica no banco:', err);
    return lerCacheLogo(uid)?.dataUrl || null;
  }
}

/** Hook de pré-visualização da logo da conta (Firestore ou URL legada). */
export function useLogoClinica(profissional?: UsuarioProfissional | null) {
  const uid = profissional?.uid;
  const urlLegada = obterUrlLogoClinica(profissional);
  const vinculada = temLogoClinicaNaConta(profissional);
  const [dataUrl, setDataUrl] = useState<string | null>(urlLegada);
  const [carregando, setCarregando] = useState<boolean>(false);

  const recarregar = useCallback(async () => {
    if (urlLegada) {
      setDataUrl(urlLegada);
      return urlLegada;
    }
    if (!uid || !vinculada) {
      setDataUrl(null);
      return null;
    }
    setCarregando(true);
    try {
      const buscada = await buscarLogoClinicaDataUrl(uid);
      setDataUrl(buscada);
      return buscada;
    } finally {
      setCarregando(false);
    }
  }, [uid, urlLegada, vinculada]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  return { dataUrl, setDataUrl, carregando, recarregar };
}

// ---- Preparação/otimização da imagem ----

function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem da logo.'));
    reader.readAsDataURL(blob);
  });
}

function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
    img.src = src;
  });
}

function desenharEmCanvas(img: HTMLImageElement, dimensaoMaxima: number) {
  const escala = Math.min(1, dimensaoMaxima / Math.max(img.naturalWidth, img.naturalHeight));
  const largura = Math.max(1, Math.round(img.naturalWidth * escala));
  const altura = Math.max(1, Math.round(img.naturalHeight * escala));
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível processar a imagem neste navegador.');
  }
  ctx.clearRect(0, 0, largura, altura);
  ctx.drawImage(img, 0, 0, largura, altura);
  return { canvas, largura, altura };
}

/**
 * Valida tipo/tamanho e otimiza a logo para caber no documento do
 * Firestore: redimensiona para no máx. 800px preservando proporção e
 * transparência; tenta PNG e, se o dataUrl passar do teto, reduz a
 * dimensão e/ou usa WebP com qualidade até caber com folga.
 */
export async function prepararLogoClinica(arquivo: Blob): Promise<LogoClinicaPreparada> {
  if (!TIPOS_ACEITOS.includes(arquivo.type)) {
    throw new Error('Formato não aceito. Envie a logo em PNG, JPG ou WebP (recomendamos PNG com fundo transparente).');
  }
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
    throw new Error('A logo passa de 5 MB. Envie uma imagem menor.');
  }

  const objectUrl = URL.createObjectURL(arquivo);
  try {
    const img = await carregarImagem(objectUrl);
    const dimensoes = [DIMENSAO_MAXIMA_PX, 640, 512, 400, 320, 256, 192, 128];

    // 1) PNG (transparência e qualidade), reduzindo a dimensão se precisar
    for (const dimensao of dimensoes) {
      const { canvas, largura, altura } = desenharEmCanvas(img, dimensao);
      const dataUrl = canvas.toDataURL('image/png');
      if (dataUrl.length <= LIMITE_DATA_URL_CARACTERES) {
        return { dataUrl, largura, altura };
      }
    }

    // 2) WebP com qualidade decrescente (mantém transparência)
    for (const dimensao of dimensoes) {
      const { canvas, largura, altura } = desenharEmCanvas(img, dimensao);
      for (const qualidade of [0.9, 0.8, 0.7, 0.6, 0.5]) {
        const dataUrl = canvas.toDataURL('image/webp', qualidade);
        if (!dataUrl.startsWith('data:image/webp')) break; // navegador sem WebP
        if (dataUrl.length <= LIMITE_DATA_URL_CARACTERES) {
          return { dataUrl, largura, altura };
        }
      }
    }

    throw new Error(
      'Não foi possível reduzir esta logo para salvar na conta. Envie uma imagem mais simples, de preferência PNG com fundo transparente e poucos detalhes.'
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function prepararLogoDeDataUrl(dataUrl: string): Promise<LogoClinicaPreparada> {
  const resposta = await fetch(dataUrl);
  const blob = await resposta.blob();
  return prepararLogoClinica(blob);
}

/**
 * Envia/troca a logo da clínica: grava o documento logos_clinicas/{uid}
 * e só então vincula no cadastro. Se o vínculo falhar, o erro sobe
 * para a tela — nada de sucesso falso.
 */
export async function salvarLogoClinica(params: {
  uid: string;
  arquivo?: File | Blob;
  dataUrlLegada?: string;
  atualizarPerfil: AtualizarPerfilFn;
}): Promise<{ logoClinicaUrl: null; logoClinicaPath: string; dataUrl: string }> {
  const { uid, arquivo, dataUrlLegada, atualizarPerfil } = params;
  if (!uid) {
    throw new Error('Usuário não identificado. Entre novamente para salvar a logo.');
  }
  const preparada = arquivo
    ? await prepararLogoClinica(arquivo)
    : dataUrlLegada
      ? await prepararLogoDeDataUrl(dataUrlLegada)
      : null;
  if (!preparada) {
    throw new Error('Nenhuma imagem de logo foi selecionada.');
  }

  const updatedAt = new Date().toISOString();
  await setDoc(doc(db, COLECAO_LOGOS_CLINICAS, uid), {
    uid,
    dataUrl: preparada.dataUrl,
    largura: preparada.largura,
    altura: preparada.altura,
    updatedAt
  });

  const logoClinicaPath = caminhoLogoClinica(uid);
  await atualizarPerfil({ logoClinicaPath, logoClinicaUrl: null });
  gravarCacheLogo(uid, { dataUrl: preparada.dataUrl, updatedAt });
  limparLogoLegadaLocal();
  return { logoClinicaUrl: null, logoClinicaPath, dataUrl: preparada.dataUrl };
}

/**
 * Exclui a logo: apaga o documento do Firestore e limpa os campos do
 * cadastro. Se limpar o cadastro falhar, o erro sobe e a exclusão
 * pode ser tentada de novo.
 */
export async function excluirLogoClinica(params: {
  uid: string;
  logoClinicaPath?: string | null;
  atualizarPerfil: AtualizarPerfilFn;
}): Promise<void> {
  const { uid, atualizarPerfil } = params;
  if (uid) {
    await deleteDoc(doc(db, COLECAO_LOGOS_CLINICAS, uid));
    limparCacheLogo(uid);
  }
  await atualizarPerfil({ logoClinicaUrl: null, logoClinicaPath: null });
  limparLogoLegadaLocal();
}

function formatoDoDataUrl(dataUrl: string): LogoClinicaCarregada['formato'] {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

/**
 * Carrega a logo da conta pronta para o jsPDF: primeiro o documento
 * logos_clinicas/{uid} no Firestore; se não houver, a URL legada
 * (http/data) é buscada com timeout. Qualquer falha retorna null e
 * o PDF sai sem logo, sem travar a geração.
 */
export async function carregarLogoClinica(
  profissional?: UsuarioProfissional | null,
  logoPngUrl?: string
): Promise<LogoClinicaCarregada | null> {
  try {
    let dataUrl: string | null = null;

    if (profissional?.uid) {
      dataUrl = await buscarLogoClinicaDataUrl(profissional.uid);
    }

    if (!dataUrl) {
      const url = obterUrlLogoClinica(profissional, logoPngUrl);
      if (!url) return null;
      if (url.startsWith('data:image')) {
        dataUrl = url;
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const resposta = await fetch(url, { signal: controller.signal });
          if (!resposta.ok) return null;
          const blob = await resposta.blob();
          if (!blob.type.startsWith('image/')) return null;
          dataUrl = await blobParaDataUrl(blob);
        } finally {
          clearTimeout(timer);
        }
      }
    }

    const img = await carregarImagem(dataUrl);
    return {
      dataUrl,
      formato: formatoDoDataUrl(dataUrl),
      largura: img.naturalWidth || 1,
      altura: img.naturalHeight || 1
    };
  } catch (err) {
    console.warn('Não foi possível carregar a logo da clínica para o PDF:', err);
    return null;
  }
}

/**
 * Desenha a logo dentro da caixa (x, y, larguraMax, alturaMax) em mm,
 * preservando a proporção e centralizando. Retorna false se não desenhou.
 */
export function desenharLogoClinica(
  doc: jsPDF,
  logo: LogoClinicaCarregada | null,
  x: number,
  y: number,
  larguraMax = 24,
  alturaMax = 19
): boolean {
  if (!logo) return false;
  try {
    const escala = Math.min(larguraMax / logo.largura, alturaMax / logo.altura);
    const largura = logo.largura * escala;
    const altura = logo.altura * escala;
    doc.addImage(
      logo.dataUrl,
      logo.formato,
      x + (larguraMax - largura) / 2,
      y + (alturaMax - altura) / 2,
      largura,
      altura,
      undefined,
      'FAST'
    );
    return true;
  } catch (err) {
    console.warn('Erro ao inserir a logo da clínica no PDF:', err);
    return false;
  }
}
