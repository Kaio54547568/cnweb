# Backend NestJS

Backend gồm NestJS REST, PostgreSQL/Prisma và worker BullMQ. API và worker dùng chung codebase và lịch sử migration.

Xem [thiết kế database và hướng dẫn chuyển đổi](../../docs/architecture/database.md) trước khi áp migration chuẩn hóa phụ đề lên DB đã có dữ liệu.

## Chạy cục bộ

Cần Node.js 22 trở lên, pnpm, PostgreSQL và Redis. Docker Compose là cách tùy chọn để chạy hai dịch vụ dữ liệu trên máy local.

Compose (`infra/docker-compose.yml`) giữ tên project `backend-nest` để dùng lại các volume PostgreSQL và Redis từ trước khi đổi tên thư mục.

Từ thư mục `apps/api`, tạo `.env` từ `.env.example` (`cp .env.example .env` trên macOS/Linux, `Copy-Item .env.example .env` trên PowerShell), rồi chạy (giống nhau trên mọi hệ điều hành):

```sh
docker compose -f ../../infra/docker-compose.yml up -d --wait
pnpm install
pnpm run build
pnpm run db:migrate:deploy
```

Khởi động API và worker trong hai terminal, cùng thư mục `apps/api`:

```sh
pnpm run start:api
pnpm run start:worker
```

Để worker xử lý furigana, cài Python và các gói đã ghim trong môi trường riêng, rồi trỏ `PYTHON_BIN` vào Python đó. Thiếu bước này, worker gọi Python hệ thống không có SudachiPy và furigana báo `furigana_attempt_failed`.

Windows (PowerShell):

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install --only-binary=:all: -r nlp/requirements.txt
$env:PYTHON_BIN = (Resolve-Path .venv\Scripts\python.exe).Path
pnpm run start:worker
```

macOS / Linux:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --only-binary=:all: -r nlp/requirements.txt
PYTHON_BIN="$PWD/.venv/bin/python" pnpm run start:worker
```

Khi triển khai bằng Docker, chạy từ root monorepo: `docker build -f apps/api/Dockerfile --target api -t cnweb-api .` hoặc `docker build -f apps/api/Dockerfile --target worker -t cnweb-worker .`. Target worker đóng gói Python, SudachiPy và từ điển. Target `build` có Prisma CLI và schema để chạy migration riêng.

- `GET /api/v1/health/live` kiểm tra tiến trình API.
- `GET /api/v1/health/ready` kiểm tra kết nối PostgreSQL và các cột cần cho kho video, duyệt phụ đề, nhập liệu và thẻ ôn. Xem [cách kiểm tra và khôi phục](../../docs/guides/api-readiness.md). Redis gián đoạn được ghi log riêng để luồng đọc có thể tiếp tục.
- `GET /api/v1/openapi.json` trả hợp đồng OpenAPI.

## Kiểm tra API → worker

Đặt `SMOKE_TOKEN` ngẫu nhiên dài ít nhất 32 ký tự trong môi trường API local hoặc staging. Route thử trả 404 nếu token chưa cấu hình hoặc không khớp. Để tắt route sau khi kiểm tra, bỏ token khỏi cấu hình API.

```sh
curl -i -X POST http://127.0.0.1:3001/api/v1/internal/smoke \
  -H "Authorization: Bearer <SMOKE_TOKEN>"
```

Phản hồi `202` chứa `jobId` và `requestId`. Tìm hai ID trong log `smoke_enqueued` của API và `smoke_completed` của worker. Bảng `smoke_results` xác nhận worker đã ghi cùng hai ID xuống PostgreSQL.

## Biên tập và danh mục

Chạy [web Next.js](../web/README.md) để đăng nhập Google và mở trang biên tập. NestJS dùng vai trò trong PostgreSQL cho mọi thao tác biên tập. `EDITOR_TOKEN` của bước 2 đã được thay bằng phiên Auth.js và xác nhận ngắn hạn từ Next.js.

- `GET /api/v1/episodes?q=...&page=1` trả metadata các tập đã xuất bản, tìm theo tên tập, series hoặc kênh. Metadata không chứa YouTube ID hay transcript.
- `GET /api/v1/series` liệt kê series đã có tập xuất bản. Dùng `GET /api/v1/episodes?series=<slug>` để lấy các tập trong series theo số tập.
- Danh sách và chi tiết series tính `episodeCount` theo số tập có thể phát tại thời điểm API nhận yêu cầu. Danh sách chi tiết có thể hiển thị thêm tập chỉ cho phép đọc phụ đề.
- `GET /api/v1/episodes/:id` trả bản công khai hiện hành. Khách chỉ đọc được tập `SAMPLE`. Tập `MEMBER` yêu cầu tài khoản đang hoạt động.
- Tập tạo mới và tập có sẵn từ bước 2 mặc định `MEMBER`. Biên tập viên có thể đổi quyền xem ở CMS. Khi triển khai bước 3, tắt instance API bước 2 trước khi công bố giới hạn mới, vì bản cũ vẫn đọc được tập đã xuất bản.
- SRT/VTT nhập câu gốc và timing. Sau khi nhập, bổ sung bản dịch và chọn người nói theo từng câu trong CMS. Lưu chỉnh sửa trên bảng giữ nguyên ID cue. Nhập lại SRT/VTT tạo cue mới. Dùng **Tải JSON bản đã lưu** khi cần sửa câu gốc hoặc timing rồi nhập lại. Giữ `id` với cue tương ứng và bỏ `id` với cue mới. JSON gốc có dạng `{ "cues": [{ "startMs": 500, "endMs": 2500, "text": "日本語", "translation": "Tiếng Nhật" }] }`.
- `GET /api/v1/editorial/episodes?page=1&q=...` tìm theo tiêu đề và trả `{ episodes, page, hasMore }` với 25 tập mỗi trang. Khi không truyền `page` hoặc `q`, API giữ dạng mảng và giới hạn 100 tập như trước.
- Worker định kỳ giao việc qua BullMQ, thử lại tối đa ba lần và khôi phục job chờ nếu mất dữ liệu hàng đợi. Có thể xuất bản khi NLP còn chờ hoặc lỗi nếu bản nháp đã được duyệt. Xuất bản lại sau khi nháp chuyển sang `READY` để đưa furigana lên trang xem.
- **Nhập phụ đề từ CMS.** Luồng nhập (`transcript_ingest`) dùng chung một service cho CLI `transcript:batch`, API và worker. Biên tập viên dùng: `POST /editorial/imports` với `{ "youtubeUrl", "title" }` để tạo tập và dò phụ đề tiếng Nhật; `GET /editorial/imports/:episodeId` xem trạng thái; `POST .../discover` dò lại; `POST .../queue` đưa việc nhập vào hàng đợi (nguồn `YOUTUBE`, `FILE`, `LICENSED_JSON` hoặc `MANUAL`, nội dung phụ đề gửi kèm tối đa 2 MB; nhập từ file cục bộ hoặc âm thanh `AUTHORIZED_ASR` chỉ chạy bằng CLI); `POST .../retry` thử lại việc `IMPORT_FAILED` hoặc `NEEDS_PERMISSION`; `PUT .../transcript-rights` ghi quyền dùng phụ đề và bản dịch cho đúng bản nháp. Worker chạy việc đến hạn mỗi 30 giây, tối đa 5 lần thử, và bản nháp tạo ra thuộc về người đã yêu cầu nhập. Không có `YOUTUBE_API_KEY` hoặc `YOUTUBE_CAPTIONS_TOKEN` thì tập ở trạng thái `NOT_CHECKED` và vẫn nhập được bằng nội dung gửi kèm. Bản nháp nhập vào luôn phải được duyệt trước khi xuất bản.
- **Duyệt trước khi xuất bản.** Luồng là Nháp → Đã duyệt → Xuất bản. `POST /editorial/episodes/:id/approval` với `{ "draftId": "<uuid>" }` duyệt bản nháp hiện hành (cần có cue và mọi cue có bản dịch; gọi lại không đổi bản ghi đầu tiên). `DELETE /editorial/episodes/:id/approval` yêu cầu JSON `{ "draftId": "<uuid>" }` để rút duyệt đúng bản đang mở. Nếu đã có bản mới, API trả `409 REVISION_CONFLICT` và giữ nguyên trạng thái duyệt. Cập nhật API và BFF cùng đợt với CMS, sau đó tải lại các tab biên tập cũ. `POST /editorial/episodes/:id/publish` với `{ "draftId": "<uuid>" }` trả `422 APPROVAL_REQUIRED` nếu bản nháp chưa được duyệt; trường `reviewed` cũ không còn dùng. Lưu nháp mới tạo revision mới nên bắt đầu ở trạng thái chưa duyệt. Bản xuất bản giữ `approvedAt`, `approvedById` của bản nháp nguồn, và người học chỉ đọc được bản xuất bản đã được duyệt. Video anime còn hạn vẫn phát được khi bản công bố thiếu thông tin duyệt. Khi đó danh mục, Puku và sổ tay không trả nội dung phụ đề. Tập anime vẫn cần hồ sơ quyền (`ANIME_TRANSCRIPT_RIGHTS_REQUIRED`, kiểm tra trước bước duyệt khi xuất bản). Đặt `EDITORIAL_FOUR_EYES=true` để buộc người duyệt khác người lưu bản nháp (`403 SELF_APPROVAL_FORBIDDEN`); mặc định tắt. `GET /editorial/episodes/:id/draft` trả thêm `approvedAt` và `approvedById`.

## Quản lý vai trò

Sau khi người dùng đăng nhập Google lần đầu, lấy ID tài khoản trên trang chủ. Người vận hành có quyền truy cập PostgreSQL của đúng môi trường chạy:

```sh
pnpm run account:role -- <account-id> EDITOR
```

Dùng `LEARNER` để thu hồi quyền biên tập. NestJS đọc vai trò từ PostgreSQL cho từng request nên thay đổi có hiệu lực ngay, kể cả khi cookie Auth.js còn hạn.

## Bước 4 · Từ điển, sổ tay và tiến độ

Sau khi chạy migration, tải `JMdict_e.gz` và `kanjidic2.xml.gz` từ [kho EDRDG](https://www.edrdg.org/pub/Nihongo/). Chạy từ máy vận hành có Python, Node.js và quyền ghi PostgreSQL. Dùng tệp XML đáng tin cậy. Dữ liệu nguồn không nằm trong Git.

```sh
pnpm run dictionary:import -- jmdict <đường-dẫn/JMdict_e.gz>
pnpm run dictionary:import -- kanjidic <đường-dẫn/kanjidic2.xml.gz>
```

Importer cập nhật theo ID gốc, nên có thể chạy lại sau lỗi và giữ tham chiếu trong sổ tay. Importer cũng ghi từ loại (`parts_of_speech`) từ thẻ `pos` của JMdict, nên cần chạy lại lệnh JMdict một lần sau migration `dictionary_pos` để từ cũ có từ loại. Tra cứu chính xác theo cách viết hoặc cách đọc đã nhập. UI hiển thị nghĩa cùng mã ngôn ngữ. Bộ JMdict tiếng Anh dùng cho beta không cung cấp bản dịch Việt. Nguồn và điều kiện phân phối được ghi trong [giấy phép EDRDG](https://www.edrdg.org/edrdg/licence.html).

Để bổ sung nghĩa Việt đã duyệt, chuẩn bị CSV UTF-8 với header `entryId,meaningVi,source`, một dòng cho mỗi ID có sẵn trong từ điển. Có thể dùng dấu chấm phẩy để ngăn nhiều nghĩa trong một ô. Dùng dấu ngoặc kép CSV nếu ô có dấu phẩy hoặc xuống dòng. Sau khi chạy migration và build, dùng `pnpm run dictionary:import-vi -- <file.csv>`. Lệnh kiểm tra toàn bộ tệp trước khi ghi. Nhập lại JMdict/KANJIDIC2 không ghi đè nghĩa Việt.

Khi triển khai tra theo cả từ, cập nhật API trước rồi cập nhật worker cùng script SudachiPy. Với tập đã xuất bản từ trước, mở bản nháp và lưu lại JSON giữ nguyên ID cue, chờ NLP báo `READY` rồi xuất bản lại. Trong lúc đó, tập vẫn có thể tra thủ công.

- Sổ tay lưu ID từ điển hoặc ID tập và cue. Gỡ xuất bản hay bỏ cue làm mục đã lưu không còn mở được và vẫn cho xóa. Lúc xuất bản lại, cue giữ cùng ID sẽ tự mở lại theo bản mới.
- Tiến độ lưu theo tập và vị trí tính bằng mili giây. Trình xem gửi khoảng 15 giây một lần khi phát, và khi tạm dừng hoặc kết thúc. “Xem tiếp” chỉ liệt kê các tập còn xem được.
- Xóa tài khoản vô hiệu hóa ID tài khoản cũ, bỏ liên kết Google và xóa sổ tay/tiến độ trong một transaction. Mã nội bộ đã vô hiệu hóa được giữ để truy vết bản biên tập cũ. Đăng nhập lại bằng cùng tài khoản Google tạo tài khoản mới.
- Giới hạn beta theo cửa sổ 60 giây gồm 12 lần bắt đầu đăng nhập mỗi IP, 30 lượt tra từ cho khách theo IP, 90 lượt cho mỗi tài khoản và 15 lần lưu bản nháp mỗi biên tập viên. Khi vượt giới hạn, API trả `429` và `Retry-After`. Next.js chỉ tin header IP của Vercel khi chạy trên Vercel. Khi chạy local, các lượt khách dùng chung một bucket. Nếu Redis gián đoạn, tra từ và lưu nháp vẫn hoạt động, còn bắt đầu phiên đăng nhập mới trả `503`.

## Ôn tập, luyện thi và tiến độ (`src/study`)

Port từ HackKanji ([ADR 0003](../../docs/adr/0003-gop-hackkanji-va-transcript-video.md)). Mọi route cần phiên đăng nhập, prefix `/api/v1/study`:

| Route | Mô tả |
|---|---|
| `GET /dashboard` | Chuỗi hiện tại và kỷ lục tính trên toàn bộ lịch sử đến hôm nay. `activeDays` tính hôm nay và 365 ngày trước đó. Biểu đồ hiển thị 91 ngày gần nhất. |
| `GET/POST /decks`, `GET/PATCH/DELETE /decks/:id` | Bộ thẻ của tôi (tối đa 100 bộ, 2.000 thẻ/bộ) |
| `GET /starter-decks`, `POST /starter-decks/:id/import` | 6 bộ thẻ mẫu; nhập lại trả về bộ đã có |
| `POST /decks/:id/cards`, `PATCH/DELETE /cards/:id` | Thêm/sửa/xóa thẻ `{word, reading, meaning}` |
| `POST /decks/:id/bookmarks` | Chép các từ đã lưu trong Sổ tay vào bộ, bỏ qua từ đã có |
| `GET /due`, `GET /decks/:id/due` | Tối đa 100 thẻ đến hạn |
| `POST /cards/:id/review` | `{rating: AGAIN\|HARD\|GOOD\|EASY, reviewId, cardVersion}`, lịch SM-2 tính trên server |
| `GET /exams`, `GET /exams/:id` | Danh sách đề luyện + thống kê; đề không kèm đáp án |
| `POST /exams/:id/attempts`, `GET /attempts/:id` | Nộp `{answers, durationSeconds, timedOut}`, server chấm và trả đáp án, giải thích |

Lưu vị trí xem (`PUT /learning/checkpoints/:id`), ôn thẻ và nộp đề đều cộng vào `study_days` của ngày hiện tại. Kiểm tra: `pnpm run test:study` (logic, không cần DB) và `pnpm run test:study-api` (cần PostgreSQL và Redis như `test:api`).

Mỗi lượt ôn dùng một `reviewId` UUID v4 và `cardVersion` bằng `version` của thẻ khi hiển thị. Sửa nội dung hoặc ôn thành công đều tăng phiên bản thẻ. Khi mất phản hồi, gửi lại đúng yêu cầu để lấy trạng thái hiện tại mà không cộng lượt. Server trả 409 khi phiên bản đã cũ hoặc mã lượt đã dùng cho dữ liệu khác. Khi đó, mở lại bộ thẻ để lấy lịch mới.

Khi triển khai `20261213000000_review_idempotency`, tạm ngừng ghi lượt ôn, chạy migration trước rồi cập nhật API và web cùng đợt. Mở lại tính năng sau khi các tiến trình cũ đã dừng. Tab web cũ chỉ gửi `rating` sẽ nhận 400 và cần tải lại. Nếu phải quay lui, tạm ngừng ghi lượt ôn, khôi phục cả hai bản ứng dụng trước và giữ các cột bổ sung để bảo toàn lịch sử. Bản cũ không chống gửi trùng nên cần giữ thao tác ghi tắt đến khi triển khai lại bản sửa.

## Trợ lý Puku

Puku trả lời các câu hỏi thao tác phổ biến từ hướng dẫn có sẵn. Để bật giải thích
từ vựng và phụ đề bằng Gemini, đặt `GEMINI_API_KEY` trong môi trường của API.
`GEMINI_MODEL` mặc định là `gemini-3.5-flash-lite`. Các lượt gọi Gemini yêu cầu
đăng nhập và dùng Redis để giới hạn số lượt theo tài khoản.

Khi câu hỏi gắn với phụ đề, Puku kiểm tra quyền đọc như trang chi tiết tập. Tập chỉ cho đọc vẫn có thể dùng Puku khi bản phụ đề đã được duyệt và cho phép đọc độc lập. Nếu câu không thuộc bản công bố đang được phép đọc, API trả `404 PUKU_CUE_NOT_FOUND` trước khi trừ hạn mức phút và ngày.

### Gợi ý video

Trong chat chung, thử **Gợi ý anime để luyện shadowing** hoặc **Tóm tắt Chiikawa tập 1**.
Puku lọc các tập có thể phát theo cùng điều kiện với Kho nội dung (kể cả chế độ demo).
Puku xếp hạng tối đa 60 ứng viên ngắn trước, ưu tiên khớp chủ đề, mức ước lượng và
phụ đề đã duyệt; tối đa 3 lựa chọn được đưa vào ngữ cảnh Gemini. Hỏi trên một câu
phụ đề vẫn kiểm tra quyền riêng, chỉ bổ sung ghi chú về tập đang đọc.

[video-summaries.json](src/puku/video-summaries.json) gồm mô tả bộ và ghi chú tiếng
Việt theo tiêu đề, khoảng tập hoặc tài liệu danh mục, **không phải** tóm tắt từ
việc xem toàn bộ phim. Nguồn liệt kê trong tệp. Khóa ghép là slug bộ, YouTube ID,
giây đầu và cuối: video bị thay thế không kế thừa mô tả tập cũ. Khi thêm nguồn,
chỉ thêm ghi chú có căn cứ, chạy `pnpm --filter @cnweb/api build` và
`pnpm --filter @cnweb/api test:puku`. Tập mới chưa có ghi chú dùng tiêu đề và
mô tả chung của bộ, không suy đoán cốt truyện. Không cần nhập lại dữ liệu.

Danh sách trong tệp không cấp quyền phát. Nếu truy vấn kho lỗi, Puku chỉ dùng
ghi chú bộ công khai kèm cảnh báo chưa xác nhận khả năng phát. Nếu Gemini không
sẵn sàng hoặc chỉ trả hướng dẫn chung, Puku dùng các gợi ý trong kho đã lọc.
Các lượt gợi ý này vẫn cần đăng nhập và chịu giới hạn phút/ngày.

## Migration và staging

Tạo migration mới ở local với `pnpm run db:migrate:dev -- --name <ten>` và đưa SQL đã review vào Git. Staging cần PostgreSQL và Redis riêng, cùng `DATABASE_URL` và `REDIS_URL` cho API/worker. Dùng URL PostgreSQL có giới hạn thời gian kết nối và truy vấn. Với Redis TLS, dùng `rediss://`.

Trong mỗi lần triển khai, build từ cùng lockfile, chạy `pnpm run db:migrate:deploy` một lần bằng tác vụ triển khai có Prisma CLI, sau đó khởi động worker rồi API. Khi thay schema, thêm thay đổi tương thích trước và chỉ xóa cấu trúc cũ sau khi phiên bản cũ cùng job cũ đã ngừng sử dụng. Hai tiến trình đọc được `SIGTERM` để đóng kết nối. Worker đợi job đang xử lý trước khi đóng kết nối PostgreSQL.
