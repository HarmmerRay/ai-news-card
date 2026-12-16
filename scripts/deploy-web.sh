#!/usr/bin/env bash
# 只发布 goyuyi.com 的壁纸静态站和 Nginx 片段，站点路由由 go-management 维护。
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
config=/etc/nginx/sites-available/goyuyi.conf
snippet=/etc/nginx/snippets/quote-wallpaper.conf
exec 9>/run/lock/quote-wallpaper.lock
flock 9
trap 'rm -rf "$stage"' EXIT
if ! awk -v path="$snippet;" '$1 == "include" && $2 == path { found=1 } END { exit !found }' "$config"; then
  echo "请先在 $config 中引入 $snippet" >&2
  exit 1
fi
mkdir -p "$root/assets" "$root/releases/$version"
if [[ ! -d $root/assets/$version ]]; then
  chmod -R a+rX "$stage/assets/$version"
  mv "$stage/assets/$version" "$root/assets/"
fi
install -m 644 "$stage/index.html" "$root/releases/$version/index.html"
previous=$(readlink "$root/current" || true)
changed=false
if ! cmp -s "$stage/quote-wallpaper.conf" "$snippet"; then
  changed=true
  backup=$(mktemp -d /root/quote-wallpaper-nginx.XXXXXXXX)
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
    if [[ -f $backup/quote-wallpaper.conf ]]; then cp -p "$backup/quote-wallpaper.conf" "$snippet"; else rm -f "$snippet"; fi
    nginx -t && systemctl reload nginx
  fi
  exit 1
}
trap rollback ERR
if $changed; then
  install -m 644 "$stage/quote-wallpaper.conf" "$snippet"
  nginx -t
fi
ln -s "releases/$version" "$stage/current"
mv -Tf "$stage/current" "$root/current"
if $changed; then systemctl reload nginx; fi
url=http://127.0.0.1:8813/quote-wallpaper
for n in 1 2 3 4 5; do
  if curl -fs --max-time 10 -H 'Host: goyuyi.com' "$url/" | cmp -s - "$stage/index.html"; then break; fi
  sleep 1
done
curl -fsS --max-time 10 -H 'Host: goyuyi.com' "$url/" | cmp -s - "$stage/index.html"
curl -fsS --max-time 10 -H 'Host: goyuyi.com' "$url/assets/$version/app.js" | cmp -s - "$root/assets/$version/app.js"
status=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' -H 'Host: sub.hugme.space' http://127.0.0.1:80/quote-wallpaper/)
if [[ $status != 404 ]]; then
  echo "sub.hugme.space/quote-wallpaper/ 应返回 404，实际为 $status" >&2
  rollback
fi
trap - ERR
echo "已发布 $version"
REMOTE
