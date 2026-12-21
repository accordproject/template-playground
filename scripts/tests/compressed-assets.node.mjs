/*
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';

// Exercise the deployed entry point without adding module exports to the edge function.
const source = readFileSync(new URL('../../deploy/cloudfront/compressed-assets.js', import.meta.url), 'utf8');
const handler = runInNewContext(source + '\nhandler');

function rewrite(uri, header) {
  const headers = header ? { 'accept-encoding': header } : {};
  return handler({ request: { uri, headers } }).uri;
}

describe('CloudFront asset encoding', () => {
  for (const [value, suffix] of [
    ['br;q=0, gzip', '.gz'],
    ['br;q=0.0, gzip', '.gz'],
    ['br;q=0.00, gzip', '.gz'],
    ['br;q=0.000, gzip', '.gz'],
    ['gzip;q=0.000', ''],
    ['br;q=0.2, gzip;q=1', '.gz'],
    ['gzip, br;q=0.9', '.gz'],
    ['gzip;q=0.3, br;q=0.8', '.br'],
    ['gzip, br', '.br'],
    ['br;q=0.001, gzip;q=0', '.br'],
    ['BR; Q=0.000, GZip', '.gz'],
    ['br;q=0, gzip;q=0', ''],
    ['identity;q=1, gzip;q=0.5', ''],
    ['deflate', ''],
  ]) {
    it('selects the expected asset for ' + value, () => {
      assert.equal(rewrite('/assets/main.js', { value }), '/assets/main.js' + suffix);
    });
  }

  it('considers all Accept-Encoding field lines for CSS', () => {
    const header = { value: 'br;q=0', multiValue: [{ value: 'br;q=0' }, { value: 'gzip' }] };
    assert.equal(rewrite('/assets/main.css', header), '/assets/main.css.gz');
  });

  it('leaves the URI alone for absent or empty headers', () => {
    assert.equal(rewrite('/assets/main.js'), '/assets/main.js');
    assert.equal(rewrite('/assets/main.js', { value: '' }), '/assets/main.js');
  });

  it('does not rewrite unrelated files or already compressed assets', () => {
    for (const uri of ['/main.js', '/assets/logo.png', '/assets/main.js.br']) {
      assert.equal(rewrite(uri, { value: 'br' }), uri);
    }
  });
});
