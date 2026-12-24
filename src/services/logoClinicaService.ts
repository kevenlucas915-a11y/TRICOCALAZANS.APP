import type { jsPDF } from 'jspdf';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';
import type { UsuarioProfissional } from '../types/usuario';

/**
 * Logo da clínica: fonte única da verdade é a conta do profissional.
 * - Arquivo: Firebase Storage em `clinicas/{uid}/logo.png`
 * - Vínculo: `logoClinicaUrl` + `logoClinicaPath` em usuarios_profissionais/{uid}
 * A chave legada abaixo só existe para migração explícita da logo antiga
 * que ficava presa no navegador (localStorage).
 */
export const LOGO_LEGADA_LOCAL_KEY = 'tricoview_logo_png';

const TIPOS_ACEITOS = ['image/png', 'image/jpeg', 'image/webp'];
const TAMANHO_MAXIMO_BYTES = 5 * 1024 * 1024;
const DIMENSAO_MAXIMA_PX = 800;

export interface LogoClinicaCarregada {
  dataUrl: string;
  formato: 'PNG' | 'JPEG';
  largura: number;
  altura: number;
}

type AtualizarPerfilFn = (dados: Partial<UsuarioProfissional>) => Promise<void>;

export function caminhoLogoClinica(uid: string): string {
  return `clinicas/${uid}/logo.png`;
}

/** URL da logo da conta. `logoPngUrl` é só compatibilidade de chamadas antigas. */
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

/**
 * Valida tipo/tamanho, redimensiona para no máx. 800px preservando
 * proporção e transparência, e converte para PNG.
 */
export async function prepararLogoParaUpload(arquivo: Blob): Promise<Blob> {
  if (!TIPOS_ACEITOS.includes(arquivo.type)) {
    throw new Error('Formato não aceito. Envie a logo em PNG, JPG ou WebP (recomendamos PNG com fundo transparente).');
  }
  if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
    throw new Error('A logo passa de 5 MB. Envie uma imagem menor.');
  }

  const objectUrl = URL.createObjectURL(arquivo);
  try {
    const img = await carregarImagem(objectUrl);
    const escala = Math.min(1, DIMENSAO_MAXIMA_PX / Math.max(img.naturalWidth, img.naturalHeight));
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

    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) {
      throw new Error('Não foi possível converter a logo para PNG.');
    }
    if (png.size > TAMANHO_MAXIMO_BYTES) {
      throw new Error('A logo processada passa de 5 MB. Envie uma imagem mais simples ou menor.');
    }
    return png;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function prepararLogoDeDataUrl(dataUrl: string): Promise<Blob> {
  const resposta = await fetch(dataUrl);
  const blob = await resposta.blob();
  return prepararLogoParaUpload(blob);
}

/**
 * Envia/troca a logo da clínica: sobe o PNG para o Storage e só então
 * vincula URL+caminho no cadastro. Se o vínculo falhar, o erro sobe
 * para a tela — nada de sucesso falso.
 */
export async function salvarLogoClinica(params: {
  uid: string;
  arquivo?: File | Blob;
  dataUrlLegada?: string;
  atualizarPerfil: AtualizarPerfilFn;
}): Promise<{ logoClinicaUrl: string; logoClinicaPath: string }> {
  const { uid, arquivo, dataUrlLegada, atualizarPerfil } = params;
  if (!uid) {
    throw new Error('Usuário não identificado. Entre novamente para salvar a logo.');
  }
  const png = arquivo
    ? await prepararLogoParaUpload(arquivo)
    : dataUrlLegada
      ? await prepararLogoDeDataUrl(dataUrlLegada)
      : null;
  if (!png) {
    throw new Error('Nenhuma imagem de logo foi selecionada.');
  }

  const logoClinicaPath = caminhoLogoClinica(uid);
  const storageRef = ref(storage, logoClinicaPath);
  await uploadBytes(storageRef, png, { contentType: 'image/png' });
  const downloadUrl = await getDownloadURL(storageRef);
  // Cache-busting: trocar a logo no mesmo caminho não pode mostrar a antiga.
  const logoClinicaUrl = `${downloadUrl}${downloadUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;

  await atualizarPerfil({ logoClinicaUrl, logoClinicaPath });
  limparLogoLegadaLocal();
  return { logoClinicaUrl, logoClinicaPath };
}

/**
 * Exclui a logo: remove o arquivo do Storage (ignora se já não existir)
 * e limpa os campos do cadastro. Se limpar o cadastro falhar, o erro
 * sobe e a exclusão pode ser tentada de novo.
 */
export async function excluirLogoClinica(params: {
  uid: string;
  logoClinicaPath?: string | null;
  atualizarPerfil: AtualizarPerfilFn;
}): Promise<void> {
  const { uid, logoClinicaPath, atualizarPerfil } = params;
  const path = logoClinicaPath || (uid ? caminhoLogoClinica(uid) : null);
  if (path) {
    try {
      await deleteObject(ref(storage, path));
    } catch (err: any) {
      if (err?.code !== 'storage/object-not-found') {
        throw err;
      }
    }
  }
  await atualizarPerfil({ logoClinicaUrl: null, logoClinicaPath: null });
  limparLogoLegadaLocal();
}

/**
 * Carrega a logo da conta como dataURL pronta para o jsPDF.
 * URL remota é buscada (fetch -> blob -> dataURL); qualquer falha
 * retorna null e o PDF sai sem logo, sem travar a geração.
 */
export async function carregarLogoClinica(
  profissional?: UsuarioProfissional | null,
  logoPngUrl?: string
): Promise<LogoClinicaCarregada | null> {
  const url = obterUrlLogoClinica(profissional, logoPngUrl);
  if (!url) return null;

  try {
    let dataUrl = url;
    if (!url.startsWith('data:image')) {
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

    const img = await carregarImagem(dataUrl);
    return {
      dataUrl,
      formato: dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG',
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
