import { createDiplomaPdf } from './pdf-signature-engine';

// Runs in a worker thread: only CPU-heavy PDF rendering, never signing keys.
export default async function render(
  parameters: Parameters<typeof createDiplomaPdf>,
): Promise<Uint8Array> {
  return createDiplomaPdf(...parameters);
}
