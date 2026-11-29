import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMatcher, topicOf } from './match.mjs';

const { findTowns, regionOf } = buildMatcher(JSON.parse(readFileSync(new URL('../config/regions.json', import.meta.url))));
const towns = (s) => findTowns(s).sort();

test('finds suburbs and their regions', () => {
  assert.deepEqual(towns('Body pulled from Fox River in Batavia ID’d as Geneva firefighter'), ['Batavia', 'Geneva']);
  assert.equal(regionOf('Naperville'), 'west');
  assert.equal(regionOf('Evanston'), 'north-shore');
});

test('longer names win over the names inside them', () => {
  assert.deepEqual(towns('North Aurora approves budget'), ['North Aurora']);
  assert.deepEqual(towns('South Elgin and Elgin share a road plan'), ['Elgin', 'South Elgin']);
  assert.deepEqual(towns('La Grange Park library expands'), ['La Grange Park']);
});

test('aliases map to the town', () => {
  assert.deepEqual(towns('Saint Charles holiday parade'), ['St. Charles']);
  assert.deepEqual(towns('New shops coming to Woodfield Mall'), ['Schaumburg']);
});

test('street names and look-alikes are ignored', () => {
  assert.deepEqual(towns('Crash on Harlem and Oak Park Avenue'), []);
  assert.deepEqual(towns('Aurora Borealis visible tonight'), []);
});

test('ambiguous town names need local context', () => {
  assert.deepEqual(towns('A summit on justice reform is worth watching'), []);
  assert.deepEqual(towns('The Justice Department sued'), []);
  assert.deepEqual(towns('Worth police investigate a break-in'), ['Worth']);
  assert.deepEqual(towns('Teen hurt in southwest suburban Justice'), ['Justice']);
  assert.deepEqual(towns('Firefighter from Geneva, Illinois, honored'), ['Geneva']);
  assert.deepEqual(towns('Talks resume in Geneva'), []);
});

test('topics', () => {
  assert.equal(topicOf('Infant dead after crash in Hazel Crest'), 'Public safety');
  assert.equal(topicOf('New bakery to open downtown this spring'), 'Openings & closings');
  assert.equal(topicOf('School board approves new calendar'), 'Schools');
  assert.equal(topicOf('Hersey excited to face Brother Rice for state title'), 'Sports');
});
