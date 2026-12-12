import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Client,
  createTestDb,
  registerUser,
  startTestServer,
  testConfig,
} from './helpers.js';
import { setAdmin } from '../src/housekeeping/admin.js';
import type { MailMessage, Mailer, MailerStatus, MailResult } from '../src/mailer.js';
import { inviteEmail, INVITE_SUBJECT } from '../src/email/invite.js';
import { cleanInviteLink } from '../src/email/beta-invite.js';

/** A configured mailer that records instead of sending. */
class RecordingMailer implements Mailer {
  sent: MailMessage[] = [];
  status(): MailerStatus {
    return { configured: true, transport: 'smtp', from: 'beuk@example.com', detail: 'recording (test)' };
  }
  async send(message: MailMessage): Promise<MailResult> {
    this.sent.push(message);
    return { delivered: true, messageId: `<test-${this.sent.length}@example.com>` };
  }
  async verify() {
    return { ok: true, detail: 'recording (test)' };
  }
}

const ADMIN = 'admin@example.com';

/** Only the invite emails, ignoring the signup-confirmation mail that
 *  registering a test user sends through the same recorder. */
const invitesSent = (m: RecordingMailer) => m.sent.filter((x) => x.subject === INVITE_SUBJECT);

async function setup() {
  const db = await createTestDb();
  const mailer = new RecordingMailer();
  const server = await startTestServer(db, undefined, undefined, undefined, { mailer });
  const admin = new Client(server.base);
  const alice = new Client(server.base);
  const anon = new Client(server.base);
  await registerUser(admin, ADMIN);
  await registerUser(alice, 'alice@example.com');
  assert.equal(await setAdmin(db, ADMIN, true), 'granted');
  return { db, mailer, server, admin, alice, anon };
}

/** GET an HTML page carrying a client's cookie jar (Client.get parses JSON). */
async function getHtml(client: Client, base: string, p: string): Promise<{ status: number; text: string }> {
  const cookie = (client as unknown as { cookieHeader(): Record<string, string> }).cookieHeader();
  const res = await fetch(base + p, { headers: cookie });
  return { status: res.status, text: await res.text() };
}

test('GET /account/invite: an admin sees the send form; everyone else gets 404', async () => {
  const { server, admin, alice, anon } = await setup();
  try {
    const seen = await getHtml(admin, server.base, '/account/invite');
    assert.equal(seen.status, 200);
    assert.match(seen.text, /name="name"/);
    assert.match(seen.text, /name="email"/);
    assert.match(seen.text, /Send/i);

    assert.equal((await getHtml(alice, server.base, '/account/invite')).status, 404);
    assert.equal((await getHtml(anon, server.base, '/account/invite')).status, 404);
  } finally {
    await server.close();
  }
});

test('POST /api/invite: an admin sends a personalised invite through the mailer', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const res = await admin.post('/api/invite', { name: 'Marcus Vane', email: 'Marcus@Example.com' });
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);

    const sent = invitesSent(mailer);
    assert.equal(sent.length, 1);
    const m = sent[0];
    assert.equal(m.to, 'marcus@example.com'); // normalised to lowercase
    assert.match(m.subject, /Beuk/);
    assert.match(m.html, /Hey Marcus/); // first name only, interpolated
    assert.ok(Array.isArray(m.attachments));
    assert.ok(m.attachments!.some((a) => a.cid === 'beuk-logo'), 'carries the inline logo');
  } finally {
    await server.close();
  }
});

test('POST /api/invite: non-admins and anonymous callers get 404', async () => {
  const { server, alice, anon, mailer } = await setup();
  try {
    assert.equal((await alice.post('/api/invite', { name: 'X', email: 'x@y.com' })).status, 404);
    assert.equal((await anon.post('/api/invite', { name: 'X', email: 'x@y.com' })).status, 404);
    assert.equal(invitesSent(mailer).length, 0);
  } finally {
    await server.close();
  }
});

test('POST /api/invite: a malformed email is refused and nothing is sent', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const res = await admin.post('/api/invite', { name: 'X', email: 'not-an-email' });
    assert.equal(res.status, 400);
    assert.equal(invitesSent(mailer).length, 0);
  } finally {
    await server.close();
  }
});

test('POST /api/invite: an empty name is refused', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const res = await admin.post('/api/invite', { name: '   ', email: 'ok@example.com' });
    assert.equal(res.status, 400);
    assert.equal(invitesSent(mailer).length, 0);
  } finally {
    await server.close();
  }
});

test('inviteEmail: renders the recipient first name and attaches the logo', async () => {
  const msg = await inviteEmail(testConfig(), 'Marcus Vane');
  assert.match(msg.subject, /Beuk/);
  assert.match(msg.html, /Hey Marcus/);
  assert.ok(!/Hey Marcus Vane/.test(msg.html), 'greets by first name only');
  assert.match(msg.text, /Marcus/);
  assert.ok(msg.attachments.some((a) => a.cid === 'beuk-logo'));
  assert.match(msg.html, /invite-watermark\.png/, 'carries the watermark background');
});

test('inviteEmail: carries a personal note when given, omits it otherwise', async () => {
  const withNote = await inviteEmail(testConfig(), 'Marcus Vane', 'You were the first editor I ever trusted.');
  assert.match(withNote.html, /You were the first editor I ever trusted\./);
  assert.match(withNote.text, /You were the first editor I ever trusted\./);
  const without = await inviteEmail(testConfig(), 'Marcus Vane');
  assert.ok(!/first editor/.test(without.html), 'no note block when none was given');
});

test('POST /api/invite: a personal note reaches the sent email', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const res = await admin.post('/api/invite', { name: 'Marcus', email: 'm@example.com', message: 'Thought of you first.' });
    assert.equal(res.status, 200);
    const sent = invitesSent(mailer);
    assert.equal(sent.length, 1);
    assert.match(sent[0].html, /Thought of you first\./);
  } finally {
    await server.close();
  }
});

/* ------------------------------------------------ the beta-reader invitation */

// A 1×1 transparent PNG.
const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const bookDoc = (cover: boolean) => ({
  meta: { title: 'The Lantern Coast', author: 'A. Writer', language: 'en' },
  ...(cover ? { cover: { mediaType: 'image/png', data: PNG_1PX } } : {}),
  sections: [{ id: 'sec-one', kind: 'body', type: 'chapter', number: 'One', title: 'First Light', content: 'It began with the tide.' }],
});

/** The site's address as the server under test knows it (config.appBaseUrl): a reading link is one on that origin. */
const SITE = testConfig().appBaseUrl;

/** A shelf book of `client`'s and a reading link to it, as the studio hands it out. */
async function readingLink(client: Client, cover = true, extra: Record<string, unknown> = {}) {
  const m = await client.post('/api/manuscripts', { doc: bookDoc(cover) });
  assert.equal(m.status, 201, JSON.stringify(m.body));
  const s = await client.post('/api/shares', { manuscriptId: (m.body.manuscript as { id: string }).id, ...extra });
  assert.equal(s.status, 201, JSON.stringify(s.body));
  return { link: `${SITE}/read/${s.body.token as string}`, shareId: (s.body.share as { id: string }).id };
}

const betaSent = (m: RecordingMailer) => m.sent.filter((x) => /early read/.test(x.subject));

test('cleanInviteLink: a full http(s) URL comes back encoded; anything else is refused', () => {
  assert.equal(cleanInviteLink('  https://example.com/a book/naïve?q=x y#top  '), 'https://example.com/a%20book/na%C3%AFve?q=x%20y#top');
  assert.equal(cleanInviteLink('https://bücher.example/read'), 'https://xn--bcher-kva.example/read');
  assert.equal(cleanInviteLink('https://example.com/read/abc'), 'https://example.com/read/abc');
  for (const bad of ['', 'example.com/read', 'javascript:alert(1)', 'mailto:a@b.co', 'ftp://example.com/x', 'https://user:pw@example.com/', `https://example.com/${'a'.repeat(2100)}`]) {
    assert.equal(cleanInviteLink(bad), null, bad.slice(0, 40));
  }
});

test('GET /account/invite: the form offers both invitations and the reading-link field', async () => {
  const { server, admin } = await setup();
  try {
    const seen = await getHtml(admin, server.base, '/account/invite');
    assert.match(seen.text, /name="kind" value="founding" checked/);
    assert.match(seen.text, /name="kind" value="beta"/);
    assert.match(seen.text, /name="link"/);
  } finally {
    await server.close();
  }
});

test('POST /api/invite kind=beta: a reading link sends the book, its cover inline, and the link as the button', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const { link } = await readingLink(admin);
    const res = await admin.post('/api/invite', { kind: 'beta', name: 'Marcus Vane', email: 'm@example.com', link, message: 'Chapter three is the one.' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.note, undefined);
    assert.equal(invitesSent(mailer).length, 0, 'not the founding-reader invitation');
    const sent = betaSent(mailer);
    assert.equal(sent.length, 1);
    const m = sent[0];
    assert.equal(m.subject, "An early read of The Lantern Coast, if you'll have it");
    assert.match(m.html!, /Hey Marcus,/);
    assert.match(m.html!, /The Lantern Coast/);
    assert.match(m.html!, /by A\. Writer/);
    assert.match(m.html!, /Chapter three is the one\./);
    assert.ok(m.html!.includes(`href="${link}"`), 'the button opens the pasted link');
    assert.match(m.html!, /src="cid:beuk-cover"/);
    assert.match(m.html!, /leave a comment/);
    assert.ok(m.text.includes(`Open the book: ${link}`));
    const cover = m.attachments!.find((a) => a.cid === 'beuk-cover');
    assert.ok(cover, 'carries the inline cover');
    assert.equal(cover!.contentType, 'image/png');
    assert.equal(cover!.filename, 'cover.png');
    assert.deepEqual(cover!.content, Buffer.from(PNG_1PX, 'base64'));
    assert.ok(m.attachments!.some((a) => a.cid === 'beuk-logo'), 'and the inline logo');
  } finally {
    await server.close();
  }
});

test('POST /api/invite kind=beta: a book with no cover goes without one, and the answer says so', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const { link } = await readingLink(admin, false, { allowComments: false });
    const res = await admin.post('/api/invite', { kind: 'beta', name: 'Marcus', email: 'm@example.com', link });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.match(String(res.body.note), /no cover/);
    const m = betaSent(mailer)[0];
    assert.match(m.html!, /The Lantern Coast/);
    assert.ok(!/beuk-cover/.test(m.html!));
    assert.ok(!m.attachments!.some((a) => a.cid === 'beuk-cover'));
    assert.ok(!/leave a comment/.test(m.html!), 'a copy that takes no comments does not promise them');
    assert.ok(!/leave a comment/.test(m.text));
  } finally {
    await server.close();
  }
});

test('POST /api/invite kind=beta: any other link is sent encoded, with no book, cover or reading-copy promises', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const res = await admin.post('/api/invite', { kind: 'beta', name: 'Marcus', email: 'm@example.com', link: 'https://example.com/my book?a=1&b="2"' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const m = betaSent(mailer)[0];
    assert.equal(m.subject, "An early read, if you'll have it");
    assert.ok(m.html!.includes('href="https://example.com/my%20book?a=1&amp;b=%222%22"'), 'encoded, then escaped for the attribute');
    assert.ok(m.text.includes('Open the book: https://example.com/my%20book?a=1&b=%222%22'));
    assert.match(m.html!, /Read it before anyone else\./);
    assert.ok(!/no account/.test(m.html!));
    assert.ok(!m.attachments!.some((a) => a.cid === 'beuk-cover'));
  } finally {
    await server.close();
  }
});

test('POST /api/invite kind=beta: a missing, malformed, unknown or closed link is refused and nothing is sent', async () => {
  const { server, admin, mailer } = await setup();
  try {
    const send = (link?: string) => admin.post('/api/invite', { kind: 'beta', name: 'Marcus', email: 'm@example.com', link });
    assert.equal((await send()).status, 400);
    assert.equal((await send('beuk.studio/read/x')).status, 400);
    assert.equal((await send('javascript:alert(1)')).status, 400);
    const unknown = await send(`${SITE}/read/${'x'.repeat(32)}`);
    assert.equal(unknown.status, 400);
    assert.match(String(unknown.body.error), /not known here/);
    const { link, shareId } = await readingLink(admin);
    assert.equal((await admin.post(`/api/shares/${shareId}/revoke`, {})).status, 200);
    const closed = await send(link);
    assert.equal(closed.status, 400);
    assert.match(String(closed.body.error), /closed/);
    assert.equal(betaSent(mailer).length, 0);
  } finally {
    await server.close();
  }
});

test('POST /api/invite kind=beta: non-admins get 404', async () => {
  const { server, alice, mailer } = await setup();
  try {
    const { link } = await readingLink(alice);
    assert.equal((await alice.post('/api/invite', { kind: 'beta', name: 'X', email: 'x@y.com', link })).status, 404);
    assert.equal(betaSent(mailer).length, 0);
  } finally {
    await server.close();
  }
});

test('GET /api/invite/preview?kind=beta: the email for the browser, its cover a data: URL; a bad link says why', async () => {
  const { server, admin } = await setup();
  try {
    const { link } = await readingLink(admin);
    const seen = await getHtml(admin, server.base, `/api/invite/preview?kind=beta&name=Myra&link=${encodeURIComponent(link)}`);
    assert.equal(seen.status, 200);
    assert.match(seen.text, /Hey Myra,/);
    assert.match(seen.text, /The Lantern Coast/);
    assert.ok(seen.text.includes(`src="data:image/png;base64,${PNG_1PX}"`));
    assert.ok(!/cid:/.test(seen.text), 'no cid: picture outside an email');
    const bad = await getHtml(admin, server.base, '/api/invite/preview?kind=beta&name=Myra&link=nope');
    assert.equal(bad.status, 400);
    // The founding-reader preview is as it was.
    const founding = await getHtml(admin, server.base, '/api/invite/preview?name=Myra');
    assert.match(founding.text, /one of the first/);
  } finally {
    await server.close();
  }
});
