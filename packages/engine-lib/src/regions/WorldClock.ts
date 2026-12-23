/**
 * Game time of the region world: a count of ticks since the scenario's start
 * date. The calendar is worked out with integers rather than Date, so a tick
 * is the same day on every machine and in every time zone.
 */
export interface WorldTime {
  year: number;
  /** 1-12 */
  month: number;
  /** 1-31 */
  day: number;
  hour: number;
  minute: number;
}

const MINUTES_PER_DAY = 24 * 60;
const DAYS_PER_ERA = 146097; // 400 Gregorian years

export class WorldClock {
  private readonly startDay: number;
  private readonly minutesPerTick: number;
  private _tick = 0;

  /**
   * @param startDate the scenario's start, as "1936-01-01"; tick 0 is its
   * midnight.
   */
  constructor(
    startDate: string,
    readonly ticksPerDay: number,
  ) {
    if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
      throw new Error(`bad ticks per day: ${ticksPerDay}`);
    }
    this.minutesPerTick = MINUTES_PER_DAY / ticksPerDay;
    if (!Number.isInteger(this.minutesPerTick)) {
      throw new Error(`${ticksPerDay} ticks don't split a day evenly`);
    }
    this.startDay = parseDay(startDate);
  }

  get tick(): number {
    return this._tick;
  }

  advance(ticks = 1): void {
    if (!Number.isInteger(ticks) || ticks < 0) {
      throw new Error(`bad tick count: ${ticks}`);
    }
    this._tick += ticks;
  }

  /** Whole days since the start date. */
  get day(): number {
    return Math.floor(this._tick / this.ticksPerDay);
  }

  time(): WorldTime {
    const minutes = (this._tick % this.ticksPerDay) * this.minutesPerTick;
    return {
      ...dateOfDay(this.startDay + this.day),
      hour: Math.floor(minutes / 60),
      minute: minutes % 60,
    };
  }
}

/** "1936-01-01" */
export function formatWorldDate(time: WorldTime): string {
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(time.year, 4)}-${pad(time.month, 2)}-${pad(time.day, 2)}`;
}

/** "06:00" */
export function formatWorldHour(time: WorldTime): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(time.hour)}:${pad(time.minute)}`;
}

function parseDay(date: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) throw new Error(`bad date: ${date}`);
  const [year, month, day] = [match[1], match[2], match[3]].map(Number);
  const serial = dayOfDate(year, month, day);
  // "1936-02-30" would otherwise run on into March.
  const back = dateOfDay(serial);
  if (back.year !== year || back.month !== month || back.day !== day) {
    throw new Error(`no such date: ${date}`);
  }
  return serial;
}

/**
 * Days since 0000-03-01. Years are counted from March so that the leap day is
 * the last day of the year (Howard Hinnant's days_from_civil).
 */
function dayOfDate(year: number, month: number, day: number): number {
  const y = month > 2 ? year : year - 1;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const monthFromMarch = (month + 9) % 12;
  const dayOfYear = Math.floor((153 * monthFromMarch + 2) / 5) + day - 1;
  return (
    era * DAYS_PER_ERA +
    yearOfEra * 365 +
    Math.floor(yearOfEra / 4) -
    Math.floor(yearOfEra / 100) +
    dayOfYear
  );
}

/** The inverse of dayOfDate. */
function dateOfDay(serial: number): {
  year: number;
  month: number;
  day: number;
} {
  const era = Math.floor(serial / DAYS_PER_ERA);
  const dayOfEra = serial - era * DAYS_PER_ERA;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const dayOfYear =
    dayOfEra -
    (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthFromMarch = Math.floor((5 * dayOfYear + 2) / 153);
  const month = monthFromMarch < 10 ? monthFromMarch + 3 : monthFromMarch - 9;
  return {
    year: era * 400 + yearOfEra + (month <= 2 ? 1 : 0),
    month,
    day: dayOfYear - Math.floor((153 * monthFromMarch + 2) / 5) + 1,
  };
}
