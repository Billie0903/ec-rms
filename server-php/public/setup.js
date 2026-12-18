// The first-setup page (setup.html). A separate file: the Content-Security-Policy blocks inline scripts.
async function send(form, url, out) {
  const body = Object.fromEntries(new FormData(form));
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  out.hidden = false;
  if (json && json.success) {
    const link = json.data.activationLink || json.data.resetLink;
    out.innerHTML = '';
    out.append('Xong. Mở liên kết này để đặt mật khẩu (dùng được một lần):\n');
    const a = document.createElement('a'); a.href = link; a.textContent = link; out.append(a);
  } else {
    out.textContent = 'Không thành công: ' + (json?.error?.message || res.status);
  }
}
document.getElementById('owner').addEventListener('submit', (e) => { e.preventDefault(); send(e.target, 'api/setup/owner', document.getElementById('o1')); });
document.getElementById('reset').addEventListener('submit', (e) => { e.preventDefault(); send(e.target, 'api/setup/owner-reset', document.getElementById('o2')); });
