import { randomBytes } from 'node:crypto';
import { buildMime as compose } from '@splitin/spiderman-mail-mime';
import type { ApprovedEmail } from './providers';

export { MimeError } from '@splitin/spiderman-mail-mime';

/** Header the adapter adds to every message. Reconciliation uses it to match a delivery. */
export const IDEMPOTENCY_HEADER = 'X-Outreach-Key';

export function buildMime(email: ApprovedEmail, date: Date, boundary = `=_outreach_${randomBytes(12).toString('hex')}`): string {
  return compose(email, date, boundary, { idempotencyHeader: IDEMPOTENCY_HEADER });
}
