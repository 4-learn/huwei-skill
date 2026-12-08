#!/usr/bin/env bash
# 把課程模式說明放到工作區 AGENTS.md 最前面（可重複執行；原檔備份一次）
set -e
F="${1:-/home/dsh/workspace/AGENTS.md}"; HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$F.before-course" ] || cp "$F" "$F.before-course"
python3 - "$F" "$HERE/AGENTS.course.md" <<'PY'
import sys,re
f,c=sys.argv[1],sys.argv[2]; s=open(f).read(); pre=open(c).read()
s=re.sub(r'<!-- huwei-course-mode:start[\s\S]*?huwei-course-mode:end -->\n*','',s)
open(f,'w').write(pre+s); print('course mode ON:',f)
PY
