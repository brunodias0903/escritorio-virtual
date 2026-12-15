import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/**
 * Interface enxuta de armazenamento de blobs de anexos do chat.
 * Usa chaves content-addressed (SHA-256) para deduplicação automática.
 */
export interface AttachmentStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

/** Armazenamento em memória para desenvolvimento sem Postgres/disco e testes. */
export class MemoryAttachmentStorage implements AttachmentStorage {
  private readonly blobs = new Map<string, Buffer>();

  async put(key: string, data: Buffer): Promise<void> {
    if (!this.blobs.has(key)) {
      this.blobs.set(key, Buffer.from(data));
    }
  }

  async get(key: string): Promise<Buffer | null> {
    return this.blobs.get(key) ?? null;
  }

  async delete(key: string): Promise<void> {
    this.blobs.delete(key);
  }
}

/**
 * Armazenamento em disco local com sharding em subpastas (`ab/abcdef...`)
 * e escrita atômica (arquivo temporário + rename). Idempotente por SHA-256.
 */
export class LocalDiskAttachmentStorage implements AttachmentStorage {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = resolve(baseDir);
  }

  private pathFor(key: string): string {
    const clean = key.replace(/[^a-zA-Z0-9/_-]/g, '');
    const full = resolve(this.baseDir, clean);
    if (!full.startsWith(this.baseDir)) {
      throw new Error('invalid_storage_key');
    }
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const target = this.pathFor(key);
    await mkdir(dirname(target), { recursive: true });
    try {
      await readFile(target);
      // Conteúdo idêntico já salvo (deduplicação SHA-256)
      return;
    } catch {
      // Ainda não existe
    }
    const tmp = join(
      dirname(target),
      `.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    );
    await writeFile(tmp, data);
    await rename(tmp, target);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.pathFor(key));
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.pathFor(key));
    } catch {
      // ignora se já removido
    }
  }
}
