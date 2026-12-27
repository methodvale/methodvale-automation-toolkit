"""Basic tracked-file hygiene check, not a replacement for full secret scanning."""
from pathlib import Path
import re, subprocess, sys, zipfile
root = Path(__file__).resolve().parents[1]
if (root/'.git').exists():
    files = [root / p for p in subprocess.check_output(['git','ls-files','-z'],cwd=root).decode().split('\0') if p]
else:
    files = [p for p in root.rglob('*') if p.is_file() and '12_QA_Evidence' not in p.parts]
patterns = [rb'-----BEGIN [A-Z ]*PRIVATE KEY-----', rb'gh[pousr]_[A-Za-z0-9]{30,}', rb'github_pat_[A-Za-z0-9_]{30,}', rb'AIza[A-Za-z0-9_-]{35}', rb'ya29\.[A-Za-z0-9_-]{20,}', rb'sk-[A-Za-z0-9_-]{24,}']
fail = []
for p in files:
    rel=str(p.relative_to(root))
    if rel=='scripts/check_repository.py': continue
    if (p.name in {'client.config.json','.clasprc.json','.clasp.json'} or (p.name.startswith('.env') and p.name!='.env.example') or p.suffix in {'.pem','.key'} or 'client-data' in p.parts or 'provisioned_clients' in p.parts):
        fail.append((rel,'credential/config path')); continue
    b=p.read_bytes()
    if p.suffix=='.xlsx':
        with zipfile.ZipFile(p) as z:
            if z.testzip(): fail.append((rel,'invalid workbook archive'))
            b=b'\n'.join(z.read(n) for n in z.namelist() if n.endswith(('.xml','.rels')))
    for pat in patterns:
        if re.search(pat,b): fail.append((rel,'credential-like content')); break
if fail:
    for p,reason in fail: print(p,reason)
    sys.exit(1)
print(f'Hygiene and workbook CRC checks passed ({len(files)} files).')
