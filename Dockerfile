FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; npm ci --omit=dev --ignore-scripts && mkdir /data && chown node:node /data
COPY index.html ./
COPY assets ./assets
COPY server ./server
RUN chmod -R a+rX /app
ENV PORT=3000 DB_PATH=/data/rooms.sqlite
USER node
EXPOSE 3000
CMD ["node","server/main.mjs"]
