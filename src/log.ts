const PRECISION = 104n;
const ONE = 1n << PRECISION;
const LN2 = logRatio(2n, 1n);
const MAX_CACHED = 4096;
const cache = new Map<number, number>([[1, 0]]);

/**
 * Natural logarithm of a positive number, rounded to the nearest double.
 *
 * `Math.log` can be off by one unit in the last place, depending on the engine.
 * Python's is not in practice. That bit decides the order of phrases whose
 * scores are otherwise equal. Callers pass few distinct values, so the slower
 * fixed-point arithmetic runs rarely.
 */
export function preciseLog(value: number): number {
  const cached = cache.get(value);
  if (cached != null) return cached;

  let exponent = 0;
  let mantissa = value;
  for (; mantissa >= 1.5; mantissa /= 2) exponent += 1;
  for (; mantissa < 0.75; mantissa *= 2) exponent -= 1;
  const scaled = BigInt(mantissa * 2 ** 53);
  const result = Number(BigInt(exponent) * LN2 + logRatio(scaled, 1n << 53n)) / 2 ** Number(PRECISION);

  if (cache.size >= MAX_CACHED) cache.clear();
  cache.set(value, result);
  return result;
}

/** ln(a / b) in fixed point, from the series of 2 * atanh((a - b) / (a + b)). */
function logRatio(a: bigint, b: bigint): bigint {
  const z = ((a - b) * ONE) / (a + b);
  let sum = 0n;
  let power = z;
  for (let divisor = 1n; power !== 0n; divisor += 2n) {
    sum += power / divisor;
    power = (((power * z) / ONE) * z) / ONE;
  }
  return 2n * sum;
}
