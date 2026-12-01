// Punto de entrada de la app React Menu4D //
import { StrictMode } from 'react'; // importa el modo estricto de React
import { createRoot } from 'react-dom/client'; // importa la función que monta la raíz
import './index.css'; // carga los estilos globales
import App from './App.jsx'; // importa el componente principal

// crea la raíz React sobre #root y renderiza la aplicación
createRoot(document.getElementById('root')).render(
  <StrictMode> {/* activa las comprobaciones de desarrollo */}
    <App /> {/* renderiza el componente principal */}
  </StrictMode>
  // cierra el modo estricto
); // cierra la llamada a render
