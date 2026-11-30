import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMatcher, topicOf, isCrime, isTragedy, isNotAStory } from './match.mjs';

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
  assert.equal(topicOf('New bakery to open downtown this spring'), 'Openings & closings');
  assert.equal(topicOf('School board approves new calendar'), 'Schools');
  assert.equal(topicOf('Hersey excited to face Brother Rice for state title'), 'Sports');
});

test('openings and development are recognized first', () => {
  assert.equal(topicOf('Club Studio Fitness Coming to Elmhurst'), 'Openings & closings');
  assert.equal(topicOf('Level99 Entertainment Venue Taking Over Former Sears at Oakbrook Center'), 'Openings & closings');
  assert.equal(topicOf('Lots-a-Knots in Wauconda Debuting New Cafe and Bistro'), 'Openings & closings');
  assert.equal(topicOf('Bedford Park officials cut ribbon on The Wintrust Sports Complex'), 'Openings & closings');
  assert.equal(topicOf('15 townhomes coming to Harlem Avenue'), 'Development');
  assert.equal(topicOf('Highwood City Council pulls back approval of large development The Modena'), 'Development');
  assert.equal(topicOf('Grayslake issues permit for 2nd building on mega data center campus'), 'Development');
  assert.equal(topicOf('Marcus & Millichap brokers sale of industrial property in Buffalo Grove'), 'Development');
});

test('crime is detected', () => {
  for (const h of [
    '2 Luxury Cars Broken Into In Des Plaines, Items Taken',
    'Cicero man charged in killing of 86-year-old',
    'Feds charge 3 men in connection with Brink’s courier robbery in Lansing',
    'Police Reports: Car burglaries in multiple towns, package theft',
    'Shooter in SUV follows Amazon driver, fires multiple rounds',
    'Protect against utility scams over the holidays',
    'Grayslake teen is 4th suspect charged after teen lured to park',
  ]) assert.ok(isCrime(h), h);
});

test('ordinary local news is not crime', () => {
  for (const h of [
    'Fire department’s green wreath means we’re all still safe',
    'Police chief retires after 30 years with Naperville',
    'Hersey hits the winning shot in overtime',
    'EV battery plant planned near Joliet',
    'Holiday In The Park & Parade Coming To Downtown Glenview',
    'Rolling Meadows OKs Data Center Amid Outcry From Crowd',
  ]) assert.ok(!isCrime(h), h);
});

test('tragedies are detected', () => {
  assert.ok(isTragedy('Body pulled from Fox River in Batavia ID’d as Geneva firefighter'));
  assert.ok(isTragedy('Infant, young adult dead after vehicle slams into wall in Hazel Crest'));
  assert.ok(!isTragedy('Santa comes to town for six-night Naperville sleigh tour'));
});

test('digests and holiday hours', () => {
  assert.ok(isNotAStory("'Suspicious’ Fire At Shuttered Restaurant | Crematory Investigation | 2nd Oldest Bike Store: IL"));
  assert.ok(isNotAStory('🌱 Patch AM: Oak Lawn services set'));
  assert.ok(!isNotAStory('Club Studio Fitness Coming to Elmhurst'));
  assert.notEqual(topicOf('Thanksgiving, Black Friday 2026 Store Hours In Wheaton'), 'Openings & closings');
  assert.equal(topicOf('Winnetka Art Gallery Closing After 10 Years'), 'Openings & closings');
});
