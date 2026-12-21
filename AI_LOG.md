# AI_LOG

本檔案記錄每階段 AI 協作過程：做了什麼、用了什麼套件、哪些是 AI 自行確認的決定、哪些需要人工檢查或修改。

## Stage 0：模型分析

**做了什麼**
- 建立 `.gitignore`（`*.glb`、`node_modules/`、`dist/`），確保模型不進版控。
- 建立 Vite + three.js 專案骨架（`package.json`、`vite.config.js`、`index.html`）。
- 寫 `scripts/analyze-model.mjs`：用 `@gltf-transform/core`（Node 端，無需 WebGL）讀取 `local-assets/tschool.glb`，列出所有節點名稱、是否含 mesh、三角面數、每個 mesh 的 world-space bounding box，輸出到 `screenshots/stage0/node-report.json`。
- 寫 `src/stage0-main.js`：three.js 檢視器，讀取同一份 GLB，依名稱前綴（小舞台、自主教室、走廊、協坊、公民素養坊、茶水間）將節點分組為「教室／區域」，計算每區 bounding box 並標號 A–F；支援整層俯視（正交相機）與各區近景（透視相機）兩種模式，由 URL 參數 `?view=top` / `?view=room&room=<name>` 切換。
- 寫 `scripts/shoot-classrooms.mjs`：用 Playwright 對本機 Vite dev server 自動截圖，輸出到 `screenshots/stage0/`。

**套件**
- `three`（執行期：GLTFLoader + DRACOLoader + meshopt decoder）
- `@gltf-transform/core`、`@gltf-transform/extensions`、`meshoptimizer`（僅 Node 分析腳本用，不進執行期 bundle）
- `playwright`（僅截圖腳本用）
- `vite`

**我（AI）自行確認的決定**
- 模型用 **EXT_meshopt_compression** 壓縮，不是任務原先假設的 Draco；載入器同時註冊 DRACOLoader（保留相容性）與 MeshoptDecoder（實際需要的解碼器）。
- GLTFLoader 會把節點名稱中的 `/` 清掉（three.js `PropertyBinding.sanitizeNodeName`，因為 `/` 是動畫路徑的保留字元），例如 `"小舞台/floor"` 在執行期變成 `"小舞台floor"`。因此教室分組改用「已知名稱前綴」比對，而非切 `/`。
- 教室近景相機原本想放在室內視角高度，但部分區域是非凸（L 形）多邊形，bbox 中心點可能落在建築物外或牆體內，直接擺相機會穿牆。改用「向下 raycast 網格採樣」找出真正落在地板上的點，取這些點的重心當作相機位置，並朝採樣點中離重心最遠的一點看去，確保每張近景截圖都是真的站在室內拍的。
- 單位換算：抽樣多個門片 mesh（`stdoors_wood`、`croom_door`、`gmRoomDoor_leaf`、`stelev_door` 等）高度，全部落在 2.0–2.2 單位之間，與真實門高 ~2m 相符，判定 **1 模型單位 = 1 公尺**，不需縮放。

**需要你檢查或決定的地方（🛑 Stage 0 停止點）**
- 這層樓**不是**傳統「一排排課桌椅」的教室格局，而是 6 個已命名的開放式學習區域（自主學習／協作式空間），詳見下方摘要。原任務設定「用大量重複桌椅 mesh 找候選教室」的假設在這個模型上不成立，已改用模型既有的區域命名分組。
- 請從 A–F 選擇要作為「天文館主場地」的教室/區域（可複選，例如用協坊當主展場、用公民素養坊當備用）。

**使用者決定**：主場地選 **E 協坊（協作坊）**。

**Stage 0 補充：亮度修正（使用者要求「GLB 亮度調成正常」）**
- 原因：GLB 內建 74 盞 `KHR_lights_punctual` 點光源（物理單位、candela），且多數材質底色是純白；檢視器又另外加了環境光＋兩盞平行光，曝光疊加過度。
- 處理：移除自加光源，只留 0.12 的微弱環境補光；ACES tone mapping、曝光 0.25。俯視圖因為離所有光源太遠，另外加平面補光（只是平面圖，不求寫實）。

## Stage 1：移除桌椅

**做了什麼**
- 找出協坊內的家具：房間名稱前綴（`協坊/…`）只涵蓋地板、牆、窗、天花板等外殼；家具節點沒有房名前綴，是以 `copen_*`（圓桌＋滑輪椅，多張椅子合併在同一組 mesh）與 `xf*`（協坊用品）命名。用 bounding box 重疊篩出候選，再依名稱分類。
- 截圖用紅色／分色標出移除候選，經使用者確認後寫入 `src/config/scene.json` 的 `hiddenNodes`，執行時以 `src/scene/hiddenNodes.js` 隱藏（比對前先套用與 three.js 相同的名稱清理規則），**不改 .glb**。
- `scripts/shoot-stage1.mjs` 產生移除前後同機位截圖，`scripts/compose-compare.mjs` 組成對照圖 `screenshots/stage1/compare.png`。
- 分析檢視器改名為 `stage0.html`，`index.html` 留給正式 app。

**使用者確認的決定**
- 移除：圓桌＋辦公椅（`copen_*` 7 個節點）、窗下長櫃（`xfFurnCab_*`）、空氣清淨機（`xfFurnPur_*`），以及同類可移動雜物：落地立架（`xfFurnEsc_*`）、地上小箱（`xfFurnCase_*`）、手提喇叭（`xfFurnSpk_*`）。共 28 個節點。
- 保留：講台（`xfFurnLect_*`）、黑板／白板、窗戶、投影機與布幕、柱子、天花板空調／風扇、告示牌、牆上照片、講台旁地面線槽（`xfFurnConduit`）。

**需要你檢查的地方**
- `xfFurnEsc_*`（細長落地立架）與 `xfFurnCase_*`（小箱）是我依外觀判斷為雜物一併移除，若其實是滅火器等需保留的設備，請告訴我。
- 拿掉窗下長櫃後，後方牆面完整、沒有破洞（見對照圖 east）。
- 講台與黑板在協坊**西側**牆面，Stage 2 的五排攤位會從西（講台）往東排。
