/* ------------------------------------------------------------------ */
/* Filtros globales                                                    */
/* ------------------------------------------------------------------ */

export interface DashboardFilters {
  fechaInicial: string; // YYYY-MM-DD
  fechaFinal: string; // YYYY-MM-DD
  turno: string; // '' = todos
}

export const TURNOS = ['A', 'B'] as const;

/* ------------------------------------------------------------------ */
/* Respuestas de la API                                                */
/* ------------------------------------------------------------------ */

export type DataRow = Record<string, unknown>;

/** Libras procesadas, incluyendo FRESCO y REEMPAQUE, por proceso. */
export interface NetProcessRow extends DataRow {
  proceso: string;
  libras: number;
  porcentaje: number;
}

/** Libras netas por proceso, agrupadas por período (día o mes) */
export interface NetProcessPeriodRow extends DataRow {
  periodo: string; // "YYYY-MM-DD" diario, "YYYY-MM" mensual
  proceso: string;
  libras: number;
  diasTrabajados: number;
  fechasTrabajadas: string[];
}

/**
 * Celda del reporte "Rendimientos IQF x Hora": una línea IQF en un
 * período. `librasPorHora` es el promedio simple de los rendimientos por
 * grupo (misma fórmula del reporte oficial de la planta); `grupos`
 * permite recalcular los promedios al totalizar filas/columnas.
 */
export interface IqfRateRow extends DataRow {
  periodo: string; // "YYYY-MM-DD" diario, "YYYY-MM" mensual
  linea: string;
  libras: number;
  horas: number;
  grupos: number;
  librasPorHora: number;
}

export type DashboardEndpoint =
  | 'compra-mp-gerencia/mensual'
  | 'libras-netas-proceso'
  | 'libras-netas-proceso-dia'
  | 'libras-netas-proceso-mes'
  | 'iqf-horas-trabajadas'
  | 'iqf-horas-trabajadas-mes'
  | 'iqf-libras-hora-dia'
  | 'iqf-libras-hora-mes'
  | 'pelado-por-estilo'
  | 'pelado-por-estilo-dia'
  | 'pelado-por-estilo-mes'
  | 'pelado-por-talla'
  | 'pelado-por-talla-dia'
  | 'pelado-por-talla-mes'
  | 'pelado-personal'
  | 'pelado-personal-dia'
  | 'pelado-personal-mes'
  | 'recepcion-remisiones'
  | 'descabezado-por-dia'
  | 'descabezado-por-dia-mes'
  | 'clasificado-inventario'
  | 'clasificado-inventario-detalle'
  | 'clasificado-por-maquina'
  | 'clasificado-por-talla'
  | 'clasificado-por-talla-dia'
  | 'clasificado-por-talla-mes'
  | 'inventario-fresco-recepcion'
  | 'inventario-fresco-cola'
  | 'inventario-fresco-clasificado'
  | 'inventario-fresco-pelado'
  | 'exportaciones-por-estilo'
  | 'exportaciones-contenedores'
  | 'exportaciones-por-cliente-mes'
  | 'compra-mp-por-proveedor'
  | 'compra-mp-por-proveedor-dia'
  | 'compra-mp-por-item'
  | 'compra-mp-por-talla'
  | 'compra-mp-materia-prima';

/** Contador en vivo de una línea IQF (día de producción en curso) */
export interface IqfLiveLine {
  linea: string;
  libras: number;
  cajas: number;
  librasUltimaHora: number;
  librasPorHora: number;
  primeraCaja: string; // "HH:MM" hora de planta
  ultimaCaja: string;
  minutosDesdeUltima: number;
  activa: boolean;
}

export interface IqfShiftComparison {
  turno: string;
  lineas: { linea: string; libras: number; horas: number; librasPorHora: number | null }[];
  libras: number;
  horasEquipo: number;
  sumatoriaLibrasPorHora: number | null;
}

export interface IqfLiveResponse {
  dia: string; // YYYY-MM-DD del día de producción mostrado
  actualizado: string; // ISO timestamp de la lectura
  lineas: IqfLiveLine[];
  turnos?: IqfShiftComparison[];
}

/** Libras peladas por estilo (PD, PPV, PPV-FR, PPV-UK, COOK, etc.) */
export interface PeladoStyleRow extends DataRow {
  estilo: string;
  libras: number;
  porcentaje: number;
}

/** Libras peladas por estilo, agrupadas por período (día o mes) */
export interface PeladoStylePeriodRow extends DataRow {
  periodo: string; // "YYYY-MM-DD" diario, "YYYY-MM" mensual
  estilo: string;
  libras: number;
}

/** Libras peladas por talla (fuente: STB_data) */
export interface PeladoTallaRow extends DataRow {
  personas?: number;
  horasPelado?: number | null;
  personasPlanta?: number;
  horasPeladoPlanta?: number | null;
  rendimientosPersonas?: { libras: number; horas: number; rendimiento: number }[];
  rendimientosPersonasPlanta?: { libras: number; horas: number; rendimiento: number }[];
  talla: string;
  libras: number;
  porcentaje: number;
  librasConHoras?: number;
  horasPersona?: number;
  librasHoraPersona?: number | null;
  librasHoraPersonaPlanta?: number | null;
}

/** Libras peladas por talla, agrupadas por período (día o mes) */
export interface PeladoTallaPeriodRow extends DataRow {
  periodo: string; // "YYYY-MM-DD" diario, "YYYY-MM" mensual
  talla: string;
  libras: number;
}

/**
 * Personal y pago real de pelado (fuente: STB_data.dbo.V_PagosxPeladoIndividualPBI).
 * `empleados` = headcount real (personas distintas).
 */
export interface PeladoPersonalRow extends DataRow {
  empleados: number;
  libras: number;
  valor: number;
}

/** Personal y pago de pelado, agrupado por período (día o mes) */
export interface PeladoPersonalPeriodRow extends DataRow {
  periodo: string; // "YYYY-MM-DD" diario, "YYYY-MM" mensual
  empleados: number;
  libras: number;
  valor: number;
}

/** Libras peladas hoy por estilo (fuente: STB_data.dbo.PES_ASIGNACION_LIBRAS_EMPLEADOS) */
export interface PeladoLibrasHoyEstilo {
  estilo: string;
  libras: number;
  librasPorHora: number;
}

export interface PeladoLibrasHoyResponse {
  dia: string; // YYYY-MM-DD, siempre hoy
  actualizado: string; // ISO timestamp de la lectura
  estilos: PeladoLibrasHoyEstilo[];
  total: number;
  horasTrabajadas: number;
  librasPorHoraPromedio: number;
  /** Producción real de todo el equipo en los últimos 60 minutos. */
  ritmoUltimaHora: { libras: number; desde: string; hasta: string };
}

/** Libras clasificadas hoy por máquina, en vivo (fuente: CL_LLENADO_RECIPIENTES) */
export interface ClasificadoPorMaquinaHoyItem extends DataRow {
  maquina: string;
  libras: number;
  horas: number;
  librasPorHora: number;
}

export interface ClasificadoPorMaquinaHoyResponse {
  dia: string; // YYYY-MM-DD, siempre hoy
  actualizado: string; // ISO timestamp de la lectura
  maquinas: ClasificadoPorMaquinaHoyItem[];
}

/** Libras peladas hoy por talla (fuente: STB_data.dbo.PES_ASIGNACION_LIBRAS_EMPLEADOS) */
export interface PeladoLibrasHoyTalla {
  talla: string;
  libras: number;
}

export interface PeladoLibrasHoyTallaResponse {
  dia: string; // YYYY-MM-DD, siempre hoy
  actualizado: string; // ISO timestamp de la lectura
  tallas: PeladoLibrasHoyTalla[];
  total: number;
}

/**
 * Actividad de pelado por sala (fuente: STB_data). `personasActivas` = nº
 * de empleados con destajo de pelado hoy en la sala; `librasUltimos30Min`
 * es de los últimos 30 minutos; `librasPeladasHoy` es el acumulado del día
 * y `librasPorHora` = librasPeladasHoy / horas transcurridas del día.
 */
export interface PeladoSalaRow {
  sala: string;
  /** Rango de talla con más libras hoy; incluye empates. */
  tallaMasPelada: string | null;
  tallasHoy: { talla: string; libras: number }[];
  personasActivas: number;
  librasUltimos30Min: number;
  librasPeladasHoy: number;
  librasPorHora: number;
  pagoAcumuladoHoy: number;
  empleadosRegistrandoHoy: number;
  horasTrabajadas: number;
}

export interface PeladoPorSalaResponse {
  /** Mismo corte de registros que las libras por sala. */
  detalleTallas: PeladoTallaRow[];
  dia: string; // YYYY-MM-DD, siempre hoy
  actualizado: string; // ISO timestamp de la lectura
  horasTranscurridas: number; // horas desde el primer registro de pelado de hoy; divisor de librasPorHora
  salas: PeladoSalaRow[];
}

/* ------------------------------------------------------------------ */
/* Contadores "en vivo" de los módulos de proceso                      */
/* ------------------------------------------------------------------ */

export interface RecepcionResumen {
  dia: string;
  actualizado: string;
  librasRecibidasHoy: number;
  librasRecibidasSemana: number;
  librasRecibidasMes: number;
  librasPendientesProcesar: number;
  librasRemisionHoy: number;
  librasBasuraHoy: number;
  librasColaHoy: number;
  librasCabezaHoy: number;
  totalCabezaColaHoy: number;
  rendimientoPlantaHoy: number;
}

export interface DescabezadoResumen {
  salas: PeladoPorSalaResponse['salas'];
  dia: string;
  actualizado: string;
  librasColaDia: number;
  librasEnterasSemana: number;
  librasEnterasMes: number;
  personasDia: number;
  librasPromedioPorHora: number;
}

export interface ClasificadoResumen {
  dia: string;
  actualizado: string;
  semanaInicio: string;
  semanaFin: string;
  librasClasificadasHoy: number;
  librasClasificadasSemana: number;
  librasClasificadasMes: number;
  librasClasificadasPorHora: number;
}

export interface ExportacionesResumen {
  semanaInicio: string;
  semanaFin: string;
  actualizado: string;
  librasFrancia: number;
  contenedoresFrancia: number;
  contenedoresUK: number;
  librasUK: number;
  librasACHolding: number;
  librasTerceros: number;
  librasTotal: number;
}

/**
 * Compra de materia prima — libras recibidas hoy, semana y mes.
 * `librasPromedioSemana` = libras del mes / nº de semanas del mes actual.
 */
export interface CompraMpResumen {
  semanaInicio: string;
  semanaFin: string;
  actualizado: string;
  librasRecibidasHoy: number;
  librasRecibidasSemana: number;
  librasRecibidasMes: number;
  librasPromedioSemana: number;
}

/** Fila del widget "libras recibidas por año/mes/gramaje/proveedor". */
export interface CompraMpMateriaPrimaRow extends DataRow {
  anio: number;
  mes: string; // "YYYY-MM"
  gramaje: string;
  proveedor: string;
  libras: number;
}

/** Producción en tiempo real: cada proceso llega por separado para que un fallo no oculte los demás. */
export type LiveSection<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ProduccionTiempoRealResponse {
  actualizado: string;
  descabezado: LiveSection<DescabezadoResumen>;
  clasificado: LiveSection<{ resumen: ClasificadoResumen; maquinas: ClasificadoPorMaquinaHoyItem[]; personasPorMaquina: { numero: number; personas: number }[] }>;
  pelado: LiveSection<{ hoy: PeladoLibrasHoyResponse; metaDiaria: number | null; salas: PeladoPorSalaResponse['salas'] }>;
  iqf: LiveSection<IqfLiveResponse & { personasPorIqf: { numero: number; personas: number }[] }>;
}

export type ProcesoResumen =
  | RecepcionResumen
  | DescabezadoResumen
  | ClasificadoResumen
  | ExportacionesResumen
  | CompraMpResumen;

/* ------------------------------------------------------------------ */
/* Configuración dinámica de gráficos (contrato para el Agente IA)     */
/*                                                                     */
/* Ningún gráfico del dashboard está hardcodeado: cada widget se       */
/* construye a partir de un ChartConfig serializable en JSON. En la    */
/* Fase 2, el agente de IA generará estos objetos en tiempo real.      */
/* ------------------------------------------------------------------ */

export type ChartType = 'bar' | 'column' | 'line' | 'area' | 'donut' | 'pie' | 'funnel' | 'table' | 'cards';

/* ------------------------------------------------------------------ */
/* Tipos del Asistente IA                                              */
/* ------------------------------------------------------------------ */

/** Configuración de gráfica generada por el agente IA (sin endpoint) */
export interface AiChartConfig {
  id: string;
  type: Exclude<ChartType, 'table'>;
  title: string;
  subtitle?: string;
  xField: string;
  yField: string | string[];
  seriesField?: string;
  seriesNames?: string[];
  valueFormat?: ValueFormat;
  sort?: ChartSort;
  colors?: string[];
}

/** Gráfica + datos devueltos por el agente IA */
export interface AiChartResult {
  config: AiChartConfig;
  rows: DataRow[];
}

/** Respuesta del backend /api/ai/chat */
export interface AiChatResponse {
  message: string;
  charts: AiChartResult[];
}

/** Mensaje en la conversación del panel de IA */
export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
  charts?: AiChartResult[];
  timestamp: string;
}

export type ValueFormat = 'number' | 'decimal' | 'percent' | 'currency';

export interface ChartSort {
  field: string;
  direction: 'asc' | 'desc';
}

export interface ChartGridSpan {
  xs: number;
  md: number;
  lg?: number;
}

export interface ChartConfig {
  /** Identificador único del widget */
  id: string;
  /** Tipo de visualización */
  type: ChartType;
  /** Título mostrado en la tarjeta */
  title: string;
  /** Vista inicial cuando el widget permite alternar tabla y gráfica. */
  defaultView?: 'table' | 'chart';
  /** Subtítulo opcional */
  subtitle?: string;
  /** Endpoint de datos: /api/dashboard/{endpoint} */
  endpoint: DashboardEndpoint;
  /** Campo del eje X / etiquetas (filas en type "table") */
  xField: string;
  /** Etiqueta de la primera columna en type "table" */
  xLabel?: string;
  /** Campo(s) numérico(s) a graficar */
  yField: string | string[];
  /** Campo que pivotea en columnas (type "table") o en series */
  seriesField?: string;
  /** Valores de serie que no deben mostrarse en la tabla/gráfica */
  excludedSeriesValues?: string[];
  /** Cantidad máxima de períodos más recientes que se deben mostrar */
  maxPeriods?: number;
  /** En gráficas diarias, completa el eje con todas las fechas del filtro */
  completeFilteredDateRange?: boolean;
  /** Reduce automáticamente las etiquetas del eje según la amplitud del rango */
  adaptiveDateTicks?: boolean;
  /** Grafica únicamente las fechas elegidas por el muestreo adaptativo del eje */
  visibleDatePointsOnly?: boolean;
  /** Forma de unir observaciones en gráficas de línea */
  lineCurve?: 'straight' | 'smooth' | 'stepline';
  /** Muestra un marcador por cada observación aunque se reduzcan las etiquetas del eje */
  showAllDataMarkers?: boolean;
  /** Presenta meses abreviados y el año en una segunda línea del eje X. */
  monthYearAxis?: boolean;
  /** Muestra siempre la abreviatura del mes en las etiquetas del eje X. */
  monthAbbreviationAxis?: boolean;
  /** Agrega a la gráfica una serie con el promedio ponderado de cada período. */
  showPeriodAverageSeries?: boolean;
  /** Campo de peso para promedios ponderados al totalizar (type "table") */
  weightField?: string;
  /** Operación utilizada para los totales de una tabla pivote */
  totalAggregation?: 'weightedAverage' | 'sum';
  /**
   * Columna auxiliar de una tabla pivote (type "table") con un valor por
   * período (no desglosado por serie), por ejemplo horas trabajadas o
   * personas. Se muestran, en orden, entre la columna de período y las
   * columnas de serie.
   */
  extraColumns?: {
    field: string;
    label: string;
    unit?: string;
    format?: ValueFormat;
  }[];
  /** Agrega una fila "Promedio" (media simple por columna) bajo el Grand Total de una tabla pivote, ambas fijas al fondo. */
  showAverageRow?: boolean;
  /**
   * Agrega a la derecha del Grand Total una columna con el promedio por día de cada fila:
   * total de la fila / valor de `daysField` del período. En el pie usa total general / suma de días.
   */
  dailyAverageColumn?: { daysField: string; label: string; unit?: string };
  /** Rendimiento por persona: total de libras / horas / personas del período. */
  stickyFirstColumnMobile?: boolean;
  stickyFirstColumn?: boolean;
  mobileSummaryOnly?: boolean;
  trailingTextColumns?: { field: string; label: string }[];
  hourlyPerPersonColumn?: { hoursField: string; peopleField: string; valueField?: string };
  /** Ritmo del equipo completo: libras totales / horas del período. */
  teamHourlyColumn?: { hoursField: string; valueField?: string };
  /** Etiqueta de la fila de promedio (por defecto "Promedio"). */
  averageLabel?: string;
  /** El promedio divide solo entre los períodos con algún valor distinto de 0 (ej. meses rellenados en 0). */
  averageActivePeriodsOnly?: boolean;
  /** Agrega una fila con la participación porcentual de cada serie sobre el total general. */
  showShareRow?: boolean;
  /**
   * Vista alternativa de gráfica para widgets type "table": habilita el
   * selector Tabla/Gráfica y define el tipo de gráfica comparativa.
   */
  altChartType?: Exclude<ChartType, 'table'>;
  /** Vista adicional de tendencia sin reemplazar la gráfica principal */
  trendChartType?: 'line' | 'area';
  /** Nombres legibles para cada serie (paralelo a yField) */
  seriesNames?: string[];
  /** Orden aplicado a los datos antes de graficar */
  sort?: ChartSort;
  /** Formato de los valores en tooltips y ejes */
  valueFormat?: ValueFormat;
  /** Paleta de colores personalizada */
  colors?: string[];
  /** Mantiene el mismo color para una categoría según su etiqueta, aunque cambie el orden. */
  colorByLabel?: boolean;
  /** Agrega al final una tarjeta con la suma de todos los valores */
  showTotalCard?: boolean;
  /** Etiqueta de unidad mostrada bajo el valor en type "cards" (default: "lbs netas") */
  unitLabel?: string;
  /**
   * Campo con una tasa (p. ej. libras/hora) a mostrar junto al valor
   * principal en type "cards", con el mismo estilo de dos valores que
   * usan las tarjetas en vivo de Pelado e IQF.
   */
  rateField?: string;
  /** Etiqueta de unidad de la tasa (default: "lbs/h") */
  rateUnit?: string;
  /**
   * Campo de peso (p. ej. horas) para recalcular la tasa de la tarjeta
   * "TOTAL" como suma(valor)/suma(peso) en vez de un promedio simple.
   */
  rateWeightField?: string;
  /** Alto del gráfico en px */
  height?: number;
  /** Tamaño del widget en la grilla responsive */
  gridSpan?: ChartGridSpan;
}

export interface IqfShiftWeekResponse {
  fechaInicial: string;
  fechaFinal: string;
  dias: { dia: string; turnos: IqfShiftComparison[] }[];
}

export interface IqfRingUnitsPeriod {
  desde: string;
  hasta: string;
  unidades: number;
  sinConversionLb: number;
}

/** Unidades de aros: rango filtrado y día, semana y mes hasta la fecha final. */
export interface IqfRingUnitsResponse {
  rango: IqfRingUnitsPeriod;
  dia: IqfRingUnitsPeriod;
  semana: IqfRingUnitsPeriod;
  mes: IqfRingUnitsPeriod;
}
