// Administración de mesas nuevas y códigos QR permanentes // Define la pantalla para crear mesas y gestionar sus QR guardados //
import { useEffect, useState } from 'react'; // Importa los hooks de React para estado y efectos //
import { QRCodeSVG } from 'qrcode.react'; // Importa el componente que dibuja el código QR en SVG //
import { get, post } from '../api/client'; // Importa las funciones HTTP para consultar y crear recursos //
import { useSocket } from '../hooks/useSocket'; // Importa el hook de actualizaciones en tiempo real //

// Declara el componente funcional de mesas y QR //
export default function MesasQr() {
  const [numero, setNumero] = useState(''); // Guarda el número de mesa escrito en el formulario //
  const [capacidad, setCapacidad] = useState('4'); // Guarda la capacidad propuesta por defecto //
  const [zona, setZona] = useState('Salón'); // Guarda la zona propuesta por defecto //
  const [qrs, setQrs] = useState([]); // Guarda las mesas con su información de QR //
  const [error, setError] = useState(''); // Guarda mensajes de error para mostrarlos al usuario //
  const [notice, setNotice] = useState(''); // Guarda mensajes de confirmación de las acciones //
  const [saving, setSaving] = useState(false); // Indica si hay una creación de mesa en curso //
  const [loading, setLoading] = useState(true); // Indica si todavía se están cargando los QR //

  // Prepara la función que vuelve a cargar los QR guardados //
  async function loadQrs() {
    // Inicia el bloque que captura fallos de la petición //
    try {
      setQrs(await get('/api/tables/qr')); // Guarda en el estado la lista de mesas con QR //
      setError(''); // Limpia cualquier error previo tras una carga correcta //
    // Captura errores al cargar los QR //
    } catch (err) {
      setError(err.message || 'No se pudieron cargar los QR guardados.'); // Muestra el motivo del fallo o un mensaje genérico //
    // Inicia el bloque que se ejecuta siempre al terminar //
    } finally {
      setLoading(false); // Marca la carga como finalizada //
    } // Cierra el bloque finally //
  } // Cierra la función loadQrs //

  // Prepara el efecto que carga los QR al montar y cancela actualizaciones tardías //
  useEffect(() => {
    let active = true; // Controla si el componente sigue montado durante la petición //
    get('/api/tables/qr') // Pide al servidor las mesas con QR persistente //
      // Procesa la respuesta cuando la petición termina bien //
      .then((data) => {
        if (active) setQrs(data); // Actualiza el estado solo si el componente sigue activo //
      }) // Cierra el manejador de éxito //
      // Procesa la respuesta cuando la petición falla //
      .catch((err) => {
        if (active) setError(err.message || 'No se pudieron cargar los QR guardados.'); // Informa del error solo si sigue activo //
      }) // Cierra el manejador de error //
      // Se ejecuta al terminar la petición, con éxito o error //
      .finally(() => {
        if (active) setLoading(false); // Desactiva el indicador de carga solo si sigue activo //
      }); // Cierra la cadena de promesas //

    // Define la limpieza del efecto al desmontar //
    return () => {
      active = false; // Marca el componente como inactivo para ignorar respuestas tardías //
    }; // Cierra la función de limpieza //
  }, []); // Cierra el efecto indicando que solo se ejecute al montar //

  // Prepara la suscripción que recarga los QR cuando cambian las mesas //
  useSocket({
    'tables:updated': loadQrs, // Recarga la lista cuando el servidor avisa de un cambio en mesas //
  }); // Cierra la configuración del socket //

  // Prepara la función que crea una mesa junto con su QR //
  async function createTable(event) {
    event.preventDefault(); // Evita que el navegador recargue la página al enviar //
    if (saving) return; // Impide crear dos mesas mientras una ya está en proceso //

    setSaving(true); // Activa el indicador de guardado //
    setError(''); // Limpia errores anteriores //
    setNotice(''); // Limpia avisos anteriores //
    // Inicia el bloque que captura fallos de la creación //
    try {
      // Envía los datos de la nueva mesa a la API //
      const created = await post('/api/tables', {
        numero: Number(numero), // Convierte el número de mesa a valor numérico //
        capacidad: Number(capacidad), // Convierte la capacidad a valor numérico //
        zona: zona.trim(), // Quita espacios sobrantes del nombre de la zona //
      }); // Cierra el objeto enviado en la petición //
      // Comprueba que la respuesta incluya la URL del QR //
      if (!created.qr?.url) {
        throw new Error('La mesa se creó, pero el servidor no devolvió su QR.'); // Lanza un error claro si falta la URL //
      } // Cierra la comprobación de la URL del QR //

      setNumero(''); // Vacía el campo de número para facilitar la siguiente mesa //
      setNotice(`Mesa ${created.numero} creada. Su QR quedó guardado permanentemente.`); // Confirma la creación con el número asignado //
      await loadQrs(); // Recarga la lista para mostrar la nueva mesa y su QR //
    // Captura errores al crear la mesa //
    } catch (err) {
      setError(err.message || 'No se pudo crear la mesa y su QR.'); // Muestra el motivo del fallo o un mensaje genérico //
    // Inicia el bloque que se ejecuta siempre al terminar //
    } finally {
      setSaving(false); // Desactiva el indicador de guardado //
    } // Cierra el bloque finally //
  } // Cierra la función createTable //

  // Prepara la función que genera un QR persistente para una mesa existente //
  async function generatePersistentQr(table) {
    setError(''); // Limpia errores anteriores //
    setNotice(''); // Limpia avisos anteriores //
    // Inicia el bloque que captura fallos de la generación //
    try {
      await post(`/api/tables/${table.id}/qr-token`, {}); // Pide al servidor un token de QR permanente para la mesa //
      setNotice(`El QR de la mesa ${table.numero} quedó guardado permanentemente.`); // Confirma que el QR ya está guardado //
      await loadQrs(); // Recarga la lista para reflejar el nuevo QR //
    // Captura errores al generar el QR //
    } catch (err) {
      setError(err.message || 'No se pudo guardar el QR de la mesa.'); // Muestra el motivo del fallo o un mensaje genérico //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función generatePersistentQr //

  // Prepara la función que descarga el QR de una mesa como archivo SVG //
  function downloadQr(table) {
    // Inicia el bloque que captura fallos durante la descarga //
    try {
      const svg = document.getElementById(`table-qr-svg-${table.id}`); // Busca el elemento SVG del QR por su identificador //
      if (!svg) throw new Error('No se encontró el QR para descargar.'); // Lanza un error si no existe el SVG //

      const source = new XMLSerializer().serializeToString(svg); // Convierte el SVG del DOM a texto serializado //
      const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' }); // Crea un archivo en memoria con el contenido SVG //
      const objectUrl = URL.createObjectURL(blob); // Genera una URL temporal para el archivo en memoria //
      const link = document.createElement('a'); // Crea un enlace temporal para disparar la descarga //
      link.href = objectUrl; // Apunta el enlace a la URL del archivo generado //
      link.download = `menu4d-mesa-${table.numero}.svg`; // Define el nombre del archivo descargado //
      link.click(); // Simula el clic que inicia la descarga //
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000); // Libera la URL temporal después de un segundo //
    // Captura errores durante la descarga //
    } catch (err) {
      setError(err.message || 'No se pudo descargar el QR.'); // Muestra el motivo del fallo o un mensaje genérico //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función downloadQr //

  // Prepara la función que abre la impresión del QR de una mesa //
  function printQr(table) {
    const card = document.getElementById(`table-qr-card-${table.id}`); // Busca la tarjeta del QR por su identificador //
    // Comprueba que la tarjeta exista en el DOM //
    if (!card) {
      setError('No se encontró el QR para imprimir.'); // Informa si no se pudo encontrar la tarjeta //
      return; // Sale de la función sin imprimir //
    } // Cierra la comprobación de la tarjeta //

    // Define la función que restaura el estado visual tras imprimir //
    const cleanup = () => {
      document.body.classList.remove('printing-table-qr'); // Quita la clase global de impresión //
      card.classList.remove('table-qr-print-active'); // Quita la clase que resalta la tarjeta a imprimir //
    }; // Cierra la función de limpieza //

    document.body.classList.add('printing-table-qr'); // Activa la clase global que prepara la impresión //
    card.classList.add('table-qr-print-active'); // Marca la tarjeta concreta como objetivo de impresión //
    window.addEventListener('afterprint', cleanup, { once: true }); // Limpia los estilos cuando termine la impresión //
    window.print(); // Abre el diálogo de impresión del navegador //
  } // Cierra la función printQr //

  // Prepara el retorno del JSX que renderiza la pantalla //
  return (
    <div className="space-y-6"> {/* Contenedor principal con espaciado vertical entre secciones */}
      <header> {/* Encabezado con el título y la descripción */}
        <h2 className="font-display text-3xl">Mesas y QR</h2> {/* Muestra el título de la sección */}
        <p className="text-ash"> {/* Párrafo explicativo sobre la persistencia de los QR */}
          Crea mesas nuevas. Los QR guardados seguirán disponibles al cerrar o volver a abrir esta pantalla. {/* Explica que los QR no se pierden al salir */}
        </p> {/* Cierra el párrafo explicativo */}
      </header> {/* Cierra el encabezado */}

      {/* Muestra el error únicamente cuando hay un mensaje de fallo */}
      {error && (
        <p className="rounded-lg border border-rocoto/20 bg-rocoto/5 p-3 text-rocoto" role="alert"> {/* Párrafo de error con estilo de alerta */}
          {error} {/* Muestra el mensaje de error */}
        </p> // Cierra el párrafo de error //
      )} {/* Cierra el bloque condicional del error */}
      {/* Muestra el aviso únicamente cuando hay una confirmación */}
      {notice && (
        <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800" role="status"> {/* Párrafo de confirmación con estilo de estado */}
          {notice} {/* Muestra el mensaje de confirmación */}
        </p> // Cierra el párrafo de confirmación //
      )} {/* Cierra el bloque condicional del aviso */}

      <form // Inicia el formulario de creación de mesas //
        onSubmit={createTable} // Envía el formulario al manejador createTable //
        className="grid gap-3 rounded-2xl border border-stone/50 bg-white/80 p-4 sm:grid-cols-2 lg:grid-cols-4" /* Define la cuadrícula adaptable del formulario */
      > {/* Cierra la etiqueta de apertura del formulario */}
        <label className="text-sm font-semibold"> {/* Etiqueta del campo de número de mesa */}
          Número de mesa {/* Texto visible de la etiqueta */}
          <input // Inicia el campo numérico de mesa //
            type="number" // Acepta solo valores numéricos //
            min="1" // Exige un número mayor o igual a uno //
            required // Marca el campo como obligatorio //
            value={numero} // Vincula el campo con el estado numero //
            onChange={(event) => setNumero(event.target.value)} // Actualiza el estado al escribir //
            className="mt-1 w-full rounded-lg border border-stone px-3 py-2 font-normal" /* Aplica estilo al campo de número */
          /> {/* Cierra el campo de número de mesa */}
        </label> {/* Cierra la etiqueta del número de mesa */}
        <label className="text-sm font-semibold"> {/* Etiqueta del campo de capacidad */}
          Capacidad {/* Texto visible de la etiqueta */}
          <input // Inicia el campo numérico de capacidad //
            type="number" // Acepta solo valores numéricos //
            min="1" // Exige una capacidad mayor o igual a uno //
            required // Marca el campo como obligatorio //
            value={capacidad} // Vincula el campo con el estado capacidad //
            onChange={(event) => setCapacidad(event.target.value)} // Actualiza el estado al escribir //
            className="mt-1 w-full rounded-lg border border-stone px-3 py-2 font-normal" /* Aplica estilo al campo de capacidad */
          /> {/* Cierra el campo de capacidad */}
        </label> {/* Cierra la etiqueta de capacidad */}
        <label className="text-sm font-semibold"> {/* Etiqueta del campo de zona */}
          Zona {/* Texto visible de la etiqueta */}
          <input // Inicia el campo de texto de zona //
            type="text" // Acepta texto libre //
            required // Marca el campo como obligatorio //
            maxLength="60" // Limita la zona a sesenta caracteres //
            value={zona} // Vincula el campo con el estado zona //
            onChange={(event) => setZona(event.target.value)} // Actualiza el estado al escribir //
            className="mt-1 w-full rounded-lg border border-stone px-3 py-2 font-normal" /* Aplica estilo al campo de zona */
          /> {/* Cierra el campo de zona */}
        </label> {/* Cierra la etiqueta de zona */}
        <div className="flex items-end"> {/* Contenedor que alinea el botón con los campos */}
          <button // Inicia el botón de envío //
            type="submit" // Hace que el botón envíe el formulario //
            disabled={saving} // Deshabilita el botón mientras se guarda //
            className="w-full rounded-lg bg-volcan px-4 py-2 font-semibold text-sillar disabled:opacity-60" /* Aplica estilo y estado deshabilitado al botón */
          > {/* Cierra la etiqueta de apertura del botón */}
            {saving ? 'Creando mesa y QR…' : 'Crear mesa y QR'} {/* Cambia el texto según se esté guardando */}
          </button> {/* Cierra el botón de envío */}
        </div> {/* Cierra el contenedor del botón */}
      </form> {/* Cierra el formulario de creación */}

      <section> {/* Sección que lista los QR de las mesas */}
        <header className="mb-3"> {/* Encabezado de la sección de QR */}
          <h3 className="font-display text-xl">QR de mesas</h3> {/* Muestra el título de la lista de QR */}
          <p className="text-sm text-ash"> {/* Explica qué se puede hacer con los QR */}
            Los códigos permanecen aquí y se pueden volver a descargar o imprimir. {/* Indica que los QR se pueden reutilizar */}
          </p> {/* Cierra el párrafo explicativo */}
        </header> {/* Cierra el encabezado de la sección */}

        {/* Evalúa la carga, la lista vacía y la lista de mesas con QR */}
        {loading ? (
          <p className="rounded-xl border border-dashed border-stone p-6 text-center text-ash"> {/* Mensaje temporal de carga */}
            Cargando QR... {/* Texto visible mientras carga */}
          </p> // Cierra el mensaje de carga //
        ) : qrs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone p-6 text-center text-ash"> {/* Mensaje de lista vacía */}
            Todavía no hay mesas. Crea una mesa para generar su QR único. {/* Invita a crear la primera mesa */}
          </p> // Cierra el mensaje de lista vacía //
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"> {/* Cuadrícula adaptable de tarjetas de QR */}
            {/* Recorre cada mesa para mostrar su QR y acciones */}
            {qrs.map((table) => (
              <article // Inicia la tarjeta de la mesa //
                id={`table-qr-card-${table.id}`} // Asigna un identificador único basado en la mesa //
                key={table.id} // Usa el identificador de la mesa como clave de React //
                className="rounded-2xl border border-stone/50 bg-white p-5 shadow-sm" /* Aplica estilo de tarjeta a la mesa */
              > {/* Cierra la etiqueta de apertura de la tarjeta */}
                <h4 className="font-display text-2xl">Mesa {table.numero}</h4> {/* Muestra el número de la mesa */}
                <p className="text-sm text-ash">{table.zona}</p> {/* Muestra la zona de la mesa */}

                {/* Evalúa si el QR está guardado o si todavía debe generarse */}
                {table.qr_persisted && table.qr ? (
                  <> {/* Inicia el fragmento que agrupa el QR y sus controles */}
                    <div className="my-4 flex justify-center rounded-xl border border-stone/40 bg-white p-3"> {/* Contenedor centrado del código QR */}
                      <QRCodeSVG // Inicia el componente que dibuja el QR //
                        id={`table-qr-svg-${table.id}`} // Asigna un identificador único al SVG para poder descargarlo //
                        value={table.qr.url} // Codifica la URL de la carta digital en el QR //
                        size={220} // Define el tamaño del QR en píxeles //
                        level="M" // Define el nivel de corrección de errores del QR //
                        title={`Carta digital de la mesa ${table.numero}`} // Establece el título accesible del QR //
                      /> {/* Cierra el componente del código QR */}
                    </div> {/* Cierra el contenedor del código QR */}
                    <p className="break-all text-xs text-ash">{table.qr.url}</p> {/* Muestra la URL codificada en el QR */}
                    <div className="table-qr-print-controls mt-4 flex flex-wrap gap-2"> {/* Contenedor de los botones de descarga e impresión */}
                      <button // Inicia el botón de descarga del SVG //
                        type="button" // Evita que el botón envíe un formulario //
                        onClick={() => downloadQr(table)} // Descarga el QR de esta mesa //
                        className="rounded-lg bg-volcan px-3 py-2 text-sm font-semibold text-sillar" /* Aplica estilo al botón de descarga */
                      > {/* Cierra la etiqueta de apertura del botón de descarga */}
                        Descargar SVG {/* Texto visible del botón de descarga */}
                      </button> {/* Cierra el botón de descarga */}
                      <button // Inicia el botón de impresión del QR //
                        type="button" // Evita que el botón envíe un formulario //
                        onClick={() => printQr(table)} // Imprime el QR de esta mesa //
                        className="rounded-lg border border-stone/50 px-3 py-2 text-sm font-semibold" /* Aplica estilo al botón de impresión */
                      > {/* Cierra la etiqueta de apertura del botón de impresión */}
                        Imprimir {/* Texto visible del botón de impresión */}
                      </button> {/* Cierra el botón de impresión */}
                    </div> {/* Cierra el contenedor de botones */}
                  </> // Cierra el fragmento del QR persistente //
                ) : (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3"> {/* Aviso sobre el QR no persistente */}
                    <p className="text-sm text-amber-900"> {/* Párrafo con el motivo del aviso */}
                      {/* Comprueba si la mesa tenía un QR antiguo que ya no se puede recuperar */}
                      {table.has_qr
                        ? 'Este QR antiguo no se puede recuperar después de cerrar su ventana.' // Explica la pérdida del QR antiguo //
                        : 'Esta mesa todavía no tiene un QR guardado.'} {/* Explica que la mesa aún no tiene QR */}
                    </p> {/* Cierra el párrafo del aviso */}
                    {/* Muestra la advertencia solo si la mesa tenía un QR anterior */}
                    {table.has_qr && (
                      <p className="mt-1 text-xs text-amber-800"> {/* Párrafo de advertencia */}
                        Al generar uno permanente, los códigos impresos anteriores dejarán de funcionar. {/* Avisa que los QR antiguos dejarán de servir */}
                      </p> // Cierra el párrafo de advertencia //
                    )} {/* Cierra el bloque de advertencia */}
                    <button // Inicia el botón para crear o regenerar el QR //
                      type="button" // Evita que el botón envíe un formulario //
                      onClick={() => generatePersistentQr(table)} // Genera un QR permanente para esta mesa //
                      className="mt-3 rounded-lg bg-volcan px-3 py-2 text-sm font-semibold text-sillar" /* Aplica estilo al botón de generación */
                    > {/* Cierra la etiqueta de apertura del botón de generación */}
                      {table.has_qr ? 'Regenerar y guardar QR' : 'Crear QR permanente'} {/* Ajusta el texto según exista un QR anterior */}
                    </button> {/* Cierra el botón de generación */}
                  </div> // Cierra el aviso del QR no persistente //
                )} {/* Cierra el condicional del QR persistente */}
              </article> // Cierra la tarjeta de la mesa //
            ))} {/* Cierra el mapa de mesas con QR */}
          </div> // Cierra la cuadrícula de tarjetas //
        )} {/* Cierra el condicional de carga y lista vacía */}
      </section> {/* Cierra la sección de QR de mesas */}
    </div> // Cierra el contenedor principal //
  ); // Cierra el retorno del componente //
} // Cierra el componente MesasQr //
