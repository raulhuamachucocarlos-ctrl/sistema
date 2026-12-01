// Importa aserciones estrictas de Node para validar la respuesta del reporte.
const assert = require('node:assert/strict')
// Importa el servidor HTTP nativo para levantar la aplicación de prueba.
const http = require('node:http')
// Importa Express para construir la aplicación de prueba.
const express = require('express')
// Importa jsonwebtoken para generar un token de administrador falso.
const jwt = require('jsonwebtoken')
// Importa el runner de pruebas nativo de Node.
const test = require('node:test')
// Importa el router de reportes bajo prueba.
const reportsRouter = require('../src/routes/reports')

// Define la clave secreta usada para firmar el token de prueba.
const JWT_SECRET = 'reports-test-secret'

// Comprueba que el reporte excluya pedidos sin pago registrado.
test('el reporte de productos vendidos excluye pedidos sin pago registrado', async (t) => {
  process.env.JWT_SECRET = JWT_SECRET // Configura la clave secreta para la autenticación.
  let executedQuery = '' // Guarda la consulta SQL ejecutada por el router.
  // Prepara productos simulados, uno pagado y otro sin pago.
  const products = [
    { nombre: 'Plato pagado', unidades: 2, ingresos: '24.00', hasPayment: true }, // Producto con pago registrado.
    { nombre: 'Plato impago', unidades: 5, ingresos: '60.00', hasPayment: false }, // Producto sin pago registrado.
  ] // Cierra la lista de productos simulados.
  // Define una base de datos simulada que captura la consulta.
  const database = {
    // Simula la ejecución de la consulta de reporte.
    async query(sql) {
      executedQuery = sql // Guarda la consulta recibida para verificarla después.
      assert.match(sql, /EXISTS\s*\(SELECT 1 FROM payments p WHERE p\.order_id = o\.id\)/) // Verifica que la consulta filtre por pagos.
      const rows = products // Toma la lista de productos como base.
        .filter((product) => product.hasPayment) // Conserva solo los productos con pago.
        .map(({ hasPayment, ...product }) => product) // Quita el campo auxiliar de control.
      return { rows, rowCount: rows.length } // Devuelve las filas filtradas y su cantidad.
    }, // Cierra el método query simulado.
  } // Cierra el objeto de base de datos simulada.

  const app = express() // Crea la aplicación Express.
  app.use('/api/reports', reportsRouter.createReportsRouter({ database })) // Registra el router de reportes con la base simulada.
  const server = http.createServer(app) // Crea el servidor HTTP sobre la aplicación.
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)) // Escucha en un puerto aleatorio local.
  // Registra el cierre del servidor al terminar la prueba.
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve())) // Cierra el servidor propagando errores.
  })) // Cierra el registro de limpieza del servidor.

  // Firma un token de administrador para autorizar la petición.
  const token = jwt.sign(
    { id: 'a8f3f145-6e86-4f85-9485-208cf0cecc36', rol: 'admin' }, // Define la identidad y el rol del usuario.
    JWT_SECRET, // Firma el token con la clave de prueba.
  ) // Cierra la creación del token.
  // Solicita el reporte de productos más vendidos.
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/api/reports/top-products`, // Apunta al endpoint con el puerto asignado.
    { headers: { Authorization: `Bearer ${token}` } }, // Envía el token de administrador.
  ) // Cierra la solicitud del reporte.

  assert.equal(response.status, 200) // Verifica que la respuesta sea exitosa.
  // Verifica que solo aparezca el producto pagado en la respuesta.
  assert.deepEqual(await response.json(), [
    { nombre: 'Plato pagado', unidades: 2, ingresos: '24.00' }, // Resultado esperado del producto pagado.
  ]) // Cierra la comparación del cuerpo de la respuesta.
  assert.match(executedQuery, /JOIN orders o ON o\.id = oi\.order_id/) // Verifica que la consulta una pedidos con artículos.
}) // Cierra la prueba del reporte de productos vendidos.
