#!/usr/bin/env bash
set -e
F="${1:-/home/dsh/workspace/AGENTS.md}"
python3 - "$F" <<'PY'
import sys,re
f=sys.argv[1]; s=open(f).read()
open(f,'w').write(re.sub(r'<!-- huwei-course-mode:start[\s\S]*?huwei-course-mode:end -->\n*','',s)); print('course mode OFF:',f)
PY
