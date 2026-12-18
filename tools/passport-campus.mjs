// Rebuild only when the campus data changes. The PNG renderer projects trees
// and walks into the same north-up viewBox using the supplied boundary.
import {readFileSync, writeFileSync} from 'node:fs';
import scene from '../src/campus-scene.js';

const read = name => JSON.parse(readFileSync(name + '.geojson', 'utf8'));
const boundary = scene.normaliseBoundary(read('UOW_boundary')).geometry;
const [west,south,east,north] = scene.bounds(boundary.coordinates);
const point = ([lon,lat]) => [Math.round(1320*(lon-west)/(east-west)), Math.round(880*(north-lat)/(north-south))].join(',');
function path(geometry) {
    const lines = coords => typeof coords[0][0] === 'number'
        ? 'M' + coords.map(point).join(' ') + (geometry.type.includes('Polygon') ? 'Z' : '')
        : coords.map(lines).join('');
    return lines(geometry.coordinates);
}
const paths = read('campus_paths').features.map(f => path(f.geometry)).join('');
const buildings = read('buildings').features.map(f => path(f.geometry)).join('');
writeFileSync('src/icons/passport-campus.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="880" viewBox="0 0 1320 880">
<!-- Passport illustration only. Paths and footprints © OpenStreetMap contributors, openstreetmap.org/copyright -->
<defs>
  <path id="campus" d="${path(boundary)}"/>
  <clipPath id="edge"><use href="#campus"/></clipPath>
  <path id="paths" d="${paths}"/>
  <path id="roofs" fill-rule="evenodd" d="${buildings}"/>
  <linearGradient id="lawn" x2=".8" y2="1"><stop stop-color="#548978"/><stop offset="1" stop-color="#214e4c"/></linearGradient>
</defs>
<use href="#campus" fill="url(#lawn)" stroke="#9fcabc" stroke-width="3"/>
<g clip-path="url(#edge)" stroke-linejoin="round" stroke-linecap="round">
  <use href="#paths" fill="none" stroke="#163943" stroke-width="9"/>
  <use href="#paths" fill="none" stroke="#b8d7bc" stroke-width="5"/>
  <use href="#roofs" fill="#143b42" transform="translate(4 7)"/>
  <use href="#roofs" fill="#f1e7cc" stroke="#adab97" stroke-width="2"/>
</g></svg>`);
