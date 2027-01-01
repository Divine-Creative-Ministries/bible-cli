/** Setting an agent up happens in the Agents room. */
import { createFileRoute, redirect } from '@tanstack/react-router';
import { ProviderInstanceId } from '@t3tools/contracts';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { go } from '~/bible/state';

const read = Schema.decodeUnknownOption(ProviderInstanceId);
export const Route = createFileRoute('/welcome')({
  validateSearch: (raw: Record<string, unknown>): { setup?: ProviderInstanceId | undefined } => ({ setup: Option.getOrUndefined(read(raw.setup)) }),
  beforeLoad: () => {
    go({ room: 'agents' });
    throw redirect({ to: '/', replace: true });
  },
});
