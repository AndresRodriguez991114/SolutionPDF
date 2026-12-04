import { invoke } from "@tauri-apps/api/core";

import type { NormalizedRect } from "./PDF/pdfUtils";

// Todas las llamadas que mueven el contenido de un PDF envían y reciben bytes
// en crudo. Como arreglo JSON de números cada byte ocupa hasta 4 caracteres y
// un número de JavaScript, lo que en PDF grandes agotaba la memoria.
// Los datos de texto (rutas, contraseñas…) viajan en cabeceras en hexadecimal,
// porque las cabeceras solo admiten ASCII.

export function encodeHex(text: string): string {
  return Array.from(new TextEncoder().encode(text), (value) => value.toString(16).padStart(2, "0")).join("");
}

/** Convierte la respuesta binaria de Tauri (ArrayBuffer) en bytes. */
export function responseBytes(result: unknown): Uint8Array {
  if (Array.isArray(result)) return Uint8Array.from(result as number[]);
  if (ArrayBuffer.isView(result)) {
    return new Uint8Array(result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength));
  }
  if (result && typeof (result as ArrayBuffer).byteLength === "number") {
    return new Uint8Array(result as ArrayBuffer);
  }
  throw new Error("La respuesta del sistema no contiene datos binarios.");
}

export async function readPdfFile(path: string): Promise<Uint8Array> {
  return responseBytes(await invoke("read_pdf_file", { path }));
}

export async function writeFileBytes(path: string, bytes: Uint8Array): Promise<void> {
  await invoke("save_binary_file", bytes, { headers: { "x-file-path-hex": encodeHex(path) } });
}

export async function unlockPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  return responseBytes(await invoke("unlock_pdf", bytes, {
    headers: { "x-password-hex": encodeHex(password) },
  }));
}

export async function protectPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  return responseBytes(await invoke("protect_pdf", bytes, {
    headers: { "x-password-hex": encodeHex(password) },
  }));
}

export async function replacePdfText(
  bytes: Uint8Array,
  pageNumber: number,
  selectionRects: NormalizedRect[],
  selectedText: string,
  replacementText: string
): Promise<Uint8Array> {
  return responseBytes(await invoke("replace_pdf_text", bytes, {
    headers: {
      "x-page-number-hex": encodeHex(String(pageNumber)),
      "x-selection-rects-hex": encodeHex(JSON.stringify(selectionRects)),
      "x-selected-text-hex": encodeHex(selectedText),
      "x-replacement-text-hex": encodeHex(replacementText),
    },
  }));
}

/**
 * Empaqueta varios archivos en un solo cuerpo binario. Por cada archivo:
 * longitud del nombre (u32 LE), nombre UTF-8, longitud de los datos (u64 LE)
 * y los datos. El backend lo desempaqueta en unpack_export_files.
 */
export function packExportFiles(files: Array<{ name: string; bytes: Uint8Array }>): Uint8Array {
  const encoded = files.map(({ name, bytes }) => ({ name: new TextEncoder().encode(name), bytes }));
  const total = encoded.reduce((sum, file) => sum + 4 + file.name.length + 8 + file.bytes.length, 0);
  const packed = new Uint8Array(total);
  const view = new DataView(packed.buffer);
  let offset = 0;
  for (const file of encoded) {
    view.setUint32(offset, file.name.length, true);
    offset += 4;
    packed.set(file.name, offset);
    offset += file.name.length;
    view.setBigUint64(offset, BigInt(file.bytes.length), true);
    offset += 8;
    packed.set(file.bytes, offset);
    offset += file.bytes.length;
  }
  return packed;
}

export async function savePageExports(
  directory: string,
  files: Array<{ name: string; bytes: Uint8Array }>
): Promise<string[]> {
  return invoke<string[]>("save_page_exports", packExportFiles(files), {
    headers: { "x-directory-hex": encodeHex(directory) },
  });
}
