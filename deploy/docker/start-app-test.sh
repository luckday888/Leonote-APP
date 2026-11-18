#!/usr/bin/env bash
# 在隔离容器中启动 Leonote 图形测试会话；业务操作由测试者逐条执行。
set -euo pipefail

export XDG_DATA_HOME=/workspace/tmp/c2-known-data
mkdir -p /workspace/tmp "$XDG_DATA_HOME"

xvfb-run -a -f /workspace/tmp/xvfb-auth -e /workspace/tmp/xvfb.log bash -c '
  echo "$DISPLAY" > /workspace/tmp/display
  cat /workspace/tmp/admin-password.txt | gnome-keyring-daemon --unlock --components=secrets
  cd /workspace
  dbus-run-session -- npm run tauri -- dev > /workspace/tmp/app-test.log 2>&1
'
