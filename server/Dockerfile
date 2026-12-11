FROM node:24-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src

ENV PORT=8787 \
    HOST=0.0.0.0 \
    ACROSCANNER_DB=/data/acroscanner.sqlite

EXPOSE 8787
VOLUME ["/data"]

CMD ["node", "src/index.mjs"]
