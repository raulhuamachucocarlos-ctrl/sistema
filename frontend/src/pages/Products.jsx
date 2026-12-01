// Productos y menú: alta, edición, precios, fotos y categorías // Define la pantalla de administración del catálogo de platos //
import { useEffect, useState } from 'react'; // Importa los hooks de React para estado y efectos //
import { ImagePlus, Package, Pencil, Plus, Search, Sparkles, Star, Trash2, X } from 'lucide-react'; // Importa los iconos usados en el formulario y las tarjetas //
import { api, get } from '../api/client'; // Importa las funciones HTTP para consultar y modificar productos //
import { money } from '../utils/roles'; // Importa el formateador de precios //

// Define la clase de estilo compartida por los campos del formulario //
const fieldClass =
  'mt-1 w-full rounded-xl border border-stone/70 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-rocoto focus:ring-2 focus:ring-rocoto/10'; // Guarda las utilidades de Tailwind aplicadas a cada campo //

// Define el objeto con los valores iniciales del formulario de producto //
const empty = {
  nombre: '', // Inicia el nombre del producto vacío //
  descripcion: '', // Inicia la descripción vacía //
  precio: '', // Inicia el precio vacío //
  category_id: '', // Inicia la categoría sin seleccionar //
  disponible: true, // Marca el producto como disponible por defecto //
  destacado: false, // Marca el producto como no destacado por defecto //
}; // Cierra el objeto de valores iniciales //

// Declara el componente funcional de productos y menú //
export default function Products() {
  const [products, setProducts] = useState([]); // Guarda los productos devueltos por la API //
  const [categories, setCategories] = useState([]); // Guarda las categorías disponibles //
  const [form, setForm] = useState(empty); // Guarda los datos del formulario de alta o edición //
  const [editId, setEditId] = useState(null); // Guarda el identificador del producto que se está editando //
  const [imagen, setImagen] = useState(null); // Guarda el archivo de imagen seleccionado //
  const [q, setQ] = useState(''); // Guarda el término de búsqueda //
  const [error, setError] = useState(''); // Guarda mensajes de error para mostrarlos al usuario //
  const [catName, setCatName] = useState(''); // Guarda el nombre de la categoría nueva //

  // Prepara la función que consulta productos y categorías según la búsqueda //
  async function load() {
    // Inicia el bloque que captura fallos de las peticiones //
    try {
      const [prods, cats] = await Promise.all([ // Ejecuta ambas consultas en paralelo y espera los resultados //
        get(`/api/products${q ? `?q=${encodeURIComponent(q)}` : ''}`), // Pide los productos, filtrados si hay búsqueda //
        get('/api/products/categories'), // Pide el listado de categorías //
      ]); // Cierra el arreglo de promesas pasado a Promise.all //
      setProducts(prods); // Actualiza el estado con los productos recibidos //
      setCategories(cats); // Actualiza el estado con las categorías recibidas //
    // Captura cualquier error durante la carga //
    } catch (err) {
      setError(err.message); // Muestra el mensaje de error en la interfaz //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función load //

  // Prepara el efecto que recarga los datos cada vez que cambia la búsqueda //
  useEffect(() => {
    load(); // Ejecuta la carga inicial y las posteriores por cambio de q //
  }, [q]); // Cierra el efecto indicando que depende del término de búsqueda //

  // Prepara la función que llena el formulario con los datos de un producto //
  function startEdit(product) {
    setEditId(product.id); // Marca el producto como editado guardando su identificador //
    // Copia los datos del producto al formulario //
    setForm({
      nombre: product.nombre, // Carga el nombre existente //
      descripcion: product.descripcion || '', // Carga la descripción o una cadena vacía //
      precio: product.precio, // Carga el precio existente //
      category_id: product.category_id || '', // Carga la categoría o la deja vacía //
      disponible: product.disponible, // Carga la disponibilidad existente //
      destacado: product.destacado, // Carga el estado de destacado existente //
    }); // Cierra el objeto copiado al formulario //
    setImagen(null); // Limpia la imagen seleccionada al empezar a editar //
  } // Cierra la función startEdit //

  // Prepara la función que deja el formulario en su estado inicial //
  function resetForm() {
    setEditId(null); // Quita la marca de producto en edición //
    setForm(empty); // Restaura los valores iniciales del formulario //
    setImagen(null); // Quita cualquier archivo de imagen seleccionado //
  } // Cierra la función resetForm //

  // Prepara la función que guarda un producto nuevo o uno editado //
  async function save(e) {
    e.preventDefault(); // Evita que el navegador recargue la página al enviar //
    setError(''); // Limpia errores anteriores //
    // Inicia el bloque que captura fallos al guardar //
    try {
      // FormData permite enviar la fotografía // Constituye el cuerpo de la petición incluyendo archivos //
      const body = new FormData(); // Crea el contenedor de datos del formulario //
      Object.entries(form).forEach(([k, v]) => body.append(k, v)); // Agrega cada campo del formulario al cuerpo //
      if (imagen) body.append('imagen', imagen); // Agrega el archivo de imagen solo si se seleccionó uno //

      // Decide entre actualizar el producto existente o crear uno nuevo //
      if (editId) {
        await api(`/api/products/${editId}`, { method: 'PUT', body }); // Envía la edición del producto a la API //
      // Ejecuta la creación cuando no hay producto en edición //
      } else {
        await api('/api/products', { method: 'POST', body }); // Envía el producto nuevo a la API //
      } // Cierra el condicional de edición //
      resetForm(); // Limpia el formulario tras guardar //
      load(); // Recarga el catálogo para mostrar los cambios //
    // Captura cualquier error al guardar //
    } catch (err) {
      setError(err.message); // Muestra el motivo del fallo //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función save //

  // Prepara la función que elimina un producto tras confirmación //
  async function remove(id) {
    if (!confirm('¿Eliminar este plato?')) return; // Pide confirmación y sale si el usuario cancela //
    // Inicia el bloque que captura fallos al eliminar //
    try {
      await api(`/api/products/${id}`, { method: 'DELETE' }); // Envía la orden de borrado a la API //
      load(); // Recarga el catálogo para reflejar la eliminación //
    // Captura cualquier error al eliminar //
    } catch (err) {
      setError(err.message); // Muestra el motivo del fallo //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función remove //

  // Prepara la función que crea una categoría nueva //
  async function addCategory(e) {
    e.preventDefault(); // Evita que el navegador recargue la página al enviar //
    // Inicia el bloque que captura fallos al crear la categoría //
    try {
      // Envía el nombre de la categoría a la API //
      await api('/api/products/categories', {
        method: 'POST', // Indica que se crea un recurso //
        body: { nombre: catName }, // Envía el nombre escrito por el usuario //
      }); // Cierra la petición de creación de categoría //
      setCatName(''); // Vacía el campo de nombre de categoría //
      load(); // Recarga las categorías para mostrar la nueva //
    // Captura cualquier error al crear la categoría //
    } catch (err) {
      setError(err.message); // Muestra el motivo del fallo //
    } // Cierra el bloque de manejo de errores //
  } // Cierra la función addCategory //

  const availableCount = products.filter((product) => product.disponible).length; // Cuenta los productos marcados como disponibles //
  const featuredCount = products.filter((product) => product.destacado).length; // Cuenta los productos marcados como destacados //

  // Prepara el retorno del JSX que renderiza la pantalla //
  return (
    <div className="space-y-6"> {/* Contenedor principal con espaciado vertical */}
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between"> {/* Cabecera adaptable con búsqueda */}
        <div> {/* Bloque con títulos y descripción */}
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-rocoto">Administración del menú</p> {/* Etiqueta superior de la sección */}
          <h2 className="mt-1 font-display text-3xl sm:text-4xl">Productos y menú</h2> {/* Muestra el título principal */}
          <p className="mt-1 text-sm text-ash">Organiza platos, precios, fotografías y categorías.</p> {/* Explica las acciones disponibles */}
        </div> {/* Cierra el bloque de títulos */}
        <label className="relative block w-full lg:max-w-sm"> {/* Contenedor del buscador con icono */}
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-ash/70" /> {/* Dibuja la lupa dentro del campo */}
          <input // Inicia el campo de búsqueda //
            aria-label="Buscar productos" // Etiqueta accesible del buscador //
            placeholder="Buscar por nombre o categoría..." // Muestra una pista cuando el campo está vacío //
            value={q} // Vincula el campo con el estado de búsqueda //
            onChange={(e) => setQ(e.target.value)} // Actualiza la búsqueda mientras se escribe //
            className="w-full rounded-xl border border-stone/70 bg-white py-3 pl-10 pr-4 text-sm shadow-sm outline-none transition focus:border-rocoto focus:ring-2 focus:ring-rocoto/10" /* Aplica estilo al campo de búsqueda */
          /> {/* Cierra el campo de búsqueda */}
        </label> {/* Cierra el contenedor del buscador */}
      </header> {/* Cierra la cabecera */}

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Resumen del menú"> {/* Tarjetas con el resumen del catálogo */}
        <article className="flex items-center gap-3 rounded-2xl border border-stone/50 bg-white/80 p-4 shadow-sm"> {/* Tarjeta de total de productos */}
          <span className="grid size-11 place-items-center rounded-xl bg-volcan text-sillar"><Package size={20} /></span> {/* Icono de paquete representando productos */}
          <div><p className="text-xs text-ash">Productos encontrados</p><p className="text-xl font-bold">{products.length}</p></div> {/* Muestra la etiqueta y la cantidad total */}
        </article> {/* Cierra la tarjeta de total */}
        <article className="flex items-center gap-3 rounded-2xl border border-stone/50 bg-white/80 p-4 shadow-sm"> {/* Tarjeta de productos disponibles */}
          <span className="grid size-11 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><span className="size-2.5 rounded-full bg-emerald-600" /></span> {/* Punto verde que indica disponibilidad */}
          <div><p className="text-xs text-ash">Disponibles</p><p className="text-xl font-bold">{availableCount}</p></div> {/* Muestra la etiqueta y la cantidad disponible */}
        </article> {/* Cierra la tarjeta de disponibles */}
        <article className="flex items-center gap-3 rounded-2xl border border-stone/50 bg-white/80 p-4 shadow-sm"> {/* Tarjeta de productos destacados */}
          <span className="grid size-11 place-items-center rounded-xl bg-amber-100 text-amber-800"><Star size={19} /></span> {/* Icono de estrella representando destacados */}
          <div><p className="text-xs text-ash">Destacados</p><p className="text-xl font-bold">{featuredCount}</p></div> {/* Muestra la etiqueta y la cantidad destacada */}
        </article> {/* Cierra la tarjeta de destacados */}
      </section> {/* Cierra el resumen del menú */}

      {/* Muestra el error solo cuando existe un mensaje de fallo */}
      {error && (
        <p className="rounded-xl border border-rocoto/20 bg-rocoto/5 px-4 py-3 text-sm text-rocoto" role="alert"> {/* Párrafo de error con estilo de alerta */}
          {error} {/* Muestra el mensaje de error */}
        </p> // Cierra el párrafo de error //
      )} {/* Cierra el bloque condicional del error */}

      <section className="grid items-start gap-5 xl:grid-cols-[350px_minmax(0,1fr)]"> {/* Sección con formulario y catálogo */}
        <aside className="space-y-4 xl:sticky xl:top-5"> {/* Columna lateral con los formularios */}
          <form onSubmit={save} className="overflow-hidden rounded-2xl border border-stone/60 bg-white shadow-sm"> {/* Formulario de alta y edición */}
            <div className="border-b border-stone/50 bg-white/70 px-5 py-4"> {/* Cabecera del formulario */}
              <p className="text-xs font-bold uppercase tracking-wider text-rocoto">{editId ? 'Edición' : 'Catálogo'}</p> {/* Indica si se edita o se agrega */}
              <h3 className="mt-1 font-display text-2xl">{editId ? 'Editar producto' : 'Nuevo producto'}</h3> {/* Ajusta el título según el modo */}
              <p className="mt-1 text-xs text-ash"> {/* Explica la acción del formulario */}
                {editId ? 'Actualiza la información del producto.' : 'Completa los datos para agregarlo al menú.'} {/* Muestra la instrucción correspondiente */}
              </p> {/* Cierra el párrafo de instrucción */}
            </div> {/* Cierra la cabecera del formulario */}

            <div className="grid gap-3 p-5"> {/* Rejilla de campos del producto */}
              <label className="text-xs font-semibold text-ash"> {/* Etiqueta del nombre del producto */}
                Nombre del producto {/* Texto visible de la etiqueta */}
                <input // Inicia el campo de nombre //
                  required // Marca el campo como obligatorio //
                  placeholder="Ej. Rocoto relleno" // Muestra un ejemplo de nombre //
                  value={form.nombre} // Vincula el campo con el estado del formulario //
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })} // Actualiza el nombre al escribir //
                  className={fieldClass} /* Aplica la clase de estilo compartida */
                /> {/* Cierra el campo de nombre */}
              </label> {/* Cierra la etiqueta del nombre */}
              <label className="text-xs font-semibold text-ash"> {/* Etiqueta de la descripción */}
                Descripción {/* Texto visible de la etiqueta */}
                <textarea // Inicia el área de texto de la descripción //
                  placeholder="Ingredientes o detalles del plato" // Muestra una pista de contenido //
                  value={form.descripcion} // Vincula el área con el estado del formulario //
                  onChange={(e) => setForm({ ...form, descripcion: e.target.value })} // Actualiza la descripción al escribir //
                  className={`${fieldClass} resize-y`} /* Añade redimensionamiento vertical a la clase compartida */
                  rows={3} // Define tres filas visibles iniciales //
                /> {/* Cierra el área de descripción */}
              </label> {/* Cierra la etiqueta de la descripción */}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2"> {/* Rejilla de precio y categoría */}
                <label className="text-xs font-semibold text-ash"> {/* Etiqueta del precio */}
                  Precio (S/) {/* Texto visible con la moneda */}
                  <input // Inicia el campo de precio //
                    required // Marca el campo como obligatorio //
                    type="number" // Acepta solo valores numéricos //
                    step="0.01" // Permite centavos //
                    placeholder="0.00" // Muestra un ejemplo de precio //
                    value={form.precio} // Vincula el campo con el estado del formulario //
                    onChange={(e) => setForm({ ...form, precio: e.target.value })} // Actualiza el precio al escribir //
                    className={fieldClass} /* Aplica la clase de estilo compartida */
                  /> {/* Cierra el campo de precio */}
                </label> {/* Cierra la etiqueta del precio */}
                <label className="text-xs font-semibold text-ash"> {/* Etiqueta de la categoría */}
                  Categoría {/* Texto visible de la etiqueta */}
                  <select // Inicia el selector de categoría //
                    value={form.category_id} // Vincula el selector con el estado del formulario //
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })} // Actualiza la categoría al elegir //
                    className={fieldClass} /* Aplica la clase de estilo compartida */
                  > {/* Cierra la etiqueta de apertura del selector */}
                    <option value="">Sin categoría</option> {/* Opción para dejar el producto sin categoría */}
                    {/* Recorre las categorías disponibles para crear una opción por cada una */}
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.nombre}</option> // Muestra el nombre de cada categoría //
                    ))} {/* Cierra el mapa de categorías */}
                  </select> {/* Cierra el selector de categoría */}
                </label> {/* Cierra la etiqueta de la categoría */}
              </div> {/* Cierra la rejilla de precio y categoría */}

              <label className="text-xs font-semibold text-ash"> {/* Etiqueta de la fotografía */}
                Fotografía {/* Texto visible de la etiqueta */}
                <span className="mt-1 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-stone px-3 py-3 transition hover:border-rocoto/60 hover:bg-rocoto/5"> {/* Área clicable para elegir imagen */}
                  <ImagePlus size={19} className="shrink-0 text-rocoto" /> {/* Icono que representa la carga de imagen */}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink"> {/* Contenedor del nombre del archivo */}
                    {imagen?.name || 'Seleccionar imagen'} {/* Muestra el archivo elegido o un texto de ayuda */}
                  </span> {/* Cierra el contenedor del nombre de archivo */}
                  <input // Inicia el campo de archivo de imagen //
                    type="file" // Permite seleccionar un archivo //
                    accept="image/*" // Restringe la selección a imágenes //
                    aria-label="Seleccionar fotografía del producto" // Etiqueta accesible del campo //
                    onChange={(e) => setImagen(e.target.files?.[0] || null)} // Guarda el primer archivo seleccionado //
                    className="sr-only" /* Oculta visualmente el campo de archivo */
                  /> {/* Cierra el campo de archivo */}
                </span> {/* Cierra el área clicable de imagen */}
              </label> {/* Cierra la etiqueta de la fotografía */}

              <div className="grid gap-2 rounded-xl bg-sillar/70 p-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2"> {/* Rejilla de opciones booleanas */}
                <label className="flex cursor-pointer items-center gap-2 text-sm"> {/* Etiqueta de disponibilidad */}
                  <input // Inicia la casilla de disponibilidad //
                    type="checkbox" // Define el control como casilla //
                    checked={form.disponible} // Vincula la casilla con el estado //
                    onChange={(e) => setForm({ ...form, disponible: e.target.checked })} // Actualiza la disponibilidad al marcar //
                    className="size-4 accent-rocoto" /* Aplica estilo a la casilla */
                  /> {/* Cierra la casilla de disponibilidad */}
                  Disponible {/* Texto visible de la opción */}
                </label> {/* Cierra la etiqueta de disponibilidad */}
                <label className="flex cursor-pointer items-center gap-2 text-sm"> {/* Etiqueta de destacado */}
                  <input // Inicia la casilla de destacado //
                    type="checkbox" // Define el control como casilla //
                    checked={form.destacado} // Vincula la casilla con el estado //
                    onChange={(e) => setForm({ ...form, destacado: e.target.checked })} // Actualiza el destacado al marcar //
                    className="size-4 accent-rocoto" /* Aplica estilo a la casilla */
                  /> {/* Cierra la casilla de destacado */}
                  Marcar como destacado {/* Texto visible de la opción */}
                </label> {/* Cierra la etiqueta de destacado */}
              </div> {/* Cierra la rejilla de opciones */}

              <div className="flex gap-2 pt-1"> {/* Contenedor de los botones del formulario */}
                <button type="submit" className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rocoto px-4 py-2.5 text-sm font-bold text-white transition hover:bg-rocoto-dark"> {/* Botón principal de guardado */}
                  {editId ? <Pencil size={16} /> : <Plus size={17} />} {/* Muestra lápiz al editar o suma al crear */}
                  {editId ? 'Guardar cambios' : 'Agregar producto'} {/* Ajusta el texto del botón según el modo */}
                </button> {/* Cierra el botón principal */}
                {/* Muestra el botón de cancelar solo durante una edición */}
                {editId && (
                  <button type="button" onClick={resetForm} className="inline-flex items-center gap-1 rounded-xl border border-stone px-3 py-2.5 text-sm font-semibold text-ash transition hover:bg-sillar"> {/* Botón que descarta la edición */}
                    <X size={16} /> Cancelar {/* Icono de cierre y texto del botón */}
                  </button> // Cierra el botón de cancelar //
                )} {/* Cierra el bloque condicional de cancelar */}
              </div> {/* Cierra el contenedor de botones */}
            </div> {/* Cierra la rejilla de campos */}
          </form> {/* Cierra el formulario de producto */}

          <form onSubmit={addCategory} className="rounded-2xl border border-stone/60 bg-white p-5 shadow-sm"> {/* Formulario de nueva categoría */}
            <div className="flex items-center gap-2"> {/* Cabecera del formulario de categoría */}
              <span className="grid size-9 place-items-center rounded-lg bg-gold/20 text-volcan"><Sparkles size={17} /></span> {/* Icono decorativo de la categoría */}
              <div><h3 className="font-semibold">Nueva categoría</h3><p className="text-xs text-ash">Organiza mejor tu carta</p></div> {/* Título y descripción de la categoría */}
            </div> {/* Cierra la cabecera del formulario de categoría */}
            <div className="mt-3 flex gap-2"> {/* Fila con campo y botón de categoría */}
              <input // Inicia el campo de nombre de categoría //
                aria-label="Nombre de la nueva categoría" // Etiqueta accesible del campo //
                placeholder="Ej. Entradas" // Muestra un ejemplo de categoría //
                value={catName} // Vincula el campo con el estado catName //
                onChange={(e) => setCatName(e.target.value)} // Actualiza el nombre al escribir //
                className="min-w-0 flex-1 rounded-xl border border-stone/70 px-3 py-2.5 text-sm outline-none transition focus:border-rocoto focus:ring-2 focus:ring-rocoto/10" /* Aplica estilo al campo de categoría */
                required // Marca el campo como obligatorio //
              /> {/* Cierra el campo de nombre de categoría */}
              <button type="submit" aria-label="Crear categoría" className="grid size-11 shrink-0 place-items-center rounded-xl bg-volcan text-sillar transition hover:bg-ink"> {/* Botón que envía la nueva categoría */}
                <Plus size={19} /> {/* Icono de suma del botón */}
              </button> {/* Cierra el botón de crear categoría */}
            </div> {/* Cierra la fila de categoría */}
          </form> {/* Cierra el formulario de categoría */}
        </aside> {/* Cierra la columna lateral */}

        <div> {/* Columna principal con el catálogo */}
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2"> {/* Cabecera del catálogo */}
            <div> {/* Bloque con título y mensaje de búsqueda */}
              <h3 className="font-display text-2xl">Tu catálogo</h3> {/* Muestra el título del catálogo */}
              <p className="text-sm text-ash">{q ? `Resultados para “${q}”` : 'Productos disponibles en el menú'}</p> {/* Indica si hay filtro aplicado */}
            </div> {/* Cierra el bloque de título */}
            <span className="rounded-full border border-stone/60 bg-white/80 px-3 py-1 text-xs font-semibold text-ash"> {/* Etiqueta con el total de productos */}
              {products.length} {products.length === 1 ? 'producto' : 'productos'} {/* Muestra la cantidad con singular o plural */}
            </span> {/* Cierra la etiqueta de total */}
          </div> {/* Cierra la cabecera del catálogo */}

          {/* Evalúa si el catálogo está vacío o si debe mostrar las tarjetas */}
          {products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone bg-white/60 px-6 py-14 text-center"> {/* Estado vacío del catálogo */}
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-sillar text-ash"><Package size={25} /></span> {/* Icono de paquete del estado vacío */}
              <h4 className="mt-4 font-display text-xl">{q ? 'No encontramos productos' : 'Tu menú está vacío'}</h4> {/* Ajusta el título según haya búsqueda */}
              <p className="mt-1 text-sm text-ash"> {/* Explica qué hacer ante el estado vacío */}
                {q ? 'Prueba con otro término de búsqueda.' : 'Agrega tu primer producto desde el formulario.'} {/* Da una instrucción según el caso */}
              </p> {/* Cierra el párrafo del estado vacío */}
            </div> // Cierra el estado vacío //
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3"> {/* Cuadrícula de tarjetas de productos */}
              {/* Recorre cada producto para mostrar su ficha */}
              {products.map((p) => (
                <article key={p.id} className="group overflow-hidden rounded-2xl border border-stone/60 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg"> {/* Tarjeta individual del producto */}
                  <div className="relative h-44 overflow-hidden bg-sillar"> {/* Contenedor de la fotografía del producto */}
                    {/* Muestra la foto del producto o un marcador cuando no tenga */}
                    {p.imagen_url ? (
                      <img src={p.imagen_url} alt={p.nombre} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" /> // Muestra la imagen del producto //
                    ) : (
                      <div className="grid h-full place-items-center text-ash/60"> {/* Marcador para productos sin foto */}
                        <div className="text-center"><ImagePlus size={27} className="mx-auto" /><span className="mt-2 block text-xs">Sin fotografía</span></div> {/* Icono y texto de sin fotografía */}
                      </div> // Cierra el marcador de sin foto //
                    )} {/* Cierra el condicional de la fotografía */}
                    <div className="absolute left-3 top-3 flex flex-wrap gap-2"> {/* Insignias superpuestas sobre la foto */}
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm ${p.disponible ? 'bg-emerald-50 text-emerald-800' : 'bg-stone text-ash'}`}> {/* Insignia de disponibilidad */}
                        {p.disponible ? 'Disponible' : 'No disponible'} {/* Muestra el texto según disponibilidad */}
                      </span> {/* Cierra la insignia de disponibilidad */}
                      {/* Muestra la insignia de destacado solo cuando corresponda */}
                      {p.destacado && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 shadow-sm"> {/* Insignia de destacado */}
                          <Star size={12} fill="currentColor" /> Destacado {/* Estrella y texto de destacado */}
                        </span> // Cierra la insignia de destacado //
                      )} {/* Cierra el bloque condicional de destacado */}
                    </div> {/* Cierra el contenedor de insignias */}
                  </div> {/* Cierra el contenedor de la fotografía */}
                  <div className="p-4"> {/* Bloque de información del producto */}
                    <p className="text-[11px] font-bold uppercase tracking-wider text-rocoto">{p.categoria || 'Sin categoría'}</p> {/* Muestra la categoría o un texto genérico */}
                    <div className="mt-1 flex items-start justify-between gap-2"> {/* Fila con nombre y precio */}
                      <h4 className="font-display text-xl font-semibold leading-tight">{p.nombre}</h4> {/* Muestra el nombre del producto */}
                      <p className="shrink-0 font-display text-xl font-bold text-rocoto">{money(p.precio)}</p> {/* Muestra el precio formateado */}
                    </div> {/* Cierra la fila de nombre y precio */}
                    <p className="mt-2 min-h-10 line-clamp-2 text-sm leading-relaxed text-ash"> {/* Párrafo de descripción recortada */}
                      {p.descripcion || 'Sin descripción'} {/* Muestra la descripción o un texto genérico */}
                    </p> {/* Cierra el párrafo de descripción */}
                    <div className="mt-4 flex gap-2 border-t border-stone/50 pt-3"> {/* Contenedor de botones de acción */}
                      <button type="button" onClick={() => startEdit(p)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone px-3 py-2 text-sm font-semibold transition hover:bg-sillar"> {/* Botón que abre la edición del producto */}
                        <Pencil size={15} /> Editar {/* Icono de lápiz y texto del botón */}
                      </button> {/* Cierra el botón de editar */}
                      <button
                        type="button" // Evita que el botón envíe un formulario //
                        onClick={() => remove(p.id)} // Elimina el producto actual //
                        aria-label={`Eliminar ${p.nombre}`} /* Etiqueta accesible con el nombre del producto */
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rocoto/20 px-3 py-2 text-sm font-semibold text-rocoto transition hover:bg-rocoto/5" /* Aplica estilo al botón de eliminar */
                      > {/* Cierra la etiqueta de apertura del botón de eliminar */}
                        <Trash2 size={15} /> Eliminar {/* Icono de papelera y texto del botón */}
                      </button> {/* Cierra el botón de eliminar */}
                    </div> {/* Cierra el contenedor de botones */}
                  </div> {/* Cierra el bloque de información */}
                </article> // Cierra la tarjeta del producto //
              ))} {/* Cierra el mapa de productos */}
            </div> // Cierra la cuadrícula de productos //
          )} {/* Cierra el condicional de catálogo vacío */}
        </div> {/* Cierra la columna del catálogo */}
      </section> {/* Cierra la sección de formulario y catálogo */}
    </div> // Cierra el contenedor principal //
  ); // Cierra el retorno del componente //
} // Cierra el componente Products //
