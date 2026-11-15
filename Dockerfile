FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json prisma7.config.ts ./
COPY prisma ./prisma
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci

COPY . .

ENV NEXT_PUBLIC_DEMO_MODE=true
ENV ENABLE_DEMO_MODE=true
ENV API_INTERNAL_URL=http://127.0.0.1:3001/api/v1

RUN npx prisma generate \
  && npm run build --workspace=@farmer-marketplace/api \
  && npm run build --workspace=@farmer-marketplace/web

EXPOSE 3000

CMD ["node", "scripts/start-prod-all.mjs"]
