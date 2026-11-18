#!/usr/bin/env bash
# 在 Ubuntu 22.04 容器中构建并检查 Linux AppImage/deb，不触碰 Windows/macOS 目标。
set -euo pipefail

cd /workspace
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-/workspace/tmp/target-ubuntu}"

npm run tauri -- build --bundles appimage,deb

BUNDLE_DIR="${CARGO_TARGET_DIR}/release/bundle"
OUTPUT_DIR="/workspace/tmp/linux-packages"
mkdir -p "${OUTPUT_DIR}"

# 默认 AppImage 会重复捆绑 WebKitGTK。交付包改为复用系统依赖，
# 原始自包含包仍保留在 bundle/appimage，便于必要时回退。
DEB_PACKAGES=("${BUNDLE_DIR}"/deb/*.deb)
APPIMAGE_PACKAGES=("${BUNDLE_DIR}"/appimage/*.AppImage)
APPIMAGE_PLUGIN=("${HOME}/.cache/tauri/linuxdeploy-plugin-appimage.AppImage")
APPIMAGE_NAME="$(basename "${APPIMAGE_PACKAGES[0]}")"
WORK_DIR="$(mktemp -d /workspace/tmp/c6-appimage.XXXXXX)"
APP_DIR="${WORK_DIR}/AppDir"

mkdir -p "${APP_DIR}"
dpkg-deb -x "${DEB_PACKAGES[0]}" "${APP_DIR}"
cp /workspace/deploy/docker/AppRun-system.sh "${APP_DIR}/AppRun"
chmod +x "${APP_DIR}/AppRun"
ln -s usr/share/applications/Leonote.desktop "${APP_DIR}/Leonote.desktop"
ln -s usr/share/icons/hicolor/128x128/apps/leonote.png "${APP_DIR}/leonote.png"
ln -s leonote.png "${APP_DIR}/.DirIcon"

LDAI_OUTPUT="${WORK_DIR}/${APPIMAGE_NAME}" APPIMAGE_EXTRACT_AND_RUN=1 \
  "${APPIMAGE_PLUGIN[0]}" --appdir "${APP_DIR}"
cp -f "${WORK_DIR}/${APPIMAGE_NAME}" "${OUTPUT_DIR}/"
cp -f "${DEB_PACKAGES[0]}" "${OUTPUT_DIR}/"

for package in "${OUTPUT_DIR}"/*.AppImage; do
  chmod +x "${package}"
  printf '\n=== AppImage：%s ===\n' "${package}"
  file "${package}"
done

for package in "${OUTPUT_DIR}"/*.deb; do
  printf '\n=== deb：%s ===\n' "${package}"
  dpkg-deb --info "${package}"
done

(cd "${OUTPUT_DIR}" && sha256sum ./*.AppImage ./*.deb > SHA256SUMS)
printf '\n打包产物与 SHA256SUMS 位于 %s\n' "${OUTPUT_DIR}"
