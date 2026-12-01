// Genera un código legible para cada pedido //
// Formato ejemplo: SA-261126-457 //
// Define la función que compone el código del pedido //
function generateOrderCode() {
  const now = new Date(); // Toma la fecha y hora actuales //
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, ''); // AAMMDD //
  const rand = Math.floor(Math.random() * 900 + 100); // 3 dígitos aleatorios //
  return `SA-${stamp}-${rand}`; // SA = Sabor Arequipeño //
} // Cierra generateOrderCode //

module.exports = { generateOrderCode }; // Exporta la función para usarla en los pedidos //
