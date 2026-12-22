/** Conversión de anillos por máster usada por Exportaciones y Reportes Ejecutivos.
 * Solo admite una cantidad positiva y única por ítem; una configuración ambigua
 * no se resuelve escogiendo arbitrariamente uno de sus valores.
 */
export const ITEM_RING_COUNTS_CTE = `ItemAnillos AS (
  SELECT pci.fkItem, MAX(pc.Unidades) AS AnillosPorMaster
  FROM dbo.ProductosClienteItem pci
  JOIN dbo.ProductosCliente pc ON pc.IDproducto = pci.fkProducto
  WHERE pc.Unidades > 0
  GROUP BY pci.fkItem
  HAVING COUNT(DISTINCT pc.Unidades) = 1
)`;
