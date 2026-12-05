FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
# A rede do servidor de build cai as vezes (ECONNRESET no npm/Prisma): mais tentativas por download,
# cache entre builds (baixa menos) e ate 3 rodadas do npm ci antes de desistir.
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=cache,target=/root/.cache \
    npm config set fetch-retries 5 && \
    npm config set fetch-retry-mintimeout 20000 && \
    npm config set fetch-retry-maxtimeout 120000 && \
    for i in 1 2 3; do \
      npm ci && break; \
      [ "$i" = 3 ] && exit 1; \
      echo "npm ci falhou (tentativa $i), tentando de novo em 15s..."; sleep 15; \
    done

COPY . .
RUN npx prisma generate
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8347

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/scripts ./scripts

EXPOSE 8347

# Coolify usa este healthcheck para decidir se o deploy subiu. start-period cobre o "migrate deploy" no boot.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1

# Banco vazio: o migrate deploy cria toda a estrutura no primeiro boot (e aplica as novas nos seguintes).
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main"]
