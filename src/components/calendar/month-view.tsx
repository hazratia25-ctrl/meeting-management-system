"use client";

import * as React from "react";
import { cn, fa } from "@/lib/utils";
import { toJalali } from "@/lib/jalali";
import {
  addDays,
  formatTime,
  monthTitle,
  shortDay,
  weekDates,
  zonedKey,
  type CalendarEvent,
} from "@/lib/calendar-utils";
import {
  CalendarToolbar,
  DayNumber,
  EventChip,
  WeekdayHeader,
  dayInfo,
  useCalendar,
  useControllable,
  useToday,
  type DayInfo,
} from "@/components/calendar/calendar-core";
import { OccasionsList } from "@/components/calendar/occasions-list";

export interface MonthViewProps {
  events?: CalendarEvent[];
  /** Any day in the week to show (controlled). */
  month?: Date;
  defaultMonth?: Date;
  onMonthChange?: (month: Date) => void;
  /** Selected day key "YYYY-MM-DD". */
  selected?: string;
  onDayClick?: (date: Date, info: DayInfo) => void;
  onEventClick?: (event: CalendarEvent) => void;
  /** Kept for API compatibility; week view shows up to this many event chips per day. */
  maxLanes?: number;
  /** Hide event chips when a separate selected-day panel displays the schedule. */
  showEvents?: boolean;
  /** Kept for API compatibility with previous month view. */
  fixedWeeks?: boolean;
  /** Show the built-in title and arrows. */
  toolbar?: boolean;
  className?: string;
}

/**
 * تقویم هفتگی شمسی: یک هفته از شنبه تا جمعه، نام کامل روزها،
 * انتخاب روز و نمایش مناسبت‌های همان هفته در فهرستی زیر تقویم.
 */
export function MonthView({
  events = [],
  month,
  defaultMonth,
  onMonthChange,
  selected,
  onDayClick,
  onEventClick,
  maxLanes = 1,
  showEvents = true,
  toolbar = true,
  className,
}: MonthViewProps) {
  const settings = useCalendar();
  const today = useToday();
  const [cursor, setCursor] = useControllable(month, defaultMonth ?? today, onMonthChange);
  const dates = React.useMemo(() => weekDates(cursor), [cursor]);
  const eventsByDay = React.useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of events) {
      const key = zonedKey(event.start, settings.timeZone);
      const list = map.get(key) ?? [];
      list.push(event);
      map.set(key, list);
    }
    return map;
  }, [events, settings.timeZone]);
  const { jy, jm } = toJalali(dates[0]);
  const title = `${shortDay(dates[0])} تا ${shortDay(dates[6])}`;
  const { jy: endYear, jm: endMonth } = toJalali(dates[6]);
  const subtitle = endYear === jy && endMonth === jm ? monthTitle(jy, jm) : `${monthTitle(jy, jm)} تا ${monthTitle(endYear, endMonth)}`;
  const visibleEvents = Math.max(0, maxLanes);

  return (
    <div className={cn("w-full space-y-3", className)}>
      {toolbar && (
        <CalendarToolbar
          className="mb-3"
          title={title}
          subtitle={subtitle}
          onPrev={() => setCursor(addDays(cursor, -7))}
          onNext={() => setCursor(addDays(cursor, 7))}
          onToday={() => setCursor(today)}
          prevLabel="هفته قبل"
          nextLabel="هفته بعد"
        />
      )}
      <div className="w-full min-w-0 max-w-full overflow-hidden rounded-surface border-line bg-card">
          <WeekdayHeader short={false} className="min-h-[30px] w-full min-w-0 grid-cols-[repeat(7,minmax(0,1fr))] border-b bg-muted/40 text-[7px] leading-[10px] sm:min-h-[32px] sm:text-[10px] sm:leading-3" />
          <div role="grid" aria-label={`هفته ${title}`} className="grid w-full min-w-0 grid-cols-[repeat(7,minmax(0,1fr))]">
            {dates.map((date) => {
              const info = dayInfo(date, settings, today);
              const dayEvents = eventsByDay.get(info.key) ?? [];
              return (
                <div
                  key={info.key}
                  role="row"
                  className={cn(
                    "relative flex h-[42px] min-h-0 min-w-0 flex-col items-center overflow-hidden border-s px-0 py-0 first:border-s-0 sm:h-[48px] sm:px-1",
                    (info.holiday || info.isWeekend) && "bg-destructive/[0.045]",
                    selected === info.key && "bg-[#17794F]/[0.06]",
                  )}
                >
                  <button
                    type="button"
                    role="gridcell"
                    aria-selected={selected === info.key}
                    aria-label={info.label + (dayEvents.length ? `، ${fa(dayEvents.length)} جلسه` : "")}
                    onClick={() => onDayClick?.(date, info)}
                    className="flex w-full shrink-0 flex-col items-center justify-center rounded-md py-0 outline-none transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <DayNumber info={info} selected={selected === info.key} size="sm" />
                    {dayEvents.length > 0 && <span aria-label="دارای جلسه" className="mt-1 size-1 rounded-full bg-[#17794F]" />}
                  </button>
                  {showEvents && <div className="mt-0.5 min-h-0 w-full space-y-0.5 overflow-hidden">
                    {dayEvents.slice(0, visibleEvents).map((event, index) => (
                      <EventChip
                        key={event.id}
                        event={event}
                        index={index}
                        compact
                        showTime
                        timeZone={settings.timeZone}
                        onClick={() => onEventClick?.(event)}
                        lead={formatTime(event.start, settings.timeZone)}
                        className="w-full justify-start"
                      />
                    ))}
                    {dayEvents.length > visibleEvents && (
                      <p className="text-center text-[10px] text-muted-foreground">
                        {fa(dayEvents.length - visibleEvents)} جلسه دیگر
                      </p>
                    )}
                  </div>}
                </div>
              );
            })}
          </div>
        </div>
      <OccasionsList
        range="week"
        date={cursor}
        showHijri={false}
        title="مناسبت‌های این هفته"
        className="mt-3"
      />
    </div>
  );
}
