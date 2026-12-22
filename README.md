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

操作：滑鼠轉視角、WASD 移動（Shift 加速）、對準後點擊互動、**Q 回上一步**（關閉說明或介紹卡、結束測距、返航、略過飛行）、Esc 回開始畫面、M 音樂開關、C 切換舒適模式、`~` 開關效能面板（FPS、draw calls、三角面數、貼圖大小）。從電梯口出發，沿地上發光的星軌走到協作坊。

## 教學、自動導覽與音樂

開始畫面可選參觀方式（電腦與 VR 相同）：

- **先看使用教學**（預設）：4 頁，實際轉視角、走動、點星星練習，可隨時跳過；最後選自動導覽或自由參觀。
- **自動導覽**：故事模式，約 4 分鐘。沿比例步道走到協作坊，看月球、木星比大小、測距土星，再飛到土星和仙女座。空白鍵暫停、→ 下一句，也可按面板按鈕；結束後可繼續自由參觀。VR 與舒適模式用淡出淡入移動。內容在 `src/data/tour.js`，數字由 `bodies.json` 計算。
- **直接自由參觀**。

**背景音樂**：把自己合法取得的音檔放到 `local-assets/bgm/bgm.mp3`（或 `bgm-1.mp3`～`bgm-3.mp3` 輪播），重新整理就會播放，並在開始畫面顯示 `src/config/bgm.json` 的版權宣告。音檔不進 GitHub，也不會被 build 複製。沒有音檔時播放程式產生的原創環境音。M 鍵或 VR 右手握把開關音樂，開始畫面可調音量。程式會自動把錄音很小聲的段落調到合適響度（`npm run check-music` 可量測實際輸出）。

> 標示「非商業使用」不等於取得授權。公開展示或上線前，請先確認權利人的使用規定，或改用原創環境音。

## 參觀流程

1. **攤位**（協作坊，從講台往後 5 排、22 個天體）：點天體或名牌開介紹卡；〔與地球比大小〕切換真實比例對照。
2. **測距**：牆面 1.5 秒淡到 10%、換成星空，從教室（地球）拉一條光線到目標。〔真實比例〕照籃球比例真的延伸（太遠就標「還要再往前 ○」），〔對數比例〕把 22 個天體放在同一把每格 ×10 的尺上。
3. **啟航**：倒數 3 秒後直線飛行 7 秒（太陽系外分段跳躍），顯示已飛行距離、光要走多久、等效速度；經過航海家 1 號時提示「人類目前最遠只到這裡」。
4. **近看**：天體放大，站在周圍的透明平台上，點圓圈瞬移換角度，點黃色光點看熱點說明；旁邊有同比例地球；恆星與星系顯示「你現在看到的光是 ○ 年前出發的」。〔返航〕飛回攤位。抵達時浮現天體名稱與一句詩文，〔星與文〕可再讀一次（內容在 `src/data/culture.json`）。
5. **紀錄**：攤位停留時間、介紹卡/測距/啟航/近看/熱點次數、總參觀時間，只存在本機瀏覽器（localStorage），開始畫面〔匯出 CSV〕。

VR（Quest）：扳機＝點擊或對地板瞬移（只用瞬移移動）；B／Y＝回上一步；左手握把開關效能面板；右手握把開關音樂。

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
npm run plan-walk      # 算出身體放得下、走得到的 10 公分格 → walk-map.json，並檢查星軌與攤位都走得到
npm run build-textures # 由 local-assets/textures/ 的原圖重建 2k／4k／8k 貼圖與亮星資料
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
# 測試瀏覽器用顯示卡繪圖（Direct3D 11）；沒有顯示卡時先設定環境變數 SOFTWARE_GL=1
npm run e2e            # 桌機完整流程（攤位→介紹卡→比大小→測距→啟航→近看→返航→CSV），截圖到 screenshots/flow/
npm run live-test      # 用 Edge 以真的滑鼠鍵盤、真實時間操作並量每一步的流暢度（tutorial｜tour｜visit｜far，一次一段）
npm run shoot-vr       # 模擬 Quest 3 的 VR 截圖到 screenshots/vr/
npm run shoot-explore  # 22 個天體的近看畫面逐一截圖到 screenshots/explore/，並檢查抵達與返航
npm run shoot-cards    # 22 張介紹卡逐一截圖到 screenshots/cards/，檢查有沒有卡進牆或柱子
npm run shoot-guide    # 使用教學、自動導覽、暫停／中途結束、開始畫面、音樂（可加部分名稱並行：tour1、tour2…）
npm run shoot-rooms    # 每個房間環拍一圈到 screenshots/rooms/，檢查校園模型有沒有破圖
npm run fix-overlaps   # 換模型後重跑：找出模型中同平面重疊的面 → overlap-levels.json（不改 .glb）
npm run check-music    # 用電腦上的 Edge 播放自備音檔並量測輸出響度
npm run verify-data    # 不需開伺服器：核對距離換算、攤位順序、比例步道實際距離、星座方向
```

網址參數：`?nobloom` 關閉電腦版的發光效果（變慢時程式也會自動關）；`?hooks` 給 live-test 用。`fit-decor` 會改寫設定檔並讓頁面重新載入，不要和其他測試同時跑。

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

## 說明文件

- `docs/天體資料與來源.md`：所有天體的數據、文字與逐條來源與原文（`npm run build-docs` 產生，不要手改；`npm run check-sources` 上網確認原文還在）
- [截圖導覽](docs/截圖導覽.md)：30 張網站畫面
- `docs/設計理念.md`：整體構想、五排攤位、星座與裝置的設計說明

## 素材授權

貼圖與字型的來源和授權見 `CREDITS.md`。
