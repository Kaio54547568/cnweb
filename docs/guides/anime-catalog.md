# Danh mục anime chính thức

## Cập nhật playback ngày 10/12/2026

| Series | Video xác nhận phát nhúng tại Việt Nam |
| --- | ---: |
| Chiikawa | 7 |
| Rilakkuma | 2 |
| Space Sagittarius | 0 |
| Atashin’chi, Shin Atashin’chi, Atashin’chi NEXT | 0 mỗi series trong các video đã thử |
| Detective Conan | 0 trong lần rà trước |

Toàn bộ 12 ID Space Sagittarius có trong database hoặc được yêu cầu đều được thử qua IFrame tại Việt Nam. Cả 12 trả mã 150 kèm thông báo không cung cấp ở quốc gia hiện tại, được ghi thành `UNAVAILABLE`. Chỉ bổ sung 7 ID còn thiếu, mỗi video gộp là một mục. Bộ này hiện không phù hợp cho mục **Xem được ngay** tại Việt Nam. [Hồ sơ từng ID](../../apps/api/prisma/anime-video-sources.json)

Nguồn Atashin’chi được thử trước trong lượt tìm series mới. Trong 12 video đã thử, 2 báo riêng tư và 10 báo lỗi nhúng 150 kèm liên kết mở YouTube. Aniplex có [Rilakkuma tập 1](https://www.youtube.com/watch?v=-e3Wy6QWn5I) và [bản gộp 1–6](https://www.youtube.com/watch?v=1Q3gPT3Qzzo) đã phát, có lời dẫn tiếng Nhật. Tập 1 cũng đã chạy từ kho cnweb. Các lượt discovery tiếp theo ưu tiên nguồn đã có bằng chứng phát tại Việt Nam, nhất là Mezamashi TV và Aniplex, và vẫn kiểm tra từng video. [Trang chính thức Rilakkuma](https://www.rilakkuma-anime.com/)

**Xem được ngay** lọc cả thẻ series và danh sách tập. [Luồng transcript độc lập với playback](transcript-ingest.md) không đưa series có video bị khóa vùng vào bộ lọc này.

## Demo và kết quả ngày 09/12/2026

Mở [demo local](http://127.0.0.1:3000/) rồi chọn **Kho nội dung → ちいかわ → かためのプリン／ホットケーキ**. Phiên thử từ Việt Nam đã thấy IFrame của cnweb phát đúng ID `pbQQAwSQUX4`, bắt đầu tại 0 giây và tiếp tục chạy khi không có phụ đề học tập.

| Kết quả | Số lượng |
| --- | ---: |
| Series có URL video thật | 6 |
| URL video chính thức tìm được | 21 |
| Đơn vị có bản ghi trong catalog | 23 |
| Video đã phát nhúng tại Việt Nam | 7 |
| Series đã phát nhúng tại Việt Nam | 1 |
| Video chỉ xem trên YouTube đã xác nhận | 0 |
| Video có kết quả không khả dụng trong IFrame | 3 |
| Video hết hạn theo thông báo nguồn | 1 |
| Video chưa kiểm tra khả năng phát | 10 |

[Danh sách từng video, kết quả IFrame, ngày hết hạn và bằng chứng](../../apps/api/prisma/anime-video-sources.json). [Danh sách toàn bộ 35 series](../../apps/api/prisma/anime-catalog.json). Những series thiếu video có nguồn vẫn ở staging.

| Chiikawa | Kết quả |
| --- | --- |
| [Tập 1](https://www.youtube.com/watch?v=pbQQAwSQUX4), [tập 2](https://www.youtube.com/watch?v=i6d3K6ln-d4), [tập 3](https://www.youtube.com/watch?v=a7cwqxmn7rY), [tập 4](https://www.youtube.com/watch?v=l9IAr7WY-Xk), [tập 5](https://www.youtube.com/watch?v=cE8wVmwY7VY) | Phát IFrame, mỗi tập bắt đầu ở 0 giây. |
| [Tập 126](https://www.youtube.com/watch?v=wAbhvv5Xhbc) | Phát IFrame. Hạn công bố là 15/12/2026 lúc 07:59 giờ Nhật. |
| [Bản gộp 111–114](https://www.youtube.com/watch?v=pj41oa9VtoU) | Phát IFrame như một đơn vị. Hạn công bố là 11/12/2026 lúc 07:59 giờ Nhật. Chưa có các mốc từng tập đã được đối chiếu. |

Nguồn video là kênh phát sóng tiếng Nhật Mezamashi TV. Kiểm tra IFrame dựa trên kênh hiển thị, đúng ID, trạng thái đang phát và thời gian phát tăng trên trình duyệt. Bản ghi ưu tiên kiểm tra bằng IFrame tại Việt Nam vì môi trường thiếu khóa YouTube Data API. [Kênh YouTube](https://www.youtube.com/channel/UCrrsHarrLoiLTqu1LHxDJpw) · [Fuji TV](https://www.fujitv.co.jp/sns/)

### Video gộp và kết quả chưa khả dụng

- **Space Sagittarius** công bố ba mốc đầu tập `00:00`, `24:52` và `49:45`. Hai tập đầu có khoảng hoàn chỉnh `[0,1492)` và `[1492,2985)`. Tập 3 có mốc đầu `2985` nhưng chưa có mốc cuối đủ bằng chứng. IFrame trả thông báo giới hạn theo quốc gia, nên cả ba mục đều ẩn nút phát tại Việt Nam. [Video](https://www.youtube.com/watch?v=3rA2G1pTOpI) · [Nippon Animation](https://www.nippon-animation.co.jp/news/information/20066/)
- **Detective Conan tập 1** trả thông báo giới hạn quốc gia. **Atashin’chi bản gộp 1–5** trả thông báo video riêng tư. Các bản khác có trong danh sách nguồn để kiểm tra tiếp. [Detective Conan](https://www.youtube.com/watch?v=RtJCQk-dSnQ) · [Atashin’chi](https://www.youtube.com/watch?v=4NB_z3N9ZrA)

## Conan — rà soát ngày 09/12/2026

**0 tập Conan xác nhận phát được từ Việt Nam trong đợt rà này.** Đã rà 75 video xuất hiện trên trang Video trong phiên duyệt từ Việt Nam, xem danh sách playlist công khai, mở playlist kỷ niệm và tìm theo nhãn mùa trong phạm vi kênh. Playlist kỷ niệm hiển thị hai PV và báo ẩn 17 video không xem được. Các video giới thiệu, nhạc chủ đề và phỏng vấn đã được loại. Yomiuri TV dẫn tới kênh **【アニメ】名探偵コナン公式** và ghi rõ lịch phát lại có giới hạn. [Thông tin phát của Yomiuri TV](https://www.ytv.co.jp/conan/streaming/index.html) · [Kênh chính thức](https://www.youtube.com/@conan_anime) · [Playlist kỷ niệm](https://www.youtube.com/playlist?list=PLf6BNbjt3DQU)

| Tập / URL | Kênh YouTube | Phát hành trên YouTube | Hết hạn (JST) | Nhúng từ Việt Nam | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| [1 · ジェットコースター殺人事件](https://www.youtube.com/watch?v=RtJCQk-dSnQ) | 【アニメ】名探偵コナン公式 | 13/01/2020 | Chưa thấy công bố | Đã thử, chặn vùng | UNAVAILABLE |
| [3 · アイドル密室殺人事件](https://www.youtube.com/watch?v=y4dRWQKJrYs) | 【アニメ】名探偵コナン公式 | 15/01/2020 | Chưa thấy công bố | Đã thử, chặn vùng | UNAVAILABLE |
| [6 · バレンタイン殺人事件](https://www.youtube.com/watch?v=DO3SispKNPU) | 【アニメ】名探偵コナン公式 | 18/01/2020 | Chưa thấy công bố | Đã thử, chặn vùng | UNAVAILABLE |
| [118 · 浪花の連続殺人事件](https://www.youtube.com/watch?v=dImKfq4RsEE) | 【アニメ】名探偵コナン公式 | Lịch tuyển chọn từ 26/09/2026 | 03/10/2026 19:59 | Đã thử, video riêng tư | EXPIRED |
| [129 · 黒の組織から来た女　大学教授殺人事件](https://www.youtube.com/watch?v=RAtd-PsXeLk) | 【アニメ】名探偵コナン公式 | 20/05/2020 | Chưa thấy công bố | Đã thử, chặn vùng | UNAVAILABLE |
| [174 · 二十年目の殺意　シンフォニー号連続殺人事件](https://www.youtube.com/watch?v=g_k3mx_fHFY) | 【アニメ】名探偵コナン公式 | 04/07/2020 | Chưa thấy công bố | Đã thử, chặn vùng | UNAVAILABLE |
| [179 · 喫茶店トラック乱入事件](https://www.youtube.com/watch?v=pD5ZzIAeKmc) | 【アニメ】名探偵コナン公式 | 09/07/2020 | 18/10/2026 19:00 | Đã thử, video riêng tư | EXPIRED |
| [182 · 大捜索九つのドア](https://www.youtube.com/watch?v=tGGIWKkkPns) | 【アニメ】名探偵コナン公式 | 12/07/2020 | 24/10/2026 19:00 | Đã thử, video riêng tư | EXPIRED |

Hàng 1 ghi kết quả IFrame ở đợt thử trước cùng ngày. Ngày đăng lấy theo video được lập chỉ mục; mốc hết hạn lấy từ thông báo của nhà phát hành. Ba tập ưu tiên là các video bản đầy đủ theo tiêu đề đánh số và mô tả của kênh lúc công khai. Lỗi phát ngăn việc đối chiếu nội dung từ đầu đến cuối trong phiên này. Tập 118 nằm trong báo cáo vì bản tuyển chọn không ghi nhãn mùa, dù Yomiuri TV xác nhận số tập gốc. Chưa có khóa YouTube Data API để rà toàn bộ kho công khai xuyên vùng hoặc kiểm tra cờ nhúng độc lập với kết quả IFrame tại Việt Nam.

Catalog dùng số tập gốc trong tiêu đề nguồn, ví dụ **mùa 5 theo kênh, tập 182**, và xếp nhóm phát được trước trên toàn bộ kết quả phân trang. Số tập gốc và mùa do nhà phát hành công bố độc lập với khả năng phát YouTube và trạng thái phụ đề. Khi chọn **Xem được ngay**, kết quả chỉ gồm video đang đủ điều kiện. **Tất cả tập đã tìm thấy** vẫn hiện hồ sơ hết hạn hoặc không khả dụng.

### Tìm đợt phát mới hoặc bản thay thế

```sh
pnpm --filter @cnweb/api anime:catalog scan @conan_anime
pnpm --filter @cnweb/api anime:catalog scan @conan_anime "アイドル密室殺人事件"
pnpm --filter @cnweb/api anime:catalog expire
```

`scan` dùng chung cho mọi kênh. Lệnh đọc playlist tải lên và playlist công khai, phân trang trong giới hạn 30 trang mỗi lần, khử trùng theo video ID, lọc người đăng và nội dung quảng bá rõ ràng, rồi đưa ứng viên mới lên trước. Kết quả là ứng viên cần biên tập đối chiếu, gồm ngày đăng, tín hiệu nhúng, tín hiệu giới hạn vùng và dòng mô tả lịch phát. Dùng `discover` với token nếu cần duyệt sâu hơn. `expire` và `revalidate` cập nhật EXPIRED theo mốc đã lưu, còn API ẩn nút phát ngay khi qua mốc kể cả trước khi tác vụ chạy.

Nếu tìm được bản thay thế đã kiểm chứng của đúng tập, `anime:catalog replace <episodeId> <evidence.json>` đổi nguồn trên cùng UUID cho tập mất khả dụng chưa có transcript, giữ tiến độ và bằng chứng nguồn cũ. Tập đã có bản nháp hoặc transcript cần đối chiếu mốc phụ đề trước khi đổi nguồn. Chưa tìm được bản thay thế Conan đủ điều kiện ở lần rà này.

## Kiến trúc và vận hành

BFF hiện có của Next.js gọi NestJS. Prisma giữ nguyên UUID và quan hệ với transcript, bookmark, SRS và checkpoint. Các tập có thể dùng chung YouTube ID. Trình xem chuyển đổi giữa thời gian video và thời gian trong tập, nên phụ đề và tiến độ vẫn tính từ đầu tập. Khi đã biết mốc kết thúc, IFrame nhận giới hạn đó và trình xem có thêm kiểm tra để dừng hình.

`VIDEO_PLAYABLE` cho phép phát với chính sách xem thử/thành viên hiện có. `VIDEO_EXTERNAL_ONLY` chỉ hiện liên kết YouTube sau khi xác minh video công khai, vùng hợp lệ và nhúng bị tắt. Video đang kiểm chứng và video không khả dụng chỉ hiện trạng thái. `SUBTITLE_NOT_AVAILABLE`, `SUBTITLE_PENDING` và `SUBTITLE_READY` độc lập với khả năng phát. Phụ đề chỉ xuất bản sau khi có quyền cho đúng bản nháp.

Đặt `DATABASE_URL` và `REDIS_URL` cho môi trường dùng thử. Tham khảo [README](../../README.md) để nối API với web. Đặt `YOUTUBE_API_KEY` nếu chạy các lệnh discovery hoặc kiểm tra lại từ Data API.

```sh
pnpm build
pnpm --filter @cnweb/api db:migrate:deploy
pnpm --filter @cnweb/api anime:catalog import
pnpm --filter @cnweb/api anime:catalog report
pnpm --filter @cnweb/api anime:catalog discover @Atashinchi
pnpm --filter @cnweb/api anime:catalog discover <playlist-id> [page-token]
```

1. `discover @handle` trả kênh, ID playlist uploads và các playlist của kênh. `discover <playlist-id>` duyệt từng trang video. Lấy `nextPageToken` để chuyển trang ở cả hai chế độ. Đối chiếu chủ sở hữu, loại video và tiếng Nhật gốc trước khi thêm nguồn.
2. Trong `/editorial`, mở tập và dùng nút **Kiểm tra IFrame** từ Việt Nam. Trình kiểm tra hiện tiến độ và thời lượng quan sát được. Có thể dùng lệnh `verify <episodeId> <evidence.json>` với `youtubeId`, `channelId`, `publisherSource`, `episodeSource`, `reviewer`, `originalAudio`, `seasonNumber`, `episodeNumber`, `durationSeconds` (thời lượng video gốc) và `contentType`. Dùng `full_episode` cho tập lẻ, `compilation` với `episodeNumber: null` cho bản gộp, hoặc `segment` với cả `startSeconds` và `endSeconds` nếu đủ bằng chứng. Ghi `expiresAt` cho bản có hạn và `vietnamPlaybackCheckedAt` khi phải đối chiếu vùng qua IFrame.
3. Seed áp dụng các kết quả IFrame đã ghi trong danh sách nguồn trong tối đa bảy ngày, hoặc đến khi video hết hạn nếu sớm hơn. Seed chạy lại bỏ qua ID và số tập đã có, và chỉ cập nhật hồ sơ seed đang chờ đúng trạng thái. Có thể dùng `anime:catalog revalidate` qua scheduler triển khai.
4. Khi có quyền nhập lời thoại, nhập phụ đề qua CMS với thời gian tính từ đầu tập. Dùng `anime:catalog rights <episodeId> <rights.json>` với `draftId`, `transcriptSource`, `translationSource`, `permissionSource` và `reviewer`. Duyệt phụ đề và xuất bản sau khi gắn đúng hồ sơ quyền. Quyền nhúng và quyền tái sử dụng nội dung lời thoại là hai quyền riêng. [Điều khoản API YouTube](https://developers.google.com/youtube/terms/api-services-terms-of-service)

### Giới hạn kiểm tra

Các video bị chặn vùng không được gắn nút xem trên YouTube ở Việt Nam chỉ dựa vào mã lỗi IFrame. Nhánh chỉ xem YouTube được kiểm thử bằng dữ liệu kiểm thử. Bản gộp Chiikawa chưa tách thành tập vì chưa có mốc được xác nhận, và bản gộp Space Sagittarius bị chặn vùng nên chưa chứng minh được việc phát một tập thật ở mốc khác 0 trên nguồn đó. Quyền phụ đề và ngày hết hạn cần được tiếp tục theo dõi theo nguồn.

### Kiểm thử

- 14 kiểm thử Node đạt trên PostgreSQL 18 và Redis, gồm discovery nhiều trang, ưu tiên tập phát được, hết hạn giữ checkpoint, playback trước khi có transcript và quyền xuất bản phụ đề.
- Kiểm tra riêng trình phát bằng bản gộp Chiikawa với khoảng thử 20–27 giây. IFrame bắt đầu ở giây 20 và trình xem dừng ở 7 giây tương đối. Khoảng thử này không được lưu như mốc của một tập.
- 14 migration triển khai thành công trên PostgreSQL mới. Seed hiện tạo 26 mục video (24 URL). Lần hai tạo thêm 0.
- NestJS và Next.js build thành công. `pnpm lint` và `pnpm test` thoát thành công, workspace chưa có script con cùng tên.
