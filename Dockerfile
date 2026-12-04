FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
ENV PORT=8080 TRUST_PROXY=1
USER node
EXPOSE 8080
CMD ["node", "server.js"]
