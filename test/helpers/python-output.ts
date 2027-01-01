export function parsePythonNumber(line: string): number {
  const parsed = JSON.parse(line) as unknown;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) {
    throw new TypeError(`Invalid Python numeric result: ${line}`);
  }
  return parsed;
}
