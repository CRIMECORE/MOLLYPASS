FROM node:22-alpine
WORKDIR /usr/src/app
ENV NODE_ENV=production
ENV DATA_DIR=/app/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js db.js miniapp-run.js ./
COPY miniapp/ ./miniapp/
EXPOSE 3000
CMD ["node", "server.js"]
