/** A talk's title, with the way back to the page before it. A talk here is about a passage, so it has no project. */
import { type ComponentProps, memo } from 'react';
import { TalkEnd, TalkLead } from '~/bible/Talk';
import { ChatHeader as Theirs } from './ChatHeader.upstream';

export const ChatHeader = memo(function ChatHeader({ onNewThreadInProject: _new, onOpenProjectSettings: _settings, ...more }: ComponentProps<typeof Theirs>) {
  return (
    <>
      <TalkLead />
      <Theirs {...more} activeProject={null} />
      <TalkEnd />
    </>
  );
});
