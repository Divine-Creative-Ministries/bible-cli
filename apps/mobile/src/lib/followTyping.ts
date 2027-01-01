import { useCallback, useRef } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { TextInput, type GestureResponderEvent, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, type TextInputSelectionChangeEvent, type ViewInstance } from 'react-native';

/** One line and the space around it, so the cursor is never right at the edge. */
const LINE = 44;
const SETTLED_MS = 350;

/**
 * Keeps what's being typed above the keyboard. The page doesn't do it by
 * itself: not for a field that appears further down, and not as one grows past
 * the bottom. Put `frame` on a View around the ScrollView and `page` on the
 * ScrollView; `cursor` goes on a field that can get taller than the page, with a
 * name for each when there are several. `below` is what else to keep in sight
 * under the field.
 */
export function useFollowTyping(below = 0) {
  const still = useReducedMotion();
  const frame = useRef<ViewInstance>(null);
  const page = useRef<ScrollViewInstance>(null);
  const down = useRef(0);
  const atEnd = useRef(true);
  /** where you tapped in the field, and how tall it was then: what's typed there grows it above the cursor */
  const touched = useRef({ y: 0, tall: 0 });
  const tall = useRef(new Map<string, number>());
  const follow = useCallback(() => {
    const field = TextInput.State.currentlyFocusedInput();
    const content = page.current?.getInnerViewRef();
    if (!field || !content) return;
    // measured from the top of the page, not the screen: that stays true while the page is still moving
    field.measureLayout(content, (_x, y, _w, h) =>
      frame.current?.measureInWindow((_fx, _fy, _fw, room) => {
        // a field there's room for is shown whole: a line or two is at the top of it, not the bottom
        const fits = h + below + 30 <= room;
        // where the cursor is in a taller one: at the end, or where you tapped to put it
        const cursor = y + (fits || atEnd.current ? h : Math.min(h, touched.current.y + h - touched.current.tall + LINE / 2));
        const least = cursor + 18 + below - room;
        // in the middle it's a guess, and a guess never pulls the page back up
        const most = fits ? y - 12 : atEnd.current ? cursor - Math.min(h, LINE) - 12 : Infinity;
        const to = down.current < least ? least : Math.min(down.current, most);
        if (to !== down.current) page.current?.scrollTo({ y: Math.max(0, to), animated: true });
      }),
    );
  }, [below]);
  const again = useRef<ReturnType<typeof setTimeout>>(undefined);
  const changed = useCallback(() => {
    follow();
    // Android also scrolls a field it covered, just to its edge, and a long paste outruns the first try: look again once it's still
    clearTimeout(again.current);
    again.current = setTimeout(follow, SETTLED_MS);
  }, [follow]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    down.current = e.nativeEvent.contentOffset.y;
  }, []);
  /** Brings something that has just opened into sight, with `spare` room under it: all of it if it fits, and else from its top. */
  const show = useCallback((el: ViewInstance | null, spare: number) => {
    const content = page.current?.getInnerViewRef();
    if (!el || !content) return;
    el.measureLayout(content, (_x, y, _w, h) =>
      frame.current?.measureInWindow((_fx, _fy, _fw, room) => {
        const to = Math.max(0, Math.min(Math.max(down.current, y + h + spare - room), y - 12));
        if (Math.abs(to - down.current) > 1) page.current?.scrollTo({ y: to, animated: !still });
      }),
    );
  }, [still]);
  const cursor = (text: string, field = '') => ({
    onPressIn: (e: GestureResponderEvent) => {
      touched.current = { y: e.nativeEvent.locationY, tall: tall.current.get(field) ?? 0 };
    },
    onLayout: (e: LayoutChangeEvent) => {
      tall.current.set(field, e.nativeEvent.layout.height);
    },
    onSelectionChange: (e: TextInputSelectionChangeEvent) => {
      atEnd.current = e.nativeEvent.selection.end >= text.length;
    },
  });
  return {
    frame: { ref: frame, onLayout: changed, collapsable: false, style: { flex: 1 } },
    page: { ref: page, onScroll, scrollEventThrottle: 16, onContentSizeChange: changed },
    cursor,
    show,
  } as const;
}
export type FollowTyping = ReturnType<typeof useFollowTyping>;
