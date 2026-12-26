import { assertSize } from './decoder.js';
import { HeicifyError, type OutputType, type Platform } from './types.js';

type Context = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function createContext(width: number, height: number): Context {
  const canvas =
    typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d') as Context | null;
  if (context) {
    // Over their size limit, canvases ignore drawing and stay blank. One test pixel finds out.
    context.fillRect(width - 1, height - 1, 1, 1);
    const works = context.getImageData(width - 1, height - 1, 1, 1).data[3] === 255;
    context.clearRect(width - 1, height - 1, 1, 1);
    if (works) return context;
  }
  throw new HeicifyError('TOO_LARGE', `This browser cannot draw a picture of ${width} x ${height} pixels.`);
}

async function draw(
  width: number,
  height: number,
  type: OutputType,
  quality: number,
  paint: (context: Context) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const context = createContext(width, height);
  const { canvas } = context;
  try {
    paint(context);
    const blob =
      'convertToBlob' in canvas
        ? await canvas.convertToBlob({ type, quality })
        : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (!blob) throw new HeicifyError('ENCODE_FAILED', 'The browser could not write the picture.');
    // A browser that doesn't know the type writes PNG without an error.
    if (blob.type !== type) throw new HeicifyError('UNSUPPORTED_FORMAT', `This browser cannot write ${type}.`);
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    // Frees the memory now. Safari otherwise keeps it for a while.
    canvas.width = 0;
    canvas.height = 0;
  }
}

export const platform: Platform = {
  encode({ width, height, data }, type, quality) {
    return draw(width, height, type, quality, (context) =>
      context.putImageData(new ImageData(data, width, height), 0, 0),
    );
  },

  async convertNatively(file, type, quality, maxPixels) {
    if (typeof createImageBitmap !== 'function') return undefined;
    const bitmap = await createImageBitmap(file).catch(() => undefined);
    if (!bitmap) return undefined;
    try {
      const { width, height } = bitmap;
      assertSize(width, height, maxPixels);
      // Drawing also converts the colors to sRGB, so this output needs no profile.
      return await draw(width, height, type, quality, (context) => {
        if (type === 'image/jpeg') {
          context.fillStyle = 'white';
          context.fillRect(0, 0, width, height);
        }
        context.drawImage(bitmap, 0, 0);
      });
    } finally {
      bitmap.close();
    }
  },
};
