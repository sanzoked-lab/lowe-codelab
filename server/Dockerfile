FROM node:24-alpine AS web

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine

RUN apk add --no-cache python3 gcc g++ musl-dev
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4310 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/server/data \
    STATIC_DIR=/app/out \
    PYTHON_BIN=python3 \
    SERVE_STATIC=true

COPY server ./server
COPY --from=web /app/out ./out
RUN mkdir -p /app/server/data && chown -R node:node /app

USER node
EXPOSE 4310
CMD ["node", "server/server.mjs"]
