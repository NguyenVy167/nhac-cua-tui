// Tạo public/config.js từ biến môi trường (Render chạy file này khi build)
const fs = require('fs');
const { SUPABASE_URL: url, SUPABASE_KEY: key } = process.env;
if (!url || !key) { console.error('Thiếu biến SUPABASE_URL hoặc SUPABASE_KEY'); process.exit(1); }
if (key.startsWith('sb_secret_')) { console.error('KHÔNG dùng secret key. Hãy dùng publishable key.'); process.exit(1); }
fs.writeFileSync('public/config.js', `window.APP_CONFIG = ${JSON.stringify({ url, key })};\n`);
console.log('Đã tạo public/config.js');
