import { requireOptionalNativeModule } from 'expo';

/** Everything here that's bytes is base64url, as it is in WebAuthn's own JSON. */
interface Passkey {
  make(ask: { site: string; challenge: string; userId: string; userName: string; have: string[] }): Promise<{ id: string; clientDataJSON: string; attestationObject: string }>;
  use(ask: { site: string; challenge: string }): Promise<{ id: string; clientDataJSON: string; authenticatorData: string; signature: string; userHandle: string }>;
}

const native = requireOptionalNativeModule<Passkey>('Passkey');

interface MakeOptions {
  rp: { id: string };
  challenge: string;
  user: { id: string; name: string };
  excludeCredentials?: Array<{ id: string }>;
}
interface UseOptions {
  rpId: string;
  challenge: string;
}

/** Null where there are none: Android, for now. Takes what WebAuthn asks and gives back what it answers. */
export default native && {
  async make(o: MakeOptions) {
    const { id, ...response } = await native.make({ site: o.rp.id, challenge: o.challenge, userId: o.user.id, userName: o.user.name, have: (o.excludeCredentials ?? []).map((c) => c.id) });
    return { id, rawId: id, type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {}, response };
  },
  async use(o: UseOptions) {
    const { id, ...response } = await native.use({ site: o.rpId, challenge: o.challenge });
    return { id, rawId: id, type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {}, response };
  },
};

/** You closed the sheet yourself, so there's nothing to say about it. */
export const CANCELED = 'ERR_PASSKEY_CANCELED';
/** This phone already has one for this account. */
export const HAVE_ONE = 'ERR_PASSKEY_HAVE_ONE';
