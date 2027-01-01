# syntax=docker/dockerfile:1
# TorchHack: silnik w WebAssembly i nginx, który serwuje same pliki statyczne.
#   docker build -t torchhack .            obraz z nginx (port 8080)
#   ./build-wasm.sh                         same pliki strony w dist/

# --- interfejs: sprawdzenie typów i zamiana TypeScriptu na JavaScript
FROM --platform=$BUILDPLATFORM node:24-slim AS js
WORKDIR /ui
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src/ src/
RUN npx tsc

# --- kompilacja silnika; wynik nie zależy od architektury, więc zawsze na platformie budującego
FROM --platform=$BUILDPLATFORM emscripten/emsdk:7.0.5@sha256:b65cf3fb6a6737d45401458342164e1e5a1f20b5917bc4dc6c445bae6a0f10c1 AS build
# NetHack-5.0.1_Release
ARG NETHACK_COMMIT=08eef34d844507c0da7366bb3d06edfd60bedc28
RUN git init -q /build && cd /build \
 && git fetch -q --depth 1 https://github.com/NetHack/NetHack "$NETHACK_COMMIT" \
 && git checkout -q FETCH_HEAD
COPY port/winweb3d.c /build/win/shim/
COPY wasm/compile.sh port/patch-sound.sh /wasm/
RUN bash /wasm/compile.sh
COPY web/ /site/
COPY --from=js /ui/js/ /site/js/
RUN sed -i 's|^<script type="module"|<script type="module" src="js/wasm/local.js"></script>\n&|' /site/index.html \
 && grep -q wasm/local.js /site/index.html \
 && cp /build/targets/wasm/nethack.js /build/targets/wasm/nethack.wasm /site/ \
 && chmod -R a+rX,go-w /site && chmod 644 /site/nethack.wasm
# numer wersji (package.json) i commit widoczne na stronie
ARG REVISION=dev
COPY package.json /tmp/
RUN v="$(sed -n 's/.*"version": "\(.*\)".*/\1/p' /tmp/package.json)" \
 && sed -i "s|<!--version-->|v$v ($REVISION)|" /site/index.html /site/about.html \
 && grep -q "v$v ($REVISION)" /site/index.html && grep -q "v$v ($REVISION)" /site/about.html
# lista plików do gry bez internetu; wersja z ich treści, więc nowa pojawia się tylko po prawdziwej zmianie
RUN cd /site \
 && core="$(find . -type f ! -name sw.js ! -name og.jpg ! -name '*.md' ! -path './licenses/*' ! -path './models/LICENSE*' \( ! -name '*.glb' -o -name items.glb -o -name dungeon.glb -o -name moves.glb -o -name knight.glb -o -name barbarian.glb -o -name mage.glb -o -name rogue.glb -o -name rogue_hooded.glb -o -name shibainu.glb -o -name o_dragon.glb \) | sort)" \
 && more="$(find models -name '*.glb' | sort)" \
 && sum="$(cat $core $more | sha256sum | cut -c1-12)" \
 && list() { printf "'%s'," $1 | sed "s|'\./|'|g; s|'index.html'|''|"; } \
 && sed -i "s|__VERSION__|$sum|; s|/\*CORE\*/|$(list "$core")|; s|/\*MODELS\*/|$(list "$more")|" sw.js \
 && grep -q "'nethack.wasm'" sw.js && grep -q "\['models/" sw.js && ! grep -q '__VERSION__' sw.js

# --- same pliki strony (docker build --target site --output dist .)
FROM scratch AS site
COPY --from=build /site/ /

# --- wersje .gz obok plików, żeby nginx nie kompresował przy każdym żądaniu
FROM build AS packed
RUN find /site -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.wasm' -o -name '*.glb' \) -exec gzip -9 -k {} +

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 docker/stats.sh /usr/local/bin/stats
USER root
RUN mkdir /logs && chown nginx:nginx /logs
USER nginx
VOLUME /logs
COPY --from=packed /site/ /usr/share/nginx/html/
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
