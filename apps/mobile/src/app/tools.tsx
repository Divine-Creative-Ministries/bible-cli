/** Everything Bible CLI can do, in one list. Tapping one opens it, so nothing here has to be remembered. */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IconName } from '@/components/Icon';
import { usePageViews } from '@/components/pageViews';
import { Txt } from '@/components/Txt';
import { Group, pageWidth, PushedHeader, Row, SectionLabel, Toggle } from '@/components/ui';
import { useSettings } from '@/data/settings';
import { passageName } from '@/lib/names';
import { useStore } from '@/lib/store';
import { listen } from '@/listen/player';
import { agentsStore } from '@/sync/agents';
import { useTheme } from '@/theme/ThemeProvider';

interface Tool {
  icon: IconName;
  title: string;
  says: string;
  open: Href | (() => void);
}

function Tools({ name, says, all, children }: { name: string; says?: string; all: Tool[]; children?: React.ReactNode }) {
  return (
    <>
      <SectionLabel>{name}</SectionLabel>
      {says ? (
        <Txt v="note" soft style={{ paddingHorizontal: 26, marginTop: -4, marginBottom: 10 }}>
          {says}
        </Txt>
      ) : null}
      <Group>
        {children}
        {all.map((t, i) => (
          <Row key={t.title} icon={t.icon} title={t.title} subtitle={t.says} onPress={() => (typeof t.open === 'function' ? t.open() : router.push(t.open))} chevron last={i === all.length - 1} />
        ))}
      </Group>
    </>
  );
}

export default function ToolsScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { position, place, translation } = useSettings();
  const views = usePageViews();
  const connected = useStore(agentsStore, (s) => !!s.agents?.length);
  const at = place && place % 1000 ? place : position.book * 1e6 + position.chapter * 1e3 + 1;
  const v = String(at);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PushedHeader title="All tools" />
      <ScrollView contentContainerStyle={[pageWidth, { paddingBottom: insets.bottom + 40 }]}>
        <Tools
          name="Read"
          all={[
            { icon: 'listen', title: 'Listen', says: 'The Bible read aloud', open: () => (listen(position.book, position.chapter), router.push('/listen')) },
            { icon: 'plans', title: 'Reading plans', says: 'Your own, or one an agent makes for you', open: () => router.dismissTo('/plans') },
            { icon: 'sun', title: 'Light for today', says: 'A verse every day, as a notification', open: '/daylight' },
            { icon: 'bell', title: 'Reminder to pray', says: 'At the time and on the days you choose', open: '/remind' },
            { icon: 'widget', title: 'Widgets', says: 'Your place, plans and highlights on your home screen', open: '/home-screen' },
          ]}
        >
          <Row icon="original" title="Interlinear" subtitle="Greek or Hebrew under every verse" right={<Toggle value={views.interlinear} onValueChange={views.toggleInterlinear} label="Interlinear" />} />
          <Row icon="split" title="Split view" subtitle={views.split ? `The ${translation} with the ${views.split}` : 'Two versions, one above the other'} right={<Toggle value={!!views.split} onValueChange={views.toggleSplit} label="Split view" />} />
        </Tools>

        <Tools
          name="Find"
          all={[
            { icon: 'search', title: 'Search', says: 'By a word, a reference, or how you remember it', open: '/search' },
            { icon: 'scan', title: 'Find a page', says: 'Point the camera at a printed Bible to open it here', open: '/scan' },
            { icon: 'bible', title: 'Hebrew and Greek words', says: 'Look one up by its English', open: '/lexicon' },
          ]}
        />

        <Tools
          name="Study a verse"
          says={`These open on ${passageName(at)}, where you are now. Tap any verse in the reader to use them there.`}
          all={[
            { icon: 'around', title: 'Around this passage', says: 'Maps, times, families and study notes', open: { pathname: '/around', params: { v } } },
            { icon: 'original', title: 'Word by word', says: 'What each Greek or Hebrew word means, and where else it’s used', open: { pathname: '/word', params: { v, t: translation } } },
            { icon: 'refs', title: 'Cross-references', says: 'Other passages that go with it', open: { pathname: '/refs', params: { v } } },
            { icon: 'compare', title: 'Compare', says: 'The same verse in each version', open: { pathname: '/compare', params: { v } } },
            { icon: 'picture', title: 'Poster', says: 'A picture of it to share', open: { pathname: '/poster', params: { v, t: translation } } },
          ]}
        />

        <Tools
          name="Write"
          all={[
            { icon: 'note', title: 'Notes', says: 'With headings, bullets, bold and italics', open: '/note' },
            { icon: 'mic', title: 'Record a note', says: 'Talk, and it’s written down for you', open: { pathname: '/note', params: { record: '1' } } },
            { icon: 'scan', title: 'Scan your notes', says: 'Paper to text, handwriting too', open: { pathname: '/note', params: { scan: '1' } } },
            { icon: 'people', title: 'Sermon notes', says: 'What was said, and what stood out', open: { pathname: '/note', params: { type: 'sermon' } } },
            { icon: 'questions', title: 'Questions', says: 'Save one now and come back to it', open: '/ask' },
            { icon: 'trash', title: 'Recently Deleted', says: 'Put back something from the last 30 days', open: '/deleted' },
          ]}
        />

        <Tools
          name="Your AI"
          all={[
            { icon: 'send', title: 'Ask an AI', says: 'About the chapter you’re on', open: '/send' },
            connected ? { icon: 'agents', title: 'Your agents', says: 'What they’ve done, and what they can see', open: () => router.dismissTo('/agents') } : { icon: 'link', title: 'Connect an AI', says: 'So it can look things up and save to your study', open: '/connect' },
            { icon: 'info', title: 'What an agent can do', says: 'A short tour', open: '/tour' },
          ]}
        />
      </ScrollView>
    </View>
  );
}
