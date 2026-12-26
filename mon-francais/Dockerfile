FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 espeak-ng ffmpeg && rm -rf /var/lib/apt/lists/*
COPY . .
RUN python3 scripts/build_content.py && python3 scripts/build_audio.py && mkdir -p /app/data && chown -R node:node /app/data
ENV PORT=3000 DATA_DIR=/app/data
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
