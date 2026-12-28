import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'campusMapHtml.ts'), 'utf8');

test('campusMapHtml uses backend map_x/map_y as the only marker source', () => {
  assert.match(source, /hasMapPosition/);
  assert.match(source, /stations\.filter\(hasMapPosition\)/);
  assert.doesNotMatch(source, /fixedPositions/);
  assert.doesNotMatch(source, /fallbackPositions/);
});

test('campusMapHtml exposes Leaflet focus behavior like the web map', () => {
  assert.match(source, /STATION_FOCUS_ZOOM = 17\.5/);
  assert.match(source, /var STATION_FOCUS_ZOOM = \$\{STATION_FOCUS_ZOOM\}/);
  assert.match(source, /function focusStation\(stationId\)/);
  assert.match(source, /map\.flyTo\(stationLatLng\(station\), Math\.max\(map\.getZoom\(\), STATION_FOCUS_ZOOM\)/);
  assert.match(source, /window\.focusStation=focusStation/);
});

test('campusMapHtml keeps selected marker styling and reset controls', () => {
  assert.match(source, /selectedStationId/);
  assert.match(source, /is-selected/);
  assert.match(source, /Căn giữa/);
  assert.doesNotMatch(source, /Căn giữa campus/);
  assert.match(source, /zoomControl:true/);
});

test('campusMapHtml scales station markers with Leaflet zoom level', () => {
  assert.match(source, /function markerScaleForZoom\(zoom\)/);
  assert.match(source, /--pin-scale/);
  assert.match(source, /map\.on\("zoom zoomend", updateMarkerScale\)/);
  assert.match(source, /updateMarkerScale\(\);/);
  assert.match(source, /transform:scale\(var\(--pin-scale,1\)\)/);
  assert.match(source, /transform:scale\(calc\(var\(--pin-scale,1\) \* 1\.18\)\)/);
});

test('campusMapHtml hides the default Leaflet attribution label in mobile app', () => {
  assert.match(source, /attributionControl:false/);
  assert.match(source, /\.leaflet-control-attribution\{display:none!important\}/);
});

test('campusMapHtml tells React Native when Leaflet owns touch gestures', () => {
  assert.match(source, /touch-action:none/);
  assert.match(source, /MAP_GESTURE_START/);
  assert.match(source, /MAP_GESTURE_END/);
  assert.match(source, /map\.on\("dragstart zoomstart"/);
  assert.match(source, /map\.on\("dragend zoomend touchend touchcancel"/);
});

// Màu pin theo nhóm thùng – phải khớp với binGroupColors trong colors.ts
test('campusMapHtml colours pins by bin group using the same hex values as binGroupColors', () => {
  assert.match(source, /BIN_GROUP_COLORS/);
  assert.match(source, /'#2ca87f'/);  // organic
  assert.match(source, /'#4680ff'/);  // recycle
  assert.match(source, /'#e58a00'/);  // hazard
  assert.match(source, /'#6b7280'/);  // remain
  assert.match(source, /binGroupHexColor/);
  assert.match(source, /groupColor/);
  assert.match(source, /groupLetter/);
});

// Chữ cái nhóm thùng trong pin giúp không phụ thuộc màu sắc
test('campusMapHtml places a bin group letter inside each pin', () => {
  assert.match(source, /eg-pin-lbl/);
  assert.match(source, /binGroupLetter/);
  assert.match(source, /s\.groupLetter/);
});

// Trạm đầy hoặc không khả dụng hiển thị khác biệt rõ ràng
test('campusMapHtml makes full and unavailable stations visually distinct', () => {
  assert.match(source, /is-unavailable/);
  assert.match(source, /eg-pin-badge/);
  assert.match(source, /isUnavailable/);
  assert.match(source, /isFull/);
  // Trạm không khả dụng: nền xám (hex xuất hiện trong chuỗi template)
  assert.match(source, /#94a3b8/);
});

test('campusMapHtml fits the campus frame and escapes names typed by admins', () => {
  assert.match(source, /map\.fitBounds\(campusBounds,\{padding:FIT\.padding,maxZoom:FIT\.maxZoom,animate:false\}\)/);
  assert.doesNotMatch(source, /layerGroup\.getBounds\(\)/);
  assert.match(source, /esc\(s\.name\)/);
  assert.match(source, /esc\(s\.location\)/);
  assert.match(source, /replace\(\/<\/g, '\\\\u003c'\)/);
});
