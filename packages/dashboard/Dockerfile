FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY packages/dashboard/package.json ./packages/dashboard/
RUN npm install
COPY . .
RUN npm run build -w packages/dashboard

FROM nginx:alpine
COPY --from=builder /app/packages/dashboard/dist /usr/share/nginx/html
COPY packages/dashboard/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
