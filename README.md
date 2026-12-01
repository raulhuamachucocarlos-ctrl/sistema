# Menu4D · Picantería Sabor Arequipeño

Sistema administrativo  
**Eslogan:** Tradición, sabor y cultura arequipeña

## Stack

- **Frontend:** React, Vite, JavaScript, Tailwind CSS, React Router, Recharts, Lucide React, Socket.IO client
- **Backend:** Node.js, Express, JWT, Socket.IO, Multer
- **Base de datos:** PostgreSQL

## Módulos

- Panel principal (ventas y pedidos)
- Cocina, Mozo, Caja
- Productos y menú
- Reseñas y reportes
- Usuarios / roles
- Mesas y notificaciones en tiempo real
- Cierre de caja

## Roles

| Rol | Acceso principal |
|-----|------------------|
| Administrador | Todo el sistema |
| Cocina | Pedidos pagados / estados |
| Mozo | Pedidos, entregas, mesas |
| Cajero | Pagos, reportes, cierre |
| Gestor de menú | Productos y reseñas |

## Arranque

### 1. PostgreSQL

1. Copia `backend/.env.example` a `backend/.env` (si aún no existe).
2. En `DATABASE_URL`, pon la contraseña real del usuario `postgres` de tu instalación local.

```
DATABASE_URL=postgresql://postgres:TU_PASSWORD@localhost:5432/menu4d
```

Luego crea tablas y datos demo:

```bash
cd backend
npm run db:init
npm run db:seed
```

### Actualizar una instalación existente

Para una base ya utilizada, no ejecutes `db:init` ni `db:seed` como parte de una actualización. Revisa primero el archivo de migración, realiza un respaldo y confirma que `DATABASE_URL` apunta a la base existente. La migración de pedidos web se aplica explícitamente con:

```bash
cd backend
npm run db:migrate -- --apply --confirm-database=menu4d
```

Sustituye `menu4d` por el nombre exacto de la base indicada en `DATABASE_URL`. El comando comprueba también el nombre devuelto por PostgreSQL. Sin `--apply` y sin esa confirmación exacta no ejecuta SQL. `db:migrate` no crea la base ni reinicializa tablas; registra y aplica cada migración pendiente dentro de una transacción. No ejecutes el comando hasta haber revisado y autorizado el SQL correspondiente.

El backend de pedidos web también requiere `STOREFRONT_IDEMPOTENCY_ENCRYPTION_KEY`: configura una clave aleatoria de 32 bytes codificada en base64 en el entorno del backend y consérvala estable para permitir reintentos del mismo envío. No la pongas en el frontend ni la compartas.

### 2. Backend

```bash
cd backend
npm install
npm run db:init
npm run db:seed
npm run dev
```

API en `http://localhost:4000`

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

App en `http://localhost:5173`

## Usuarios demo (clave: `admin123`)

- `admin@saborarequipeno.pe` — Administrador
- `cocina@saborarequipeno.pe` — Cocina
- `mozo@saborarequipeno.pe` — Mozo
- `caja@saborarequipeno.pe` — Cajero
- `menu@saborarequipeno.pe` — Gestor de menú

## Flujo operativo

1. **Mozo** crea pedido y lo asocia a una mesa  
2. **Caja** cobra (Yape, tarjeta, efectivo) y emite boleta/factura  
3. **Cocina** recibe el pedido pagado y marca listo  
4. **Mozo** entrega y libera la mesa  
5. **Cajero** cierra caja al final del turno  
