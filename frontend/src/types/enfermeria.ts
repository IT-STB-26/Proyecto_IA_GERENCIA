export interface EnfermeriaColumns {
  titulo?: string;
  etiquetas: string[];
  etiquetasDetalle?: string[];
  series: { genero?: string; nombre: string; color: string; valores: number[] }[];
}
export interface EnfermeriaBar { etiqueta: string; valor: number; porcentaje: number; color: string }
export interface EnfermeriaDashboard {
  filtros: { preset: string; desde: string; hasta: string; departamento: string; genero: string };
  opciones: { presets: { id: string; nombre: string }[]; departamentos: string[]; generos: { id: string; nombre: string }[] };
  hayDatos: boolean;
  indicadores: {
    consultas: { total: number; promedioPorDia: number };
    trabajadoresAtendidos: { total: number; porcentajePlanilla: number | null };
    diasIncapacidad: { total: number; consultasConIncapacidad: number };
    promedioIncapacidad: number;
    sexo: { porcentajeMujeres: number; porcentajeHombres: number; mujeres: number; hombres: number };
  };
  graficas: {
    evolucion: EnfermeriaColumns;
    porTipo: EnfermeriaBar[]; porCategoria: EnfermeriaBar[]; enfermedadesFrecuentes: EnfermeriaBar[]; porDepartamento: EnfermeriaBar[];
    porEdadSexo: EnfermeriaColumns;
    trabajadoresConMasConsultas: { nombre: string; codigo: string; departamento: string; consultas: number; diasIncapacidad: number }[];
  };
}
