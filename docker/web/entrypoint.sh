#!/bin/sh
set -eu

token_file=/run/api-token/api-token.secret
factory_token_file=/run/factory-token/factory-token.secret
waited=0
until [ -s "$token_file" ] && [ -s "$factory_token_file" ]; do
  if [ "$waited" -ge 600 ]; then
    echo "web: an API service did not create its token file; check 'docker compose logs api factory'" >&2
    exit 1
  fi
  if [ $((waited % 15)) -eq 0 ]; then
    echo "web: waiting for the API to start"
  fi
  sleep 1
  waited=$((waited + 1))
done

token=$(tr -d '\r\n' < "$token_file")
factory_token=$(tr -d '\r\n' < "$factory_token_file")
case "$token" in
  '' | *[!A-Za-z0-9_-]*)
    echo "web: the API token file is malformed" >&2
    exit 1
    ;;
esac
case "$factory_token" in
  '' | *[!A-Za-z0-9_-]*)
    echo "web: the factory token file is malformed" >&2
    exit 1
    ;;
esac

umask 077
sed -e "s|__API_TOKEN__|$token|" -e "s|__FACTORY_TOKEN__|$factory_token|" /etc/caa/nginx.conf.template > /tmp/nginx.conf
exec nginx -c /tmp/nginx.conf -g 'daemon off;'
