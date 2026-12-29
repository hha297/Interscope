/**
 * Coexistence shim for `maplibre-gl` v5 + `mapbox-gl` v3 in the same JS runtime.
 *
 * Root cause of `TypeError: Cannot read properties of undefined (reading 'omit')`:
 * - `maplibre-gl` defines `_classRegistryKey` on global `Object`, `Set`, and `Error`
 *   at module evaluation time (`Set._classRegistryKey = 'Set'`, `Error._classRegistryKey = 'Error'`).
 * - `mapbox-gl`'s Web Worker serializer (`ws()`) checks `e.constructor._classRegistryKey`; it
 *   does NOT register `Set` or `Error` in its `gs` table (expecting `_classRegistryKey` to be
 *   `undefined` so native `instanceof Set` / `instanceof Error` branches run). When `Set._classRegistryKey`
 *   is `'Set'`, `mapbox-gl` evaluates `gs['Set'].omit` -> `undefined.omit` and crashes worker tile parsing.
 *
 * Pre-defining `_classRegistryKey` as `configurable: true, writable: true` BEFORE either library
 * is imported lets us toggle the active global keys cleanly whenever switching engines.
 */

const SHARED_GLOBALS: Array<Function> = [Object, Set, Error];

for (const ctor of SHARED_GLOBALS) {
  const desc = Object.getOwnPropertyDescriptor(ctor, '_classRegistryKey');
  if (!desc) {
    Object.defineProperty(ctor, '_classRegistryKey', {
      value: undefined,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
}

export function activateClassRegistryForEngine(engine: 'maplibre' | 'mapbox'): void {
  try {
    Object.defineProperty(Object, '_classRegistryKey', {
      value: 'Object',
      writable: true,
      configurable: true,
      enumerable: false,
    });
    Object.defineProperty(Set, '_classRegistryKey', {
      value: engine === 'maplibre' ? 'Set' : undefined,
      writable: true,
      configurable: true,
      enumerable: false,
    });
    Object.defineProperty(Error, '_classRegistryKey', {
      value: engine === 'maplibre' ? 'Error' : undefined,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  } catch {
    // Fallback direct assignment when descriptor is already writable
    const setAny = Set as unknown as { _classRegistryKey?: string };
    const errAny = Error as unknown as { _classRegistryKey?: string };
    setAny._classRegistryKey = engine === 'maplibre' ? 'Set' : undefined;
    errAny._classRegistryKey = engine === 'maplibre' ? 'Error' : undefined;
  }
}
