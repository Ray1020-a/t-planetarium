# VR數實天文館

地球科學專題「走進 VR數實天文館：用沉浸式體驗宇宙的奧妙」。用學校五樓室內模型做網頁天文館，支援電腦與 Meta Quest（WebXR）。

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

開始畫面輸入受測編號（VR 組 `V01`、電腦組 `D01`，不填姓名），可勾「舒適模式」，按〔開始參觀〕。

操作：滑鼠轉視角、WASD 移動（Shift 加速）、對準後點擊互動、Esc 回開始畫面、C 切換舒適模式、`~` 開關效能面板（FPS、draw calls、三角面數、貼圖大小）。從電梯口出發，沿地上發光的星軌走到協作坊。

## 參觀流程

1. **攤位**（協作坊，從講台往後 5 排、22 個天體）：點天體或名牌開介紹卡；〔與地球比大小〕切換真實比例對照。
2. **測距**：牆面 1.5 秒淡到 10%、換成星空，從教室（地球）拉一條光線到目標。〔真實比例〕照籃球比例真的延伸（太遠就標「還要再往前 ○」），〔對數比例〕把 22 個天體放在同一把每格 ×10 的尺上。
3. **啟航**：倒數 3 秒後直線飛行 7 秒（太陽系外分段跳躍），顯示已飛行距離、光要走多久、等效速度；經過航海家 1 號時提示「人類目前最遠只到這裡」。
4. **近看**：天體放大，站在周圍的透明平台上，點圓圈瞬移換角度，點黃色光點看熱點說明；旁邊有同比例地球；恆星與星系顯示「你現在看到的光是 ○ 年前出發的」。〔返航〕飛回攤位。
5. **紀錄**：攤位停留時間、介紹卡/測距/啟航/近看/熱點次數、總參觀時間，只存在本機瀏覽器（localStorage），開始畫面〔匯出 CSV〕。

VR（Quest）：扳機＝點擊或對地板瞬移（只用瞬移移動）；左手握把開關效能面板。

## 場景設定檔

- `src/config/scene.json`：主場地、執行時隱藏的模型節點（不改 .glb）、天文館風燈光參數、要改成夜空的天花板。
- `src/data/bodies.json`：所有天體數據（含來源），兩個比例模型的數字都由它計算。
- `src/config/booth-layout.json`：22 個攤位位置，由 `npm run plan-booths` 依講台位置與 `scene.json → booths` 參數產生。
- `scene.json` 的 `measure`／`voyage`／`explore`：測距淡出程度與線長上限、飛行秒數與分段、近看放大尺寸。
- `src/data/decor.json`：裝置藝術內容。走廊只有天花板、吊掛與地面圖形（星座、星系、比例步道的地面圓盤與吊球），不放立柱；大小比例展示桌在協作坊內（`sizeLineup.place`）。
- `src/config/layout.json`、`src/config/decor-layout.json`：由腳本自動產生，換模型或改隱藏清單後要重跑：

```bash
npm run dev            # 另開終端機
npm run plan-layout    # 在瀏覽器裡對樓層做向下/向上 raycast 取樣 → layout.json
npm run plan-decor     # 依取樣算出星軌路徑、星座、吊飾位置 → decor-layout.json
npm run plan-booths    # 協作坊 22 個攤位的排位 → booth-layout.json
npm run fit-decor      # 用真實模型檢查裝置與攤位穿模、貼合天花板／地板 → decor-fit.json，並複查
npm run shoot-app      # 從固定機位截圖到 screenshots/decor/
npm run build-font     # 新增中文字後重建開源字型子集（需先把 Noto Sans TC 放到 local-assets/fonts/，見 scripts/build-font.mjs）
```

## 在 Quest 上執行

```bash
npm run dev:https      # 區網 HTTPS（自簽憑證），Quest 瀏覽器開 Network 網址
```

第一次要在 Quest 信任自簽憑證，步驟見 `docs/quest-guide.md`。沒有 Quest 時：網址加 `?xremu` 用內建模擬（IWER），或裝 Chrome 的 WebXR 模擬擴充功能。

## 測試

```bash
npm run dev            # 另開終端機
npm run e2e            # 桌機完整流程（攤位→介紹卡→比大小→測距→啟航→近看→返航→CSV），截圖到 screenshots/flow/
npm run shoot-vr       # 模擬 Quest 3 的 VR 截圖到 screenshots/vr/
npm run shoot-explore  # 22 個天體的近看畫面逐一截圖到 screenshots/explore/，並檢查抵達與返航
npm run shoot-cards    # 22 張介紹卡逐一截圖到 screenshots/cards/，檢查有沒有卡進牆或柱子
npm run verify-data    # 不需開伺服器：核對距離換算、攤位順序、比例步道實際距離、星座方向
```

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

## 素材授權

貼圖與字型的來源和授權見 `CREDITS.md`。
