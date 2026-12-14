/** Общие помощники presenter'ов: числа в русском формате. */
export const formatNumber = (value: number, maxFractionDigits = 2): string =>
  new Intl.NumberFormat('ru-RU', { maximumFractionDigits: maxFractionDigits }).format(value);

export const signed = (value: number): string => `${value > 0 ? '+' : ''}${formatNumber(value, 1)}`;
