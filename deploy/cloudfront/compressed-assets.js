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

// CloudFront Function (runtime cloudfront-js-2.0), associated with the
// viewer-request event of the default cache behaviour.
//
// The deploy workflow uploads every /assets/*.js and /assets/*.css file three
// times: raw, as `<file>.br` (Content-Encoding: br) and as `<file>.gz`
// (Content-Encoding: gzip). This function rewrites the request to the best
// encoding the viewer accepts. It runs before the cache lookup, so each encoding
// is cached under its own key and the cache policy does not need to vary on
// Accept-Encoding.
//
// Only enable it after at least one deploy has uploaded the .br/.gz copies,
// otherwise requests for assets without siblings will 404.

function encodingWeights(header) {
  var weights = { br: 0, gzip: 0, identity: 0 };
  if (!header) {
    return weights;
  }

  // CloudFront includes the first field line in multiValue as well.
  (header.multiValue || [header]).forEach(function (field) {
    field.value.split(',').forEach(function (part) {
      // An omitted weight means 1. RFC 9110 allows up to three decimal places.
      var match = /^(br|gzip|identity)(?:\s*;\s*q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/.exec(
        part.trim().toLowerCase()
      );
      if (!match) {
        return;
      }
      var encoding = match[1];
      var weight = match[2] === undefined ? 1 : Number(match[2]);
      weights[encoding] = Math.max(weights[encoding], weight);
    });
  });
  return weights;
}

function handler(event) {
  var request = event.request;
  if (!request.uri.startsWith('/assets/') || !/\.(js|css)$/.test(request.uri)) {
    return request;
  }
  var weights = encodingWeights(request.headers['accept-encoding']);
  // Prefer Brotli on a tie. Keep the raw URI if neither encoding is acceptable
  // or the viewer explicitly prefers identity.
  if (weights.br > 0 && weights.br >= weights.gzip && weights.br >= weights.identity) {
    request.uri += '.br';
  } else if (weights.gzip > 0 && weights.gzip >= weights.identity) {
    request.uri += '.gz';
  }
  return request;
}
