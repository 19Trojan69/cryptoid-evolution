import { Router, type Request, type Response } from 'express';
import { deletedAccessToken } from './playerAdministration';
import mountRewards from './handlers/rewards';
import mountProgress from './handlers/progress';
import mountLeaderboard from './handlers/leaderboard';

const testHost = 'cryptoid-evolution-testnet.vercel.app';
const runIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Deployment = { VERCEL?: string; VERCEL_ENV?: string; VERCEL_PROJECT_PRODUCTION_URL?: string };
type Route = 'rewards/event' | 'progress/checkpoint' | 'leaderboard/score';
type Work = { path: Route; body: Record<string, any>; cookie: string };
type Database = { userCollection?: any; adminCollection?: any };
const reject = (res: Response, code: number, error: string) => res.status(code).json({ error });

// A host header never enables this branch. Leave all other environments,
// bearer requests, ordinary missions, defeats and non-account actions alone.
export function campaignRequest(req: Request, path: string, env: Deployment): Work | undefined {
  if (env.VERCEL !== '1' || env.VERCEL_ENV !== 'production'
    || env.VERCEL_PROJECT_PRODUCTION_URL !== testHost || req.method !== 'POST'
    || !['rewards/event','progress/checkpoint','leaderboard/score'].includes(path)
    || Object.keys(req.headers ?? {}).some(key => key.toLowerCase() === 'authorization')
    || typeof req.headers?.cookie !== 'string') return;
  let body = req.body;
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    try { body = JSON.parse(String(body)); } catch { return; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.runId !== 'string'
    || !runIdPattern.test(body.runId)) return;
  const targeted = path === 'rewards/event' ? body.kind === 'bonus' && body.level === 50 && body.stage === 500
    : path === 'progress/checkpoint' ? body.combat?.encounter === 'bonus' && body.combat.stage === 500
    : body.finished === true && Number.isInteger(body.save?.hearts) && body.save.hearts > 0;
  if (!targeted) return;
  // Only the known account cookie goes to exactly the established identity
  // endpoint. Do not copy any caller-selected identity, proxy or admin header.
  const cookies = req.headers.cookie.split(';').map(s => s.trim()).filter(s => s.startsWith('connect.sid='));
  const cookie = cookies.length === 1 && /^connect\.sid=[^\s;,\x00-\x1f\x7f]{1,2048}$/.test(cookies[0]) ? cookies[0] : '';
  return { path: path as Route, body, cookie };
}

const routes = {
  'rewards/event': { router: Router(), endpoint: '/event' },
  'progress/checkpoint': { router: Router(), endpoint: '/checkpoint' },
  'leaderboard/score': { router: Router(), endpoint: '/score' },
};
mountRewards(routes['rewards/event'].router);
mountProgress(routes['progress/checkpoint'].router);
mountLeaderboard(routes['leaderboard/score'].router);

export async function saveCookieCampaign(
  task: Work, req: Request, res: Response, accountOrigin: string, open: () => Promise<Database | undefined>,
  continueLegacy: () => Promise<unknown>,
) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.headers.host !== testHost || req.headers.origin !== 'https://' + testHost
      || req.headers['x-cryptoid-admin-test'] !== undefined) return reject(res, 403, 'normal_testnet_game_required');
  if (!task.cookie) return reject(res, 401, 'not_authenticated');
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')
    || Buffer.byteLength(JSON.stringify(task.body)) > 102400) return reject(res, 400, 'invalid_campaign_payload');
  try {
    const reply = await fetch(new URL('/api/user/me', accountOrigin), {
      method: 'GET', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(4500),
      headers: { cookie: task.cookie, 'x-cryptoid-app-network': 'testnet', accept: 'application/json' },
    });
    if (reply.status === 401 || reply.status === 403 || reply.status === 410)
      return reject(res, reply.status, 'session_not_eligible');
    if (reply.status !== 200 || reply.redirected || !/^application\/json(?:;|$)/i.test(reply.headers.get('content-type') ?? ''))
      return reject(res, 503, 'session_verification_unavailable');
    const data = await reply.json() as { user?: { uid?: unknown }; adminMode?: unknown; canAdmin?: unknown };
    const uid = data?.user?.uid;
    if (typeof uid !== 'string' || uid.trim() !== uid || !uid || uid.length > 200 ||
      typeof data?.adminMode !== 'boolean' || typeof data?.canAdmin !== 'boolean')
      return reject(res, 503, 'session_verification_unavailable');
    if (data.adminMode) return reject(res, 403, 'admin_tests_do_not_change_saves');

    const db = await open();
    if (!db?.adminCollection || !db.userCollection) return reject(res, 503, 'session_verification_unavailable');
    if (await deletedAccessToken(db.adminCollection, uid, '')) return reject(res, 410, 'account_deleted');
    const account = await db.userCollection.findOne({ uid }, { projection: {
      uid: 1, 'rewardRunId.testnet': 1, 'rewardEventKeys.testnet': 1,
      'playerByNetwork.testnet.activeRunId': 1, 'playerByNetwork.testnet.mission': 1,
      'playerByNetwork.testnet.lastStart.runMeta.id': 1, 'playerByNetwork.testnet.lastStart.runMeta.startedAt': 1,
      'playerByNetwork.testnet.lastCampaignCredit.runId': 1, 'playerByNetwork.testnet.lastFinishedRunId': 1,
    } });
    if (account?.uid !== uid) return reject(res, 401, 'not_authenticated');

    // The older service can have acknowledged bonus:50 without closing the
    // campaign. Its original replay and final submission stay on that service.
    // Choose once before invoking either handler. Never retry a failed write
    // through the other service, or infer a score from the old reward marker.
    const runId = task.body.runId;
    const player = account.playerByNetwork?.testnet, start = player?.lastStart?.runMeta;
    const events = account.rewardEventKeys?.testnet;
    if (task.path !== 'progress/checkpoint' && player?.activeRunId === runId && start?.id === runId
      && account.rewardRunId?.testnet === runId && Array.isArray(events) && events.includes('bonus:50')
      && player.mission === null && player.lastFinishedRunId !== runId && player.lastCampaignCredit?.runId !== runId) {
      const age = Date.now() - start.startedAt;
      if (!Number.isSafeInteger(start.startedAt) || age < 0 || age > 8 * 60 * 60 * 1000)
        return reject(res, 403, 'no_active_run');
      return await continueLegacy();
    }

    // Isolate exactly one existing handler. This request object is transient:
    // no Express session middleware, local cookies, state from req.session,
    // admin privileges or caller-selected destination are used.
    const { router, endpoint } = routes[task.path];
    const request = {
      method: 'POST', url: endpoint, body: task.body,
      headers: { 'x-cryptoid-app-network': 'testnet' },
      get: (name: string) => name.toLowerCase() === 'x-cryptoid-app-network' ? 'testnet' : undefined,
      app: { locals: { userCollection: db.userCollection } },
      session: { currentUser: { uid } }, testnetSave: true,
    } as unknown as Request;
    res.setHeader('x-cryptoid-backend', 'testnet-local');
    res.setHeader('x-cryptoid-score-api', '5');
    return await new Promise<Response>((resolve, fail) => {
      // Only JSON and status are part of the existing save handlers' contract.
      const response = {
        status(code: number) { res.status(code); return this; },
        setHeader(key: string, value: string) { res.setHeader(key, value); },
        json(value: unknown) { const result = res.json(value); resolve(result); return result; },
      };
      router(request, response as unknown as Response, error => fail(error ?? Error('Missing campaign handler')));
    });
  } catch {
    return reject(res, 503, 'campaign_save_unavailable');
  }
}
