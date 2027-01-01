# Development: all dependencies, and nodemon to restart on changes.
FROM node:24-alpine AS development
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
CMD ["npm", "run", "dev"]

# Only the packages the app needs to run.
FROM node:24-alpine AS prod-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Production: Node.js and the app, with no npm and no shell.
FROM gcr.io/distroless/nodejs24-debian13:nonroot AS production
WORKDIR /app
COPY --from=prod-dependencies /app/node_modules ./node_modules
COPY src ./src
EXPOSE 3000
# The image's entrypoint is already node, so CMD is only the file to run.
CMD ["src/index.js"]
