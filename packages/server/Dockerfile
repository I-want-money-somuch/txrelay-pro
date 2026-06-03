FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY packages/core/package.json ./packages/core/
COPY packages/server/package.json ./packages/server/
RUN npm install
COPY . .
RUN npm run build -w packages/server

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/packages/server/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY packages/server/.env.example ./.env
EXPOSE 3000
CMD ["node", "dist/index.js"]
