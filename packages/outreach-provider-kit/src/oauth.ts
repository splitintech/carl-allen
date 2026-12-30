import { loopbackAuthorize as authorize, type LoopbackAuthorizeOptions as SharedOptions } from '@splitin/spiderman-oauth-loopback';

export type LoopbackAuthorizeOptions<T> = Omit<SharedOptions<T>, 'pageTitle' | 'rejectMismatchedState'>;

export function loopbackAuthorize<T>(options: LoopbackAuthorizeOptions<T>): Promise<T> {
  return authorize({ ...options, pageTitle: 'Outreach engine', rejectMismatchedState: true });
}
