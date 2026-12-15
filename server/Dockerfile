# The TendNest API. Node runs the TypeScript files directly, so there is no build step.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY scripts ./scripts
COPY migrations ./migrations
USER node
EXPOSE 4000
CMD ["node", "src/main.ts"]
