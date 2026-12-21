#!/bin/sh
set -eu

case "${EDGE_TLS_MODE:-default}" in
  default)
    CONFIG="/etc/caddy/Caddyfile"
    ;;
  acme)
    CONFIG="/etc/caddy/Caddyfile.acme"
    ;;
  internal)
    CONFIG="/etc/caddy/Caddyfile.internal"
    ;;
  provided)
    CONFIG="/etc/caddy/Caddyfile.provided"
    ;;
  proxy)
    CONFIG="/etc/caddy/Caddyfile.proxy"
    ;;
  *)
    echo "Unsupported EDGE_TLS_MODE: ${EDGE_TLS_MODE}. Use default, acme, internal, provided or proxy." >&2
    exit 1
    ;;
esac

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

exec caddy run --config "$CONFIG" --adapter caddyfile
