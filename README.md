請幫我繼續優化 chnamis405-cyber/poke-radar 專案中的 server.js 與 public/index.html，新增以下 4 項實用功能並提交（Commit）：

1. 寶可夢縮圖顯示（public/index.html）：
- 在每張卡片標題旁顯示對應的寶可夢圖鑑縮圖（使用 https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${p.pokemonId || 149}.png，並加上圖片載入失敗時的隱藏處理 onerror="this.style.display='none'"）。

2. 跨區冷卻時間計算器（public/index.html）：
- 記錄使用者上一次點擊「複製座標」的經緯度與時間，當點擊新的座標時，使用 Haversine 公式計算兩地距離（公里），並依據 Pokémon GO 冷卻規則（0km=0分、1km=1分、10km=7分、100km=30分、1500km以上=120分）在頂部顯示「建議冷卻等待時間」。

3. 100% IV 新座標音效提醒（public/index.html）：
- 在頂部控制列新增一個「🔔 100% 音效提醒」切換開關（預設關閉，需使用者手動點擊開啟以符合瀏覽器音效政策）。當每 30 秒輪詢發現有新的 100% IV 座標出現時，使用 Web Audio API 播放清脆的提示音（不需外部 mp3 檔案）。

4. 後端防休眠端點與記憶體上限保護（server.js）：
- 新增 GET /health 端點回傳 { status: "ok", uptime: process.uptime() }，方便搭配外部監控服務防止 Render 免費方案休眠。
- 限制 globalSpawnMap 最多保留 200 筆資料，超過時自動刪除最舊的項目。
- 
