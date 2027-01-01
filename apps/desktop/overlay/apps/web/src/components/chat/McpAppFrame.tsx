/** A report or a widget from our own tools is drawn as part of the talk. Everything else a tool shows stays in its frame. */
import type { ComponentProps } from 'react';
import { useMemo } from 'react';
import { InlineReport, InlineWidget, reportIn, widgetIn } from '~/bible/Talk';
import { useTurnItemDetail } from '~/state/queries';
import { McpAppFrame as Theirs } from './McpAppFrame.upstream';

export function McpAppFrame(props: ComponentProps<typeof Theirs>) {
  const { environmentId, threadId, itemId, revision } = props;
  const { data } = useTurnItemDetail({ environmentId, threadId, itemId, revision });
  const item = data?.item;
  const shown = useMemo(() => (item && 'output' in item ? reportIn(item.output) : null), [item]);
  const widget = useMemo(() => (item && 'output' in item ? widgetIn(item) : null), [item]);
  if (widget) return <InlineWidget shown={widget} send={props.onSendMessage} />;
  return shown ? <InlineReport shown={shown} send={props.onSendMessage} /> : <Theirs {...props} />;
}
