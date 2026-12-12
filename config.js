// ===== 網站設定：只要改這個檔案 =====
// 這些 Firebase 設定值可以公開（它們只是告訴網站要連哪個專案），
// 真正保護資料的是 Firestore 規則（firestore.rules）。

// 1. Firebase 專案設定
//    Firebase 主控台 → 專案設定（齒輪）→ 一般 → 你的應用程式 → 網頁應用程式 → SDK 設定與配置 → 選「設定」
//    把 firebaseConfig 大括號裡的內容整段貼過來
export const firebaseConfig = {
  apiKey: "AIzaSyDP8mlwHq-AoRSt_U0M7V0MkX87eqmL2lQ",
  authDomain: "western-practice.firebaseapp.com",
  projectId: "western-practice",
  storageBucket: "western-practice.firebasestorage.app",
  messagingSenderId: "1036967341543",
  appId: "1:1036967341543:web:032ef98e8abcb6dfbd2142"
};

// 2. 你的 Google 帳號 email（全部小寫）
//    只有用這個帳號登入，才能新增、修改、刪除；其他人只能看
//    要跟 firestore.rules 裡填的 email 一樣
export const ownerEmail = "";
//    不想讓 email 出現在公開的 GitHub 上：ownerEmail 留空，改填 email 的 SHA-256 加密碼（可以請 Claude 幫你算）
export const ownerEmailHash = "af626836a171bb7121fc99eedd06ed9e27a25fb1541439d3141c5aa64ba82bad";

// 3. 網站標題（可以改成你喜歡的）
export const siteTitle = "週六西餐練習本";
export const siteSubtitle = "Saturday Practice · Western Cuisine";
