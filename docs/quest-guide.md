# 在 Meta Quest 上測試（區域網路 HTTPS）

WebXR 只能在 **HTTPS**（或 localhost）下使用，所以 Quest 連到電腦時必須走 HTTPS。
本專案用 `@vitejs/plugin-basic-ssl` 產生自簽憑證，不需要另外裝軟體。

## 1. 電腦端

1. 確認 `local-assets/tschool.glb` 存在（模型不在 GitHub 上，要另外拿）。
2. 在專案資料夾執行：

   ```bash
   npm install          # 第一次才需要
   npm run dev:https
   ```

3. 終端機會列出網址，例如：

   ```
   ➜  Local:   https://localhost:5173/
   ➜  Network: https://192.168.1.23:5173/
   ```

   記下 **Network** 那一行（`192.168.x.x` 或 `10.x.x.x`）。有好幾行時，選和 Quest 同一個 Wi-Fi 網段的那一個。
4. Windows 第一次可能跳出「防火牆」視窗：勾選「私人網路」並允許 Node.js。

> 電腦和 Quest 必須連**同一個 Wi-Fi**。學校網路若隔離裝置（互相連不到），改用手機熱點，讓電腦和 Quest 都連熱點。

## 2. Quest 端：第一次信任自簽憑證

1. 戴上 Quest，打開 **Browser（瀏覽器）**。
2. 在網址列輸入上面的 Network 網址（要打 `https://`，包含 `:5173`）。
3. 會出現「**你的連線不是私人連線**」警告。這是正常的，因為憑證是電腦自己簽的。
4. 點 **進階（Advanced）** → **繼續前往 192.168.x.x（不安全）**。
5. 之後同一台電腦、同一個網址就不會再問（若電腦換了 IP 或重新產生憑證，要再做一次）。

## 3. 進入 VR

1. 頁面載入完成後，在開始畫面輸入受測編號（VR 組 `V01`、`V02`…）。
2. 按畫面下方的 **ENTER VR**。
3. 操作方式：
   - **扳機（食指鍵）**：對著天體、名牌、按鈕按下，就是「點擊」。對著地板按下，就瞬移過去（只用瞬移移動，避免暈眩）。
   - **左手握把（中指鍵）**：開／關左手上的效能面板（FPS、draw calls、三角面、貼圖）。
   - **右手握把（中指鍵）**：開／關背景音樂。
   - 進入 VR 後會先出現使用教學（開始畫面可改選自動導覽或自由參觀）。
   - 開始畫面的「舒適模式」打勾：啟航時不飛行，改成淡出淡入直接傳送。
4. 參觀結束：按 Quest 的 Meta 鍵退出 VR，回到開始畫面。

## 4. 匯出紀錄

紀錄存在「那一台裝置的瀏覽器」裡（localStorage），**不會上傳到任何伺服器**。

- VR 組的紀錄在 **Quest 的瀏覽器**裡：在 Quest 上離開 VR 後，按開始畫面的〔匯出 CSV〕，檔案會存到 Quest 的「下載」資料夾。
  用 USB 線把 Quest 接電腦（Quest 上允許存取檔案），從 `Download` 資料夾複製出來。
- 電腦組的紀錄在電腦的瀏覽器裡，直接按〔匯出 CSV〕。
- 確定匯出後，再按〔清除紀錄〕給下一批受測者用。

CSV 欄位：受測編號、組別、事件、天體、開始時間、結束時間、秒數（時間為 UTC，ISO 格式）。

## 5. 沒有 Quest 時怎麼測 VR

兩種方法擇一：

- **瀏覽器擴充功能**：在 Chrome 安裝 Meta 的「Immersive Web Emulator」（或 Mozilla 的 WebXR API Emulator）擴充功能，
  打開 `http://localhost:5173/`，F12 開發者工具裡會多一個 WebXR 分頁，可以移動頭盔與手把，再按 ENTER VR。
- **內建模擬（不用裝擴充）**：網址加上 `?xremu`，例如 `http://localhost:5173/?xremu`。
  會載入 IWER（Meta 的 WebXR 模擬執行環境）模擬一台 Quest 3，畫面顯示左右眼。
  `npm run shoot-vr` 就是用這個方式自動截 VR 畫面（輸出到 `screenshots/vr/`）。

## 6. 效能目標（Quest 72 fps）

- 按左手握把看效能面板：FPS 應維持在 72 左右。
- 載入時已把校園模型同材質的物件合併（約 668 → 473 個 mesh），減少 draw calls。
- 如果卡頓：先確認 Quest 沒有同時開其他 App；再回報效能面板上的 draw calls 與三角面數字。

## 常見問題

| 狀況 | 處理 |
| --- | --- |
| Quest 打不開網址 | 確認同一個 Wi-Fi；電腦防火牆允許 Node.js；網址要有 `https://` 和 `:5173` |
| 沒有 ENTER VR 按鈕，顯示 VR NOT SUPPORTED | 網址不是 https；或在電腦瀏覽器（正常，電腦沒有 VR） |
| 看不到 ENTER VR 按鈕 | 先在開始畫面輸入受測編號（V01 格式），按鈕才會出現 |
| 一直顯示「載入校園模型中」 | 電腦的 `local-assets/tschool.glb` 不存在或檔名不對 |
| 頭暈 | 開「舒適模式」；鼓勵受測者站著、用瞬移而不是轉頭找東西 |
