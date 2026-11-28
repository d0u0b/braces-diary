# 矯正日記

記錄牙齒矯正的回診、繳費、預約和每週狀況的 PWA。可以加到手機主畫面，離線也能打開。

**資料只存在你自己的裝置上**（瀏覽器的 IndexedDB），網站本身不帶任何資料，也不會上傳到任何地方。

## 功能

- **回診紀錄**：日期、這次做了什麼、繳費明細。同一天可以拆成好幾項，例如牙套療程 5,000 加骨釘 8,000
- **費用類別**：牙套療程、額外處置（手術、骨釘、拔牙）、諮詢檢查。只有牙套療程會算進總價進度
- **牙套總價**：已繳幾成、還剩多少，還有累計花費曲線
- **回診預約**：可以排好幾次預約，首頁顯示最近一次和倒數天數；時間過了可以一鍵記成回診紀錄
- **每週狀況**：酸痛程度、備註、照片（壓縮到約 1280px），累積兩週以上會出現前後對比
- **下次回診要問**：先把要問醫師的問題記下來
- **備份**：匯出／匯入 JSON（可選擇是否包含照片），匯入時會合併資料

## 部署（GitHub Pages）

1. 到 repo 的 **Settings → Pages**
2. Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 Save
3. 等一兩分鐘，網址是 `https://d0u0b.github.io/braces-diary/`

## 安裝到手機

- **iPhone（Safari）**：分享按鈕 → 加入主畫面
- **Android（Chrome）**：右上選單 → 安裝應用程式 / 加到主畫面

裝好後到「設定」分頁按「長期保存」的申請，避免瀏覽器在空間不足時清掉資料。

## 備份

資料只在這台裝置上，換手機或清除瀏覽器資料就會不見，所以要定期到「設定 → 匯出 JSON」備份。超過 30 天沒備份，首頁會提醒。

備份檔格式：

```json
{
  "app": "braces-diary",
  "version": 1,
  "exportedAt": "2026-11-29T00:30:00+08:00",
  "settings": { "bracePrice": 150000, "startDate": "2026-08-13", "questions": "" },
  "visits": [
    { "id": "…", "date": "2026-11-12", "note": "回診", "items": [{ "category": "brace", "amount": 5000 }] }
  ],
  "appointments": [{ "id": "…", "dt": "2026-12-21T15:10", "note": "" }],
  "weekly": [{ "id": "…", "date": "2026-11-29", "pain": 1, "note": "", "photos": ["p…"] }],
  "photos": { "p…": { "type": "image/jpeg", "data": "<base64>" } }
}
```

`category` 是 `brace`（牙套療程）、`extra`（額外處置）、`consult`（諮詢檢查）其中之一。舊格式的 `amount` + `category` 單一欄位，匯入時會自動轉成 `items`。

備份檔已經寫進 `.gitignore`，不會被 commit 進來。

## 開發

純 HTML / CSS / JS，沒有打包工具：

```
index.html
css/app.css
js/app.js           畫面與操作
js/db.js            IndexedDB 存取
sw.js               service worker（離線快取）
manifest.webmanifest
icons/              icon.svg 是原始檔
```

本機測試：

```sh
python3 -m http.server 8000
```

**改版時記得把 `sw.js` 的 `VERSION` 加一**，不然已安裝的手機會一直用舊的快取。`js/app.js` 的 `APP_VERSION` 是顯示在設定頁的版本號，兩個保持一致。
