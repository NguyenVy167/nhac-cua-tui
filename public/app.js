'use strict';
const $ = (id) => document.getElementById(id);
const audio = $('audio');
const cfg = window.APP_CONFIG || {};
let db, user;
let songs = [], playlists = [], links = [];
let view = 'all';
let queue = [], index = -1, shuffle = false, repeat = 'off';
let sleepTimer, counted = false, playRequest = 0;

const MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg' };
const MAX = 50 * 1024 * 1024;

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => ($('toast').hidden = true), 3500);
}
// Mọi lời gọi Supabase đi qua đây để lỗi luôn hiện ra cho người dùng
async function run(promise) {
  const { data, error } = await promise;
  if (error) { toast('Lỗi: ' + error.message); throw error; }
  return data;
}
const fmt = (s) => (Number.isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00');
const mine = (s) => !!user && s.user_id === user.id;
const current = () => songs.find((s) => s.id === queue[index]);
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/* ---------- Tải dữ liệu ---------- */
async function fetchAll(table, order) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const rows = await run(db.from(table).select('*').order(order).range(from, from + 999));
    all.push(...rows);
    if (rows.length < 1000) return all;
  }
}
async function load() {
  // Khách chỉ đọc được bảng songs; playlist là riêng của người đăng nhập
  [songs, playlists, links] = await Promise.all([
    fetchAll('songs', 'created_at'), user ? fetchAll('playlists', 'created_at') : [], user ? fetchAll('playlist_songs', 'added_at') : [],
  ]);
  render();
}

/* ---------- Giao diện ---------- */
function visibleSongs() {
  let list;
  if (view === 'fav') list = songs.filter((s) => mine(s) && s.favorite);
  else if (view === 'recent') list = songs.filter((s) => mine(s) && s.last_played).sort((a, b) => b.last_played.localeCompare(a.last_played));
  else if (view === 'top') list = songs.filter((s) => mine(s) && s.plays > 0).sort((a, b) => b.plays - a.plays);
  else if (view === 'queue') list = queue.map((id) => songs.find((s) => s.id === id)).filter(Boolean);
  else if (view === 'all') list = [...songs];
  else list = links.filter((l) => l.playlist_id === view).map((l) => songs.find((s) => s.id === l.song_id)).filter(Boolean);

  const q = $('search').value.trim().toLowerCase();
  if (q) list = list.filter((s) => `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(q));
  const sort = $('sort').value;
  if (view === 'all' && sort === 'new') list.reverse();
  else if (!['recent', 'top', 'queue'].includes(view) && sort !== 'new') list.sort((a, b) => a[sort].localeCompare(b[sort], 'vi'));
  return list;
}

function render() {
  const names = { all: 'Thư viện', fav: 'Yêu thích', recent: 'Nghe gần đây', top: 'Nghe nhiều', queue: 'Hàng đợi' };
  const playlist = playlists.find((p) => p.id === view);
  $('viewTitle').textContent = names[view] || playlist?.name || '';
  $('renamePlaylist').hidden = $('deletePlaylist').hidden = !playlist;

  $('playlists').replaceChildren(...playlists.map((p) => {
    const b = el('button', { textContent: '♪ ' + p.name });
    b.dataset.view = p.id;
    return b;
  }));
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));

  const list = visibleSongs();
  const nowId = queue[index];
  $('list').replaceChildren(...list.map((s) => {
    const info = el('button', { className: 'info', onclick: () => startQueue(list, s.id) },
      el('b', { textContent: s.title }),
      el('small', { textContent: [s.artist, s.album, fmt(s.duration)].filter(Boolean).join(' · ') }));
    return el('li', { className: s.id === nowId ? 'playing' : '' }, info,
      ...(mine(s) ? [el('button', { textContent: s.favorite ? '❤️' : '🤍', title: 'Yêu thích', onclick: () => toggleFavorite(s) })] : []),
      el('button', { textContent: '⋯', title: 'Tùy chọn', onclick: () => openMenu(s) }));
  }));
  if (!list.length) $('list').append(el('li', { textContent: user ? 'Chưa có bài hát. Bấm "Tải nhạc lên" hoặc kéo thả file vào đây.' : 'Chưa có bài hát.' }));

  const used = songs.filter(mine).reduce((n, s) => n + Number(s.size), 0) / 1048576;
  $('usage').textContent = user ? `Của bạn: ${songs.filter(mine).length} bài · ${used.toFixed(0)} MB / 1024 MB` : '';
}

/* ---------- Trình phát ---------- */
function shuffled(ids, first) {
  const rest = ids.filter((id) => id !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return first ? [first, ...rest] : rest;
}
function startQueue(list, id) {
  const ids = list.map((s) => s.id);
  queue = shuffle ? shuffled(ids, id) : ids;
  index = shuffle ? 0 : Math.max(0, ids.indexOf(id));
  playCurrent();
}
async function playCurrent() {
  const song = current();
  if (!song) return;
  const request = ++playRequest;
  const bucket = db.storage.from('music');
  const { signedUrl } = await run(bucket.createSignedUrl(song.path, 6 * 3600));
  const cover = song.cover_path ? (await run(bucket.createSignedUrl(song.cover_path, 6 * 3600))).signedUrl : 'icon.svg';
  if (request !== playRequest) return; // người dùng đã chọn bài khác
  audio.src = signedUrl;
  audio.playbackRate = Number($('speed').value);
  counted = false;
  $('nowTitle').textContent = song.title;
  $('nowArtist').textContent = song.artist;
  $('cover').src = cover;
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist, album: song.album, artwork: [{ src: new URL(cover, location.href).href }] });
  }
  render();
  audio.play().catch(() => toast('Bấm ▶ để phát'));
}
function step(delta, automatic = false) {
  if (!queue.length) return;
  if (automatic && repeat === 'one') { audio.currentTime = 0; counted = false; audio.play(); return; }
  let next = index + delta;
  if (next >= queue.length) { if (automatic && repeat === 'off') return; next = 0; }
  if (next < 0) next = queue.length - 1;
  index = next;
  playCurrent();
}
function togglePlay() {
  if (!current()) return startQueue(visibleSongs(), visibleSongs()[0]?.id);
  if (audio.paused) audio.play().catch(() => playCurrent()); else audio.pause();
}
function seekBy(seconds) { audio.currentTime = Math.max(0, audio.currentTime + seconds); }

audio.onplay = () => ($('play').textContent = '⏸');
audio.onpause = () => ($('play').textContent = '▶');
audio.onended = () => step(1, true);
audio.onerror = () => { if (audio.getAttribute('src')) toast('Không phát được file này'); };
audio.ontimeupdate = () => {
  $('cur').textContent = fmt(audio.currentTime);
  $('dur').textContent = fmt(audio.duration);
  if (audio.duration) $('seek').value = (audio.currentTime / audio.duration) * 1000;
  // Tính 1 lượt nghe khi qua nửa bài hoặc 30 giây
  const song = current();
  if (!counted && song && mine(song) && audio.currentTime > Math.min(30, audio.duration / 2)) {
    counted = true;
    song.plays += 1;
    song.last_played = new Date().toISOString();
    run(db.from('songs').update({ plays: song.plays, last_played: song.last_played }).eq('id', song.id));
  }
};

/* ---------- Tải lên ---------- */
function readDuration(file) {
  return new Promise((resolve) => {
    const probe = new Audio();
    const url = URL.createObjectURL(file);
    const done = (d) => { URL.revokeObjectURL(url); resolve(Number.isFinite(d) ? d : 0); };
    probe.onloadedmetadata = () => done(probe.duration);
    probe.onerror = () => done(0);
    probe.src = url;
  });
}
async function upload(files) {
  let ok = 0;
  const failed = [];
  for (const [i, file] of [...files].entries()) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!MIME[ext] || file.size > MAX) { failed.push(file.name); continue; }
    toast(`Đang tải ${i + 1}/${files.length}: ${file.name}`);
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    // Tên file dạng "Ca sĩ - Tên bài.mp3" sẽ được tách tự động
    const name = file.name.replace(/\.[^.]+$/, '');
    const parts = name.split(' - ');
    try {
      const duration = await readDuration(file);
      await run(db.storage.from('music').upload(path, file, { contentType: MIME[ext] }));
      try {
        await run(db.from('songs').insert({
          title: parts.length > 1 ? parts.slice(1).join(' - ') : name,
          artist: parts.length > 1 ? parts[0] : '',
          path, size: file.size, duration,
        }));
      } catch (error) {
        await db.storage.from('music').remove([path]);
        throw error;
      }
      ok++;
    } catch (error) {
      console.error(error);
      failed.push(file.name);
    }
  }
  await load();
  toast(`Đã tải lên ${ok} bài` + (failed.length ? `. Không tải được: ${failed.join(', ')}` : ''));
}

/* ---------- Thao tác với bài hát ---------- */
async function toggleFavorite(song) {
  await run(db.from('songs').update({ favorite: !song.favorite }).eq('id', song.id));
  song.favorite = !song.favorite;
  render();
}
function openMenu(song) {
  const item = (text, action) => el('button', { textContent: text, onclick: async () => { $('menu').close(); await action(); } });
  const items = [
    el('b', { textContent: song.title }),
    item('Phát tiếp theo', () => {
      if (!current()) return startQueue([song], song.id);
      if (current().id === song.id) return;
      const playingId = queue[index];
      queue = queue.filter((id) => id !== song.id);
      index = queue.indexOf(playingId);
      queue.splice(index + 1, 0, song.id);
      render();
    }),
    ...playlists.map((p) => item('Thêm vào: ' + p.name, async () => {
      await run(db.from('playlist_songs').upsert({ playlist_id: p.id, song_id: song.id }, { onConflict: 'playlist_id,song_id', ignoreDuplicates: true }));
      await load();
      toast('Đã thêm vào playlist');
    })),
    item('Tải về máy', async () => {
      const fileName = `${song.title}.${song.path.split('.').pop()}`;
      const { signedUrl } = await run(db.storage.from('music').createSignedUrl(song.path, 60, { download: fileName }));
      location.href = signedUrl;
    }),
  ];
  if (mine(song)) {
    items.push(
    item('Sửa thông tin', async () => {
      const title = prompt('Tên bài', song.title);
      if (title === null) return;
      const artist = prompt('Ca sĩ', song.artist);
      if (artist === null) return;
      const album = prompt('Album', song.album);
      if (album === null) return;
      await run(db.from('songs').update({ title: title.trim() || song.title, artist: artist.trim(), album: album.trim() }).eq('id', song.id));
      await load();
    }),
    item('Đổi ảnh bìa', () => {
      $('coverFile').onchange = async () => {
        const image = $('coverFile').files[0];
        $('coverFile').value = '';
        if (!image) return;
        const path = `${user.id}/${crypto.randomUUID()}.img`;
        await run(db.storage.from('music').upload(path, image, { contentType: image.type }));
        await run(db.from('songs').update({ cover_path: path }).eq('id', song.id));
        if (song.cover_path) await db.storage.from('music').remove([song.cover_path]);
        await load();
      };
      $('coverFile').click();
    }),
    );
  }
  if (playlists.some((p) => p.id === view)) {
    items.push(item('Bỏ khỏi playlist này', async () => {
      await run(db.from('playlist_songs').delete().eq('playlist_id', view).eq('song_id', song.id));
      await load();
    }));
  }
  if (mine(song)) items.push(item('🗑 Xóa bài hát', async () => {
    if (!confirm(`Xóa vĩnh viễn "${song.title}"?`)) return;
    await run(db.storage.from('music').remove([song.path, song.cover_path].filter(Boolean)));
    await run(db.from('songs').delete().eq('id', song.id));
    const playingId = queue[index];
    queue = queue.filter((id) => id !== song.id);
    if (playingId === song.id) {
      index = -1;
      audio.pause();
      audio.removeAttribute('src');
      $('nowTitle').textContent = 'Chưa phát bài nào';
      $('nowArtist').textContent = '';
      $('cover').src = 'icon.svg';
    } else index = queue.indexOf(playingId);
    await load();
  }));
  $('menuBody').replaceChildren(...items);
  $('menu').showModal();
}

/* ---------- Sự kiện ---------- */
function bind() {
  const credentials = () => ({ email: $('email').value.trim(), password: $('password').value });
  $('authForm').onsubmit = async (e) => { e.preventDefault(); await run(db.auth.signInWithPassword(credentials())); };
  $('signup').onclick = async () => {
    if (!$('authForm').reportValidity()) return;
    const data = await run(db.auth.signUp({ ...credentials(), options: { emailRedirectTo: location.origin } }));
    if (!data.session) toast('Hãy mở email để xác nhận tài khoản');
  };
  $('forgot').onclick = async () => {
    const email = $('email').value.trim();
    if (!email) return toast('Nhập email trước');
    await run(db.auth.resetPasswordForEmail(email, { redirectTo: location.origin }));
    toast('Đã gửi email đặt lại mật khẩu');
  };
  $('login').onclick = () => { $('auth').hidden = false; $('app').hidden = true; };
  $('guest').onclick = () => { $('auth').hidden = true; $('app').hidden = false; };
  $('logout').onclick = () => run(db.auth.signOut());

  document.querySelector('nav').onclick = (e) => {
    const target = e.target.closest('[data-view]');
    if (target) { view = target.dataset.view; render(); }
  };
  $('search').oninput = $('sort').onchange = render;
  $('files').onchange = async () => { await upload([...$('files').files]); $('files').value = ''; };
  document.body.ondragover = (e) => e.preventDefault();
  document.body.ondrop = (e) => { e.preventDefault(); if (user && e.dataTransfer.files.length) upload([...e.dataTransfer.files]); };
  $('playAll').onclick = () => { const list = visibleSongs(); if (list.length) startQueue(list, shuffle ? list[Math.floor(Math.random() * list.length)].id : list[0].id); };

  $('newPlaylist').onclick = async () => {
    const name = prompt('Tên playlist')?.trim();
    if (!name) return;
    await run(db.from('playlists').insert({ name: name.slice(0, 100) }));
    await load();
  };
  $('renamePlaylist').onclick = async () => {
    const name = prompt('Tên mới', playlists.find((p) => p.id === view).name)?.trim();
    if (!name) return;
    await run(db.from('playlists').update({ name: name.slice(0, 100) }).eq('id', view));
    await load();
  };
  $('deletePlaylist').onclick = async () => {
    if (!confirm('Xóa playlist này? (bài hát vẫn còn trong thư viện)')) return;
    await run(db.from('playlists').delete().eq('id', view));
    view = 'all';
    await load();
  };

  $('play').onclick = togglePlay;
  $('next').onclick = () => step(1);
  $('prev').onclick = () => (audio.currentTime > 3 ? (audio.currentTime = 0) : step(-1));
  $('shuffle').onclick = () => {
    shuffle = !shuffle;
    $('shuffle').classList.toggle('on', shuffle);
    if (shuffle && current()) { queue = shuffled(queue, queue[index]); index = 0; }
    render();
  };
  $('repeat').onclick = () => {
    repeat = { off: 'all', all: 'one', one: 'off' }[repeat];
    $('repeat').textContent = repeat === 'one' ? '🔂' : '🔁';
    $('repeat').classList.toggle('on', repeat !== 'off');
    toast({ off: 'Không lặp', all: 'Lặp danh sách', one: 'Lặp một bài' }[repeat]);
  };
  $('seek').oninput = () => { if (audio.duration) audio.currentTime = ($('seek').value / 1000) * audio.duration; };
  $('volume').oninput = () => (audio.volume = Number($('volume').value));
  $('speed').onchange = () => (audio.playbackRate = Number($('speed').value));
  $('sleep').onchange = () => {
    clearTimeout(sleepTimer);
    const minutes = Number($('sleep').value);
    if (!minutes) return;
    sleepTimer = setTimeout(() => { audio.pause(); $('sleep').value = '0'; }, minutes * 60000);
    toast(`Sẽ dừng sau ${minutes} phút`);
  };
  document.onkeydown = (e) => {
    if ($('app').hidden || $('menu').open || e.target.closest('input,select,button,textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    if (e.code === 'ArrowRight') seekBy(10);
    if (e.code === 'ArrowLeft') seekBy(-10);
  };
  if ('mediaSession' in navigator) {
    const handlers = { play: () => audio.play(), pause: () => audio.pause(), nexttrack: () => step(1), previoustrack: () => step(-1), seekforward: () => seekBy(10), seekbackward: () => seekBy(-10) };
    for (const [action, handler] of Object.entries(handlers)) navigator.mediaSession.setActionHandler(action, handler);
  }
}

function start() {
  if (!cfg.url || !cfg.key) {
    document.body.textContent = 'Thiếu cấu hình: hãy đặt SUPABASE_URL và SUPABASE_KEY (xem README).';
    return;
  }
  db = window.supabase.createClient(cfg.url, cfg.key);
  bind();
  let loadedFor; // undefined = chưa tải lần nào, null = khách
  db.auth.onAuthStateChange((event, session) => {
    // setTimeout: không gọi Supabase trực tiếp bên trong callback này
    setTimeout(async () => {
      user = session?.user || null;
      const id = user?.id || null;
      if (id !== loadedFor) {
        if (loadedFor) { audio.pause(); audio.removeAttribute('src'); queue = []; index = -1; $('nowTitle').textContent = 'Chưa phát bài nào'; $('nowArtist').textContent = ''; $('cover').src = 'icon.svg'; }
        loadedFor = id;
        view = 'all';
        $('auth').hidden = true;
        $('app').hidden = false;
        document.querySelectorAll('[data-member]').forEach((n) => (n.hidden = !user));
        $('login').hidden = !!user;
        await load();
      }
      if (event === 'PASSWORD_RECOVERY') {
        const password = prompt('Nhập mật khẩu mới (ít nhất 6 ký tự)');
        if (password) { await run(db.auth.updateUser({ password })); toast('Đã đổi mật khẩu'); }
      }
    });
  });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
}
start();
