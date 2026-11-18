#!/bin/sh
# 轻量 AppImage 启动入口：复用系统动态库，缺失时给出明确提示。
set -eu

APPDIR="$(dirname "$(readlink -f "$0")")"
BINARY="${APPDIR}/usr/bin/leonote"

MISSING="$(ldd "${BINARY}" 2>/dev/null | grep 'not found' || true)"
if [ -n "${MISSING}" ]; then
  printf '%s\n' 'Leonote 缺少运行所需的系统动态库：' >&2
  printf '%s\n' "${MISSING}" >&2
  printf '%s\n' 'Ubuntu 22.04+ 请安装 libwebkit2gtk-4.1-0、libgtk-3-0 和 libayatana-appindicator3-1。' >&2
  exit 1
fi

exec "${BINARY}" "$@"
