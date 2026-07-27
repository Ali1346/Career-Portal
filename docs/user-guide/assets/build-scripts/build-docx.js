// Builds "Career Portal — Zero-to-Live User Guide Manual.docx"
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, AlignmentType,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType, PageBreak,
  TableOfContents, LevelFormat, ExternalHyperlink, VerticalAlign,
} = require('docx');

const IMG = p => path.join(__dirname, '..', 'img', p);

// ---- PNG dimension reader (IHDR) ----
function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}
// content width of A4 page with 1in margins ≈ 6.27in ≈ 602 px @96dpi
const MAXW = 600;
function img(file, maxw = MAXW) {
  const f = IMG(file);
  const { w, h } = pngSize(f);
  const scale = Math.min(1, maxw / w);
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 160, after: 60 },
    children: [new ImageRun({ type: 'png', data: fs.readFileSync(f), transformation: { width: Math.round(w * scale), height: Math.round(h * scale) } })],
  });
}
function caption(text) {
  return new Paragraph({
    alignment: AlignmentType.CENTER, spacing: { after: 220 },
    children: [new TextRun({ text, italics: true, size: 18, color: '5A6675' })],
  });
}

// ---- text helpers ----
const F = 'Calibri';
function h1(t) { return new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 160 }, children: [new TextRun({ text: t })] }); }
function h2(t) { return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 120 }, children: [new TextRun({ text: t })] }); }
function h3(t) { return new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 220, after: 100 }, children: [new TextRun({ text: t })] }); }
function p(runsOrText, opts = {}) {
  const children = typeof runsOrText === 'string' ? [new TextRun({ text: runsOrText, size: 22 })] : runsOrText;
  return new Paragraph({ spacing: { after: 140, line: 300 }, ...opts, children });
}
function r(text, o = {}) { return new TextRun({ text, size: 22, ...o }); }
function bold(text) { return r(text, { bold: true }); }
function mono(text) { return r(text, { font: 'Consolas', size: 20, color: '1F3864' }); }
function bullet(runsOrText) {
  const children = typeof runsOrText === 'string' ? [r(runsOrText)] : runsOrText;
  return new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 80, line: 290 }, children });
}
let stepSeq = 0; // one numbering instance per click-list
function clicks(items) {
  stepSeq++;
  return items.map(it => new Paragraph({
    numbering: { reference: 'steps' + stepSeq, level: 0 },
    spacing: { after: 90, line: 290 },
    children: typeof it === 'string' ? [r(it)] : it,
  }));
}
function codeBlock(lines) {
  return lines.map((ln, i) => new Paragraph({
    shading: { type: ShadingType.CLEAR, fill: 'F2F4F8' },
    spacing: { after: i === lines.length - 1 ? 200 : 0 },
    indent: { left: 280, right: 280 },
    children: [new TextRun({ text: ln === '' ? ' ' : ln, font: 'Consolas', size: 18, color: '24384F' })],
  }));
}
function note(text, fill = 'FFF6E0', color = '7A5B12') {
  return new Paragraph({
    shading: { type: ShadingType.CLEAR, fill },
    spacing: { before: 120, after: 200 }, indent: { left: 220, right: 220 },
    children: [new TextRun({ text, size: 21, color })],
  });
}

// ---- table helper ----
function tbl(headers, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const mk = (txt, head, i) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    shading: head ? { type: ShadingType.CLEAR, fill: '1F3864' } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 70, bottom: 70, left: 110, right: 110 },
    children: [new Paragraph({ spacing: { after: 0 }, children: [new TextRun({ text: txt, size: 19, bold: head, color: head ? 'FFFFFF' : '222B36' })] })],
  });
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'C9D2DE' }, bottom: { style: BorderStyle.SINGLE, size: 4, color: 'C9D2DE' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'C9D2DE' }, right: { style: BorderStyle.SINGLE, size: 4, color: 'C9D2DE' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'DDE3EB' }, insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'DDE3EB' },
    },
    rows: [
      new TableRow({ tableHeader: true, children: headers.map((t, i) => mk(t, true, i)) }),
      ...rows.map(row => new TableRow({ children: row.map((t, i) => mk(t, false, i)) })),
    ],
  });
}
const spacer = () => new Paragraph({ spacing: { after: 200 }, children: [] });
function pageBreak() { return new Paragraph({ children: [new PageBreak()] }); }
function link(text, url) {
  return new ExternalHyperlink({ children: [new TextRun({ text, size: 21, style: 'Hyperlink' })], link: url });
}

// ================= DOCUMENT BODY =================
const body = [];

// ---- COVER ----
body.push(
  new Paragraph({ spacing: { before: 1800, after: 200 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'CAREER PORTAL', size: 30, color: '5A6675', bold: true, characterSpacing: 60 })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new TextRun({ text: 'Zero-to-Live User Guide Manual', size: 64, bold: true, color: '1F3864' })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 500 }, children: [new TextRun({ text: 'Every account to create, every button to click, and every credential to collect — in the exact order you will need them — until your website is live on the internet.', size: 24, color: '4A5568', italics: true })] }),
  img('portal-home.png', 560),
  caption('The finished result: your live Career Portal homepage.'),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 300 }, children: [new TextRun({ text: 'Prepared 19 July 2026 · Companion to “Layman’s Guide to Web Deployment”', size: 20, color: '8B95A4' })] }),
  pageBreak(),
);

// ---- TOC ----
body.push(
  h1('Contents'),
  new TableOfContents('Table of Contents', { hyperlink: true, headingStyleRange: '1-2' }),
  note('In Microsoft Word, right-click this table and choose “Update Field” to fill in the page numbers.', 'EDF2FA', '2B4A79'),
  pageBreak(),
);

// ---- PART I ----
body.push(
  h1('Part I — Understand What You Are Building'),
  h2('1. Your website is a restaurant'),
  p('A modern web application feels abstract, so this manual maps every technical part onto a restaurant business. The comparison holds up remarkably well, and every later chapter reuses it.'),
  bullet([bold('The domain name is the street address. '), r('People type yourportal.com into a browser; the Domain Name System (DNS) turns that name into the numeric address of your server.')]),
  bullet([bold('The server is the rented building. '), r('A virtual private server (VPS) runs in a data centre 24/7 and hosts everything.')]),
  bullet([bold('The frontend is the dining room. '), r('The React pages where candidates browse jobs, fill forms, and track applications.')]),
  bullet([bold('The backend is the kitchen. '), r('A Node.js engine that checks logins, verifies payments, and talks to the database.')]),
  bullet([bold('The database is the store room. '), r('PostgreSQL keeps structured records: accounts, job listings, application states.')]),
  bullet([bold('File storage is the document safe. '), r('Résumés, passport scans and photos live in an isolated storage bucket — never on the web server itself.')]),
  bullet([bold('External APIs are outside contractors. '), r('Stripe and PayPal move money, SendGrid delivers email, WhatsApp Cloud API sends alerts.')]),
  p('Keeping these layers separate is a security feature: if someone uploads a malicious file, it lands in the isolated safe, not in the kitchen.'),
  img('fig-architecture.png'),
  caption('Figure 1 — The complete production architecture and its restaurant counterparts.'),
  h2('2. The shopping list'),
  p('Ordinary shared hosting or WordPress hosting cannot run this application: those services are built for PHP sites and cannot keep a Node.js process alive, open custom ports, or run background services. You need the following five ingredients:'),
  tbl(
    ['#', 'Ingredient', 'Recommended provider', 'Cost (start)'],
    [
      ['1', 'Domain name (.com)', 'Cloudflare Registrar', '$9.77 / year'],
      ['2', 'Virtual private server — 2 vCPU, 4 GB RAM, Ubuntu 24.04', 'Hetzner Cloud (CX23)', '≈ $6.50 / month'],
      ['3', 'PostgreSQL database', 'Runs ON your server (Docker) — Option 1', 'Included'],
      ['4', 'S3-compatible file storage', 'MinIO, ON your server (Docker) — Option 1', 'Included'],
      ['5', 'Payments, email, alerts', 'Stripe · PayPal · SendGrid · WhatsApp', 'Pay per use'],
    ],
    [500, 3300, 2900, 2000],
  ),
  spacer(),
  note('This edition follows the confirmed LOW-COST plan (Option 1): the database and the document safe are not separate purchases — they run as isolated Docker containers on the same rented server. Trade-off accepted with this plan: everything shares one machine, and backups are scheduled copies rather than a provider’s automatic service. The upgrade path to separate providers (Neon, Cloudflare R2) stays open at any time with no rebuild.', 'EDF2FA', '2B4A79'),
  spacer(),
  p([r('Server sizing: the minimum launch spec is 1 vCPU / 2 GB RAM / 25 GB SSD; the comfortable spec is 2 vCPU / 4 GB RAM / 50 GB SSD. Password hashing (scrypt) is deliberately CPU- and memory-hungry — up to 64 MB per login attempt — so the 4 GB option keeps logins fast under load.')]),
  h2('3. The budget'),
  tbl(
    ['Component', 'Low-cost start-up', 'Robust production', 'Notes'],
    [
      ['Domain registration', '$9.77 / yr', '$9.77 / yr', 'Cloudflare wholesale price, no markup'],
      ['Compute server', '$78 / yr', '$288 / yr', 'Hetzner CX23 vs DigitalOcean 2 vCPU/4 GB'],
      ['PostgreSQL database', '$0', '$180 / yr', 'Neon free tier vs managed database'],
      ['File storage (R2)', '$0', '$5 / yr', 'Free tier vs ~300 GB stored'],
      ['Email (SendGrid)', '$0', '$239.40 / yr', 'Free tier vs Essentials 50K plan'],
      ['CDN, DDoS, SSL', '$0', '$0', 'Cloudflare free tier + Let’s Encrypt'],
      ['TOTAL PER YEAR', '$87.77', '$722.17', ''],
    ],
    [2500, 1900, 1900, 3000],
  ),
  spacer(),
  note('✔ CONFIRMED PLAN: the “Low-cost start-up” column (≈ $88 per year) is the plan approved for this deployment. The database and file storage rows cost $0 because both run on the server itself under Option 1.', 'EAF7EF', '1D6B3A'),
  p([r('Payment processors also take a cut of every application fee '), bold('before'), r(' the money reaches you. On a $25 domestic card payment, Stripe deducts $1.03 (you keep $23.97) and PayPal deducts $1.36 (you keep $23.64). On a $100 international payment with currency conversion, Stripe deducts $5.70 and PayPal $8.98. You cannot legally surcharge the customer at checkout, so build these costs into the fee you set.')]),
  pageBreak(),
);

// ---- PART II ----
body.push(
  h1('Part II — The Setup, First Thing First'),
  p([r('Nine steps, in strict order — each step produces something the next step needs. Steps 1–8 are all point-and-click account work '), bold('you'), r(' can do in a browser in an afternoon. Step 9 hands the results to your developer. Keep a password manager open throughout: you will be collecting keys the way a restaurateur collects signed contracts.')]),

  // STEP 0 — FILES
  h2('Step 0 · Know your files — what goes where'),
  p([r('Before clicking anything, settle the biggest layman confusion: '), bold('which file gets uploaded to which platform?'), r(' The honest answer: almost none. Only TWO things are ever uploaded anywhere — the project code folder (your developer does that, near the end) and the credentials file (through a secure link). Every other “file” in this journey is just a line of text you copy from a platform and paste into your password manager. Here is every file on your computer and its destiny:')]),
  tbl(
    ['Order', 'File / item', 'What it is (plain words)', 'Where it goes', 'Who moves it & how'],
    [
      ['1st', 'id_ed25519.pub', 'The “door key” — one line of text', 'Hetzner console → SSH keys box (Step 2)', 'You — copy-paste the text'],
      ['2nd', 'Keys from platforms', 'Text codes each platform hands you', 'Your password manager (Steps 4–8)', 'You — copy each one as it appears'],
      ['3rd', '.env (you create it)', 'The filled-in credentials form', 'Server: /home/portal/app/.env (Step 9)', 'You → developer, via self-destructing link'],
      ['4th', 'Project folder: src, server, public, package.json, index.html…', 'The complete recipe book — the code', 'Server: /home/portal/app (Phase 3)', 'Your developer — Git, or FileZilla drag-and-drop'],
      ['—', '.env.example', 'The blank form the .env copies', 'Stays in the folder — never uploaded', 'Nobody'],
      ['—', 'node_modules folder', 'Installed ingredients (huge)', 'NOWHERE — rebuilt on the server', 'Nobody — npm ci recreates it'],
      ['—', 'dist folder', 'The compiled frontend', 'NOWHERE — rebuilt on the server', 'Nobody — npm run build recreates it'],
      ['auto', 'Candidate résumés & photos', 'Applicants’ documents, later', 'Cloudflare R2 bucket', 'The live website — automatically'],
    ],
    [700, 2200, 2200, 2400, 2400],
  ),
  spacer(),
  img('fig-fileflow.png', 540),
  caption('Figure 0 — The complete file flow. Solid arrows: moved once by a person. Dashed: automatic, forever.'),
  note('Golden rules: nothing is ever manually uploaded to Neon, R2, Stripe, PayPal, SendGrid or Cloudflare — those platforms only GIVE you text keys. The .env file never travels by email or chat. node_modules and dist never travel at all.', 'FDECEC', '9F1239'),

  h3('How the code on your computer reaches the server'),
  p([r('This is the single most common question, so here is the plain answer: '), bold('the project files on your computer never travel directly to the server.'), r(' They take a two-hop journey through GitHub — a free online code vault — and you do not carry them by hand at any point.')]),
  p([bold('Hop 1 — Your computer → GitHub (already done). '), r('Every time the code is saved with a “push”, it uploads to a private GitHub repository. The project already lives there at '), mono('github.com/Ali1346/Career-Portal'), r('. This also means your work survives even if your local hard drive fails.')]),
  p([bold('Hop 2 — GitHub → Server (automatic, during deployment). '), r('The deployment script runs one command on the server — '), mono('git clone https://github.com/Ali1346/Career-Portal.git'), r(' — which pulls the code straight from GitHub onto the server. You never open FileZilla, never drag a folder, never upload the project by hand.')]),
  img('fig-codeflow.png', 470),
  caption('Figure 0b — The two-hop journey: your computer → GitHub → server → live website. Both moves happen for you.'),
  img('github-repo.png', 540),
  caption('Figure 0c — Your project on GitHub (illustrative recreation of github.com/Ali1346/Career-Portal). Open this address in a browser any time to see your own files safely stored online — this is Hop 1, already done.'),
  tbl(
    ['Hop', 'From → To', 'How', 'Who / when'],
    [
      ['1', 'Your computer → GitHub', 'git push', 'Developer — already done, and again after any code change'],
      ['2', 'GitHub → Server', 'git clone (inside the deploy script)', 'Automatic — happens during deployment'],
    ],
    [500, 2800, 2600, 3000],
  ),
  spacer(),
  note('So during deployment you move exactly ONE thing by hand: the client’s keys, pasted into the .env file when the script pauses. The code moves itself. To publish a future change: save it (git push) on your computer, then re-run one line on the server — the server re-pulls the new code from GitHub.', 'EDF2FA', '2B4A79'),

  // STEP 1 — DOMAIN
  h2('Step 1 · Buy your domain name (Cloudflare)'),
  p('Your street address comes first — every later step asks for it. Buy a .com at wholesale price with free lifetime WHOIS privacy (your home address stays out of public databases).'),
  img('cloudflare-registrar.png'),
  caption('Real page: cloudflare.com → Products → Registrar. The search box is where you start.'),
  ...clicks([
    [r('Go to '), mono('dash.cloudflare.com'), r(', create a free account (email + strong password), and sign in.')],
    [r('In the left sidebar click '), bold('Domain Registration → Register Domains'), r('.')],
    [r('Type your desired name (e.g. '), mono('yourportal.com'), r(') and click '), bold('Search'), r('.')],
    [r('Pick the .com result, verify the price (~$9.77/yr), and click '), bold('Add to Cart → Checkout'), r('.')],
    [r('Fill the registrant contact details, switch '), bold('Auto-Renew ON'), r(', confirm '), bold('WHOIS Privacy = Enabled (Free)'), r(', and click '), bold('Purchase'), r('.')],
  ]),
  note('✔ What you now own: a domain name, managed inside the same Cloudflare account you will use for DNS and file storage later.', 'EAF7EF', '1D6B3A'),
  tbl(
    ['Registrar', 'Year 1', 'Renewal', 'Verdict'],
    [
      ['Cloudflare', '$9.77', '$9.77', 'Wholesale price, zero markup — recommended'],
      ['Namesilo', '$11.05', '$11.05', 'Stable flat pricing'],
      ['Porkbun', '$11.08', '$11.08', 'Flat pricing, free extras'],
      ['Namecheap', '$11.28', '$18.48', 'Cheap entry, +64% at renewal'],
      ['GoDaddy', '$0.43', '$24.85', 'Teaser rate, expensive long-term'],
    ],
    [2200, 1500, 1500, 4100],
  ),
  spacer(),

  // STEP 2 — SERVER
  h2('Step 2 · Rent your server (Hetzner Cloud)'),
  p('Now rent the building. You need its public IP address before you can wire up DNS, which is why the server comes second.'),
  img('hetzner-docs-server.png', 490),
  caption('Real pages: Hetzner’s official documentation showing the actual console — the red arrows mark “Servers” in the menu and the “Add Server” button. Source: docs.hetzner.com.'),
  ...clicks([
    [r('Create an account at '), mono('console.hetzner.cloud'), r(' and sign in.')],
    [r('Click '), bold('+ New Project'), r(', name it '), mono('career-portal-prod'), r(', then open it.')],
    [r('Click the red '), bold('Add Server'), r(' button (top right).')],
    [r('Location: pick the region closest to your candidates (e.g. Falkenstein for Europe).')],
    [r('Image: '), bold('Ubuntu 24.04 LTS'), r('.')],
    [r('Type: tab '), bold('Shared vCPU'), r(' → plan '), bold('CX23'), r(' (2 vCPU / 4 GB RAM — matches the comfortable spec).')],
    [r('Networking: keep '), bold('Public IPv4'), r(' ticked.')],
    [r('SSH keys: click '), bold('+ Add SSH key'), r(' and paste your developer’s public key (they get it by running '), mono('cat ~/.ssh/id_ed25519.pub'), r(' on their computer). This replaces passwords entirely.')],
    [r('Name the server '), mono('career-portal-vps'), r(' and click '), bold('Create & Buy Now'), r('.')],
    [r('When the status dot turns green, '), bold('copy the public IPv4 address'), r(' shown next to the server name — Step 3 needs it.')],
  ]),
  img('fig-hetzner-config.png'),
  caption('Figure 2 — The five choices that matter on the “Create a Server” screen (illustrative recreation).'),
  note('✔ What you now own: a running Ubuntu server and its public IP address (something like 203.0.113.25).', 'EAF7EF', '1D6B3A'),

  // STEP 3 — DNS
  h2('Step 3 · Point your domain at your server (DNS)'),
  p('Connect street address to building. Two records in Cloudflare’s DNS panel and the whole internet knows where yourportal.com lives — with Cloudflare’s DDoS shield in front of it.'),
  img('fig-dns-record.png'),
  caption('Figure 3 — The two DNS records, exactly as filled in (illustrative recreation).'),
  ...clicks([
    [r('In the Cloudflare dashboard, click your domain, then the '), bold('DNS'), r(' icon in the left menu.')],
    [r('Click '), bold('+ Add record'), r('. Set Type = '), mono('A'), r(', Name = '), mono('@'), r(', IPv4 address = your server IP from Step 2.')],
    [r('Leave Proxy status '), bold('Proxied (orange cloud ON)'), r(' — this hides your server’s real IP and filters attacks. Click '), bold('Save'), r('.')],
    [r('Click '), bold('+ Add record'), r(' again. Type = '), mono('CNAME'), r(', Name = '), mono('www'), r(', Target = '), mono('@'), r(', proxy ON, '), bold('Save'), r('.')],
  ]),
  note('✔ What you now own: yourportal.com and www.yourportal.com both route to your server through Cloudflare’s protective network.', 'EAF7EF', '1D6B3A'),

  // STEP 4 — DATABASE (Option 1: on-server Docker)
  h2('Step 4 · Your database — nothing to buy (it lives on your server)'),
  p([r('The store room. Under the confirmed low-cost plan there is '), bold('no database account to create and nothing to sign up for'), r(': PostgreSQL runs inside an isolated container (Docker) on the same server you rented in Step 2. Your developer starts it with one command in Part III, and the application creates its own tables on first boot — no manual database work, ever.')]),
  p([r('Your only job in this step is to invent one strong password. It locks the database’s internal door on the server. Generate a long random one in your password manager and save it as '), mono('POSTGRES_PASSWORD'), r(' — it goes into the credentials form in Step 9.')]),
  note('⚠ Accepted trade-off of Option 1: there is no provider running automatic backups for you. Instead, the server makes a scheduled nightly copy of the database (your developer sets this up in Part III), and you should download that backup file monthly to your own computer. If you later want provider-managed automatic backups, the upgrade is Neon (neon.tech) — one signed-up account and one changed line, no rebuild.', 'FFF6E0', '7A5B12'),
  note('✔ What you now own: one strong POSTGRES_PASSWORD in your password manager. That is your entire database setup.', 'EAF7EF', '1D6B3A'),

  // STEP 5 — FILE STORAGE (Option 1: MinIO on-server)
  h2('Step 5 · The document safe — nothing to buy (it lives on your server too)'),
  p([r('Candidate résumés, passport scans and photos go into an isolated storage vault with its own keys. Under the low-cost plan this vault is '), bold('MinIO'), r(' — free, open-source software that behaves exactly like Amazon’s famous S3 storage, running as its own locked container on your server. The website talks to it with the same security rules as a paid cloud bucket: separate keys, random file names, never inside the public web area.')]),
  p([r('As with the database, your only job is one strong password. Generate it in your password manager and save it as '), mono('MINIO_ROOT_PASSWORD'), r(' — it also goes into the Step 9 form. The uploads bucket ('), mono('portal-uploads'), r(') is created automatically the first time the stack starts.')]),
  note('⚠ Accepted trade-off of Option 1: documents live on the same machine as everything else, protected by the nightly backup copy rather than a cloud provider’s redundancy. The upgrade path is Cloudflare R2 (free tier, zero download fees) — one account and four changed lines, no rebuild.', 'FFF6E0', '7A5B12'),
  note('✔ What you now own: one strong MINIO_ROOT_PASSWORD in your password manager. That is your entire file-storage setup.', 'EAF7EF', '1D6B3A'),

  // STEP 6 — STRIPE
  h2('Step 6 · Accept card payments (Stripe)'),
  p('The first outside contractor: Stripe processes candidates’ card payments (2.9% + $0.30 domestic). You will collect two secrets — an API key and a webhook signing secret. The webhook is how Stripe rings your kitchen’s bell when a payment succeeds; the signing secret proves the ring is genuine and not a fraudster.'),
  img('stripe-login.png', 560),
  caption('Real page: dashboard.stripe.com — create your account here, then complete the business verification Stripe asks for.'),
  ...clicks([
    [r('Create your account at '), mono('dashboard.stripe.com'), r(' and complete business verification. Use the '), bold('Test mode'), r(' toggle (top right) first if you want to rehearse — repeat these steps in '), bold('Live mode'), r(' for real payments.')],
    [r('Click '), bold('Developers → API keys'), r(' and copy the '), bold('Secret key'), r(' ('), mono('sk_live_…'), r(').')],
    [r('Click '), bold('Developers → Webhooks → Add destination'), r('.')],
    [r('Endpoint URL: '), mono('https://yourportal.com/api/webhooks/stripe'), r(' (your real domain from Step 1).')],
    [r('Click '), bold('+ Select events'), r(', tick '), mono('checkout.session.completed'), r(' and '), mono('checkout.session.async_payment_succeeded'), r(' (exactly these two — they are the signals this application listens for), then '), bold('Create destination'), r('.')],
    [r('Open the new endpoint, click '), bold('Reveal'), r(' under “Signing secret”, and copy the '), mono('whsec_…'), r(' value.')],
  ]),
  img('fig-stripe-webhook.png'),
  caption('Figure 6 — The webhook destination form, filled in (illustrative recreation).'),
  img('stripe-docs-keys.png', 560),
  caption('Real page: Stripe’s documentation on API keys — the key types you will see in your own dashboard. Source: docs.stripe.com/keys.'),
  note('✔ What you now own: sk_live_… secret key + whsec_… webhook secret.', 'EAF7EF', '1D6B3A'),

  // STEP 7 — PAYPAL
  h2('Step 7 · Accept PayPal payments'),
  p('Second contractor: PayPal (2.99–3.49% + $0.49). Same pattern as Stripe — an app with credentials, plus a webhook with an ID.'),
  img('paypal-dev.png', 560),
  caption('Real page: developer.paypal.com — log in with your PayPal Business account and open the Developer Dashboard.'),
  ...clicks([
    [r('Sign in at '), mono('developer.paypal.com'), r(' with your PayPal '), bold('Business'), r(' account and open '), bold('Apps & Credentials'), r('.')],
    [r('Select the '), bold('Live'), r(' environment tab (use Sandbox to rehearse).')],
    [r('Click '), bold('Create App'), r(', name it '), mono('CareerPortal'), r(', type '), bold('Merchant'), r(', click '), bold('Create App'), r('.')],
    [r('Under Client Credentials click '), bold('Show'), r(' and copy the '), bold('Client ID'), r(' and '), bold('Secret'), r('.')],
    [r('Scroll to Webhooks → '), bold('Add Webhook'), r('. URL: '), mono('https://yourportal.com/api/webhooks/paypal'), r('.')],
    [r('Tick the event '), mono('PAYMENT.CAPTURE.COMPLETED'), r(', click '), bold('Save'), r(', and copy the '), bold('Webhook ID'), r(' ('), mono('WH-…'), r(').')],
  ]),
  img('fig-paypal-app.png'),
  caption('Figure 7 — PayPal app creation and webhook, in one view (illustrative recreation).'),
  note('✔ What you now own: PayPal Client ID, Client Secret, and Webhook ID.', 'EAF7EF', '1D6B3A'),

  // STEP 8 — SENDGRID
  h2('Step 8 · Deliver emails reliably (SendGrid)'),
  p('Password resets, verification links and notifications must not land in spam. SendGrid is the mail contractor; its free tier covers a small portal. One prerequisite matters: verify your sending domain first, or every message risks the junk folder.'),
  ...clicks([
    [r('Create an account at '), mono('sendgrid.com'), r(' and sign in.')],
    [r('Go to '), bold('Settings → Sender Authentication'), r(' and complete '), bold('Domain Authentication'), r(' — SendGrid shows a few DNS records; add them in your Cloudflare DNS panel (exactly like Step 3) and wait for the green “Verified” badge.')],
    [r('Go to '), bold('Settings → API Keys'), r(' and click '), bold('Create API Key'), r('.')],
    [r('Name: '), mono('career-portal-mailer'), r('. Permissions: '), bold('Full Access'), r('. Click '), bold('Create & View'), r('.')],
    [r('Click the key once to copy it ('), mono('SG.…'), r(') — it is shown a single time. Also note the verified sender address you will use as '), mono('EMAIL_FROM'), r('.')],
  ]),
  img('fig-sendgrid-key.png'),
  caption('Figure 8 — Sender verification first, then the one-time API key (illustrative recreation).'),
  note('✔ What you now own: an SG.… API key and a verified sender address.', 'EAF7EF', '1D6B3A'),

  // STEP 8½ — WHATSAPP (optional)
  h2('Step 8½ · WhatsApp alerts (optional — can be added after launch)'),
  p([r('Candidates are already notified by email from day one. WhatsApp messages are an optional extra, and Meta’s approval process is the slowest step in this whole manual (allow up to a week) — which is why the website is designed to launch without it and switch it on later with no downtime.')]),
  ...clicks([
    [r('Create a (free) Meta developer account at '), mono('developers.facebook.com'), r(' and click '), bold('My Apps → Create App'), r(' — choose the '), bold('Business'), r(' type.')],
    [r('In the app dashboard, add the '), bold('WhatsApp'), r(' product. Meta assigns a test number immediately; for production, link your real business WhatsApp number.')],
    [r('From the WhatsApp → '), bold('API Setup'), r(' page, copy the '), bold('Access token'), r(' and the '), bold('Phone number ID'), r(' — these are the two values named '), mono('WHATSAPP_ACCESS_TOKEN'), r(' and '), mono('WHATSAPP_PHONE_NUMBER_ID'), r(' in Step 9.')],
    [r('Submit your message templates (application received / accepted / rejected) for Meta review under '), bold('Message Templates'), r(' — business-initiated messages require approved templates.')],
  ]),
  note('✔ What you now own (optional): a Meta access token and phone number ID. Leave both lines empty in Step 9 to launch without WhatsApp — the site logs the messages instead of sending them and email notifications still go out.', 'EAF7EF', '1D6B3A'),

  // STEP 9 — HANDOFF
  h2('Step 9 · Hand the keys to your developer — securely'),
  p('You now hold every credential the application needs. They travel to your developer exactly once, encrypted, via a self-destructing note — never by email, WhatsApp, or chat, where copies live forever.'),
  img('fig-handoff.png'),
  caption('Figure 9 — The secure hand-off: one encrypted, single-use link.'),
  p([r('First, generate the one credential no service gives you — the field-encryption key that scrambles candidate ID numbers inside the database. On any computer with Node.js, run:')]),
  ...codeBlock(['node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"']),
  note('⚠ Store FIELD_ENCRYPTION_KEY in your password manager as well. If this key is ever lost, every encrypted candidate ID already in the database becomes permanently unreadable — no one, including your developer, can recover the data.', 'FDECEC', '9F1239'),
  p('Then assemble the full credentials block in a plain text editor, filling in everything you collected:'),
  ...codeBlock([
    '# ── Core settings ─────────────────────────────',
    'NODE_ENV=production',
    'PORT=4000',
    'HOST=127.0.0.1',
    'APP_ORIGIN=https://yourportal.com',
    'TRUST_PROXY=true',
    'APPLICATION_FEE_USD=25.00   (must include the two decimals)',
    '',
    '# ── Secrets you generated ─────────────────────',
    'FIELD_ENCRYPTION_KEY=  (from the command above)',
    '',
    '# ── Steps 4 & 5 · On-server database + storage (Option 1) ──',
    '#   Just the two passwords you invented; the container',
    '#   addresses are wired automatically by the developer.',
    'POSTGRES_PASSWORD=  (your strong database password)',
    'MINIO_ROOT_PASSWORD=  (your strong storage password)',
    '',
    '# ── Step 6 · Stripe ───────────────────────────',
    'STRIPE_SECRET_KEY=  (sk_live_…)',
    'STRIPE_WEBHOOK_SECRET=  (whsec_…)',
    '',
    '# ── Step 7 · PayPal ───────────────────────────',
    'PAYPAL_ENV=live',
    'PAYPAL_CLIENT_ID=',
    'PAYPAL_CLIENT_SECRET=',
    'PAYPAL_WEBHOOK_ID=  (WH-…)',
    '',
    '# ── Step 8 · SendGrid ─────────────────────────',
    'SENDGRID_API_KEY=  (SG.…)',
    'EMAIL_FROM=  (your verified sender address)',
    '',
    '# ── Step 8½ · WhatsApp alerts (optional) ──────',
    'WHATSAPP_ACCESS_TOKEN=   (from Meta — or leave empty)',
    'WHATSAPP_PHONE_NUMBER_ID=   (from Meta — or leave empty)',
  ]),
  ...clicks([
    [r('Paste the completed block into an encrypted, single-use “burn after reading” note service.')],
    [r('Send the generated link to your developer through any channel — the link only works once.')],
    [r('Confirm your developer received and saved it; the note has already destroyed itself.')],
  ]),
  note('✔ Your part is done. Everything from here is performed by your developer on the server — Part III explains what they are doing so you can follow along.', 'EAF7EF', '1D6B3A'),
  pageBreak(),
);

// ---- PART III ----
body.push(
  h1('Part III — What Your Developer Actually Does'),
  p('You do not need to run any of this — but being able to read it protects you. Eight phases, always in this order:'),
  img('fig-phases.png'),
  caption('Figure 10 — The eight deployment phases at a glance.'),
  h2('Phases 1–2 · Lock the doors, install the machinery'),
  p([r('The developer connects over SSH, creates a dedicated worker account named '), mono('portal'), r(' (so nothing runs as the all-powerful root user), and switches on the UFW firewall — every network door is closed except 22 (SSH), 80 (HTTP) and 443 (HTTPS). Password logins are disabled outright: keys only, so automated break-in bots have nothing to guess. Then Docker (the container engine that will run the application, the database and the document safe as three isolated boxes), Nginx and Certbot are installed from official sources.')]),
  img('fig-terminal.png'),
  caption('Figure 11 — Phase 1 in the terminal: the server-hardening commands.'),
  h2('Phases 3–4 · Move the code in, seal the secrets'),
  p([r('The source code is pulled into '), mono('/home/portal/app'), r(' — this is file movement #4 from Step 0, the only moment the project folder travels, and your developer handles it. Dependencies are then installed against the project lockfile, and the React frontend is compiled into optimised static files. Your credentials from Step 9 become the server’s '), mono('.env'), r(' file, locked with '), mono('chmod 600'), r(' so only the portal account can read it. '), mono('NODE_ENV=production'), r(' switches on strict cookie security; '), mono('TRUST_PROXY=true'), r(' lets the rate-limiter see real visitor addresses through Nginx.')]),
  h2('Phases 5–6 · Make it unkillable, open the front desk'),
  p([r('One command — '), mono('docker compose -f docker-compose.prod.yml up -d --build'), r(' — builds and starts all three containers: the application, PostgreSQL, and MinIO. Docker’s '), mono('restart: unless-stopped'), r(' policy revives any of them within seconds of a crash and after every server reboot. Nginx is configured to forward public traffic for your domain to the private application on port 4000, with uploads capped at 12 MB. The database and storage containers are not reachable from the internet at all — only the application can talk to them.')]),
  p([r('The developer also schedules the Option 1 backup: a nightly cron job that copies the entire database to a compressed file ('), mono('docker exec portal-postgres pg_dump -U portal portal | gzip > backups/portal-$(date +%F).sql.gz'), r(') and keeps the last 14 copies. This is the scheduled protection that replaces a managed provider’s automatic backups.')]),
  h2('Phase 7 · Turn on encryption (HTTPS)'),
  p('Certbot contacts Let’s Encrypt, proves your domain ownership automatically, installs free SSL certificates, and rewrites the Nginx config so every visit is forced onto encrypted HTTPS. Certificates renew themselves.'),
  img('certbot.png', 560),
  caption('Real page: certbot.eff.org — the free tool behind your padlock icon.'),
  h2('Phase 8 · Hand over the keys'),
  p([r('The developer runs the one-time bootstrap command on the server:')]),
  ...codeBlock(['docker exec portal-app npm run admin:create -- admin@yourportal.com "a-strong-password"']),
  p([r('You then sign in at '), mono('https://yourportal.com/admin'), r(', complete the '), bold('mandatory multi-factor authentication (MFA) setup'), r(' with an authenticator app, set the application fee, and switch the Stripe and PayPal gateways to live. Your portal is now open for business.')]),
  pageBreak(),
);

// ---- PART IV ----
body.push(
  h1('Part IV — Your Live Website'),
  p('What the world sees when everything above is done:'),
  img('portal-home.png', 560),
  caption('The public homepage — candidates browse open roles and start an application.'),
  img('portal-login.png', 560),
  caption('Candidate sign-in — applications are tied to verified accounts.'),
  img('portal-status.png', 560),
  caption('Status tracking — every applicant gets a private APP-2026-… reference number.'),
  h2('Day-2 checklist'),
  bullet('Log in as admin weekly; review new applications and payment reconciliation.'),
  bullet('Keep the FIELD_ENCRYPTION_KEY and admin MFA backup codes in your password manager — losing either is unrecoverable.'),
  bullet('Renewals are automatic (domain auto-renew, Let’s Encrypt, subscriptions) — just keep the payment card on the Cloudflare and Hetzner accounts valid.'),
  bullet([bold('Backups (Option 1 duty): '), r('the server makes a nightly database copy automatically; once a month, download the newest file from the server’s backups folder to your own computer (your developer shows you the one-click way). This is the price of the low-cost plan — treat it like locking the shop at night.')]),
  bullet('If traffic grows, upgrade the Hetzner plan — or move the database to Neon and files to Cloudflare R2 (the Option 2 upgrade path; a one-evening change, no rebuild).'),
  pageBreak(),
);

// ---- APPENDICES ----
body.push(
  h1('Appendix A — Video Walkthroughs'),
  p('Four tutorials that visually demonstrate the same stack. Timestamps map each video to this manual.'),
  h3('A1 · Self-Host Next.js & PostgreSQL on a VPS — Coding in Flow'),
  p([link('youtube.com/watch?v=2T_Dx7YgBFw', 'https://www.youtube.com/watch?v=2T_Dx7YgBFw')]),
  bullet('07:57 server selection (→ Step 2) · 10:50 SSH hardening (→ Phase 1) · 25:34 PostgreSQL (ours runs in Docker — same idea) · 35:43 Nginx (→ Phase 6) · 41:44 process manager (Docker restart policy does this for us) · 46:57 domain + SSL (→ Step 3, Phase 7)'),
  h3('A2 · Deploy Node API with Nginx on a VPS — Chai aur Code'),
  p([link('youtube.com/watch?v=C8nr_yiQXNU', 'https://www.youtube.com/watch?v=C8nr_yiQXNU')]),
  bullet('01:17 Node runtime (→ Phase 2) · 02:15 app directory (→ Phase 3) · 06:14 PM2 daemon (→ Phase 5) · 09:15 Nginx proxy — ours targets port 4000 (→ Phase 6) · 11:43 config validation'),
  h3('A3 · Full-Stack Deploy on DigitalOcean — Lester Fernandez'),
  p([link('youtube.com/watch?v=3nEAmUdAPV4', 'https://www.youtube.com/watch?v=3nEAmUdAPV4')]),
  bullet('01:59 trust proxy (→ Phase 4) · 07:38 Ubuntu VM (→ Step 2) · 09:49 DNS delegation (→ Step 3) · 14:06 DB user (our Docker setup automates this) · 18:42 Nginx (→ Phase 6) · 21:04 Certbot (→ Phase 7)'),
  h3('A4 · Coolify on Hetzner, Step by Step — Akram digispruce'),
  p([link('youtube.com/watch?v=rtYhj9v3k_s', 'https://www.youtube.com/watch?v=rtYhj9v3k_s')]),
  bullet('00:18 Hetzner server (→ Step 2) · 04:57–09:36 SSH keys & hardening (→ Step 2, Phase 1) · 13:55 domains (→ Step 3) · 16:31 automatic SSL proxy (alternative to Phase 6–7) · 18:15 Hetzner firewall console'),
  spacer(),
  h1('Appendix B — Sources & Image Credits'),
  p('Live-page screenshots captured 19 July 2026 from: cloudflare.com, neon.com, docs.hetzner.com, dashboard.stripe.com, docs.stripe.com, developer.paypal.com, certbot.eff.org, and the Career Portal production build. Vendor pages and their contents are the property of their respective owners; screenshots are included for instructional reference. Figures labelled “illustrative recreation” were drawn for this manual and mirror each vendor’s interface at the time of writing — exact layouts may drift as vendors update their dashboards, but the sequence of actions remains the guide.'),
  p([r('Pricing sources: Hetzner June 2026 price restructuring (wz-it.com, northflank.com, hetzner.com pressroom) · Neon 2026 pricing (neon.com/pricing, vela.simplyblock.io) · Cloudflare R2 pricing (egresscost.com, mecanik.dev) · SendGrid tiers (saaspricepulse.com) · Stripe fees (docs.stripe.com) · PayPal fees (paypal.com merchant fee schedule).')]),
);

// ================= BUILD =================
const stepNumbering = [];
for (let i = 1; i <= stepSeq; i++) {
  stepNumbering.push({
    reference: 'steps' + i,
    levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 520, hanging: 340 } } } }],
  });
}

const doc = new Document({
  creator: 'Career Portal Team',
  title: 'Career Portal — Zero-to-Live User Guide Manual',
  description: 'Step-by-step, click-by-click deployment manual with screenshots and figures',
  styles: {
    default: {
      document: { run: { font: F, size: 22, color: '222B36' } },
      heading1: { run: { font: F, size: 34, bold: true, color: '1F3864' }, paragraph: { spacing: { before: 360, after: 160 } } },
      heading2: { run: { font: F, size: 27, bold: true, color: '2E5AA8' }, paragraph: { spacing: { before: 300, after: 120 } } },
      heading3: { run: { font: F, size: 23, bold: true, color: '3D4756' }, paragraph: { spacing: { before: 220, after: 100 } } },
    },
  },
  numbering: {
    config: [
      { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 420, hanging: 240 } } } }] },
      ...stepNumbering,
    ],
  },
  features: { updateFields: true },
  sections: [{
    properties: { page: { margin: { top: 1200, bottom: 1200, left: 1300, right: 1300 } } },
    children: body,
  }],
});

Packer.toBuffer(doc).then(buf => {
  const out = path.join(__dirname, '..', '..', 'Career Portal - Zero-to-Live User Guide Manual.docx');
  fs.writeFileSync(out, buf);
  console.log('WROTE', out, buf.length, 'bytes');
});
