// Keep exact fractions until the final currency rounding step.
export function calculateAmount(input: string, digits: number): string {
  if (input.length > 80 || !/^\d+\.?\d*(?:[+−×÷]\d+\.?\d*)*$/.test(input)) throw Error('請完成算式');
  const tokens = input.split(/([+−×÷])/);
  const scale = BigInt(10 ** digits);
  const units = (token: string) => {
    const [whole, fraction = ''] = token.split('.');
    if (fraction.length > digits) throw Error('請檢查小數位');
    return BigInt(whole + fraction.padEnd(digits, '0'));
  };
  let sum = BigInt(0), denominator = BigInt(1);
  let term = units(tokens[0]), divisor = BigInt(1);
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i], value = units(tokens[i + 1]);
    if (op === '×') {
      term *= value;
      divisor *= scale;
    } else if (op === '÷') {
      if (!value) throw Error('不能除以零');
      term *= scale;
      divisor *= value;
    } else {
      sum = sum * divisor + term * denominator;
      denominator *= divisor;
      term = op === '+' ? value : -value;
      divisor = BigInt(1);
    }
  }
  const total = sum * divisor + term * denominator;
  if (total < 0) throw Error('金額不能為負數');
  const base = denominator * divisor;
  const rounded = (total + base / BigInt(2)) / base;
  const decimal = String(rounded % scale).padStart(digits, '0').replace(/0+$/, '');
  const result = String(rounded / scale) + (decimal ? '.' + decimal : '');
  if (result.length > 12) throw Error('金額超出上限');
  return result;
}
