// Hook de Socket.IO: une al usuario a su sala y escucha eventos //
import { useEffect, useRef } from 'react'; // importa los hooks de React
import { io } from 'socket.io-client'; // importa el cliente de Socket.IO
import { useAuth } from '../context/AuthContext'; // importa el hook de sesión

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000'; // URL del servidor de sockets

// declara el hook que suscribe manejadores a eventos en tiempo real
export function useSocket(handlers = {}) {
  const { user } = useAuth(); // obtiene el usuario autenticado
  const handlersRef = useRef(handlers); // mantiene referencia estable a los manejadores
  handlersRef.current = handlers; // actualiza la referencia en cada render

  // abre y cierra la conexión según el usuario
  useEffect(() => {
    if (!user) return undefined; // no conecta si no hay usuario
    const token = localStorage.getItem('menu4d_token'); // recupera el JWT para autenticar
    if (!token) return undefined; // no conecta si falta el token

    // El servidor valida el JWT y asigna las salas según sus claims. //
    // crea el socket con transportes y credenciales
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'], // permite websocket con respaldo polling
      auth: { token }, // envía el JWT al servidor
    }); // cierra la configuración del socket

    // Registra listeners dinámicos (orders:updated, etc.) //
    const entries = Object.entries(handlersRef.current); // convierte los manejadores en pares evento-función
    // recorre cada par para registrar su listener
    entries.forEach(([event, fn]) => {
      if (typeof fn === 'function') { // comprueba que el manejador sea callable
        socket.on(event, (payload) => handlersRef.current[event]?.(payload)); // llama al manejador más reciente
      } // cierra la comprobación del manejador
    }); // cierra el registro de listeners

    // define la limpieza al desmontar
    return () => {
      entries.forEach(([event]) => socket.off(event)); // quita todos los listeners registrados
      socket.disconnect(); // cierra la conexión con el servidor
    }; // cierra la función de limpieza
  }, [user]); // cierra el efecto que depende del usuario
} // cierra useSocket
