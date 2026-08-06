# Build context: longevidad/fhir-lab/
FROM node:20-alpine AS builder
WORKDIR /build
COPY backend/package*.json ./
RUN npm ci
COPY backend/ .

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /build/src ./src
COPY frontend/ /frontend
EXPOSE 3010
CMD ["node", "src/index.js"]
