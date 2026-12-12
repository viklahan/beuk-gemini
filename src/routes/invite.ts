import { Router } from 'express';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import type { Mailer } from '../mailer.js';
import { requireAdmin } from '../housekeeping/admin.js';
import { firstNameOf, inviteEmail, inviteHtml } from '../email/invite.js';
import { betaInviteEmail, betaInviteHtml, cleanInviteLink, type BetaInvite } from '../email/beta-invite.js';
import { bookForReadingLink, readingToken, type LinkedBook } from '../shares/link-book.js';
import { escText, htmlLangAttrs, jsString, pickLang, t } from '../i18n/server.js';
import { escapeHtml as esc } from '../email/layout.js';

/**
 * Owner-only invite sender. The whole surface sits behind requireAdmin, so
 * a non-admin (anonymous or ordinary writer) gets a plain 404 — the tool
 * does not reveal that it exists. Admin is granted only by the CLI on the
 * server, so this is "my eyes only" by construction.
 *
 *   GET  /account/invite       the form (which invite, name + email, preview, send)
 *   GET  /api/invite/preview   the email rendered for the browser (URL logo)
 *   POST /api/invite           send one personalised invite via the mailer
 *
 * The page sends two invitations. `kind` picks one (the form's choice, the
 * preview's ?kind= and the POST's "kind"); anything but "beta" is the
 * founding-reader invitation, as before there was a choice:
 *   founding   to try Beuk; the button opens the site (src/email/invite.ts)
 *   beta       to read a book; the button opens `link`, a URL the owner
 *              pasted (src/email/beta-invite.ts). The link is parsed and
 *              sent in its encoded form (cleanInviteLink). When it is one
 *              of this server's reading links (/read/<token>), the book's
 *              cover, title and author go with it (src/shares/link-book.ts);
 *              a reading link that is unknown here, closed or expired is
 *              refused, so a dead link is never sent.
 *
 * Sending goes through the app's configured mailer, which in production is
 * the owner's own Gmail (SMTP_URL). There is no table: a few hand-sent
 * invites need no ledger.
 *
 * The page's words are src/i18n/site/invite.json; the email's, email-invite.json.
 * The page picks its language like every server page (pickLang); the preview
 * and the send stay English until a language is chosen for the email itself.
 * The sent line ('Sent to … is in.') is joined in the script and stays English.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The features (src/i18n/site/) the invite page reads. */
export const INVITE_PAGE_FEATURES = ['invite', 'email-invite'] as const;

export function invitePage(_config: Config, lang = 'en'): string {
  return `<!doctype html>
<html ${htmlLangAttrs(lang)}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escText(t(lang, 'invite.page.title'))} — Beuk</title>
<style>
  :root{color-scheme:light;--bg:#f8f4e9;--card:#fffdf4;--ink:#22333a;--muted:#5d6d66;--accent:#14607a;--amber:#a87e2c;--line:#d5dcc9;}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font-family:Karla,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.55;padding:40px 16px;}
  main{max-width:640px;margin:0 auto;}
  h1{font-family:Georgia,"Times New Roman",serif;font-size:28px;margin:0 0 6px;}
  .sub{color:var(--muted);margin:0 0 24px;}
  form{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:24px;}
  label{display:block;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:0 0 6px;}
  input,textarea{width:100%;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink);padding:11px 13px;font-size:16px;font-family:inherit;margin-bottom:16px;}
  textarea{resize:vertical;min-height:72px;line-height:1.5;}
  input:focus,textarea:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:transparent;}
  .row{display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;}
  button{font:inherit;font-weight:700;cursor:pointer;border-radius:999px;padding:12px 22px;border:1px solid var(--accent);}
  .send{background:var(--accent);color:#f4fbfa;}
  .ghost{background:transparent;color:var(--accent);}
  button:disabled{opacity:.55;cursor:default;}
  .msg{margin:16px 0 0;font-size:14px;min-height:1.2em;}
  .msg.ok{color:#176a4a;}
  .msg.err{color:#a8372c;}
  iframe{width:100%;height:760px;border:1px solid var(--line);border-radius:12px;margin-top:20px;background:#fff;display:none;}
  .note{color:var(--muted);font-size:13px;margin-top:14px;}
  fieldset{border:0;padding:0;margin:0 0 16px;}
  legend{padding:0;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:0 0 8px;}
  .kinds{display:flex;gap:10px;flex-wrap:wrap;}
  .kinds label{display:flex;align-items:center;gap:8px;margin:0;padding:9px 16px;border:1px solid var(--line);border-radius:999px;background:#fff;color:var(--ink);font-size:15px;font-weight:400;letter-spacing:0;text-transform:none;cursor:pointer;}
  .kinds input{width:auto;margin:0;padding:0;accent-color:var(--accent);}
  .hint{color:var(--muted);font-size:13px;margin:-8px 0 16px;}
  [hidden]{display:none!important;}
</style>
</head>
<body>
<main>
  <h1>${escText(t(lang, 'invite.page.heading'))}</h1>
  <p class="sub">${escText(t(lang, 'invite.page.sub'))}</p>
  <form id="f" autocomplete="off">
    <fieldset>
      <legend>${escText(t(lang, 'invite.page.kind'))}</legend>
      <div class="kinds">
        <label><input type="radio" name="kind" value="founding" checked> ${escText(t(lang, 'invite.page.kindFounding'))}</label>
        <label><input type="radio" name="kind" value="beta"> ${escText(t(lang, 'invite.page.kindBeta'))}</label>
      </div>
    </fieldset>
    <div id="beta" hidden>
      <label for="link">${escText(t(lang, 'invite.page.link'))}</label>
      <input id="link" name="link" type="url" inputmode="url" spellcheck="false" placeholder="${esc(t(lang, 'invite.page.linkPlaceholder'))}">
      <p class="hint">${escText(t(lang, 'invite.page.linkHint'))}</p>
    </div>
    <label for="name">${escText(t(lang, 'invite.page.name'))}</label>
    <input id="name" name="name" type="text" placeholder="${esc(t(lang, 'invite.page.namePlaceholder'))}" required>
    <label for="email">${escText(t(lang, 'invite.page.email'))}</label>
    <input id="email" name="email" type="email" placeholder="${esc(t(lang, 'invite.page.emailPlaceholder'))}" required>
    <label for="message">${escText(t(lang, 'invite.page.message'))}</label>
    <textarea id="message" name="message" rows="3" placeholder="${esc(t(lang, 'invite.page.messagePlaceholder'))}"></textarea>
    <div class="row">
      <button type="button" class="ghost" id="preview">${escText(t(lang, 'invite.page.preview'))}</button>
      <button type="submit" class="send" id="send">${escText(t(lang, 'invite.page.send'))}</button>
    </div>
    <p class="msg" id="msg" role="status" aria-live="polite"></p>
    <p class="note">${t(lang, 'invite.page.noteHtml')}</p>
  </form>
  <iframe id="pv" title="${esc(t(lang, 'invite.page.previewTitle'))}"></iframe>
</main>
<script>
  var f=document.getElementById('f'),nameEl=document.getElementById('name'),emailEl=document.getElementById('email'),msgEl=document.getElementById('message'),
      msg=document.getElementById('msg'),send=document.getElementById('send'),previewBtn=document.getElementById('preview'),pv=document.getElementById('pv');
  var linkEl=document.getElementById('link'),betaEl=document.getElementById('beta');
  function say(t,cls){msg.textContent=t;msg.className='msg '+(cls||'');}
  function kind(){return f.elements['kind'].value==='beta'?'beta':'founding';}
  function showKind(){betaEl.hidden=kind()!=='beta';pv.style.display='none';say('');}
  Array.prototype.forEach.call(f.elements['kind'],function(r){r.addEventListener('change',showKind);});
  showKind();
  previewBtn.addEventListener('click',function(){
    var n=(nameEl.value||${jsString(t(lang, 'email.invite.there'))}).trim(), k=kind(), link=linkEl.value.trim();
    if(k==='beta'&&!link){say(${jsString(t(lang, 'invite.page.addLink'))},'err');return;}
    say('');
    pv.src='/api/invite/preview?name='+encodeURIComponent(n)+'&message='+encodeURIComponent(msgEl.value||'')
      +(k==='beta'?'&kind=beta&link='+encodeURIComponent(link):'');
    pv.style.display='block';
  });
  f.addEventListener('submit',function(e){
    e.preventDefault();
    var name=nameEl.value.trim(), email=emailEl.value.trim(), message=msgEl.value.trim(), k=kind(), link=linkEl.value.trim();
    if(k==='beta'&&!link){say(${jsString(t(lang, 'invite.page.addLink'))},'err');return;}
    if(!name){say(${jsString(t(lang, 'invite.page.addName'))},'err');return;}
    if(!email){say(${jsString(t(lang, 'invite.page.addEmail'))},'err');return;}
    send.disabled=true;say(${jsString(t(lang, 'invite.page.sending'))});
    fetch('/api/invite',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(k==='beta'?{kind:'beta',name:name,email:email,message:message,link:link}:{name:name,email:email,message:message})})
      .then(function(r){return r.json().then(function(b){return {ok:r.ok,b:b};});})
      .then(function(res){
        if(res.ok&&res.b&&res.b.ok){nameEl.value='';emailEl.value='';msgEl.value='';pv.style.display='none';say('Sent to '+email+'. '+name+' is in. ✦'+(res.b.note?' '+res.b.note:''),'ok');}
        else{say((res.b&&res.b.error)||${jsString(t(lang, 'invite.page.notSent'))},'err');}
      })
      .catch(function(){say(${jsString(t(lang, 'invite.page.offline'))},'err');})
      .then(function(){send.disabled=false;});
  });
</script>
</body>
</html>`;
}

/** What a beta invite's link turned out to be: the invitation to send, the
 *  book's cover when there is one, and a line for the owner when the email
 *  goes without a cover they might expect. Or why nothing can be sent. */
type BetaLink =
  | { ok: true; invite: BetaInvite; cover: LinkedBook['cover']; note: string | null }
  | { ok: false; error: string };

async function betaLink(db: Db, config: Config, rawLink: string, message: string, now: Date): Promise<BetaLink> {
  const link = cleanInviteLink(rawLink);
  if (!link) return { ok: false, error: 'A full link is required, starting with https://.' };
  const book = await bookForReadingLink(db, config.appBaseUrl, link, now);
  if (!book) {
    // A /read link of this server that opens nothing would send a dead link.
    if (readingToken(config.appBaseUrl, link)) return { ok: false, error: 'That reading link is not known here. Copy it again from the studio.' };
    return { ok: true, invite: { link, book: null, message }, cover: null, note: null };
  }
  if (book.status === 'revoked') return { ok: false, error: 'That reading link is closed.' };
  if (book.status === 'expired') return { ok: false, error: 'That reading link has expired.' };
  const note = book.coverTooBig
    ? 'The cover is over 5 MB, so the email went without it.'
    : book.cover
      ? null
      : 'This book has no cover on the shelf, so the email went without one.';
  return { ok: true, invite: { link, book, message }, cover: book.cover, note };
}

export function inviteRoutes(db: Db, config: Config, mailer: Mailer): { pages: Router; api: Router } {
  const pages = Router();
  pages.get('/account/invite', requireAdmin(db), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    const { lang } = pickLang(req, res, INVITE_PAGE_FEATURES, { secure: config.cookieSecure });
    return res.type('html').send(invitePage(config, lang));
  });

  const api = Router();
  api.use(requireAdmin(db));

  // The email rendered for the browser: the logo is a URL here, because a
  // cid: image only resolves inside an email.
  // The beta invite's cover is a data: URL here, for the same reason.
  api.get('/preview', async (req, res, next) => {
    try {
      const name = firstNameOf(String(req.query.name ?? ''));
      const message = String(req.query.message ?? '').slice(0, 2000);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex');
      if (req.query.kind === 'beta') {
        const beta = await betaLink(db, config, String(req.query.link ?? ''), message, new Date());
        if (!beta.ok) return res.status(400).type('text').send(beta.error);
        const coverSrc = beta.cover ? `data:${beta.cover.mediaType};base64,${beta.cover.bytes.toString('base64')}` : null;
        return res.type('html').send(betaInviteHtml(config, name, '/assets/icon-192.png', coverSrc, beta.invite));
      }
      return res.type('html').send(inviteHtml(config, name, '/assets/icon-192.png', message));
    } catch (err) {
      return next(err);
    }
  });

  // Send one personalised invite through the mailer (the owner's Gmail in prod).
  api.post('/', async (req, res, next) => {
    try {
      const name = String((req.body as { name?: unknown })?.name ?? '').trim();
      const email = String((req.body as { email?: unknown })?.email ?? '').trim().toLowerCase();
      const message = String((req.body as { message?: unknown })?.message ?? '').slice(0, 2000);
      if (!name) return res.status(400).json({ error: 'A name is required.' });
      if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'A valid email address is required.' });
      // Checked before the link is looked up: nothing is read for a request that cannot send.
      const beta =
        (req.body as { kind?: unknown })?.kind === 'beta'
          ? await betaLink(db, config, String((req.body as { link?: unknown })?.link ?? ''), message, new Date())
          : null;
      if (beta && !beta.ok) return res.status(400).json({ error: `${beta.error} Nothing was sent.` });
      const msg = beta ? await betaInviteEmail(config, name, beta.invite, beta.cover) : await inviteEmail(config, name, message);
      // email-kind: invite (both invitations: founding-reader and beta-reader)
      const result = await mailer.send({
        to: email,
        subject: msg.subject,
        text: msg.text,
        html: msg.html,
        attachments: msg.attachments,
      });
      if (!result.delivered) {
        return res.status(502).json({ error: `Not sent: ${result.reason}` });
      }
      return res.json({ ok: true, sent: email, ...(beta?.note ? { note: beta.note } : {}) });
    } catch (err) {
      return next(err);
    }
  });

  return { pages, api };
}
