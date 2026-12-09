/*
  Copyright 2020-2026 Lowdefy, Inc

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
*/
/*
  DERIVED FROM:
  nunjucks-date-filter
  https://github.com/piwi/nunjucks-date-filter

  Copyright (c) 2015 Pierre Cassat
  Licensed under the Apache 2.0 license.
*/

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import 'dayjs/locale/fr.js';
import nunjucks from 'nunjucks';
import dateFilter from './dateFilter.js';
import { describe, expect, test } from 'vitest';

dayjs.extend(utc);

const testDate = new Date('2015-03-21');
const testDayjs = dayjs(testDate);
const testDayjsPlus = dayjs(testDate).add(7, 'days');
const testFilterName = 'custom_filter';
const testFormat = 'YYYY';
const testDefFormat = 'YYYY-MM-DD';

const env = new nunjucks.Environment();
const renderNunjucks = (filter, str) => {
  if (str === undefined) {
    str = `{{ my_date | ${filter ?? 'date'} }}`;
  }
  return env.renderString(str, { my_date: testDate });
};

describe('dateFunction - format arg', () => {
  test('no arg - using default format', () => {
    expect(dateFilter(testDate)).toEqual(testDayjs.format());
  });

  test('using "' + testFormat + '" arg', () => {
    expect(dateFilter(testDate, testFormat)).toEqual(testDayjs.format(testFormat));
  });
});

describe('dateFunction - moment method calls', () => {
  test('using the "add" method', () => {
    expect(dateFilter(testDate, 'add', 7, 'days').format()).toEqual(testDayjsPlus.format());
  });
  test('using the "utc" method', () => {
    expect(dateFilter(testDate, 'utc').format()).toEqual(dayjs(testDate).utc().format());
  });
});

describe('nunjucksFilter - filter installation', () => {
  test('using default filter name "date" manually', () => {
    env.addFilter('date', dateFilter);
    expect(typeof renderNunjucks()).toEqual('string');
    expect(renderNunjucks()).toEqual(testDayjs.format());
  });

  test('using filter auto-install with default filter name', () => {
    dateFilter.install(env);
    expect(typeof renderNunjucks()).toEqual('string');
    expect(renderNunjucks()).toEqual(testDayjs.format());
  });

  test('using filter auto-install with default filter name and no "env"', () => {
    dateFilter.install();
    expect(typeof renderNunjucks()).toEqual('string');
    expect(renderNunjucks()).toEqual(testDayjs.format());
  });

  test('using filter auto-install with custom filter name', () => {
    dateFilter.install(env, testFilterName);
    expect(typeof renderNunjucks(testFilterName)).toEqual('string');
    expect(renderNunjucks(testFilterName)).toEqual(testDayjs.format());
  });
});

describe('nunjucksFilter - default date format', () => {
  test('using no arg', () => {
    env.addFilter('date', dateFilter);
    dateFilter.setDefaultFormat(testDefFormat);
    expect(dateFilter(testDate)).toEqual(testDayjs.format(testDefFormat));
    dateFilter.setDefaultFormat(null);
  });
});

describe('nunjucksFilter - format calls', () => {
  test('using "' + testFormat + '" arg', () => {
    env.addFilter('date', dateFilter);
    expect(typeof renderNunjucks('date', '{{ my_date | date("' + testFormat + '") }}')).toEqual(
      'string'
    );
    expect(renderNunjucks('date', '{{ my_date | date("' + testFormat + '") }}')).toEqual(
      testDayjs.format(testFormat)
    );
  });
});

describe('nunjucksFilter - format calls with custom default date format', () => {
  test('using no arg', () => {
    env.addFilter('date', dateFilter);
    dateFilter.setDefaultFormat(testDefFormat);
    expect(typeof renderNunjucks()).toEqual('string');
    expect(renderNunjucks()).toEqual(testDayjs.format(testDefFormat));
    dateFilter.setDefaultFormat(null);
  });
});

describe('nunjucksFilter - moment methods calls', () => {
  test('using method chaining', () => {
    env.addFilter('date', dateFilter);
    expect(typeof renderNunjucks('date', '{{ my_date | date("add", 7, "days") | date }}')).toEqual(
      'string'
    );
    expect(renderNunjucks('date', '{{ my_date | date("add", 7, "days") | date }}')).toEqual(
      testDayjsPlus.format()
    );
  });
  test('utc method', () => {
    expect(renderNunjucks('date', '{{ my_date | date("utc") | date }}')).toEqual(
      dayjs(testDate).utc().format()
    );
  });
});

describe('nunjucksFilter - return nunjucks errors', () => {
  test('using no arg', () => {
    env.addFilter('date', dateFilter);
    dateFilter.setDefaultFormat(testDefFormat);
    expect(renderNunjucks('date', '{{ my_date | date(111)}}')).toMatch(/^TypeError:/);
    dateFilter.setDefaultFormat(null);
  });
  test('using no arg', () => {
    env.addFilter('date', dateFilter);
    dateFilter.setDefaultFormat(testDefFormat);
    expect(renderNunjucks('date', '{{ false | date }}')).toEqual('Invalid date');
    dateFilter.setDefaultFormat(null);
  });
});

describe('dateFilter - edge cases', () => {
  test('none', () => {
    expect(dateFilter(null)).toEqual('');
    expect(dateFilter(undefined)).toEqual('');
  });
  test('booleans', () => {
    expect(dateFilter(true)).toEqual('Invalid date');
    expect(dateFilter(false)).toEqual('Invalid date');
  });
  test('strings', () => {
    expect(dateFilter('')).toEqual('Invalid date');
    expect(dateFilter('x')).toEqual('Invalid date');
    expect(dateFilter('2020-01-02')).toEqual(dayjs('2020-01-02').format());
  });
  test('arrays and objects', () => {
    expect(dateFilter([])).toEqual('Invalid date');
    expect(dateFilter({})).toEqual('Invalid date');
  });
  test('numbers', () => {
    expect(dateFilter(0)).toEqual(dayjs(0).format());
    expect(dateFilter(1)).toEqual(dayjs(1).format());
    expect(dateFilter(-1)).toEqual(dayjs(-1).format());
    expect(dateFilter(0.1)).toEqual(dayjs(0.1).format());
    expect(dateFilter(-0.1)).toEqual(dayjs(-0.1).format());
  });
});

describe('dateFilter - locale', () => {
  // The bundle keeps dayjs external, so the filter formats with the app's dayjs and its locale.
  test('dateFilter formats with the locale set on the shared dayjs', () => {
    const previousLocale = dayjs.locale();
    dayjs.locale('fr');
    try {
      expect(dateFilter('2015-03-21T12:00:00Z', 'MMMM dddd')).toEqual('mars samedi');
    } finally {
      dayjs.locale(previousLocale);
    }
  });
});

// Expected values are moment 2.30.1's output for the same date and token, which templates
// written for the moment date filter rely on.
describe('dateFilter - moment format tokens', () => {
  const date = '2026-08-28T09:11:07.123Z';
  const newYear = '2027-01-01T00:05:09.007Z';

  test.each([
    ['M', '8'],
    ['Mo', '8th'],
    ['MM', '08'],
    ['MMM', 'Aug'],
    ['MMMM', 'August'],
    ['Q', '3'],
    ['Qo', '3rd'],
    ['D', '28'],
    ['Do', '28th'],
    ['DD', '28'],
    ['DDD', '240'],
    ['DDDo', '240th'],
    ['DDDD', '240'],
    ['d', '5'],
    ['do', '5th'],
    ['dd', 'Fr'],
    ['ddd', 'Fri'],
    ['dddd', 'Friday'],
    ['e', '5'],
    ['E', '5'],
    ['w', '35'],
    ['wo', '35th'],
    ['ww', '35'],
    ['W', '35'],
    ['Wo', '35th'],
    ['WW', '35'],
    ['YY', '26'],
    ['YYYY', '2026'],
    ['YYYYYY', '+002026'],
    ['Y', '2026'],
    ['y', '2026'],
    ['yo', '2026th'],
    ['N', 'AD'],
    ['NN', 'AD'],
    ['NNN', 'AD'],
    ['NNNN', 'Anno Domini'],
    ['NNNNN', 'AD'],
    ['gg', '26'],
    ['gggg', '2026'],
    ['GG', '26'],
    ['GGGG', '2026'],
    ['A', 'AM'],
    ['a', 'am'],
    ['H', '9'],
    ['HH', '09'],
    ['h', '9'],
    ['hh', '09'],
    ['k', '9'],
    ['kk', '09'],
    ['m', '11'],
    ['mm', '11'],
    ['s', '7'],
    ['ss', '07'],
    ['S', '1'],
    ['SS', '12'],
    ['SSS', '123'],
    ['SSSS', '1230'],
    ['SSSSSSSSS', '123000000'],
    ['z', ''],
    ['zz', ''],
    ['Z', '+00:00'],
    ['ZZ', '+0000'],
    ['X', '1787908267'],
    ['x', '1787908267123'],
    ['LT', '9:11 AM'],
    ['LTS', '9:11:07 AM'],
    ['L', '08/28/2026'],
    ['l', '8/28/2026'],
    ['LL', 'August 28, 2026'],
    ['ll', 'Aug 28, 2026'],
    ['LLL', 'August 28, 2026 9:11 AM'],
    ['lll', 'Aug 28, 2026 9:11 AM'],
    ['LLLL', 'Friday, August 28, 2026 9:11 AM'],
    ['llll', 'Fri, Aug 28, 2026 9:11 AM'],
  ])('%s', (format, expected) => {
    expect(dateFilter(date, format)).toEqual(expected);
  });

  test.each([
    ['DDDD', '001'],
    ['DDDo', '1st'],
    ['k', '24'],
    ['SS', '00'],
    ['w', '1'],
    ['W', '53'],
    ['gg', '27'],
    ['gggg', '2027'],
    ['GG', '26'],
    ['GGGG', '2026'],
  ])('%s at the turn of the year', (format, expected) => {
    expect(dateFilter(newYear, format)).toEqual(expected);
  });

  test('a date in UTC mode prints the zone name', () => {
    expect(dateFilter(dayjs.utc(date), 'z')).toEqual('UTC');
    expect(dateFilter(dayjs.utc(date), 'zz')).toEqual('Coordinated Universal Time');
  });

  test('tokens mixed with text and escapes', () => {
    expect(dateFilter(date, 'dddd, Do MMMM YYYY [at] LT, [week] Wo, DDDo [day]')).toEqual(
      'Friday, 28th August 2026 at 9:11 AM, week 35th, 240th day'
    );
    expect(dateFilter(date, '[Do Mo LTS] Do')).toEqual('Do Mo LTS 28th');
  });

  test('through a nunjucks template', () => {
    expect(env.renderString("{{ t | date('Do MMM YYYY') }}", { t: date })).toEqual('28th Aug 2026');
    expect(env.renderString("{{ t | date('lll') }}", { t: date })).toEqual('Aug 28, 2026 9:11 AM');
  });

  test("an invalid date prints moment's text", () => {
    expect(dateFilter('x', 'LL')).toEqual('Invalid date');
    expect(dateFilter('x', 'Do')).toEqual('Invalid date');
  });
});
