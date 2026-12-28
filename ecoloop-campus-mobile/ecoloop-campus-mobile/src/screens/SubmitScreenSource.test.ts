import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'SubmitScreen.tsx'), 'utf8');
const mojibakePattern = /QuÃ|Tráº|ChÆ|Ä‘|Ã¡|Ã©|Ã´|Ãª|áº|á»/;

test('SubmitScreen saves AI prediction results after FastAPI returns a class', () => {
  assert.match(source, /saveAiPrediction/);
  assert.match(source, /predictionId/);
  assert.match(source, /Đã lưu kết quả nhận diện/);
  // Mã bản ghi là chi tiết nội bộ, không hiện cho sinh viên.
  assert.doesNotMatch(source, /#\{aiSuggestion\.predictionId\}/);
});

test('SubmitScreen keeps a live square station QR camera ready for students', () => {
  assert.match(source, /CameraView/);
  assert.match(source, /useCameraPermissions/);
  assert.match(source, /useIsFocused/);
  assert.match(source, /extractStationQrCandidates/);
  assert.match(source, /onBarcodeScanned/);
  // ratio="1:1" bị xóa vì Android lọc kích cỡ hỗ trợ và có thể không tìm được kích cỡ vuông (M28).
  assert.doesNotMatch(source, /ratio="1:1"/);
  assert.match(source, /onMountError/);
  assert.match(source, /useWindowDimensions/);
  assert.match(source, /stationScannerSize\s*=\s*Math\.max\(220,\s*Math\.min\(300,\s*windowWidth - 96\)\)/);
  assert.match(source, /stationScanFrameSize\s*=\s*Math\.min\(210,\s*stationScannerSize - 48\)/);
  assert.match(source, /style=\{\[styles\.stationScannerBox,\s*\{ width:\s*stationScannerSize,\s*height:\s*stationScannerSize \}\]\}/);
  assert.match(source, /style=\{\[styles\.studentScanFrame,\s*\{ width:\s*stationScanFrameSize,\s*height:\s*stationScanFrameSize \}\]\}/);
  assert.doesNotMatch(source, /stationScannerBox:\s*\{[\s\S]*aspectRatio:\s*1/);
  assert.doesNotMatch(source, /stationScannerBox:\s*\{[\s\S]*height:\s*240/);
});

test('SubmitScreen uses SelectField for manual station selection instead of a horizontal chip list', () => {
  // Trước đây dùng dropdown nội tuyến; nay dùng SelectField (Sheet) để không chiếm vùng cuộn.
  assert.match(source, /SelectField/);
  assert.match(source, /selectedStation/);
  assert.match(source, /stationOptions/);
  assert.match(source, /onChange.*setStationId|setStationId.*onChange/);
  assert.doesNotMatch(source, /<ScrollView horizontal[\s\S]*stations\.map/);
});

test('SubmitScreen station picker uses a Sheet overlay so the form does not stretch', () => {
  // SelectField opens its options in a Sheet (Modal), not an inline absolute-positioned overlay.
  assert.match(source, /SelectField/);
  assert.match(source, /sheetTitle/);
  // Không còn thuộc tính vị trí tuyệt đối nội tuyến làm bong bóng ra ngoài form.
  assert.doesNotMatch(source, /stationDropdownMenu:\s*\{[\s\S]*position:\s*'absolute'/);
});

test('SubmitScreen retries image library with legacy picker when Android PhotoPicker cannot parse the result', () => {
  assert.match(source, /launchImageLibraryWithFallback/);
  assert.doesNotMatch(source, /ImagePicker\.launchImageLibraryAsync\(\{ mediaTypes: ImagePicker\.MediaTypeOptions\.Images, quality: 0\.75 \}\)/);
});

test('SubmitScreen keeps station QR selection camera-only without an image QR button', () => {
  assert.match(source, /extractStationQrCandidates\(payload\)/);
  assert.doesNotMatch(source, /expo-barcode-scanner/);
  assert.doesNotMatch(source, /scanFromURLAsync/);
  assert.doesNotMatch(source, /handleStationQrImagePick/);
  assert.doesNotMatch(source, /Chọn ảnh QR trạm/);
});

test('SubmitScreen keeps QR submission flow and readable Vietnamese copy', () => {
  assert.doesNotMatch(source, mojibakePattern);
  assert.match(source, /Mã dùng một lần/);
  // Thẻ QR phải cho biết mã thuộc lượt gửi nào.
  assert.match(source, /getWasteTypeDisplayName\(wasteTypes, displayedSubmission\.wasteTypeId\)/);
  assert.match(source, /Phân loại AI/);
  assert.match(source, /buildSubmitAiSuggestion/);
  assert.match(source, /AI đã nhận diện/);
  assert.match(source, /Chạy trên thiết bị/);
});

test('SubmitScreen explains QR expiry with remaining time instead of a bare clock value', () => {
  assert.match(source, /getSubmissionExpiryInfo/);
  assert.match(source, /Mã QR đã hết hạn/);
  assert.match(source, /Tạo mã QR mới/);
  assert.doesNotMatch(source, /Hết hạn:\s*\{latestSubmission\.expiredAt\.toLocaleTimeString/);
});

test('SubmitScreen QR card uses natural Vietnamese confirmation copy', () => {
  assert.match(source, /Điểm được cộng sau khi lượt gửi rác được xác nhận\./);
  assert.doesNotMatch(source, /Điểm vẫn cần volunteer xác nhận/);
});

test('SubmitScreen renders localized waste type names and units from presentation helpers', () => {
  assert.match(source, /getWasteTypeDisplayName/);
  assert.match(source, /getWasteUnitDisplayLabel/);
  assert.match(source, /getWasteTypeDisplayName\(activeWasteTypes,\s*waste\.id\)/);
  assert.match(source, /Ecopoint\/\$\{getWasteUnitDisplayLabel\(waste\.unit\)\}/);
  assert.doesNotMatch(source, /label: waste\.name/);
  assert.doesNotMatch(source, /Ecopoint\/\$\{waste\.unit\}/);
});

test('SubmitScreen exposes active waste types for manual selection and hydrates the first choice', () => {
  assert.match(source, /activeWasteTypes/);
  assert.match(source, /item\.status\s*===\s*['"]active['"]/);
  assert.match(source, /setWasteTypeId\(activeWasteTypes\[0\]\.id\)/);
  assert.match(source, /Chọn loại rác thủ công/);
  assert.match(source, /options=\{wasteTypeOptions\}/);
  assert.match(source, /Chưa có danh mục loại rác hoạt động/);
});

test('SubmitScreen can open directly on the real feedback form from a mission shortcut', () => {
  assert.match(source, /focusFeedback/);
  assert.match(source, /setSegment\('feedback'\)/);
  // Tham số chỉ dùng một lần, nếu không tab Gửi rác sẽ luôn mở ra Phản hồi.
  assert.match(source, /navigation\.setParams\(\{ focusFeedback: undefined, stationId: undefined \}\)/);
  assert.match(source, /label="Trạm cần báo"/);
});

test('SubmitScreen requires a captured or uploaded waste image before creating a QR submission', () => {
  assert.match(source, /Chưa có ảnh rác/);
  assert.match(source, /if \(!photo\) \{/);
  assert.match(source, /ensureSubmissionPhotoUrl\(photo, uploadSubmissionPhoto\)/);
  assert.match(source, /proofImageUrl,\s*predictionId: aiSuggestion\?\.predictionId/);
});

test('SubmitScreen keeps the waste photo as proof even when AI cannot classify it', () => {
  assert.match(source, /setPhoto\(toSubmissionPhoto\(asset\)\)/);
  assert.doesNotMatch(source, /if \(!aiSuggestion\?\.sourceUri\)/);
  assert.match(source, /Ảnh vẫn được dùng làm minh chứng/);
  assert.match(source, /<Image source=\{\{ uri: photo\.localUri \}\}/);
});

test('SubmitScreen only creates QR codes for stations that are accepting waste', () => {
  assert.match(source, /isStationAcceptingWaste/);
  assert.match(source, /if \(!selectedStationAccepting\) \{/);
  assert.match(source, /Trạm chưa nhận rác/);
  assert.match(source, /chưa nhận rác/);
});

test('SubmitScreen guards against double submits and mirrors backend point rounding', () => {
  assert.match(source, /if \(creatingRef\.current\) return;/);
  assert.match(source, /if \(sendingFeedbackRef\.current\) return;/);
  assert.match(source, /disabled=\{creating \|\| aiLoading\}/);
  assert.match(source, /estimateSubmissionPoints\(quantityNumber, selectedWaste\?\.pointPerUnit\)/);
  assert.doesNotMatch(source, /Math\.round\(quantityNumber/);
});

test('SubmitScreen restores the active QR after the app is reopened', () => {
  assert.match(source, /findRestorableSubmission\(submissions, currentUser\.id\)/);
  assert.match(source, /if \(!latestSubmission && restorableSubmission\) setLatestSubmission\(restorableSubmission\)/);
});

test('SubmitScreen lets the student start another submission while a QR is still active', () => {
  // Mã QR còn hiệu lực được tự khôi phục, nên phải có trạng thái riêng để hiện lại form.
  assert.match(source, /const showsQr = [^\n]*&& !composingAnother/);
  assert.match(source, /title="Gửi lượt khác"[\s\S]{0,80}onPress=\{startAnotherSubmission\}/);
  assert.match(source, /title="Lượt trước vẫn còn mã QR chờ xác nhận"/);
  assert.match(source, /startAnotherSubmission = \(\) => \{[\s\S]*?setPhoto\(null\)/);
});

test('SubmitScreen opens with the station chosen on the map', () => {
  assert.match(source, /stationId: requestedStationId/);
  const map = readFileSync(join(__dirname, 'MapScreen.tsx'), 'utf8');
  assert.match(map, /navigate\('Submit', \{ stationId: selected\.id \}\)/);
});

test('SubmitScreen asks for the camera only when the student taps scan', () => {
  assert.equal(source.match(/requestStationCameraPermission\(\)/g)?.length, 1);
});

test('SubmitScreen names the waste type beside the pinned create button', () => {
  assert.match(source, /const footerSummary = selectedWaste[\s\S]{0,140}getWasteTypeDisplayName\(activeWasteTypes, selectedWaste\.id\)/);
  assert.match(source, /<Text style=\{styles\.footerLabel\}[^>]*>\{footerSummary\}<\/Text>/);
});
