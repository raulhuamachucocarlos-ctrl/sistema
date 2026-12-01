// Contexto de autenticación: login, logout y usuario actual //
import { createContext, useContext, useEffect, useMemo, useState } from 'react'; // importa las utilidades de React
import { get, post } from '../api/client'; // importa las peticiones al API

const AuthContext = createContext(null); // crea el contexto con valor inicial nulo

// declara el proveedor que mantiene la sesión
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // guarda el usuario autenticado
  const [loading, setLoading] = useState(true); // indica si se está restaurando la sesión

  // Al montar, restaura sesión si hay token //
  // ejecuta la restauración una sola vez al montar
  useEffect(() => {
    const token = localStorage.getItem('menu4d_token'); // recupera el JWT almacenado
    if (!token) { // comprueba si no hay sesión guardada
      setLoading(false); // termina la carga porque no hay token
      return; // sale del efecto sin consultar el API
    } // cierra la comprobación de token
    get('/api/auth/me') // consulta los datos del usuario actual
      .then(setUser) // guarda el usuario devuelto
      // limpia la sesión si la consulta falla
      .catch(() => {
        localStorage.removeItem('menu4d_token'); // elimina el token inválido
        setUser(null); // deja el usuario sin autenticar
      }) // cierra el manejo de error
      .finally(() => setLoading(false)); // marca la carga como terminada
  }, []); // cierra el efecto con dependencias vacías

  // Inicia sesión y guarda JWT //
  // declara la función que autentica al usuario
  async function login(email, password) {
    const data = await post('/api/auth/login', { email, password }); // envía credenciales al API
    localStorage.setItem('menu4d_token', data.token); // persiste el JWT recibido
    setUser(data.user); // actualiza el usuario en el estado
    return data.user; // devuelve el usuario autenticado
  } // cierra login

  // Cierra sesión //
  // declara la función que termina la sesión
  function logout() {
    localStorage.removeItem('menu4d_token'); // borra el JWT guardado
    setUser(null); // limpia el usuario del estado
  } // cierra logout

  // memoiza el valor del contexto para evitar renders innecesarios
  const value = useMemo(
    () => ({ user, loading, login, logout, isAuthenticated: Boolean(user) }), // expone sesión y acciones
    [user, loading] // recalcula solo cuando cambian usuario o carga
  ); // cierra useMemo

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>; // entrega el contexto a los hijos
} // cierra AuthProvider

// Hook de acceso al contexto //
// declara el hook que consume el contexto de autenticación
export function useAuth() {
  const ctx = useContext(AuthContext); // lee el valor del contexto
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider'); // evita usar el hook fuera del proveedor
  return ctx; // devuelve las acciones y el estado de sesión
} // cierra useAuth
