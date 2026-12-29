import {
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import type { DashboardView } from './DashboardLayout';

type HelpSection = {
  title: string;
  body: string;
};

type PageHelp = {
  title: string;
  purpose: string;
  sections: HelpSection[];
  dataNote?: string;
};

const PAGE_HELP: Record<DashboardView, PageHelp> = {
  enfermeria: { title: 'Enfermería', purpose: 'Estadísticas de las consultas de enfermería y salud ocupacional.', sections: [{ title: 'Filtros', body: 'Selecciona periodo, departamento y género. Al editar una fecha, el periodo pasa a Personalizado y se consultan ambas fechas.' }, { title: 'Indicadores y gráficas', body: 'Los cinco indicadores, seis gráficas y la tabla conservan los valores y el orden de SSO. Pasa el cursor sobre las columnas para ver los detalles y el total.' }, { title: 'Acceso', body: 'Requiere el permiso Enfermería. Los datos solo permanecen en esta página mientras está abierta; Actualizar vuelve a consultar la fuente.' }] },
  'compra-mp-gerencia': { title: 'Compra MP Gerencial', purpose: 'Misma pantalla de Compra de materia prima, con compras y costos de la API.', sections: [{ title: 'Resumen y proveedores', body: 'Las tarjetas muestran libras, costo USD y costo por libra de hoy, semana y mes, y el promedio semanal. El selector Cola (WSO) / Entero (HOSO) cambia las libras de estas tarjetas y el costo por libra de toda la página. Proveedores permite mostrar u ocultar empresas en todos los reportes; la selección se guarda separada de la página original. WSO y Entero usan las libras de origen.' }, { title: 'Reportes', body: 'Diario usa las fechas seleccionadas; Semanal compara las últimas doce semanas y Mensual muestra el año en curso. Por talla muestra la matriz de proveedores y tallas. Elegir una vista reemplaza las tarjetas en el mismo bloque; pulsarla de nuevo restaura las tarjetas. Cada vista permite alternar Libras WSO, Libras HOSO y Ver costos, y conserva su propia selección. La tabla mensual se ordena de enero a diciembre y se consulta desde el botón Mensual del mismo bloque de proveedores.' }, { title: 'Costo por libra', body: 'Cada tarjeta de proveedor muestra el costo por libra del rango seleccionado, de un día a todo el año: costo de compra ÷ libras con precio. TOTAL muestra el promedio general ponderado de los proveedores visibles. El selector Cola (WSO) / Entero (HOSO) de la parte superior cambia las libras usadas en la división. Las libras sin precio no entran en este cálculo.' }, { title: 'Costo', body: 'Cada proveedor/cliente y talla conserva el precio ponderado y el monto dolarizado calculados por la API. El compromiso tiene prioridad; si no hay precio pactado, se usa la factura y su tasa. Sin precio se incluyen libras, pero no se inventa un costo. El diario consulta cada fecha a la fuente y admite hasta 366 días.' }] },
  'reportes-ejecutivos': { title: 'Reportes Ejecutivos', purpose: 'Consulta producción por proceso, por proceso y tipo de cliente, o por cliente.', sections: [{ title: 'Fechas', body: 'Por defecto muestra desde el primer día del mes hasta hoy. Abre Filtros para elegir otro rango o mes. Las tres vistas usan el mismo período.' }, { title: 'Detalle de una fila', body: 'Haz clic sobre una fila para abrir sus libras por día y sus órdenes de producción agrupadas por cliente en una sola celda que abarca sus órdenes, con subtotales, tipo de cliente, proceso, talla y estilo final. El detalle respeta la selección de esa fila y sus fechas. También puedes abrirlo con Enter o la barra espaciadora. Si hay nuevas lecturas desde la carga del resumen, el modal avisa del cambio.' }, { title: 'Totales', body: 'Cantidad de aros se calcula por ítem: libras de Aros ÷ libras por máster × anillos por máster, usando la configuración de Exportaciones. Si faltan conversiones válidas, pasa el mouse sobre la cantidad de aros para ver el código y nombre de cada ítem sin configuración y sus libras pendientes de convertir. Las tres vistas conservan toda la producción ejecutiva, incluido Almacenamiento. Los totales se calculan con la precisión original y las filas se muestran a dos decimales. Actualizar consulta las lecturas más recientes.' }] },
  'ordenes-compra': { title: 'Órdenes de compra activas', purpose: 'Consulta contratos y productos pendientes por cliente.', sections: [{ title: 'Filtros por columna', body: 'Usa los filtros de Cliente, Contrato / orden, Código de producto y Producto para buscar y seleccionar varios valores. Los filtros se combinan y actualizan indicadores y totales. Limpiar todos los filtros restaura la tabla.' }, { title: 'Productos y actualización', body: 'Cada contrato agrupa sus productos, con código, kilos, masters y semanas de atraso por línea. Las órdenes se agrupan por cliente. El subtotal azul suave suma los kilos y masters de todas sus órdenes filtradas y muestra su mayor atraso. La paginación mantiene completo cada cliente. La consulta se actualiza cada minuto y también manualmente.' }], dataNote: 'Consulta de lectura de ordenes-venta. Requiere el permiso Órdenes de compra activas.' },
  'resumen-ordenes-compra': { title: 'Resumen de órdenes de compra', purpose: 'Consulta solicitado, producido, pendiente, atraso y HOSO por cliente, estilo y talla.', sections: [{ title: 'Períodos y filtros', body: 'Selecciona los períodos de pedidos que deseas consultar. Los encabezados de Cliente, Estilo y Talla permiten buscar y seleccionar varios valores. Los subtotales y el total corresponden a las líneas filtradas.' }, { title: 'Importes y actualización', body: 'Las tarjetas muestran solicitado, producido, pendiente y atrasado según los filtros. El selector kg/lbs convierte las cantidades de producto y las tarjetas; HOSO conserva sus libras. Los subtotales de estilo son lilas y los de cliente azules; solo el importe atrasado positivo se muestra en rojo. Los kilos y las libras HOSO pendientes vienen de la API. El porcentaje de los subtotales se calcula como atrasado dividido entre solicitado. Actualización automática cada minuto y manual.' }], dataNote: 'Consulta de lectura de resumen-pedido. Requiere el permiso independiente Resumen de órdenes de compra.' },
  rankings: { title: 'Rankings', purpose: 'Muestra los 10 empleados con más libras peladas y los 10 con más libras descabezadas.', sections: [{ title: 'Compartir pantalla', body: 'Solo un administrador puede crear enlaces permanentes desde Compartir pantalla. El visitante introduce un código una vez y el navegador recuerda su acceso. Cambiar el código bloquea los dispositivos anteriores y revocar bloquea el enlace. La pantalla compartida solo permite leer Rankings y la actividad de salas.' }, { title: 'Distribución', body: 'Cada proceso muestra un top 10, dividido en dos columnas de cinco personas. Debajo aparece Actividad de Pelado por Sala con todas las salas, sus totales y las mismas columnas de Pelado, excepto Libras 30 min. La vista compacta aprovecha el alto disponible.' }, { title: 'Período', body: 'Muestra exclusivamente el día actual en hora de Honduras, sin filtros de fecha. Actualiza automáticamente cada cinco minutos.' }, { title: 'Conteo', body: 'Agrupa libras por ID de empleado entre todas sus líneas y excluye registros anulados. No exige asignación actualmente activa para conservar producción histórica. En empates se ordena por ID. Los nombres corresponden al último registro histórico disponible hasta la fecha final; si falta nombre se muestra el ID.' }] },
  'resumen-procesos': { title: 'Productividad', purpose: 'Compara las libras por hora de Descabezado, Clasificado, Pelado e IQF.', sections: [{ title: 'Períodos', body: 'Resumen muestra hoy, semana, mes y año en hora de Honduras. Mensual compara los meses del año. Actualizar consulta nuevamente las fuentes.' }, { title: 'Cálculo', body: 'Descabezado, Clasificado y Pelado dividen libras entre horas válidas acumuladas. IQF conserva el promedio de rendimientos del reporte oficial. Sin intervalo válido se muestra —.' }] },
  personal: { title: 'Personal', purpose: 'Cuenta marcaciones biométricas y muestra el recorrido de chequeos del personal temporal de obra.', sections: [{ title: 'Asistencia', body: 'Se muestran personas con marca biométrica, con entrada y con marca sin entrada para revisión. Asistieron cuenta exclusivamente las entradas biométricas; las pesas y chequeos documentan el trabajo y recorrido. El pago positivo se usa solo para comparar.' }, { title: 'Actividades y líneas', body: 'Cada persona cuenta una sola vez. Se conservan todos sus tramos de actividad, línea, hora inicial y final; en Ver recorrido se revisan los pasos por línea, área y actividad en orden de inicio. La agrupación principal usa la última actividad registrada.' }, { title: 'Población y novedades', body: 'Solo se incluye personal temporal (TIPO_CONTRATO=T) de la planilla OBRA. Payroll aporta el padrón, permisos, incapacidades, descansos y faltas explícitas. Sin entrada, pesa o chequeo no se confirma presencia y tampoco se inventa una falta. Los casos contradictorios quedan en Revisar.' }, { title: 'Salas y departamentos', body: 'La ubicación se toma de la pesada o del chequeo del día. Las asignaciones e historial son referencias de ubicación y no confirman asistencia. La tabla puede agruparse por sala, departamento o actividad.' }] },
  'compra-materia-prima': {
    title: 'Compra de materia prima',
    purpose: 'Resume la materia prima recibida en libras WSO, su equivalente entero y cómo se reparte por proveedor, mes y talla.',
    sections: [
      { title: 'Indicadores HOSO de hoy, semana y mes', body: 'Muestran libras HOSO equivalentes para la fecha real de hoy, su semana, su mes y el promedio HOSO por semana. Si hoy todavía no tiene recepción, las tarjetas permanecen visibles con valor 0. Cada valor se calcula dividiendo el valor de la fuente entre 0.65.' },
      { title: 'Materia prima por proveedor — WSO y Entero', body: 'Hay una sola fila de tarjetas y una tarjeta por proveedor. Proveedores permite elegir cuáles mostrar. Diario responde al rango seleccionado; Semanal muestra las 12 semanas más recientes, de lunes a domingo, incluyendo semanas vacías en 0. Ver Detalle abre la matriz proveedor × talla.' },
      { title: 'Materia Prima por Proveedor/Talla — Mensual', body: 'Muestra libras WSO de enero a diciembre del año actual, incluyendo meses sin movimiento con valor 0. El selector Proveedor/Talla cambia la agrupación.' },
      { title: 'Detalle de Materia Prima por Talla', body: 'Tabla cruzada con una fila por proveedor y una columna por talla. Incluye el total de cada proveedor, el total de cada talla y el total general. Responde al rango de fechas del filtro.' },
    ],
    dataNote: 'Los nombres que aparecen aquí corresponden a proveedores registrados en las fuentes operativas; se muestran para dar trazabilidad a las compras de materia prima.',
  },
  recepcion: {
    title: 'Recepción',
    purpose: 'Resume el camarón que ingresa desde las fincas y cuánto queda pendiente de pasar a proceso.',
    sections: [
      { title: 'Indicadores de recepción', body: 'Muestran las libras recibidas HOSO hoy, durante la semana actual (lunes a hoy), durante el mes actual y el saldo pendiente de procesar. El saldo pendiente conserva su rótulo propio. No cambian al modificar el rango histórico.' },
      { title: 'Remisiones recibidas — detalle', body: 'Una fila por remisión, finca y laguna dentro del rango de fechas, con libras de remisión, libras de basura, libras de cola y de cabeza pesadas, el total cola + cabeza y dos rendimientos: "finca" (cola ÷ libras de remisión) y "planta" (cola ÷ (cola + cabeza)). La fila de Total suma las libras y recalcula los rendimientos de forma ponderada sobre el rango. Es la misma información del tablero de Power BI (vista RemisionesPlantaPBI).' },
    ],
  },
  'produccion-tiempo-real': {
    title: 'Producción en tiempo real',
    purpose: 'Reúne en una sola pantalla los contadores del día de Descabezado, Clasificado, Pelado e IQF, actualizados cada 30 segundos.',
    sections: [
      { title: 'Actualización', body: 'La página consulta el servidor cada 30 segundos mientras está visible. El servidor comparte una misma lectura entre todas las pantallas abiertas; si una consulta tarda, la renueva con menos frecuencia para no saturar la base de datos. La hora de actualización común aparece en el encabezado de la página.' },
      { title: 'Indicadores', body: 'Descabezado: libras de cola de hoy, personas, libras por hora y acumulados de semana y mes. Clasificado: libras de hoy, libras por hora, máquinas con producción y acumulados de semana y mes. Pelado: libras de hoy, libras por hora, ritmo de la última hora, horas trabajadas y avance de la meta diaria. IQF: libras de hoy, sumatoria de libras por hora, líneas activas y el detalle por línea.' },
      { title: 'Criterios', body: 'Cada indicador usa exactamente el mismo cálculo que la página de su proceso, por lo que los números coinciden con Descabezado, Clasificado, Pelado e IQF. Si un proceso falla, los demás se siguen mostrando.' },
    ],
  },
  descabezado: {
    title: 'Descabezado',
    purpose: 'Mide el volumen descabezado, la dotación y la producción de cola y cabezas.',
    sections: [
      { title: 'Indicadores de volumen', body: 'Muestran las libras descabezadas hoy, en la semana actual y en el mes actual, las personas distintas que trabajaron hoy y, al final, las libras promedio por hora de hoy. Este promedio divide el total entero procesado entre las horas transcurridas desde el primer hasta el último registro válido del día.' },
      { title: 'Por qué muestra personas', body: 'El número de personas es un conteo de individuos distintos con registros operativos. Se usa para entender la dotación que produjo el volumen; el resumen no muestra sus nombres.' },
      { title: 'Tabla por día, semana y mes', body: 'El selector cambia el período de una sola tabla. Día y semana usan el rango de fechas seleccionado; mes muestra los doce meses del año de la fecha final, como recepción. Cada persona se cuenta una sola vez por período. Las libras por hora dividen las cabezas entre la suma de horas de las jornadas.' },
    ],
  },
  clasificado: {
    title: 'Clasificado',
    purpose: 'Explica cuánto producto fue clasificado, en qué tallas quedó y en qué máquina se registró.',
    sections: [
      { title: 'Indicadores de libras', body: 'Muestran las libras clasificadas hoy, por semana y por mes, además de las libras clasificadas por hora de hoy. El rendimiento por hora divide las libras netas no anuladas de hoy entre el tiempo desde el inicio de clasificación más temprano hasta el final más tardío. No cambian con el rango histórico.' },
      { title: 'Máquinas sin asignar', body: 'Los registros cuyo tanque de clasificación no identifica una máquina aparecen como “Sin máquina asignada”. Sus libras permanecen en el total.' },
      { title: 'Por talla y por máquina', body: 'La sección por máquina responde al rango de fechas y turno. Su selector “Máquinas” muestra u oculta tarjetas y recalcula solo el total de esa sección. El botón “Ver por talla” abre una tabla de libras por talla con los mismos filtros de fecha y turno, independiente del selector de máquinas. Las tablas "Clasificado por Talla" diaria y mensual comparten el orden de columnas guardado para todos; quien tenga el permiso de ordenar tallas puede arrastrar sus encabezados para cambiarlo. La mensual usa los últimos 12 meses.' },
    ],
    dataNote: 'La máquina procede de CL_LLENADO_RECIPIENTES.ID_TANQUE y del catálogo CL_TANQUES de la base operativa.',
  },
  pelado: {
    title: 'Pelado',
    purpose: 'Muestra el volumen pelado y cómo se distribuye entre salas, estilos y personal registrado.',
    sections: [
      { title: 'Vistas de total, día, semana y mes', body: 'En Libras Peladas por Estilo, Total muestra tarjetas con las libras acumuladas por estilo y el total del rango y turno seleccionados. Día, Semana y Mes muestran la tabla en la misma sección. Actividad de Pelado por Sala tiene su propio selector de Día, Semana y Mes. Día y semana usan el rango seleccionado; mes muestra los doce meses del año de la fecha final. Se respeta el turno, las personas se cuentan una sola vez por período y las horas se suman por jornada. En actividad, el filtro mínimo de horas se aplica por sala y día; Salas · hoy abre la actividad en vivo.' },
      { title: 'Indicadores de hoy', body: 'Resumen las libras peladas durante el día por estilo, el total y las libras por hora promedio. El promedio divide el total pelado de hoy entre el tiempo transcurrido desde el primer registro válido de pelado hasta la hora actual.' },
      { title: 'Por sala, estilo y talla', body: 'Los tres desgloses parten de los mismos registros de libras, por lo que sus totales concilian. “Libras Peladas por Estilo” muestra el botón “Ver por talla” en la esquina superior derecha; al pulsarlo abre una tabla con Talla, Libras peladas y Total para el mismo rango y turno. Si falta catálogo se conserva como “Sin sala” o “Sin talla”.' },
      { title: 'Por talla · hoy', body: 'El botón "Por talla · hoy" en la tabla de Actividad de Pelado por Sala abre el detalle exclusivo del día en curso y no cambia con el filtro. Es distinto de “Ver por talla” en Libras Peladas por Estilo, cuya tabla sí responde al rango y turno seleccionados.' },
      { title: 'Personas y pago', body: 'Cuando se muestran empleados, el valor representa personas distintas con registros en el período. Se relaciona con libras y pago para analizar capacidad y costo real, no para sumar empleados entre filas.' },
      { title: 'Períodos', body: 'Los reportes diarios usan el rango y turno seleccionados. Los mensuales muestran los últimos 12 meses.' },
    ],
  },
  dashboard: {
    title: 'IQF',
    purpose: 'Resume la producción congelada, el rendimiento por hora y las horas trabajadas por IQF.',
    sections: [
      { title: 'Contadores actuales', body: 'Muestran la actividad IQF disponible para el día en curso y sirven como lectura rápida de la operación.' },
      { title: 'Libras congeladas netas', body: 'Agrupa las libras por tipo de proceso e incluye FRESCO y REEMPAQUE como categorías independientes. Total muestra tarjetas con los acumulados por proceso y el total del rango y turno seleccionados. Día, Semana y Mes muestran la tabla en la misma sección. El selector Procesos permite mostrar u ocultar cualquier categoría en todas las vistas; el total de las tarjetas suma los procesos seleccionados. Día y semana usan el rango seleccionado; mes muestra los doce meses del año de la fecha final y respeta el turno.' },
      { title: 'Unidades de aros', body: 'La tarjeta AROS muestra junto a las libras las unidades (aros) del rango seleccionado (“unid. rango”) y, debajo, las del día, la semana (desde el lunes) y el mes hasta la fecha final; si esa fecha es futura se usa hoy. Respetan el turno y usan la misma conversión de aros por máster que Exportaciones.' },
      { title: 'Seleccionar reporte diario o mensual', body: 'Cada tarjeta tiene una lista desplegable ajustada al ancho del texto. En la diaria puedes elegir “Rendimientos IQF x Hora — Diario” o “Horas Trabajadas por IQF — Diario”; en la mensual, “Rendimientos IQF x Hora — Mensual” o “Horas Trabajadas por IQF — Mensual”. Las selecciones son independientes. Diario respeta Desde, Hasta y Turno. Mensual usa los últimos 12 meses hasta hoy y el turno seleccionado; no cambia con Desde/Hasta y el mes actual puede estar incompleto.' },
      { title: 'Vistas de los dos indicadores', body: 'Rendimientos y Horas mantienen el mismo alto y tienen los mismos botones: Tabla y Gráfica en Diario; Tabla, Gráfica y Tendencia en Mensual. Los nombres son siempre IQF # 1 (Espiral), IQF # 2 (Lineal) e IQF # 3 (Lineal). En la gráfica mensual de rendimiento, las columnas comparan cada IQF y la línea “Promedio general” muestra las libras por hora promedio del mes. El eje presenta el mes abreviado con el año debajo.' },
      { title: 'Horas trabajadas por IQF', body: 'Se calculan entre la primera y la última lectura de cada turno y se suman por equipo y día. En Mensual, cada celda muestra el promedio de esas horas diarias durante los días con registros válidos de ese mes. Solo se incluyen turnos con más de 15 minutos entre lecturas; no se descuentan pausas. Son horas decimales: 7.60 equivale a 7 horas y 36 minutos.' },
      { title: 'Promedios de horas', body: 'En Tabla aparecen los equipos en columnas y cada día o mes en filas. La columna “Promedio” muestra la media entre los IQF con registro en esa fila. Al pie se muestra “Promedio diario” o “Promedio mensual” de cada equipo, además del promedio general de todas las celdas con registro. El pie de la columna Promedio es la media de los promedios de las filas. Las celdas sin registro se muestran con — y se excluyen de los promedios; no equivalen a un cero medido.' },
      { title: 'Rendimiento por hora', body: 'Compara el promedio de libras por hora de cada IQF. La vista diaria usa el rango seleccionado; la mensual muestra los últimos 12 meses y añade el promedio general ponderado de cada mes. La línea SAL se excluye porque no corresponde a una línea IQF comparable.' },
    ],
  },
  exportaciones: {
    title: 'Exportaciones',
    purpose: 'Da seguimiento al producto despachado: sus clientes, estilos y contenedores.',
    sections: [
      { title: 'Semana en curso', body: 'Los indicadores muestran el peso exportado de lunes a domingo, repartido entre Francia, UK, AC Holding y terceros (todo lo que no es de los tres anteriores), más el total de la semana. El selector de unidad en Filtros permite ver los pesos en lbs o kg.' },
      { title: 'Contenedores exportados', body: 'La tabla principal muestra una sola fila por contenedor, con fecha, referencia, cliente, cantidad de estilos, másteres, anillos por máster y peso total en la unidad seleccionada. “Ver detalle” abre su desglose por cliente y estilo; los conteos de másteres y contenedores no cambian al elegir kg o lbs.' },
      { title: 'Por estilo y por cliente', body: 'El estilo explica la mezcla exportada y el cliente identifica el destino comercial. El selector Clientes está en los filtros superiores y afecta los indicadores semanales, las tarjetas por estilo, la tabla de contenedores y el reporte mensual. La selección se guarda en tu cuenta y se recupera al iniciar sesión desde otro dispositivo.' },
    ],
    dataNote: 'Los nombres de clientes se muestran porque son necesarios para comprobar el cumplimiento de cada pedido y contenedor.',
  },
  'inventario-fresco': {
    title: 'Inventario Fresco',
    purpose: 'Consulta las existencias actuales en recepción, cola sin clasificar, cola clasificada y pelado.',
    sections: [
      { title: 'Saldos actuales', body: 'Incluye todo lo pendiente, aunque su fecha sea de meses anteriores. Se actualiza cada cinco minutos y con Actualizar. Cada etapa tiene su propio saldo; no se suman las etapas.' },
      { title: 'Desgloses', body: 'Los cuatro inventarios se muestran juntos. Cada bloque permite consultar su resumen o cambiar a Por fecha; Pelado también incluye Por destino. Ver detalle abre la tabla completa con filtros, finca, laguna y remisión. El clasificado muestra talla y destino.' },
      { title: 'Bins', body: 'El conteo sigue los registros del reporte operativo: un número de recipiente puede utilizarse varias veces. Se incluyen únicamente registros pendientes con libras positivas.' },
    ],
  },
  carga: {
    title: 'Carga', purpose: 'Consulta las solicitudes creadas desde Inventario Exportaciones.',
    sections: [{ title: 'Asignación por antigüedad', body: 'Se propone primero la producción más antigua dentro de los filtros originales. La cantidad se solicita en seriales enteros. Los pesos parciales se estiman proporcionalmente.' }, { title: 'Editar carga', body: 'Editar carga permite reemplazar seriales entre producciones del mismo ítem y cliente, buscar otras órdenes y completar con las más antiguas. En Agregar más ítems escribe nombre, código, talla, marca o empaque, selecciona una coincidencia, indica los seriales y pulsa Agregar ítem. Los nuevos ítems son del mismo cliente; puedes ajustar sus producciones o quitarlos antes de guardar. Al reducir una producción se marca No completar para evitar reponerla automáticamente. Guarda el motivo del cambio y consulta los cambios anteriores en la misma ventana.' }, { title: 'Historial y faltantes', body: 'Filtra las cargas por fecha de creación y oculta el historial con la flecha. Descargar PDF conserva el diseño gris, las celdas combinadas y los subtotales de la tabla. Se guardan los solicitados, asignados y faltantes en gerencia, sin reservar o descontar inventario. Distintas cargas pueden incluir las mismas existencias.' }],
  },
  'inventario-pt': {
    title: 'Inventario',
    purpose: 'Resume el producto disponible por categoría de cliente y estilo, con detalle por cliente y antigüedad.',
    sections: [
      { title: 'Resumen y tarjetas', body: 'Al entrar se ve el resumen por estilo con una columna por categoría (Exportación, Rechazo, Terceros) y el total. Las tarjetas de arriba muestran el peso de cada categoría; al dar clic en una se abre el detalle por cliente de esa categoría, y la tarjeta Total abre todos los clientes. Da clic otra vez en la tarjeta o en Resumen por estilo para volver.' },
      { title: 'Detalle y antigüedad', body: 'El detalle inicia contraído y muestra cada cliente (o cada talla, con el selector Cliente / Talla) con sus rangos de antigüedad y un estilo por columna. Expande un grupo con la flecha o usa Expandir todo. En la fila total, la columna Antigüedad muestra el promedio ponderado por peso; pasa el cursor para ver los días.' },
      { title: 'Filtros', body: 'Filtra desde el ícono junto a Nombre cliente o Talla en el encabezado de la tabla. Los filtros de cliente y talla se combinan: por ejemplo, filtra un cliente y cambia a Talla para ver solo sus tallas. Quitar filtros los limpia todos.' },
      { title: 'Categorías y orden de estilos', body: 'Con el permiso Categorizar clientes de Inventario se asigna a cada cliente Exportación, Terceros o Rechazo. Con el permiso Ordenar estilos de Inventario se define el orden de los estilos, que se usa en el resumen y en las columnas del detalle. Ambos cambios aplican para todos los usuarios.' },
    ],
    dataNote: 'Muestra todos los clientes, incluidas las producciones sin orden de compra. Es independiente de Inventario Exportaciones: sus filtros y exclusiones no se aplican aquí.',
  },
  inventory: {
    title: 'Inventario Exportaciones',
    purpose: 'Permite explorar el producto disponible agrupándolo por las dimensiones que sean útiles para la consulta.',
    sections: [
      { title: 'Filas y agrupaciones', body: 'Puedes arrastrar dimensiones como cliente, estilo, item, talla o empaque para cambiar el nivel de detalle. La tabla presenta una jerarquía según ese orden: cada valor repetido se muestra una sola vez hasta que cambia su grupo. Los subtotales y el gran total se recalculan con la estructura seleccionada.' },
      { title: 'Filtros', body: 'El ícono de filtro en cada columna limita los registros visibles. Las preferencias de agrupación y filtros quedan guardadas en tu cuenta y se recuperan al iniciar sesión.' },
      { title: 'Peso y cantidad serial', body: 'El selector de peso en los filtros permite ver kilos o libras (1 kg = 2.2046 lb) en filas, subtotales y gran total. La tabla se actualiza automáticamente cada 5 minutos y al volver a la ventana; también puedes pulsar Actualizar. Cantidad serial cuenta las unidades o seriales asociados. Los nombres de clientes e items permiten identificar a qué producto corresponde el saldo.' },
    ],
  },
  prestamos: {
    title: 'Préstamos',
    purpose: 'Lleva el control de lo que la empresa debe a bancos y otros acreedores: cuánto se debe a cada uno, qué cuotas vienen y qué se ha pagado.',
    sections: [
      { title: 'Resumen', body: 'Muestra por moneda la deuda de capital, el total por pagar con intereses, lo que vence en los próximos 30 días y lo vencido. Incluye la deuda por acreedor y la lista de cuotas vencidas o próximas, con acceso directo para registrar el pago.' },
      { title: 'Acreedores y préstamos', body: 'Registra cada banco o acreedor y luego el préstamo recibido con su tasa anual, plazo, moneda y seguros o comisiones por cuota. El sistema genera el calendario y cada cuota sin pagos se puede ajustar para que coincida con la tabla del banco.' },
      { title: 'Pagos y abonos', body: 'El pago de cuota se aplica desde la cuota pendiente más antigua. El abono a capital reduce la deuda y recalcula las cuotas restantes, bajando la cuota o acortando el plazo. Cada pago guarda su fecha, comprobante y el usuario que lo registró.' },
      { title: 'Pagos realizados', body: 'Consulta los pagos por rango de fechas con su reparto entre capital, intereses y seguros, y exporta el resultado en un archivo compatible con Excel.' },
    ],
  },
  rendimientos: {
    title: 'Rendimientos',
    purpose: 'Compara las libras empacadas con las clasificadas, relacionando las órdenes con sus lotes de compra.',
    sections: [
      { title: 'Indicadores', body: 'El rendimiento es empacadas ÷ clasificadas × 100. Año y mes acumulan hasta la fecha final elegida; el período usa todo el rango. La merma es compradas menos clasificadas y puede ser negativa.' },
      { title: 'Rango de fechas', body: 'Los filtros Desde, Hasta y Mes usan la fecha de compra. Las OP se incluyen por su lote, aunque se produzcan después de la compra. Los sobrantes se contabilizan por su fecha de origen.' },
      { title: 'Gráfica', body: 'La gráfica está oculta al entrar. Mostrar gráfica permite comparar el rendimiento diario con la referencia del año.' },
      { title: 'Tablas', body: 'En Rendimiento diario, compradas fresco = total compra − compradas IQF. Empacadas programa suma anillos, PPV y PTO; rechazo suma PD y cook; el total empacadas incluye además otros estilos, como WSO. Lotes clasificados muestra la talla por nombre, consumos, saldo y datos de cierre. OP empacadas muestra producto, origen y másteres. El detalle agrupa por fecha de actividad y lote de remisión: empacadas por fecha de compra, procesadas por fecha OP y merma igual a compradas menos procesadas. Puedes buscar, filtrar y ordenar; los totales usan las filas visibles.' },
    ],
  },
  'power-bi': {
    title: 'Power BI',
    purpose: 'Muestra el reporte corporativo de Power BI dentro del dashboard, sin solicitar un inicio de sesión adicional en Microsoft.',
    sections: [
      { title: 'Navegación', body: 'Usa las pestañas del reporte y sus controles internos para cambiar de página, explorar visualizaciones y aplicar filtros.' },
      { title: 'Filtros', body: 'El panel de filtros puede expandirse u ocultarse desde el propio reporte. Los datos y permisos disponibles son administrados en Power BI.' },
    ],
  },
  users: {
    title: 'Usuarios',
    purpose: 'Administra quién puede entrar al dashboard y qué secciones puede consultar.',
    sections: [
      { title: 'Datos mostrados', body: 'La tabla incluye nombre, usuario, correo, permisos y estado para identificar cada acceso y poder administrarlo correctamente.' },
      { title: 'Permisos', body: 'Cada permiso habilita una sección específica. Un administrador tiene acceso total; un usuario sin permisos no puede consultar módulos operativos.' },
      { title: 'Estado y contraseña', body: 'Activo permite iniciar sesión, inactivo bloquea el acceso y contraseña temporal indica que la persona debe cambiarla al ingresar.' },
    ],
    dataNote: 'Los nombres y correos son datos de administración de acceso. Solo se muestran a usuarios autorizados para gestionar cuentas.',
  },
};

export default function PageHelpDialog({ view, open, onClose }: {
  view: DashboardView;
  open: boolean;
  onClose: () => void;
}) {
  const help = PAGE_HELP[view];

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" scroll="paper">
      <DialogTitle sx={{ pr: 6, pb: 1.25 }}>
        <Stack direction="row" spacing={1.25} alignItems="center">
          <Box sx={{ width: 34, height: 34, borderRadius: 1, display: 'grid', placeItems: 'center', bgcolor: 'rgba(22, 74, 139, 0.08)', color: 'primary.main' }}>
            <HelpOutlineIcon />
          </Box>
          <Box>
            <Typography variant="overline" color="text.secondary" fontWeight={800}>Ayuda de esta página</Typography>
            <Typography variant="h6" fontWeight={800}>{help.title}</Typography>
          </Box>
        </Stack>
        <IconButton onClick={onClose} aria-label="Cerrar ayuda" sx={{ position: 'absolute', right: 12, top: 12 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Typography color="text.secondary" sx={{ mb: 2 }}>{help.purpose}</Typography>
        <Stack spacing={2} divider={<Divider flexItem />}>
          {help.sections.map((section) => (
            <Box key={section.title}>
              <Typography variant="subtitle2" fontWeight={800} gutterBottom>{section.title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>{section.body}</Typography>
            </Box>
          ))}
          {help.dataNote && (
            <Box sx={{ p: 1.5, borderRadius: 1, bgcolor: 'rgba(15, 118, 110, 0.07)', border: 1, borderColor: 'rgba(15, 118, 110, 0.18)' }}>
              <Typography variant="subtitle2" fontWeight={800} gutterBottom>Uso de los datos</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>{help.dataNote}</Typography>
            </Box>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
}
