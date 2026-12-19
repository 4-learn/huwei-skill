#!/usr/bin/env bash
# cms-server 上啟動／重啟 huwei-line 容器
set -e
B=/srv/huwei-line; sudo mkdir -p $B/state $B/secrets; sudo chown -R 1005:1006 $B/state
sudo docker rm -f huwei-line >/dev/null 2>&1 || true
sudo docker run -d --name huwei-line --restart unless-stopped --user 1005:1006 \
  -p 127.0.0.1:8021:8021 \
  -v /srv/sites/4-learn/dsh-home/skills:/skills \
  -v $B/state:/state -v $B/secrets:/secrets:ro -v $B/app:/app:ro \
  -e TZ=Asia/Taipei node:22-bookworm-slim node /app/server.mjs
sleep 2; curl -s http://127.0.0.1:8021/healthz; echo
