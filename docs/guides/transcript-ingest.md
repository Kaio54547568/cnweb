# Transcript YouTube trên PostgreSQL local

## Dữ liệu và luồng xử lý

`Episode` giữ liên kết video và khoảng thời gian của tập. `SubtitleRevision` giữ nguồn, ngôn ngữ, checksum, tài liệu quyền, dữ liệu gốc và các bản sửa. `SubtitleLine` giữ mốc thời gian tương đối, lời Nhật, bản dịch Việt và dữ liệu từ vựng/ruby của Sudachi. BFF và NestJS lấy bản đã xuất bản từ PostgreSQL. Màn đọc không yêu cầu IFrame và vẫn dùng các quy tắc xem thử/thành viên.

Migration `20261210000000_transcript_ingest` thêm cột vào `subtitle_revisions` và bảng `transcript_ingest`. Bảng mới giữ trạng thái discovery, job được duyệt, số lần thử, thời điểm thử lại và lỗi. Import dữ liệu và cập nhật trạng thái cùng một giao dịch. Các job chỉ được ghi bản nháp đầu tiên, khóa theo episode và dùng lại `Editorial.replaceDraft`. Muốn sửa hoặc thay nội dung sau đó, dùng CMS và cung cấp đúng bản nháp hiện hành. Bộ nhập giữ nguyên dữ liệu nguồn trong provenance. Nếu `timeline` là `video`, mỗi câu chỉ giữ phần giao với khoảng của tập và được đổi sang timestamp tương đối.

### Vận hành

Dùng `DATABASE_URL` của PostgreSQL local hiện có. Cấu hình mẫu của repo nằm tại `apps/api/.env.example` và Compose sử dụng volume `postgres-data`. CLI giới hạn kết nối tới PostgreSQL local. Triển khai migration bằng `pnpm --filter @cnweb/api db:migrate:deploy`. Dùng NestJS worker hiện có cho Sudachi và token từ vựng. Job nhập dùng chính PostgreSQL, tiếp tục từ bản ghi còn chờ và thực hiện tối đa 5 lần thử tự động cùng khoảng chờ tăng dần.

```sh
pnpm --filter @cnweb/api transcript:batch discover
pnpm --filter @cnweb/api transcript:batch queue <episode-id> <job.json>
pnpm --filter @cnweb/api transcript:batch run
pnpm --filter @cnweb/api transcript:batch retry <episode-id>
pnpm --filter @cnweb/api transcript:batch report
```

1. `discover` kiểm tra cờ phụ đề của video và danh sách track tiếng Nhật qua YouTube Data API. Dùng `YOUTUBE_API_KEY` hoặc `YOUTUBE_CAPTIONS_TOKEN` để xác thực. Track chuẩn đứng trước ASR. Có track là kết quả phát hiện. HTTP 401, 403 hoặc 404 trên danh sách track được lưu là cần quyền. `NO_CAPTIONS` chỉ dùng khi yêu cầu danh sách thành công và không có track Nhật phù hợp. [YouTube captions.list](https://developers.google.com/youtube/data/reference/rest/v3/captions/list?hl=en)
2. `queue` nhận JSON có `sourceType`, `sourceUrl`, `rightsUrl`, `reviewer`, `language: "ja"`, `timeline: "video" | "episode"` và `format: "srt" | "vtt" | "json"`. Với file hoặc JSON dùng `inputFile` hoặc `content`. JSON dùng dạng CMS `{ "cues": [{"startMs":500,"endMs":1000,"text":"こんにちは","translation":"Xin chào"}] }`. Với `YOUTUBE`, worker kiểm tra lại track rồi gọi `captions.download` qua OAuth. Tài khoản cần được cấp quyền tương ứng, và quyền sử dụng văn bản phải được ghi trong hồ sơ hàng chờ. [YouTube captions.download](https://developers.google.com/youtube/data/reference/rest/v3/captions/download)
3. Các nguồn file, JSON được cấp phép và ghi tay dùng `FILE`, `LICENSED_JSON` hoặc `MANUAL`. Có thể nhập thủ công trong CMS. Với âm thanh được phép và không có transcript phù hợp, dùng Whisper trong `apps/transcript` trên file nguồn đã được cấp phép, rồi nhập kết quả qua `AUTHORIZED_ASR` với `asrReason`. Giữ nguyên nội dung gốc. Bản dịch Nhật–Việt có thể đến từ JSON do pipeline hiện có chuẩn bị trên nội dung được phép xử lý, hoặc được biên tập trong CMS. Hàng chờ nhập không tự gửi nội dung tới dịch vụ dịch bên ngoài. [Pipeline hiện có](../../apps/transcript/README.md)
4. Sau khi nhập, trạng thái `IMPORTED` nghĩa là câu đã được lưu. Worker ghi token Sudachi rồi đưa vào `REVIEW_REQUIRED`. Gắn hồ sơ quyền cho bản nháp bằng `anime:catalog rights`, kiểm tra bản dịch và publish qua CMS. Với video không nhúng được, bản đã được cấp quyền vẫn đọc được. Nếu nguồn đã xác nhận chỉ xem trên YouTube, từng mốc dẫn tới YouTube và giao diện ghi rõ chế độ đọc không đồng bộ tự động.

### Nhập lại tệp và xử lý lỗi

- Khi nhập JSON qua hàng đợi để tạo bản nháp đầu tiên, mỗi câu nhận ID mới trong tập đích. ID gốc được giữ trong `provenance.original`. Nếu có `speakerId`, người nói phải thuộc tập đích. Khi sửa bản nháp đã có, tiếp tục giữ ID câu theo hướng dẫn trong CMS để bảo toàn liên kết sổ tay.
- Chọn **Thử lại** để chạy lại nội dung cũ. Muốn sửa dữ liệu, chọn tệp mới và bấm **Thay việc nhập lỗi và gửi lại**. Chỉ thay được việc có nội dung đang ở trạng thái `IMPORT_FAILED` hoặc `NEEDS_PERMISSION`, khi tập chưa có bản nháp hoặc bản công bố.
- Nếu worker tự thử lại trong lúc bạn sửa, CMS giữ tệp và nội dung trên biểu mẫu. Khi trạng thái thay đổi, kiểm tra lại trước khi xác nhận gửi. Nếu worker nhập thành công, sao chép phần cần giữ trước khi chọn **Mở bản nháp vừa nhập**.
- Nếu lần thứ 5 bị ngắt, khi hết thời hạn xử lý, lần quét kế tiếp chuyển việc sang `IMPORT_FAILED` và ghi log `transcript_final_lease_expired`. Nội dung cũ vẫn còn để thử lại hoặc thay thế. Worker không tự chạy lần thứ 6.
- Với API, lấy `import.updatedAt` từ `GET /editorial/imports/:episodeId` và gửi nguyên chuỗi đó trong trường `replaceFailedAt` của `POST /editorial/imports/:episodeId/queue`. Nếu việc nhập đã thay đổi, API trả `409 IMPORT_CHANGED`. Kiểm tra lại trạng thái trước khi gửi tiếp. Tệp thay thế không hợp lệ sẽ không làm mất việc cũ.
- Worker lọc việc có `mediaPath` trước khi lấy tối đa 20 việc đến hạn. Dùng `transcript:batch run` trên máy có tệp nguồn để xử lý âm thanh cục bộ.
- Khi triển khai, dừng worker cũ, cập nhật API và worker cùng phiên bản rồi cập nhật CMS. Nếu cần quay lui, dừng nhận việc mới, chờ việc đang chạy hoàn tất và khôi phục các tiến trình cùng phiên bản. Thay đổi này không cần migration.

## Kết quả thực tế ngày 10/12/2026

### Video Wikimedia phát trong trình học

Nguồn MCDC của Wikimedia Commons phát qua HTML5 trong cnweb. Đã kiểm tra nút phát và tua tới câu 5 trong trình duyệt. Bản ghi local `b1b44de3-7446-4b6a-bc51-d0596a74b21a` có revision công bố `8a47da3a-1001-473c-90e8-372c0c531c52`, 8 câu Nhật, bản dịch Việt và token Sudachi. Sau khi khởi động lại API, BFF vẫn trả 8 câu và giao diện hiển thị câu đang phát khi tua tới 18 giây. Video do TCappelletto (WMF) đăng, phụ đề do Syunsyunminmin cung cấp. Bản dịch Việt được bổ sung trong cnweb. [Video gốc](https://commons.wikimedia.org/wiki/File:MCDC_Onboarding_%22Ask_me_Anything%22_session_-_Japanese_language.webm) · [Revision phụ đề](https://commons.wikimedia.org/w/index.php?oldid=711665459&title=TimedText%3AMCDC_Onboarding_%22Ask_me_Anything%22_session_-_Japanese_language.webm.ja.srt) · [Giấy phép CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

### Tạo bản nháp từ audio được phép

Trong môi trường Python của `apps/transcript`, cài `faster-whisper`, rồi kiểm tra episode chưa có bản nháp, bản công bố hoặc công việc nhập hợp lệ. Chạy trên file media đã được cấp quyền xử lý. Chọn `--reason NO_AUTHORIZED_CAPTIONS` nếu đã phát hiện track nhưng thiếu quyền sử dụng. Có thể chạy lại ASR với model khác và xem JSON trước khi đưa vào hàng chờ. Bản nhập tiếp tục qua Sudachi và review hiện có.

```sh
pnpm --filter @cnweb/api transcript:batch asr-check <episode-id>
python apps/transcript/scripts/authorized-asr.py <authorized-media> <job.json> --source <source-url> --permission <rights-url> --reviewer <reviewer> --reason NO_CAPTIONS --source-start-seconds 0
pnpm --filter @cnweb/api transcript:batch queue <episode-id> <job.json>
pnpm --filter @cnweb/api transcript:batch run
```

Có thể đưa media vào hàng chờ trực tiếp bằng cùng lệnh `queue`. Đặt `sourceType: "AUTHORIZED_ASR"`, `format: "json"`, `mediaPath` trỏ tới MP4, MP3, WAV hoặc WebM trên máy worker và `sourceStartSeconds` là mốc bắt đầu đã đối chiếu. Dùng `timeline: "video"` nếu mốc đó tính trên video gốc, hoặc `"episode"` nếu mốc đó tính trên đoạn học. `offsetMs` là hiệu chỉnh có dấu do biên tập viên nhập sau khi đối chiếu. Các mốc cuối được cắt theo giới hạn episode. Giữ file nguồn ở nguyên vị trí đến khi job hoàn tất. Worker dùng `PYTHON_BIN` và `FFMPEG_BIN` nếu đã cấu hình, in tiến độ vào console và lưu trạng thái, lần thử cùng lỗi vào `transcript_ingest`. Chạy lại `run` để xử lý job đến hạn.

Trong CMS, biên tập viên có thể upload tối đa 100 MB từ localhost vào thư mục có sẵn do `CNWEB_ASR_UPLOAD_DIR` chỉ định. Thư mục cần nằm trên cùng máy với worker. Giao diện trả `mediaPath` để đưa vào job sau khi đối chiếu mốc bắt đầu. Giữ tệp cho đến khi hoàn tất job, sau đó xóa bản tải lên nếu không cần lưu để review. `AUTHORIZED_ASR_DEVICE` và `AUTHORIZED_ASR_MODEL` cho phép điều chỉnh phần cứng và model của job local.

Thử nghiệm ghi audio chỉ bắt đầu sau khi chọn chính tab cnweb có tệp local và bật chia sẻ audio. Tệp WebM được lưu trên máy để biên tập viên đối chiếu thời điểm bắt đầu rồi đưa vào hàng chờ. Cần trình duyệt hỗ trợ Capture Handle, tab audio và MediaRecorder WebM. Quyền công bố transcript được duyệt riêng trên revision sau khi nhập.

### PostgreSQL và video YouTube

Kết nối demo với PostgreSQL 18 local `127.0.0.1:55439/cnweb_anime_demo`. Database và cổng giữ nguyên. Đã sao lưu trước migration và chuyển data directory của cụm demo từ vùng tạm sang `/home/phong/.local/share/cnweb-postgres-55439` trên WSL để giữ dữ liệu khi WSL khởi động lại. Không tạo database mới. Có thể mở lại cụm local bằng `pg_ctl` với thư mục này nếu máy được khởi động lại.

| Video ID / nguồn | Phụ đề Nhật trên YouTube | Quyền nhập | Segment | Trạng thái DB | Giao diện |
| --- | --- | --- | ---: | --- | --- |
| Chiikawa: `pbQQAwSQUX4`, `i6d3K6ln-d4`, `a7cwqxmn7rY`, `l9IAr7WY-Xk`, `cE8wVmwY7VY`, `wAbhvv5Xhbc`, `pj41oa9VtoU` | Chưa kiểm tra qua captions API | Chưa có hồ sơ | 0 mỗi video | `NOT_CHECKED`, chưa nhập | 7 video phát được, chưa có phụ đề học tập |
| Conan: `RtJCQk-dSnQ`, `y4dRWQKJrYs`, `DO3SispKNPU`, `tGGIWKkkPns`, `RAtd-PsXeLk`, `g_k3mx_fHFY`, `pD5ZzIAeKmc` | Chưa kiểm tra qua captions API | Chưa có hồ sơ | 0 mỗi video | `NOT_CHECKED`, chưa nhập | Chưa có học liệu công bố |
| Space Sagittarius: `3rA2G1pTOpI`, `Fp-kHTAnQik`, `GkJRL5upWQs`, `SHQ3Xw1d-JY`, `sy_x1XMExMY`, `8NuRzEYVqA0`, `R8838pyTKpU`, `31YoFAGRwNA`, `SbiXbIYW0Ek`, `2Rl23UwJrz8`, `gYgVsZtOgHM`, `uxQQcOJkVMA` | Chưa kiểm tra qua captions API | Chưa có hồ sơ | 0 mỗi video | `NOT_CHECKED`, chưa nhập | Chưa có học liệu công bố |
| Hội thoại Kansai do dự án tự viết, mã nguồn local `local:demo-kansai-01` | Nguồn SRT trong repo | Fixture gốc cho kiểm thử local | 13 | `PUBLISHED`, mốc từ 500 đến 44.000 ms, 13 dòng có token Sudachi và bản dịch | Đã mở chế độ đọc sau khi khởi động lại |

Môi trường thiếu API key và OAuth cho captions YouTube. Chưa tải, nhập hoặc công bố transcript của các video anime trên. Kiểm thử SRT dùng [lời thoại do dự án tự viết](../../apps/transcript/scripts/make_demo.py) và [bản dịch trong repo](../../apps/transcript/scripts/demo_fixture.json). Dữ liệu lưu trong `transcript_ingest`, `subtitle_revisions`, `subtitle_cues`, `subtitle_lines` và liên kết bằng `episodes`. Truy vấn Prisma và BFF sau restart vẫn trả cùng mã revision và 13 câu. Trình duyệt hiển thị lời thoại và bản dịch trong chế độ đọc, không tải IFrame hay transcript YouTube.
