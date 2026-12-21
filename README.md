# VR 校園天文館

地球科學專題「走進 VR 校園天文館：用沉浸式體驗宇宙的奧妙」。用學校五樓室內模型做網頁天文館，支援電腦與 Meta Quest（WebXR）。

## 安裝

```bash
npm install
npx playwright install chromium   # 僅分析/截圖腳本需要
```

## 放置模型

把學校五樓的 `.glb` 模型放到 `local-assets/tschool.glb`（此資料夾已被 `.gitignore` 排除，不會上傳 GitHub，任何 `.glb` 一律不進版控）。

## 開發（電腦版）

```bash
npm run dev
```

開啟瀏覽器前往 Vite 顯示的網址（預設 http://localhost:5173）。

## 在 Quest 上執行

Quest 需要透過區網 HTTPS 連到本機開發伺服器，詳見 `docs/quest-guide.md`。

## 分析工具（Stage 0）

```bash
npm run analyze   # 讀取 local-assets/tschool.glb，輸出節點/網格/bounding box 報告到 screenshots/stage0/node-report.json
npm run shoot     # 需先 npm run dev 另開一個終端機；用 Playwright 對開發伺服器拍攝整層俯視圖與各教室近景
```

## 建置

```bash
npm run build
npm run preview
```
