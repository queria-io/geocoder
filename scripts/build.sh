#!/usr/bin/env bash
set -euo pipefail
# 上流のデータセットは、ビルドを始めたときのバージョンのカタログを読む (profiles.yml)
# eval "$(…)" は中の失敗を拾わないので、一度変数に受けて止める。固定できないまま流すと、
# ビルドの途中で上流が新しいバージョンを出したときにメタデータが混ざって落ちる
pins="$("$(dirname "$0")/pin-upstream.sh")"
eval "$pins"
exec "$(dirname "$0")/../shared/scripts/build-fdl.sh" "$@"
