# Wardrobe with everything it needs: Bun, ffmpeg, HEIC photos and the Codex CLI. For amd64 and arm64.
FROM debian:trixie-slim AS codex
ARG TARGETARCH
ARG CODEX=0.180.0
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl
RUN case "$TARGETARCH" in \
      amd64) arch=x86_64  sum=2cb8bcc392ab7d5a18e767bbd7350fbd88d499ada25d6ba7baaf33dc10b70cb2 ;; \
      arm64) arch=aarch64 sum=bb96fb69894e0047233cb116a231cb14048c48245dd3a78cc4133925e5c580d8 ;; \
      *) echo "no Codex for $TARGETARCH" >&2; exit 1 ;; \
    esac \
  && curl -fsSL -o /tmp/codex.tgz "https://github.com/openai/codex/releases/download/rust-v$CODEX/codex-package-$arch-unknown-linux-musl.tar.gz" \
  && echo "$sum  /tmp/codex.tgz" | sha256sum -c - \
  && mkdir /opt/codex && tar -xzf /tmp/codex.tgz -C /opt/codex --no-same-owner && test -x /opt/codex/bin/codex

FROM debian:trixie-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates tzdata ffmpeg libheif-examples libheif-plugin-libde265 bubblewrap \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --uid 1000 --create-home wardrobe \
  && install -d -o wardrobe -g wardrobe -m 700 /data /data/codex
COPY --from=oven/bun:1.4.2-debian /usr/local/bin/bun /usr/local/bin/bun
COPY --from=codex /opt/codex /opt/codex
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY tsconfig.json LICENSE ./
COPY src src
COPY web web
COPY example example
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4600 DATA_DIR=/data/wardrobe DEMO_DIR=/data/demo CODEX_HOME=/data/codex CODEX_BIN=/opt/codex/bin/codex CLAUDE_DIR=/data/claude PATH=/opt/codex/bin:/usr/local/bin:/usr/bin:/bin
USER wardrobe
VOLUME /data
EXPOSE 4600
HEALTHCHECK --interval=30s --start-period=20s CMD ["bun", "-e", "process.exit((await fetch(`http://localhost:${process.env.PORT}/login`)).ok ? 0 : 1)"]
CMD ["bun", "src/server.ts"]
