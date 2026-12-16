export type ColumnFilters = Record<string, string[]>;

export function matchesColumnFilters(filters: ColumnFilters, valueFor: (column: string) => string | number): boolean {
  return Object.entries(filters).every(([column, selected]) => !selected.length || selected.includes(String(valueFor(column))));
}

export function columnFilterOptions(values: (string | number)[], format: (value: string | number) => string = String) {
  return [...new Map(values.map(value => [String(value), { value: String(value), label: format(value) }])).values()]
    .sort((a, b) => a.value.localeCompare(b.value, 'es', { numeric: true }));
}
