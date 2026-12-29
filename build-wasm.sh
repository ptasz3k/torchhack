#!/usr/bin/env bash
# Kompiluje silnik do WebAssembly w Dockerze i składa samodzielną stronę w dist/.
set -euo pipefail
cd "$(dirname "$0")"
docker build --build-arg REVISION="$(git describe --always --dirty --exclude "*" 2>/dev/null || echo dev)" --target site --output type=local,dest=dist .
echo "Gotowe: dist/ ($(du -sh dist | cut -f1)). Wystarczy dowolny serwer plików statycznych."
