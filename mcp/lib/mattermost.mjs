// Mattermost: post a message through the incoming webhook kept in Credentials › Mattermost.
// A post appears under the owner's name, so callers send only a message he asked for. The URL is a secret: it never
// leaves this module, never reaches a log, a result or an error.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { get } from './creds.mjs';
import { roots } from './paths.mjs';

const CHANNEL = /^[@~]?[a-z0-9][a-z0-9._-]{0,63}$/i;
const MAX = 16000;   // Mattermost's post limit
// Cloudflare in front of the server answers 403 «error code: 1010» to a non-browser User-Agent.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const fail = (code, message) => Object.assign(new Error(message), { code });

/** {text, channel?} -> {ok, status, channel}. channel: '@user' for a direct message, a channel name, or empty for the default. */
export async function mattermostSend({ text, channel } = {}, { fetchImpl = fetch, project } = {}) {
  const body = typeof text === 'string' ? text.trim() : '';
  if (!body) throw fail('bad_input', 'text is required');
  if (body.length > MAX) throw fail('bad_input', `text is longer than ${MAX} characters`);
  const to = (channel || get('mattermost', 'channel', '', project) || '').trim();
  if (to && !CHANNEL.test(to)) throw fail('bad_input', 'channel must be @user or a channel name');
  const url = get('mattermost', 'webhookUrl', '', project);
  if (!url) throw fail('not_configured', 'No Mattermost webhook: add it in Settings › Credentials › Mattermost');
  let u; try { u = new URL(url); } catch { throw fail('not_configured', 'The saved Mattermost webhook is not a valid URL'); }
  if (u.protocol !== 'https:' || !/\/hooks\/[A-Za-z0-9]+$/.test(u.pathname)) throw fail('not_configured', 'The saved Mattermost webhook must be an https …/hooks/<id> URL');
  let res;
  try {
    res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, body: JSON.stringify(to ? { text: body, channel: to } : { text: body }) });
  } catch (e) { throw fail('network', `Mattermost could not be reached (${e && e.code || 'network error'})`); }
  if (!res.ok) throw fail('refused', `Mattermost refused the post: HTTP ${res.status}`);
  // who was told about which tickets, for closeout.py: the ticket keys only, never the text
  const sent = { ok: true, status: res.status, channel: to || '(webhook default)' };
  if (fetchImpl === fetch) {
    const line = JSON.stringify({ at: new Date().toISOString(), channel: sent.channel, keys: [...new Set(body.match(/[A-Z]{2,10}-\d+/g) || [])] });
    try { fs.appendFileSync(path.join(roots().data, 'messages.jsonl'), line + '\n'); } catch (e) { sent.log = `sent, but not recorded in messages.jsonl (${e.code})`; }
  }
  return sent;
}
