import { decodeJpeg, encodeJpeg, JpegError } from "@jimp/jpeg-js";

const MAX_SOURCE_LENGTH = 512 * 1024;
const MAX_SOURCE_PIXELS = 1_000_000;
const MAX_PREVIEW_SIDE = 256;
const MAX_PREVIEW_LENGTH = 256 * 1024;

export function normalizeSharedProfilePhoto(source: string): string | null {
  if (
    source.length > MAX_SOURCE_LENGTH ||
    source.length % 4 !== 0 ||
    !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(source)
  ) {
    return null;
  }

  const input = Uint8Array.from(atob(source), (character) => character.charCodeAt(0));
  if (input.at(-2) !== 0xff || input.at(-1) !== 0xd9) return null;

  let decoded;
  try {
    // The codec checks the pixel budget from the frame header before allocating pixel data.
    decoded = decodeJpeg(input, {
      formatAsRGBA: false,
      tolerantDecoding: false,
      allowTruncated: false,
      maxResolutionInMP: MAX_SOURCE_PIXELS / 1_000_000,
      maxMemoryUsageInMB: 24,
    });
  } catch (error) {
    if (error instanceof JpegError) return null;
    throw error;
  }

  const scale = Math.min(1, MAX_PREVIEW_SIDE / Math.max(decoded.width, decoded.height));
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));
  let pixels = decoded.data;
  if (scale < 1) {
    pixels = new Uint8Array(width * height * 3);
    for (let y = 0; y < height; y++) {
      const sourceY = Math.floor(((y + 0.5) * decoded.height) / height);
      for (let x = 0; x < width; x++) {
        const sourceX = Math.floor(((x + 0.5) * decoded.width) / width);
        const start = (sourceY * decoded.width + sourceX) * 3;
        pixels.set(decoded.data.subarray(start, start + 3), (y * width + x) * 3);
      }
    }
  }

  // Pass only the pixels and dimensions to the encoder so metadata is discarded.
  const preview = encodeJpeg({ width, height, data: pixels }, { quality: 82 });
  if (Math.ceil(preview.length / 3) * 4 > MAX_PREVIEW_LENGTH) return null;
  let binary = "";
  for (const byte of preview) binary += String.fromCharCode(byte);
  return btoa(binary);
}
