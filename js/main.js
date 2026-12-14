import { App } from './app.js';

// Card and wall canvases sample the decoded images once during construction.
async function boot() {
  const status = document.querySelector('#netstat');
  const controls = document.querySelector('#title .card');
  controls.inert = true;
  status.textContent = '開店準備中…';
  await Promise.allSettled(['clubArt','courtArt'].map(id=>document.getElementById(id).decode()));
  try {
    const connected=App.init();
    controls.inert = false;
    await connected;
  } catch (err) {
    console.error(err);
    status.textContent = '起動できませんでした。WebGL対応のブラウザで開き直してください。';
  }
}
boot();
