# 素材來源與授權

## 天體貼圖
`public/textures/solarsystemscope/` 內所有貼圖（太陽、水星、金星大氣、地球、月球、火星、木星、土星、土星環、天王星、海王星、銀河星空）：

- 來源：Solar System Scope — https://www.solarsystemscope.com/textures/
- 授權：CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）
- 作者標示：Textures by Solar System Scope（INOVE），部分基於 NASA 公開資料
- 使用方式：未修改，直接貼於球體；銀河星空貼圖套在協作坊以外的天花板（調暗色調）

## 字型
`public/fonts/NotoSansTC-planetarium.woff2`：

- 字型：Noto Sans TC（思源黑體繁中），Google / Adobe
- 來源：https://github.com/google/fonts/tree/main/ofl/notosanstc
- 授權：SIL Open Font License 1.1，全文見 `public/fonts/OFL.txt`
- 修改：只保留本專案用到的字元（`scripts/build-font.mjs` 子集化），檔案改名以示為修改版

## 天體數據
見 `src/data/bodies.json` 各筆 `source`（NASA NSSDC Planetary Fact Sheet 等）。

## 背景音樂
- 預設：`src/audio/ambient.js` 即時產生的環境音，為本專題原創。
- 使用者可在自己的電腦放入音檔（`local-assets/bgm/`）。音檔**不包含在本專案中**，也不會上傳。使用 C418 專輯時的標示：
  - Minecraft – Volume Alpha，C418，℗ 2011 C418，版權屬原權利人
  - 本專題為學校作業、非商業使用，與 C418、Mojang、Microsoft 無關，也未取得其背書
  - 以上是來源標示，不代表已取得授權

## 其他
星座、星系、星軌、展示台等裝飾皆為程式產生，無外部素材。沒有貼圖的恆星表面與冥王星表面也是程式畫的示意圖，不是真實地圖。
