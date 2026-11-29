import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './TurfDetails.module.css';

const getDayName = (dateStr: string) => new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${dateStr}T00:00:00Z`));
const getDateNumber = (dateStr: string) => Number(dateStr.slice(-2));
const getMonthLabel = (dateStr: string) => new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(new Date(`${dateStr}T00:00:00Z`));

/** "Select Date" row of bookable dates with scroll buttons, shared by court and court-set booking. */
const DateSlider: React.FC<{ dates: string[]; selected: string | null; onSelect: (date: string) => void; emptyText: string }> = ({ dates, selected, onSelect, emptyText }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scroll = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const { scrollLeft, clientWidth } = scrollRef.current;
    const scrollAmount = clientWidth * 0.8;
    scrollRef.current.scrollTo({
      left: direction === 'left' ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
      behavior: 'smooth',
    });
  };

  return (
    <div className={styles.dateSelector}>
      <h4>Select Date</h4>
      <div className={styles.sliderWrapper}>
        <button type="button" className={styles.navBtn} aria-label="Scroll dates left" onClick={() => scroll('left')}><ChevronLeft size={18} /></button>
        <div className={styles.dateListContainer} ref={scrollRef}>
          {dates.length > 0 ? dates.map((date) => (
            <button
              type="button"
              key={date}
              aria-label={new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}
              aria-pressed={selected === date}
              className={`${styles.dateItem} ${selected === date ? styles.activeDate : ''}`}
              onClick={() => onSelect(date)}
            >
              <span className={styles.day}>{getDayName(date)}</span>
              <span className={styles.date}>{getDateNumber(date)}</span>
              <span className={styles.month}>{getMonthLabel(date)}</span>
            </button>
          )) : <p className={styles.emptyInline}>{emptyText}</p>}
        </div>
        <button type="button" className={styles.navBtn} aria-label="Scroll dates right" onClick={() => scroll('right')}><ChevronRight size={18} /></button>
      </div>
    </div>
  );
};

export default DateSlider;
