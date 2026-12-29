import test from 'node:test';
import assert from 'node:assert/strict';
import { TiltFilter } from '../js/sensors.mjs';
import { PhoneInput } from '../js/phoneInput.mjs';

function simulate(points, interval = 20) {
  const detector = new TiltFilter();
  const events = [];
  let time = 0;
  for (const [duration, beta, gamma, rotation = 0] of points) {
    for (let t = 0; t < duration; t += interval) {
      const reading = detector.sample(beta, gamma, rotation, time);
      if (reading?.direction) events.push(reading.direction);
      time += interval;
    }
  }
  return events;
}

const rest = [800, 30, 0];
for (const interval of [8, 17, 50, 100, 166]) {
  test('Calibration and one event per gesture at ' + interval + ' ms sampling intervals', () => {
    const sequence = [rest, [1500, 30, 36], [900, 30, -36], rest, [1200, 30, -29]];
    assert.deepEqual(simulate(sequence, interval), ['right', 'left', 'left']);
  });
}
test('Tremor, spikes, ambiguous diagonals and missing readings do not trigger gestures', () => {
  assert.deepEqual(simulate([rest, [600, 33, 3], [60, 30, 45], rest, [900, 63, 33]]), []);
  assert.equal(new TiltFilter().sample(null, 0, 0, 20), null);
});
test('Recalibration works after rotation to landscape', () => {
  assert.deepEqual(simulate([rest, [800, 15, 50, 90], [900, 46, 50, 90]]), ['right']);
  assert.deepEqual(simulate([rest, [1000, -5, 0], rest, [1000, 65, 0]]), ['up', 'down']);
});
test('Crossing the 180-degree boundary does not cause a false gesture', () => {
  assert.deepEqual(
    simulate([
      [800, 179, 0],
      [1200, -179, 0],
    ]),
    []
  );
});

/** Mock browser behavior that angle sequences alone cannot reproduce. */
function fakeBrowser(t, api) {
  const browser = Object.assign(new EventTarget(), {
    screen: { orientation: new EventTarget() },
    DeviceOrientationEvent: api,
    isSecureContext: true,
  });
  const doc = new EventTarget();
  globalThis.window = browser;
  globalThis.document = doc;
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  return browser;
}

test('Play continues after sensor access is denied', async (t) => {
  fakeBrowser(t, { requestPermission: async () => 'denied' });
  let status;
  const phone = new PhoneInput(
    (s) => {
      status = s;
    },
    () => {}
  );
  await phone.start();
  assert.match(status, /abgelehnt/);
  assert.ok(!phone.active && !phone.pending);
});

test('Late permission cannot reactivate the sensor after navigation', async (t) => {
  let answer;
  fakeBrowser(t, {
    requestPermission: () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  });
  const phone = new PhoneInput(
    () => {},
    () => {}
  );
  const request = phone.start();
  phone.stop();
  answer('granted');
  await request;
  assert.ok(!phone.active);
});

test('Screen rotation discards the old reference', async (t) => {
  const browser = fakeBrowser(t, {});
  const phone = new PhoneInput(
    () => {},
    () => {}
  );
  await phone.start();
  for (let time = 0; time <= 1000; time += 20) phone.filter.sample(10, 0, 0, time);
  assert.ok(phone.filter.armed);
  browser.screen.orientation.dispatchEvent(new Event('change'));
  assert.equal(phone.filter.reference, null);
  assert.ok(!phone.filter.armed);
  phone.stop();
  assert.equal(phone.active, false);
});

test('All three thresholds survive recalibration', () => {
  for (const threshold of [15, 20, 30]) {
    const detector = new TiltFilter(threshold);
    for (const angle of [12, 18, 24, 34]) {
      detector.reset();
      let direction = null;
      for (let t = 0; t < 1800; t += 20) {
        const sample = detector.sample(25, t < 800 ? 0 : angle, 0, t);
        if (sample?.direction) direction = sample.direction;
      }
      assert.equal(direction, angle > threshold ? 'right' : null);
    }
  }
});

test('The triggering sample immediately reports a disarmed filter', () => {
  const filter = new TiltFilter();
  let hits = 0;
  for (let now = 0; now < 1600; now += 20) {
    const reading = filter.sample(0, now < 600 ? 0 : 30, 0, now);
    if (reading.direction) {
      hits++;
      assert.equal(reading.armed, false);
    }
  }
  assert.equal(hits, 1);
});

test('A direct reversal does not require returning to neutral', () => {
  const right = [900, 30, 35];
  const left = [900, 30, -35];
  assert.deepEqual(simulate([rest, right, [900, 30, 10], left]), ['right', 'left']);
  assert.deepEqual(simulate([rest, right, [900, 30, 9.5], left]), ['right', 'left']);
});

/** Feed a constant pose for a number of 20 ms samples. */
function hold(filter, start, count, beta, gamma, alpha) {
  const events = [];
  let reading;
  for (let i = 0; i < count; i++) {
    reading = filter.sample(beta, gamma, 0, start + i * 20, alpha);
    if (reading?.direction) events.push(reading.direction);
  }
  return { events, reading };
}

test('Brief loss of alpha preserves calibration and interrupts dwell time', () => {
  const f = new TiltFilter();
  hold(f, 0, 40, 80, 0, 10);
  const reference = f.reference;
  hold(f, 800, 7, 80, 32, 10);
  assert.equal(hold(f, 940, 6, 80, 32, null).reading, null);
  assert.deepEqual(hold(f, 1060, 3, 80, 32, 10).events, []);
  assert.equal(f.reference, reference);
  assert.deepEqual(hold(f, 1120, 25, 80, 32, 10).events, ['right']);
});

test('Persistent loss of alpha recovers on two axes without a false gesture', () => {
  const f = new TiltFilter();
  hold(f, 0, 40, 80, 0, 10);
  assert.equal(hold(f, 800, 16, 50, 5, null).reading.ready, false);
  const fallback = hold(f, 1120, 40, 50, 5, null);
  assert.equal(fallback.reading.ready, true);
  assert.deepEqual(fallback.events, []);
  assert.deepEqual(hold(f, 1920, 40, 50, 35, null).events, ['right']);
  assert.deepEqual(hold(f, 2720, 40, 50, 35, 140).events, []);
  f.reset();
  hold(f, 3520, 40, 80, 0, 10);
  assert.ok(f.reference.frame);
});

test('Loss during initial calibration restarts the stability window', () => {
  const f = new TiltFilter();
  hold(f, 0, 15, 85, 0, 1);
  assert.equal(hold(f, 300, 18, 85, 0, null).reading.ready, false);
  assert.equal(hold(f, 660, 40, 85, 0, null).reading.ready, true);
});

test('Equivalent upright orientations cannot produce phantom gestures', () => {
  const f = new TiltFilter();
  for (let now = 0; now < 2000; now += 20) {
    const gamma = now % 40 === 0 ? 70 : -70;
    const sample = f.sample(90, gamma, 0, now, 180 - gamma);
    assert.equal(sample.direction, undefined);
    if (now >= 500) assert.equal(sample.ready, true);
  }
});

test('Repeating a held direction requires a stable neutral interval', () => {
  const right = [800, 30, 35];
  assert.deepEqual(simulate([rest, right, [800, 30, 11], right]), ['right']);
  assert.deepEqual(simulate([rest, right, [800, 30, 9], right]), ['right', 'right']);
});

// Construct the requested physical angle on the unit sphere. Simply
// adding Euler angles would distort diagonal tests for larger tilts.
function tiltedPose(base, heading, angle) {
  const rad = Math.PI / 180;
  const bearing = heading * rad;
  const distance = angle * rad;
  return [
    base + Math.atan2(Math.sin(distance) * Math.sin(bearing), Math.cos(distance)) / rad,
    Math.asin(Math.sin(distance) * Math.cos(bearing)) / rad,
  ];
}

for (const base of [0, 60, 90]) {
  for (const threshold of [15, 20, 30]) {
    test('Spatial sectors with a ' + base + '° baseline and ' + threshold + '° sensitivity', () => {
      for (const [i, direction] of ['right', 'down', 'left', 'up'].entries()) {
        for (const offset of [0, 34, 36, 45]) {
          const filter = new TiltFilter(threshold);
          hold(filter, 0, 40, base, 0, 12);
          const [beta, gamma] = tiltedPose(base, i * 90 + offset, threshold + 2);
          const { events } = hold(filter, 800, 40, beta, gamma, 12);
          assert.deepEqual(events, offset < 35 ? [direction] : []);
        }
      }
    });
  }
}
