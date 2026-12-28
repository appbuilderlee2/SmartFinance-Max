## v3.0.7（2026-12-28）

- 信用卡總覽預設列出全部幣別，分幣別統計。按繳款日顯示每期金額、狀態及日期，保留幣別篩選和卡面預覽。

## v3.0.6（2026-12-28）

- 修正信用卡圖片載入失敗顯示破圖：自訂圖片連結失效（例如舊相對路徑）時自動退回按名稱配對嘅內置真實卡面，總覽、詳情、管理同週期頁都適用；自訂圖片正常載入時仍然優先。

## v3.0.5（2026-12-28）

- 信用卡真實卡面圖示：Visa Signature、Inmotion、AE Explorer、Red Card、MMpower、Mox（HSBC Red 共用 Red 卡面）按名稱自動配對，圖片內置離線顯示；總覽清單、詳情大圖、管理清單同週期頁都有，自訂 imageUrl 優先，未知卡維持通用圖示。

## v3.0.4（2026-12-28）

- 月曆、帳目列表、明細、編輯、分類管理及預算同步顯示記帳頁選用的分類圖示，既有帳目亦適用。

## v3.0.3（2026-12-28）

- 記帳頁提供 22 款分類向量圖示，可切換原圖示，保留自訂圖片及分類資料。

## v3.0.2（2026-12-28）

- 對齊六頁標題，收入金額使用綠底，支出使用紅底。
- 金額鍵盤支援四則運算，按等號查看結果或按勾號直接填入。

## v3.0.1（2026-12-28）

- 新增 SmartFinance 3.0 主題、外觀預覽及色板，保留舊有主題設定。
- 修正手機導航右側溢出，記帳表格與儲存列分開排列。

## v3.0.0 — 統一手機介面（2026-12-27）

- 統一六個主頁、總覽、帳目、報告、設定、表單及彈窗的字體、間距、按鈕與深淺色外觀。
- 記帳加入彩色分類及鍵盤金額預覽。月曆先列收入、支出及結餘，再顯示交易日期。
- 儲蓄與信用卡共用摘要卡樣式。信用卡首頁優先顯示最早待繳帳單所屬卡片，卡號只顯示末四位。
- 保留原有本機資料格式及備份功能。

## v2.25.4 — 只追蹤訂閱自動推日期（2026-12-27）

- 只追蹤（track）訂閱收費日過咗之後，開 App 時自動逐個週期推到今日或之後嘅下一個收費日，永遠唔入帳；當日顯示「今日扣款」。暫停／已取消／不續訂唔推；試用完結日未到唔推，過咗由試用完結日起推。跳過期數標記已處理，改返自動記帳唔補記舊期。

## v2.25.3 — 真實訂閱圖示（2026-12-27）

- 儲蓄紀錄每行可編輯（金額／日期／備註／轉帳目的地）及刪除，利息同步收入帳目，餘額即時更新並防負數。
- Medibank／RAA 改用官方 App Store artwork 真實 icon 內置（base64 data URI，離線可用），失敗退回字母牌；租金橙底屋形不變。

## v2.25.2 — 訂閱圖示（2026-12-27）

- Medibank（深藍「m+」）、RAA（黃底黑字）、租金（橙底屋形）改品牌色字母／圖形牌；Disney+、Amazon Prime、Google、Microsoft、Adobe 等同步品牌色，其餘按類別分色。冇圖示嘅已儲存訂閱按名稱自動配對（最長配對優先），未知名稱維持首字 fallback，圖示欄位格式不變、唔使遷移。

## v2.25.1 — 儲蓄提取欄位修正（2026-12-27）

- 修正編輯儲蓄戶口後即刻加入提取（或存入）時金額／備註無法更改：儲蓄操作面板逐個全新開啟，金額只喺編輯詳情鎖定，BottomSheet 關閉時先 blur 欄位再還原焦點，避免 iOS 焦點殘留。新增回歸 E2E（編輯→儲存→提取改金額／備註→儲存，及編輯後存入）。

## v2.25.0 — 雙向同步及後端搬遷

- 後端預設改為 Cloudflare Workers（Cloady 冇位停機後 FuelMate 先搬、SmartFinance 跟住搬，同一 Token、同一 `app=smartfinance-max` 房間）；已儲存舊 Cloady URL 自動遷移，自訂 URL 不受影響，Cloady 只作手動後備。
- 雙向同步：base version + 本機 fingerprint（裝置設定／秘密剔除，還原保留本機設定）；開 App／切返前景／重連自動下載，後端新過而本機乾淨或吉／示範資料自動還原；兩邊都有改動顯示衝突橫額並以 App 內確認視窗揀「用後端版本」或「保留本機」，期間自動備份擋住。無 base 首次升級 fingerprint 相同先認 base，不同入衝突，絕不自動覆蓋真財務資料。
- 空間嵌入 fragment 參數 `smartfinance_token`／`smartfinance_backend`：讀入後即刻清除（保留 hash 路由），觸發自動同步，還原後閂走首次設定／示範頁；嵌入 iframe 時 safe-area 修正只喺嵌入生效。
- Token／PIN 等秘密唔入程式碼、備份 payload 或 fingerprint；新增雙向同步單元及 E2E 測試。

## v2.24.4 — 補記訂閱

- 到期的只追蹤訂閱可預覽補記金額及下次日期，確認後開啟自動記帳。儲存後顯示該訂閱的幣別。

## v2.24.3 — 訂閱及備份檢查

- 分開處理同名、同價、同日的不同訂閱，舊支出只配對一次。
- 連結支出使用已儲存的幣別、試用完結日及生效價格。
- 還原前檢查儲蓄轉帳目的戶口及幣別。

## v2.24.2 — 卡券編輯

- 信用卡名稱自動移除首尾空格，拒絕全空白名稱。
- 未有紀錄的卡券可修正幣別、餘額或數量。已有增值、使用或關聯支出的卡券保留原有記錄，可繼續修改名稱、備註及到期日。

## v2.24.1 — 編輯儲蓄戶口

- 可改名並保留交易及利息。未有交易或轉入的戶口亦可修改幣別與起始結餘。

## v2.24.0 — 訂閱與手機介面

- 錢包隱藏取消續訂及已完成單次扣款，保留舊記錄。
- 試用延期、改價及月末扣款預測與自動記帳對齊。
- 並列月均開支與未來 30 日扣款，改善手機選單、金額對齊及鍵盤焦點。

## v2.23.0 — 後端同步

- 設定頁「資料、備份與還原」新增「後端同步」：用同一個 FuelMate 共用後端備份／還原成份 JSON（app=smartfinance-max，獨立房間，唔會掂到 fuelmate 資料）。
- 儲存帳目後自動備份（預設開，可關；1 秒防抖合併連續寫入），失敗唔彈窗，只喺設定頁顯示紅字；無 Token 或斷網時儲存照常。
- Token 只存於此裝置，永遠唔會寫入備份或匯出檔案；還原沿用現有流程（先睇摘要、揀合併或取代，取代前自動下載復原備份）。
- 新增單元、E2E 及 build guard 測試，確保同步程式碼有跟住出 build。

## v2.22.2 — Dependency security and reproducible iOS tooling

- Update React Router to 6.30.6 to resolve advisories applicable to the current client-only app architecture. The remaining v6 audit findings require SSR hydration or untrusted navigation targets, neither of which the app uses.
- Pin the unsigned iOS IPA workflow to Capacitor 7.6.10 so repeated builds use the same top-level tooling versions.
- Build the unsigned iOS target from the generated CocoaPods workspace so Xcode resolves the Capacitor framework.

## v2.22.1 — Wallet section ordering

- Let users move Savings, Subscriptions and Cards up or down from a dedicated Wallet order panel.
- Save the chosen order in the local database, preserve it after reload and include it in JSON/CSV backups.
- Add a Savings filter and mobile/desktop regression coverage for ordering and persistence.

## v2.21.0 — Income sources and annual expense reserves

- Add optional income sources to entry, drafts, editing, recurring templates and backup data; show monthly totals, shares and drill-down transactions per currency.
- Add annual reserve plans under Overview with target, manually recorded reserved amount, due date, remaining amount and currency-rounded monthly suggestion.
- Keep reserves separate from transactions: creating, updating, deleting or rolling a plan into next year never creates spending or transfers money.
- Preserve the six primary destinations. Add unit and mobile/desktop regression coverage for planning and data durability.

## v2.15.0 — iOS dialogs and safer billing writes

- Replace browser-native alerts, confirmations and prompts with a shared iOS-style dialog system, including queued interactions, keyboard focus handling and safe-area spacing.
- Commit credit-card cycle changes before reflecting them in the UI; keep failed edits available for retry and apply currency-specific decimal precision.
- Add revision-checked database writes and cross-tab stale-state protection. Bump the IndexedDB version so older open clients close before the new write protocol takes effect.
- Clarify that the app PIN gates screen access but does not encrypt the local finance database.
- Keep all six navigation entries and add regression coverage for dialogs, database conflicts and version upgrades.

## v2.14.0 — Durable drafts, cycle saves and stale-tab protection

- Store the entry draft, including an image receipt up to 5 MB, in a separate IndexedDB database that survives closing and reopening the tab. Migrate existing session drafts.
- Wait for credit-card cycle writes before updating the screen. Keep the current cycle visible with an inline error if a write fails.
- Notify an open tab when another tab commits finance data, block edits on its stale state, and offer a guarded reload.
- Add draft migration and cross-tab end-to-end coverage.

## v2.13.0 — Backup nudges and confirmed edits

- Display the last JSON export attempt and a 30-day reminder when local finance data exists; ask users to verify that iOS actually saved the download.
- Wait for database commits when finishing transaction edits, budgets and credit-card forms. Keep the form open with a retryable error when a write fails.
- Include card-cycle creation in the confirmed card-save path, and preserve card ID across retries.

## v2.12.0 — Drafts, durable save and undo

- Preserve entry drafts within the current browser tab across navigation and reload, including receipt previews when session storage permits.
- Wait for database commit before leaving entry; retry with the same transaction ID.
- Restore the last deleted transaction and its newly introduced recurrence skip without reverting unrelated edits. Undo is session-only until dismissed or replaced by the next deletion.
- Add write-failure, draft, deletion and recurrence regression coverage.

## v2.11.0 — Entry and records usability

- Refine amount entry and responsive category selection with search and recent-use ordering.
- Reset categories when switching income/expense; present validation inline.
- Add currency-separated daily totals for the full filtered result, independent of pagination.
- Restore filters and loaded rows when returning from transaction details.
- Adjust entry navigation and save action to the visual viewport when the keyboard opens.
- Preserve all six navigation destinations.

## v2.10.0 — iOS layout refinement

- Preserve all six navigation destinations with equal touch targets and a visible selected state.
- Refine calendar typography, circular dates, Today navigation and currency-aware balance summary.
- Group settings rows with consistent icons and readable secondary labels.
- Simplify Apple Fluid content surfaces while retaining glass navigation, light/dark/system preferences and accessibility fallbacks.

## v2.9.0 — Per-card currencies and due alerts

- Add an independent currency to every credit card and copy it into newly created billing cycles.
- Migrate legacy cards and cycles once to the main currency while preserving explicit historical cycle currencies.
- Split open-cycle alerts into overdue, due within seven days, missing amount and ordinary pending states.
- Keep currency totals separate and show simultaneous alerts where applicable.
- Add unit coverage for currency inheritance, migration preservation and alert boundaries.

## v2.8.2 — Shared navigation

- Replace AddTransaction's duplicated five-item bar with the same BottomNavigation used by Layout.
- Position the save action above measured navigation bounds; keep keypad behavior unchanged.
- Add navigation labels, card route, active state and non-overlap regression coverage.

## v2.8.1 — Settings navigation

- Split settings into six category views with URL-backed search and selection.
- Collapse secondary theme, CSV, diagnostics and destructive controls.
- Move the subscription entry to the dashboard; remove duplicate subscription/card settings links.
- Preserve existing settings actions and update regression selectors for the new hierarchy.
- Mobile visual QA remains unverified in this environment.

## v2.8.0 — Credit card center

- Added a sixth navigation entry and unified overview, billing cycles, card details and management.
- Currency-scoped pending totals distinguish missing amounts; bill filters use due month and payment status.
- Reused existing card/cycle storage; creating an existing next cycle never overwrites it.
- Local typecheck and existing 60 unit tests passed. New mobile visual/interaction QA remains unverified because Browser returned ERR_BLOCKED_BY_CLIENT. User requested direct merge with that limitation disclosed.

## v2.7.1

- Preserve report state and scroll position when returning from transaction details.
- Hide the saved badge visually, retaining accessible status updates and pending/error indicators.

## v2.7.0 — Reports and tag workflows

- Rebuilt reports with overview/category/trend tabs, month navigation, currency-scoped totals, category drill-down and transaction navigation.
- Added a modal filter sheet with explicit apply/cancel, separate note/tag filters, validated dates and amounts, and a single actionable empty state.
- Added a shared searchable tag picker and tag management with affected-record previews, rename/merge and tag report links.
- Preserved legacy subscription metadata while keeping generated subscription sources separate from manual tags.
- Added report precision/date/filter and tag merge regression tests, plus mobile/desktop workflow coverage.

## v2.6.0 — Reliability and transaction storage

- Deliberately deleted recurring occurrences are skipped permanently; history can be retained while stopping future recurrence.
- Storage reports saving/saved/error based on IndexedDB completion, queues failed writes for retry and commits related entity changes atomically.
- IndexedDB v2 migrates the legacy transaction array into individual indexed records; ordinary edits write only changed rows. Failed migrations stop safely instead of opening stale localStorage data.
- Backups validate record fields, duplicate IDs, category relationships and supported versions. Merge mode merges records by ID instead of replacing entire collections.
- A local-day observer refreshes recurring posting and budgets at midnight and when the app returns to the foreground.
- Offline releases carry build IDs and SHA-256 asset checksums. Partial/corrupt downloads cannot replace the active release. Old caches remain available to already-open tabs.
- Read-only ledger context is isolated from theme/card changes; calendar uses a month index; records use deferred search and 100-row incremental rendering.
- PR workflow creates a build artifact without deploying over production Pages.

Migration: existing v1 data moves in an atomic transaction. Close older tabs if they block the schema upgrade. Keep a JSON export before deploying; older app code cannot open the v2 database directly. Receipts remain attached to individual transaction records; full-ledger loading is still required at startup and for exports.

Validation: typecheck, production build and 55 unit/regression tests passed locally, including a 5,000-row one-edit write-count check. Local rendered QA was blocked by the browser environment (ERR_BLOCKED_BY_CLIENT); CI browser tests remain the release gate. No iPhone physical-device claims are made.

# 更新日誌（Changelog）

## v2.5.2 (2026-08-19)

- 月曆改用單一數值月份游標，箭嘴、年份及月份選單共享同一 state，摘要每次切月都強制對應新月份。
- 摘要加入可驗證月份 key，並重新建立月份摘要節點，避免舊月份畫面殘留。
- 日期欄同時處理 `input` 及 `change` 事件，修正部分 iPhone／PWA 原生日期選擇器顯示新日期但交易仍保存舊日期。
- E2E 同時驗證箭嘴及月份選單切換後，摘要月份與金額一致。
- Service Worker 升級至 v19。

## v2.5.1 (2026-08-19)

- 修正快速切換月份時，月份箭嘴可能因舊 state 而遺失連續操作。
- 月曆、月份摘要及全月明細合併為單次交易掃描，減少切換月份時嘅同步運算。
- 摘要標題顯示實際瀏覽年份及月份，並以 live region 同步通知更新。
- 新增手機及桌面 E2E，驗證連續月份嘅摘要標題與金額即時一致。
- Service Worker 升級至 v18。

## v2.5.0 (2026-07-19)

- Apple Fluid 拆分為固定深色、固定淺色及跟隨系統三種模式。
- 跟隨系統會即時回應裝置日／夜外觀變化，毋須重新載入。
- 舊版 `applefluid` 設定自動對應至 Apple Fluid 深色，保持舊資料相容。
- 新增淺色玻璃材質、陰影、文字及對比 token；E2E 覆蓋三種模式與持久化。
- Service Worker 升級至 v17。

## v2.4.1 (2026-07-19)

- 修正切換 Apple Fluid 後立即重新載入時，非同步 IndexedDB 寫入可能被舊主題覆蓋的競態問題。
- 啟動時先協調同步主題鏡像，再更新 IndexedDB，確保主題選擇可靠保留。

## v2.4.0 (2026-07-19)

- 新增可獨立選擇及保存嘅 Apple Fluid 主題，原有主題保持不變。
- 加入 Apple system typography、分層玻璃材質、亮邊、深度及藍紫環境光。
- Apple Fluid 底部導覽使用浮動 safe-area tab bar，互動目標最少 44px。
- 按鈕加入即時按壓回饋；動態只使用 transform／opacity 等 compositor-friendly 屬性。
- 新增 reduced motion、reduced transparency 及 more contrast 無障礙 fallback。
- E2E 加入主題套用及重載持久化驗證；Service Worker 升級至 v15。

## v2.3.0 (2026-07-19)

- 新增以 PBKDF2-SHA-256 衍生保存嘅本機 App PIN 鎖及 5 種自動鎖定時間。
- 新增金額私隱模式及切換 App／鎖機私隱遮罩。
- 顯示平台生物認證支援狀態，並清楚標示 PWA 目前以 PIN 解鎖。
- 設定頁加入清除瀏覽器網站資料會刪除 IndexedDB 嘅警告。
- 新安全設定沿用 IndexedDB／JSON／CSV 備份層，舊資料毋須 migration。
- 新增 PIN 衍生／驗證單元測試及手機／桌面鎖定 E2E；合共 39 個單元測試、14 個 E2E case。
- Service Worker 升級至 v14。

## v2.2.0 (2026-07-18)

- 新增常用貨幣、日期格式、每週開始日、貨幣符號位置及負數格式偏好。
- 常用貨幣套用至訂閱表單；星期起始套用至月曆；日期格式套用至提醒中心。
- 全 App 金額 formatter 支援符號前後位置及括號負數。
- 提醒中心新增預算接近上限及超支提醒，支援 70%／80%／90% 門檻。
- 新偏好沿用 IndexedDB／備份資料層，舊資料毋須 migration。
- 單元測試增至 38 個，E2E 擴充第二階段設定持久化驗證。
- Service Worker 升級至 v13。

## v2.1.0 (2026-07-18)

- 設定頁升級為可搜尋嘅設定與資料管理中心，並保留原有帳務及個人化入口。
- 顯示 IndexedDB 後端、主要資料數量、資料項目數量及估算儲存空間。
- 新增資料完整性檢查；JSON／CSV 還原支援合併或取代及內容摘要。
- 還原前自動匯出現況復原備份；危險刪除必須輸入「刪除」確認。
- 加入檢查更新、固定重新載入及清快取但保留財務資料操作。
- 新增設定資料中心及快取資料安全 E2E；手機／桌面合共 12 個 case。
- Service Worker 升級至 v12。

## v2.0.3 (2026-07-18)

- 導航由 network-first 改為 cache-first + background refresh，移除離線網絡 timeout 等待。
- `online` 事件會刷新 App shell cache 及呼叫 Service Worker update check。
- 修正已存在 waiting worker 時未必顯示新版提示嘅情況。
- 加入 iOS safe-area 內離線／恢復網絡提示。
- E2E 改用 production preview，新增離線重載及重新連線流程；合共 10 個瀏覽器 case。
- Service Worker 升級至 v11。

## v2.0.2 (2026-07-14)

- 修正遷移 E2E 在 Dashboard 尋找只會於記錄頁顯示嘅交易備註。
- 保留 UI、IndexedDB 內容及舊 localStorage 副本三重遷移驗證。
- Service Worker 升級至 v10。

## v2.0.1 (2026-07-14)

- 修正訂閱 E2E 金額 locator 同時命中摘要及項目而觸發 strict mode failure。
- 修正 IndexedDB 舊資料遷移 E2E fixture 嘅交易類型大小寫。
- Service Worker 升級至 v9。

## v2.0.0 (2026-07-14)

- 以 IndexedDB `smartfinance-max`／`app-data` 作主要持久資料庫，並保留同步記憶體快取供現有功能使用。
- 首次啟動先執行既有 localStorage schema migration，再以單一 transaction 複製及讀回核對所有 SmartFinance 鍵。
- migration marker、非覆寫重跑及保留原 localStorage 安全副本，降低轉換期間遺失或倒退資料風險。
- IndexedDB 開啟失敗時自動退回 localStorage，設定頁顯示目前使用嘅儲存後端。
- 備份匯出改讀取新資料層；JSON／CSV 格式及舊版備份匯入維持相容。
- 重置、示範資料、提醒及信用卡配對資料全部接駁新儲存 facade。
- 新增 2 個 IndexedDB migration 單元測試，合共 35 個單元測試；E2E 新增舊資料遷移流程。
- Service Worker 升級至 v8。

## v1.9.0 (2026-07-14)

- 訂閱新增獨立幣別欄位，支援全部現有 App 貨幣。
- 自動產生嘅訂閱交易會保存正確訂閱幣別。
- 訂閱列表按幣別篩選及分開計算月費，避免混合貨幣加總。
- 每週／每兩週月費估算改用 52／26 期年化換算。
- 新增 `billingAnchorDay`，修正月底短月份及閏年日期漂移。
- 舊訂閱以主貨幣及目前扣款日自動補齊新欄位，備份格式維持相容。
- 新增 3 個訂閱引擎測試，合共 33 個單元測試。
- 新增多貨幣訂閱 E2E 流程，手機／桌面合共 6 個 case。
- Service Worker 升級至 v7。

## v1.8.0 (2026-07-14)

- 實作真正嘅每週、每兩週及每月自動週期帳目引擎。
- 新增 `recurrence` 與 `recurrenceSourceId`，保留頻率並以來源／日期防止重複補帳。
- 月週期使用原始日子作錨點，正確處理月底及短月份。
- 編輯頁可修改／停止週期，列表及明細顯示週期狀態。
- 修正 `parseDate` 對無效純日期作瀏覽器 rollover 嘅漏洞。
- Service Worker 升級至 v6，刷新離線 code-split cache。
- 新增 5 個週期處理測試；合共 30 個單元測試。
- 既有 localStorage 及 JSON／CSV 備份保持相容。

## v1.7.0 (2026-07-14)

- 全部頁面改用 route-level lazy loading，按需要下載功能程式。
- Lucide 圖示由全庫 wildcard import 改成明確 registry，主 entry 約由 851KB 降至 33KB。
- Recharts 不再出現在初始 HTML preload，Dashboard／報表載入時先下載。
- 底部導覽加入 pointer、focus 及 touch route preload。
- Service Worker v5 配合 build-time precache manifest，離線保留所有 lazy routes。
- 新增 2 個圖示 registry 測試，合共 25 個單元測試。

## v1.6.0 (2026-07-14)

- 新增以最小貨幣單位運算嘅統一金額模組，消除常見浮點累加誤差。
- JPY 使用 0 位小數，其他現有貨幣使用 2 位小數；輸入、運算及顯示規則一致。
- Dashboard、預算、月曆、報表、訂閱及交易明細改用精確金額加總／格式化。
- 分類重新指派時，預算合併改用幣別精度安全運算。
- 月曆統計排除非主貨幣交易並顯示提示，避免混合幣別誤算。
- 新增 5 個金額測試，合共 23 個單元測試。
- 保持既有 localStorage 及 JSON／CSV 備份格式相容，毋須 migration。

## v1.5.0 (2026-07-14)

- 新增 Playwright 手機／桌面 E2E 測試及設定。
- CI 與 Pages deploy 加入 Chromium E2E gate。
- Service Worker v4 安裝時預快取 Vite hashed entry assets。
- PWA manifest 補充 id、scope、描述、語言及分類。
- 移除禁止縮放 viewport 設定，改善無障礙。
- 金額輸入及 NumPad icon buttons 加入 accessible names。
- 新增交易日期使用嚴格日期轉換。

## v1.4.0 (2026-07-14)

- 分類刪除加入資料使用檢查及重新指派流程。
- 搬移相關交易、訂閱並合併預算，避免孤兒資料。
- 將訂閱到期處理抽成獨立 `subscriptionProcessing` 模組。
- 修正 ISO 日期交易嘅訂閱重複判斷。
- 本地日期解析加入真實日曆有效性檢查。
- 新增分類完整性、訂閱處理及日期測試；總數提升至 18 個。
- Pages 已成功部署並確認 HTTP 200。

## v1.3.0 (2026-07-14)

- 實作逐版本 localStorage migration framework，schema 升級至 v2。
- 備份還原失敗時自動 rollback，避免只還原一半資料。
- localStorage 寫入失敗會向使用者顯示資料安全提示。
- Dashboard 改為真正計算上期比較數據。
- 移除 Settings 舊版 CSV／JSON 匯入匯出死碼。
- 加入 migration、還原 rollback 自動測試。
- 補充 GitHub Pages 正式網址及啟用方式。

## v1.2.0 (2026-07-14)

- 將 SmartFinance v1.1.25 完整帶入 SmartFinance-Max。
- 新增 versioned JSON／CSV 完整備份格式。
- 備份加入信用卡週期及所有 SmartFinance 專用 localStorage 資料。
- 修正 CSV 逗號、引號、換行及自行匯出後無法可靠還原問題。
- 加入匯入驗證、10MB 限制及覆蓋前確認。
- 重置功能改為完整清除所有 SmartFinance 專用資料。
- 加入 Vitest 測試及 CI test gate。
- 改善 Vite vendor chunk 分拆。

## v1.0.1 (2026-04-01)

- 信用卡：支援「繳費日屬於下一個月」（例如 3/19 截數、4/14 繳費）。
- 信用卡：年費為 0 時，收費月份可留空（UI 顯示為不適用）。
- 信用卡：新增週期/提醒（截數後 +1 提醒輸入應繳；繳費後一鍵跳下一期；年費提醒）。

## v1.0.0 (2026-04-01)

### ✅ 穩定性 / 資料安全
- 交易 / 訂閱 / 分類 / 信用卡改用穩定 ID（`crypto.randomUUID()`，並提供 fallback）。
- 訂閱到期自動入帳加入保護（降低重複處理／重複入帳風險）。
- 「重置所有資料」更安全：避免誤解除同一網域下其他應用的 Service Worker。
- 移除重複載入 CSS，減少「白畫面 / 資源快取不一致」問題。

### 📊 效能
- 改善每月預算 spent 計算：先按分類預計支出總和，避免重複掃描交易與昂貴的全物件比較。

### 🗓️ 日期 / 時區正確性
- 日期（date-only）統一使用本地 `YYYY-MM-DD`（減少 UTC offset 造成日期偏移）。
- 改善 CSV 匯入日期解析方式，減少匯入後日期漂移。

### 🧭 使用體驗（UX）
- Welcome 畫面只在首次使用出現；之後預設直接進入 Dashboard。
- 設定頁新增版本號顯示。

### 🧰 工程 / 維護
- 加入 GitHub Actions CI：自動跑 `npm ci` + `npm run build`。
- 加入 localStorage schema version 記號：`smartfinance_schema_version`（v1）。
