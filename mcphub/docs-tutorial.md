# Tieu chi viet docs nghiep vu va phan tich thiet ke

Tai lieu nghiep vu/phan tich thiet ke nen giup nguoi doc hieu he thong lam gi, vi sao can lam, ai su dung, du lieu di qua dau, va cac quy tac/rang buoc quan trong la gi.

Khong di sau vao code, class, function, API handler hay chi tiet implement. Phan do nen de trong tai lieu ky thuat rieng.

## 1. Muc tieu nghiep vu

- Tinh nang/he thong giai quyet van de gi.
- Nguoi dung hoac vai tro nao can tinh nang nay.
- Ket qua mong muon sau khi su dung.
- Gia tri nghiep vu mang lai.
- Pham vi co lam va khong lam.

## 2. Boi canh va van de hien tai

- Hien trang truoc khi co tinh nang.
- Pain point, han che hoac rui ro hien tai.
- Ly do can thay doi.
- Cac gia dinh quan trong.
- Cac rang buoc ve van hanh, du lieu, bao mat hoac quy trinh.

## 3. Actor va use case

- Cac actor tham gia: admin, user, operator, agent, he thong ngoai.
- Moi actor duoc phep lam gi.
- Use case chinh.
- Use case phu.
- Luong thanh cong va luong loi.

## 4. Luong nghiep vu

- Mo ta tung buoc tu luc bat dau den khi hoan tat.
- Dieu kien truoc khi thuc hien.
- Dieu kien sau khi hoan tat.
- Cac nhanh quyet dinh quan trong.
- Cach xu ly khi thieu quyen, thieu du lieu, du lieu khong hop le, timeout hoac dependency loi.

## 5. Mo hinh du lieu muc khai niem

- Cac thuc the chinh.
- Y nghia cua tung thuc the.
- Quan he giua cac thuc the.
- Trang thai va vong doi cua thuc the.
- Cac truong du lieu quan trong o muc nghiep vu.

Khong can mo ta schema SQL chi tiet trong tai lieu nghiep vu, nhung nen co bang entity hoac ERD muc khach quan de nguoi doc nam duoc cau truc.

## 6. Quy tac nghiep vu

- Dieu kien hop le va khong hop le.
- Quy tac phan quyen.
- Quy tac tinh toan, phan loai, danh gia.
- Quy tac xu ly ngoai le.
- Cac invariant khong duoc vi pham.
- Cac hanh dong can xac nhan truoc khi thuc hien.

## 7. Thiet ke trai nghiem nguoi dung

- Nguoi dung thay gi.
- Nguoi dung nhap gi.
- He thong phan hoi nhu the nao.
- Cac trang thai UI chinh: loading, empty, error, success.
- Noi dung thong bao quan trong.
- Cac hanh vi can ro rang de tranh hieu nham.

## 8. Tich hop va phu thuoc

- He thong phu thuoc vao resource, tool, service hoac he thong nao.
- Du lieu duoc lay tu dau.
- He thong nao goi vao hoac duoc goi ra.
- Dieu gi xay ra khi dependency loi.
- Cac gioi han cua tich hop.

## 9. Bao mat va quyen han

- Ai duoc xem, tao, sua, xoa hoac chay thao tac.
- Du lieu nao la du lieu nhay cam.
- Co can audit log khong.
- Co can masking/redaction khong.
- Cac thao tac nguy hiem nao bat buoc phai co xac nhan.

## 10. Tieu chi chap nhan

- Dieu kien de xem tinh nang la hoan thanh.
- Cac case bat buoc phai pass.
- Output mong doi.
- Cac loi bat buoc phai duoc xu ly ro rang.
- Gioi han/pham vi nao duoc chap nhan.

## Mau tai lieu de su dung

```md
# Ten tinh nang

## 1. Muc tieu

Tinh nang nay giup ai, giai quyet van de gi, ket qua mong muon la gi.

## 2. Pham vi

### Co lam

- ...

### Khong lam

- ...

## 3. Actor

- Admin:
- User:
- Operator:
- Agent:
- External system:

## 4. Luong nghiep vu

### Luong chinh

1. ...
2. ...
3. ...

### Luong loi/ngoai le

- Khi ...
- He thong ...

## 5. Thuc the va du lieu

| Thuc the | Y nghia | Trang thai chinh | Quan he |
| --- | --- | --- | --- |
| ... | ... | ... | ... |

## 6. Quy tac nghiep vu

- ...
- ...

## 7. Quyen han va bao mat

- ...
- ...

## 8. Tich hop/phu thuoc

- ...
- ...

## 9. Tieu chi chap nhan

- ...
- ...
```

## Nguyen tac chung

Tai lieu phan tich thiet ke nen tra loi duoc:

- Nguoi dung can gi?
- He thong xu ly ra sao?
- Du lieu va trang thai thay doi nhu the nao?
- Quy tac nao bat buoc phai dung?
- Dieu gi xay ra khi loi?

Neu noi dung bat dau di vao ten ham, class, file code hoac implementation chi tiet, nen tach sang tai lieu ky thuat rieng.
