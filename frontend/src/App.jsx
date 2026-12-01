// Enrutado principal Menu4D con protección por roles //
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'; // importa el enrutador y sus componentes
import { AuthProvider } from './context/AuthContext'; // importa el proveedor de autenticación
import ProtectedRoute from './components/ProtectedRoute'; // importa la guardia de acceso por rol
import Layout from './components/Layout'; // importa el marco administrativo
import Login from './pages/Login'; // importa la pantalla de ingreso
import Dashboard from './pages/Dashboard'; // importa el panel principal
import Kitchen from './pages/Kitchen'; // importa la pantalla de cocina
import Waiter from './pages/Waiter'; // importa la pantalla de mozo
import Cashier from './pages/Cashier'; // importa la pantalla de caja
import Products from './pages/Products'; // importa la pantalla de productos
import Reviews from './pages/Reviews'; // importa la pantalla de reseñas
import TablesPage from './pages/Tables'; // importa la pantalla de mesas
import TablesQr from './pages/MesasQr'; // importa la pantalla de mesas y QR
import CashClose from './pages/CashClose'; // importa la pantalla de cierre de caja

// declara el componente raíz que arma el enrutado
export default function App() {
  // devuelve el árbol de proveedores y rutas
  return (
    // monta el proveedor que comparte la sesión
    <AuthProvider> {/* hace disponible la autenticación en toda la app */}
      <BrowserRouter> {/* habilita la navegación por URL */}
        <Routes> {/* concentra todas las rutas declaradas */}
          <Route path="/login" element={<Login />} /> {/* muestra el ingreso sin exigir sesión */}

          {/* Rutas privadas dentro del layout administrativo */}
          {/* abre el grupo de rutas protegidas */}
          {/* define el elemento que envuelve al grupo */}
          {/* cierra la expresión del elemento envolvente */}
          <Route
            element={
              <ProtectedRoute> {/* exige sesión para entrar al layout */}
                <Layout /> {/* dibuja el marco administrativo */}
              </ProtectedRoute>
              // cierra la protección del layout
              // cierra la expresión element
            }
          > {/* cierra la apertura del grupo de rutas */}
            <Route index element={<Dashboard />} /> {/* panel principal por defecto */}
            {/* abre la ruta de cocina */}
            {/* fija la URL relativa 'cocina' */}
            {/* define el componente que se renderiza */}
            <Route
              path="cocina"
              element={
                <ProtectedRoute roles={['cocina']}> {/* limita el acceso al rol cocina */}
                  <Kitchen /> {/* muestra la pantalla de cocina */}
                </ProtectedRoute>
                // cierra la protección de cocina
                // cierra la expresión element
              }
            /> {/* cierra la ruta de cocina */}
            {/* abre la ruta de mozo */}
            {/* fija la URL relativa 'mozo' */}
            {/* define el componente que se renderiza */}
            <Route
              path="mozo"
              element={
                <ProtectedRoute roles={['mozo']}> {/* limita el acceso al rol mozo */}
                  <Waiter /> {/* muestra la pantalla de mozo */}
                </ProtectedRoute>
                // cierra la protección de mozo
                // cierra la expresión element
              }
            /> {/* cierra la ruta de mozo */}
            {/* abre la ruta de caja */}
            {/* fija la URL relativa 'caja' */}
            {/* define el componente que se renderiza */}
            <Route
              path="caja"
              element={
                <ProtectedRoute roles={['cajero']}> {/* limita el acceso al rol cajero */}
                  <Cashier /> {/* muestra la pantalla de caja */}
                </ProtectedRoute>
                // cierra la protección de caja
                // cierra la expresión element
              }
            /> {/* cierra la ruta de caja */}
            {/* abre la ruta de productos */}
            {/* fija la URL relativa 'productos' */}
            {/* define el componente que se renderiza */}
            <Route
              path="productos"
              element={
                <ProtectedRoute roles={['gestor_menu']}> {/* limita el acceso al gestor de menú */}
                  <Products /> {/* muestra la pantalla de productos */}
                </ProtectedRoute>
                // cierra la protección de productos
                // cierra la expresión element
              }
            /> {/* cierra la ruta de productos */}
            {/* abre la ruta de reseñas */}
            {/* fija la URL relativa 'resenas' */}
            {/* define el componente que se renderiza */}
            <Route
              path="resenas"
              element={
                <ProtectedRoute roles={['gestor_menu', 'admin']}> {/* permite a gestor y administrador */}
                  <Reviews /> {/* muestra la pantalla de reseñas */}
                </ProtectedRoute>
                // cierra la protección de reseñas
                // cierra la expresión element
              }
            /> {/* cierra la ruta de reseñas */}
            {/* abre la ruta de mesas */}
            {/* fija la URL relativa 'mesas' */}
            {/* define el componente que se renderiza */}
            <Route
              path="mesas"
              element={
                <ProtectedRoute roles={['mozo', 'cajero']}> {/* permite a mozo y cajero */}
                  <TablesPage /> {/* muestra la pantalla de mesas */}
                </ProtectedRoute>
                // cierra la protección de mesas
                // cierra la expresión element
              }
            /> {/* cierra la ruta de mesas */}
            {/* abre la ruta de mesas con QR */}
            {/* fija la URL relativa 'mesas-qr' */}
            {/* define el componente que se renderiza */}
            <Route
              path="mesas-qr"
              element={
                <ProtectedRoute roles={['admin']}> {/* limita el acceso al administrador */}
                  <TablesQr /> {/* muestra la pantalla de mesas y QR */}
                </ProtectedRoute>
                // cierra la protección de mesas QR
                // cierra la expresión element
              }
            /> {/* cierra la ruta de mesas QR */}
            {/* abre la ruta de cierre de caja */}
            {/* fija la URL relativa 'cierre-caja' */}
            {/* define el componente que se renderiza */}
            <Route
              path="cierre-caja"
              element={
                <ProtectedRoute roles={['cajero']}> {/* limita el acceso al rol cajero */}
                  <CashClose /> {/* muestra la pantalla de cierre de caja */}
                </ProtectedRoute>
                // cierra la protección del cierre
                // cierra la expresión element
              }
            /> {/* cierra la ruta de cierre de caja */}
          </Route> {/* cierra el grupo de rutas privadas */}

          <Route path="*" element={<Navigate to="/" replace />} /> {/* redirige rutas desconocidas al inicio */}
        </Routes> {/* cierra el conjunto de rutas */}
      </BrowserRouter> {/* cierra el enrutador */}
    </AuthProvider>
    // cierra el proveedor de autenticación
  ); // cierra el retorno del componente
} // cierra App
