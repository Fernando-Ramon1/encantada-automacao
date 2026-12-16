FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates libgomp1 && rm -rf /var/lib/apt/lists/*
RUN npm install --ignore-scripts --omit=optional node-llama-cpp@3.22.4 @node-llama-cpp/linux-x64@3.22.4
RUN curl -fL --retry 3 https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/7dabda4d13d513e3e842b20f0d435c732f172cbe/qwen2.5-3b-instruct-q4_k_m.gguf -o /app/model.gguf && echo '626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d  /app/model.gguf' | sha256sum -c -
RUN npm install -g @openai/codex@0.172.0 && mkdir -p /app/work/executor-vazio
COPY . /app/
ENV CODEX_HOME=/data/conectores PILOT_STORE=/data NODE_LLAMA_CPP_SKIP_DOWNLOAD=true
CMD ["sh","-c","chown node:node /data && exec su node -s /bin/sh -c 'node gateway.cjs'"]
