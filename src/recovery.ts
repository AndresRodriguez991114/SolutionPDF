import type { PdfAnnotation } from "./PDF/pdfUtils";

/**
 * Copia de recuperación del documento abierto. Mientras hay cambios sin
 * guardar se escribe aquí (nunca sobre el PDF original) para poder
 * recuperarlos si la aplicación se cierra de forma inesperada.
 */
export interface RecoveryRecord {
  /** Ruta del PDF original; null si el documento aún no tiene archivo. */
  path: string | null;
  bytes: ArrayBuffer;
  annotations: PdfAnnotation[];
  /** Momento de la copia, en milisegundos desde epoch. */
  savedAt: number;
}

/** Espera tras el último cambio antes de escribir la copia. */
export const AUTOSAVE_DELAY_MS = 1500;

const DATABASE_NAME = "solutionpdf-recovery";
const STORE_NAME = "session";
const RECORD_KEY = "current";

function openRecoveryDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runInStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  return openRecoveryDatabase().then((database) => new Promise<T | undefined>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => {
      database.close();
      resolve(request ? request.result as T : undefined);
    };
    transaction.onerror = () => { database.close(); reject(transaction.error); };
    transaction.onabort = () => { database.close(); reject(transaction.error); };
  }));
}

// Las operaciones se encadenan para que una escritura tardía nunca pise un
// borrado posterior (por ejemplo, guardar justo después de una autocopia).
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation, operation);
  queue = result.catch(() => undefined);
  return result;
}

function isRecoveryRecord(value: unknown): value is RecoveryRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<RecoveryRecord>;
  return (record.path === null || typeof record.path === "string")
    && record.bytes instanceof ArrayBuffer
    && Array.isArray(record.annotations)
    && typeof record.savedAt === "number";
}

export function readRecovery(): Promise<RecoveryRecord | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return enqueue(async () => {
    const value = await runInStore<unknown>("readonly", (store) => store.get(RECORD_KEY));
    return isRecoveryRecord(value) ? value : null;
  });
}

export function writeRecovery(record: RecoveryRecord): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  return enqueue(async () => {
    await runInStore("readwrite", (store) => store.put(record, RECORD_KEY));
  });
}

export function clearRecovery(): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  return enqueue(async () => {
    await runInStore("readwrite", (store) => store.delete(RECORD_KEY));
  });
}

/** Hora corta (14:05) para la barra de estado. */
export function formatClockTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
}

/** Describe cuándo se hizo la copia: “hoy a las 14:05”, “ayer a las 9:30”… */
export function describeRecoveryTime(savedAt: number, now = Date.now()): string {
  const saved = new Date(savedAt);
  const today = new Date(now);
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(today) - startOfDay(saved)) / 86_400_000);
  const time = formatClockTime(savedAt);
  if (days === 0) return `hoy a las ${time}`;
  if (days === 1) return `ayer a las ${time}`;
  return `el ${saved.toLocaleDateString("es", { day: "numeric", month: "long" })} a las ${time}`;
}
