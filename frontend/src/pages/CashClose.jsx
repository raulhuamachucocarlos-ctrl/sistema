// Cierre de caja: monto inicial, ingresos, egresos y monto final //
import { useEffect, useState } from 'react'; // Importa los hooks de efecto y estado de React.
import { get, post } from '../api/client'; // Importa las peticiones GET y POST al servidor.
import { money } from '../utils/roles'; // Importa la utilidad que formatea montos.

// Declara el componente de cierre de caja y abre su cuerpo.
export default function CashClose() {
  const [session, setSession] = useState(null); // Guarda la sesión activa, o null si no hay.
  const [history, setHistory] = useState([]); // Guarda el historial de sesiones de caja.
  const [montoInicial, setMontoInicial] = useState('100'); // Monto inicial por defecto al abrir caja.
  const [montoFinal, setMontoFinal] = useState(''); // Monto final que se registrará al cerrar.
  const [movement, setMovement] = useState({ tipo: 'egreso', concepto: '', monto: '' }); // Movimiento manual en edición.
  const [error, setError] = useState(''); // Guarda el mensaje de error para mostrarlo.

  // Define la carga de la sesión vigente y del historial.
  async function load() {
    // Prepara el manejo de errores de la consulta.
    try {
      // Pide en paralelo la sesión actual y todas las sesiones.
      const [current, sessions] = await Promise.all([
        get('/api/cash/session/current'), // Consulta la sesión de caja abierta.
        get('/api/cash/sessions'), // Consulta el historial completo de sesiones.
      ]); // Cierra la lista de promesas y espera las respuestas.
      setSession(current); // Actualiza la sesión vigente en el estado.
      setHistory(sessions); // Actualiza el historial en el estado.
      // Solo calcula el esperado cuando existe una sesión abierta.
      if (current) {
        // Calcula el saldo esperado de la sesión.
        const esperado =
          Number(current.monto_inicial) + Number(current.ingresos) - Number(current.egresos); // Convierte los importes y aplica ingresos y egresos.
        setMontoFinal(String(esperado)); // Precarga el resultado en el campo de cierre.
      } // Cierra el condicional de sesión activa.
    // Captura cualquier fallo durante la carga.
    } catch (err) {
      setError(err.message); // Muestra el motivo del error.
    } // Cierra el bloque catch.
  } // Cierra la función load.

  // Ejecuta la carga una sola vez al montar el componente.
  useEffect(() => {
    load(); // Solicita los datos iniciales.
  }, []); // Sin dependencias: solo se ejecuta al montar.

  // Abre una nueva sesión de caja con el monto inicial indicado.
  async function openSession(e) {
    e.preventDefault(); // Evita que el formulario recargue la página.
    // Prepara el manejo de errores de la apertura.
    try {
      await post('/api/cash/session/open', { monto_inicial: Number(montoInicial) }); // Envía el monto inicial como número.
      load(); // Vuelve a cargar los datos tras abrir.
    // Captura fallos al abrir la sesión.
    } catch (err) {
      setError(err.message); // Guarda el error para mostrarlo.
    } // Cierra el catch de apertura.
  } // Cierra openSession.

  // Registra un movimiento manual en la sesión abierta.
  async function addMovement(e) {
    e.preventDefault(); // Evita recargar la página al enviar.
    // Prepara el manejo de errores del movimiento.
    try {
      // Construye la URL con el id de sesión y envía el objeto del movimiento.
      await post(`/api/cash/session/${session.id}/movement`, {
        ...movement, // Copia el tipo, el concepto y el monto del estado.
        monto: Number(movement.monto), // Convierte el monto a número antes de enviarlo.
      }); // Cierra el cuerpo de la petición y el envío.
      setMovement({ tipo: 'egreso', concepto: '', monto: '' }); // Reinicia el formulario de movimiento.
      load(); // Recarga la lista con el movimiento nuevo.
    // Captura fallos al registrar el movimiento.
    } catch (err) {
      setError(err.message); // Muestra el error ocurrido.
    } // Cierra el catch del movimiento.
  } // Cierra addMovement.

  // Cierra la sesión de caja con el monto final contabilizado.
  async function closeSession(e) {
    e.preventDefault(); // Evita recargar la página al cerrar.
    // Prepara el manejo de errores del cierre.
    try {
      // Construye la URL de cierre con el id y abre el objeto con el monto final.
      await post(`/api/cash/session/${session.id}/close`, {
        monto_final: Number(montoFinal), // Convierte el monto final a número.
      }); // Cierra el objeto enviado y la petición.
      load(); // Recarga el estado después del cierre.
    // Captura fallos al cerrar la sesión.
    } catch (err) {
      setError(err.message); // Muestra el error del cierre.
    } // Cierra el catch del cierre.
  } // Cierra closeSession.

  // Calcula el monto esperado que debe mostrarse en pantalla.
  const esperado = session
    ? Number(session.monto_inicial) + Number(session.ingresos) - Number(session.egresos) // Suma ingresos y descuenta egresos del inicial.
    : 0; // Usa cero cuando no hay sesión abierta.

  // Inicia la interfaz del componente.
  return (
    <div className="space-y-6">{/* Contenedor principal con espaciado vertical. */}
      <header>{/* Encabezado con título y descripción. */}
        <h2 className="font-display text-3xl">Cierre de caja</h2>{/* Título de la vista. */}
        <p className="text-ash">Monto inicial, ingresos, egresos y monto final</p>{/* Explica el propósito de la pantalla. */}
      </header>{/* Cierra el encabezado. */}

      {error && <p className="text-rocoto">{error}</p>}{/* Muestra el error solo cuando hay uno. */}

      {/* Muestra el formulario de apertura si aún no hay sesión. */}
      {!session ? (
        <form onSubmit={openSession} className="max-w-md rounded-2xl border border-stone/50 bg-white/80 p-4">{/* Formulario para abrir la caja. */}
          <h3 className="font-semibold">Abrir caja</h3>{/* Título del formulario. */}
          <label className="mt-3 block text-sm">{/* Etiqueta del monto inicial. */}
            Monto inicial{/* Texto visible de la etiqueta. */}
            {/* Abre el campo numérico del monto inicial. */}
            <input
              // Define el campo como numérico.
              type="number"
              // Permite hasta dos decimales.
              step="0.01"
              // Vincula el valor al estado montoInicial.
              value={montoInicial}
              // Actualiza el estado al escribir.
              onChange={(e) => setMontoInicial(e.target.value)}
              // Aplica el estilo de los campos.
              className="mt-1 w-full rounded-lg border border-stone px-3 py-2"
              // Hace obligatorio indicar el monto inicial.
              required
            />{/* Cierra el campo de monto inicial. */}
          </label>{/* Cierra la etiqueta del monto. */}
          <button type="submit" className="mt-3 rounded-lg bg-rocoto px-4 py-2 text-white">{/* Botón para abrir la sesión. */}
            Abrir sesión{/* Texto del botón de apertura. */}
          </button>{/* Cierra el botón de apertura. */}
        </form>
        // Cierra el formulario de apertura.
      // Muestra el panel de la sesión ya abierta.
      ) : (
        <section className="grid gap-4 lg:grid-cols-2">{/* Sección con el detalle y los movimientos. */}
          <div className="rounded-2xl border border-stone/50 bg-white/80 p-4">{/* Tarjeta con el resumen de la sesión. */}
            <h3 className="font-semibold">Sesión abierta</h3>{/* Indica que hay una sesión activa. */}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">{/* Lista de conceptos de la sesión. */}
              <div>{/* Bloque del monto inicial. */}
                <dt className="text-ash">Inicial</dt>{/* Etiqueta del monto inicial. */}
                <dd className="font-semibold">{money(session.monto_inicial)}</dd>{/* Monto inicial formateado. */}
              </div>{/* Cierra el bloque del monto inicial. */}
              <div>{/* Bloque de los ingresos. */}
                <dt className="text-ash">Ingresos</dt>{/* Etiqueta de los ingresos. */}
                <dd className="font-semibold">{money(session.ingresos)}</dd>{/* Total de ingresos formateado. */}
              </div>{/* Cierra el bloque de ingresos. */}
              <div>{/* Bloque de los egresos. */}
                <dt className="text-ash">Egresos</dt>{/* Etiqueta de los egresos. */}
                <dd className="font-semibold">{money(session.egresos)}</dd>{/* Total de egresos formateado. */}
              </div>{/* Cierra el bloque de egresos. */}
              <div>{/* Bloque del monto esperado. */}
                <dt className="text-ash">Esperado</dt>{/* Etiqueta del saldo calculado. */}
                <dd className="font-display text-2xl">{money(esperado)}</dd>{/* Saldo esperado en grande. */}
              </div>{/* Cierra el bloque del esperado. */}
            </dl>{/* Cierra la lista de conceptos. */}

            <form onSubmit={addMovement} className="mt-4 grid gap-2 border-t border-stone/40 pt-4">{/* Formulario de movimiento manual. */}
              <p className="text-sm font-medium">Movimiento manual</p>{/* Título del formulario. */}
              {/* Abre el selector del tipo de movimiento. */}
              <select
                // Vincula el tipo elegido al estado.
                value={movement.tipo}
                // Actualiza el tipo conservando los demás campos.
                onChange={(e) => setMovement({ ...movement, tipo: e.target.value })}
                // Aplica estilos al selector.
                className="rounded-lg border border-stone px-3 py-2"
              >{/* Cierra la apertura del selector. */}
                <option value="ingreso">Ingreso</option>{/* Opción de entrada de dinero. */}
                <option value="egreso">Egreso</option>{/* Opción de salida de dinero. */}
              </select>{/* Cierra el selector de tipo. */}
              {/* Abre el campo del concepto del movimiento. */}
              <input
                // Exige escribir el concepto.
                required
                // Muestra el texto guía del concepto.
                placeholder="Concepto"
                // Vincula el concepto al estado.
                value={movement.concepto}
                // Actualiza el concepto conservando tipo y monto.
                onChange={(e) => setMovement({ ...movement, concepto: e.target.value })}
                // Aplica estilos al campo.
                className="rounded-lg border border-stone px-3 py-2"
              />{/* Cierra el campo de concepto. */}
              {/* Abre el campo del monto del movimiento. */}
              <input
                // Exige indicar el monto.
                required
                // Define el campo como numérico.
                type="number"
                // Permite hasta dos decimales.
                step="0.01"
                // Muestra el texto guía del monto.
                placeholder="Monto"
                // Vincula el monto al estado.
                value={movement.monto}
                // Actualiza el monto conservando tipo y concepto.
                onChange={(e) => setMovement({ ...movement, monto: e.target.value })}
                // Aplica estilos al campo.
                className="rounded-lg border border-stone px-3 py-2"
              />{/* Cierra el campo de monto. */}
              <button type="submit" className="rounded-lg bg-volcan py-2 text-sillar">{/* Botón que registra el movimiento. */}
                Registrar{/* Texto del botón de registro. */}
              </button>{/* Cierra el botón de registro. */}
            </form>{/* Cierra el formulario de movimiento. */}

            <form onSubmit={closeSession} className="mt-4 grid gap-2 border-t border-stone/40 pt-4">{/* Formulario para cerrar la caja. */}
              <p className="text-sm font-medium">Cerrar caja</p>{/* Título del formulario de cierre. */}
              {/* Abre el campo del monto final contabilizado. */}
              <input
                // Define el campo como numérico.
                type="number"
                // Permite hasta dos decimales.
                step="0.01"
                // Vincula el valor al estado montoFinal.
                value={montoFinal}
                // Actualiza el monto final al escribir.
                onChange={(e) => setMontoFinal(e.target.value)}
                // Aplica estilos al campo.
                className="rounded-lg border border-stone px-3 py-2"
                // Hace obligatorio el monto final.
                required
              />{/* Cierra el campo de monto final. */}
              <button type="submit" className="rounded-lg bg-rocoto py-2 text-white">{/* Botón que confirma el cierre. */}
                Cerrar sesión{/* Texto del botón de cierre. */}
              </button>{/* Cierra el botón de cierre. */}
            </form>{/* Cierra el formulario de cierre. */}
          </div>{/* Cierra la tarjeta de resumen. */}

          <div className="rounded-2xl border border-stone/50 bg-white/80 p-4">{/* Tarjeta con los movimientos. */}
            <h3 className="font-semibold">Movimientos</h3>{/* Título de la lista de movimientos. */}
            <ul className="mt-3 max-h-96 space-y-2 overflow-y-auto text-sm">{/* Lista desplazable de movimientos. */}
              {/* Recorre los movimientos de la sesión abierta. */}
              {(session.movimientos || []).map((m) => (
                <li key={m.id} className="flex justify-between border-b border-stone/30 py-2">{/* Fila de movimiento con clave única. */}
                  <span>{/* Texto descriptivo del movimiento. */}
                    <span className="capitalize">{m.tipo}</span>: {m.concepto}{/* Tipo capitalizado y concepto. */}
                  </span>{/* Cierra la descripción. */}
                  <span className="font-semibold">{money(m.monto)}</span>{/* Monto del movimiento formateado. */}
                </li>
                // Cierra la fila del movimiento.
              ))}{/* Cierra el mapeo de movimientos. */}
            </ul>{/* Cierra la lista de movimientos. */}
          </div>{/* Cierra la tarjeta de movimientos. */}
        </section>
        // Cierra la sección de la sesión abierta.
      )}{/* Cierra el condicional de sesión. */}

      <div className="rounded-2xl border border-stone/50 bg-white/80 p-4">{/* Tarjeta del historial de cierres. */}
        <h3 className="font-semibold">Historial de cierres</h3>{/* Título del historial. */}
        <ul className="mt-3 space-y-2 text-sm">{/* Lista de sesiones registradas. */}
          {/* Recorre cada sesión guardada en el historial. */}
          {history.map((s) => (
            <li key={s.id} className="flex flex-wrap justify-between gap-2 border-b border-stone/30 py-2">{/* Fila de sesión con clave única. */}
              <span>{/* Cajero y fecha de la sesión. */}
                {s.cajero_nombre} · {new Date(s.abierta_en).toLocaleString('es-PE')}{/* Nombre del cajero y fecha local. */}
                {s.abierta ? ' (abierta)' : ''}{/* Marca la sesión que sigue abierta. */}
              </span>{/* Cierra los datos del cajero. */}
              <span>{/* Montos finales y diferencia. */}
                Final {money(s.monto_final ?? esperado)} · Diff {money(s.diferencia || 0)}{/* Monto final y diferencia calculada. */}
              </span>{/* Cierra los montos de la sesión. */}
            </li>
            // Cierra la fila del historial.
          ))}{/* Cierra el mapeo del historial. */}
        </ul>{/* Cierra la lista del historial. */}
      </div>{/* Cierra la tarjeta del historial. */}
    </div>
    // Cierra el contenedor principal.
  ); // Cierra el retorno del componente.
} // Cierra la función CashClose.
