// Gestión de mesas: libres, ocupadas y esperando //
const express = require('express'); // Carga Express para crear el enrutador HTTP.
const pool = require('../db/pool'); // Importa el pool de conexiones con la base de datos.
const { authenticate, authorize } = require('../middleware/auth'); // Trae los middlewares de autenticación y autorización por rol.
const { emitToStaff } = require('../socket'); // Importa la emisión de eventos al personal por WebSocket.
// Importa utilidades de tokens opacos; la llave abierta se cierra más abajo.
const {
  createOpaqueToken, // Genera un token opaco nuevo para el QR de la mesa.
  decryptValue, // Descifra el token guardado cuando hay que recuperarlo.
  encryptValue, // Cifra el token antes de guardarlo en la base de datos.
  hashOpaqueToken, // Calcula la huella del token sin almacenarlo en claro.
} = require('../utils/storefrontTokens'); // Cierra la importación desde el módulo de tokens del storefront.

function createMenuUrl(token) { // Construye la URL pública del menú a partir del token de mesa.
  const storefrontBase = (process.env.STOREFRONT_URL || '').split(',')[0].trim(); // Toma la primera URL configurada y quita espacios.
  if (!storefrontBase) return null; // Sin URL configurada no se puede generar el enlace.

  try { // Aísla el parseo de la URL para capturar cualquier fallo.
    const url = new URL(storefrontBase); // Valida la cadena y la convierte en objeto URL.
    if (!['http:', 'https:'].includes(url.protocol)) return null; // Rechaza protocolos distintos de HTTP o HTTPS.
    url.username = ''; // Elimina credenciales de usuario incrustadas en la URL.
    url.password = ''; // Elimina la contraseña incrustada en la URL.
    url.pathname = '/'; // Fuerza la ruta raíz del storefront.
    url.search = ''; // Limpia los parámetros previos.
    url.hash = ''; // Limpia el fragmento previo.
    url.searchParams.set('mesa', token); // Añade el token de mesa como parámetro de consulta.
    return url.toString(); // Devuelve la URL normalizada lista para usar.
  } catch { // Captura errores de parseo de la URL configurada.
    return null; // Indica que no se pudo construir una URL válida.
  } // Cierra el bloque catch de createMenuUrl.
} // Cierra la función createMenuUrl.

function createTablesRouter({ // Define la fábrica del enrutador con dependencias inyectables.
  database = pool, // Permite sustituir el pool por otro cliente de base de datos.
  emitToStaffFn = emitToStaff, // Permite inyectar otra función de notificación al personal.
  encryptionKey = process.env.STOREFRONT_IDEMPOTENCY_ENCRYPTION_KEY, // Clave para cifrar y descifrar los tokens de QR.
} = {}) { // Cierra los parámetros por defecto e inicia el cuerpo de la fábrica.
  const router = express.Router(); // Crea el enrutador de Express para las rutas de mesas.
  router.use(authenticate); // Exige autenticación en todas las rutas del enrutador.

  // Lista mesas con pedido activo si lo hay //
  router.get('/', async (_req, res) => { // Registra el endpoint que lista las mesas.
    try { // Protege la consulta y la respuesta ante errores.
      // Ejecuta la consulta de listado; el literal siguiente detalla las columnas.
      const { rows } = await database.query(
        // El literal trae mesas, indicadores de QR y el último pedido aún no cerrado.
        `SELECT t.id, t.numero, t.capacidad, t.zona, t.estado, t.created_at,
          (t.qr_token_hash IS NOT NULL) AS has_qr,
          (t.qr_token_ciphertext IS NOT NULL) AS qr_persisted,
          (SELECT o.id FROM orders o
           WHERE o.table_id = t.id AND o.estado NOT IN ('entregado', 'cancelado')
           ORDER BY o.created_at DESC LIMIT 1) AS pedido_activo_id,
          (SELECT o.estado FROM orders o
           WHERE o.table_id = t.id AND o.estado NOT IN ('entregado', 'cancelado')
           ORDER BY o.created_at DESC LIMIT 1) AS pedido_estado
         FROM dining_tables t
         ORDER BY t.numero`
      ); // Cierra la llamada a database.query del listado.
      res.json(rows); // Devuelve las mesas como respuesta JSON.
    } catch (error) { // Captura errores al listar mesas.
      console.error('Error al listar mesas:', error); // Registra el detalle del error en los logs.
      res.status(500).json({ message: 'Error al listar mesas' }); // Responde con error interno del servidor.
    } // Cierra el bloque catch del listado.
  }); // Cierra la ruta GET del listado de mesas.

  // Lista los QR de las mesas. Solo Admin puede recuperar sus tokens. //
  router.get('/qr', authorize('admin'), async (_req, res) => { // Restringe el listado de QR al rol admin.
    try { // Protege la consulta y el descifrado de los QR.
      // Consulta las mesas; el literal siguiente trae los datos cifrados del QR.
      const { rows } = await database.query(
        // El literal selecciona número, zona y columnas cifradas del token de QR.
        `SELECT id, numero, zona, (qr_token_hash IS NOT NULL) AS has_qr,
                qr_token_ciphertext, qr_token_iv, qr_token_auth_tag
         FROM dining_tables
         ORDER BY numero`,
      ); // Cierra la consulta de QR de mesas.
      const qrs = rows.map((table) => { // Transforma cada fila en la respuesta de QR correspondiente.
        // Comprueba si la mesa tiene todos los datos necesarios para descifrar su QR.
        const canRecover =
          table.qr_token_ciphertext && table.qr_token_iv && table.qr_token_auth_tag; // Requiere ciphertext, iv y etiqueta de autenticación.
        if (!canRecover) { // Si falta algún dato no se puede recuperar el token.
          // Devuelve la respuesta básica cuando el token no es recuperable.
          return {
            id: table.id, // Incluye el identificador de la mesa.
            numero: table.numero, // Incluye el número de la mesa.
            zona: table.zona, // Incluye la zona donde está la mesa.
            has_qr: table.has_qr, // Indica si existe huella de QR guardada.
            qr_persisted: false, // Marca que el QR no se guardó de forma permanente.
            qr: null, // No expone token ni URL.
          }; // Cierra el objeto de QR no recuperable.
        } // Cierra el condicional de QR incompleto.

        // Descifra el token usando los datos cifrados y la clave configurada.
        const token = decryptValue(
          { // Inicia el objeto con los tres datos del cifrado.
            ciphertext: table.qr_token_ciphertext, // Texto cifrado del token.
            iv: table.qr_token_iv, // Vector de inicialización del cifrado.
            authTag: table.qr_token_auth_tag, // Etiqueta de autenticación del cifrado.
          }, // Cierra el objeto de datos cifrados.
          encryptionKey, // Usa la clave de cifrado inyectada.
        ); // Cierra la llamada a decryptValue.
        const url = createMenuUrl(token); // Convierte el token recuperado en URL pública.
        if (!url) { // Si la URL no es válida se reporta configuración incompleta.
          const error = new Error('STOREFRONT_URL no está configurado correctamente'); // Prepara un error descriptivo.
          error.status = 503; // Clasifica el error como servicio no disponible.
          throw error; // Lanza el error para que lo atienda el catch.
        } // Cierra la validación de la URL.
        // Construye la respuesta con el token recuperado y su enlace.
        return {
          id: table.id, // Incluye el identificador de la mesa.
          numero: table.numero, // Incluye el número de la mesa.
          zona: table.zona, // Incluye la zona de la mesa.
          has_qr: table.has_qr, // Indica si hay huella de QR guardada.
          qr_persisted: true, // Marca que el QR sí se guardó de forma permanente.
          qr: { token, url }, // Devuelve el token y la URL generada.
        }; // Cierra el objeto de QR recuperable.
      }); // Cierra el mapa de filas a respuestas.

      res.json(qrs); // Envía la lista de QR al cliente.
    } catch (error) { // Captura errores al listar los QR.
      if (error.code === '42703') { // Detecta que faltan columnas de la migración de QR.
        return res.status(503).json({ message: 'La migración de QR permanentes aún no está aplicada' }); // Informa de la migración pendiente.
      } // Cierra la validación de columnas ausentes.
      if (error.status === 503) { // Propaga errores de configuración ya clasificados.
        return res.status(503).json({ message: error.message }); // Devuelve el mensaje de configuración inválida.
      } // Cierra la validación de error 503.
      console.error('Error al listar QR de mesas:', error); // Registra errores inesperados del listado.
      res.status(500).json({ message: 'Error al listar QR de mesas' }); // Responde con error interno.
    } // Cierra el bloque catch del listado de QR.
  }); // Cierra la ruta GET de QR de mesas.

  // Recupera el QR guardado. El token solo se revela a Admin. //
  router.get('/:id/qr-token', authorize('admin'), async (req, res) => { // Permite solo a admin recuperar el token de una mesa.
    try { // Protege la consulta y el descifrado del QR solicitado.
      // Busca la mesa por id; el literal siguiente trae sus columnas cifradas.
      const { rows } = await database.query(
        // El literal selecciona número, zona, ciphertext, iv y etiqueta de autenticación.
        `SELECT id, numero, zona, qr_token_ciphertext, qr_token_iv, qr_token_auth_tag
         FROM dining_tables
         WHERE id = $1`,
        [req.params.id], // Pasa el id de la mesa como parámetro enlazado.
      ); // Cierra la consulta del QR de la mesa.
      const table = rows[0]; // Toma la primera mesa coincidente.
      if (!table) return res.status(404).json({ message: 'Mesa no encontrada' }); // Responde 404 si la mesa no existe.
      // Verifica que la mesa tenga los tres datos del QR cifrado.
      if (
        !table.qr_token_ciphertext || // Falta el texto cifrado del token.
        !table.qr_token_iv || // Falta el vector de inicialización.
        !table.qr_token_auth_tag // Falta la etiqueta de autenticación.
      ) { // Cierra la condición y abre el bloque de QR ausente.
        // Informa que el QR no se guardó de forma permanente.
        return res.status(409).json({
          message: 'Este QR no se guardó de forma permanente; genera uno nuevo para esta mesa.', // Explica cómo resolver el conflicto.
        }); // Cierra la respuesta de conflicto.
      } // Cierra el bloque de QR ausente.

      // Descifra el token persistido con la clave inyectada.
      const token = decryptValue(
        { // Inicia el objeto con los datos cifrados del QR.
          ciphertext: table.qr_token_ciphertext, // Texto cifrado guardado.
          iv: table.qr_token_iv, // Vector de inicialización guardado.
          authTag: table.qr_token_auth_tag, // Etiqueta de autenticación guardada.
        }, // Cierra el objeto de datos cifrados.
        encryptionKey, // Usa la clave de cifrado configurada.
      ); // Cierra la llamada a decryptValue.
      const url = createMenuUrl(token); // Genera la URL pública a partir del token.
      if (!url) { // Si la URL no es válida se reporta configuración incompleta.
        // Devuelve 503 cuando el storefront no está bien configurado.
        return res.status(503).json({
          message: 'STOREFRONT_URL no está configurado correctamente', // Detalla la configuración faltante.
        }); // Cierra la respuesta de servicio no disponible.
      } // Cierra la validación de la URL.

      // Responde con el token, su enlace y los datos de la mesa.
      res.json({
        token, // Token privado recuperado del QR.
        url, // URL pública del menú con el token.
        mesa: { id: table.id, numero: table.numero, zona: table.zona }, // Datos básicos de la mesa consultada.
      }); // Cierra la respuesta JSON con el QR.
    } catch (error) { // Captura errores al recuperar el QR de la mesa.
      if (error.code === '42703') { // Detecta que faltan columnas de la migración de QR.
        return res.status(503).json({ message: 'La migración de QR permanentes aún no está aplicada' }); // Informa de la migración pendiente.
      } // Cierra la validación de columnas ausentes.
      if (error.status === 503) { // Propaga errores de configuración ya clasificados.
        return res.status(503).json({ message: error.message }); // Devuelve el mensaje de configuración inválida.
      } // Cierra la validación de error 503.
      console.error('Error al recuperar QR de mesa:', error); // Registra errores inesperados de la recuperación.
      res.status(500).json({ message: 'Error al recuperar QR de mesa' }); // Responde con error interno.
    } // Cierra el bloque catch de la recuperación.
  }); // Cierra la ruta GET de recuperación de QR.

  // Rota el token privado del QR y guarda una copia cifrada recuperable. //
  router.post('/:id/qr-token', authorize('admin'), async (req, res) => { // Permite solo a admin rotar el QR de una mesa.
    const token = createOpaqueToken(); // Genera el nuevo token opaco que reemplazará al anterior.
    const url = createMenuUrl(token); // Construye la URL pública con el token nuevo.
    if (!url) { // Si la URL no es válida se reporta configuración incompleta.
      // Devuelve 503 cuando el storefront no está bien configurado.
      return res.status(503).json({
        message: 'STOREFRONT_URL no está configurado correctamente', // Detalla la configuración faltante.
      }); // Cierra la respuesta de servicio no disponible.
    } // Cierra la validación de la URL.
    let encrypted; // Guardará el resultado del cifrado del token.
    try { // Aísla el cifrado para capturar errores de clave.
      encrypted = encryptValue(token, encryptionKey); // Cifra el token con la clave configurada.
    } catch (error) { // Captura fallos al cifrar el token.
      return res.status(error.status || 500).json({ message: error.message }); // Devuelve el error de cifrado con su estado.
    } // Cierra el bloque catch del cifrado.

    try { // Protege la actualización en base de datos.
      // Actualiza la mesa; el literal siguiente define columnas y valores devueltos.
      const { rows } = await database.query(
        // El literal escribe huella y datos cifrados, y devuelve id, número y zona.
        `UPDATE dining_tables
         SET qr_token_hash = $1,
             qr_token_ciphertext = $2,
             qr_token_iv = $3,
             qr_token_auth_tag = $4
         WHERE id = $5
         RETURNING id, numero, zona`,
        [ // Inicia el arreglo de parámetros de la actualización.
          hashOpaqueToken(token), // Huella del token nuevo.
          encrypted.ciphertext, // Texto cifrado del token nuevo.
          encrypted.iv, // Vector de inicialización del cifrado.
          encrypted.authTag, // Etiqueta de autenticación del cifrado.
          req.params.id, // Identificador de la mesa a actualizar.
        ], // Cierra el arreglo de parámetros.
      ); // Cierra la llamada a database.query de la rotación.
      if (!rows[0]) return res.status(404).json({ message: 'Mesa no encontrada' }); // Responde 404 si la mesa no existe.

      res.json({ token, url, mesa: rows[0] }); // Devuelve el token rotado, la URL y la mesa actualizada.
    } catch (error) { // Captura errores al rotar el QR.
      if (error.code === '42703') { // Detecta que faltan columnas de la migración de QR.
        return res.status(503).json({ message: 'La migración de QR de mesas aún no está aplicada' }); // Informa de la migración pendiente.
      } // Cierra la validación de columnas ausentes.
      console.error('Error al generar QR de mesa:', error); // Registra errores inesperados de la rotación.
      res.status(500).json({ message: 'Error al generar QR de mesa' }); // Responde con error interno.
    } // Cierra el bloque catch de la rotación.
  }); // Cierra la ruta POST de rotación de QR.

  // Crea una mesa y su QR en una sola inserción. //
  router.post('/', authorize('admin'), async (req, res) => { // Permite solo a admin crear una mesa nueva.
    const { numero, capacidad = 4, zona = 'Salón' } = req.body; // Lee los datos de la mesa con valores por defecto.
    const token = createOpaqueToken(); // Genera el token opaco del QR de la mesa nueva.
    const url = createMenuUrl(token); // Construye la URL pública del menú con ese token.
    if (!url) { // Si la URL no es válida se reporta configuración incompleta.
      // Devuelve 503 cuando el storefront no está bien configurado.
      return res.status(503).json({
        message: 'STOREFRONT_URL no está configurado correctamente', // Detalla la configuración faltante.
      }); // Cierra la respuesta de servicio no disponible.
    } // Cierra la validación de la URL.
    let encrypted; // Guardará el resultado del cifrado del token.
    try { // Aísla el cifrado para capturar errores de clave.
      encrypted = encryptValue(token, encryptionKey); // Cifra el token con la clave configurada.
    } catch (error) { // Captura fallos al cifrar el token.
      return res.status(error.status || 500).json({ message: error.message }); // Devuelve el error de cifrado con su estado.
    } // Cierra el bloque catch del cifrado.

    try { // Protege la inserción de la mesa y su QR.
      // Inserta la mesa; el literal siguiente lista columnas, valores y campos devueltos.
      const { rows } = await database.query(
        // El literal guarda datos de mesa y QR cifrado, y devuelve la fila creada.
        `INSERT INTO dining_tables
           (numero, capacidad, zona, qr_token_hash, qr_token_ciphertext,
            qr_token_iv, qr_token_auth_tag)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, numero, capacidad, zona, estado, created_at`,
        [ // Inicia el arreglo de parámetros de la inserción.
          numero, // Número de la mesa nueva.
          capacidad, // Capacidad de la mesa nueva.
          zona, // Zona asignada a la mesa nueva.
          hashOpaqueToken(token), // Huella del token del QR.
          encrypted.ciphertext, // Texto cifrado del token del QR.
          encrypted.iv, // Vector de inicialización del cifrado.
          encrypted.authTag, // Etiqueta de autenticación del cifrado.
        ], // Cierra el arreglo de parámetros.
      ); // Cierra la llamada a database.query de la inserción.

      try { // La notificación es secundaria: no debe fallar la creación.
        emitToStaffFn('tables:updated', rows[0]); // Avisa al personal de que las mesas cambiaron.
      } catch (error) { // Captura fallos de la notificación por WebSocket.
        console.error('Mesa creada, pero falló la notificación:', error); // Registra el fallo sin revertir la inserción.
      } // Cierra el catch de la notificación.

      // Responde con la mesa creada y su QR.
      res.status(201).json({
        ...rows[0], // Incluye todos los campos devueltos por la inserción.
        qr: { token, url }, // Añade el token y la URL del QR generado.
      }); // Cierra la respuesta de creación con estado 201.
    } catch (error) { // Captura errores al crear la mesa y su QR.
      if (error.code === '23505' && /numero/i.test(error.constraint || '')) { // Detecta un número de mesa repetido.
        return res.status(409).json({ message: 'Número de mesa duplicado' }); // Responde con conflicto por duplicado.
      } // Cierra la validación de número duplicado.
      if (error.code === '42703') { // Detecta que faltan columnas de la migración de QR.
        return res.status(503).json({ message: 'La migración de QR de mesas aún no está aplicada' }); // Informa de la migración pendiente.
      } // Cierra la validación de columnas ausentes.
      console.error('Error al crear mesa y su QR:', error); // Registra errores inesperados de la creación.
      res.status(500).json({ message: 'Error al crear mesa' }); // Responde con error interno.
    } // Cierra el bloque catch de la creación.
  }); // Cierra la ruta POST de creación de mesas.

  // Cambia estado: libre | ocupada | esperando //
  router.patch('/:id/estado', authorize('admin', 'mozo', 'cajero'), async (req, res) => { // Permite cambiar el estado a roles de atención y caja.
    try { // Protege la actualización de estado de la mesa.
      const { estado } = req.body; // Lee el nuevo estado enviado en el cuerpo.
      if (!['libre', 'ocupada', 'esperando'].includes(estado)) { // Valida que el estado esté dentro de los permitidos.
        return res.status(400).json({ message: 'Estado inválido' }); // Rechaza estados desconocidos.
      } // Cierra la validación de estado.
      // Actualiza el estado; el literal siguiente define la condición y los campos devueltos.
      const { rows } = await database.query(
        // El literal filtra por id y devuelve los datos actualizados de la mesa.
        `UPDATE dining_tables SET estado = $1 WHERE id = $2
         RETURNING id, numero, capacidad, zona, estado, created_at`,
        [estado, req.params.id], // Pasa el estado nuevo y el id de la mesa.
      ); // Cierra la consulta de actualización de estado.
      if (!rows[0]) return res.status(404).json({ message: 'Mesa no encontrada' }); // Responde 404 si la mesa no existe.
      emitToStaffFn('tables:updated', rows[0]); // Notifica al personal el nuevo estado de la mesa.
      res.json(rows[0]); // Devuelve la mesa con su estado actualizado.
    } catch (error) { // Captura errores al actualizar el estado.
      console.error('Error al actualizar estado de mesa:', error); // Registra el error en los logs.
      res.status(500).json({ message: 'Error al actualizar mesa' }); // Responde con error interno.
    } // Cierra el bloque catch de la actualización.
  }); // Cierra la ruta PATCH de estado de mesa.

  return router; // Devuelve el enrutador configurado.
} // Cierra la función createTablesRouter.

const router = createTablesRouter(); // Crea la instancia principal del enrutador con dependencias por defecto.
router.createTablesRouter = createTablesRouter; // Expone la fábrica para pruebas o inyección de dependencias.

module.exports = router; // Exporta el enrutador como módulo principal.
