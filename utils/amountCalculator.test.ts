import { expect, test } from 'vitest';
import { calculateAmount } from './amountCalculator';
test('money arithmetic rounds once and respects precedence', () => {
  expect(calculateAmount('1.1+2×3−1÷2', 2)).toBe('6.6');
  expect(calculateAmount('1÷3×3', 2)).toBe('1');
  expect(calculateAmount('0.1+0.2', 2)).toBe('0.3');
  expect(calculateAmount('1÷8', 2)).toBe('0.13');
  expect(calculateAmount('5÷2', 0)).toBe('3');
  expect(calculateAmount('1÷3+2÷3', 2)).toBe('1');
});
test('invalid results never become amounts', () => {
  for (const input of ['1−2','2÷0','3+','1.123','999999999999×2']) expect(() => calculateAmount(input,2)).toThrow();
});
