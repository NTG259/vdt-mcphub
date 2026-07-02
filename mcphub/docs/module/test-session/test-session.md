# Test Session — Kiểm thử tự động cấu hình Group

## 1. Mục tiêu

Test Session giúp Admin xác nhận một Group (tập server + tool đã được cấp quyền cho một nhóm người dùng) thực sự hoạt động đúng như kỳ vọng, trước khi giao Group đó cho người dùng thật, hoặc sau mỗi lần thay đổi server/tool trong Group (test hồi quy).

Thay vì admin tự tay gọi từng tool để kiểm tra, hệ thống cho một agent AI (LLM) đóng vai người dùng thật: nhận một kịch bản kiểm thử (skill), tự suy luận và gọi các tool thật của Group trong một môi trường chạy cô lập, rồi ghi lại toàn bộ nhật ký, câu trả lời cuối cùng và chi tiết từng lần gọi tool. Admin xem lại kết quả để biết Group có "pass" hay không, và vì sao nếu "fail".

Giá trị nghiệp vụ: phát hiện sớm cấu hình Group sai (thiếu tool, sai quyền, server lỗi) trước khi ảnh hưởng người dùng thật; có bằng chứng (log, tool call, kết quả) làm căn cứ tin tưởng khi bàn giao hoặc khi audit lại một Group.

## 2. Phạm vi

### Có làm

- Cho phép Admin khởi tạo một phiên kiểm thử gắn với 1 model kiểm thử, 1 Group, 1 kịch bản (skill), có thể kèm tham số đầu vào cho kịch bản.
- Thực thi kịch bản bằng agent AI trong nền (không chặn thao tác của admin), có thể chạy trong môi trường sandbox cô lập nếu tính năng sandbox được bật.
- Giới hạn agent chỉ được gọi các tool thuộc Group đã chọn.
- Ghi lại theo thời gian thực: nhật ký từng bước, câu trả lời cuối cùng của agent, và danh sách chi tiết mọi lần gọi tool (đầu vào, đầu ra, thành công hay lỗi, thời điểm).
- Tự động phân loại kết quả phiên: passed / failed / error / cancelled.
- Cho phép Admin theo dõi tiến trình gần theo thời gian thực, hủy phiên đang chạy, xem lại lịch sử các phiên đã chạy theo từng model, và xuất một phiên ra file để lưu trữ/chia sẻ.

### Không làm

- Không cho phép sửa cấu hình Group hoặc nội dung kịch bản (skill) ngay tại màn hình kiểm thử — đây là nơi chạy thử, không phải nơi chỉnh sửa.
- Không tự động đánh giá chất lượng nội dung câu trả lời bằng một cơ chế chấm điểm/giám khảo AI khác — tiêu chí pass/fail chỉ dựa trên việc agent có đưa ra câu trả lời cuối và tool có gọi thành công hay không.
- Không hỗ trợ vai trò người dùng thường (non-admin) truy cập hay sử dụng tính năng này dưới bất kỳ hình thức nào.
- Không đảm bảo tự động thử lại (retry) khi môi trường chạy hoặc model bên ngoài tạm thời không sẵn sàng — cần admin chủ động chạy lại.
- Không thay thế cho việc kiểm thử tự động trong pipeline CI/CD của dự án; đây là công cụ kiểm thử nghiệp vụ theo yêu cầu (on-demand) do admin chủ động chạy.

## 3. Actor

- Admin: actor duy nhất được phép sử dụng toàn bộ tính năng — chọn model/Group/skill, khởi chạy phiên kiểm thử, theo dõi, hủy phiên, xem lịch sử, quản lý môi trường sandbox dùng chung.
- User (người dùng thường): không có quyền truy cập bất kỳ chức năng nào của Test Session.
- Agent (LLM kiểm thử): không phải người dùng hệ thống, mà là "diễn viên" tự động do Admin chọn cho mỗi phiên — đóng vai người dùng thật, đọc kịch bản và tự quyết định gọi tool nào của Group để hoàn thành yêu cầu.
- External system: dịch vụ model chạy nền (phục vụ agent kiểu gọi API) và tiến trình agent dòng lệnh riêng biệt (phục vụ agent kiểu tự chủ, tự kết nối vào Group qua các tool được公开) — đây là các hệ thống agent thật sự thực thi kịch bản, không phải người dùng.

## 4. Luồng nghiệp vụ

### Luồng chính

1. Admin mở màn hình kiểm thử, chọn Model kiểm thử (trong danh sách model kiểm thử đã cấu hình sẵn), chọn Group cần kiểm thử, và chọn Skill (kịch bản kiểm thử) muốn chạy; có thể xem trước các tài nguyên tri thức (resource) đính kèm skill.
2. Admin bấm chạy. Hệ thống kiểm tra: model có tồn tại và đang bật, skill có tồn tại — đúng loại "kịch bản kiểm thử" (skill) và đang bật, Group có tồn tại. Thiếu điều kiện nào, hệ thống từ chối tạo phiên ngay lập tức và báo lỗi cho admin.
3. Hệ thống tạo một phiên kiểm thử mới ở trạng thái "đang chờ" (queued), trả kết quả ngay cho admin, đồng thời bắt đầu thực thi phiên ở nền — admin không phải chờ trang phản hồi.
4. Khi tới lượt thực thi, hệ thống nạp lại nội dung kịch bản, thay các tham số đầu vào (nếu skill có tham số), nạp nội dung các tài nguyên tri thức đính kèm skill (chỉ tài nguyên đang bật), và ghép tất cả thành ngữ cảnh đầy đủ cho agent — kèm theo hướng dẫn bắt buộc "chỉ dùng dữ liệu thật lấy được từ tool, không được bịa số liệu hay giả lập kết quả".
5. Phiên chuyển sang trạng thái "đang chạy" (running). Tùy theo loại model đã chọn, hệ thống chọn một trong hai cách vận hành agent tương ứng (agent dòng lệnh tự chủ, hoặc agent gọi qua dịch vụ model cục bộ theo từng lượt hỏi-đáp).
6. Nếu tính năng sandbox đang được bật cho hệ thống, một môi trường chạy cô lập rảnh sẽ được mượn tạm thời từ nguồn tài nguyên sandbox dùng chung và gắn vào phiên kiểm thử này.
7. Agent thực hiện kịch bản: mỗi khi cần thông tin hoặc hành động, agent gọi một tool — hoặc là tool thật thuộc Group đã chọn (agent chỉ được phép nhìn thấy và gọi đúng các tool nằm trong Group này), hoặc là thao tác nội bộ trong môi trường sandbox (chạy lệnh, đọc/ghi file trong khu vực làm việc cô lập) khi sandbox được bật. Mỗi lần gọi tool được ghi lại tức thời vào nhật ký để admin quan sát gần theo thời gian thực.
8. Agent lặp lại việc gọi tool cho tới khi tự đưa ra câu trả lời cuối cùng, hoặc cho tới khi chạm giới hạn số lượt gọi tool tối đa cho phép trong một phiên.
9. Khi agent kết thúc, hệ thống tổng hợp toàn bộ nhật ký, câu trả lời cuối cùng (nếu có), và danh sách chi tiết các lần gọi tool, rồi tự động phân loại kết quả phiên (xem mục 5 — vòng đời trạng thái).
10. Nếu có mượn môi trường sandbox, hệ thống trả môi trường đó lại nguồn tài nguyên dùng chung ngay khi phiên kết thúc (dù thành công hay gặp lỗi), để phiên kiểm thử khác có thể dùng lại.
11. Admin xem kết quả phiên qua ba góc nhìn: nhật ký đầy đủ, câu trả lời cuối cùng kèm số liệu tóm tắt (thời lượng, số dòng log...), và danh sách chi tiết từng lần gọi tool. Admin có thể xuất một phiên ra file để lưu trữ hoặc chia sẻ, và có thể xem lại các phiên đã chạy trước đó theo từng model.

### Luồng lỗi/ngoại lệ

- Khi thiếu quyền admin: mọi yêu cầu liên quan tới Test Session (xem model, tạo/xem/hủy phiên, xem lịch sử) đều bị từ chối ngay ở tầng truy cập.
- Khi thiếu hoặc sai dữ liệu bắt buộc lúc tạo phiên (chưa chọn model/Group/skill, model không tồn tại hoặc đang tắt, skill không tồn tại/không đúng loại kịch bản/đang tắt, Group không tồn tại): hệ thống từ chối tạo phiên ngay và báo lỗi rõ ràng, không tạo bản ghi phiên nào.
- Khi skill bị đổi hoặc bị tắt đúng lúc phiên chuẩn bị chạy (dữ liệu hợp lệ lúc tạo nhưng đã thay đổi trước khi tới lượt thực thi): phiên vẫn được tạo nhưng khi chạy sẽ tự dừng và chuyển sang trạng thái lỗi kèm thông báo rõ nguyên nhân.
- Khi agent không đưa ra được câu trả lời cuối cùng trong giới hạn số lượt gọi tool cho phép: phiên được đánh giá "failed" (không đạt), kèm ghi chú trong nhật ký.
- Khi một hoặc nhiều lần gọi tool trả về lỗi (tool MCP báo lỗi, hoặc lệnh chạy trong sandbox thất bại/hết thời gian): lần gọi đó được đánh dấu lỗi trong chi tiết, và toàn bộ phiên bị đánh giá "failed" dù agent có cố đưa ra câu trả lời cuối.
- Khi có sự cố hệ thống ngoài dự kiến trong lúc chạy (không mượn được môi trường sandbox, dịch vụ/agent bên ngoài không phản hồi hoặc lỗi kết nối...): phiên chuyển sang trạng thái "error" kèm thông điệp lỗi, khác với "failed" (không đạt về mặt kết quả kiểm thử).
- Khi admin chủ động hủy một phiên đang "đang chờ" hoặc "đang chạy": phiên chuyển ngay sang "cancelled", tiến trình thực thi nền được dừng theo, và môi trường sandbox (nếu đã mượn) được trả lại ngay lập tức mà không cần chờ phiên tự kết thúc.
- Một phiên chỉ được thực thi khi đang ở trạng thái "đang chờ"; nếu vì lý do nào đó bị yêu cầu chạy lại khi đã ở trạng thái khác, hệ thống bỏ qua và trả về nguyên trạng phiên hiện tại (không chạy lại, không ghi đè kết quả cũ).

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Test Session (Phiên kiểm thử) | Thực thể trung tâm, đại diện cho một lần kiểm thử: model dùng để chạy, skill và Group được chọn, tham số đầu vào, nhật ký, câu trả lời cuối, danh sách tool đã gọi, thời điểm bắt đầu/kết thúc | queued → running → (passed \| failed \| error); queued/running → cancelled | Thuộc về 1 Group; tham chiếu tới 1 skill (giữ cả tên snapshot lẫn liên kết id); có thể gắn với 1 môi trường sandbox đang mượn |
| Group | Tập server + tool đã được cấp quyền cho một nhóm sử dụng — chính là phạm vi cấu hình đang được xác nhận đúng/sai qua bài test | (quản lý ở module Group) | 1 Group có thể có nhiều phiên kiểm thử; xóa Group thì các phiên kiểm thử thuộc Group đó cũng không còn |
| Skill (kịch bản kiểm thử) | Một builtin-prompt thuộc loại "skill": nội dung kịch bản có thể có tham số, kèm danh sách tài nguyên tri thức tham chiếu | phải đang "bật" mới dùng để chạy test được | 1 skill có thể được dùng lại cho nhiều phiên kiểm thử; tên skill được lưu snapshot vào phiên để lịch sử vẫn đọc được kể cả khi skill bị đổi tên/xóa sau này |
| Tài nguyên tri thức (Resource) đính kèm skill | Nội dung bổ sung (quy tắc, hướng dẫn, dữ liệu tham chiếu...) mà agent cần đọc trước khi thực hiện kịch bản | chỉ tài nguyên đang "bật" mới được nạp vào phiên | Gắn với skill qua danh sách tham chiếu trong nội dung skill |
| Môi trường Sandbox (mượn tạm thời) | Một môi trường chạy cô lập được cấp phát tạm thời cho phiên kiểm thử khi tính năng sandbox được bật, dùng để agent chạy lệnh/đọc-ghi file ngoài phạm vi tool của Group | mượn khi phiên bắt đầu chạy, trả lại khi phiên kết thúc hoặc bị hủy | 1 phiên kiểm thử mượn tối đa 1 môi trường tại một thời điểm; quản lý chi tiết vòng đời thuộc module sandbox-lease |
| Chi tiết lần gọi tool (Tool Call Record) | Không phải bảng riêng — là danh sách các lần agent gọi tool trong một phiên, mỗi phần tử gồm: tên tool, dữ liệu đầu vào, dữ liệu đầu ra, có lỗi hay không, thời điểm bắt đầu/kết thúc | mỗi lần gọi độc lập ok/lỗi | Nằm trong một phiên kiểm thử duy nhất, dùng để tổng hợp kết quả pass/fail |

## 6. Quy tắc nghiệp vụ

- Chỉ những kịch bản thuộc đúng loại "skill" và đang ở trạng thái bật mới có thể dùng để chạy kiểm thử; các loại nội dung dựng sẵn khác không dùng cho mục đích này.
- Trong suốt phiên kiểm thử, agent chỉ được phép nhìn thấy và gọi các tool thuộc đúng Group đã chọn khi tạo phiên — đảm bảo bài test phản ánh đúng phạm vi cấp quyền thật sự của Group, không kiểm thử "lố" ra ngoài phạm vi.
- Agent luôn được nhắc bắt buộc không được bịa đặt, giả lập hay suy diễn dữ liệu/kết quả tool — chỉ được dùng thông tin lấy được từ các lần gọi tool thành công, tài nguyên tri thức được cung cấp và tham số đầu vào; nếu một tool bắt buộc bị lỗi hoặc thiếu bằng chứng, agent phải báo không thể hoàn thành thay vì tự dựng kết quả — nhằm tránh kết quả kiểm thử "pass giả" (false positive).
- Một phiên chỉ được coi là "passed" khi agent đưa ra được câu trả lời cuối cùng và không có bất kỳ lần gọi tool nào bị lỗi trong suốt phiên. Chỉ cần một lần gọi tool lỗi, toàn bộ phiên bị đánh "failed" cho dù agent vẫn cố đưa ra câu trả lời.
- Số lượt gọi tool trong một phiên bị giới hạn ở một mức tối đa để tránh agent lặp vô hạn hoặc phiên chạy quá lâu; vượt giới hạn mà chưa có câu trả lời cuối thì phiên bị coi là không đạt.
- Một phiên chỉ được thực thi đúng một lần, và chỉ khi đang ở trạng thái "đang chờ"; không có cơ chế chạy lại một phiên đã có kết quả — muốn kiểm thử lại phải tạo phiên mới.
- Hủy phiên là hành động không thể hoàn tác: phiên đã chuyển "cancelled" không tự tiếp tục chạy hay khôi phục lại được.
- Khi skill dùng để tạo phiên bị xóa sau đó, lịch sử phiên vẫn giữ được tên skill tại thời điểm tạo để tra cứu, dù liên kết trực tiếp tới skill có thể không còn.
- Khi Group dùng để tạo phiên bị xóa, toàn bộ lịch sử các phiên kiểm thử thuộc Group đó cũng bị xóa theo — hệ thống không giữ lại các phiên kiểm thử "mồ côi" tham chiếu tới một Group không còn tồn tại.

## 7. Quyền hạn và bảo mật

- Toàn bộ chức năng của Test Session — xem danh sách model kiểm thử, tạo phiên, xem chi tiết một phiên, xem danh sách/lịch sử các phiên, hủy phiên — chỉ dành cho Admin. Không có vai trò người dùng thường nào truy cập được, dù trực tiếp hay gián tiếp.
- Nhật ký và câu trả lời của một phiên có thể chứa dữ liệu thực từ các tool đã gọi (kết quả thật của hệ thống được kiểm thử), nên được coi là dữ liệu chỉ dành cho admin xem, không công khai cho người dùng khác.
- Các tài nguyên tri thức đính kèm skill được đánh dấu "nhạy cảm" sẽ được che (redact) nội dung khi hiển thị chi tiết cho tới khi admin chủ động xem.
- Model kiểm thử đang ở trạng thái tắt vẫn hiển thị được trong danh sách cho admin biết là có tồn tại, nhưng bị chặn không cho dùng để tạo phiên kiểm thử mới.
- Theo hành vi hiện tại, thao tác khởi chạy kiểm thử và thao tác hủy phiên đều thực hiện ngay khi admin bấm, không yêu cầu xác nhận bổ sung — cần lưu ý khi kiểm thử các Group có tool có khả năng gây tác động thật (ví dụ tool có thể thay đổi dữ liệu hệ thống).

## 8. Tích hợp/phụ thuộc

- Phụ thuộc vào sandbox-lease: khi tính năng sandbox được bật, mỗi phiên kiểm thử mượn một môi trường chạy cô lập từ nguồn tài nguyên sandbox dùng chung để agent thực hiện các thao tác ngoài phạm vi tool (chạy lệnh, đọc/ghi file cô lập), và trả lại môi trường đó ngay khi phiên kết thúc hoặc bị hủy. Nếu không mượn được môi trường sandbox, phiên kiểm thử báo lỗi và dừng.
- Phụ thuộc vào builtin-prompt (loại skill): cung cấp nội dung kịch bản kiểm thử (có thể có tham số) và danh sách tài nguyên tri thức đính kèm cho agent đọc trước khi thực hiện. Skill phải tồn tại, đúng loại, đang bật thì phiên mới chạy được.
- Phụ thuộc vào Group: xác định chính xác tập server/tool mà agent được phép gọi trong phiên — đây là phạm vi cấu hình mà bài kiểm thử đang xác nhận có hoạt động đúng hay không.
- Phụ thuộc vào một model LLM bên ngoài: tùy model được chọn, hệ thống hoặc khởi chạy một tiến trình agent dòng lệnh riêng biệt (tự kết nối vào các tool của Group), hoặc gọi tới một dịch vụ model đang chạy sẵn theo từng lượt hỏi-đáp. Nếu dịch vụ/tiến trình model đó không khởi động được, không phản hồi, hoặc trả lỗi, phiên kiểm thử kết thúc với trạng thái lỗi kèm thông điệp mô tả nguyên nhân.
- Giới hạn tích hợp: tính năng phụ thuộc vào các tài nguyên bên ngoài đang sẵn sàng tại thời điểm chạy (dịch vụ model, môi trường sandbox có sẵn để mượn); hệ thống không tự động thử lại khi các phụ thuộc này tạm thời không khả dụng — admin cần chủ động tạo lại phiên kiểm thử.

## 9. Tiêu chí chấp nhận

- Admin chọn được model kiểm thử, Group và skill hợp lệ, khởi chạy được một phiên kiểm thử mới, và thấy trạng thái phiên chuyển từ "đang chờ" sang "đang chạy" gần theo thời gian thực mà không phải tải lại trang.
- Khi phiên hoàn tất, admin xem được đầy đủ: trạng thái cuối cùng phản ánh đúng kết quả thực tế (passed khi mọi tool gọi thành công và có câu trả lời cuối; failed khi có tool lỗi hoặc không có câu trả lời cuối trong giới hạn cho phép; error khi có sự cố hệ thống ngoài kịch bản kiểm thử), toàn bộ nhật ký theo trình tự thời gian, câu trả lời cuối cùng (nếu có), và danh sách đầy đủ các lần gọi tool kèm dữ liệu đầu vào/đầu ra.
- Admin hủy được một phiên đang "đang chờ" hoặc "đang chạy" bất kỳ lúc nào, thấy trạng thái cập nhật ngay thành "cancelled", và môi trường sandbox (nếu có mượn) được thu hồi ngay không cần chờ.
- Mọi lỗi đầu vào khi tạo phiên (model/skill/Group không hợp lệ hoặc không tồn tại, skill sai loại hoặc đang tắt) phải được báo ngay tại bước tạo phiên, không để lọt tới lúc phiên đã chạy mới phát hiện — trừ trường hợp dữ liệu bị thay đổi đúng lúc giữa thời điểm tạo và thời điểm tới lượt thực thi, khi đó phiên phải kết thúc rõ ràng ở trạng thái lỗi kèm nguyên nhân.
- Lịch sử các phiên đã chạy được lưu lại và xem lại được theo từng model kiểm thử, kể cả khi skill gốc đã bị đổi tên hoặc xóa (tên skill tại thời điểm tạo vẫn hiển thị đúng nhờ cơ chế lưu snapshot).
- Không có vai trò nào ngoài Admin có thể truy cập bất kỳ chức năng nào của Test Session.
