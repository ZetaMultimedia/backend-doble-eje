# backend-doble-eje

## Configuración y despliegue

Copiar `.env.example` a `.env` para development, a `.env.staging` para staging y a `.env.production` para production. Al copiarlo para staging o production, reemplazar los valores de development por los del ambiente correspondiente; en `.env.example` esos ejemplos están comentados. No incluir secretos reales ni dejar credenciales en los ejemplos.

Variables usadas:

- Servidor: `NODE_ENV`, `PORT`, `FRONTEND_URL`.
- Base de datos: `MONGO_URI`.
- Autenticación: `JWT_SECRET`, `JWT_EXPIRES_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN`, `COOKIE_SAMESITE`, `AUTH_RATE_LIMIT_MAX`, `CONTACT_RATE_LIMIT_MAX`.
- Administrador: `MASTER_ADMIN_EMAIL`, `MASTER_ADMIN_PASSWORD`.
- Cloudinary y comprobantes: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_RECEIPTS_FOLDER`, `CLOUDINARY_RECEIPT_MAX_BYTES`, `CLOUDINARY_RECEIPT_MIME_TYPES`.
- Chatbot: `GROQ_API_KEY`, `GROQ_MODEL`.

Ambientes:

- development: `NODE_ENV=development`, `FRONTEND_URL=http://localhost:5173`, base `doble-eje-dev`, carpeta `doble-eje/receipts/development`.
- staging: `NODE_ENV=staging`, `FRONTEND_URL=https://staging.example.com`, base `doble-eje-staging`, carpeta `doble-eje/receipts/staging`.
- production: `NODE_ENV=production`, `FRONTEND_URL=https://example.com`, base `doble-eje`, carpeta `doble-eje/receipts/production`.

Si `CLOUDINARY_RECEIPTS_FOLDER` está definida, reemplaza la carpeta calculada según `NODE_ENV`. Los límites por defecto son 5 MB y JPG, PNG, WEBP o PDF.

Comandos: `pnpm run dev`, `pnpm run build`, `pnpm run start` y `pnpm run test`.