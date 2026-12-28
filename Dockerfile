FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src/ ./src/
COPY scripts/ ./scripts/

FROM base AS dev
EXPOSE 3000
CMD ["npm", "run", "dev"]

FROM base AS test
RUN npm test

FROM test AS builder
RUN npm run package

FROM scratch AS export
COPY --from=builder /app/dist/ /
