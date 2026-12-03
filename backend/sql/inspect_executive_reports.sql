-- Diagnóstico de solo lectura para completar Reportes Ejecutivos.
-- Ejecutar en PlantaEmpacadora. No modifica tablas ni ejecuta procedimientos.
-- Referencia solicitada: 2026-12-01 a 2026-12-03, ambos inclusive.
-- Las imágenes usan fecha final 2026-12-31; comparar también ese rango para
-- detectar si existen registros posteriores al día de referencia.
-- Totales de las imágenes (lb): 242020.66 brutas; 13033.25 reempaque;
-- 0 reproceso; 228987.41 finales. Las filas por cliente suman 13033.26
-- de reempaque y 242020.67 brutas: conciliar redondeo antes de afirmar igualdad.

SELECT o.name AS ObjectName, o.type_desc, m.definition
FROM sys.objects AS o
LEFT JOIN sys.sql_modules AS m ON m.object_id = o.object_id
WHERE o.object_id IN (
    OBJECT_ID('dbo.AV_Produccion_Diaria_2020'),
    OBJECT_ID('dbo.a_Fill_Produccion_Diaria'),
    OBJECT_ID('dbo.a_Fill_Produccion_Diaria_lectura')
);

SELECT c.column_id, c.name AS ColumnName, t.name AS DataType,
       c.max_length, c.precision, c.scale
FROM sys.columns AS c
JOIN sys.types AS t ON t.user_type_id = c.user_type_id
WHERE c.object_id = OBJECT_ID('dbo.AV_Produccion_Diaria_2020')
ORDER BY c.column_id;

SELECT OBJECT_NAME(p.object_id) AS ProcedureName, p.parameter_id,
       p.name AS ParameterName, TYPE_NAME(p.user_type_id) AS DataType
FROM sys.parameters AS p
WHERE p.object_id IN (
    OBJECT_ID('dbo.a_Fill_Produccion_Diaria'),
    OBJECT_ID('dbo.a_Fill_Produccion_Diaria_lectura')
)
ORDER BY ProcedureName, p.parameter_id;
