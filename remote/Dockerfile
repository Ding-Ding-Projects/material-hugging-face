# The hosted page of Material Hugging Face. The desktop app builds this on the computer that hosts it.
# There is nothing to install in here: a small server without packages, and the finished page.
FROM node:24-alpine
WORKDIR /app
COPY server ./server
COPY shared ./shared
COPY web ./web
RUN mkdir -p /data /run/desk && chown -R node:node /data /run/desk && rm -rf /usr/local/lib/node_modules /opt/yarn* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/yarn* /usr/local/bin/corepack
USER node
ENV NODE_ENV=production
VOLUME /data
EXPOSE 8080 8443
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server/main.mjs"]
