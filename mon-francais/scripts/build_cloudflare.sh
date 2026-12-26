#!/bin/sh
# CI build. The course works without AI or audio files; an available local French voice can play text.
set -eu
python3 scripts/build_content.py
if ! command -v espeak-ng >/dev/null || ! command -v ffmpeg >/dev/null; then
  if [ "$(id -u)" = 0 ] && command -v apt-get >/dev/null; then
    apt-get update && apt-get install -y --no-install-recommends espeak-ng ffmpeg || true
  elif command -v sudo >/dev/null && sudo -n true 2>/dev/null; then
    sudo -n apt-get update && sudo -n apt-get install -y --no-install-recommends espeak-ng ffmpeg || true
  fi
fi
if command -v espeak-ng >/dev/null && command -v ffmpeg >/dev/null; then
  python3 scripts/build_audio.py
else
  echo 'WARNING: offline MP3 build unavailable on this build host; device voice fallback only.' >&2
fi
