export const firebaseConfig = Object.freeze({
    apiKey: "AIzaSyDcLB3Xb4n4-n7kB0ONFLNDBIme04w3Ie8",
    authDomain: "tucheng-morning-meeting.firebaseapp.com",
    projectId: "tucheng-morning-meeting",
    storageBucket: "tucheng-morning-meeting.firebasestorage.app",
    messagingSenderId: "287862934096",
    appId: "1:287862934096:web:e2a99e4f8b5f6a4affdf55"
  });
export const googleClientId = "287862934096-qm828t5abiu32a90fcov0869mndd2s4g.apps.googleusercontent.com";
const expectedPath = '/morning-meeting/';
if (location.origin !== 'https://pohanyeh.github.io' || !location.pathname.startsWith(expectedPath) || firebaseConfig.projectId !== 'tucheng-morning-meeting' || firebaseConfig.authDomain !== 'tucheng-morning-meeting.firebaseapp.com') {
  document.body.textContent = '環境設定錯誤：已停止 Firebase 初始化。';
  throw new Error('Environment mismatch');
}
