"""python3 live-server/test_offsite_backup.py — systemctl وتليجرام وهميين، وبيانات مؤقتة."""
import email, http.server, json, os, pty, sqlite3, subprocess, sys, tempfile, threading
from pathlib import Path
HERE = Path(__file__).resolve().parent
T = Path(tempfile.mkdtemp()); R = T / "root"; B = T / "bin"; W = T / "var/www"
def w(p, t): p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(t if isinstance(t, bytes) else t.encode())
w(R / "bota/bot.py", "TOKEN='1'"); w(R / "bota/.env", "A=1"); w(R / "bota/venv/lib/x.py", "x"); w(R / "bota/bot.py.bak-1", "x"); w(R / "bota/a.log", "x")
w(R / "botb/run.py", "b"); w(R / "botb/big.bin", b"0" * (41 * 1024 * 1024)); w(R / "botb/rel.jks", "k"); w(R / "idle/no.py", "x")
w(W / "has-host.com/delivery/index.html", "<p>"); w(W / "has-host.com/dl/big.html", "x")
c = sqlite3.connect(R / "bota/m.db"); c.execute("pragma journal_mode=wal"); c.execute("create table t(x)"); c.execute("insert into t values(7)"); c.commit()  # مفتوحة: الصف في الـ WAL
k = sqlite3.connect(R / "botb/ads.db"); k.execute("create table t(x)"); k.execute("insert into t values(randomblob(50000000))"); k.commit(); k.close()
w(B / "systemctl", f"""#!/bin/bash
case "$*" in list-units*) echo "a.service loaded active running A"; echo "b.service loaded active running B"; echo "sys.service x x x";;
*a.service) echo "WorkingDirectory={R}/bota"; echo "Environment=S=1";; *b.service) echo "ExecStart=/usr/bin/python3 {R}/botb/run.py";; *) echo "ExecStart=/usr/sbin/x";; esac""")
w(B / "crontab", "#!/bin/bash\necho '* * * * * x'")
for f in B.iterdir(): f.chmod(0o755)
w(T / "data/bot_token", "123:SECRETTOK"); w(T / "data/config.json", '{"owner_id": 42}')
got, FAIL = [], [0]
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        b = self.rfile.read(int(self.headers["Content-Length"]))
        m = email.message_from_bytes(b"Content-Type: " + self.headers["Content-Type"].encode() + b"\r\n\r\n" + b)
        d = {p.get_param("name", header="content-disposition"): p.get_payload(decode=True) for p in m.get_payload()}
        if not FAIL[0]: got.append((self.path, d))
        self.send_response(500 if FAIL[0] else 200); self.end_headers(); self.wfile.write(b'{"ok":true}')
S = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=S.serve_forever, daemon=True).start()
ENV = {**os.environ, "PATH": f"{B}:{os.environ['PATH']}", "BANDLY_DATA": str(T / "data"), "OFFSITE_OUT": str(T / "out"), "OFFSITE_BASES": str(R),
       "OFFSITE_API": f"http://127.0.0.1:{S.server_port}", "OFFSITE_NGINX": str(T / "none"), "OFFSITE_WWW": str(W), "OFFSITE_WAIT": "0", "OFFSITE_TV_KEY": str(R / "bandly-tv/key")}
def run(pw=("كلمة-سر-123", "كلمة-سر-123"), *a):
    pid, fd = pty.fork()
    if pid == 0: os.execve(sys.executable, [sys.executable, str(HERE / "offsite_backup.py"), *a], ENV)
    out, sent = b"", 0
    while True:
        try: x = os.read(fd, 4096)
        except OSError: break
        if not x: break
        out += x
        marks = out.count("كلمة سر للنسخة".encode()) + out.count("أعدها".encode())
        while sent < min(marks, len(pw)): os.write(fd, pw[sent].encode() + b"\n"); sent += 1
    return os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]), out.decode(errors="replace")
rc, o = run((), "--dry"); assert rc == 0 and not got and not (T / "out").exists(), o
assert "big.bin" in o and "rel.jks" in o and "idle" not in o, o
rc, o = run(("abcdefgh", "abcdefgX")); assert rc == 1 and not got, o
rc, o = run(); assert rc == 0 and "✅" in o, o
docs = [d for p, d in got if p.endswith("sendDocument")]; assert all(d["chat_id"] == b"42" for _, d in got)
w(T / "r/x.enc", b"".join(d["document"] for d in docs))
cmd = f"cat x.enc | openssl enc -aes-256-cbc -pbkdf2 -iter 300000 -d -pass pass:{{}} | tar xz"
assert subprocess.run(["bash", "-o", "pipefail", "-c", cmd.format("wrong-pass")], cwd=T / "r", capture_output=True).returncode != 0
subprocess.run(["bash", "-o", "pipefail", "-c", cmd.format("كلمة-سر-123")], cwd=T / "r", check=True)
G = next((T / "r").glob("server-*")); names = {p.relative_to(G).as_posix() for p in G.rglob("*") if p.is_file()}; print(sorted(names))
assert {"root/bota/bot.py", "root/bota/.env", "root/bota/m.db", "root/botb/run.py", "var/www/has-host.com/delivery/index.html", "crontab.txt", "systemd/a.service.txt"} <= names
assert not [n for n in names if any(k in n for k in ("venv", ".bak", ".log", "big", ".jks", "idle", "sys.service"))]
assert sqlite3.connect(G / "root/bota/m.db").execute("select x from t").fetchone() == (7,)
assert len(docs) == 2 and sqlite3.connect(G / "root/botb/ads.db").execute("select length(x) from t").fetchone() == (50000000,)
assert "SECRETTOK" not in o and not list((T / "out").iterdir()), "باقي ملفات"
got.clear(); w(R / "bandly-tv/key/key.p12", b"KEY\x00\x01"); 
rc, o = run((), "--tv-key"); assert rc == 1 and "pass" in o and not got, o
w(R / "bandly-tv/key/pass", "pw"); w(R / "bandly-tv/key/git", "DEPLOY")
rc, o = run(("كلمة-سر-123",) * 2, "--tv-key"); assert rc == 0 and "✅" in o, o
d = [x for p, x in got if p.endswith("sendDocument")]; assert len(d) == 1 and b"KEY\x00\x01" not in d[0]["document"]
w(T / "k/x.enc", d[0]["document"]); subprocess.run(["bash", "-o", "pipefail", "-c", cmd.format("كلمة-سر-123")], cwd=T / "k", check=True)
K = next((T / "k").glob("bandly-tv-key-*")); assert (K / "key/key.p12").read_bytes() == b"KEY\x00\x01" == (R / "bandly-tv/key/key.p12").read_bytes() and (K / "key/pass").read_text() == "pw" and not (K / "key/git").exists()
assert not list((T / "out").iterdir())
how = [x["text"].decode() for p, x in got if p.endswith("sendMessage")]; assert "bandly-tv-key-" in how[0], how
FAIL[0] = 1; rc, o = run(); left = [p.name for p in (T / "out").iterdir()]
assert rc == 1 and len(left) == 1 and left[0].endswith(".enc") and "SECRETTOK" not in o, (rc, o, left)
print("all good")
