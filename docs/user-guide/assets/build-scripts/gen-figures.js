// Generates annotated UI-mockup figures as HTML files, later rendered to PNG by headless Chrome.
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'fig');
fs.mkdirSync(OUT, { recursive: true });

const BASE_CSS = `
* { margin:0; padding:0; box-sizing:border-box; font-family:'Segoe UI',Arial,sans-serif; }
body { background:#fff; padding:18px; }
.frame { border:1px solid #d5dbe3; border-radius:10px; overflow:hidden; box-shadow:0 4px 18px rgba(15,30,60,.10); background:#fff; }
.chrome { display:flex; align-items:center; gap:8px; background:#eef1f5; padding:9px 14px; border-bottom:1px solid #d5dbe3; }
.dot { width:11px; height:11px; border-radius:50%; }
.url { flex:1; background:#fff; border:1px solid #d5dbe3; border-radius:14px; padding:4px 14px; font-size:12.5px; color:#4a5568; }
.appbar { display:flex; align-items:center; gap:10px; padding:12px 18px; color:#fff; font-weight:600; font-size:15px; }
.body2col { display:flex; }
.sidebar { width:190px; background:#f7f8fa; border-right:1px solid #e3e7ee; padding:12px 0; font-size:13px; color:#3d4756; }
.sidebar div { padding:8px 18px; }
.sidebar .active { background:#fff; border-left:3px solid; font-weight:600; }
.main { flex:1; padding:20px 24px; }
h3.pane { font-size:16px; color:#1a2433; margin-bottom:14px; font-weight:600; }
.field { margin-bottom:13px; }
.field label { display:block; font-size:12px; font-weight:600; color:#4a5568; margin-bottom:4px; }
.input { border:1px solid #c3ccd8; border-radius:6px; padding:8px 11px; font-size:13px; color:#1a2433; background:#fff; }
.row { display:flex; gap:12px; align-items:flex-end; }
.btn { display:inline-block; border-radius:6px; padding:9px 18px; font-size:13.5px; font-weight:600; color:#fff; border:none; }
.btn.ghost { background:#fff; color:#3d4756; border:1px solid #c3ccd8; }
.toggle { width:38px; height:20px; border-radius:10px; position:relative; display:inline-block; vertical-align:middle; }
.toggle::after { content:''; position:absolute; top:2px; width:16px; height:16px; border-radius:50%; background:#fff; }
.toggle.on::after { right:2px; } .toggle.off::after { left:2px; } .toggle.off { background:#a9b4c2; }
.badge { position:absolute; width:26px; height:26px; border-radius:50%; background:#e11d48; color:#fff; font-size:14px; font-weight:700; display:flex; align-items:center; justify-content:center; box-shadow:0 2px 6px rgba(225,29,72,.45); z-index:5; }
.callout { position:absolute; background:#e11d48; color:#fff; font-size:12px; font-weight:600; padding:4px 10px; border-radius:5px; white-space:nowrap; z-index:5; }
.callout::before { content:''; position:absolute; border:6px solid transparent; }
.callout.left::before { right:100%; top:50%; margin-top:-6px; border-right-color:#e11d48; }
.callout.up::before { bottom:100%; left:18px; border-bottom-color:#e11d48; }
.caption { margin-top:10px; font-size:12px; color:#66707d; font-style:italic; }
.rel { position:relative; }
table.ui { width:100%; border-collapse:collapse; font-size:12.5px; }
table.ui th { text-align:left; color:#66707d; font-weight:600; padding:7px 10px; border-bottom:2px solid #e3e7ee; }
table.ui td { padding:8px 10px; border-bottom:1px solid #eef1f5; color:#1a2433; }
.chip { display:inline-block; padding:2px 9px; border-radius:10px; font-size:11px; font-weight:600; }
.mono { font-family:Consolas,'Courier New',monospace; }
`;

function page(title, bodyHtml, extraCss = '') {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${BASE_CSS}${extraCss}</style></head><body>${bodyHtml}</body></html>`;
}
function write(name, html) {
  html = html.replace(/<div class="caption">[\s\S]*?<\/div>/g, ''); // captions live in the docx, not the image
  fs.writeFileSync(path.join(OUT, name), html); console.log('wrote', name);
}

/* 1 ─ Architecture diagram (SVG) */
write('fig-architecture.html', page('Architecture', `
<svg width="960" height="700" viewBox="0 0 960 700" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI,Arial">
  <defs>
    <marker id="ar" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L8,3 L0,6 Z" fill="#5a6675"/></marker>
  </defs>
  <rect x="20" y="16" width="920" height="94" rx="12" fill="#fff3e8" stroke="#f6821f" stroke-width="2"/>
  <text x="480" y="47" text-anchor="middle" font-size="17" font-weight="700" fill="#9a4b00">Visitor's Browser  →  Cloudflare Network  (the street address &amp; security gate)</text>
  <text x="480" y="72" text-anchor="middle" font-size="13" fill="#7a5230">DNS name resolution · DDoS filtering · traffic proxying · free CDN caching</text>
  <text x="480" y="93" text-anchor="middle" font-size="13" fill="#7a5230">yourportal.com  ⇒  A record (proxied)  ⇒  server public IP</text>
  <line x1="480" y1="110" x2="480" y2="152" stroke="#5a6675" stroke-width="2.5" marker-end="url(#ar)"/>
  <text x="497" y="136" font-size="12" fill="#5a6675">HTTPS (encrypted)</text>
  <rect x="90" y="155" width="780" height="300" rx="12" fill="#f2f6ff" stroke="#3b6fd4" stroke-width="2"/>
  <text x="480" y="183" text-anchor="middle" font-size="16" font-weight="700" fill="#1d3f8f">Virtual Private Server — Hetzner, Ubuntu 24.04  (the rented building)</text>
  <rect x="130" y="200" width="700" height="100" rx="9" fill="#ffffff" stroke="#7c93c9" stroke-width="1.5"/>
  <text x="480" y="228" text-anchor="middle" font-size="14.5" font-weight="700" fill="#2b3d66">Nginx Reverse Proxy  (front desk)</text>
  <text x="480" y="250" text-anchor="middle" font-size="12.5" fill="#4a5a80">listens on ports 80 / 443 · Let's Encrypt SSL certificates · 12 MB upload cap</text>
  <text x="480" y="270" text-anchor="middle" font-size="12.5" fill="#4a5a80">UFW firewall: only ports 22, 80, 443 open — everything else blocked</text>
  <line x1="480" y1="300" x2="480" y2="330" stroke="#5a6675" stroke-width="2.5" marker-end="url(#ar)"/>
  <text x="497" y="321" font-size="12" fill="#5a6675">forwards to local port 4000</text>
  <rect x="130" y="333" width="700" height="100" rx="9" fill="#ffffff" stroke="#7c93c9" stroke-width="1.5"/>
  <text x="480" y="361" text-anchor="middle" font-size="14.5" font-weight="700" fill="#2b3d66">Node.js Application — Express 5 + React build  (the kitchen)</text>
  <text x="480" y="383" text-anchor="middle" font-size="12.5" fill="#4a5a80">runs as systemd service “career-portal” · auto-restarts on crash or reboot</text>
  <text x="480" y="403" text-anchor="middle" font-size="12.5" fill="#4a5a80">serves the React frontend (dining room) + processes all business logic</text>
  <line x1="230" y1="455" x2="180" y2="520" stroke="#5a6675" stroke-width="2.5" marker-end="url(#ar)"/>
  <line x1="480" y1="455" x2="480" y2="520" stroke="#5a6675" stroke-width="2.5" marker-end="url(#ar)"/>
  <line x1="730" y1="455" x2="780" y2="520" stroke="#5a6675" stroke-width="2.5" marker-end="url(#ar)"/>
  <rect x="40" y="525" width="270" height="150" rx="12" fill="#eafaf3" stroke="#12a05f" stroke-width="2"/>
  <text x="175" y="553" text-anchor="middle" font-size="14.5" font-weight="700" fill="#0b6b3f">Neon PostgreSQL</text>
  <text x="175" y="574" text-anchor="middle" font-size="12" fill="#2c6b4f">(the store room)</text>
  <text x="175" y="598" text-anchor="middle" font-size="12" fill="#2c6b4f">accounts · job listings ·</text>
  <text x="175" y="616" text-anchor="middle" font-size="12" fill="#2c6b4f">application records ·</text>
  <text x="175" y="634" text-anchor="middle" font-size="12" fill="#2c6b4f">encrypted ID fields</text>
  <text x="175" y="660" text-anchor="middle" font-size="11.5" font-style="italic" fill="#4d8a6d">serverless — scales to zero</text>
  <rect x="345" y="525" width="270" height="150" rx="12" fill="#fff8e6" stroke="#d99c06" stroke-width="2"/>
  <text x="480" y="553" text-anchor="middle" font-size="14.5" font-weight="700" fill="#8a6200">Cloudflare R2 Storage</text>
  <text x="480" y="574" text-anchor="middle" font-size="12" fill="#7d6222">(the document safe)</text>
  <text x="480" y="598" text-anchor="middle" font-size="12" fill="#7d6222">résumés (PDF) · passport</text>
  <text x="480" y="616" text-anchor="middle" font-size="12" fill="#7d6222">scans · photos — max 5 MB,</text>
  <text x="480" y="634" text-anchor="middle" font-size="12" fill="#7d6222">random hashed filenames</text>
  <text x="480" y="660" text-anchor="middle" font-size="11.5" font-style="italic" fill="#a3823d">$0 egress fees</text>
  <rect x="650" y="525" width="270" height="150" rx="12" fill="#f3efff" stroke="#7b5cd6" stroke-width="2"/>
  <text x="785" y="553" text-anchor="middle" font-size="14.5" font-weight="700" fill="#46309b">External APIs</text>
  <text x="785" y="574" text-anchor="middle" font-size="12" fill="#5b4d8a">(outside contractors)</text>
  <text x="785" y="598" text-anchor="middle" font-size="12" fill="#5b4d8a">Stripe + PayPal — payments</text>
  <text x="785" y="616" text-anchor="middle" font-size="12" fill="#5b4d8a">SendGrid — emails</text>
  <text x="785" y="634" text-anchor="middle" font-size="12" fill="#5b4d8a">WhatsApp Cloud API — alerts</text>
  <text x="785" y="660" text-anchor="middle" font-size="11.5" font-style="italic" fill="#7a68b0">signed webhooks only</text>
</svg>
<div class="caption">Figure — The complete production architecture of the Career Portal and how each piece maps to the restaurant analogy.</div>`));

/* 2 ─ Cloudflare DNS record */
write('fig-dns-record.html', page('DNS', `
<div class="frame rel" style="width:940px">
  <div class="chrome"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url">dash.cloudflare.com › yourportal.com › DNS › Records</span></div>
  <div class="appbar" style="background:#f6821f">☁ Cloudflare &nbsp;|&nbsp; yourportal.com</div>
  <div class="body2col">
    <div class="sidebar"><div>Overview</div><div>Analytics</div><div class="active" style="border-color:#f6821f;color:#f6821f">DNS</div><div>SSL/TLS</div><div>Security</div><div>Speed</div></div>
    <div class="main rel">
      <h3 class="pane">DNS management for yourportal.com</h3>
      <div class="rel" style="display:inline-block"><span class="btn" style="background:#2f6fed">+ Add record</span><span class="badge" style="top:-12px;left:108px">1</span></div>
      <div style="border:1px solid #e3e7ee;border-radius:8px;padding:16px;margin-top:14px" class="rel">
        <div class="row">
          <div class="field rel"><label>Type</label><div class="input" style="width:90px">A ▾</div><span class="badge" style="top:14px;left:96px">2</span></div>
          <div class="field rel"><label>Name</label><div class="input" style="width:110px">@</div><span class="badge" style="top:14px;left:116px">3</span></div>
          <div class="field rel"><label>IPv4 address</label><div class="input mono" style="width:200px">203.0.113.25</div><span class="badge" style="top:14px;left:206px">4</span></div>
          <div class="field rel"><label>Proxy status</label><div style="padding:6px 0"><span class="toggle on" style="background:#f6821f"></span> <span style="font-size:12.5px;color:#9a4b00;font-weight:600">Proxied ☁</span></div><span class="badge" style="top:14px;left:120px">5</span></div>
          <div class="field"><div class="btn" style="background:#2f6fed">Save</div></div>
        </div>
        <div style="border-top:1px dashed #e3e7ee;margin-top:6px;padding-top:12px">
        <div class="row">
          <div class="field"><label>Type</label><div class="input" style="width:90px">CNAME ▾</div></div>
          <div class="field"><label>Name</label><div class="input" style="width:110px">www</div></div>
          <div class="field"><label>Target</label><div class="input mono" style="width:200px">@</div></div>
          <div class="field"><label>Proxy status</label><div style="padding:6px 0"><span class="toggle on" style="background:#f6821f"></span> <span style="font-size:12.5px;color:#9a4b00;font-weight:600">Proxied ☁</span></div></div>
          <div class="field"><div class="btn" style="background:#2f6fed">Save</div></div>
        </div></div>
      </div>
      <div class="callout up" style="right:30px;top:236px">6 &nbsp;Repeat once for the www record, then Save</div>
    </div>
  </div>
</div>
<div class="caption">Figure — Cloudflare DNS setup (illustrative recreation). ① Click “Add record” ② choose type A ③ name “@” = your root domain ④ paste your server's public IP ⑤ keep the orange-cloud proxy ON ⑥ add the www CNAME the same way.</div>`));

/* 3 ─ Hetzner server configurator */
write('fig-hetzner-config.html', page('Hetzner', `
<div class="frame rel" style="width:940px">
  <div class="chrome"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url">console.hetzner.cloud › career-portal-prod › Create Server</span></div>
  <div class="appbar" style="background:#d50c2d">HETZNER Cloud Console &nbsp;|&nbsp; Project: career-portal-prod</div>
  <div class="main rel" style="padding:22px 26px">
    <h3 class="pane">Create a Server</h3>
    <div class="field rel"><label>1 · Location</label>
      <span class="chip" style="background:#fde8ec;color:#a30922;border:2px solid #d50c2d;padding:7px 16px;font-size:13px">Falkenstein 🇩🇪 ✓</span>
      <span class="chip" style="background:#f2f4f7;color:#5a6675;padding:7px 16px;font-size:13px;margin-left:8px">Nuremberg</span>
      <span class="chip" style="background:#f2f4f7;color:#5a6675;padding:7px 16px;font-size:13px;margin-left:8px">Helsinki</span>
      <span class="badge" style="top:22px;left:150px">1</span></div>
    <div class="field rel" style="margin-top:16px"><label>2 · Image (operating system)</label>
      <span class="chip" style="background:#fde8ec;color:#a30922;border:2px solid #d50c2d;padding:7px 16px;font-size:13px">Ubuntu 24.04 ✓</span>
      <span class="chip" style="background:#f2f4f7;color:#5a6675;padding:7px 16px;font-size:13px;margin-left:8px">Debian 12</span>
      <span class="badge" style="top:22px;left:140px">2</span></div>
    <div class="field rel" style="margin-top:16px"><label>3 · Type — tab “Shared vCPU (x86)”</label>
      <table class="ui" style="width:620px;border:1px solid #e3e7ee;border-radius:8px">
        <tr><th>Plan</th><th>vCPU</th><th>RAM</th><th>SSD</th><th>Monthly</th></tr>
        <tr style="background:#fde8ec;outline:2px solid #d50c2d"><td><b>CX23 ✓</b></td><td>2</td><td>4 GB</td><td>40 GB</td><td>≈ €6.50</td></tr>
        <tr><td>CX33</td><td>4</td><td>8 GB</td><td>80 GB</td><td>≈ €12.50</td></tr>
      </table><span class="badge" style="top:44px;left:630px">3</span></div>
    <div class="field rel" style="margin-top:16px"><label>4 · SSH keys</label>
      <div class="row"><div class="input mono" style="width:520px;color:#7a8698">ssh-ed25519 AAAAC3Nz…  (paste your public key here)</div><span class="btn ghost">+ Add SSH key</span></div>
      <span class="badge" style="top:20px;left:534px">4</span></div>
    <div class="field rel" style="margin-top:16px"><label>5 · Name</label>
      <div class="input mono" style="width:300px">career-portal-vps</div></div>
    <div class="rel" style="margin-top:20px;display:inline-block"><span class="btn" style="background:#d50c2d;padding:11px 26px">Create &amp; Buy Now</span><span class="badge" style="top:-12px;left:158px">5</span></div>
  </div>
</div>
<div class="caption">Figure — Hetzner “Create a Server” choices (illustrative recreation). ① Location near your audience ② Ubuntu 24.04 LTS ③ CX23 shared plan = 2 vCPU / 4 GB ④ paste the contents of ~/.ssh/id_ed25519.pub ⑤ launch. Afterwards copy the server's public IPv4 address.</div>`));

/* 4 ─ Neon connection details */
write('fig-neon-connect.html', page('Neon', `
<div class="frame rel" style="width:940px">
  <div class="chrome"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url">console.neon.tech › career-portal-db › Dashboard › Connect</span></div>
  <div class="appbar" style="background:#0c0d0d">◣ neon &nbsp;|&nbsp; Project: career-portal-db</div>
  <div class="main rel" style="padding:22px 26px">
    <h3 class="pane">Connect to your database</h3>
    <div class="row">
      <div class="field"><label>Branch</label><div class="input" style="width:150px">production ▾</div></div>
      <div class="field"><label>Database</label><div class="input" style="width:150px">neondb ▾</div></div>
      <div class="field"><label>Role</label><div class="input" style="width:170px">neondb_owner ▾</div></div>
    </div>
    <div class="field rel" style="margin-top:8px">
      <span class="toggle on" style="background:#00e599"></span> <span style="font-size:13px;font-weight:600;color:#0b6b3f">Connection pooling — ON</span>
      <span class="badge" style="top:-6px;left:242px">1</span>
    </div>
    <div class="field rel" style="margin-top:12px"><label>Connection string</label>
      <div class="input mono" style="width:760px;background:#0e1512;color:#9ff5cf;border-color:#123a2b">postgresql://neondb_owner:•••••••••@ep-calm-star-a1b2c3-<b style="color:#fff">pooler</b>.eu-central-1.aws.neon.tech/neondb?sslmode=require</div>
      <span class="badge" style="top:20px;left:774px">2</span></div>
    <div class="rel" style="display:inline-block;margin-top:8px"><span class="btn" style="background:#00e599;color:#04240f">⧉ Copy snippet</span><span class="badge" style="top:-12px;left:132px">3</span></div>
    <div style="margin-top:14px;font-size:12.5px;color:#66707d;border-left:3px solid #00e599;padding:6px 12px;background:#f2fbf7">
      This entire string becomes the <span class="mono">DATABASE_URL</span> value in your credentials file. The “-pooler” part means pooling is active.</div>
  </div>
</div>
<div class="caption">Figure — Neon connection details (illustrative recreation). ① Switch “Connection pooling” ON ② the host now contains “-pooler” ③ copy the full string — this is your DATABASE_URL.</div>`));

/* 5 ─ R2 bucket + token */
write('fig-r2-token.html', page('R2', `
<div class="frame rel" style="width:940px">
  <div class="chrome"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url">dash.cloudflare.com › R2 Object Storage</span></div>
  <div class="appbar" style="background:#f6821f">☁ Cloudflare &nbsp;|&nbsp; R2 Object Storage</div>
  <div class="main rel" style="padding:22px 26px">
    <div class="rel" style="display:inline-block"><span class="btn" style="background:#2f6fed">Create bucket</span><span class="badge" style="top:-12px;left:118px">1</span></div>
    <div class="field rel" style="margin-top:14px"><label>Bucket name (lowercase, no spaces)</label>
      <div class="input mono" style="width:320px">candidate-uploads</div><span class="badge" style="top:20px;left:330px">2</span></div>
    <div style="border-top:1px solid #e3e7ee;margin:18px 0 14px"></div>
    <h3 class="pane" style="margin-bottom:10px">Manage R2 API Tokens → Create API Token</h3>
    <div class="field"><label>Token name</label><div class="input" style="width:320px">portal-uploads-access</div></div>
    <div class="field rel"><label>Permissions</label>
      <div style="font-size:13px;padding:4px 0">◉ <b>Object Read &amp; Write</b> &nbsp;&nbsp; ○ Admin Read &amp; Write &nbsp;&nbsp; ○ Read only</div>
      <span class="badge" style="top:22px;left:210px">3</span></div>
    <div class="field rel"><label>Scope</label>
      <div style="font-size:13px;padding:4px 0">◉ Apply to specific buckets only → <span class="chip" style="background:#fff3e8;color:#9a4b00;border:1px solid #f6821f">candidate-uploads</span></div>
      <span class="badge" style="top:22px;left:420px">4</span></div>
    <div class="rel" style="display:inline-block;margin-top:6px"><span class="btn" style="background:#2f6fed">Create API Token</span><span class="badge" style="top:-12px;left:148px">5</span></div>
    <div style="margin-top:14px;border:1px solid #f0c36d;background:#fff9ea;border-radius:8px;padding:12px;font-size:12.5px;color:#7a5b12">
      ⚠ The <b>Secret Access Key</b> is shown <b>once</b>. Copy the Access Key ID, the Secret Access Key, and your 32-character Account ID immediately and store them in a password manager.</div>
  </div>
</div>
<div class="caption">Figure — Cloudflare R2 setup (illustrative recreation). ① Create bucket ② name it in lowercase ③ token permission “Object Read &amp; Write” ④ restrict scope to this one bucket ⑤ create and copy both keys at once.</div>`));

/* 6 ─ Stripe webhook */
write('fig-stripe-webhook.html', page('Stripe', `
<div class="frame rel" style="width:940px">
  <div class="chrome"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url">dashboard.stripe.com › Developers › Webhooks</span></div>
  <div class="appbar" style="background:#635bff">stripe &nbsp;|&nbsp; Developers · Webhooks <span style="margin-left:auto;font-size:12px;background:#4a43d9;padding:3px 12px;border-radius:12px">Live mode</span></div>
  <div class="body2col">
    <div class="sidebar"><div>API keys</div><div class="active" style="border-color:#635bff;color:#635bff">Webhooks</div><div>Events</div><div>Logs</div></div>
    <div class="main rel">
      <div class="rel" style="display:inline-block"><span class="btn" style="background:#635bff">+ Add destination</span><span class="badge" style="top:-12px;left:138px">1</span></div>
      <div class="field rel" style="margin-top:16px"><label>Endpoint URL</label>
        <div class="input mono" style="width:520px">https://yourportal.com/api/webhooks/stripe</div>
        <span class="badge" style="top:20px;left:532px">2</span></div>
      <div class="field rel"><label>Select events to listen to</label>
        <div style="border:1px solid #c3ccd8;border-radius:6px;width:520px;padding:10px 12px;font-size:13px">
          ☑ <span class="mono">payment_intent.succeeded</span><br>
          <span style="color:#8b95a4">☐ payment_intent.payment_failed</span><br>
          <span style="color:#8b95a4">☐ charge.refunded</span></div>
        <span class="badge" style="top:32px;left:532px">3</span></div>
      <div class="rel" style="display:inline-block"><span class="btn" style="background:#635bff">Create destination</span><span class="badge" style="top:-12px;left:154px">4</span></div>
      <div style="margin-top:14px;border:1px solid #cfd6f7;background:#f4f5ff;border-radius:8px;padding:12px;font-size:12.5px;color:#3d3a80" class="rel">
        After creating, open the endpoint and click <b>Reveal</b> under “Signing secret”. Copy the value starting with <span class="mono">whsec_</span> — plus your <b>Secret key</b> (<span class="mono">sk_live_…</span>) from the API&nbsp;keys page.
        <span class="badge" style="top:16px;right:-13px">5</span></div>
    </div>
  </div>
</div>
<div class="caption">Figure — Stripe webhook setup (illustrative recreation). ① Add destination ② point it at /api/webhooks/stripe on your domain ③ tick payment_intent.succeeded only ④ create ⑤ copy the whsec_ signing secret and the sk_ secret key.</div>`));

/* 7 ─ PayPal app */
write('fig-paypal-app.html', page('PayPal', `
<div class="frame rel" style="width:940px">
  <div class="chrome"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url">developer.paypal.com › Dashboard › Apps &amp; Credentials</span></div>
  <div class="appbar" style="background:#0070ba">PayPal Developer &nbsp;|&nbsp; Apps &amp; Credentials
    <span style="margin-left:auto;font-size:12px"><span style="background:#005c99;padding:3px 12px;border-radius:12px 0 0 12px">Sandbox</span><span style="background:#003b63;padding:3px 12px;border-radius:0 12px 12px 0">● Live</span></span></div>
  <div class="main rel" style="padding:22px 26px">
    <div class="rel" style="display:inline-block"><span class="btn" style="background:#0070ba">Create App</span><span class="badge" style="top:-12px;left:100px">1</span></div>
    <div class="row" style="margin-top:16px">
      <div class="field rel"><label>App Name</label><div class="input" style="width:260px">CareerPortal</div><span class="badge" style="top:20px;left:270px">2</span></div>
      <div class="field rel"><label>App Type</label><div class="input" style="width:180px">Merchant ▾</div><span class="badge" style="top:20px;left:190px">3</span></div>
    </div>
    <div style="border:1px solid #e3e7ee;border-radius:8px;padding:14px;margin-top:10px;width:700px" class="rel">
      <div style="font-size:13px;font-weight:600;color:#1a2433;margin-bottom:8px">Client Credentials</div>
      <div style="font-size:12.5px" class="mono">Client ID&nbsp;&nbsp;&nbsp;: AeF3…9xQ2 &nbsp;<span class="chip" style="background:#e8f4fd;color:#00527e">Copy</span><br>
      Secret key : ••••••••••••&nbsp;<span class="chip" style="background:#e8f4fd;color:#00527e">Show → Copy</span></div>
      <span class="badge" style="top:36px;left:712px">4</span></div>
    <div style="border:1px solid #e3e7ee;border-radius:8px;padding:14px;margin-top:12px;width:700px" class="rel">
      <div style="font-size:13px;font-weight:600;color:#1a2433;margin-bottom:8px">Webhooks &nbsp;→&nbsp; Add Webhook</div>
      <div style="font-size:12.5px" class="mono">URL: https://yourportal.com/api/webhooks/paypal<br>Event: ☑ PAYMENT.CAPTURE.COMPLETED &nbsp;→&nbsp; Save → copy Webhook ID (WH-…)</div>
      <span class="badge" style="top:36px;left:712px">5</span></div>
  </div>
</div>
<div class="caption">Figure — PayPal developer app (illustrative recreation). ① Create App in the Live tab ② name it ③ type “Merchant” ④ copy Client ID + Secret ⑤ add the webhook for PAYMENT.CAPTURE.COMPLETED and copy the WH- id.</div>`));

/* 8 ─ SendGrid key */
write('fig-sendgrid-key.html', page('SendGrid', `
<div class="frame rel" style="width:940px">
  <div class="chrome"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url">app.sendgrid.com › Settings › API Keys</span></div>
  <div class="appbar" style="background:#1a82e2">SendGrid &nbsp;|&nbsp; Settings · API Keys</div>
  <div class="body2col">
    <div class="sidebar"><div>Dashboard</div><div>Sender Authentication</div><div class="active" style="border-color:#1a82e2;color:#1a82e2">API Keys</div><div>Mail Settings</div></div>
    <div class="main rel">
      <div style="border:1px solid #b9e0c8;background:#effaf2;border-radius:8px;padding:10px 12px;font-size:12.5px;color:#1d6b3a;margin-bottom:14px" class="rel">
        ✔ <b>Sender Authentication complete</b> — your domain shows a green “Verified” badge. Do this first under Settings → Sender Authentication.
        <span class="badge" style="top:12px;right:-13px">1</span></div>
      <div class="rel" style="display:inline-block"><span class="btn" style="background:#1a82e2">Create API Key</span><span class="badge" style="top:-12px;left:130px">2</span></div>
      <div class="row" style="margin-top:14px">
        <div class="field rel"><label>API Key Name</label><div class="input" style="width:280px">career-portal-mailer</div><span class="badge" style="top:20px;left:290px">3</span></div>
        <div class="field rel"><label>API Key Permissions</label><div style="font-size:13px;padding:6px 0">◉ <b>Full Access</b> &nbsp; ○ Restricted &nbsp; ○ Billing</div><span class="badge" style="top:22px;left:250px">4</span></div>
      </div>
      <div class="rel" style="display:inline-block"><span class="btn" style="background:#1a82e2">Create &amp; View</span><span class="badge" style="top:-12px;left:126px">5</span></div>
      <div style="margin-top:14px;border:1px solid #f0c36d;background:#fff9ea;border-radius:8px;padding:12px;font-size:12.5px;color:#7a5b12">
        ⚠ The key (<span class="mono">SG.…</span>) is displayed <b>one time only</b>. Click it to copy, and store it safely before leaving the page.</div>
    </div>
  </div>
</div>
<div class="caption">Figure — SendGrid API key (illustrative recreation). ① verify your sender domain first ② Create API Key ③ name it ④ Full Access ⑤ Create &amp; View, then copy the one-time SG. key.</div>`));

/* 9 ─ Secure handoff flow */
write('fig-handoff.html', page('Handoff', `
<svg width="960" height="330" viewBox="0 0 960 330" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI,Arial">
  <defs><marker id="ar2" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L8,3 L0,6 Z" fill="#5a6675"/></marker></defs>
  <rect x="20" y="60" width="270" height="180" rx="12" fill="#f2f6ff" stroke="#3b6fd4" stroke-width="2"/>
  <text x="155" y="92" text-anchor="middle" font-size="15" font-weight="700" fill="#1d3f8f">1 · You (Administrator)</text>
  <text x="155" y="122" text-anchor="middle" font-size="12.5" fill="#3d4f78">Collect every credential into</text>
  <text x="155" y="141" text-anchor="middle" font-size="12.5" fill="#3d4f78">one .env text block:</text>
  <text x="155" y="166" text-anchor="middle" font-size="11.5" fill="#3d4f78" font-family="Consolas">DATABASE_URL · S3 keys</text>
  <text x="155" y="184" text-anchor="middle" font-size="11.5" fill="#3d4f78" font-family="Consolas">Stripe · PayPal · SendGrid</text>
  <text x="155" y="202" text-anchor="middle" font-size="11.5" fill="#3d4f78" font-family="Consolas">FIELD_ENCRYPTION_KEY</text>
  <text x="155" y="228" text-anchor="middle" font-size="11.5" font-style="italic" fill="#6b7aa0">never email · never WhatsApp</text>
  <line x1="290" y1="150" x2="360" y2="150" stroke="#5a6675" stroke-width="2.5" marker-end="url(#ar2)"/>
  <rect x="365" y="60" width="270" height="180" rx="12" fill="#fef2f4" stroke="#e11d48" stroke-width="2"/>
  <text x="500" y="92" text-anchor="middle" font-size="15" font-weight="700" fill="#9f1239">2 · Self-destructing note</text>
  <text x="500" y="122" text-anchor="middle" font-size="12.5" fill="#7c3c4c">Paste the block into an encrypted</text>
  <text x="500" y="141" text-anchor="middle" font-size="12.5" fill="#7c3c4c">one-time note service</text>
  <text x="500" y="160" text-anchor="middle" font-size="12.5" fill="#7c3c4c">(e.g. a “burn after reading” link).</text>
  <text x="500" y="188" text-anchor="middle" font-size="12.5" fill="#7c3c4c">The service encrypts the text and</text>
  <text x="500" y="206" text-anchor="middle" font-size="12.5" fill="#7c3c4c">produces a single-use link.</text>
  <text x="500" y="228" text-anchor="middle" font-size="11.5" font-style="italic" fill="#b0697c">link dies after first open</text>
  <line x1="635" y1="150" x2="705" y2="150" stroke="#5a6675" stroke-width="2.5" marker-end="url(#ar2)"/>
  <rect x="710" y="60" width="230" height="180" rx="12" fill="#eafaf3" stroke="#12a05f" stroke-width="2"/>
  <text x="825" y="92" text-anchor="middle" font-size="15" font-weight="700" fill="#0b6b3f">3 · Your Developer</text>
  <text x="825" y="122" text-anchor="middle" font-size="12.5" fill="#2c6b4f">Opens the link once,</text>
  <text x="825" y="141" text-anchor="middle" font-size="12.5" fill="#2c6b4f">saves values into the</text>
  <text x="825" y="160" text-anchor="middle" font-size="12.5" fill="#2c6b4f">server's protected .env file</text>
  <text x="825" y="184" text-anchor="middle" font-size="11.5" fill="#2c6b4f" font-family="Consolas">chmod 600 .env</text>
  <text x="825" y="210" text-anchor="middle" font-size="12.5" fill="#2c6b4f">Note self-destructs —</text>
  <text x="825" y="228" text-anchor="middle" font-size="12.5" fill="#2c6b4f">no copy left online.</text>
  <text x="480" y="290" text-anchor="middle" font-size="13" font-weight="600" fill="#5a6675">Credentials travel exactly once, encrypted, over a link that stops existing after it is read.</text>
</svg>
<div class="caption">Figure — The secure hand-off of your credentials file to the deploying developer.</div>`));

/* 10 ─ Deployment phases roadmap */
write('fig-phases.html', page('Phases', `
<svg width="960" height="470" viewBox="0 0 960 470" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI,Arial">
  <line x1="480" y1="30" x2="480" y2="440" stroke="#c9d2de" stroke-width="3"/>
  ${[
    ['1','Lock the doors','Non-root user, SSH keys only, UFW firewall: ports 22/80/443','#3b6fd4'],
    ['2','Install the machinery','Node.js 20, Nginx web server, Certbot certificate tool','#12a05f'],
    ['3','Move the code in','Pull source → npm ci → build the React frontend','#d99c06'],
    ['4','Seal the secrets','Create production .env · chmod 600 — owner-only access','#e11d48'],
    ['5','Make it unkillable','systemd service: auto-restart 5 s after any crash or reboot','#7b5cd6'],
    ['6','Open the front desk','Nginx proxy: domain → local port 4000, 12 MB upload cap','#0e7490'],
    ['7','Turn on encryption','Certbot + Let’s Encrypt: free HTTPS, auto-renewing','#b45309'],
    ['8','Hand over the keys','npm run admin:create → first login → mandatory MFA setup','#0f766e'],
  ].map((p,i)=>{
    const y = 40 + i*52; const left = i%2===0;
    const bx = left? 60:520, tx = left? 250:710;
    return `<circle cx="480" cy="${y+18}" r="17" fill="${p[3]}"/><text x="480" y="${y+23}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#fff">${p[0]}</text>
    <rect x="${bx}" y="${y}" width="380" height="40" rx="8" fill="#f7f9fc" stroke="${p[3]}" stroke-width="1.6"/>
    <text x="${bx+12}" y="${y+17}" font-size="12.8" font-weight="700" fill="${p[3]}">${p[1]}</text>
    <text x="${bx+12}" y="${y+33}" font-size="11.4" fill="#4a5568">${p[2]}</text>`;
  }).join('')}
</svg>
<div class="caption">Figure — The developer's eight deployment phases, in order. Each phase is explained in plain language in the chapter “What Your Developer Actually Does”.</div>`));

/* 11 ─ Terminal: server hardening */
write('fig-terminal.html', page('Terminal', `
<div class="frame" style="width:940px;background:#101418">
  <div class="chrome" style="background:#1c232b;border-color:#2a333d"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="url" style="background:#101418;border-color:#2a333d;color:#8b98a5">ssh — portal@career-portal-vps</span></div>
  <div style="padding:20px 24px;font-family:Consolas,'Courier New',monospace;font-size:13.5px;line-height:1.75;color:#d7e0e9">
<span style="color:#59c27c"># 1 · connect to the new server as root (first time only)</span><br>
<span style="color:#7fb3ff">$</span> ssh root@203.0.113.25<br>
<span style="color:#59c27c"># 2 · create the everyday worker account</span><br>
<span style="color:#7fb3ff">$</span> adduser portal &nbsp;&amp;&amp;&nbsp; usermod -aG sudo portal<br>
<span style="color:#59c27c"># 3 · switch the firewall on — deny everything except SSH + web</span><br>
<span style="color:#7fb3ff">$</span> ufw allow 22 &nbsp;&amp;&amp;&nbsp; ufw allow 80 &nbsp;&amp;&amp;&nbsp; ufw allow 443 &nbsp;&amp;&amp;&nbsp; ufw enable<br>
<span style="color:#8b98a5">Firewall is active and enabled on system startup</span><br>
<span style="color:#59c27c"># 4 · forbid password logins — SSH keys only from now on</span><br>
<span style="color:#7fb3ff">$</span> sudo nano /etc/ssh/sshd_config &nbsp;<span style="color:#8b98a5">→ set “PasswordAuthentication no”</span><br>
<span style="color:#7fb3ff">$</span> sudo systemctl restart ssh<br>
<span style="color:#59c27c"># server is now hardened ✔</span>
  </div>
</div>
<div class="caption">Figure — Phase 1 in the terminal: the four commands that lock down a fresh server. Your developer runs these; you only need to recognise what they mean.</div>`));

/* 12 ─ File flow: which file goes where */
write('fig-fileflow.html', page('FileFlow', `
<svg width="960" height="820" viewBox="0 0 960 820" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI,Arial">
  <defs><marker id="a3" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L8,3 L0,6 Z" fill="#3d4756"/></marker>
  <marker id="a4" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L8,3 L0,6 Z" fill="#12a05f"/></marker></defs>

  <rect x="20" y="14" width="920" height="46" rx="10" fill="#1f3864"/>
  <text x="480" y="43" text-anchor="middle" font-size="17" font-weight="700" fill="#ffffff">Every file and key, in travel order — only TWO things are ever “uploaded”</text>

  <rect x="20" y="80" width="300" height="710" rx="12" fill="#f2f6ff" stroke="#3b6fd4" stroke-width="2"/>
  <text x="170" y="108" text-anchor="middle" font-size="14.5" font-weight="700" fill="#1d3f8f">YOUR COMPUTER</text>
  <text x="170" y="127" text-anchor="middle" font-size="11.5" fill="#5a6a90">F:\\…\\Job-Application-Portal-Improved</text>

  <rect x="640" y="80" width="300" height="710" rx="12" fill="#eafaf3" stroke="#12a05f" stroke-width="2"/>
  <text x="790" y="108" text-anchor="middle" font-size="14.5" font-weight="700" fill="#0b6b3f">THE PLATFORMS</text>
  <text x="790" y="127" text-anchor="middle" font-size="11.5" fill="#4d8a6d">where each item ends up</text>

  <!-- 1 SSH key -->
  <rect x="40" y="150" width="260" height="72" rx="8" fill="#ffffff" stroke="#7c93c9"/>
  <text x="52" y="172" font-size="12.5" font-weight="700" fill="#1d3f8f">📄 id_ed25519.pub</text>
  <text x="52" y="190" font-size="11.3" fill="#4a5a80">the door-key text — one line starting</text>
  <text x="52" y="206" font-size="11.3" fill="#4a5a80" font-family="Consolas">ssh-ed25519 AAAA…</text>
  <rect x="660" y="150" width="260" height="72" rx="8" fill="#ffffff" stroke="#6fbf92"/>
  <text x="672" y="172" font-size="12.5" font-weight="700" fill="#0b6b3f">Hetzner Console → SSH keys box</text>
  <text x="672" y="190" font-size="11.3" fill="#3c7a5c">Step 2 · you copy-paste the text</text>
  <text x="672" y="206" font-size="11.3" fill="#3c7a5c">(no file dialog — just paste)</text>
  <line x1="300" y1="186" x2="655" y2="186" stroke="#3d4756" stroke-width="2.2" marker-end="url(#a3)"/>
  <circle cx="480" cy="186" r="15" fill="#e11d48"/><text x="480" y="191" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">1</text>

  <!-- 2 keys flow BACK -->
  <rect x="660" y="248" width="260" height="118" rx="8" fill="#ffffff" stroke="#6fbf92"/>
  <text x="672" y="270" font-size="12.5" font-weight="700" fill="#0b6b3f">Neon · R2 · Stripe · PayPal · SendGrid</text>
  <text x="672" y="290" font-size="11.3" fill="#3c7a5c">Steps 4–8 · you upload NOTHING here.</text>
  <text x="672" y="307" font-size="11.3" fill="#3c7a5c">Each platform hands you text keys:</text>
  <text x="672" y="325" font-size="10.8" fill="#3c7a5c" font-family="Consolas">DATABASE_URL · S3 keys · sk_live_…</text>
  <text x="672" y="342" font-size="10.8" fill="#3c7a5c" font-family="Consolas">whsec_… · Client ID · SG.…</text>
  <rect x="40" y="270" width="260" height="72" rx="8" fill="#ffffff" stroke="#7c93c9"/>
  <text x="52" y="292" font-size="12.5" font-weight="700" fill="#1d3f8f">🔑 Your password manager</text>
  <text x="52" y="310" font-size="11.3" fill="#4a5a80">collects every copied key,</text>
  <text x="52" y="326" font-size="11.3" fill="#4a5a80">ready for the .env block</text>
  <line x1="655" y1="306" x2="305" y2="306" stroke="#12a05f" stroke-width="2.2" marker-end="url(#a4)"/>
  <circle cx="480" cy="306" r="15" fill="#e11d48"/><text x="480" y="311" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">2</text>

  <!-- 3 env -->
  <rect x="40" y="392" width="260" height="88" rx="8" fill="#fef2f4" stroke="#e11d48"/>
  <text x="52" y="414" font-size="12.5" font-weight="700" fill="#9f1239">🔒 .env — the credentials file</text>
  <text x="52" y="432" font-size="11.3" fill="#7c3c4c">you build it from the .env.example</text>
  <text x="52" y="448" font-size="11.3" fill="#7c3c4c">pattern + the keys from arrow 2</text>
  <text x="52" y="468" font-size="11.3" font-weight="700" fill="#9f1239">NEVER email · NEVER WhatsApp</text>
  <rect x="660" y="392" width="260" height="88" rx="8" fill="#ffffff" stroke="#6fbf92"/>
  <text x="672" y="414" font-size="12.5" font-weight="700" fill="#0b6b3f">Your server → /home/portal/app/.env</text>
  <text x="672" y="432" font-size="11.3" fill="#3c7a5c">Step 9 · travels once, through a</text>
  <text x="672" y="448" font-size="11.3" fill="#3c7a5c">self-destructing encrypted note;</text>
  <text x="672" y="466" font-size="11.3" fill="#3c7a5c">developer saves it on the server</text>
  <line x1="300" y1="436" x2="655" y2="436" stroke="#3d4756" stroke-width="2.2" marker-end="url(#a3)"/>
  <circle cx="480" cy="436" r="15" fill="#e11d48"/><text x="480" y="441" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">3</text>

  <!-- 4 code -->
  <rect x="40" y="506" width="260" height="108" rx="8" fill="#ffffff" stroke="#7c93c9"/>
  <text x="52" y="528" font-size="12.5" font-weight="700" fill="#1d3f8f">📁 The project folder (the code)</text>
  <text x="52" y="547" font-size="11.3" fill="#4a5a80" font-family="Consolas">src\\ · server\\ · public\\ ·</text>
  <text x="52" y="563" font-size="11.3" fill="#4a5a80" font-family="Consolas">package.json · index.html · …</text>
  <text x="52" y="583" font-size="11.3" fill="#4a5a80">skip: node_modules, dist, .git, .env</text>
  <text x="52" y="601" font-size="11.3" fill="#4a5a80">(those are rebuilt or secret)</text>
  <rect x="660" y="506" width="260" height="108" rx="8" fill="#ffffff" stroke="#6fbf92"/>
  <text x="672" y="528" font-size="12.5" font-weight="700" fill="#0b6b3f">Your server → /home/portal/app</text>
  <text x="672" y="547" font-size="11.3" fill="#3c7a5c">Developer Phase 3 · via Git, or</text>
  <text x="672" y="563" font-size="11.3" fill="#3c7a5c">FileZilla (SFTP) drag-and-drop</text>
  <text x="672" y="583" font-size="11.3" fill="#3c7a5c">Then on the server: npm ci +</text>
  <text x="672" y="601" font-size="11.3" fill="#3c7a5c">npm run build rebuild the rest</text>
  <line x1="300" y1="558" x2="655" y2="558" stroke="#3d4756" stroke-width="2.2" marker-end="url(#a3)"/>
  <circle cx="480" cy="558" r="15" fill="#e11d48"/><text x="480" y="563" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">4</text>

  <!-- 5 runtime -->
  <rect x="40" y="640" width="260" height="88" rx="8" fill="#ffffff" stroke="#7c93c9"/>
  <text x="52" y="662" font-size="12.5" font-weight="700" fill="#1d3f8f">📎 Candidate résumés &amp; photos</text>
  <text x="52" y="680" font-size="11.3" fill="#4a5a80">you never touch these —</text>
  <text x="52" y="696" font-size="11.3" fill="#4a5a80">applicants upload them on the</text>
  <text x="52" y="712" font-size="11.3" fill="#4a5a80">live website later</text>
  <rect x="660" y="640" width="260" height="88" rx="8" fill="#ffffff" stroke="#6fbf92"/>
  <text x="672" y="662" font-size="12.5" font-weight="700" fill="#0b6b3f">Cloudflare R2 bucket</text>
  <text x="672" y="680" font-size="11.3" fill="#3c7a5c">the running website stores them</text>
  <text x="672" y="696" font-size="11.3" fill="#3c7a5c">there automatically — the bucket</text>
  <text x="672" y="712" font-size="11.3" fill="#3c7a5c">starts (and stays) hands-off</text>
  <line x1="300" y1="682" x2="655" y2="682" stroke="#3d4756" stroke-width="2.2" stroke-dasharray="7 5" marker-end="url(#a3)"/>
  <circle cx="480" cy="682" r="15" fill="#8b95a4"/><text x="480" y="687" text-anchor="middle" font-size="13" font-weight="700" fill="#fff">5</text>

  <text x="480" y="770" text-anchor="middle" font-size="12.5" font-weight="600" fill="#3d4756">Solid arrows = you / your developer move it once. Dashed = happens automatically, forever.</text>
</svg>`));

console.log('ALL FIGURES WRITTEN');
