FROM node:23-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3001
ENV DB_PATH=/app/data/goldendrop.db

VOLUME ["/app/data"]
EXPOSE 3001

CMD ["npm", "start"]
