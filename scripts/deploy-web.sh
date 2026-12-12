#!/usr/bin/env bash
# 只发布壁纸静态站，首次在 us-vps 默认站点引入独立 location。
set -euo pipefail
cd "$(dirname "$0")/.."
server=${1:-us-vps}
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
assets=$(node -e 'console.log(require("./scripts/build-web").buildWeb(process.argv[1]))' "$stage")
version=${assets#assets/}
[[ $version =~ ^[0-9a-f]{16}$ ]]
cp deploy/quote-wallpaper.conf "$stage/"
remote=$(ssh -o BatchMode=yes "$server" 'mktemp -d /var/www/.quote-wallpaper.XXXXXXXX')
[[ $remote =~ ^/var/www/\.quote-wallpaper\.[a-zA-Z0-9]+$ ]]
COPYFILE_DISABLE=1 tar --format=ustar -C "$stage" -czf - index.html "$assets" quote-wallpaper.conf |
  ssh -o BatchMode=yes "$server" "tar -C '$remote' -xzf -"
ssh -o BatchMode=yes "$server" bash -se -- "$remote" "$version" <<'REMOTE'
set -euo pipefail
stage=$1
version=$2
root=/var/www/quote-wallpaper
config=/etc/nginx/sites-available/proxy-config
snippet=/etc/nginx/snippets/quote-wallpaper.conf
exec 9>/run/lock/quote-wallpaper.lock
flock 9
trap 'rm -rf "$stage"' EXIT
mkdir -p "$root/assets" "$root/releases/$version"
if [[ ! -d $root/assets/$version ]]; then
  chmod -R a+rX "$stage/assets/$version"
  mv "$stage/assets/$version" "$root/assets/"
fi
install -m 644 "$stage/index.html" "$root/releases/$version/index.html"
previous=$(readlink "$root/current" || true)
changed=false
if ! grep -Fqx "    include $snippet;" "$config" || ! cmp -s "$stage/quote-wallpaper.conf" "$snippet"; then
  changed=true
  backup=$(mktemp -d /root/quote-wallpaper-nginx.XXXXXXXX)
  cp -p "$config" "$backup/proxy-config"
  if [[ -f $snippet ]]; then cp -p "$snippet" "$backup/quote-wallpaper.conf"; fi
  echo "Nginx 配置备份 $backup"
fi
rollback() {
  trap - ERR
  if [[ -n $previous ]]; then
    ln -s "$previous" "$stage/previous"
    mv -Tf "$stage/previous" "$root/current"
  elif [[ $(readlink "$root/current" || true) == "releases/$version" ]]; then
    unlink "$root/current"
  fi
  if $changed; then
    cp -p "$backup/proxy-config" "$config"
    if [[ -f $backup/quote-wallpaper.conf ]]; then cp -p "$backup/quote-wallpaper.conf" "$snippet"; else rm -f "$snippet"; fi
    nginx -t && systemctl reload nginx
  fi
  exit 1
}
trap rollback ERR
if $changed; then
  python3 - "$config" "$snippet" <<'PY'
import sys
from pathlib import Path
path = Path(sys.argv[1])
config = path.read_text()
include = '    include ' + sys.argv[2] + ';'
if include not in config.splitlines():
    anchor = '    # ---------- dinner-wheel'
    if config.count(anchor) != 1 or '/quote-wallpaper' in config:
        sys.exit('Nginx 站点结构变更，请检查路径')
    path.write_text(config.replace(anchor, include + '\n\n' + anchor))
PY
  install -m 644 "$stage/quote-wallpaper.conf" "$snippet"
  nginx -t
fi
ln -s "releases/$version" "$stage/current"
mv -Tf "$stage/current" "$root/current"
if $changed; then systemctl reload nginx; fi
url=http://127.0.0.1/quote-wallpaper
for n in 1 2 3 4 5; do
  if curl -fs "$url/" | cmp -s - "$stage/index.html"; then break; fi
  sleep 1
done
curl -fsS "$url/" | cmp -s - "$stage/index.html"
curl -fsS "$url/assets/$version/app.js" | cmp -s - "$root/assets/$version/app.js"
trap - ERR
echo "已发布 $version"
REMOTE
