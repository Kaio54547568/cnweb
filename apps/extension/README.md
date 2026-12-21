# Extension Chrome: Study with Puku

Study with Puku (Chrome/Edge MV3) dùng được với **Kotoba** hoặc máy **FastAPI Transcript** riêng. Bôi đen/rê chuột để dịch và bảng từ vựng hoạt động độc lập với việc tạo script mới.

## Cài và thử kết nối

1. Tại `chrome://extensions` → bật Developer mode → **Load unpacked** → chọn `apps/extension`. Sau khi cập nhật source, bấm Reload extension và tải lại tab video.
2. Mở popup → **Kết nối máy chủ**. Bản cài mới chọn **Website Kotoba**, mặc định `https://kotoba-lilac.vercel.app`. Nếu bản này chưa được deploy, dùng URL của web đã cập nhật hoặc chạy web + API trong monorepo và chọn `http://localhost:3000`. Bấm **Lưu**. ✓ Đã kết nối xác nhận phiên bản API (không phải có đầy đủ dữ liệu cho mọi video). Nếu đã có địa chỉ Transcript cũ, cấu hình đó được giữ; có thể chuyển thủ công sang Website Kotoba.
3. Mở video YouTube có phụ đề **SAMPLE, đã duyệt và đang xuất bản** trong kho. Bấm **Tìm trên Kotoba** trong bảng mở bằng nút Puku nháy mắt: extension chỉ gửi mã video. Không có bản phù hợp → hiện trạng thái “chưa có”; không tải video, không gửi URL tùy ý và không tạo job ngầm. Tự tra khi mở YouTube **tắt mặc định**, có thể bật trong popup. Chọn **Xem phụ đề YouTube** để xem trực tiếp mà không cần tra Kotoba. Cue từ nhiều đoạn bài học được ghép theo thời gian toàn video.
4. Bôi đen một câu tiếng Nhật → **Phân tích → Tra từ điển Kotoba**. Extension tách từ ngay trên máy và chỉ gửi tối đa 5 từ riêng biệt khi bấm; ưu tiên nghĩa Việt, ghi rõ nghĩa Anh nếu không có nghĩa Việt. Đây là nghĩa từ điển, không phải phân tích ngữ cảnh bằng LLM. Từ điển Kotoba phải có dữ liệu. **Google Dịch** vẫn gọi Google như trước; không dùng key hay máy chủ Kotoba.
5. Cần **tạo script cho video mới / nhận dạng giọng nói / nghĩa ngữ cảnh Claude**? Chọn **Máy Transcript riêng**, ví dụ `http://localhost:8000`, bấm **Lưu**. Chạy [FastAPI và worker](../transcript/README.md) bằng `pnpm --filter @cnweb/transcript serve`. Không nhập API key trong popup. FFmpeg + model phục vụ ASR; `ANTHROPIC_API_KEY` chỉ đặt ở **server** khi dùng dịch/phân tích bằng Claude. ASR không mặc định cần key Claude. Không trỏ trực tiếp vào cổng Nest 3001. Không công khai máy Transcript cá nhân vì có job tải media/chi phí nhà cung cấp.

| Chế độ | Endpoint | Phạm vi |
|---|---|---|
| Website Kotoba | `GET /api/v1/extension/status`, `GET /api/v1/extension/videos/:youtubeId`, `GET /api/v1/dictionary?q=…` | Chỉ đọc từ website qua BFF → Nest → kho đã duyệt; không cookie, không chuyển session, không proxy Claude/ASR. Endpoint status không kiểm tra DB. |
| Máy Transcript riêng | `/api/health`, `/api/resolve`, `/api/videos/:id`, `/api/jobs/…`, `/api/analyze-ja`, `/api/translate` | Các chức năng FastAPI gốc; model/key tùy thao tác. Website mặc định trên Vercel không triển khai service này. |

Chỉ nhận origin HTTPS (HTTP cho localhost/127.0.0.1 hoặc loopback IPv6). Extension xin quyền đúng origin do người dùng chọn. Không cần mở CORS `*` hoặc chia sẻ cookie/API key. Dữ liệu dành cho thành viên, nháp hoặc chưa phê duyệt không xuất hiện ở Kotoba ngay cả khi đã đăng nhập web. Giới hạn một lần đọc: 64 đoạn / 2.000 cue, vượt thì mở từng bài trên web.

## Dịch khi bôi đen (mọi trang web)

Bôi đen chữ trên bất kỳ trang nào, khung dịch tiếng Việt hiện ngay cạnh đoạn chọn. Không cần copy sang Google Dịch.
- **1–3 từ:** hiện kiểu từ điển, gồm dạng gốc, phiên âm, nghĩa theo loại từ (và câu ví dụ nếu dùng Claude).
- **Đoạn dài** (≤ 5.000 ký tự): bản dịch giữ nguyên xuống dòng.
- **Nút trên khung dịch:** 🔊 nghe phát âm câu gốc · ⧉ sao chép bản dịch · ☆ lưu từ vào sổ từ · ⤢ mở cửa sổ dịch · ✕ đóng (hoặc Esc, hoặc bấm ra ngoài).
- **Ô chat và trình soạn thảo** (Slack, Messenger, Gmail, ô nhập/textarea, vùng `contenteditable`): bôi đen bằng chuột là dịch.
  Bấm nút trên khung dịch không làm mất con trỏ trong ô; gõ tiếp thì khung tự đóng. Không bao giờ đọc ô mật khẩu.
- **Khung nhúng** `about:blank`/`blob:` (xem trước tệp, trình soạn thảo nhúng) cũng có khung dịch.
- **Google Docs, xem trước file trên Google Drive** và trình xem tự vẽ vùng chọn: bôi đen rồi nhấn **Ctrl/Cmd+C**, khung dịch hiện cạnh vị trí chuột (các trang này không để lộ vùng chọn thật nên chỉ đọc được chữ lúc sao chép).
  PDF tiếng Nhật xuất từ Google Slides/Docs hay chép ra hiragana sai mã (の → 䛾, で → 䛷); extension tự sửa trước khi dịch.
- **File PDF trên web** (arXiv…) tự mở bằng **trình đọc PDF của Puku** (`pdf/viewer.html`, dùng pdf.js trong `vendor/pdfjs/`):
  bôi đen là dịch như trang thường, câu bị ngắt dòng được nối lại trước khi dịch. Lần đầu mở PDF từ một trang mới,
  bấm **Cho phép** để Chrome cấp quyền đọc file từ trang đó. Nút **Trình xem Chrome** mở lại bằng trình xem gốc;
  tắt hẳn bằng mục **Mở PDF bằng trình đọc Puku** trong popup.
- **PDF mở bằng trình xem của Chrome** (file trên máy, hoặc đã tắt mục trên) và các trang extension không chèn được khung dịch:
  bôi đen, chuột phải, chọn **Dịch “…” sang tiếng Việt**. Kết quả hiện trong cửa sổ dịch nhỏ, ở đó cũng gõ hay dán văn bản để dịch được.
- **Cài đặt trong popup** (mục *Dịch khi bôi đen*):
  - bật/tắt;
  - **Dịch ngay** hoặc **Hiện nút “Dịch”** (bấm mới dịch);
  - chọn bộ dịch;
  - **Tắt trên trang này** (ví dụ trang bạn hay bôi đen để copy).

| Bộ dịch | Đặc điểm |
|---|---|
| **Tự động** (mặc định) | Thử lần lượt: Chrome → Google Dịch (Claude chỉ ở máy Transcript riêng). Lần đầu, Chrome tải gói ngôn ngữ ở nền; trong lúc tải dùng bộ khác. |
| Chrome (trên máy) | Translator API có sẵn trong Chrome 138+: miễn phí, văn bản không rời máy, chạy được khi offline (sau khi tải gói ngôn ngữ). |
| Google Dịch | Online, nhanh, có nghĩa theo loại từ. Dùng endpoint công khai không chính thức của Google; văn bản được gửi tới Google. |
| Claude (server) | Cần server có `ANTHROPIC_API_KEY`. Dịch thuật ngữ chuyên ngành tốt hơn, có phiên âm IPA, câu ví dụ. Có tốn phí API. |

**Tiếng Nhật** (tự nhận khi có kana; chữ Hán thuần như 勉強 mặc định coi là tiếng Nhật, đổi được trong popup):
- **Từ ngắn (≤ 12 ký tự):** chữ có furigana, cách đọc hiragana, romaji, dạng từ điển (食べた → 食べる), loại từ, nghĩa,
  và từng kanji với **âm Hán Việt**, On/Kun, nghĩa.
- **Câu/đoạn:** câu gốc có furigana phía trên, romaji, bản dịch, danh sách kanji (thu gọn).
- **Không cần server:** âm Hán Việt, On/Kun (bảng KANJIDIC2 nhúng sẵn trong extension) và romaji (từ Google Dịch).
- **Cần máy Transcript riêng đang chạy** (không cần API key): furigana, cách đọc hiragana, dạng từ điển. Server dùng bộ tách từ SudachiPy.

Không dịch được trên trang `chrome://`. Google Docs chỉ dịch khi sao chép (xem trên).

Khung dịch dùng kính mờ CSS theo phong cách Kotoba: nền trang truyền qua và được làm mờ, có viền bắt sáng. Đây không phải lớp khúc xạ WebGL của web. Nếu nền trang đơn sắc, hiệu ứng sẽ nhẹ; thiết lập giảm độ trong suốt hoặc trình duyệt thiếu hỗ trợ sẽ dùng nền đặc.

Cả **bôi đen** và **rê chuột** đều có mục **Phân tích** trong khung dịch. Với đoạn dài hơn 900 ký tự, hãy chọn đoạn ngắn hơn nếu cần phân tích theo ngữ cảnh bằng Claude.

## Dịch khi rê chuột

Mở popup và chọn **Dịch khi rê chuột** → **Chrome (trên máy)** hoặc **Google Dịch (gửi văn bản)**.
Giữ chuột trên chữ khoảng nửa giây để xem bản dịch dưới cụm từ hoặc đoạn văn; với đoạn dài, công cụ lấy phần văn bản quanh vị trí rê.
Mặc định tắt. Chế độ Chrome không tự chuyển sang dịch online; nếu gói ngôn ngữ chưa sẵn sàng, bấm **Tải gói / thử lại** ngay trong khung dịch để cho phép Chrome tải.
Chỉ chọn Google Dịch nếu đồng ý gửi văn bản đang rê tới Google. Chế độ rê bỏ qua ô nhập liệu và không chạy trong khung nhúng; dịch khi bôi đen và tra từ trên phụ đề vẫn hoạt động riêng.
Dùng **Tắt trên trang này** trong popup để tắt cả hai cách dịch trang.
- Mở **Phân tích** trong khung Kotoba để xem bảng từ / nghĩa. Khi mở, khung giữ nguyên cho đến khi bạn đóng hoặc bấm ra ngoài.
- **Tra trên máy** dùng gói dịch Chrome và cho nghĩa gợi ý của từng từ riêng lẻ, chưa xét ngữ cảnh; không gửi đoạn ra mạng. **Phân tích bằng Claude** gửi đoạn đang xem tới máy chủ Transcript đã cài đặt và Claude để lấy nghĩa theo ngữ cảnh; máy chủ cần API key và có thể dùng hạn mức. Chỉ gửi khi bạn bấm nút này.
- Khi khung đang hiện, **Alt+Shift+T** đưa tiêu điểm vào mục **Phân tích**, **Enter** hoặc **Space** mở/thu gọn, **Esc** đóng khung.

## Ngôn ngữ video

| | Tiếng Nhật | Tiếng Anh |
|---|---|---|
| Nhận dạng giọng nói trên server | ReazonSpeech (nhanh, ~0,1 × thời lượng video) | Whisper small (~0,5 × thời lượng video, cần `scripts/download_models.sh --whisper`) |
| Tách từ | SudachiPy, furigana, romaji, kanji (âm Hán Việt) | dạng gốc của từ (went → go), bỏ qua từ chức năng |
| Cấp độ từ vựng (khi có API key) | JLPT N5–N1 | CEFR A1–C2 |

Ô **Ngôn ngữ video** trong bảng mặc định là **Tự nhận**: trên YouTube, extension đọc ngôn ngữ của phụ đề tự động
(chính là ngôn ngữ nói trong video). Trang khác: mặc định tiếng Nhật, có thể đổi sang tiếng Anh trước khi tạo.

## Sử dụng

**Trong chế độ máy Transcript riêng.** Extension tự chạy trên mọi trang video YouTube.
- Khi server tắt, Puku tự đọc phụ đề có sẵn (kể cả phụ đề tự động). Nếu có bản tiếng Việt hoặc YouTube hỗ trợ dịch tự động, Puku ghép bản dịch theo thời gian. Nếu không, bạn vẫn xem được bản gốc và tua theo câu. Thử bật CC vài giây rồi bấm **Kiểm tra lại** nếu chưa thấy phụ đề.
- Khi server chạy và video đã có transcript: phụ đề hiện trên video và bảng **Hội thoại / Phân tích** hiện cạnh video.
- Khi server chạy và video chưa có transcript, bấm nút hình Puku nháy mắt ở góc video, chọn **Xem ngay không cần server** hoặc một trong hai cách sau:
  - **Phân tích trên server**: dùng phụ đề tiếng Nhật hoặc tiếng Anh có sẵn của video, nhanh và chính xác nhất. Server không cần tải video.
  - **Nhận dạng giọng nói trên server**: dùng khi video không có phụ đề. Server phải tải được audio từ YouTube.
- Tạo một lần, lần sau mở lại video là có ngay. Có thể tiếp tục xem trong lúc server xử lý.

**Trang khác có video** (file mp4, HLS…): mở popup, bấm **Bật trên trang này**.
- Nếu video phát từ link file (`http…mp4/m3u8`), server tải file đó về để nhận dạng.
- Nếu video phát dạng luồng (`blob:`), server thử tải từ link trang (yt-dlp).
- Video có DRM (Netflix…) không lấy được audio.

**Trên phụ đề và bảng:**
- Rê chuột lên khung phụ đề và bấm **×** để ẩn. Bấm **Phụ đề** trong bảng mở bằng nút hình Puku nháy mắt hoặc dùng **Alt+S** (Mac **Option+S**) để bật/tắt. Ẩn phụ đề vẫn giữ bảng hội thoại và cài đặt **Dừng mỗi câu**. Tắt riêng nút này nếu muốn phát liên tục.
- **Rê chuột** để xem thông tin có sẵn và nghĩa gợi ý nếu Chrome đã có gói dịch Nhật–Việt. **Bấm vào từ tiếng Nhật** hoặc **bôi đen một cụm trong cùng câu** (tối đa 200 ký tự) để dừng video và tra nghĩa. Bấm 🔊 để nghe, Esc để đóng. Với phụ đề YouTube trực tiếp, Chrome tách từ trên máy, đôi khi chưa đúng dạng từ điển. Có thể bôi đen lại cụm muốn tra.
- Khi chưa có nghĩa, Puku dùng bộ dịch đã chọn trong mục **Dịch khi bôi đen**. Chế độ tự động thử Chrome trước, sau đó gửi từ được chọn tới Google Dịch nếu cần. Chỉ dùng Claude nếu chọn riêng chế độ server. Âm Hán Việt lấy từ KANJIDIC2 trong extension.
- **Tra Mazii ↗** mở từ trong tab mới, dùng phiên đăng nhập Mazii của Chrome. **Lưu vào sổ từ** lưu riêng trong Puku kèm câu ví dụ và mốc phát. Trong popup, bấm mốc thời gian để mở lại đoạn YouTube. Puku không đọc thông tin đăng nhập hay đồng bộ sổ từ Mazii.
- Bấm **▶** ở một câu để tua tới câu đó.
- Tab **Phân tích**: từ vựng, kanji (âm Hán Việt) và ngữ pháp của câu đang phát.
- Các nút trên bảng: bật/tắt Phụ đề, Nhật, Việt, Furigana, Romaji; **Dừng mỗi câu**; **A− / A+** đổi cỡ chữ.
- Kéo thanh tiêu đề để di chuyển bảng, kéo cạnh hoặc góc để thay đổi kích thước. Bảng nhớ vị trí và kích thước trên máy. Bấm **↺** để đặt lại hoặc bấm hình Puku nháy mắt để ẩn/hiện bảng.
- Nút cạnh **↺** chuyển giao diện theo hệ thống, sáng hoặc tối. **A− / A+** chỉnh cỡ chữ trong hội thoại và trên video.
- Trong popup, **Dừng trước câu sau** mặc định là 150 ms. Tăng nếu nghe lọt đầu câu tiếp theo, giảm nếu bị cắt cuối câu. Puku giữ nguyên mốc cuối khi có đủ khoảng nghỉ và giới hạn phần dừng sớm ở ¼ thời lượng câu.
- Nhấn **R** hoặc `\` để nghe lại câu hiện tại. Khi bật **Dừng mỗi câu**, video sẽ dừng lại ở cuối chính câu đó. Nhấn **Space** để phát tiếp, `[` về câu trước, `]` sang câu sau.

**Popup** (bấm biểu tượng extension):
- trạng thái video ở tab hiện tại;
- cài đặt hiển thị: cỡ chữ, vị trí phụ đề, chỉnh lệch thời gian;
- **Sổ từ** có xuất CSV cho Anki;
- địa chỉ server.

## Cách hoạt động

| Thành phần | Việc |
|---|---|
| `content/yt-main.js` | Chạy trong trang YouTube, đọc danh sách phụ đề của video (`captionTracks`) |
| `content/content.js` + `render.js` | Tìm `<video>`, hỏi server `GET /api/resolve?url=…`, vẽ phụ đề và bảng trong Shadow DOM (không ảnh hưởng CSS trang), đồng bộ theo `video.currentTime` |
| `background.js` | Gọi API server (`/api/resolve`, `/api/videos/{id}`, `/api/jobs`, `/api/jobs/subtitle`, `/api/jobs/{id}`) |
| `content/select.js` + `shared/engines.js` | Dịch khi bôi đen trên mọi trang (bộ dịch Chrome / Google / Claude, có dự phòng) |
| `translate/` | Cửa sổ dịch (menu chuột phải, trang PDF) |
| `popup/` | Cài đặt (`chrome.storage.sync`), sổ từ (`chrome.storage.local`), bật extension trên trang khác (`chrome.scripting`) |

Quyền xin: `storage`, `activeTab`, `scripting`, `contextMenus`, truy cập `localhost`, `kotoba-lilac.vercel.app` và `translate.googleapis.com`.
Script dịch khi bôi đen chạy trên mọi trang, nên Chrome hiện cảnh báo "đọc và thay đổi dữ liệu trên mọi trang web". Tùy tính năng đã bật, script có thể đọc đoạn được bôi đen/rê chuột hoặc thông tin video trên trang. Truy cập server khác chỉ khi người dùng lưu địa chỉ đó.
Nội dung gửi phụ thuộc tính năng: Google Dịch gửi chữ cho Google; từ điển Kotoba gửi tối đa 5 từ khi bấm; gửi đoạn cho Claude hoặc job phụ đề cần máy Transcript riêng.
Mazii nhận từ tra khi bạn bấm mở liên kết.

## Giới hạn

- Chưa thử trên youtube.com thật: môi trường phát triển chặn YouTube. Luồng YouTube được kiểm tra trên trang giả lập
  có cùng cấu trúc player và phụ đề. YouTube có thể chặn tải phụ đề từ extension (yêu cầu token). Khi đó extension báo
  lỗi và gợi ý dùng **Nhận dạng giọng nói trên server**.
- Chế độ xem trực tiếp không có furigana, romaji hay phân tích từ vựng.
- Ở máy Transcript riêng, các bước dùng Claude cần `ANTHROPIC_API_KEY` phía server. Google Dịch, nghĩa từ điển Kotoba và bản dịch của phụ đề đã xuất bản không cần khóa này.
