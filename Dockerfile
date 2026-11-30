# ---- 1. Build the React frontend ----
FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- 2. Production server (Express serves API + built frontend) ----
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY backend/package.json backend/package-lock.json ./backend/
RUN cd backend && npm ci --omit=dev
COPY backend ./backend
# Shared pricing/charges code used by the server, and "type": "module" for it
COPY package.json ./
COPY src/lib ./src/lib
COPY --from=web /app/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "backend/server.js"]
