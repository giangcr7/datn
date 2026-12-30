import { renderWorkerCount } from './pdf-render-pool';

describe('PDF render pool size', () => {
  it.each([
    [undefined, 12, 4],
    ['', 2, 1],
    [undefined, 1, 1],
    ['0', 12, 0],
    ['6', 12, 6],
    ['99', 12, 4],
    ['invalid', 12, 4],
  ])('resolves %s on %i cores to %i workers', (configured, cores, expected) => {
    // An explicit undefined would fall back to the environment variable.
    expect(renderWorkerCount(configured ?? '', cores)).toBe(expected);
  });
});
