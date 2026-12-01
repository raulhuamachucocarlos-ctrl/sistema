// Configuración de Vite: React + Tailwind + proxy al API //
import { defineConfig } from 'vite'; // importa la helper de configuración de Vite
import react from '@vitejs/plugin-react'; // importa el plugin de React
import tailwindcss from '@tailwindcss/vite'; // importa el plugin de Tailwind

// define la configuración exportada del proyecto
export default defineConfig({
  plugins: [react(), tailwindcss()], // activa React y Tailwind en el proyecto
  // configura el servidor de desarrollo
  server: {
    port: 5173, // fija el puerto local de desarrollo
    // Redirige /api y /uploads al backend Express //
    // declara las rutas que se envían al backend
    proxy: {
      '/api': 'http://localhost:4000', // redirige las peticiones API al backend
      '/uploads': 'http://localhost:4000', // redirige las imágenes subidas al backend
    }, // cierra el mapa de redirecciones
  }, // cierra la configuración del servidor
}); // cierra defineConfig y la exportación
