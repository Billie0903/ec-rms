#!/usr/bin/env python3
"""Side-by-side check: the PHP API must answer exactly like the Node API.

Both servers run on the same test database, with the same JWT secret, so one session
cookie works on both. For each steps file the database is reset, the steps run against
PHP, the database is reset again, the steps run against Node, and the answers are compared
(timestamps, one-time tokens and photo version tags are masked).

Usage (from the repository root, both servers running, see server-php/README.md):
  python3 server-php/tests/parity/parity.py [steps/step2.json ...]
Settings (environment): PHP_URL, NODE_URL, JWT_SECRET, RESET_CMD (resets the test DB),
USER_LOOKUP_CMD (prints "id role" for an email; {email} is replaced).
"""
import base64, datetime, glob, hashlib, hmac, json, os, re, subprocess, sys, time, urllib.error, urllib.request, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
PHP = os.environ.get('PHP_URL', 'http://127.0.0.1:8000/api')
NODE = os.environ.get('NODE_URL', 'http://127.0.0.1:4200/api')
SECRET = os.environ.get('JWT_SECRET', 'test-secret-abcdefghijklmnopqrstuvwxyz').encode()
RESET = os.environ.get('RESET_CMD', 'bash ' + os.path.join(HERE, 'resetdb.sh'))
LOOKUP = os.environ.get('USER_LOOKUP_CMD', "mysql -uroot -S /tmp/my8/s.sock -N -e \"SELECT id, role FROM ecphp.users WHERE email='{email}'\"")

_tokens = {}

def token(ident):
    """A session cookie signed like the servers do (so the login rate limit is not hit)."""
    if ident == '-': return None
    if ident not in _tokens:
        out = subprocess.run(LOOKUP.format(email=ident), shell=True, capture_output=True, text=True).stdout.split()
        b64 = lambda d: base64.urlsafe_b64encode(json.dumps(d, separators=(',', ':')).encode()).rstrip(b'=').decode()
        now = int(time.time()) + 5
        msg = b64({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b64({'sub': int(out[0]), 'role': out[1], 'iat': now, 'exp': now + 3600})
        sig = base64.urlsafe_b64encode(hmac.new(SECRET, msg.encode(), hashlib.sha256).digest()).rstrip(b'=').decode()
        _tokens[ident] = msg + '.' + sig
    return _tokens[ident]

def call(base, ident, method, path, body=None):
    headers = {'content-type': 'application/json'}
    t = token(ident)
    if t: headers['cookie'] = 'ec_rms_token=' + t
    data = None if body is None else json.dumps(body).encode()
    if isinstance(body, dict) and '__file__' in body:  # multipart upload
        bnd = uuid.uuid4().hex
        parts = [f'--{bnd}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
                 for k, v in body.items() if not k.startswith('__')]
        if body['__file__']:
            head = (f'--{bnd}\r\nContent-Disposition: form-data; name="{body.get("__field__", "photo")}"; filename="x"\r\n'
                    f'Content-Type: {body.get("__type__", "image/jpeg")}\r\n\r\n').encode()
            parts.append(head + open(body['__file__'], 'rb').read() + b'\r\n')
        parts.append(f'--{bnd}--\r\n'.encode())
        data = b''.join(parts)
        headers['content-type'] = f'multipart/form-data; boundary={bnd}'
    req = urllib.request.Request(base + path, data=data, method=method, headers=headers)
    try:
        r = urllib.request.urlopen(req); code, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        code, raw = e.code, e.read()
    try: return code, (json.loads(raw) if raw else None)
    except ValueError: return code, ('bytes', len(raw) > 1000)

TS = re.compile(r'^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d')

def mask(x):
    if isinstance(x, dict): return {k: mask(v) for k, v in x.items()}
    if isinstance(x, list): return [mask(v) for v in x]
    if isinstance(x, str):
        if TS.match(x): return '<time>'
        x = re.sub(r'/(activate|reset-password)/[A-Za-z0-9_-]+', r'/\1/<token>', x)
        x = re.sub(r'photo\?v=[0-9a-f-]+', 'photo?v=<v>', x)
    return x

def diff(a, b, path=''):
    if type(a) != type(b): return [f'{path}: {type(a).__name__} {str(a)[:80]!r} vs {type(b).__name__} {str(b)[:80]!r}']
    if isinstance(a, dict):
        out = []
        for k in sorted(set(a) | set(b)):
            if k not in a: out.append(f'{path}.{k}: missing in PHP')
            elif k not in b: out.append(f'{path}.{k}: missing in Node')
            else: out += diff(a[k], b[k], f'{path}.{k}')
        return out
    if isinstance(a, list):
        out = [f'{path}: length {len(a)} vs {len(b)}'] if len(a) != len(b) else []
        for i, (x, y) in enumerate(zip(a, b)): out += diff(x, y, f'{path}[{i}]')
        return out
    return [] if a == b else [f'{path}: {str(a)[:80]!r} vs {str(b)[:80]!r}']

def load_steps(file):
    today = (datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=7)).date()  # center time, UTC+7
    text = open(file, encoding='utf-8').read()
    for name, days in (('$TODAY', 0), ('$YESTERDAY', 1), ('$OLD', 3)):
        text = text.replace(name, str(today - datetime.timedelta(days=days)))
    return json.loads(text.replace('$IMAGES', os.path.join(HERE, 'images')))

def run(file):
    steps = load_steps(file)
    subprocess.run(RESET, shell=True, check=True)
    for s in steps: token(s[0])  # look users up before any step changes their email
    answers = {}
    for name, base in (('php', PHP), ('node', NODE)):
        subprocess.run(RESET, shell=True, check=True)
        answers[name] = [call(base, s[0], s[1], s[2], s[3] if len(s) > 3 else None) for s in steps]
    bad = 0
    for s, (pc, pd), (nc, nd) in zip(steps, answers['php'], answers['node']):
        d = diff(mask(pd), mask(nd))
        if pc != nc or d:
            bad += 1
            print(f'DIFF {s[0]} {s[1]} {s[2]}  PHP {pc} / Node {nc}\n  ' + '\n  '.join(d[:12]))
    print(f'{os.path.basename(file)}: {len(steps) - bad}/{len(steps)} answers match')
    return bad

if __name__ == '__main__':
    files = sys.argv[1:] or sorted(glob.glob(os.path.join(HERE, 'steps', '*.json')))
    sys.exit(1 if sum(run(f) for f in files) else 0)
