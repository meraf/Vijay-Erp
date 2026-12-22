FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
ENV GATEWAY_HOST=0.0.0.0 GATEWAY_DATA_DIR=/data
VOLUME /data
EXPOSE 4100
CMD ["npm","start"]
