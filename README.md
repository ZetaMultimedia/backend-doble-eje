# backend-doble-eje

## Configuración y despliegue

Copiar `.env.example` a `.env` para development, a `.env.staging` para staging y a `.env.production` para production. Al copiarlo para staging o production, reemplazar los valores de development por los del ambiente correspondiente; en `.env.example` esos ejemplos están comentados. No incluir secretos reales ni dejar credenciales en los ejemplos.

Variables usadas:

- Servidor: `NODE_ENV`, `PORT`, `FRONTEND_URL`.
- Base de datos: `MONGO_URI`.
- Autenticación: `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, `COOKIE_SAMESITE`, `AUTH_RATE_LIMIT_MAX`, `CONTACT_RATE_LIMIT_MAX`.
- Administrador: `MASTER_ADMIN_EMAIL`, `MASTER_ADMIN_PASSWORD`.
- Cloudinary y comprobantes: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_RECEIPTS_FOLDER`, `CLOUDINARY_RECEIPT_MAX_BYTES`, `CLOUDINARY_RECEIPT_MIME_TYPES`.
- Email Gmail SMTP: `EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_SECURE`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD`, `EMAIL_FROM`.
- Chatbot: `GROQ_API_KEY`, `GROQ_MODEL`.

## Contrato HTTP

- Ruta canónica de pedidos: `/api/orders`. El alias heredado `/order` fue eliminado; no redirige ni conserva compatibilidad.
- Las respuestas exitosas y los errores conocidos usan JSON directamente. Los errores conocidos siguen `{ "message": string }`; las validaciones incluyen además `errors`.
- Los recursos creados se devuelven directamente como objetos JSON; no se agrega un envoltorio `{ data }`.
- Las listas paginadas usan `{ items, page, limit, total, totalPages }`. Las categorías usan el mismo formato de datos sin envoltorio adicional.
- Los comprobantes se exponen mediante `/api/orders/:id/receipt`, nunca como URL pública ni `public_id` de Cloudinary.

Ambientes:

- development: `NODE_ENV=development`, `FRONTEND_URL=http://localhost:5173`, base `doble-eje-dev`, carpeta `doble-eje/receipts/development`.
- staging: `NODE_ENV=staging`, `FRONTEND_URL=https://staging.example.com`, base `doble-eje-staging`, carpeta `doble-eje/receipts/staging`.
- production: `NODE_ENV=production`, `FRONTEND_URL=https://example.com`, base `doble-eje`, carpeta `doble-eje/receipts/production`.

Si `CLOUDINARY_RECEIPTS_FOLDER` está definida, reemplaza la carpeta calculada según `NODE_ENV`. Por defecto: `doble-eje/<environment>/payment-receipts`. Los límites por defecto son 5 MB y JPG, PNG, WEBP o PDF.

### Configuración de Gmail SMTP

Usar una cuenta Gmail dedicada para el sistema de notificaciones. Activar la
verificación en dos pasos y crear una **Contraseña de aplicación** desde la
cuenta de Google. `EMAIL_SMTP_PASSWORD` debe contener esa contraseña de
aplicación, nunca la contraseña normal de Gmail.

Configurar los valores reales únicamente en el secreto del entorno local,
staging o production. No agregarlos a `.env.example`, Git, logs ni pull
requests. Si `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD` o `EMAIL_FROM` están
vacíos, el servicio permanece deshabilitado.

Comandos: `pnpm run dev`, `pnpm run build`, `pnpm run start` y `pnpm run test`.
