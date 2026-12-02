# PIXEL ARCADE — imagen de producción
# Node 24 es obligatorio: el servidor usa `node:sqlite` (módulo integrado).
FROM node:24-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

# tzdata: la app guarda fechas con `localtime` (TZ del contenedor).
RUN apt-get update \
 && apt-get install -y --no-install-recommends tzdata \
 && rm -rf /var/lib/apt/lists/*

# Dependencias primero para aprovechar la caché de capas.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Código, modelos MediaPipe locales y assets.
COPY . .

# La base SQLite vive acá; en Docker Compose se monta un volumen/bind.
RUN mkdir -p /app/data

EXPOSE 3000
CMD ["node", "server.js"]
