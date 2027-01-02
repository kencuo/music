    { id: 'auto',     label: '自动' },
    { id: 'netease',  label: '网易云' },
    { id: 'joox',     label: 'JOOX' },
    { id: 'bilibili', label: '哔哩' },
    { id: 'tencent',  label: 'QQ音乐' },
    { id: 'kuwo',     label: '酷我' },
    { id: 'apple',    label: 'Apple' },
    { id: 'tidal',    label: 'TIDAL' },
    { id: 'qobuz',    label: 'Qobuz' },
    { id: 'ytmusic',  label: 'YTMusic' },
    { id: 'spotify',  label: 'Spotify' }
  ];
  const AUTO    = ['netease', 'joox', 'tencent', 'kuwo'];  // 聚合模式并发搜这几个
  const DEFAULT = 'auto';

  const LRC_OFFSET = 0;       // 时轴偏移（秒）。词跑快了填正数，慢了填负数
  const LRC_TRANS  = true;    // 有中文翻译时一并显示

  const SRC_KEY = 'jhm-player-source-v1';
  const LRC_KEY = 'jhm-player-lyric-v1';
  const PLAY_MODE_KEY = 'jhm-player-play-mode-v1';
  const QUEUE_KEY = 'jhm-player-queue-v1';
  /* ═══════════════════════════ */

  const W = window.parent || window;
  const D = W.document || document;

  const LABEL = id => ({local:'本机',cloud:'私人音乐库',catalog:'Apple · 打开官方页'})[id] || (SOURCES.find(s => s.id === id) || {}).label || id;

  /* 脚本重载后旧元素还挂在父页面上，但监听器已随旧沙箱失效 → 先清干净再注入 */
  if (typeof W.__jhmCleanup === 'function') { try { W.__jhmCleanup(); } catch (e) {} }
  ['jhm-ball', 'jhm-panel', 'jhm-lrc', 'jhm-style'].forEach(id => {
    const el = D.getElementById(id);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  });

  /* ---------- 样式 ---------- */
  const css = D.createElement('style');
  css.id = 'jhm-style';
  css.textContent = `
  #jhm-ball{position:fixed;right:16px;bottom:96px;z-index:99998;width:42px;height:42px;
    border:1px solid #9c3a2e;color:#9c3a2e;border-radius:50%;background:rgba(247,242,231,.94);
    font-family:"Songti SC",STSong,SimSun,serif;font-size:17px;cursor:grab;touch-action:none;
