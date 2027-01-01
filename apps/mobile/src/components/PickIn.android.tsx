/**
 * Android's own calendar and clock, over the page, on our paper and in our ink.
 * Android's colors for them are lavender, and the hour that's picked came out dark blue on black.
 */
import React from 'react';
import { DatePickerDialog, Host, TimePickerDialog, type DatePickerElementColors, type TimePickerElementColors } from '@expo/ui/jetpack-compose';
import { useTheme } from '@/theme/ThemeProvider';
import type { Pick } from './PickIn';
import { isNight } from './WidgetPreview';

export function PickIn({ mode, at, most, onPick, onClose }: Pick) {
  const { c } = useTheme();
  const night = isNight(c);
  const clock: TimePickerElementColors = {
    containerColor: c.raised,
    clockDialColor: c.fill,
    clockDialContentColor: c.text,
    clockDialSelectedContentColor: c.onPrimary,
    selectorColor: c.primary,
    timeSelectorContainerColor: c.fill,
    timeSelectorContentColor: c.text,
    timeSelectorSelectedContainerColor: c.primary,
    timeSelectorSelectedContentColor: c.onPrimary,
    periodSelectorBorderColor: c.line,
    periodSelectorContainerColor: c.raised,
    periodSelectorContentColor: c.text,
    periodSelectorSelectedContainerColor: c.gold,
    periodSelectorSelectedContentColor: c.onGold,
  };
  const calendar: DatePickerElementColors = {
    containerColor: c.raised,
    titleContentColor: c.text2,
    headlineContentColor: c.text,
    weekdayContentColor: c.text2,
    subheadContentColor: c.text2,
    navigationContentColor: c.text,
    yearContentColor: c.text,
    currentYearContentColor: c.text,
    selectedYearContainerColor: c.primary,
    selectedYearContentColor: c.onPrimary,
    dayContentColor: c.text,
    selectedDayContainerColor: c.primary,
    selectedDayContentColor: c.onPrimary,
    todayContentColor: c.text,
    todayDateBorderColor: c.text2,
    dividerColor: c.line,
  };
  // what's left takes this one: the words on the buttons, which are ink on a light page
  const color = night ? c.gold : c.text;
  return (
    <Host colorScheme={night ? 'dark' : 'light'}>
      {mode === 'time' ? (
        <TimePickerDialog initialDate={at.toISOString()} showVariantToggle color={color} elementColors={clock} onDateSelected={onPick} onDismissRequest={onClose} />
      ) : (
        <DatePickerDialog
          // the calendar counts in days of UTC, and `at` is a moment here
          initialDate={new Date(Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())).toISOString()}
          selectableDates={most ? { end: most } : undefined}
          color={color}
          elementColors={calendar}
          onDateSelected={(d) => onPick(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), at.getHours(), at.getMinutes()))}
          onDismissRequest={onClose}
        />
      )}
    </Host>
  );
}
