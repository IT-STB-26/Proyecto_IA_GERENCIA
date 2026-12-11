import { IqfLiveLine } from '../types';

/**
 * Las tres líneas IQF canónicas (IQF 1, 2 y 3). La fuente también trae
 * alias cortos; se prefiere el nombre largo con paréntesis.
 */
export function selectIqfLines(lineas: IqfLiveLine[]): IqfLiveLine[] {
  return [1, 2, 3].flatMap((number) => {
    const matches = lineas.filter((linea) =>
      new RegExp(`\\bIQF\\s*[-#]?\\s*${number}\\b`, 'i').test(linea.linea));
    const canonical = matches.find((linea) => linea.linea.includes('(')) ?? matches[0];
    return canonical ? [canonical] : [];
  });
}
