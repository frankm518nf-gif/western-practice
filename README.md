# 週六西餐練習本

每週六西餐練習的紀錄網站：成品照片、依日期整理的菜單（中英文菜名）、每道菜的失誤、失誤分析和進步曲線。

- **任何人**打開網站都可以看（公開作品集）
- **只有你**用自己的 Google 帳號登入後，才能新增、修改、刪除
- 網頁放在 **GitHub Pages**（免費），紀錄和照片存在 **Google Firebase**（免費方案，不用信用卡）

---

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html` | 網頁本體 |
| `style.css` | 網頁樣式 |
| `app.js` | 網站功能（登入、存資料、分析） |
| `config.js` | **你要改的設定**：Firebase 設定、你的 email、網站標題 |
| `firestore.rules` | 資料庫的權限規則，要貼到 Firebase 主控台 |
| `favicon.svg` | 瀏覽器分頁上的小圖示 |

---

## 第一次設定（大約 15 分鐘，建議用電腦做）

### 1. 建立 Firebase 專案

1. 打開 <https://console.firebase.google.com/>，用你的 Google 帳號登入
2. 按「建立專案」（Create a project），名稱隨便取，例如 `western-practice`
3. Google Analytics 可以關掉，按「建立專案」
4. 進到專案後，在專案總覽按 **`</>`（網頁）** 圖示新增網頁應用程式，暱稱隨便取，**不用**勾 Firebase Hosting，按「註冊應用程式」
5. 畫面會出現一段 `const firebaseConfig = { ... }`，先把它留著（第 4 步會用到）
   - 之後要再找：齒輪「專案設定」→「一般」→ 往下到「你的應用程式」

### 2. 打開 Google 登入

1. 左邊選單「建構」→ **Authentication** → 按「開始使用」
2. 「登入方式」（Sign-in method）→ 選 **Google** → 打開「啟用」→ 選你的支援 email → 儲存
3. 同一頁上方「設定」（Settings）→ **授權網域**（Authorized domains）→「新增網域」
   → 填 `你的GitHub帳號.github.io`（例如帳號是 `kuanfu` 就填 `kuanfu.github.io`）

### 3. 建立資料庫並設定權限

1. 左邊選單「建構」→ **Firestore Database** →「建立資料庫」
2. 位置選 **asia-east1（台灣）**，模式選「**正式版**」（production mode）→ 建立
3. 上方切到「**規則**」（Rules），把裡面的東西全部刪掉，貼上這個資料夾裡 `firestore.rules` 的全部內容
4. 把規則裡的 `your-email@gmail.com` 換成**你的 Google 帳號 email（全部小寫）**
5. 按「**發布**」

### 4. 把設定貼進 `config.js`

用記事本或 VS Code 打開 `config.js`：

1. 把第 1 步拿到的 `firebaseConfig` 裡的值，貼到 `apiKey`、`authDomain`……對應的引號裡
2. `ownerEmail` 填你的 Google 帳號 email（全部小寫，要跟規則裡的一樣）
3. 想改網站標題的話，改 `siteTitle`

> 這些 Firebase 設定值放在公開的 GitHub 上是正常的，它們只是告訴網站要連哪個專案；保護資料的是第 3 步的規則。

### 5. 上傳到 GitHub 並開啟網站

1. 到 <https://github.com/new> 建立新的 repository
   - 名稱例如 `western-practice`，選 **Public**，按「Create repository」
2. 在新 repo 頁面按「**uploading an existing file**」（或 Add file → Upload files）
3. 把這個資料夾裡的**所有檔案**拖進去（`index.html`、`style.css`、`app.js`、`config.js`、`firestore.rules`、`favicon.svg`、`README.md`），按「Commit changes」
4. repo 上方「**Settings**」→ 左邊「**Pages**」
   → Source 選「Deploy from a branch」→ Branch 選 `main`、資料夾 `/ (root)` → Save
5. 等 1～2 分鐘，重新整理 Pages 頁面，會看到網址：
   `https://你的帳號.github.io/western-practice/`

### 6. 登入，把舊紀錄搬過來

1. 打開你的網站，拉到最下面按「**管理者登入**」，用你的 Google 帳號登入
2. 上面出現「＋ 新增成品」就代表成功了
3. 搬 12/5 的舊紀錄：
   - 先在舊的 Claude 網頁按「匯出全部紀錄」，存下 `western-practice-backup-….json`
   - 回到新網站，按最下面的「**匯入備份**」，選那個檔案，等它跑完

---

## 平常怎麼用

- **新增成品**：按「＋ 新增成品」→ 拍照或選照片 → 寫菜名、英文菜名、失誤（第 1 點、第 2 點…）、自評、老師評語 → 儲存
- **練習紀錄**：左邊（手機在上面）是練習日期，點日期打開那天的菜單、照片和筆記
- **失誤分析**：每一點失誤會依內容自動歸到一個部分（擺盤、火候熟度、醬汁…），看每一次最常失誤的是哪裡
- **進步**：平均自評、總時間的變化，同一道菜不同週的照片並排
- **作品集**：全部照片依日期排好
- **備份**：登入後最下面的「匯出備份」會下載一個 `.json` 檔，建議每個月存一次

---

## 注意事項

- **照片**：Firebase 的免費方案不能用 Cloud Storage，所以照片會先壓縮，再直接存在 Firestore 裡（大圖一張約 0.5MB 以內，另外存一張小圖給列表用）。
- **免費額度**：Firestore 免費方案大約有 1GB 儲存空間、每天 5 萬次讀取（以 Firebase 官網公告為準）。一般練習紀錄用很久都用不完。
- **自動分類**：失誤屬於哪個部分是看你寫的字判斷的，例如寫到「盤緣」就算盤緣衛生、寫到「醬」就算醬汁。寫得越具體，分類越準。
- **改設定**：之後要改標題或換帳號，只要改 `config.js`（換帳號的話 `firestore.rules` 也要一起改並重新發布）。

## 在自己電腦預覽（選用）

網站要用網址打開，不能直接雙擊 `index.html`。在這個資料夾打開終端機：

```bash
python3 -m http.server 8000
```

再用瀏覽器打開 <http://localhost:8000>。要在本機登入的話，`localhost` 預設已經在 Firebase 的授權網域裡。
