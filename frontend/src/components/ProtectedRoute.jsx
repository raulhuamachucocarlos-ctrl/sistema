// Protege rutas: exige login y opcionalmente roles permitidos //
import { Navigate } from 'react-router-dom'; // importa el componente de redirección
import { useAuth } from '../context/AuthContext'; // importa el hook de sesión

// declara la guardia que envuelve a las rutas privadas
export default function ProtectedRoute({ children, roles }) {
  const { user, loading, isAuthenticated } = useAuth(); // lee el estado de autenticación

  // muestra un aviso mientras se comprueba la sesión
  if (loading) {
    // devuelve el mensaje de espera centrado
    return (
      <div className="grid min-h-screen place-items-center text-ash"> {/* centra el mensaje de carga */}
        Cargando sesión... {/* informa que se valida la sesión */}
      </div>
      // cierra el contenedor de carga
    ); // cierra el retorno de carga
  } // cierra el bloque de carga

  if (!isAuthenticated) return <Navigate to="/login" replace />; // envía al login si no hay sesión

  // Admin siempre entra; otros roles deben estar en la lista //
  // comprueba los roles permitidos cuando se indican
  if (roles?.length && user.rol !== 'admin' && !roles.includes(user.rol)) {
    return <Navigate to="/" replace />; // devuelve al inicio si el rol no tiene permiso
  } // cierra la comprobación de roles

  return children; // renderiza la ruta hija cuando está autorizada
} // cierra ProtectedRoute
