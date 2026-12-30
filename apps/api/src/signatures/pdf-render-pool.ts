import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { Piscina } from 'piscina';
import { createDiplomaPdf } from './pdf-signature-engine';

type RenderParameters = Parameters<typeof createDiplomaPdf>;

export function renderWorkerCount(
  configured = process.env.PDF_RENDER_WORKERS,
  cores = availableParallelism(),
) {
  const automatic = Math.min(4, Math.max(1, cores - 1));
  if (!configured?.trim()) return automatic;
  const value = Number(configured);
  return Number.isInteger(value) && value >= 0 && value <= 16
    ? value
    : automatic;
}

export class PdfRenderPool {
  private pool?: Piscina;
  // Only compiled builds have the .js worker; ts-jest renders on the main thread.
  constructor(
    private readonly filename = resolve(__dirname, 'pdf-render.worker.js'),
  ) {}

  async render(...parameters: RenderParameters): Promise<Buffer> {
    const workers = renderWorkerCount();
    if (!workers || !existsSync(this.filename))
      return createDiplomaPdf(...parameters);
    this.pool ??= new Piscina({
      filename: this.filename,
      minThreads: 0,
      maxThreads: workers,
      idleTimeout: 30_000,
    });
    const bytes = (await this.pool.run(parameters)) as Uint8Array;
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  async close() {
    const pool = this.pool;
    this.pool = undefined;
    await pool?.destroy();
  }
}
