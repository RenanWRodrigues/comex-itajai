/**
 * ISO 6346 container numbers: 3-letter owner code + category letter (U, J or Z) + 6-digit serial + check digit.
 * Check digit: letters take the values 10…38 skipping multiples of 11; each of the first 10 characters is
 * multiplied by 2^position, the sum mod 11 is the digit (10 counts as 0).
 */
const LETTER_VALUES: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  let v = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (v % 11 === 0) v++;
    out[ch] = v++;
  }
  return out;
})();

const SHAPE = /^[A-Z]{3}[UJZ]\d{7}$/;

/** Check digit for the first 10 characters ("CSQU305438" → 3). */
export function checkDigit(first10: string): number {
  if (!/^[A-Z]{3}[UJZ]\d{6}$/.test(first10)) throw new RangeError(`Prefixo de contêiner inválido: ${first10}`);
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = first10[i]!;
    const value = i < 4 ? LETTER_VALUES[ch]! : Number(ch);
    sum += value * 2 ** i;
  }
  return (sum % 11) % 10;
}

export function isValidContainer(no: string): boolean {
  if (!SHAPE.test(no)) return false;
  return checkDigit(no.slice(0, 10)) === Number(no[10]);
}

/** Full number from owner + category + serial ("YLM", "U", 123456 → "YLMU1234565"). */
export function containerNumber(owner: string, category: 'U' | 'J' | 'Z', serial: number): string {
  const first10 = `${owner}${category}${String(serial).padStart(6, '0')}`;
  return `${first10}${checkDigit(first10)}`;
}
