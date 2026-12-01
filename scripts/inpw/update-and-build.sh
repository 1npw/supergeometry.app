#!/data/data/com.termux/files/usr/bin/bash

set -euo pipefail

SCRIPT_PATH="$(realpath "${BASH_SOURCE[0]}")"
ROOT="$(cd "$(dirname "$SCRIPT_PATH")/../.." && pwd)"
cd "$ROOT"

echo "========================================"
echo " SuperGeometry - Inpw Android Builder"
echo "========================================"

# Protect existing work
BRANCH="$(git branch --show-current)"
if [ "$BRANCH" != "custom" ] && [ "$BRANCH" != "inpw-pro" ]; then
    echo "ERROR: Expected custom or inpw-pro branch."
    exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
    echo "ERROR: Uncommitted changes detected."
    git status --short
    exit 1
fi

# Preserve current working revision
STAMP="$(date +%Y%m%d-%H%M%S)"
git tag "inpw-pre-update-$STAMP"

# Download official updates
echo "Downloading official updates..."
git fetch upstream

# Integrate updates without losing customizations
echo "Integrating upstream changes..."

if ! git merge --no-edit upstream/main; then
    echo "ERROR: Upstream merge conflict."
    git merge --abort
    echo "Previous working source restored."
    exit 1
fi

# Install dependencies
echo "Installing dependencies..."
npm ci

# Configure Android SDK
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

printf 'sdk.dir=%s\n' "$ANDROID_HOME" \
    > android/local.properties

# Compile web application
echo "Building SuperGeometry..."
npx vite build
npx tsx scripts/whatsnew.ts

# Synchronize Android project
echo "Synchronizing Android..."
npx cap sync android

# Compile APK
echo "Compiling APK..."
cd android
gradle assembleDebug --no-daemon

# Export APK
cd "$ROOT"

VERSION="$(node -p "require('./package.json').version")"
REVISION="$(git rev-parse --short HEAD)"

OUTPUT="$HOME/storage/downloads/SuperGeometry-${VERSION}-Inpw-${REVISION}.apk"

cp android/app/build/outputs/apk/debug/app-debug.apk "$OUTPUT"

echo "========================================"
echo " BUILD SUCCESSFUL"
echo "========================================"
echo "$OUTPUT"

ls -lh "$OUTPUT"
