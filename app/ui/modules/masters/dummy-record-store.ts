export type DummyRecord = { id: string };

export function createDummyRecordStore<T extends DummyRecord>(storageKey: string, seed: T[]) {
  function read(): T[] {
    if (typeof window === "undefined") return seed;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) return seed;
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : seed;
    } catch {
      return seed;
    }
  }

  function write(rows: T[]) {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(storageKey, JSON.stringify(rows));
  }

  return {
    list() {
      return read();
    },
    get(id: string) {
      return read().find((row) => row.id === id) ?? null;
    },
    create(values: Omit<T, "id">, prefix: string) {
      const record = { id: `${prefix}-${Date.now()}`, ...values } as T;
      write([record, ...read()]);
      return record;
    },
    update(id: string, values: Omit<T, "id">) {
      write(read().map((row) => (row.id === id ? ({ ...row, ...values } as T) : row)));
    },
    patch(id: string, values: Partial<T>) {
      write(read().map((row) => (row.id === id ? ({ ...row, ...values } as T) : row)));
    },
  };
}
