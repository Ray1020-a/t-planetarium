# 素材來源與授權

## 天體貼圖
`public/textures/planets/` 內的檔案由 `scripts/build-textures.mjs` 從原圖縮放、轉成 WebP（2k／4k／8k）。原圖放在 `local-assets/textures/`，不進 GitHub。

| 天體 | 來源 | 授權 | 修改 |
|---|---|---|---|
| 太陽、水星、金星大氣、木星、土星、土星環、天王星 | [Solar System Scope](https://www.solarsystemscope.com/textures/)（INOVE） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | 縮放、轉檔 |
| 地球（日面、夜間燈光、雲） | Solar System Scope | CC BY 4.0 | 雲層合成到日面 |
| 火星 | Solar System Scope | CC BY 4.0 | 降低飽和度 |
| 海王星 | Solar System Scope | CC BY 4.0 | 重新調色為真實的淡藍綠色（依[牛津大學 2024 年研究](https://www.ox.ac.uk/news/2024-01-05-new-images-reveal-what-neptune-and-uranus-really-look-0)） |
| 銀河星空、天花板星空 | Solar System Scope | CC BY 4.0 | 天花板版裁切並調亮 |
| 月球（顏色與地形高低） | [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720)（LRO 的 LROC、LOLA） | NASA 公開資料 | 由高度圖算出凹凸，起伏放大 2.5 倍 |
| 冥王星 | [NASA/JHUAPL/SwRI，PIA11707](https://science.nasa.gov/photojournal/pluto-color-map/) | NASA 公開資料 | 新視野號沒拍到的南方以單一色調補滿，不是真實地貌 |
| 穀神星 | [NASA/JPL-Caltech/UCLA/MPS/DLR/IDA，PIA20354](https://science.nasa.gov/photojournal/colorized-map-of-ceres-mercator-projection/) | NASA 公開資料 | 只取明暗，不用原圖的假色 |

## 亮星位置
`src/data/bright-stars.json`：Yale Bright Star Catalogue 第 5 版（Hoffleit & Warren），取 6 等以上 5,080 顆並換算成銀道座標。JSON 來源：[brettonw/YaleBrightStarCatalog](https://github.com/brettonw/YaleBrightStarCatalog)（MIT License）。

## 字型
`public/fonts/NotoSansTC-planetarium.woff2`：

- 字型：Noto Sans TC（思源黑體繁中），Google / Adobe
- 來源：https://github.com/google/fonts/tree/main/ofl/notosanstc
- 授權：SIL Open Font License 1.1，全文見 `public/fonts/OFL.txt`
- 修改：只保留本專案用到的字元（`scripts/build-font.mjs` 子集化），檔案改名以示為修改版

`public/fonts/NotoSerifTC-planetarium.woff2`：Noto Serif TC（思源宋體繁中），Google / Adobe，SIL Open Font License 1.1，全文見 `public/fonts/OFL-serif.txt`；同樣只保留用到的字元。

## 引文
`src/data/culture.json`。古籍原文屬公有領域；註明「命名故事」「發現故事」的句子是本專題自己寫的，不是引文。航海家金唱片刻字為本專題中譯（[NASA](https://jpl.nasa.gov/blog/2015/10/voyager-golden-record-inscription-1977)）。

## 天體數據
見 `src/data/bodies.json` 各筆 `source`（NASA NSSDC Planetary Fact Sheet 等）。

## 背景音樂
- 預設：`src/audio/ambient.js` 即時產生的環境音，為本專題原創。
- 使用者可在自己的電腦放入音檔（`local-assets/bgm/`）。音檔**不包含在本專案中**，也不會上傳。使用 C418 專輯時的標示：
  - Minecraft – Volume Alpha，C418，℗ 2011 C418，版權屬原權利人
  - 本專題為學校作業、非商業使用，與 C418、Mojang、Microsoft 無關，也未取得其背書
  - 以上是來源標示，不代表已取得授權

## 其他
星座、星系、星軌、展示台等裝飾皆為程式產生，無外部素材。太陽以外的恆星表面、彗核與小行星形狀、星系都是程式畫的示意圖，不是真實影像。操作音效由程式即時合成。
