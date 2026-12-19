FROM node:24-alpine AS builder

WORKDIR /app

RUN apk upgrade --no-cache && apk add --no-cache openssl

COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine AS prod-deps

WORKDIR /app

RUN apk upgrade --no-cache && apk add --no-cache openssl

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY prisma ./prisma
RUN npx prisma generate

FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Patch OS packages, install openssl for Prisma, and remove global package managers not needed at runtime
RUN apk upgrade --no-cache && apk add --no-cache openssl \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*

COPY --from=prod-deps /app/package.json ./package.json
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/prisma ./prisma
COPY --from=builder /app/dist ./dist

RUN chown -R node:node /app && chmod -R a+rX /app

USER node

CMD ["node", "dist/main.js"]
