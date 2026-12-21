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

操作：點一下畫面開始 → 滑鼠轉視角、WASD 移動（Shift 加速）、Esc 放開滑鼠、`~` 開關效能面板（FPS、draw calls、三角面數、貼圖大小）。從電梯口出發，沿地上發光的星軌走到協作坊。

## 場景設定檔

- `src/config/scene.json`：主場地、執行時隱藏的模型節點（不改 .glb）、天文館風燈光參數、要改成夜空的天花板。
- `src/data/decor.json`：協作坊以外的裝置藝術內容（星座圖形、名稱、走廊行星吊飾顏色、歡迎牌文字）。
- `src/config/layout.json`、`src/config/decor-layout.json`：由腳本自動產生，換模型或改隱藏清單後要重跑：

```bash
npm run dev            # 另開終端機
npm run plan-layout    # 在瀏覽器裡對樓層做向下/向上 raycast 取樣 → layout.json
npm run plan-decor     # 依取樣算出星軌路徑、星座、吊飾位置 → decor-layout.json
npm run shoot-app      # 從固定機位截圖到 screenshots/decor/
```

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
