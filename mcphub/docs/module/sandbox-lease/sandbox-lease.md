# Sandbox Lease

## 1. Mục tiêu

Sandbox Lease là module hạ tầng cung cấp môi trường thực thi cách ly (container) cho module Test Session — nơi kiểm thử tự động các skill bằng cách cho một agent/model chạy lệnh, đọc/ghi file như trong một máy thật.

- Giúp ai: module Test Session (và gián tiếp là Admin vận hành tính năng kiểm thử skill) có sẵn container sạch để chạy mỗi lượt test mà không phải chờ tạo mới container từ đầu.
- Giải quyết vấn đề gì: việc tạo và huỷ một container cô lập cho mỗi lượt test tốn thời gian; Sandbox Lease duy trì sẵn một "hồ chứa" (pool) container đã khởi tạo, luân phiên cấp phát và thu hồi để tái sử dụng.
- Kết quả mong muốn: mỗi lượt test luôn có một container sạch, cô lập, sẵn sàng gần như ngay lập tức; sau khi dùng xong container được đưa về trạng thái sạch để phục vụ lượt test kế tiếp.
- Giá trị nghiệp vụ: rút ngắn thời gian chờ khi chạy test, giảm rủi ro một lượt test ảnh hưởng tới lượt test khác hoặc tới hệ thống thật, cho phép Admin giám sát và xử lý sự cố hạ tầng test khi cần.

## 2. Phạm vi

### Có làm

- Duy trì một pool container đã được khởi tạo sẵn, mỗi container gắn một trạng thái xác định.
- Cấp phát (cho thuê) một container còn trống cho một lượt test khi được yêu cầu, gắn container đó với đúng lượt test đang chạy.
- Cho phép chạy lệnh, ghi file, đọc file bên trong container đã cấp cho đúng lượt test đang giữ container đó.
- Thu hồi container sau khi lượt test kết thúc (thành công, thất bại hoặc bị huỷ), đưa container về trạng thái sạch để tái sử dụng.
- Tự động phát hiện và thu hồi các lượt cấp phát bị quá hạn mà chưa được trả lại (ví dụ lượt test bị treo).
- Cho phép Admin khởi tạo thêm container mới vào pool.
- Cho phép Admin xem tình trạng tổng quan của pool (số lượng theo từng trạng thái) và danh sách chi tiết từng container.
- Cho phép Admin sửa (repair) một container đang ở trạng thái lỗi, hoặc đánh dấu thủ công một container là sẵn sàng.

### Không làm

- Không tự động mở rộng hay thu hẹp quy mô pool theo tải (không có auto-scale số lượng container).
- Không hỗ trợ nhiều nhà cung cấp môi trường cách ly cùng lúc — hiện chỉ có một nhà cung cấp (LXD).
- Không cho phép user thường truy cập hoặc thao tác trực tiếp lên module này.
- Không quyết định lượt test nào cần chạy, dùng model nào, skill nào — đó là trách nhiệm của module Test Session.
- Không cung cấp giao diện khởi tạo container mới trên bảng điều khiển quản trị (chỉ thực hiện được qua thao tác dành cho Admin ở tầng dịch vụ).

## 3. Actor

- Admin: khởi tạo container mới cho pool; xem tình trạng tổng quan của pool và danh sách container kèm trạng thái; sửa (repair) container đang lỗi; đánh dấu thủ công một container lỗi là sẵn sàng sau khi đã tự khắc phục bên ngoài hệ thống.
- Hệ thống (Test Session Service): tự động thuê một container còn trống khi bắt đầu chạy một lượt test có bật cơ chế sandbox; dùng container đó để chạy lệnh/đọc/ghi file trong suốt lượt test; tự động trả lại container khi lượt test kết thúc, bị huỷ hoặc gặp lỗi.
- Tiến trình dọn dẹp nền: định kỳ quét toàn bộ pool để phát hiện và thu hồi các container đang bị giữ (leased) quá thời hạn cho phép mà chưa được trả lại.
- User: không có vai trò tương tác trực tiếp với module này.

## 4. Luồng nghiệp vụ

### Luồng chính — cấp phát và thu hồi container cho một lượt test

1. Test Session Service yêu cầu cấp một container cho một lượt test cụ thể (kèm mã lượt test).
2. Hệ thống tìm một container đang ở trạng thái "sẵn sàng" (ưu tiên container có mặt trong pool lâu nhất), chuyển ngay sang trạng thái "đã cấp phát", gắn với mã lượt test, ghi nhận thời điểm cấp và thời điểm hết hạn cấp phát. Việc tìm và chuyển trạng thái được thực hiện như một thao tác duy nhất để tránh hai lượt test cùng nhận một container khi có nhiều yêu cầu đến gần như đồng thời.
3. Trong suốt lượt test, Test Session Service dùng container đã cấp để chạy lệnh, ghi file và đọc file phục vụ việc thực thi skill.
4. Khi lượt test kết thúc (thành công, thất bại, lỗi hoặc bị huỷ), hệ thống trả lại container: chuyển sang "đang khôi phục", xoá liên kết với lượt test, khôi phục container về đúng trạng thái sạch ban đầu (theo bản sao lưu sạch đã chụp lúc khởi tạo).
5. Nếu khôi phục thành công, container chuyển về "sẵn sàng" và có thể được cấp cho lượt test tiếp theo. Nếu khôi phục thất bại, container chuyển sang "lỗi" kèm thông báo lỗi và không được cấp phát nữa cho tới khi Admin xử lý.

### Luồng phụ — khởi tạo container mới vào pool

1. Admin yêu cầu khởi tạo một container mới, chỉ định tên container.
2. Hệ thống tạo container mới từ một container/bản nền chuẩn đã chuẩn bị sẵn, khởi động container, chụp lại một bản sao lưu sạch ngay trên container mới này (dùng làm điểm khôi phục cho các lần sử dụng sau), rồi thêm container vào pool ở trạng thái "sẵn sàng".

### Luồng phụ — Admin xử lý container gặp lỗi

1. Admin xem danh sách container và nhận biết container nào đang ở trạng thái "lỗi" cùng thông báo lỗi tương ứng.
2. Admin có thể chọn "Repair": hệ thống thử khôi phục lại container về bản sao lưu sạch. Nếu thành công, container quay về "sẵn sàng" và thông báo lỗi được xoá; nếu thất bại, container vẫn ở trạng thái "lỗi" với thông báo lỗi mới.
3. Nếu Admin đã tự khắc phục sự cố bên ngoài hệ thống (can thiệp thủ công vào hạ tầng), Admin có thể chọn "Mark available" để đánh dấu container là sẵn sàng mà không cần hệ thống thao tác lại lên container.

### Luồng lỗi/ngoại lệ

- Khi không còn container nào ở trạng thái "sẵn sàng" tại thời điểm yêu cầu: yêu cầu cấp phát bị từ chối; lượt test tương ứng kết thúc ở trạng thái lỗi (do module Test Session xử lý tiếp).
- Khi Test Session Service cố chạy lệnh/đọc/ghi file trên một lease không còn ở đúng trạng thái "đã cấp phát" (đã hết hạn, đã bị thu hồi, không tồn tại): thao tác bị từ chối.
- Khi ghi hoặc đọc file ngoài khu vực làm việc dành riêng cho test bên trong container: thao tác bị từ chối.
- Khi bước khôi phục container sau khi trả lại thất bại: container chuyển sang trạng thái "lỗi", bị loại khỏi vòng cấp phát cho tới khi Admin can thiệp.
- Khi lượt test bị Admin huỷ giữa chừng: hệ thống chủ động trả container ngay lập tức, không chờ luồng xử lý bình thường của lượt test kết thúc.
- Khi một container bị giữ ở trạng thái "đã cấp phát" quá thời hạn quy định mà không được trả lại (ví dụ lượt test bị treo, tiến trình xử lý gặp sự cố không dọn dẹp được): tiến trình dọn dẹp nền định kỳ phát hiện và tự động đưa container vào luồng thu hồi; nếu quá trình thu hồi lỗi, container được đánh dấu "lỗi".
- Khi hạ tầng container cô lập bên dưới không phản hồi hoặc lệnh thao tác container thất bại (ở bất kỳ bước nào: khởi tạo, cấp phát, khôi phục, sửa lỗi): thao tác tương ứng thất bại và được phản ánh qua lỗi trả về hoặc qua trạng thái "lỗi" của container.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Sandbox Lease | Một container cô lập trong pool, cùng thông tin ai đang giữ nó (nếu có) và lịch sử cấp phát/khôi phục gần nhất | available (sẵn sàng), leased (đã cấp phát), resetting (đang khôi phục), broken (lỗi) | Gắn 0..1 với một Test Session đang giữ container tại một thời điểm |
| Test Session (thực thể của module khác, chỉ tham chiếu) | Lượt kiểm thử đang mượn container để chạy skill | — | Tại một thời điểm, một Test Session giữ tối đa một Sandbox Lease |

Các trường dữ liệu nghiệp vụ quan trọng của Sandbox Lease:

- Định danh container thực tế trong hạ tầng cô lập, và nhà cung cấp môi trường cách ly (hiện chỉ có LXD).
- Trạng thái hiện tại của container (xem vòng đời bên dưới).
- Mã lượt test đang giữ container (chỉ có giá trị khi đang ở trạng thái "đã cấp phát").
- Thời điểm được cấp phát, thời điểm hết hạn cấp phát, thời điểm khôi phục gần nhất.
- Thông báo lỗi gần nhất (chỉ có ý nghĩa khi đang hoặc từng ở trạng thái "lỗi").
- Thời điểm tạo và cập nhật bản ghi.

### Vòng đời trạng thái của Sandbox Lease

Sandbox Lease có 4 trạng thái nghiệp vụ:

- **available (sẵn sàng)**: container sạch, đang chờ trong pool, có thể được cấp phát cho bất kỳ lượt test nào cần đến.
- **leased (đã cấp phát)**: container đang được một lượt test cụ thể giữ và sử dụng để chạy lệnh, đọc/ghi file. Gắn với mã lượt test, thời điểm cấp, thời điểm hết hạn.
- **resetting (đang khôi phục)**: trạng thái trung gian, xuất hiện ngay sau khi container được trả lại — hệ thống đang khôi phục container về bản sao lưu sạch để chuẩn bị cho lần sử dụng tiếp theo.
- **broken (lỗi)**: container gặp sự cố (thường do khôi phục thất bại) và bị loại khỏi vòng cấp phát cho tới khi Admin xử lý.

Các bước chuyển trạng thái:

1. Khởi tạo (Admin provision) → **available**: container mới được tạo từ bản nền chuẩn, đã chụp bản sao lưu sạch, được thêm thẳng vào pool ở trạng thái sẵn sàng.
2. **available** → **leased**: khi hệ thống cấp phát container cho một lượt test đang cần chạy (chỉ chọn trong các container available; việc chọn và chuyển trạng thái diễn ra như một thao tác không thể chia nhỏ, tránh xung đột khi nhiều lượt test yêu cầu cùng lúc).
3. **leased** → **resetting**: khi lượt test trả container lại — do lượt test kết thúc bình thường, thất bại, lỗi hoặc bị huỷ giữa chừng. Thông tin lượt test đang giữ và thời hạn cấp phát bị xoá khỏi bản ghi.
4. **resetting** → **available**: khôi phục về bản sao lưu sạch thành công; ghi nhận thời điểm khôi phục gần nhất, xoá thông báo lỗi (nếu có).
5. **resetting** → **broken**: khôi phục thất bại; ghi nhận thông báo lỗi; container không được đưa lại vào pool cấp phát.
6. **broken** → **available** (qua thao tác Repair của Admin): hệ thống thực hiện lại việc khôi phục bản sao lưu sạch; nếu thành công, container trở về sẵn sàng và thông báo lỗi được xoá; nếu thất bại, container vẫn ở lại "lỗi" với thông báo lỗi cập nhật.
7. **broken** → **available** (qua thao tác Mark available của Admin): đánh dấu thủ công là sẵn sàng mà không thao tác lại lên container — dùng khi Admin đã tự khắc phục sự cố bên ngoài hệ thống.
8. **leased** (quá hạn cấp phát mà chưa được trả) → được tiến trình dọn dẹp nền tự động phát hiện và đưa vào luồng thu hồi tương tự bước 3; nếu bước khôi phục theo sau gặp lỗi, container chuyển thẳng sang **broken**.

Lưu ý: trạng thái "resetting" và "broken" không quay ngược trực tiếp về "leased". Một container đang lỗi luôn phải trở lại "available" (sau khi được sửa hoặc được đánh dấu thủ công) trước khi có thể được cấp phát cho một lượt test khác.

## 6. Quy tắc nghiệp vụ

- Một container chỉ được cấp cho đúng một lượt test tại một thời điểm; việc chọn container sẵn sàng và chuyển sang trạng thái đã cấp phát phải diễn ra như một thao tác nguyên tử để tránh hai lượt test cùng nhận một container khi có nhiều yêu cầu đồng thời.
- Container được ưu tiên cấp phát theo nguyên tắc "vào trước, dùng trước" — container có mặt trong pool lâu nhất được xét cấp phát trước.
- Nếu không còn container ở trạng thái sẵn sàng, yêu cầu cấp phát bị từ chối ngay; hệ thống không tự động tạo mới container tại thời điểm đó.
- Mỗi lần cấp phát có thời hạn xác định; quá thời hạn mà chưa được trả lại, lease bị hệ thống tự động thu hồi.
- Chỉ được thực thi lệnh, đọc file hoặc ghi file trên một container khi lease tương ứng đang ở đúng trạng thái đã cấp phát; nếu không, thao tác bị từ chối.
- Ghi và đọc file chỉ được phép trong khu vực làm việc dành riêng cho test bên trong container, không được truy cập ra ngoài phạm vi này.
- Sau mỗi lần sử dụng, container luôn phải trải qua bước khôi phục về trạng thái sạch trước khi có thể được cấp phát cho lượt test tiếp theo, nhằm tránh dữ liệu hoặc trạng thái của lượt trước ảnh hưởng tới lượt sau.
- Khi bước khôi phục thất bại, container bắt buộc chuyển sang trạng thái lỗi và bị loại khỏi vòng cấp phát cho tới khi được xử lý thủ công.
- Việc bật/tắt cơ chế sandbox cho lượt test là cấu hình chung của toàn hệ thống; khi tắt, lượt test chạy mà không cấp phát và không sử dụng sandbox lease.
- Lượt test chạy bằng agent Goose không đi qua cơ chế sandbox lease của module này.
- Thao tác khởi tạo container mới yêu cầu tên container hợp lệ, không được để trống; tên container là duy nhất trong hệ thống.

## 7. Quyền hạn và bảo mật

- Toàn bộ thao tác quản trị sandbox lease — xem tình trạng pool, xem danh sách container, khởi tạo container mới, sửa container lỗi, đánh dấu container sẵn sàng — chỉ dành cho Admin; không có vai trò user thường nào được cấp quyền truy cập các thao tác này.
- Việc cấp phát và thu hồi container cho từng lượt test do hệ thống (Test Session Service) tự thực hiện nội bộ, không thông qua thao tác thủ công của người dùng.
- Dữ liệu nhạy cảm liên quan đến module: thông báo lỗi của container (có thể chứa chi tiết kỹ thuật/đầu ra từ hạ tầng cô lập bên dưới), tên container thực tế. Cấu hình kết nối tới hạ tầng cô lập (thông tin truy cập hạ tầng) không thuộc dữ liệu nghiệp vụ được lưu trữ cùng lease.
- Việc thực thi lệnh và đọc/ghi file trong container bị giới hạn trong thư mục làm việc dành riêng cho test, nhằm giảm rủi ro truy cập ngoài phạm vi cho phép trong quá trình chạy skill kiểm thử.
- Các thao tác thay đổi trạng thái container (khởi tạo, sửa lỗi, đánh dấu sẵn sàng thủ công) là thao tác vận hành hạ tầng, cần Admin cân nhắc trước khi thực hiện — đặc biệt thao tác "đánh dấu sẵn sàng thủ công" vì hệ thống không tự kiểm tra lại thực trạng container, hoàn toàn dựa vào xác nhận của Admin.
- Không có audit log nghiệp vụ riêng cho các thao tác quản trị sandbox lease ngoài lịch sử trạng thái/thời điểm cập nhật được lưu trên chính bản ghi lease.

## 8. Tích hợp/phụ thuộc

- Sandbox Lease là module hạ tầng phục vụ trực tiếp module Test Session: Test Session Service là bên tiêu thụ chính, tự động thuê container khi bắt đầu chạy một lượt test có bật cơ chế sandbox, và trả lại container khi lượt test kết thúc, bị huỷ hoặc gặp lỗi.
- Trong lúc lượt test đang chạy, các yêu cầu "chạy lệnh", "ghi file", "đọc file" mà agent kiểm thử phát sinh được chuyển tiếp tới đúng container đang được lượt test đó giữ.
- Phụ thuộc vào hạ tầng ảo hoá container bên ngoài (hiện tại là LXD) để thực hiện các thao tác tạo, khởi động, dừng, chụp và khôi phục bản sao lưu container. Nếu hạ tầng này không phản hồi hoặc thao tác thất bại, thao tác nghiệp vụ tương ứng (cấp phát, khôi phục, khởi tạo, sửa lỗi) thất bại, được phản ánh qua lỗi trả về hoặc qua trạng thái lỗi của container.
- Có một tiến trình chạy nền theo chu kỳ để phát hiện và thu hồi các lease bị giữ quá hạn, đảm bảo container không bị "kẹt" vĩnh viễn ở trạng thái đã cấp phát khi lượt test không trả lại đúng cách.
- Bảng điều khiển quản trị của tính năng kiểm thử skill hiển thị tình trạng pool (tổng số container, số lượng theo từng trạng thái) và danh sách container, cho phép Admin làm mới dữ liệu theo thời gian thực và thao tác sửa lỗi/đánh dấu sẵn sàng trực tiếp trên container đang gặp sự cố.
- Giới hạn tích hợp hiện tại: chỉ hỗ trợ một nhà cung cấp môi trường cách ly (LXD); thao tác khởi tạo container mới vào pool chỉ thực hiện được ở tầng dịch vụ dành cho Admin, chưa có trên giao diện quản trị.

## 9. Tiêu chí chấp nhận

- Một lượt test cần môi trường cách ly luôn nhận được container ở trạng thái sẵn sàng nếu pool còn container available; nếu không còn, yêu cầu bị từ chối rõ ràng thay vì bị treo vô thời hạn.
- Container không bao giờ bị cấp phát đồng thời cho hai lượt test khác nhau, kể cả khi có nhiều yêu cầu cấp phát đến gần như cùng lúc.
- Sau khi một lượt test hoàn tất — dù thành công, thất bại hay bị huỷ — container tương ứng được thu hồi và khôi phục để sẵn sàng phục vụ lượt test tiếp theo.
- Container gặp lỗi trong quá trình khôi phục phải được đánh dấu ở trạng thái lỗi và bị loại khỏi vòng cấp phát cho tới khi Admin xử lý xong.
- Admin xem được tổng quan tình trạng pool (số lượng theo từng trạng thái) và danh sách chi tiết từng container tại bất kỳ thời điểm nào.
- Admin khởi tạo được container mới vào pool; container mới phải ở trạng thái sẵn sàng ngay sau khi khởi tạo thành công.
- Admin sửa (repair) được một container lỗi: nếu khôi phục thành công, container quay lại trạng thái sẵn sàng; nếu thất bại, container vẫn ở trạng thái lỗi kèm thông báo lỗi được cập nhật.
- Admin đánh dấu thủ công được một container lỗi là sẵn sàng sau khi đã tự khắc phục sự cố bên ngoài hệ thống.
- Lease đã cấp phát nhưng quá hạn mà không được trả lại đúng cách phải được hệ thống tự động phát hiện và thu hồi mà không cần Admin can thiệp thủ công.
- Mọi thao tác thực thi lệnh, đọc/ghi file trong sandbox chỉ được thực hiện trên container hợp lệ đang được cấp phát cho đúng lượt test, và chỉ trong phạm vi thư mục làm việc dành cho test.
