// Layout administrativo: sidebar, marca y notificaciones //
import { useEffect, useState } from 'react'; // importa los hooks de estado y efecto
import { NavLink, Outlet, useNavigate } from 'react-router-dom'; // importa enlaces, salida y navegación
// importa los iconos Lucide que se usan en el menú
import {
  Bell, // icono de campana para notificaciones
  ChefHat, // icono de cocina
  ClipboardList, // icono genérico de lista
  LayoutDashboard, // icono del panel principal
  LogOut, // icono de salida
  QrCode, // icono de mesas con QR
  Soup, // icono de productos
  Star, // icono de reseñas
  Table2, // icono de mesas
  UtensilsCrossed, // icono de mozo
  Wallet, // icono de caja
  CircleDollarSign, // icono de cierre de caja
} from 'lucide-react'; // cierra la importación de iconos
import { useAuth } from '../context/AuthContext'; // importa el hook de sesión
import { get, post } from '../api/client'; // importa las peticiones al API
import { NAV_BY_ROLE, NAV_ITEMS, ROLE_LABELS } from '../utils/roles'; // importa permisos y etiquetas
import { useSocket } from '../hooks/useSocket'; // importa la suscripción a eventos

// Mapa de iconos Lucide por clave de navegación //
const ICONS = { // asocia cada clave del menú con su icono
  dashboard: LayoutDashboard, // icono del panel principal
  cocina: ChefHat, // icono de cocina
  mozo: UtensilsCrossed, // icono de mozo
  caja: Wallet, // icono de caja
  productos: Soup, // icono de productos
  reseñas: Star, // icono de reseñas
  mesas: Table2, // icono de mesas
  mesasQr: QrCode, // icono de mesas QR
  cierre: CircleDollarSign, // icono de cierre de caja
}; // cierra el mapa de iconos

// declara el componente del marco administrativo
export default function Layout() {
  const { user, logout } = useAuth(); // obtiene el usuario y la acción de salida
  const navigate = useNavigate(); // obtiene la función de navegación
  const [notifs, setNotifs] = useState([]); // guarda la lista de notificaciones
  const [openNotifs, setOpenNotifs] = useState(false); // controla si se muestra el panel
  // Carga notificaciones al entrar //
  // declara la carga de notificaciones desde el API
  async function loadNotifs() {
    // intenta obtener las notificaciones
    try {
      const data = await get('/api/notifications'); // pide las notificaciones al backend
      setNotifs(data); // guarda la respuesta en el estado
    } catch { // captura errores de red o del servidor
      /* silencioso */
    } // cierra el bloque catch
  } // cierra loadNotifs

  // ejecuta la carga inicial cuando se monta el layout
  useEffect(() => {
    loadNotifs(); // solicita las notificaciones al entrar
  }, []); // cierra el efecto sin dependencias

  // Refresca notificaciones ante eventos en tiempo real //
  // escucha eventos que deben recargar las notificaciones
  useSocket({
    'orders:updated': loadNotifs, // recarga al actualizarse pedidos
    'orders:kitchen': loadNotifs, // recarga al pasar pedidos a cocina
    'orders:ready': loadNotifs, // recarga cuando un pedido está listo
    'payments:created': loadNotifs, // recarga al registrarse un pago
  }); // cierra la suscripción a eventos

  const allowed = NAV_BY_ROLE[user.rol] || []; // claves de menú permitidas al rol
  const links = NAV_ITEMS.filter((item) => allowed.includes(item.key)); // filtra los enlaces visibles
  const unread = notifs.filter((n) => !n.leida).length; // cuenta las notificaciones sin leer

  // declara la acción que marca todas las notificaciones como leídas
  async function markAllRead() {
    await post('/api/notifications/read-all'); // envía la marca de leídas al API
    loadNotifs(); // vuelve a cargar la lista actualizada
  } // cierra markAllRead

  // declara la acción que cierra la sesión
  function handleLogout() {
    logout(); // elimina la sesión del contexto
    navigate('/login'); // redirige a la pantalla de ingreso
  } // cierra handleLogout

  // devuelve la estructura visual del layout
  return (
    // crea el contenedor con sidebar y contenido principal
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]"> {/* distribuye sidebar y contenido en pantallas grandes */}
      {/* Sidebar de marca */}
      <aside className="border-b border-white/10 bg-volcan text-sillar lg:min-h-screen lg:border-b-0 lg:border-r"> {/* muestra la barra lateral oscura */}
        <div className="px-5 py-6"> {/* agrupa el bloque de marca */}
          <p className="font-display text-2xl tracking-tight text-gold">Menu4D</p> {/* muestra el nombre de la marca */}
          <h1 className="mt-1 font-display text-lg leading-tight">Picantería Sabor Arequipeño</h1> {/* muestra el lema principal */}
          <p className="mt-2 text-xs text-stone/80">Tradición, sabor y cultura arequipeña</p> {/* muestra el subtítulo */}
        </div> {/* cierra el bloque de marca */}

        <nav className="flex gap-1 overflow-x-auto px-3 pb-4 lg:flex-col lg:overflow-visible"> {/* contiene los enlaces del menú */}
          {/* recorre los enlaces permitidos para el rol */}
          {links.map((item) => {
            const Icon = ICONS[item.key] || ClipboardList; // elige el icono configurado o uno genérico
            // devuelve el enlace correspondiente
            return (
              // crea un enlace de navegación
              // asigna una clave única por item
              // define la ruta destino del enlace
              // marca como exacto solo el enlace raíz
              // calcula clases según el estado activo
              // aplica la plantilla de clases del enlace
              // cierra la expresión de clases
              <NavLink
                key={item.key}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition ${
                    isActive ? 'bg-rocoto text-white' : 'text-stone hover:bg-white/10 hover:text-sillar'
                  }`
                }
              > {/* inicia el contenido visible del enlace */}
                <Icon size={16} /> {/* dibuja el icono del enlace */}
                {item.label} {/* muestra el texto del enlace */}
              </NavLink>
              // cierra el enlace de navegación
            ); // cierra el retorno del enlace
          })} {/* cierra el mapa de enlaces */}
        </nav> {/* cierra el menú lateral */}
      </aside> {/* cierra la barra lateral */}

      {/* Contenido principal */}
      <div className="flex min-h-screen flex-col"> {/* organiza cabecera y contenido en columna */}
        <header className="flex items-center justify-between gap-3 border-b border-stone/40 bg-sillar/70 px-4 py-3 backdrop-blur md:px-6"> {/* muestra la cabecera con usuario y acciones */}
          <div> {/* agrupa los datos del usuario */}
            <p className="text-sm text-ash">{ROLE_LABELS[user.rol]}</p> {/* muestra el rol legible */}
            <p className="font-semibold">{user.nombre}</p> {/* muestra el nombre del usuario */}
          </div> {/* cierra los datos del usuario */}

          <div className="flex items-center gap-2"> {/* agrupa notificaciones y salida */}
            {/* Campana de notificaciones */}
            <div className="relative"> {/* posiciona la campana y su panel */}
              {/* abre el botón de notificaciones */}
              {/* fija el tipo de botón */}
              {/* alterna la visibilidad del panel */}
              {/* aplica estilos al botón */}
              {/* etiqueta accesible del botón */}
              <button
                type="button"
                onClick={() => setOpenNotifs((v) => !v)}
                className="relative rounded-lg border border-stone/50 bg-white/70 p-2 hover:bg-white"
                aria-label="Notificaciones"
              > {/* inicia el contenido del botón */}
                <Bell size={18} /> {/* dibuja la campana */}
                {/* muestra el contador cuando hay no leídas */}
                {unread > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rocoto px-1 text-[10px] text-white"> {/* muestra la insignia del contador */}
                    {unread} {/* muestra el número de notificaciones sin leer */}
                  </span>
                  // cierra la insignia del contador
                )} {/* cierra el contador condicional */}
              </button> {/* cierra el botón de notificaciones */}

              {/* muestra el panel cuando está abierto */}
              {openNotifs && (
                <div className="absolute right-0 z-20 mt-2 w-80 rounded-xl border border-stone/40 bg-white p-3 shadow-lg"> {/* dibuja el desplegable de notificaciones */}
                  <div className="mb-2 flex items-center justify-between"> {/* separa título y acción */}
                    <p className="text-sm font-semibold">Notificaciones</p> {/* título del panel */}
                    <button type="button" className="text-xs text-rocoto" onClick={markAllRead}> {/* botón para marcar como leídas */}
                      Marcar leídas {/* texto del botón */}
                    </button> {/* cierra el botón de marcar leídas */}
                  </div> {/* cierra la cabecera del panel */}
                  <ul className="max-h-72 space-y-2 overflow-y-auto"> {/* lista las notificaciones con scroll */}
                    {/* muestra aviso cuando la lista está vacía */}
                    {notifs.length === 0 && (
                      <li className="text-sm text-ash">Sin notificaciones</li>
                      // avisa que no hay notificaciones
                    )} {/* cierra el aviso de lista vacía */}
                    {/* recorre las primeras doce notificaciones */}
                    {notifs.slice(0, 12).map((n) => (
                      // abre el elemento de notificación
                      // clave única por notificación
                      // aplica fondo según se lea o no
                      <li
                        key={n.id}
                        className={`rounded-lg px-2 py-2 text-sm ${n.leida ? 'bg-stone/20' : 'bg-gold/15'}`}
                      > {/* inicia el contenido de la notificación */}
                        <p className="font-medium">{n.titulo}</p> {/* muestra el título de la notificación */}
                        <p className="text-ash">{n.mensaje}</p> {/* muestra el mensaje de la notificación */}
                      </li>
                      // cierra la notificación
                    ))} {/* cierra el mapa de notificaciones */}
                  </ul> {/* cierra la lista de notificaciones */}
                </div>
                // cierra el desplegable de notificaciones
              )} {/* cierra el panel condicional */}
            </div> {/* cierra el contenedor de la campana */}

            {/* abre el botón de cierre de sesión */}
            {/* fija el tipo de botón */}
            {/* llama a handleLogout al hacer clic */}
            {/* aplica estilos al botón */}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-lg border border-stone/50 bg-white/70 px-3 py-2 text-sm hover:bg-white"
            > {/* inicia el contenido del botón */}
              <LogOut size={16} /> {/* dibuja el icono de salida */}
              Salir {/* texto del botón de salida */}
            </button> {/* cierra el botón de salida */}
          </div> {/* cierra el grupo de acciones */}
        </header> {/* cierra la cabecera */}

        <main className="flex-1 p-4 md:p-6"> {/* contiene la página activa */}
          <Outlet /> {/* renderiza la ruta hija */}
        </main> {/* cierra el contenido principal */}
      </div> {/* cierra la columna de contenido */}
    </div>
    // cierra el contenedor general
  ); // cierra el retorno del layout
} // cierra Layout
