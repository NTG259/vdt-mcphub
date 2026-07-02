# Tiêu chí viết docs nghiệp vụ và phân tích thiết kế

Tài liệu nghiệp vụ/phân tích thiết kế nên giúp người đọc hiểu hệ thống làm gì, vì sao cần làm, ai sử dụng, dữ liệu đi qua đâu, và các quy tắc/ràng buộc quan trọng là gì.

Không đi sâu vào code, class, function, API handler hay chi tiết implement. Phần đó nên để trong tài liệu kỹ thuật riêng.

## 1. Mục tiêu nghiệp vụ

- Tính năng/hệ thống giải quyết vấn đề gì.
- Người dùng hoặc vai trò nào cần tính năng này.
- Kết quả mong muốn sau khi sử dụng.
- Giá trị nghiệp vụ mang lại.
- Phạm vi có làm và không làm.

## 2. Bối cảnh và vấn đề hiện tại

- Hiện trạng trước khi có tính năng.
- Pain point, hạn chế hoặc rủi ro hiện tại.
- Lý do cần thay đổi.
- Các giả định quan trọng.
- Các ràng buộc về vận hành, dữ liệu, bảo mật hoặc quy trình.

## 3. Actor và use case

- Các actor tham gia: admin, user, operator, agent, hệ thống ngoài.
- Mỗi actor được phép làm gì.
- Use case chính.
- Use case phụ.
- Luồng thành công và luồng lỗi.

## 4. Luồng nghiệp vụ

- Mô tả từng bước từ lúc bắt đầu đến khi hoàn tất.
- Điều kiện trước khi thực hiện.
- Điều kiện sau khi hoàn tất.
- Các nhánh quyết định quan trọng.
- Cách xử lý khi thiếu quyền, thiếu dữ liệu, dữ liệu không hợp lệ, timeout hoặc dependency lỗi.

## 5. Mô hình dữ liệu mức khái niệm

- Các thực thể chính.
- Ý nghĩa của từng thực thể.
- Quan hệ giữa các thực thể.
- Trạng thái và vòng đời của thực thể.
- Các trường dữ liệu quan trọng ở mức nghiệp vụ.

Không cần mô tả schema SQL chi tiết trong tài liệu nghiệp vụ, nhưng nên có bảng entity hoặc ERD mức khái quát để người đọc nắm được cấu trúc.

## 6. Quy tắc nghiệp vụ

- Điều kiện hợp lệ và không hợp lệ.
- Quy tắc phân quyền.
- Quy tắc tính toán, phân loại, đánh giá.
- Quy tắc xử lý ngoại lệ.
- Các invariant không được vi phạm.
- Các hành động cần xác nhận trước khi thực hiện.

## 7. Thiết kế trải nghiệm người dùng

- Người dùng thấy gì.
- Người dùng nhập gì.
- Hệ thống phản hồi như thế nào.
- Các trạng thái UI chính: loading, empty, error, success.
- Nội dung thông báo quan trọng.
- Các hành vi cần rõ ràng để tránh hiểu nhầm.

## 8. Tích hợp và phụ thuộc

- Hệ thống phụ thuộc vào resource, tool, service hoặc hệ thống nào.
- Dữ liệu được lấy từ đâu.
- Hệ thống nào gọi vào hoặc được gọi ra.
- Điều gì xảy ra khi dependency lỗi.
- Các giới hạn của tích hợp.

## 9. Bảo mật và quyền hạn

- Ai được xem, tạo, sửa, xóa hoặc chạy thao tác.
- Dữ liệu nào là dữ liệu nhạy cảm.
- Có cần audit log không.
- Có cần masking/redaction không.
- Các thao tác nguy hiểm nào bắt buộc phải có xác nhận.

## 10. Tiêu chí chấp nhận

- Điều kiện để xem tính năng là hoàn thành.
- Các case bắt buộc phải pass.
- Output mong đợi.
- Các lỗi bắt buộc phải được xử lý rõ ràng.
- Giới hạn/phạm vi nào được chấp nhận.

## Mẫu tài liệu để sử dụng

```md
# Tên tính năng

## 1. Mục tiêu

Tính năng này giúp ai, giải quyết vấn đề gì, kết quả mong muốn là gì.

## 2. Phạm vi

### Có làm

- ...

### Không làm

- ...

## 3. Actor

- Admin:
- User:
- Operator:
- Agent:
- External system:

## 4. Luồng nghiệp vụ

### Luồng chính

1. ...
2. ...
3. ...

### Luồng lỗi/ngoại lệ

- Khi ...
- Hệ thống ...

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| ... | ... | ... | ... |

## 6. Quy tắc nghiệp vụ

- ...
- ...

## 7. Quyền hạn và bảo mật

- ...
- ...

## 8. Tích hợp/phụ thuộc

- ...
- ...

## 9. Tiêu chí chấp nhận

- ...
- ...
```

## Nguyên tắc chung

Tài liệu phân tích thiết kế nên trả lời được:

- Người dùng cần gì?
- Hệ thống xử lý ra sao?
- Dữ liệu và trạng thái thay đổi như thế nào?
- Quy tắc nào bắt buộc phải đúng?
- Điều gì xảy ra khi lỗi?

Nếu nội dung bắt đầu đi vào tên hàm, class, file code hoặc implementation chi tiết, nên tách sang tài liệu kỹ thuật riêng.
