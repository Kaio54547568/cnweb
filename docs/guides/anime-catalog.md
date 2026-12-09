# Danh mục anime chính thức

## Implemented

Next.js lấy thông tin từ BFF và NestJS. Prisma giữ nguyên các quan hệ giữa `channels`, `series`, `episodes`, phụ đề, sổ tay và checkpoint. Migration bổ sung tên Romaji và tên quốc tế, loại cốt truyện, số mùa và thông tin xác minh. Tiêu đề và mô tả có sẵn của series lưu tên Nhật và giới thiệu tiếng Việt. Tập cũ thuộc mùa 1, giữ nguyên UUID và số tập. Hàng đợi NLP hiện tại tiếp tục xử lý phụ đề được phép nhập qua CMS.

[Manifest](../../apps/api/prisma/anime-catalog.json) có 35 series (9 A, 8 B, 18 C). Seed chỉ thêm slug chưa tồn tại. Bộ lọc dùng các mức JLPT ước lượng trong manifest. CMS có thể thay phạm vi ước lượng bằng mức do biên tập viên chọn. Các slug trùng với series đã có được báo là bỏ qua, để biên tập viên xử lý đối chiếu thủ công nếu cần.

Kho hiển thị series đã có tập còn hiệu lực kiểm chứng. Series mới có bằng chứng video nhưng đang chờ phụ đề có thể hiển thị thông tin và trạng thái chờ biên tập. Tập phát trong trình xem học tập cần cả kiểm chứng còn hiệu lực lẫn bản phụ đề Nhật–Việt được CMS xuất bản. Anime đã xuất bản dùng chính sách xem thử/thành viên hiện tại. Kho và trang xem học tập dùng chung điều kiện lọc với sổ tay và checkpoint. Khi tập bị ẩn, các bản ghi học tập vẫn được lưu.

### Trạng thái và bằng chứng

| Trạng thái | Điều kiện |
| --- | --- |
| DISCOVERED | Kết quả tìm kiếm hoặc candidate trong manifest. |
| PENDING_VERIFICATION | Tập trong CMS chờ xác minh hoặc khả năng phát tại Việt Nam chưa xác định (`region_unverified`). |
| VERIFIED | Kết quả kiểm tra metadata của YouTube và bằng chứng biên tập hợp lệ. |
| PENDING_EDITORIAL | Đã kiểm chứng video, chờ biên tập hoặc duyệt lại phụ đề. |
| PUBLISHED | CMS đã duyệt bản Nhật–Việt có hồ sơ quyền cho đúng bản nháp. |
| EXPIRED | Quá hạn phát hành. |
| UNAVAILABLE | Video mất công khai, cấm nhúng hoặc giới hạn tại Việt Nam. |
| REJECTED | Metadata mâu thuẫn với bằng chứng. |

CLI kiểm tra trạng thái công khai, nhúng, khu vực, kênh, trạng thái phát trực tiếp, tiếng Nhật (nếu metadata có) và thời lượng. Biên tập viên đối chiếu nguồn của chủ sở hữu, tiếng Nhật gốc, số mùa/tập và xác nhận video chứa đúng một tập đầy đủ. Dùng ngày hết hạn có múi giờ từ công bố của kênh cho nội dung giới hạn thời gian. Khi Data API thiếu thông tin khu vực, người kiểm tra cần xác nhận chạy được IFrame tại Việt Nam và ghi thời điểm. Các kiểm tra có hiệu lực tối đa bảy ngày và hết hiệu lực sớm hơn khi đến hạn phát hành hoặc hạn của lần thử tại Việt Nam.

### Chạy và vận hành

Đặt `DATABASE_URL` cho môi trường staging hoặc môi trường thử nghiệm. Đặt `YOUTUBE_API_KEY` cho các lệnh truy cập YouTube Data API. Hướng dẫn khởi động API, worker và web nằm trong [README](../../README.md). Chạy từ thư mục gốc.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @cnweb/api db:migrate:deploy
pnpm --filter @cnweb/api anime:catalog import
pnpm --filter @cnweb/api anime:catalog report
pnpm --filter @cnweb/api anime:catalog discover @Atashinchi
```

1. Đối chiếu chủ sở hữu hoặc đơn vị được cấp phép và bản phát hành cụ thể. Lệnh `discover` trả tối đa 25 video tải lên gần nhất của một kênh qua Data API. Có thể tìm playlist trực tiếp trên kênh và dùng video ID từ đó. Kết quả tìm kiếm cần được kiểm chứng trước khi sử dụng.
2. Tạo tập nháp ở `/editorial` dưới series tương ứng, nhập YouTube ID thật và đặt kênh trong metadata series nếu muốn lọc theo kênh. Lấy UUID tập từ CMS hoặc lệnh `report`.
3. Tạo tệp bằng chứng với `youtubeId`, `channelId`, `publisherSource` (HTTPS), `episodeSource` (HTTPS), `reviewer`, `contentType` (`full_episode`), `originalAudio` (`ja`), `seasonNumber`, `episodeNumber`, `durationSeconds`, cùng `expiresAt` khi có hạn và `vietnamPlaybackCheckedAt` khi cần đối chiếu khu vực. Dùng mốc ISO 8601 có múi giờ. Chạy `pnpm --filter @cnweb/api anime:catalog verify <episodeId> <absolute-evidence.json>`.
4. Khi đã có quyền sử dụng, nhập phụ đề qua CMS. Ghi nhận quyền cho bản nháp bằng tệp JSON có `draftId`, `transcriptSource`, `translationSource`, `permissionSource` (các URL HTTPS) và `reviewer`. Chạy `pnpm --filter @cnweb/api anime:catalog rights <episodeId> <absolute-rights.json>`. Duyệt bản Nhật–Việt và xuất bản từ CMS. Bản nháp mới cần hồ sơ quyền gắn với UUID mới.
5. Có thể chạy `pnpm --filter @cnweb/api anime:catalog revalidate` từ scheduler vận hành hoặc chạy thủ công. Lệnh kiểm tra lại các tập có hồ sơ, ghi kết quả từng tập và trả mã lỗi nếu có lỗi gọi API hoặc lưu kết quả. Khi một tập đã bị ẩn và kiểm chứng lại thành công, CMS duyệt lại trước khi hiển thị. `report` chỉ dùng ở môi trường vận hành nội bộ.

## Verified

Chưa có video nào đạt đủ tiêu chí công khai trên cnweb trong đợt rà soát ngày 09/12/2026.

## Partially verified

| Series | Nguồn và phát hiện |
| --- | --- |
| あたしンち | SC Digital và Shin-Ei công bố phát chính thức trên kênh Atashinchi. [Thông báo chủ sở hữu](https://shin-ei-animation.jp/2022/09/doga_220901/) |
| 新あたしンち | Nhà phát hành công bố lịch phát lại. Cần xác định một bản tập lẻ hiện hành. [SC Digital](https://www.scdigital.co.jp/news/20250602/3174/) |
| あたしンちNEXT | Nguồn chính thức có bản gộp tập 1–10. Cần tìm bản một tập theo mô hình hiện tại. [Lịch phát](https://www.scdigital.co.jp/news/20240515/2564/) · [Video chính thức](https://www.youtube.com/watch?v=yV3TXO06ZyQ) |
| 宇宙船サジタリウス | Video chính thức gộp tập 1–3, công bố hết hạn 19/01/2027 18:00 giờ Nhật. Cần tìm bản một tập. [Nhà phát hành](https://www.nippon-animation.co.jp/news/information/20066/) · [Video chính thức](https://www.youtube.com/watch?v=3rA2G1pTOpI) |
| ちびまる子ちゃん | Trang chính thức ghi nhận bản mùa 1 tập 1 từng phát giới hạn. Chưa xác định bản còn hiệu lực. [Trang tác phẩm](https://www.chibimaru.tv/news/entry/2018/005670.html) |
| 未来少年コナン | Nippon Animation công bố lịch phát lại trên kênh chính thức. Chưa xác định tập lẻ khả dụng. [Nhà phát hành](https://www.nippon-animation.co.jp/news/information/19794/) |
| 名探偵コナン | Mùa 1 tập 1 được ghi rõ trên kênh chính thức. Cần kiểm tra nhúng, tiếng Nhật gốc và Việt Nam. [Video chính thức](https://www.youtube.com/watch?v=RtJCQk-dSnQ) |
| 秘密結社 鷹の爪 | DLE xác nhận kênh và nhiều bản chuyển thể. Cần đối chiếu đúng series và tập đầy đủ. [DLE](https://dle.jp/jp/brands/takanotsume.html) |
| ちいかわ | Video tập 1 từ kênh phát hành. Cần kiểm tra nhúng, tiếng Nhật gốc và Việt Nam. [Video chính thức](https://www.youtube.com/watch?v=pbQQAwSQUX4) |

## Not verified

Toàn bộ 8 candidate B và 18 candidate C giữ ở staging, cùng 9 series A chưa đủ bằng chứng phát trên cnweb. Xem từng slug, tên và nguồn trong [manifest](../../apps/api/prisma/anime-catalog.json).

GundamInfo, Anime! on TMS, Ani-One Asia và It's Anime có tài liệu từ đơn vị vận hành. Toei và Muse Asia là đầu mối nghiên cứu tiếp. Với mỗi tập, cần đối chiếu phạm vi cấp phép và audio tiếng Nhật gốc. [Gundam](https://en.gundam-official.com/feature/gwoy/) · [TMS](https://www.tms-e.co.jp/global/sitemap.html) · [Medialink](https://www.medialink.com.hk/en/Anione.aspx) · [REMOW](https://www.remow.com/en/service/)

## Blocked

Môi trường rà soát thiếu khóa YouTube Data API, kết quả IFrame từ Việt Nam và phụ đề Nhật–Việt đã có hồ sơ quyền. Vì vậy seed chỉ tạo series nháp. Báo cáo trên không suy luận trạng thái nhúng hoặc quyền dịch từ một URL công khai.

### Kết quả kiểm thử

- `pnpm lint` và `pnpm test` thoát thành công. Workspace hiện chưa đăng ký script con mang đúng hai tên này.
- `pnpm build` thành công cho NestJS và Next.js.
- `prisma validate`, `migrate deploy` và so sánh schema trên PostgreSQL 18 thử nghiệm thành công. Prisma báo không có sai lệch.
- Import lần đầu tạo 35 series. Lần hai tạo 0 và bỏ qua 35, với 35 mục cần kiểm tra.
- 12 kiểm thử qua Node test runner đạt, gồm smoke API/worker trên PostgreSQL và Redis, catalog/learning, xác minh anime, SRS và study API.

### Rủi ro và giới hạn

- Quyền nhúng video và quyền tái sử dụng hoặc dịch lời thoại cần bằng chứng riêng. `apps/transcript` hỗ trợ ASR trên nguồn đầu vào được phép, nhưng dự án anime không gọi luồng tải URL của dịch vụ này. Với media được cấp phép, có thể tạo ASR ngoài luồng nhập rồi duyệt đầu ra trong CMS và ghi đủ nguồn. [Điều khoản API YouTube](https://developers.google.com/youtube/terms/api-services-terms-of-service)
- Giấy phép có thể thay đổi hoặc bị thu hồi. Người vận hành có thể gỡ xuất bản qua CMS. Việc ghi hồ sơ quyền là xác nhận của biên tập viên. URL chứng cứ cần được giữ truy cập nội bộ nếu chứa hồ sơ cấp phép.
- Data API và IFrame có thể phản ánh khác nhau do cập nhật vùng, giới hạn thiết bị, tuổi hoặc việc nhà phát hành rút video giữa hai lần kiểm tra. Hạn xác minh giới hạn thời gian tập có thể tiếp tục xuất hiện khi việc tái kiểm tra thất bại. [YouTube videos API](https://developers.google.com/youtube/data/reference/rest/v3/videos) · [Hỗ trợ nhúng YouTube](https://support.google.com/youtube/answer/171780)
- Kho hiện tại tìm theo chuỗi con, chưa chuyển tự tự động và chưa gộp các cách viết Romaji. Mô hình nhập một video cho một tập không hỗ trợ tách bản gộp bằng mốc thời gian.
