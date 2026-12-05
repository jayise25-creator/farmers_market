FROM node:24-slim

WORKDIR /app

COPY package.json package-lock.json prisma7.config.ts ./
COPY prisma ./prisma
COPY packages ./packages
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/buyer-web/package.json ./apps/buyer-web/package.json
COPY apps/admin-web/package.json ./apps/admin-web/package.json

RUN npm ci

COPY . .

ENV NEXT_PUBLIC_DEMO_MODE=true
ENV ENABLE_DEMO_MODE=true
ENV API_INTERNAL_URL=http://127.0.0.1:3001/api/v1
ENV BUYER_INTERNAL_URL=http://127.0.0.1:3002
ENV ADMIN_INTERNAL_URL=http://127.0.0.1:3003
ENV DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder

RUN npx prisma generate \
  && npm run build --workspace=@farmer-marketplace/api \
  && npm run build --workspace=@farmer-marketplace/web \
  && NEXT_PUBLIC_BASE_PATH=/buyer-site npm run build --workspace=@farmer-marketplace/buyer-web \
  && NEXT_PUBLIC_BASE_PATH=/admin-site npm run build --workspace=@farmer-marketplace/admin-web

EXPOSE 3000

CMD ["node", "scripts/start-prod-all.mjs"]
