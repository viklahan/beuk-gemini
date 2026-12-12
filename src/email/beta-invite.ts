import type { Config } from '../config.js';
import type { MailAttachment } from '../mailer.js';
import { escText, htmlLangAttrs, t, tText } from '../i18n/server.js';
import type { LinkedBook } from '../shares/link-book.js';
import { firstNameOf, INVITE_LOGO_CID, logoBytes, siteLabel } from './invite.js';
import { escapeHtml } from './layout.js';

/**
 * The beta-reader invitation (owner-only; see routes/invite.ts): the
 * founding-reader invitation's second mode. Same house style (cream
 * paper, teal ink, gold rule, the gilt "b" inline, the ghosted "b" behind
 * the card), but the button opens a link the sender pasted, not the site.
 *
 * When that link is one of this server's reading links, the book leads:
 * its cover (inline, a second CID attachment), its title and its author.
 * Any other link goes out with the plain headline and no picture, and
 * without the lines that are only true of a Beuk reading copy (no
 * account needed; comments).
 *
 * Its words are the email.invite.beta.* keys of src/i18n/site/email-invite.json.
 */

export const BETA_COVER_CID = 'beuk-cover';
/** The features (src/i18n/site/) the beta invite reads. */
export const BETA_INVITE_FEATURES = ['email-invite'] as const;

const LINK_MAX = 2000;

/** The pasted link as a full, encoded http(s) URL (spaces and non-ASCII
 *  percent-encoded, an international host in its ASCII form); null when it
 *  is not one. A link that carries a user name or password is refused. */
export function cleanInviteLink(raw: string): string | null {
  const s = raw.trim();
  if (!s || s.length > LINK_MAX) return null;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;
  return url.href.length > LINK_MAX ? null : url.href;
}

export interface BetaInvite {
  /** From cleanInviteLink. */
  link: string;
  /** The book behind the link, when it is one of this server's reading links. */
  book: Pick<LinkedBook, 'title' | 'author' | 'allowComments'> | null;
  message?: string;
}

export function betaInviteSubject(invite: BetaInvite, lang = 'en'): string {
  return invite.book
    ? t(lang, 'email.invite.beta.subjectTitled', { title: invite.book.title })
    : t(lang, 'email.invite.beta.subject');
}

const P = 'margin:0 0 14px;font-size:15px;line-height:1.65;color:#5d6d66;';

/** The body as HTML. `logoSrc` and `coverSrc` are `cid:` for a real send
 *  and URLs for the in-browser preview; `coverSrc` null leaves the cover out. */
export function betaInviteHtml(
  config: Config,
  firstName: string,
  logoSrc: string,
  coverSrc: string | null,
  invite: BetaInvite,
  lang = 'en',
): string {
  const label = escapeHtml(siteLabel(config));
  const watermark = `${config.appBaseUrl}/assets/invite-watermark.png`;
  const href = escapeHtml(invite.link);
  const book = invite.book;
  const note = (invite.message ?? '').trim();
  const noteBlock = note
    ? `<p style="margin:0 0 14px;font-size:15.5px;line-height:1.65;color:#22333a;">${escapeHtml(note).replace(/\r?\n/g, '<br>')}</p>`
    : '';
  const kicker = `<div style="font-family:'Courier New',monospace;font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#a87e2c;margin-bottom:12px;">${t(lang, 'email.invite.beta.kickerHtml')}</div>`;
  const headline = book
    ? `<div style="font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.15;color:#22333a;">${escapeHtml(book.title)}</div>` +
      (book.author
        ? `<div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:16px;color:#5d6d66;padding-top:8px;">${tText(lang, 'email.invite.beta.by', { author: book.author }, escapeHtml)}</div>`
        : '')
    : `<div style="font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.15;color:#22333a;">${t(lang, 'email.invite.beta.headlineHtml')}</div>`;
  const lead =
    book && coverSrc
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-bottom:22px;"><tr>
    <td style="padding-right:20px;vertical-align:top;"><a href="${href}" style="text-decoration:none;"><img src="${coverSrc}" width="132" alt="${escapeHtml(t(lang, 'email.invite.beta.coverAlt', { title: book.title }))}" style="display:block;border:1px solid #d5dcc9;border-radius:4px;width:132px;height:auto;"></a></td>
    <td style="vertical-align:middle;">${kicker}${headline}</td>
  </tr></table>`
      : `${kicker}<div style="margin-bottom:22px;">${headline}</div>`;
  const p2 = book
    ? `<p style="${P}">${t(lang, 'email.invite.beta.p2Html')}${book.allowComments ? ` ${t(lang, 'email.invite.beta.p2CommentsHtml')}` : ''}</p>`
    : '';
  return `<!doctype html>
<html ${htmlLangAttrs(lang)}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(betaInviteSubject(invite, lang))}</title>
</head>
<body style="margin:0;padding:0;background:#f8f4e9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8f4e9;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="540" cellpadding="0" cellspacing="0" style="width:540px;max-width:100%;background:#fffdf4;border:1px solid #d5dcc9;border-radius:16px;">
<tr><td background="${watermark}" style="padding:36px 38px 30px;font-family:Arial,Helvetica,sans-serif;color:#22333a;background-color:#fffdf4;background-image:url('${watermark}');background-repeat:no-repeat;background-position:center;">

  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="padding-right:12px;vertical-align:middle;"><img src="${logoSrc}" width="42" alt="Beuk" style="display:block;border:0;width:42px;height:auto;"></td>
    <td style="vertical-align:middle;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-weight:bold;font-size:25px;line-height:1;color:#22333a;">beuk</div>
      <div style="font-size:9px;font-weight:bold;letter-spacing:3px;color:#14607a;text-transform:uppercase;padding-top:4px;">Beuk.Studio</div>
    </td>
  </tr></table>

  <div style="width:46px;height:2px;background:#c99b3f;margin:22px 0 16px;font-size:0;line-height:0;">&nbsp;</div>

  ${lead}

  <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#22333a;">${tText(lang, 'email.invite.greeting', { name: firstName }, escapeHtml)}</p>
  ${noteBlock}
  <p style="${P}">${t(lang, 'email.invite.beta.p1Html')}</p>
  ${p2}
  <p style="margin:0 0 20px;font-size:15px;line-height:1.65;color:#5d6d66;">${t(lang, 'email.invite.beta.p3Html')}</p>

  <table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#14607a;">
    <a href="${href}" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-weight:bold;font-size:15px;color:#f4fbfa;text-decoration:none;border-radius:999px;">${t(lang, 'email.invite.beta.ctaHtml')}</a>
  </td></tr></table>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 6px;background:#eef0e2;border:1px solid #d5dcc9;border-radius:12px;"><tr><td style="padding:18px 20px;font-family:Arial,Helvetica,sans-serif;">
    <div style="font-family:'Courier New',monospace;font-size:12px;font-weight:bold;color:#22333a;margin-bottom:12px;">${t(lang, 'email.invite.askHtml')}</div>
    <div style="font-size:14px;line-height:1.5;color:#5d6d66;margin-bottom:8px;"><span style="color:#c99b3f;">&#9679;</span>&nbsp;&nbsp;${escText(t(lang, 'email.invite.beta.q1'))}</div>
    <div style="font-size:14px;line-height:1.5;color:#22333a;font-weight:bold;margin-bottom:8px;"><span style="color:#14607a;">&#9679;</span>&nbsp;&nbsp;${escText(t(lang, 'email.invite.beta.q2'))}</div>
    <div style="font-size:14px;line-height:1.5;color:#5d6d66;"><span style="color:#c99b3f;">&#9679;</span>&nbsp;&nbsp;${escText(t(lang, 'email.invite.beta.q3'))}</div>
  </td></tr></table>

  <p style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:15px;color:#5d6d66;margin:16px 0 0;">${escText(t(lang, 'email.invite.inbox'))}</p>

  <div style="border-top:1px dashed #c99b3f;margin:26px 0 18px;font-size:0;line-height:0;">&nbsp;</div>

  <div style="font-family:Georgia,'Times New Roman',serif;font-weight:bold;font-size:17px;color:#22333a;">&mdash; Beuk Studio</div>
  <div style="font-family:'Courier New',monospace;font-size:11px;color:#5d6d66;margin-top:10px;">${t(lang, 'email.invite.footHtml', { site: label })}</div>

</td></tr></table>
</td></tr></table>
</body>
</html>`;
}

/** The plain-text part: the same words, and the full link. */
export function betaInviteText(config: Config, firstName: string, invite: BetaInvite, lang = 'en'): string {
  const note = (invite.message ?? '').trim();
  const book = invite.book;
  const p2 = book
    ? [t(lang, 'email.invite.beta.p2') + (book.allowComments ? ` ${t(lang, 'email.invite.beta.p2Comments')}` : ''), '']
    : [];
  return [
    ...(book ? [book.title + (book.author ? `, ${t(lang, 'email.invite.beta.by', { author: book.author })}` : ''), ''] : []),
    t(lang, 'email.invite.greeting', { name: firstName }),
    '',
    ...(note ? [note, ''] : []),
    t(lang, 'email.invite.beta.p1'),
    '',
    ...p2,
    t(lang, 'email.invite.beta.p3'),
    '',
    t(lang, 'email.invite.beta.cta', { url: invite.link }),
    '',
    t(lang, 'email.invite.ask'),
    `  - ${t(lang, 'email.invite.beta.q1')}`,
    `  - ${t(lang, 'email.invite.beta.q2')}`,
    `  - ${t(lang, 'email.invite.beta.q3')}`,
    '',
    t(lang, 'email.invite.inbox'),
    '',
    '— Beuk Studio',
    t(lang, 'email.invite.foot', { site: siteLabel(config) }),
  ].join('\n');
}

const COVER_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };

export interface BetaInviteEmail {
  subject: string;
  text: string;
  html: string;
  attachments: MailAttachment[];
}

/** Build the beta invite for one recipient: subject, both bodies, the
 *  inline logo and, when the book has one, the inline cover. */
export async function betaInviteEmail(
  config: Config,
  recipientName: string,
  invite: BetaInvite,
  cover: LinkedBook['cover'],
  lang = 'en',
): Promise<BetaInviteEmail> {
  const first = firstNameOf(recipientName, lang);
  const withCover = invite.book && cover ? cover : null;
  const html = betaInviteHtml(config, first, `cid:${INVITE_LOGO_CID}`, withCover ? `cid:${BETA_COVER_CID}` : null, invite, lang);
  const text = betaInviteText(config, first, invite, lang);
  const logo = await logoBytes();
  const attachments: MailAttachment[] = logo
    ? [{ filename: 'beuk.png', content: logo, cid: INVITE_LOGO_CID, contentType: 'image/png' }]
    : [];
  if (withCover) {
    attachments.push({
      filename: `cover.${COVER_EXT[withCover.mediaType] ?? 'img'}`,
      content: withCover.bytes,
      cid: BETA_COVER_CID,
      contentType: withCover.mediaType,
    });
  }
  return { subject: betaInviteSubject(invite, lang), text, html, attachments };
}
