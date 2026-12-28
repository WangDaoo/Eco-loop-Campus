import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'MapScreen.tsx'), 'utf8');

test('MapScreen renders Vietnamese station map UI from presentation helpers', () => {
  assert.doesNotMatch(source, /QuÃ|Tráº|ChÆ|Ä'|Ã¡|Ã©|Ã´|Ãª|áº|á»/);
  assert.match(source, /Bản đồ/);
  assert.doesNotMatch(source, /Bản đồ GIS campus/);
  assert.match(source, /CampusLeafletMap/);
  assert.doesNotMatch(source, /CampusMapSVG/);
  assert.match(source, /getStationStatusLabel/);
  assert.match(source, /getStationCapacityLevel/);
});

// Màn hình dùng màu nền canvas chuẩn thay vì token cũ bgPink
test('MapScreen uses canvas background colour, not the legacy bgPink token', () => {
  assert.doesNotMatch(source, /backgroundColor:\s*colors\.bgPink/);
  assert.match(source, /colors\.canvas|colors\.surface/);
});

test('MapScreen does not render fallback coordinates for every missing station marker', () => {
  assert.doesNotMatch(source, /station\.latitude \?\? 10\.7627/);
  assert.doesNotMatch(source, /station\.longitude \?\? 106\.6822/);
});

test('MapScreen keeps the map card inside the page scroll flow', () => {
  assert.match(source, /<Screen\s+scroll[\s\S]*contentContainerStyle=\{styles\.pageContent\}/);
  assert.doesNotMatch(source, /<ScrollView[\s\S]*style=\{styles\.stationScroll\}/);
  assert.doesNotMatch(source, /stationScroll:/);
});

// Chiều cao bản đồ được tính từ kích thước cửa sổ, không dùng hằng số cứng 280 px
test('MapScreen uses dynamic map height from window dimensions instead of fixed 280 px', () => {
  assert.match(source, /useWindowDimensions/);
  assert.match(source, /mapHeight\s*=\s*Math\.round\(Math\.min\(windowHeight/);
  assert.doesNotMatch(source, /const MAP_CARD_HEIGHT = 280/);
  assert.doesNotMatch(source, /height:\s*340/);
});

test('MapScreen gives station lists extra bottom room above the floating tab bar', () => {
  assert.match(source, /bottomClearance=\{DEFAULT_BOTTOM_CLEARANCE \+ 96\}/);
  assert.doesNotMatch(source, /bottomClearance=\{DEFAULT_BOTTOM_CLEARANCE \+ 28\}/);
});

test('MapScreen keeps selected station synced with realtime bin updates', () => {
  assert.match(source, /useEffect/);
  assert.match(source, /stations\.find\(station => station\.id === selected\.id\)/);
  assert.match(source, /setSelected\(latest \?\? null\)/);
});

test('MapScreen tells users when a backend station has no map position yet', () => {
  assert.match(source, /hasMapPosition/);
  assert.match(source, /Chưa đặt vị trí trên bản đồ/);
});

test('MapScreen removes the small map instruction subtitle from the header', () => {
  assert.doesNotMatch(source, /Kéo để di chuyển · Pinch để zoom · Nhấn marker xem chi tiết/);
  assert.doesNotMatch(source, /styles\.subtitle/);
});

// Tiêu đề được đặt qua prop title của Screen thay vì Text riêng trong header
test('MapScreen sets title via Screen prop instead of an own header element', () => {
  assert.match(source, /title="Bản đồ"/);
  assert.doesNotMatch(source, /GIS campus/);
});

test('MapScreen asks the Leaflet map to focus when a station row is selected', () => {
  assert.match(source, /focusRequestId/);
  assert.match(source, /setFocusRequestId\(value => value \+ 1\)/);
  assert.match(source, /selectedStationId=\{selected\?\.id\}/);
  assert.match(source, /focusRequestId=\{focusRequestId\}/);
  assert.match(source, /onPress=\{\(\) => selectStation\(s, true\)\}/);
});

test('MapScreen locks page scrolling only while a touch starts inside the map card', () => {
  assert.match(source, /const \[mapGestureActive, setMapGestureActive\] = useState\(false\)/);
  assert.match(source, /scrollEnabled=\{!mapGestureActive\}/);
  assert.match(source, /onStartShouldSetResponderCapture=\{beginMapGestureCapture\}/);
  assert.match(source, /onTouchEnd=\{endMapGesture\}/);
  assert.match(source, /onTouchCancel=\{endMapGesture\}/);
  assert.match(source, /onGestureActiveChange=\{setMapGestureActive\}/);
});

test('MapScreen filter chips cover all four bin groups plus "Tất cả"', () => {
  assert.match(source, /groupFilter/);
  assert.match(source, /BIN_GROUPS/);
  assert.match(source, /Tất cả/);
  assert.match(source, /BinGroupMark/);
});

test('MapScreen toggle filters to stations currently accepting waste', () => {
  assert.match(source, /acceptingOnly/);
  assert.match(source, /isStationAcceptingWaste/);
  assert.match(source, /Đang nhận rác/);
});

test('MapScreen station list is sorted: accepting stations first, then by name', () => {
  assert.match(source, /isStationAcceptingWaste\(a\)/);
  assert.match(source, /localeCompare\(b\.name, 'vi'\)/);
});

test('MapScreen detail block shows status Badge, fill level, examples and navigation', () => {
  assert.match(source, /Badge/);
  assert.match(source, /statusBadgeTone/);
  assert.match(source, /ProgressBar/);
  assert.match(source, /Gửi rác tại đây/);
  assert.match(source, /navigation\.navigate\('Submit', \{ stationId: selected\.id \}\)/);
  assert.match(source, /stationId: selected\.id, focusFeedback: true/);
  assert.match(source, /Báo sự cố/);
});

test('MapScreen station rows show BinGroupMark and Badge instead of raw colour dots', () => {
  assert.match(source, /BinGroupMark/);
  assert.match(source, /Badge[\s\S]*icon=\{false\}/);
  assert.doesNotMatch(source, /backgroundColor:\s*colors\.(coralDark|green|muted)/);
});

test('MapScreen uses no legacy colour tokens', () => {
  assert.doesNotMatch(source, /colors\.(bgPink|coralDark|cream|muted|white|green|mint|leaf|pink|coral|ecoPink|ecoNav|ecoBlue|ecoCardShadow|ecoDarkBlue|ecoPill|ecoWhite)\b/);
});

// --- M15: bản đồ hiện trạm đã lọc ---

test('MapScreen M15: CampusLeafletMap receives filtered stations not all stations', () => {
  assert.match(source, /mapStations/);
  assert.match(source, /stations=\{mapStations\}/);
  assert.doesNotMatch(source, /stations=\{stations\}/);
});

test('MapScreen M15: selected station stays visible when not in filter', () => {
  assert.match(source, /filteredStations\.some[\s\S]*?selected\.id/);
  assert.match(source, /\[\.\.\.filteredStations, selected\]/);
});

// --- M38: tên trạm 2 dòng ---

test('MapScreen M38: station list row name allows 2 lines', () => {
  assert.match(source, /numberOfLines=\{2\}/);
});
