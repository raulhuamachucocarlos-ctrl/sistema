// Pantalla de acceso al sistema administrativo //
import { useState } from 'react'; // Importa el hook de estado de React.
import { Navigate, useNavigate } from 'react-router-dom'; // Importa redirección y navegación programática.
import { useAuth } from '../context/AuthContext'; // Importa el contexto de autenticación.

// Declara el componente de inicio de sesión y abre su cuerpo.
export default function Login() {
  const { login, isAuthenticated, loading } = useAuth(); // Obtiene login, estado de sesión y carga del contexto.
  const navigate = useNavigate(); // Obtiene la función para navegar entre rutas.
  const [email, setEmail] = useState('admin@saborarequipeno.pe'); // Correo precargado del usuario demo.
  const [password, setPassword] = useState('admin123'); // Contraseña precargada del usuario demo.
  const [error, setError] = useState(''); // Guarda el mensaje de error de autenticación.
  const [submitting, setSubmitting] = useState(false); // Indica si el envío está en curso.

  if (!loading && isAuthenticated) return <Navigate to="/" replace />; // Redirige al inicio si ya hay sesión.

  // Define el envío de las credenciales al sistema.
  async function handleSubmit(e) {
    e.preventDefault(); // Evita que el formulario recargue la página.
    setError(''); // Limpia errores previos antes de intentar.
    setSubmitting(true); // Marca el envío como en curso.
    // Prepara el manejo de errores del inicio de sesión.
    try {
      await login(email, password); // Intenta autenticar con las credenciales escritas.
      navigate('/'); // Navega al inicio tras el éxito.
    // Captura fallos de autenticación.
    } catch (err) {
      setError(err.message); // Muestra el motivo del error.
    // Restaura el estado del botón siempre, haya éxito o error.
    } finally {
      setSubmitting(false); // Permite volver a enviar el formulario.
    } // Cierra el bloque finally.
  } // Cierra la función handleSubmit.

  // Inicia la interfaz de la pantalla de acceso.
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden px-4">{/* Contenedor que centra la pantalla. */}
      {/* Fondo atmosférico arequipeño */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(196,163,90,0.25),transparent_35%),radial-gradient(circle_at_80%_70%,rgba(180,35,24,0.18),transparent_40%),linear-gradient(145deg,#1c1915,#2a2420_50%,#3a322c)]" />{/* Capa decorativa de gradientes. */}

      {/* Formulario de acceso con estilos de tarjeta. */}
      <form
        // Enlaza el formulario con la función de envío.
        onSubmit={handleSubmit}
        // Aplica el estilo de tarjeta centrada y sombreada.
        className="relative w-full max-w-md rounded-2xl border border-white/10 bg-sillar/95 p-8 shadow-2xl"
      >{/* Cierra la apertura del formulario. */}
        <p className="font-display text-3xl text-rocoto">Menu4D</p>{/* Nombre de marca destacado. */}
        <h1 className="mt-1 font-display text-2xl text-ink">Picantería Sabor Arequipeño</h1>{/* Título principal de la pantalla. */}
        <p className="mt-2 text-sm text-ash">Tradición, sabor y cultura arequipeña</p>{/* Eslogan descriptivo. */}

        <label className="mt-6 block text-sm font-medium">{/* Etiqueta del correo. */}
          Correo{/* Texto visible de la etiqueta. */}
          {/* Abre el campo de correo electrónico. */}
          <input
            // Define el campo como correo electrónico.
            type="email"
            // Vincula el valor al estado email.
            value={email}
            // Actualiza el correo al escribir.
            onChange={(e) => setEmail(e.target.value)}
            // Aplica estilos y resalta el borde al enfocar.
            className="mt-1 w-full rounded-lg border border-stone bg-white px-3 py-2 outline-none focus:border-rocoto"
            // Hace obligatorio el correo.
            required
          />{/* Cierra el campo de correo. */}
        </label>{/* Cierra la etiqueta del correo. */}

        <label className="mt-4 block text-sm font-medium">{/* Etiqueta de la contraseña. */}
          Contraseña{/* Texto visible de la etiqueta. */}
          {/* Abre el campo de contraseña. */}
          <input
            // Oculta los caracteres escritos.
            type="password"
            // Vincula el valor al estado password.
            value={password}
            // Actualiza la contraseña al escribir.
            onChange={(e) => setPassword(e.target.value)}
            // Aplica estilos y resalta el borde al enfocar.
            className="mt-1 w-full rounded-lg border border-stone bg-white px-3 py-2 outline-none focus:border-rocoto"
            // Hace obligatoria la contraseña.
            required
          />{/* Cierra el campo de contraseña. */}
        </label>{/* Cierra la etiqueta de la contraseña. */}

        {error && <p className="mt-3 text-sm text-rocoto">{error}</p>}{/* Muestra el error solo cuando existe. */}

        {/* Abre el botón de ingreso. */}
        <button
          // Define el botón como envío del formulario.
          type="submit"
          // Lo deshabilita mientras se está enviando.
          disabled={submitting}
          // Aplica estilos y estado visual de deshabilitado.
          className="mt-6 w-full rounded-lg bg-rocoto py-2.5 font-semibold text-white hover:bg-rocoto-dark disabled:opacity-60"
        >{/* Cierra la apertura del botón de ingreso. */}
          {submitting ? 'Ingresando...' : 'Ingresar'}{/* Texto del botón según el estado de envío. */}
        </button>{/* Cierra el botón de ingreso. */}

        <p className="mt-4 text-xs text-ash">{/* Texto de ayuda con credenciales demo. */}
          Demo: admin / cocina / mozo / caja / menu @saborarequipeno.pe — clave admin123{/* Usuarios de prueba y clave compartida. */}
        </p>{/* Cierra el texto de ayuda. */}
      </form>{/* Cierra el formulario de acceso. */}
    </div>
    // Cierra el contenedor principal.
  ); // Cierra el retorno del componente.
} // Cierra la función Login.
