/**
 * Validates a Brazilian CPF (11 digits) including the two check digits.
 * Accepts formatted (000.000.000-00) or raw (00000000000) input.
 */
export function isValidCpf(raw: string): boolean {
  const cpf = raw.replace(/\D/g, '');
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const calcCheckDigit = (length: number): number => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) {
      sum += Number(cpf[i]) * (length + 1 - i);
    }
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };

  const d1 = calcCheckDigit(9);
  if (d1 !== Number(cpf[9])) return false;
  const d2 = calcCheckDigit(10);
  if (d2 !== Number(cpf[10])) return false;
  return true;
}