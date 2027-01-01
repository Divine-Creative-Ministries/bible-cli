/** Every book as a page of the fan, lit by how much of it matches. Slide across it to a book, and it stays there. */
import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { byBookNum } from '@divine-creative-ministries/bible-core';
import { Field, useTheme } from '@/theme/ThemeProvider';
import { radius, TOUCH } from '@/theme/tokens';
import { FanPicker } from './brand';
import { Txt } from './Txt';
import { LinkText } from './ui';

interface Props {
  /** index 0 is Genesis */
  values: number[];
  /** what's being counted, one and many: verse, verses */
  noun: readonly [string, string];
  /** opens the spoken description: "living water is in" */
  spoken: string;
  /** the book it's on, or null for all of them */
  book: number | null;
  onBook: (book: number | null) => void;
}

export function BookFan(props: Props) {
  return (
    <Field field="night">
      <Panel {...props} />
    </Field>
  );
}

function Panel({ values, noun, spoken, book, onBook }: Props) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const total = values.reduce((sum, v) => sum + v, 0);
  const books = values.filter(Boolean).length;
  const n = book ? (values[book - 1] ?? 0) : total;
  const many = (count: number) => `${count === 1 ? noun[0] : noun[1]}`;
  const name = byBookNum.get(book ?? 0)?.name;
  const inBooks = `${many(total)} in ${books} ${books === 1 ? 'book' : 'books'}`;
  const top = values.map((v, i) => ({ v, name: byBookNum.get(i + 1)?.name })).sort((a, b) => b.v - a.v).slice(0, 3).filter((b) => b.v);
  return (
    <View style={[styles.panel, { backgroundColor: c.bg }]}>
      <FanPicker
        values={values}
        width={Math.min(360, width - 72)}
        book={book}
        onBook={onBook}
        label={`${spoken} ${total} ${inBooks}. Most in ${top.map((b) => `${b.name}, ${b.v}`).join('; ')}.`}
        said={book ? `${name}, ${n} ${many(n)}` : 'Every book'}
      />
      <Txt v="display" style={{ marginTop: 10 }} accessibilityElementsHidden importantForAccessibility="no">
        {n.toLocaleString()}
      </Txt>
      <Txt v="small" soft style={{ textAlign: 'center', paddingHorizontal: 18 }} accessibilityElementsHidden importantForAccessibility="no">
        {book ? `${many(n)} in ${name}` : inBooks}
      </Txt>
      {/* the same height either way, so the fan doesn't move under your thumb */}
      <View style={styles.below}>
        {book ? (
          <LinkText style={{ alignSelf: 'center' }} onPress={() => onBook(null)}>
            Show every book
          </LinkText>
        ) : (
          <Txt v="note" soft style={{ textAlign: 'center' }} accessibilityElementsHidden importantForAccessibility="no">
            Slide along the fan to see one book
          </Txt>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginHorizontal: 14, borderRadius: radius.sheet, paddingTop: 26, paddingBottom: 8, alignItems: 'center' },
  below: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: 18 },
});
