import { apiRoute } from '@/lib/api/route';
import { idParams } from '../lib/api-schemas';
import { deviceInput, deviceUpdateInput } from '../lib/devices';
import { ingestPunches, listDevices, registerDevice, rotateToken, updateDevice } from './devices';

const manage = { permission: 'attendance.devices' } as const;

export const devicesListRoute = apiRoute(manage, (c) => listDevices(c.tx, c));
// idempotent: false keeps the plain token out of the stored answers; the unique serial stops double registration.
export const deviceRegisterRoute = apiRoute({ ...manage, withTx: true, idempotent: false, body: deviceInput, successStatus: 201 }, (c) => registerDevice(c.tx, c.body, c));
export const deviceUpdateRoute = apiRoute({ ...manage, withTx: true, params: idParams, body: deviceUpdateInput }, (c) => updateDevice(c.tx, c.params.id, c.body, c));
export const deviceTokenRoute = apiRoute({ ...manage, withTx: true, idempotent: false, params: idParams }, (c) => rotateToken(c.tx, c.params.id, c));

/** Called by the device gateway: no cookie, the terminal token and HMAC are checked in the service. */
export const ingestRoute = apiRoute(
  { auth: 'public', withTx: true, idempotent: false, skipOriginCheck: true, maxBodyBytes: 100_000, rateLimit: { limit: 300, windowSeconds: 60, per: 'ip', name: 'attendance-ingest' } },
  async (c) => {
    const h = c.request.headers;
    return ingestPunches(c.tx, {
      serial: h.get('x-device-serial') ?? '',
      token: /^Bearer (\S{16,200})$/.exec(h.get('authorization') ?? '')?.[1] ?? '',
      timestamp: h.get('x-timestamp') ?? '',
      signature: h.get('x-signature') ?? '',
      rawBody: await c.request.text(),
    }, c.now);
  },
);
