export interface ProcessedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/png';
  originalWidth: number;
  originalHeight: number;
}

export class ImageProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageProcessingError';
  }
}

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 Mo
const IMAGE_EXTENSION_REGEX = /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i;

function assertValidImageBlob(file: Blob): void {
  if (!file || file.size === 0) {
    throw new ImageProcessingError(
      'Le fichier sélectionné est vide ou invalide.'
    );
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new ImageProcessingError(
      'Image trop volumineuse (maximum 20 Mo).'
    );
  }

  const hasImageMime = file.type.startsWith('image/');
  const hasImageExt =
    file instanceof File &&
    file.type === '' &&
    IMAGE_EXTENSION_REGEX.test(file.name);

  if (!hasImageMime && !hasImageExt) {
    throw new ImageProcessingError(
      'Format non supporté : choisissez une image (PNG, JPG, WebP, GIF…).'
    );
  }
}

function loadHtmlImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        reject(
          new ImageProcessingError(
            'Impossible de lire les dimensions de cette image.'
          )
        );
        return;
      }
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new ImageProcessingError(
          'Impossible de décoder cette image : le fichier semble corrompu.'
        )
      );
    };

    img.src = objectUrl;
  });
}

function encodeCanvasDataUrl(
  canvas: HTMLCanvasElement,
  quality: number
): { dataUrl: string; mimeType: 'image/webp' | 'image/png' } {
  try {
    const webpUrl = canvas.toDataURL('image/webp', quality);
    if (webpUrl.startsWith('data:image/webp')) {
      return { dataUrl: webpUrl, mimeType: 'image/webp' };
    }
  } catch {
    // Fallback PNG ci-dessous
  }

  const pngUrl = canvas.toDataURL('image/png');
  if (!pngUrl.startsWith('data:image/png')) {
    throw new ImageProcessingError(
      "Échec de l'encodage de l'image via le canvas."
    );
  }
  return { dataUrl: pngUrl, mimeType: 'image/png' };
}

/**
 * Recadre automatiquement n'importe quelle image en carré centré (center-crop)
 * puis la redimensionne en 160x160 (WebP qualité 0.88 avec fallback PNG).
 */
export async function processSkillIcon(
  file: Blob,
  options?: { size?: number; quality?: number }
): Promise<ProcessedImageResult> {
  assertValidImageBlob(file);

  const targetSize = options?.size ?? 160;
  const quality = options?.quality ?? 0.88;

  const img = await loadHtmlImageFromBlob(file);
  const { naturalWidth, naturalHeight } = img;

  const cropSide = Math.min(naturalWidth, naturalHeight);
  const sx = Math.floor((naturalWidth - cropSide) / 2);
  const sy = Math.floor((naturalHeight - cropSide) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ImageProcessingError(
      'Contexte graphique 2D indisponible dans le navigateur.'
    );
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(
    img,
    sx,
    sy,
    cropSide,
    cropSide,
    0,
    0,
    targetSize,
    targetSize
  );

  const { dataUrl, mimeType } = encodeCanvasDataUrl(canvas, quality);

  return {
    dataUrl,
    width: targetSize,
    height: targetSize,
    mimeType,
    originalWidth: naturalWidth,
    originalHeight: naturalHeight,
  };
}

/**
 * Compresse une image de fond personnalisée en préservant son ratio d'aspect
 * (plafonnée à maxDimension px pour rester légère dans localStorage et les JSON).
 */
export async function processCustomBackground(
  file: Blob,
  options?: { maxDimension?: number; quality?: number }
): Promise<ProcessedImageResult> {
  assertValidImageBlob(file);

  const maxDimension = options?.maxDimension ?? 1920;
  const quality = options?.quality ?? 0.86;

  const img = await loadHtmlImageFromBlob(file);
  const { naturalWidth, naturalHeight } = img;

  const scale = Math.min(
    1,
    maxDimension / Math.max(naturalWidth, naturalHeight)
  );
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ImageProcessingError(
      'Contexte graphique 2D indisponible dans le navigateur.'
    );
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const { dataUrl, mimeType } = encodeCanvasDataUrl(canvas, quality);

  return {
    dataUrl,
    width: targetWidth,
    height: targetHeight,
    mimeType,
    originalWidth: naturalWidth,
    originalHeight: naturalHeight,
  };
}

/**
 * Redimensionne une image de référence IA côté client (max 768px) en PNG/JPEG
 * léger afin de garder les appels /api/generate-icon rapides et compatibles Gemini/OpenAI.
 */
export async function processReferenceImage(
  file: Blob,
  maxDimension = 768
): Promise<{ dataUrl: string; width: number; height: number }> {
  assertValidImageBlob(file);

  const img = await loadHtmlImageFromBlob(file);
  const { naturalWidth, naturalHeight } = img;
  const scale = Math.min(
    1,
    maxDimension / Math.max(naturalWidth, naturalHeight)
  );
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ImageProcessingError(
      'Contexte graphique 2D indisponible dans le navigateur.'
    );
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  // JPEG 0.88 pour rester léger et universellement accepté par Gemini & OpenAI
  const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
  const dataUrl = jpegUrl.startsWith('data:image/jpeg')
    ? jpegUrl
    : canvas.toDataURL('image/png');

  return { dataUrl, width, height };
}

export function extractFirstImageFile(
  dataTransfer: DataTransfer | null
): File | null {
  if (!dataTransfer) return null;

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i += 1) {
      const item = dataTransfer.items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) {
          return file;
        }
      }
    }
  }

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    return dataTransfer.files[0] ?? null;
  }

  return null;
}
