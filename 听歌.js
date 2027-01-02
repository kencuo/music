(function () {
  'use strict';

  /* ═══════════ 配置 ═══════════ */
  const API   = 'https://music-api.gdstudio.xyz/api.php';
  const PROXY = '';                       // 留空即可；音频被防盗链挡时才需要填反代
  const BR    = '320';                    // 128 / 192 / 320 / 740 / 999
  const TAG   = /<听个歌吧>([\s\S]*?)<\/听个歌吧>/g;

  /* 音源清单：id 是接口参数，label 是面板里显示的名字。
     官方 2026-06-26 标注的稳定源：netease、joox、bilibili。
     kuwo 已掉出稳定名单，tidal/qobuz/spotify/ytmusic 多半查得到、拿不到链接。 */
  const SOURCES = [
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
    display:flex;align-items:center;justify-content:center;user-select:none;opacity:.62;
    box-shadow:0 2px 8px rgba(80,60,30,.2);transition:opacity .3s,transform .3s}
  #jhm-ball:hover{opacity:1;transform:scale(1.09)}
  #jhm-ball.jhm-dragging{cursor:grabbing;transition:none;transform:none}
  #jhm-ball.playing{opacity:1;animation:jhmPulse 2.4s ease-in-out infinite}
  @keyframes jhmPulse{0%,100%{box-shadow:0 2px 8px rgba(156,58,46,.28)}50%{box-shadow:0 2px 16px rgba(156,58,46,.6)}}

  /* ── 悬浮词条：跟着圆球走，三行，居中那行是当前句 ── */
  #jhm-lrc{position:fixed;z-index:99997;display:none;pointer-events:none;box-sizing:border-box;
    height:72px;overflow:hidden;padding:0 13px;
    font-family:"Songti SC","Noto Serif SC",STSong,SimSun,serif;
    background:rgba(247,242,231,.6);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);
    -webkit-mask-image:linear-gradient(180deg,transparent,#000 27%,#000 73%,transparent);
    mask-image:linear-gradient(180deg,transparent,#000 27%,#000 73%,transparent)}
  #jhm-lrc.on{display:block}
  #jhm-lrc.at-left{text-align:right;border-right:1px solid rgba(156,58,46,.5)}
  #jhm-lrc.at-right{text-align:left;border-left:1px solid rgba(156,58,46,.5)}
  #jhm-lrc.at-top{text-align:center;border-bottom:1px solid rgba(156,58,46,.5)}
  .jhm-lrc-in{position:relative;transition:transform .45s cubic-bezier(.4,0,.2,1);will-change:transform}
  .jhm-lrc-l{font-size:12.5px;line-height:1.5;padding:2px 0;letter-spacing:.02em;
    color:rgba(92,81,69,.55);transition:color .35s,opacity .35s}
  .jhm-lrc-l.on{color:#9c3a2e;font-weight:600}
  .jhm-lrc-l .tr{display:block;font-size:.85em;font-weight:400;color:rgba(120,105,80,.8);margin-top:1px}
  @media (prefers-reduced-motion:reduce){.jhm-lrc-in{transition:none}}

  #jhm-panel{position:fixed;right:16px;bottom:148px;z-index:99999;width:326px;max-width:calc(100vw - 32px);
    font-family:"Songti SC","Noto Serif SC",STSong,SimSun,serif;color:#3a332b;
    background:linear-gradient(158deg,#f8f4ea,#f1ebdd 55%,#e9e0cf);
    border:1px solid #c9bda5;box-shadow:0 4px 18px rgba(80,60,30,.24);
    display:none;overflow:hidden}
  #jhm-panel.on{display:block;animation:jhmIn .38s cubic-bezier(.4,0,.2,1) both}
  @keyframes jhmIn{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}
  #jhm-panel:before{content:"";position:absolute;inset:6px;border:1px solid rgba(152,131,96,.3);pointer-events:none;z-index:3}

  .jhm-hd{text-align:center;padding:12px 0 10px;font-size:1.04em;font-weight:600;
    letter-spacing:.5em;text-indent:.5em;border-bottom:2px double #c8bba1;
    cursor:grab;user-select:none;touch-action:none}
  .jhm-hd.jhm-dragging{cursor:grabbing}
  .jhm-sr{display:flex;gap:7px;padding:11px 15px 7px}
  .jhm-sr input{flex:1;min-width:0;background:rgba(255,253,247,.75);border:1px solid #cdc0a8;
    padding:6px 9px;font-family:inherit;font-size:.88em;color:#3a332b;outline:none;transition:border-color .25s}
  .jhm-sr input:focus{border-color:#9c3a2e}
  .jhm-sr button{flex:none;background:none;border:1px solid #9c3a2e;color:#9c3a2e;
    padding:0 12px;font-family:inherit;font-size:.86em;cursor:pointer;transition:background .25s,color .25s}
  .jhm-sr button:hover{background:#9c3a2e;color:#f8f4ea}

  .jhm-sec{display:flex;align-items:center;justify-content:space-between;gap:10px;
    padding:2px 15px 0;font-size:.72em;color:#9a8a6d;letter-spacing:.16em}
  .jhm-pick{display:flex;align-items:center;gap:5px;letter-spacing:.1em;flex:none}
  .jhm-pick select{font-family:inherit;font-size:1.06em;color:#7a6a4e;background:transparent;
    border:0;border-bottom:1px solid #c8bba1;padding:1px 14px 1px 2px;outline:none;cursor:pointer;
    letter-spacing:.06em;-webkit-appearance:none;appearance:none;
    background-image:linear-gradient(45deg,transparent 50%,#a5977c 50%),linear-gradient(135deg,#a5977c 50%,transparent 50%);
    background-position:calc(100% - 7px) 60%,calc(100% - 3px) 60%;
    background-size:4px 4px,4px 4px;background-repeat:no-repeat;transition:color .25s,border-color .25s}
  .jhm-pick select:hover,.jhm-pick select:focus{color:#9c3a2e;border-bottom-color:#9c3a2e}
  .jhm-pick select option{background:#f6f1e5;color:#3a332b}

  .jhm-list{max-height:186px;overflow-y:auto;padding:4px 9px 8px;scrollbar-width:thin}
  .jhm-list::-webkit-scrollbar{width:4px}
  .jhm-list::-webkit-scrollbar-thumb{background:#c6b99f}
  .jhm-row{padding:6px 8px;font-size:.85em;line-height:1.45;cursor:pointer;position:relative;
    border-bottom:1px solid rgba(160,140,105,.16);transition:background .2s;animation:jhmUp .3s ease both}
  .jhm-row:last-child{border-bottom:0}
  .jhm-row:hover{background:rgba(200,180,140,.19)}
  .jhm-row .n{padding-left:11px;padding-right:16px}
  .jhm-row .a{padding-left:11px;font-size:.8em;color:#8d7e63;margin-top:1px}
  .jhm-row.cur .n{color:#9c3a2e;font-weight:600}
  .jhm-row.cur:before{content:"";position:absolute;left:1px;top:11px;width:5px;height:5px;
    background:#9c3a2e;transform:rotate(45deg);animation:jhmBeat 1.6s ease-in-out infinite}
  @keyframes jhmBeat{0%,100%{opacity:.45}50%{opacity:1}}
  @keyframes jhmUp{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
  .jhm-row .x{position:absolute;right:6px;top:7px;color:#b3a68c;font-size:.9em;padding:0 3px;opacity:0;transition:opacity .2s,color .2s}
  .jhm-row:hover .x{opacity:1}
  .jhm-row .x:hover{color:#9c3a2e}
  .jhm-tag{color:#a5977c;letter-spacing:.06em}
  .jhm-tag:before{content:"　·　"}

  .jhm-ft{border-top:1px solid #c8bba1;padding:9px 15px 6px;background:rgba(240,233,219,.5)}
  .jhm-now{font-size:.83em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#5c5145;min-height:1.2em}
  .jhm-bar{height:2px;background:rgba(160,140,105,.3);margin:7px 0 6px;cursor:pointer;position:relative}
  .jhm-bar i{display:block;height:100%;width:0;background:#9c3a2e;transition:width .25s linear}
  .jhm-time{display:flex;justify-content:space-between;font-size:.7em;color:#9a8a6d;letter-spacing:.06em;margin:-2px 0 5px;font-variant-numeric:tabular-nums}
  .jhm-ctl{display:flex;align-items:center;justify-content:center;gap:17px;padding-bottom:2px}
  .jhm-ctl span{cursor:pointer;color:#6d6154;font-size:.95em;transition:color .25s,transform .25s,opacity .25s;user-select:none}
  .jhm-ctl span:hover{color:#9c3a2e;transform:scale(1.15)}
  .jhm-ctl .pp{font-size:1.1em;color:#9c3a2e}
  .jhm-ctl .play-mode{min-width:1.45em;text-align:center;line-height:1}
  .jhm-ctl .muted{opacity:.35}
  .jhm-src{text-align:center;font-size:.62em;color:#a5977c;letter-spacing:.1em;padding:3px 0 8px}
  .jhm-tip{padding:14px 15px;font-size:.82em;color:#9a8a6d;text-align:center;line-height:1.7}`;
  css.textContent += `
:is(#jhm-panel,#jhm-ball,#jhm-lrc){--paper:#fbf6eb;--ink:#42382e;--dim:#796955;--accent:#a04130;--line:#dfd2bc;--wash:#f3eada;--on:#fffaf0;color:var(--ink);background:var(--paper);border-color:var(--line);text-shadow:none}
:is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone="jade"]{--paper:#f2f8f4;--ink:#213e39;--dim:#536f68;--accent:#216958;--line:#c7ddd3;--wash:#e2efe8}
:is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone="night"]{--paper:#222630;--ink:#f5ebdd;--dim:#bec1cc;--accent:#efbf86;--line:#454956;--wash:#2d323e;--on:#232633;color-scheme:dark}
#jhm-ball{color:var(--accent);opacity:.94;box-shadow:0 3px 16px #17132226,inset 0 0 0 3px var(--paper),inset 0 0 0 4px var(--line);animation:none!important}
#jhm-ball.playing{border-color:var(--accent)}
#jhm-lrc{background:color-mix(in srgb,var(--paper) 86%,transparent);border-radius:8px}
#jhm-lrc .jhm-lrc-l{font-size:var(--lysize);color:var(--dim)}
#jhm-lrc .on{color:var(--accent)}
#jhm-lrc .tr{color:var(--dim)}
#jhm-panel{width:354px;max-width:calc(100vw - 24px);max-height:calc(100dvh - 28px);overflow-y:auto;border-radius:17px;box-shadow:0 14px 48px #16132229,0 2px 6px #16132212;font-size:15px;line-height:1.45;box-sizing:border-box;overscroll-behavior:contain}
#jhm-panel:before{display:none}
#jhm-panel *{box-sizing:border-box;text-shadow:none}
#jhm-panel [hidden]{display:none!important}
#jhm-panel :is(button,input,select){font:inherit;box-shadow:none!important;text-shadow:none!important;color:var(--ink);background:transparent;border:0!important;margin:0;min-width:0;width:auto;height:auto;padding:6px;cursor:pointer;border-radius:8px}
#jhm-panel :is(button,select):hover{background:var(--wash);color:var(--accent)}
#jhm-panel :focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
#jhm-panel .jhm-hd{font-size:21px;letter-spacing:.18em;text-indent:0;text-align:left;padding:15px 18px 12px;border:0;margin-right:106px;display:flex;align-items:center;gap:10px}
#jhm-panel .jhm-hd:before{content:"♫";display:grid;place-items:center;width:25px;height:29px;font:17px Georgia;background:var(--accent);color:var(--on);border-radius:7px 3px;transform:rotate(-5deg)}
#jhm-panel .tools{position:absolute;right:12px;top:12px;font-size:13px;display:flex;align-items:center;gap:4px}
#jhm-panel .tools button{color:var(--dim);min-height:34px}
#jhm-panel #jhm-close{font:21px Arial;width:34px}
#jhm-panel .jhm-sr{margin:0 16px;padding:4px;background:var(--wash);border-radius:12px;align-items:center}
#jhm-panel #jhm-kw{font-size:16px;padding:6px 9px;cursor:text;width:0;flex:1}
#jhm-kw::placeholder{color:var(--dim);opacity:.9;font-size:14px}
#jhm-panel #jhm-go,#jhm-panel #jhm-pp,#jhm-panel button[aria-pressed=true]{background:var(--accent);color:var(--on)}
#jhm-panel #jhm-go{font-size:14px;padding:7px 15px}
#jhm-panel .jhm-sec{padding:8px 17px 4px;color:var(--dim);font-size:13px;letter-spacing:.04em}
#jhm-panel #jhm-lbl{font-weight:bold;color:var(--accent)}
#jhm-panel #jhm-sel{appearance:auto;-webkit-appearance:auto;font-size:13px;padding:5px 0}
#jhm-panel option{color:var(--ink);background:var(--paper)}
#jhm-panel .jhm-list{height:clamp(102px,24dvh,204px);max-height:none;padding:0 10px 6px;counter-reset:song;overscroll-behavior:contain;scrollbar-color:var(--line) transparent}
#jhm-panel .jhm-tip{padding:22px 5px;color:var(--dim);font-size:14px;line-height:2}
#jhm-panel .jhm-row{counter-increment:song;border:0;border-radius:9px;padding:7px 34px 7px 28px;font-size:15px;animation:none;overflow-wrap:anywhere}
#jhm-panel .jhm-row:before{content:counter(song,decimal-leading-zero);position:absolute;top:17px;left:9px;font:11px Georgia;color:var(--dim)}
#jhm-panel .jhm-row:is(.cur,:hover){background:var(--wash)}
#jhm-panel .jhm-row.cur:before{content:"♪";font-size:16px;width:auto;height:auto;background:none;transform:none;color:var(--accent);animation:none}
#jhm-panel .jhm-row.cur .n,#jhm-panel .jhm-ctl span:hover{color:var(--accent)}
#jhm-panel .jhm-row .x{opacity:1;color:var(--dim);padding:9px;right:1px;top:3px}
#jhm-panel :is(.a,.jhm-tag,.jhm-time,.jhm-src){color:var(--dim)}
#jhm-panel .jhm-ft{border-color:var(--line);background:var(--wash);padding:12px 18px 7px}
#jhm-panel .jhm-now{text-align:center;font-size:14px;color:var(--ink)}
#jhm-panel .jhm-bar{height:4px;border-radius:4px;background:var(--line);margin:12px 0 6px}
#jhm-panel .jhm-bar:after{content:"";position:absolute;inset:-7px 0}
#jhm-panel .jhm-bar i{background:var(--accent);border-radius:4px}
#jhm-panel .jhm-ctl{justify-content:space-between;gap:0}
#jhm-panel .jhm-ctl span{display:grid;place-items:center;width:34px;height:36px;color:var(--ink);font-size:17px}
#jhm-panel #jhm-pp{width:44px;height:44px;border-radius:50%;font:19px Arial}
#jhm-panel .jhm-src{font-size:10px;letter-spacing:.04em;padding:6px 0 2px}
#jhm-panel #jhm-prefs{padding:4px 17px 15px;font-size:14px}
#jhm-prefs>div,#jhm-prefs label{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:9px 0;border-bottom:1px solid var(--line)}
#jhm-panel #jhm-prefs button,#jhm-panel #jhm-sign{background:var(--wash);padding:8px 10px}
#jhm-panel #jhm-prefs button[aria-pressed=true]{background:var(--accent)}
#jhm-panel #jhm-sign{width:65px;text-align:center}
#jhm-panel #jhm-size{width:45%;accent-color:var(--accent)}
#jhm-panel #jhm-save{font-size:12px;color:var(--dim);border:0}
#jhm-panel.editing :is(.jhm-sr,.jhm-sec,.jhm-list,.jhm-ft){display:none}
@media(prefers-reduced-motion:reduce){#jhm-panel.on{animation:none}}
`;
  css.textContent += `
#jhm-panel .jhm-hd{margin-right:142px;padding:16px 18px;font-size:20px}
#jhm-panel .jhm-hd:before{content:"曲";font:16px serif;height:26px;width:23px}
#jhm-panel .jhm-hd{letter-spacing:.15em}
#jhm-panel .jhm-hd:before{content:"♪";font:19px Georgia}
#jhm-panel .tools{top:12px;right:10px}
#jhm-panel .tools button{display:grid;place-items:center}
#jhm-panel svg{width:19px;height:19px;pointer-events:none;display:block}
#jhm-panel #jhm-sleep{color:var(--accent);font:13px system-ui;min-width:34px}
#jhm-panel #jhm-snooze{position:absolute;z-index:6;right:12px;top:51px;padding:7px;background:var(--paper);border:1px solid var(--line);border-radius:13px;box-shadow:0 6px 24px #0002;font-size:13px}
#jhm-panel #jhm-snooze button{display:block;text-align:left;padding:9px 18px;width:100%}
#jhm-panel .jhm-sec{gap:2px;padding:7px 13px 3px}
#jhm-panel .jhm-pick{margin-left:auto;gap:1px}
#jhm-panel .jhm-sec button{font-size:13px;color:var(--dim);white-space:nowrap}
#jhm-panel .jhm-sec button.active{color:var(--accent);font-weight:600}
#jhm-panel .jhm-list{height:clamp(118px,26dvh,225px);scrollbar-width:none}
#jhm-panel .jhm-list::-webkit-scrollbar{display:none}
#jhm-panel .jhm-row{padding:9px 68px 9px 26px}
#jhm-panel .jhm-row :is(.n,.a){overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding-right:0}
#jhm-panel .jhm-row .x,#jhm-panel .jhm-row .star{position:absolute;top:50%;transform:translateY(-50%);width:32px;height:39px;display:grid;place-items:center;padding:0;color:var(--dim)}
#jhm-panel .jhm-row .star{right:34px}
#jhm-panel .jhm-row .star svg{width:16px}
#jhm-panel .jhm-row .star.liked{color:var(--accent)}
#jhm-panel .liked svg{fill:currentColor}
#jhm-panel .jhm-row .x svg{width:14px;opacity:.72}
#jhm-panel .jhm-ft{padding:12px 19px 9px}
#jhm-panel .jhm-ctl{justify-content:space-around;gap:6px}
#jhm-panel .jhm-ctl span{width:40px;height:40px}
#jhm-panel #jhm-pp{width:46px;height:46px;box-shadow:0 3px 10px #0001}
#jhm-panel #jhm-pp svg{width:22px;height:22px;fill:currentColor}
#jhm-panel .jhm-bar{margin:13px 0 7px}
#jhm-panel .jhm-time{font:11px system-ui;font-variant-numeric:tabular-nums;margin-bottom:0}
#jhm-panel #jhm-credit{font-size:11px}
#jhm-panel #jhm-undo{position:absolute;bottom:12px;left:50%;transform:translateX(-50%);background:var(--ink);color:var(--paper);white-space:nowrap;z-index:7;padding:9px 17px;font-size:13px;border-radius:22px}
#jhm-panel .jhm-now:empty:after{content:"点一首歌，听一会儿"}
#jhm-panel #jhm-kw{min-height:34px}
#jhm-panel .jhm-sr{border:1px solid var(--line)}
#jhm-panel .jhm-sr:focus-within{border-color:var(--accent)}
#jhm-panel #jhm-kw:focus{outline:none}
@media(max-width:365px){#jhm-panel .jhm-sec{padding-inline:7px}#jhm-panel #jhm-sel{max-width:74px}#jhm-panel .jhm-hd{margin-right:130px}}
`;
  const engineCut = Array.from({length:36},(_,i)=>
    `<ellipse cx="30" cy="30" rx="10.2" ry="26" transform="rotate(${i*5} 30 30)"/>`).join('');
  const crest=`<svg class="nc-crest" viewBox="0 0 60 60" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".46">
    <circle cx="30" cy="30" r="29"/><circle cx="30" cy="30" r="27.5" stroke-dasharray=".65 1.4"/>
    ${engineCut}<circle cx="30" cy="30" r="11" fill="var(--paper)"/>
    <path d="M30 20Q31 29 38 30Q31 31 30 40Q29 31 22 30Q29 29 30 20" fill="currentColor"/></svg>`;
  css.textContent+=`
  :is(#jhm-panel,#jhm-lrc,#jhm-ball)[data-tone=paper]{--paper:#fffefd;--wash:#f4edf0;--ink:#473b42;--dim:#75636b;--line:#e4d9db;--accent:#925569;--on:#ffffff;--metal:#a0727d;--glow:#f9f1f1;--gem:#f3dfe4;color-scheme:light}
  :is(#jhm-panel,#jhm-lrc,#jhm-ball)[data-tone=jade]{--paper:#f0f7ff;--wash:#dcebf9;--ink:#2d455f;--dim:#526985;--line:#c6d9ed;--accent:#395e8b;--on:#ffffff;--metal:#5e80aa;--glow:#d7e9fc;--gem:#c3dcf6;color-scheme:light}
  :is(#jhm-panel,#jhm-lrc,#jhm-ball)[data-tone=night]{--paper:#fff9e2;--wash:#fbeec4;--ink:#523e2a;--dim:#756044;--line:#e9d9aa;--accent:#865820;--on:#ffffff;--metal:#a67934;--glow:#ffefb7;--gem:#f8df93;color-scheme:light}
  #jhm-panel{width:362px;border-radius:15px;border:1px solid color-mix(in srgb,var(--metal) 54%,var(--paper));background:radial-gradient(ellipse at 0 0,var(--glow),transparent 45%),var(--paper);box-shadow:0 16px 55px #10131938,0 3px 8px #10131914;scrollbar-width:none;font-family:"Songti SC",SimSun,serif}
  #jhm-panel .jhm-hd{padding:20px 0 18px 19px;margin-right:117px;gap:11px;letter-spacing:0;white-space:nowrap}
  #jhm-panel .jhm-hd:before{display:none}
  #jhm-panel svg.nc-crest{width:47px;height:47px;color:var(--metal);flex:none}
  #jhm-panel .nc-title{font:italic 30px/.99 "Baskerville","Times New Roman",serif;letter-spacing:-1.15px}
  #jhm-panel .nc-title small{display:block;margin:7px 0 0 2px;font:10px/1.2 Georgia,serif;letter-spacing:3px;color:var(--metal)}
  #jhm-panel .tools{top:26px;right:13px;gap:1px}
  #jhm-panel .tools button{color:var(--dim);padding:6px;min-width:30px}
  #jhm-panel .tools svg{width:17px;height:17px;stroke-width:1.45}
  #jhm-panel #jhm-snooze{top:64px}
  #jhm-panel .jhm-sr{margin:0 21px;background:transparent;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:0 0 5px;gap:6px}
  #jhm-panel .jhm-sr svg{width:16px;color:var(--dim);stroke-width:1.5}
  #jhm-panel #jhm-kw{padding:4px 2px;font-size:16px}
  #jhm-panel #jhm-kw::placeholder{font-size:13px;color:var(--dim)}
  #jhm-panel #jhm-go{border:1px solid var(--line)!important;background:transparent;color:var(--accent);padding:5px 13px;border-radius:18px;font-size:13px}
  #jhm-panel #jhm-go:hover{background:var(--wash)}
  #jhm-panel .jhm-sec{padding:10px 20px 7px;gap:12px}
  #jhm-panel .jhm-sec button{padding:6px 1px;border-radius:0;letter-spacing:1px}
  #jhm-panel .jhm-sec button.active{box-shadow:inset 0 -1px var(--metal)!important}
  #jhm-panel #jhm-sel{font-size:12px;color:var(--dim)}
  #jhm-panel .jhm-list{padding:0 12px;height:232px}
  #jhm-panel .jhm-row{height:58px;padding:8px 67px 7px 30px;border-radius:6px}
  #jhm-panel .jhm-row .a{font-size:12px;margin-top:2px}
  #jhm-panel .jhm-row:before{font:italic 13px Georgia;top:20px;left:10px;color:var(--dim)}
  #jhm-panel .jhm-row.cur:before{content:"";width:13px;height:14px;top:22px;background:linear-gradient(var(--metal) 0 0) 0 50%/2px 6px,linear-gradient(var(--metal) 0 0) 5px 50%/2px 14px,linear-gradient(var(--metal) 0 0) 10px 50%/2px 9px;background-repeat:no-repeat}
  #jhm-panel .jhm-row.cur{background:linear-gradient(95deg,var(--wash),color-mix(in srgb,var(--wash) 40%,transparent))}
  #jhm-panel .jhm-row svg{stroke-width:1.45}
  #jhm-panel .jhm-row .x{opacity:.65}
  #jhm-panel .jhm-ft{margin:9px 20px 0;padding:15px 0 13px;background:transparent;border-color:var(--line);position:relative}
  #jhm-panel .jhm-ft:before{content:"✧";font:15px/15px Georgia;color:var(--metal);background:var(--paper);position:absolute;left:50%;top:-8px;transform:translateX(-50%);padding:0 10px}
  #jhm-panel .jhm-now{letter-spacing:1px;font-size:15px}
  #jhm-panel .jhm-bar{height:2px;background:var(--line)}
  #jhm-panel .jhm-bar i{position:relative}
  #jhm-panel .jhm-bar i:after{content:"";position:absolute;right:-3px;top:-2px;background:var(--accent);width:6px;height:6px;border-radius:50%}
  #jhm-panel .jhm-time{font:11px Georgia;letter-spacing:1px}
  #jhm-panel .jhm-ctl{margin:2px 7px 7px}
  #jhm-panel .jhm-ctl svg{stroke-width:1.45}
  #jhm-panel #jhm-pp{background:linear-gradient(140deg,var(--glow),var(--gem));color:var(--ink);outline:1px solid color-mix(in srgb,var(--metal) 60%,transparent);outline-offset:3px;width:43px;height:43px}
  #jhm-panel #jhm-credit{font:11px/1.4 Georgia,SimSun,serif;letter-spacing:1px}
  #jhm-ball{background:radial-gradient(ellipse at 24% 6%,#ffffff22,transparent 62%),var(--gem);border:1px solid var(--metal);color:var(--ink);outline:1px dotted var(--metal);outline-offset:-5px;box-shadow:0 3px 14px #0002}
  #jhm-panel #jhm-prefs{padding-inline:21px}
  @media(max-height:690px){#jhm-panel .jhm-list{height:174px}}
  @media(max-height:590px){#jhm-panel .jhm-list{height:116px}#jhm-panel .jhm-hd{padding-block:12px}#jhm-panel .tools{top:18px}}
  @media(max-width:365px){#jhm-panel .nc-title{font-size:24px}#jhm-panel svg.nc-crest{width:34px}#jhm-panel .jhm-hd{padding-left:12px;gap:6px}#jhm-panel .tools{right:6px;top:21px}#jhm-panel .jhm-sec{gap:6px;padding-inline:14px}}
  `;
  css.textContent+=`
  #jhm-panel #jhm-go:hover,#jhm-panel #jhm-prefs button[aria-pressed=true]{background:var(--gem);color:var(--ink)}
  #jhm-panel .jhm-row.cur .n{color:var(--ink)}
  #jhm-panel .jhm-row .star.liked{color:var(--accent)}
  #jhm-panel .jhm-bar{background:var(--line)}
  #jhm-panel .jhm-bar i{background:var(--metal)}
  #jhm-panel #jhm-prefs button[data-tone-id]{padding-inline:7px;font-size:13px}
  `;
  const irisMoon=`<svg class="nc-crest nc-moon" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width=".8">
    <circle cx="32" cy="32" r="29" stroke-dasharray="1 2"/>
    <circle cx="32" cy="32" r="26"/>
    <path fill="currentColor" stroke="none" d="M35 13A19 19 0 1 0 51 39A17 17 0 0 1 35 13"/>
    <ellipse cx="32" cy="32" rx="34" ry="9" transform="rotate(-32 32 32)"/>
    <path fill="currentColor" d="M40 16Q41 25 48 26Q41 27 40 36Q39 27 32 26Q39 25 40 16"/>
    <circle cx="51" cy="15" r="2" fill="#fffcf7"/><circle cx="12" cy="51" r="1.8" fill="currentColor"/>
  </svg>`;
  css.textContent+=`
    :is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone=iris]{
      --paper:#faf8ff;--wash:#ece7fb;--ink:#393352;--dim:#695e80;--line:#dcd5ed;--accent:#705493;--on:white;--metal:#826aa3;--glow:#f2e5fa;--gem:#d9d4f5;color-scheme:light}
    #jhm-panel .jhm-hd svg.nc-moon{display:none}
    #jhm-panel[data-tone=iris] .jhm-hd svg.nc-crest:first-child{display:none}
    #jhm-panel[data-tone=iris] .jhm-hd svg.nc-moon{display:block}
    #jhm-panel[data-tone=iris]{background:radial-gradient(ellipse at 0 0,#e3e4fc,transparent 43%),radial-gradient(ellipse at 100% 10%,#fbe8f6,transparent 32%),linear-gradient(168deg,#faf8ff 52%,#eae9fc);border-color:#c6bedc;box-shadow:inset 0 0 0 2px #ffffff96,0 14px 46px #392e5e32}
    #jhm-panel[data-tone=iris] .jhm-row.cur{background:linear-gradient(105deg,#e2ddf9,#f7e8f7);border-radius:10px}
    #jhm-panel[data-tone=iris] .jhm-ft:before{background:#f4f2fe;content:"·  ✧  ·"}
    #jhm-panel[data-tone=iris] #jhm-pp,#jhm-ball[data-tone=iris]{background:radial-gradient(circle at 32% 18%,#fff 1%,#ede2fc 37%,#c0c1e8);box-shadow:inset 0 0 0 1px white,0 3px 11px #50357b23}
    #jhm-panel[data-tone=iris] #jhm-credit{color:var(--dim)}
    #jhm-panel #jhm-prefs .nc-tones{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
    #jhm-panel #jhm-prefs .nc-tones button{display:flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap}
    #jhm-panel .nc-tones button:before{content:"";display:block;width:11px;height:11px;border:1px solid #0002;border-radius:50%;background:var(--swatch)}
    #jhm-panel .nc-tones button[aria-pressed=true]{outline:1px solid var(--metal);outline-offset:-1px}
  `;
  css.textContent+=`
    #jhm-panel #jhm-more{display:block;width:100%;padding:13px 5px;background:var(--wash);color:var(--accent);font-size:13px}
    #jhm-panel #jhm-more:disabled{color:var(--dim);cursor:default}
    #jhm-panel .jhm-row:not(:has(.star)){padding-right:5px;padding-left:36px}
    #jhm-panel .jhm-row:nth-child(n+100):before{font-size:11px;left:5px}
  `;
  const botanical=[[18,34,10],[37,21,9],[56,36,12],[73,16,7],[79,49,8],[35,54,7]].map(([x,y,r],i)=>
    `<path d="M${x} ${y} Q${x+6} 63 50 96" fill="none" stroke="#487455" stroke-width="1.3"/>
    <path d="M${x+2} ${y+17}q-13-3-14-13q12 1 14 13m0 2q2-15 12-14q-1 9-12 14" fill="#648761"/>
    <g transform="translate(${x} ${y}) scale(${r/10}) rotate(${i*13})">${Array.from({length:8},(_,j)=>`<ellipse rx="3" ry="6" cy="-5" transform="rotate(${j*45})" fill="${i%3===0?'#ffd3b6':'#fffdf0'}"/>`).join('')}<circle r="3.6" fill="#db973a"/></g>`).join('');
  const gallery=`<div class="nc-art" aria-hidden="true"><div class="nc-print"><i class="nc-disc"></i>
    <svg class="nc-vinyl" viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#efab9f"/><circle cx="65" cy="39" r="22" fill="#fff1ce"/>
      <path fill="#c76b6a" d="M0 63Q25 46 46 56T100 43V100H0Z"/><path fill="#8f4b57" d="M0 63Q23 59 52 72T100 65V100H0Z"/>
      <path fill="#543a4b" d="M0 83Q23 86 51 78T100 91V100H0Z"/><path stroke="#713e4d" fill="none" d="M28 27q3-3 6 1q2-4 6-3M41 34q3-2 5 1q2-3 5-2"/>
      <text x="7" y="15" font-size="8" font-family="Georgia" letter-spacing="1" fill="#5c3040">SIDE A</text>
    </svg>
    <svg class="nc-trip" viewBox="0 0 140 90">
      <rect width="140" height="90" fill="#c4e6f1"/><circle cx="95" cy="26" r="14" fill="#fff1be"/>
      <path d="M0 48L52 42L79 48H140V90H0Z" fill="#5895ad"/><path d="M0 43L24 32L48 43L60 51H0" fill="#477e78"/>
      <path fill="#99d8d8" d="M0 54Q52 49 140 58V90H0Z"/><path d="M0 57Q43 57 75 68T140 77V90H0" fill="#fff2cf" stroke="white" stroke-width="3"/>
      <path d="M106 52V32L94 50H112L107 37V52M93 53H115L110 56H98" fill="#fff"/>
      <path stroke="#375b6a" fill="none" d="M59 22q3-3 7 1q3-4 7-2M47 29q3-3 6 1q3-4 6-2"/>
      <path d="M14 86L18 35H28L34 86" fill="ivory"/><path d="M17 46H29L30 55H16M15 66H31L32 75H14M15 34V29L23 22L31 29V34" fill="#d56c55"/>
    </svg>
    <svg class="nc-field" viewBox="0 0 96 82"><rect width="96" height="82" fill="#cadbb4"/>${botanical}</svg></div>
    <div class="nc-details"><small></small><strong></strong><span></span></div></div>`;
  css.textContent+=`
    :is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone=vinyl]{--paper:#fff7f3;--ink:#482d38;--dim:#805962;--line:#e9cfd0;--wash:#f7e5e4;--accent:#963f54;--metal:#a25865;--gem:#efc1bd;--glow:#ffe9dd;--on:white}
    :is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone=trip]{--paper:#f5fbfc;--ink:#194459;--dim:#466779;--line:#bfd8dc;--wash:#deeff1;--accent:#206079;--metal:#397285;--gem:#c5e1ef;--glow:#f6fcff;--on:white}
    #jhm-panel[data-tone=trip]{background:linear-gradient(175deg,#eaf5fb 0%,#f9fcfd 40%,#f3f9fc 100%)}
    #jhm-panel[data-tone=trip] .jhm-row.cur{background:linear-gradient(100deg,#e1f0f7,#edf6fa)}
    :is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone=field]{--paper:#fbfbf1;--ink:#354937;--dim:#586953;--line:#d4ddc6;--wash:#eaf0de;--accent:#506843;--metal:#637657;--gem:#cedfb9;--glow:#fff7e7;--on:white}
    #jhm-panel .nc-art,#jhm-panel .nc-print>*{display:none}
    #jhm-panel.nc-gallery .nc-crest,#jhm-panel.nc-gallery .nc-title small{display:none}
    #jhm-panel.nc-gallery .jhm-hd{padding:15px 20px 11px;margin-right:128px}
    #jhm-panel.nc-gallery .nc-title{font-size:26px}
    #jhm-panel.nc-gallery .tools{top:11px}
    #jhm-panel.nc-gallery .jhm-list{height:174px}
    #jhm-panel.nc-gallery:not(.editing) .nc-art{display:flex;align-items:center;gap:17px;margin:5px 17px 10px;min-height:114px;border-radius:11px;position:relative}
    #jhm-panel .nc-print{position:relative;flex:none}
    #jhm-panel .nc-details{display:grid;gap:5px;min-width:0;flex:1}
    #jhm-panel .nc-details small{font:10px Georgia;letter-spacing:1.7px;color:var(--accent)}
    #jhm-panel .nc-details strong{font:600 17px/1.4 "Songti SC",SimSun,serif;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
    #jhm-panel .nc-details span{font-size:13px;color:var(--dim);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    #jhm-panel[data-tone=vinyl] .nc-art{background:linear-gradient(125deg,#f0d8d6,#f9e8df);padding:12px}
    #jhm-panel[data-tone=vinyl] .nc-print{width:126px;height:90px}
    #jhm-panel[data-tone=vinyl] .nc-print .nc-disc{display:block;position:absolute;right:0;top:2px;width:86px;height:86px;border-radius:100%;background:radial-gradient(circle,#fff 2%,#e8a497 3% 31%,transparent 32%),repeating-radial-gradient(circle,transparent 0 2px,#0005 2px 3px),repeating-conic-gradient(#28232a,#625962 25deg,#241f27 68deg,#241f27 110deg,#28232a 180deg);box-shadow:0 4px 7px #39161b36;animation:nc-spin 7s linear infinite paused}
    #jhm-panel[data-tone=vinyl].nc-playing .nc-print .nc-disc{animation-play-state:running}
    @keyframes nc-spin{to{transform:rotate(360deg)}}
    #jhm-panel[data-tone=vinyl] svg.nc-vinyl{display:block;position:relative;width:90px;height:90px;box-shadow:1px 3px 8px #48222b44;border-radius:3px}
    #jhm-panel[data-tone=trip] .nc-art{border:1px solid var(--line);background:#fffcf2;flex-direction:row-reverse;padding:9px 10px 9px 14px;gap:12px;border-radius:5px}
    #jhm-panel[data-tone=trip] .nc-print{width:45%;border-left:1px dashed #a3bdc3;padding-left:10px}
    #jhm-panel[data-tone=trip] svg.nc-trip{display:block;width:100%;height:auto}
    #jhm-panel[data-tone=trip] .nc-print:after{display:block;content:"";margin-top:6px;height:9px;background:repeating-linear-gradient(90deg,#446170 0 1px,transparent 1px 3px,#446170 3px 5px,transparent 5px 7px,#446170 7px 8px,transparent 8px 12px)}
    #jhm-panel[data-tone=field] .nc-art{background:linear-gradient(110deg,#e4ead5,transparent);padding:7px 13px;gap:23px}
    #jhm-panel[data-tone=field] .nc-print{transform:rotate(-6deg);background:#fffffc;padding:5px 5px 15px;box-shadow:0 3px 8px #475b3430}
    #jhm-panel[data-tone=field] .nc-print:before{content:"";position:absolute;top:-4px;left:27%;width:46%;height:14px;background:#ead0a6a8;transform:rotate(10deg)}
    #jhm-panel[data-tone=field] svg.nc-field{display:block;width:92px;height:auto}
    #jhm-panel.nc-gallery .jhm-ft{padding:9px 0 8px}
    #jhm-panel.nc-gallery .jhm-ft:before{display:none}
    #jhm-panel.nc-gallery .jhm-now{font-size:13px}
    #jhm-panel.nc-gallery .jhm-now.nc-repeat{display:none}
    @media(max-height:720px){#jhm-panel.nc-gallery .jhm-list{height:116px}}
    @media(max-width:350px){#jhm-panel.nc-gallery:not(.editing) .nc-art{margin-inline:10px;gap:9px;padding-inline:8px}#jhm-panel[data-tone=vinyl] .nc-print{width:111px}#jhm-panel .nc-details strong{font-size:15px}}
    @media(prefers-reduced-motion:reduce){#jhm-panel .nc-disc{animation:none!important}}
  `;
  const duetArt=`<svg class="nc-swan" viewBox="0 0 120 100" aria-hidden="true">
  <g fill="none" stroke="#aab0b5" stroke-width=".8"><ellipse cx="60" cy="81" rx="54" ry="6"/><ellipse cx="54" cy="84" rx="38" ry="7" stroke-dasharray="11 5 15 8"/>
  <path fill="#fff" stroke="#69727c" stroke-width="1.2" d="M9 49Q31 63 60 60C83 57 65 35 76 21Q86 9 97 22L107 29L92 28Q79 22 85 40C91 58 98 76 65 80Q27 82 9 49Z"/>
  <path fill="#f3f5f8" d="M17 39Q34 51 54 48Q71 45 75 64C65 78 41 76 27 65Q41 70 45 68Q21 65 17 39Z"/>
  <path d="M22 47Q40 63 57 57M25 54Q42 67 59 63M33 63Q48 70 58 68"/>
  <path fill="#41454c" d="M96 22L107 29L94 27Z"/><circle cx="91" cy="21" r="1.3" fill="#222"/>
  <path fill="#9da6b0" d="M38 7Q39 17 46 17Q39 18 38 27Q37 18 30 17Q37 16 38 7M54 22l2 5 4 1-4 1-2 5-1-5-4-1 4-1z"/></g></svg>
  <svg class="nc-blue" viewBox="0 0 330 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <rect width="330" height="112" fill="#e4f1ff"/><circle cx="263" cy="38" r="26" fill="#fffefa"/>
  <path fill="#accef1" d="M0 77Q46 63 112 72T230 60L306 33L330 41V112H0"/>
  <path fill="#6097d4" d="M0 90L211 84L330 58V112H0Z"/><path fill="#305fa2" d="M0 97Q87 88 166 95T330 85V112H0"/>
  <path stroke="#fff" fill="none" d="M179 103h35m10-4h70m-38 6h15m-63-16h18m35-6h48"/>
  <path fill="white" d="M238 86V35L214 85ZM242 85V47L260 85Z"/><path fill="#1c3971" d="M211 88H265L258 94H220Z"/>
  <path stroke="#3268ac" fill="none" d="M185 19q4-2 8 3q2-6 9-6M172 29q4-2 6 2q2-4 6-4"/></svg>
  <svg class="nc-snow" viewBox="0 0 110 110" aria-hidden="true">
  <g fill="none" stroke="#647b94"><circle cx="55" cy="55" r="51" stroke-dasharray="1 4"/><circle cx="55" cy="55" r="44" stroke="#afbdcd"/>
  ${Array.from({length:6},(_,i)=>`<g transform="rotate(${60*i} 55 55)"><path d="M55 55V13M45 22l10 9 10-9M47 31l8 8 8-8M55 48l-7-7 7-6 7 6z"/><path fill="#fff" d="M55 9l3 7-3 6-3-6z"/><circle cx="72" cy="26" r="2" fill="#fff"/></g>`).join('')}</g></svg>`;
  css.textContent+=`
    :is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone=swan]{--paper:#fff;--wash:#f4f5f6;--ink:#23252a;--dim:#646971;--line:#dfe1e5;--accent:#41464e;--metal:#767e88;--gem:#e4e7ea;--glow:#fff;--on:white}
    :is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone=blue]{--paper:#fff;--wash:#edf4ff;--ink:#112e60;--dim:#455e81;--line:#d2e1f5;--accent:#2056a4;--metal:#3966ab;--gem:#bcdafe;--glow:#fff;--on:white}
    :is(#jhm-panel,#jhm-ball,#jhm-lrc)[data-tone=snow]{--paper:#ffffff;--wash:#eaf3fd;--ink:#283848;--dim:#536375;--line:#dbe2eb;--accent:#326598;--metal:#59799b;--gem:#c4defa;--glow:#f5f8fc;--on:white}
    #jhm-panel[data-tone=swan] .nc-print{width:36%}
    #jhm-panel[data-tone=swan] svg.nc-swan,#jhm-panel[data-tone=snow] svg.nc-snow{display:block;width:100%;height:auto}
    #jhm-panel[data-tone=swan] .nc-art{border-block:1px solid var(--line);border-radius:0}
    #jhm-panel[data-tone=swan] #jhm-pp{background:#32353a;color:white}
    #jhm-panel[data-tone=blue] .nc-art{isolation:isolate;overflow:hidden;align-items:flex-start;padding:14px 15px}
    #jhm-panel[data-tone=blue] .nc-print,#jhm-panel[data-tone=blue] svg.nc-blue{display:block;position:absolute;inset:0;width:100%;height:100%;z-index:-1}
    #jhm-panel[data-tone=blue] .nc-details{max-width:57%;gap:3px}
    #jhm-panel[data-tone=blue] .nc-details strong{-webkit-line-clamp:1}
    #jhm-panel[data-tone=blue] .nc-details span{color:var(--ink);width:fit-content;max-width:100%;padding:0 4px;background:#ffffffaa;border-radius:3px}
    #jhm-panel[data-tone=snow] .nc-art{background:radial-gradient(ellipse at 80% 0,#fff,transparent 55%),linear-gradient(135deg,#e1efff,#eaf3ff 52%,#e5e9ef);flex-direction:row-reverse;padding:7px 15px}
    #jhm-panel[data-tone=snow] .nc-print{width:32%}
    #jhm-panel .jhm-sec{gap:8px;padding-inline:15px}
    #jhm-panel #jhm-sel{max-width:75px}
    #jhm-panel #nc-bond{height:232px;overflow:auto;margin:0 14px;font-size:13px;scrollbar-width:thin;overscroll-behavior:contain}
    #jhm-panel.nc-gallery #nc-bond{height:174px}
    #jhm-panel.editing #nc-bond,#jhm-panel.nc-bond-open .jhm-list{display:none}
    #jhm-panel #nc-bond button{min-height:34px;color:var(--accent);font-size:13px;overflow-wrap:anywhere}
    #jhm-panel #nc-bond .nc-actions{display:flex;justify-content:space-evenly;gap:5px;margin-block:5px}
    #jhm-panel #nc-bond .nc-actions button{background:var(--wash);flex:1;padding-inline:3px}
    #jhm-panel #nc-bond .nc-mark{display:flex;align-items:center;border-top:1px solid var(--line)}
    #jhm-panel #nc-bond .nc-mark button:first-child{flex:1;text-align:left}
    #jhm-panel #nc-bond .nc-info{color:var(--dim);font-size:12px;overflow-wrap:anywhere}
    @media(max-height:720px){#jhm-panel.nc-gallery #nc-bond{height:116px}}
    @media(max-width:355px){#jhm-panel .jhm-sec{gap:4px;padding-inline:10px}#jhm-panel #jhm-sel{max-width:60px}#jhm-panel .jhm-sec button{letter-spacing:0}}
  `;
  css.textContent+=`
  #jhm-panel.nc-whisper .jhm-sr,#jhm-panel.nc-whisper .nc-art,#jhm-panel.nc-whisper .jhm-sec{display:none!important}
  #jhm-panel.nc-whisper #nc-bond{height:clamp(265px,50dvh,390px);display:flex;flex-direction:column;gap:6px;margin:0 16px;padding:2px 0 5px;overflow:auto}
  #jhm-panel.nc-whisper #nc-bond>*{flex:none}
  #jhm-panel #nc-bond .nc-wh-head{display:flex;align-items:center;gap:4px;border-bottom:1px solid var(--line)}
  #jhm-panel .nc-wh-head strong{flex:1;min-width:0;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #jhm-panel.nc-whisper #nc-bond .nc-talk{flex:1;min-height:76px;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain;padding:3px}
  #jhm-panel #nc-bond .nc-line{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--wash);border-radius:3px 14px 14px;padding:9px 12px;line-height:1.65;max-width:92%;width:fit-content;font-size:14px;margin:5px 0 8px}
  #jhm-panel #nc-bond .nc-mine{margin-left:auto;border-radius:14px 3px 14px 14px;background:var(--accent);color:var(--on)}
  #jhm-panel #nc-bond .nc-compose{display:flex;gap:6px;align-items:center}
  #jhm-panel #nc-bond .nc-compose textarea{display:block;flex:1;width:0;min-width:0;height:43px;min-height:43px;resize:none;border:1px solid var(--line);border-radius:10px;color:var(--ink);font-family:inherit;line-height:1.3;font-size:16px;background:var(--paper);padding:8px;box-shadow:none}
  #jhm-panel #nc-bond .nc-compose button{background:var(--accent);color:var(--on);padding-inline:12px}
  #jhm-panel #nc-bond .nc-consent{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:12px;cursor:pointer}
  #jhm-panel #nc-bond .nc-consent input{appearance:auto;width:15px;height:15px;padding:0;accent-color:var(--accent)}
  #jhm-panel #nc-bond button:disabled{opacity:.55;cursor:default}
  #jhm-panel #nc-bond .nc-entry{background:var(--accent);color:var(--on);width:100%;margin:4px 0}
  #jhm-panel.nc-whisper #nc-bond .nc-actions{margin:0}
  `;
  const miniatures=`
  <svg class="nc-pearl" viewBox="0 0 120 100" aria-hidden="true">
    <defs><radialGradient id="nc-pearl-shine" cx=".32" cy=".27" r=".78"><stop stop-color="white"/><stop offset=".4" stop-color="#fff9fc"/><stop offset=".72" stop-color="#ddd3e1"/><stop offset=".9" stop-color="#c8a4b3"/><stop offset="1" stop-color="#f7e4da"/></radialGradient></defs>
    <ellipse cx="60" cy="86" rx="44" ry="4" fill="#eee3e4"/>
    <g stroke="#aa7984" stroke-width=".9" fill="#fff2ee">
    ${Array.from({length:9},(_,i)=>`<path transform="rotate(${(i-4)*15} 60 66)" d="M60 67Q44 30 53 17Q60 10 67 17Q76 30 60 67Z"/>`).join('')}
    <path fill="#e8c7c8" d="M11 62Q58 44 109 62Q66 103 11 62Z"/>
    <circle cx="60" cy="55" r="16" fill="url(#nc-pearl-shine)"/>
    <path d="M10 62Q59 79 110 62Q108 71 97 73Q90 81 81 80Q73 86 65 84Q59 89 52 84Q41 85 36 80Q22 79 21 73Q13 71 10 62Z"/>
    <path d="M20 72l7-4m10 12 6-9m9 13 2-12m12 12-2-12m17 8-6-9m22 2-8-5"/></g>
    <path fill="#ba888d" d="M94 6Q94 17 103 18Q94 18 94 29Q93 18 85 18Q94 17 94 6M18 17l2 6 5 2-5 1-2 6-2-6-5-1 5-2Z"/></svg>
  <svg class="nc-air" viewBox="0 0 120 100" aria-hidden="true">
    <g fill="white" stroke="#b0c8df"><path d="M3 35q0-7 9-7q5-17 17-5q8-3 12 9q-17 6-38 3ZM73 77q2-9 12-9q7-16 21-4q11 0 12 12Z"/></g>
    <g fill="none" stroke="#50759d" stroke-width="1"><path d="M50 66l5 16h11l5-16M55 67l3 15m7-15-2 15"/>
    <path fill="#a8cbea" d="M49 69C26 50 19 13 60 8C100 12 96 47 71 69Z"/>
    <path fill="#fffef4" d="M52 69Q22 20 60 8Q98 20 68 69Z"/><path fill="#709ac8" d="M57 69Q42 18 60 8Q78 18 63 69Z"/>
    <path d="M31 40q6 14 15 4q14 15 28 0q9 10 15-4M47 65h26"/><path fill="#dcb58d" d="M53 81h14l-2 10H55Z"/>
    <path d="M94 25q6-2 9 3q3-5 9-4M12 54q5-2 8 2q2-4 7-3"/></g></svg>
  <svg class="nc-tea" viewBox="0 0 120 100" aria-hidden="true">
    <g stroke="#ad8040" stroke-width="1.1" fill="#fffef7"><ellipse cx="58" cy="81" rx="52" ry="8"/>
    <path d="M84 48C119 25 120 68 84 69L85 63C112 62 110 38 85 54Z"/>
    <path d="M17 41Q18 76 43 79L44 83H72L73 78Q93 70 95 41Z"/><ellipse cx="56" cy="41" rx="39" ry="9"/>
    <ellipse cx="56" cy="43" rx="33" ry="6" fill="#df9c42"/><path fill="none" d="M19 51Q57 66 93 51M40 77Q58 81 76 77M46 33C56 21 37 21 47 9M60 31Q65 25 60 20"/>
    <circle cx="81" cy="30" r="15" fill="#ffe380"/><circle cx="81" cy="30" r="12" stroke="#fff" fill="none"/>
    <path stroke="#fff" d="M81 18v24M69 30h24M72 21l18 18m0-18L72 39"/>
    <path fill="#8aaa6d" stroke="#6b874f" d="M28 42Q6 38 9 21Q26 23 28 42Q28 24 39 23Q41 36 28 42Z"/>
    <path fill="#d1a151" d="M56 59l2 5 5 1-5 2-2 5-2-5-5-2 5-1Z"/></g></svg>
  <svg class="nc-irisart" viewBox="0 0 120 100" aria-hidden="true">
    <path fill="#fffdf6" stroke="#b6a2d2" d="M62 6A39 39 0 1 0 106 52A34 34 0 0 1 62 6Z"/>
    <g fill="#8a70ac"><path d="M89 4l2 8 7 2-7 2-2 8-2-8-7-2 7-2ZM17 28l2 6 5 2-5 1-2 6-2-6-5-1 5-2Z"/><circle cx="99" cy="34" r="2"/><circle cx="48" cy="10" r="1.6"/></g>
    <path fill="#80a195" d="M53 96Q41 68 25 63Q34 83 53 96Q50 72 62 49Q55 76 56 88Q67 66 90 61Q66 89 53 96Z"/>
    <g stroke="#71538e" stroke-width=".9"><path fill="#d2b9ef" d="M60 51Q25 24 50 29Q49 12 59 18Q67 9 70 26Q89 20 60 51Z"/>
    <path fill="#9f87ce" d="M60 47Q37 30 31 46Q28 58 46 54Q53 55 60 47Q73 63 86 48Q89 31 60 47Z"/>
    <path fill="#b89adb" d="M60 45Q40 60 55 65Q61 71 68 62Q73 55 60 45Z"/>
    <path stroke="#ffe5a0" stroke-width="2" d="M60 46l-2 10m3-10 9-1m-10 1-9-1"/></g></svg>`;
  css.textContent+=`
    #jhm-panel:is([data-tone=paper],[data-tone=jade],[data-tone=night],[data-tone=iris]) .nc-print{width:36%}
    #jhm-panel[data-tone=paper] svg.nc-pearl,#jhm-panel[data-tone=jade] svg.nc-air,#jhm-panel[data-tone=night] svg.nc-tea,#jhm-panel[data-tone=iris] svg.nc-irisart{display:block;width:100%;height:auto}
    #jhm-panel:is([data-tone=paper],[data-tone=jade],[data-tone=night],[data-tone=iris]) .nc-art{border-block:1px solid var(--line);border-radius:0}
    #jhm-panel.nc-gallery .nc-art .nc-details strong{font-size:16px}
    #jhm-panel[data-tone=iris].nc-gallery .jhm-hd svg.nc-moon{display:none}
    #jhm-panel.nc-whisper #nc-bond{height:clamp(295px,55dvh,435px)}
    #jhm-panel #nc-bond .nc-info{line-height:1.5}
  `;
  css.textContent+=`
    #jhm-ball[data-tone]{box-sizing:border-box;width:40px;height:40px;padding:2px;border:none;outline:none;opacity:1;
      color:var(--ink);background:linear-gradient(135deg,#fff 4%,var(--metal) 21%,#fff 38%,var(--metal) 62%,#fff 80%,var(--metal));
      box-shadow:0 0 0 .65px var(--metal),0 2px 3px #14213021,0 5px 14px #182c451f}
    #jhm-ball .nc-enamel{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;position:relative;pointer-events:none;
      background:radial-gradient(ellipse at 30% 15%,#ffffffdb,transparent 48%),linear-gradient(152deg,var(--glow),var(--gem) 67%,var(--glow));
      box-shadow:inset 0 0 0 .75px var(--metal),inset 0 0 0 1.5px #ffffffa0,inset 0 -2px 5px #182a4015}
    #jhm-ball .nc-enamel *{pointer-events:none}
    #jhm-ball .nc-seal{display:block;width:100%;height:100%;position:absolute;inset:0;overflow:visible;filter:drop-shadow(0 .6px 0 #fffd)}
    #jhm-ball .nc-engrave{font:500 20px/1 "STKaiti","KaiTi",Georgia,serif;text-shadow:0 1px 0 #fffd}
    #jhm-ball.nc-letter .nc-monogram{display:none}
    #jhm-ball .nc-orbit{transform-origin:50% 50%}
    #jhm-ball.playing .nc-orbit{animation:nc-jewel 18s linear infinite}
    @keyframes nc-jewel{to{transform:rotate(360deg)}}
    @media(prefers-reduced-motion:reduce){#jhm-ball.playing .nc-orbit{animation:none}}
    #jhm-panel #nc-mark-style{max-width:130px;background:var(--wash);font-size:14px}
  `;
  css.textContent+=`
  #jhm-panel .nc-shelf{margin:0 15px 5px;font:13px/1.5 system-ui;color:var(--ink)}
  #jhm-panel .nc-shelf summary{cursor:pointer;color:var(--accent);padding:6px 4px;letter-spacing:1px}
  #jhm-panel .nc-shelf[open]{background:var(--wash);border-radius:10px;padding:5px 9px}
  #jhm-panel .nc-shelf button{padding:7px 9px;font-size:13px;background:var(--paper);margin:2px 0;min-height:33px}
  #jhm-panel .nc-shelf small,#jhm-panel .nc-shelf output{display:block;color:var(--dim);font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
  #jhm-panel .nc-shelf div{margin:4px 0}
  #jhm-panel .nc-shelf #nc-library{max-height:132px;overflow:auto}
  #jhm-panel .nc-shelf #nc-library button{width:100%;text-align:left;overflow-wrap:anywhere}
  #jhm-panel .nc-shelf #nc-health{line-height:1.7}
  #jhm-panel .nc-shelf hr{border:0;border-top:1px solid var(--line);margin:8px 0}
  #jhm-panel:is(.editing,.nc-whisper) .nc-shelf{display:none}
  #jhm-panel:has(.nc-shelf[open]) :is(.jhm-sec,.jhm-list,.jhm-sr,.nc-art){display:none!important}
  #jhm-panel #nc-shelf-body{max-height:42dvh;overflow:auto;overscroll-behavior:contain}
  `;
  D.head.appendChild(css);

  /* ---------- 结构 ---------- */
  const ball = D.createElement('div');
  ball.id = 'jhm-ball'; ball.title='Nocturne · 听曲';
  ball.setAttribute('aria-label',ball.title);
  ball.innerHTML=`<span class="nc-enamel"><svg class="nc-seal" viewBox="0 0 100 100" aria-hidden="true">
    <g class="nc-orbit" fill="var(--metal)">
      <circle cx="50" cy="50" r="43.8" fill="none" stroke="var(--metal)" stroke-width="1.1" stroke-dasharray="61.8 7" stroke-dashoffset="-3.5"/>
      <path d="M50 2l2.7 4.2L50 11l-2.7-4.8zM50 89l2.7 4.8L50 98l-2.7-4.2zM2 50l4.2-2.7L11 50l-4.8 2.7zm87 0l4.8-2.7L98 50l-4.2 2.7z"/>
    </g>
    <g class="nc-monogram" fill="currentColor">
      <path d="M26 27C32 27 36 27 42 25L63 63L60 75L35 31Q32 29 26 29Z"/>
      <path d="M36 28L39 28L30 69C27 84 14 76 19 70Q22 67 24 71C25 75 26 74 28 68Z"/>
      <path d="M59 73L69 29C72 16 84 19 82 26Q79 31 76 26C75 23 73 23 72 30L62 75H59Z"/>
      <path fill="none" stroke="currentColor" stroke-width="2.45" stroke-linecap="round" d="M24 57C14 44 37 42 50 52S80 61 79 46Q78 40 73 41"/>
      <path fill="var(--accent)" d="M52 12C53 19 54 21 60 22C54 23 53 25 52 32C51 25 50 23 44 22C50 21 51 19 52 12Z"/>
      <path fill="var(--metal)" d="M48 70l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/>
    </g>
  </svg><span class="nc-engrave"></span></span>`;

  const L = D.createElement('div');
  L.id = 'jhm-lrc';
  L.innerHTML = '<div class="jhm-lrc-in" id="jhm-lrc-in"></div>';

  const p = D.createElement('div');
  p.id = 'jhm-panel';
  p.innerHTML = `
    <div class="jhm-hd">${crest}${irisMoon}<div class="nc-title">Nocturne<small>夜 曲 · 聽 音</small></div></div>
    <button id="jhm-undo" hidden>已移出曲单　撤销</button>
    <div id="jhm-snooze" hidden><button data-min="15">15 分钟后暂停</button><button data-min="30">30 分钟后暂停</button><button data-min="60">60 分钟后暂停</button><button data-min="0">取消定时</button></div>
    <div class="tools"><button id="jhm-sleep" aria-label="睡眠定时" title="睡眠定时"></button><button id="jhm-settings" aria-expanded="false">设置</button><button id="jhm-close" aria-label="收起播放器">×</button></div>
    <section hidden id="jhm-prefs">
      <label>搜歌线路<select id="nc-search-provider"><option value="auto">自动优选</option><option value="catalog">Apple 目录</option><option value="qj">仅 QJQQ</option><option value="gd">仅 GD</option></select></label>
      <label>网易云播放<select id="jhm-route"><option value="auto">自动优选</option><option value="inj">Injahow 优先</option><option value="qi">七杰优先</option><option value="gd">仅 GD</option></select></label>
      <div id="jhm-report" style="font-size:12px;display:block;overflow-wrap:anywhere"></div>
      <div class="nc-tones" role="group" aria-label="配色">
        <button data-tone-id="paper" style="--swatch:#fffefd">珍珠白</button>
        <button data-tone-id="jade" style="--swatch:#c3dcf6">雾蓝</button>
        <button data-tone-id="night" style="--swatch:#f8df93">奶油黄</button>
        <button data-tone-id="iris" style="--swatch:#c7b6ef">月下鸢尾</button>
        <button data-tone-id="vinyl" style="--swatch:#efb7ac">玫瑰黑胶</button>
        <button data-tone-id="trip" style="--swatch:#addce3">海岸车票</button>
        <button data-tone-id="field" style="--swatch:#cadbb4">白雏菊</button>
        <button data-tone-id="swan" style="--swatch:#fff">白天鹅</button>
        <button data-tone-id="blue" style="--swatch:#89b8f0">蔚蓝帆影</button>
        <button data-tone-id="snow" style="--swatch:#c4defa">初雪</button>
      </div>
      <label>悬浮球标志<select id="nc-mark-style"><option value="seal">Nocturne 银徽</option><option value="letter">自定义题字</option></select></label>
      <label id="nc-sign-line">悬浮球题字<input id="jhm-sign" maxlength="2" placeholder="曲"></label>
      <label>歌词字号<input id="jhm-size" type="range" min="11" max="19"><output id="jhm-px"></output></label>
      <div id="jhm-save" role="status"></div><div><button type="button" id="jhm-out">导出歌单</button> <button type="button" id="jhm-in">合并导入</button><input type="file" accept=".json" hidden id="jhm-file"></div>
    </section>
    ${gallery.replace('<div class="nc-print">','<div class="nc-print">'+duetArt+miniatures)}
    <details class="nc-shelf" id="nc-shelf">
      <summary>音乐库 · 平台搜索 · 线路</summary>
      <section id="nc-shelf-body">
        <div><button id="nc-local">导入本机</button> <button id="nc-upload">上传到酒馆</button> <button id="nc-refresh">刷新</button></div>
        <input hidden type="file" multiple id="nc-pick" accept=".mp3,.flac,.m4a">
        <small>MP3 / FLAC / M4A · 本机文件仅存此浏览器。上传会占用当前酒馆账号的服务器空间。</small>
        <output id="nc-notice" aria-live="polite"></output><div id="nc-library"></div>
        <hr><small id="nc-lookup"></small>
        <div id="nc-links"></div>
        <hr><button id="nc-check">检测线路</button> <button id="nc-retry">恢复 GD 试用</button>
        <output id="nc-health"></output>
        <small>检测使用固定关键词，不播放音频。播放线路在实际播放时记录。</small>
      </section>
    </details>
    <div class="jhm-sr"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <input id="jhm-kw" placeholder="搜曲目、歌手、专辑" autocomplete="off">
      <button id="jhm-go">搜索</button>
    </div>
    <div class="jhm-sec">
      <button id="jhm-back" title="回到曲单"><span id="jhm-lbl">曲单</span></button><button id="jhm-liked">收藏</button><button id="nc-tab">共听</button>
      <span class="jhm-pick">
        <select id="jhm-sel" title="换个音源再找">
          ${SOURCES.map(s => `<option value="${s.id}">${s.label}</option>`).join('')}
        </select>
      </span>
    </div>
    <section id="nc-bond" hidden></section><div class="jhm-list" id="jhm-box"><div class="jhm-tip">曲单空空。<br>搜一首，或等他哼一句。</div></div>
    <div class="jhm-ft">
      <div class="jhm-now" id="jhm-now">—</div>
      <div class="jhm-bar" id="jhm-bar"><i id="jhm-fill"></i></div>
      <div class="jhm-time"><span id="jhm-t1">00:00</span><span id="jhm-t2">00:00</span></div>
      <div class="jhm-ctl">
        <span class="play-mode" id="jhm-modebtn" role="button" tabindex="0"></span><span id="jhm-prev">⏮︎</span><span class="pp" id="jhm-pp">▷</span><span id="jhm-next">⏭︎</span>
        
        
        <span id="jhm-lrcbtn" title="悬浮歌词">词</span>
      </div>
      <div class="jhm-src" id="jhm-credit">GD 音乐台 · QJQQ · Injahow · 七杰</div>
    </div>`;
  D.body.appendChild(ball); D.body.appendChild(L); D.body.appendChild(p);

  const $ = id => D.getElementById(id);
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const audio = new Audio(); audio.volume = 0.7;

  const prefKey='jhm-display-v1';
  let pref={};
  try{pref=JSON.parse(W.localStorage.getItem(prefKey))||{}}catch{}
  const size=$('jhm-size'),sign=$('jhm-sign'),prefs=$('jhm-prefs'),settings=$('jhm-settings');
  const markStyle=$('nc-mark-style');
  markStyle.value=pref.markStyle==='letter'||(!pref.markStyle&&pref.sign&&pref.sign!=='曲')?'letter':'seal';
  markStyle.onchange=()=>stylePlayer(pref.tone);
  size.value=Number(pref.size)||13;sign.value=String(pref.sign||'曲').slice(0,2);
  const labels={paper:'LA PERLE',jade:'CIEL BLEU',night:'TEA TIME',iris:'LUNA',vinyl:'SIDE A',trip:'CÔTE  ·  PASS',field:'HERBARIUM',swan:'SWAN LAKE',blue:'RIVIERA',snow:'FIRST SNOW'};
  const card=p.querySelector('.nc-details');
  function paintCard(){
    const song=queue[cur];
    card.querySelector('small').textContent=(labels[pref.tone]||'')+'  /  '+String(Math.max(0,cur+1)).padStart(2,'0');
    card.querySelector('strong').textContent=song?song.name:'挑一首喜欢的歌';
    card.querySelector('span').textContent=song?(artist(song)||LABEL(srcOf(song))):'从曲单或搜索开始';
    const now=$('jhm-now');
    now.classList.toggle('nc-repeat',!now.textContent||now.textContent==='—'||!!song&&now.textContent===song.name+' · '+artist(song));
  }
  function stylePlayer(tone,save=true){
    if(!['paper','jade','night','iris','vinyl','trip','field','swan','blue','snow'].includes(tone))tone='jade';
    pref={tone,markStyle:markStyle.value,sign:Array.from(sign.value.trim())[0]||'曲',size:Number(size.value)};
    for(const el of [p,ball,L])el.dataset.tone=tone;
    p.querySelector('.nc-title small').textContent=tone==='iris'?'月 下 鸢 尾':'夜 曲 · 聽 音';
    p.classList.toggle('nc-gallery',!!labels[tone]);
    if(save)paintCard();
    const custom=markStyle.value==='letter';
    $('nc-sign-line').hidden=!custom;
    ball.classList.toggle('nc-letter',custom);
    ball.querySelector('.nc-engrave').textContent=custom?pref.sign:'';
    L.style.setProperty('--lysize',size.value+'px');
    $('jhm-px').textContent=size.value+' px';
    prefs.querySelectorAll('[data-tone-id]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.toneId===tone)));
    if(save){try{W.localStorage.setItem(prefKey,JSON.stringify(pref))}catch{settings.title='外观设置仅本次有效'}positionLyric();syncLyric()}
  }
  stylePlayer(pref.tone,false);
  prefs.querySelectorAll('[data-tone-id]').forEach(b=>b.onclick=()=>stylePlayer(b.dataset.toneId));
  sign.onchange=()=>{stylePlayer(pref.tone);sign.value=pref.sign};
  size.oninput=()=>stylePlayer(pref.tone);
  function showPrefs(open){
    if(!open&&!bond.hidden)showBond();
    if(open)$('nc-shelf').open=false;
    if(open&&activeTalk)showBond();
    p.classList.toggle('editing',open);prefs.hidden=!open;
    settings.textContent=open?'返回':'设置';settings.setAttribute('aria-expanded',String(open));
    positionPanel();
  }
  settings.onclick=()=>showPrefs(prefs.hidden);
  $('jhm-close').onclick=()=>{p.classList.remove('on');positionLyric()};
  for(const [id,title] of Object.entries({prev:'上一首',next:'下一首',pp:'播放或暂停',lrcbtn:'悬浮歌词'})){
    const el=$('jhm-'+id);el.title=title;el.setAttribute('aria-label',title);el.setAttribute('role','button');el.tabIndex=0;
    el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click()}};
  }
  function glyph(name){
    const paths={
      list:'M3 10V8a3 3 0 0 1 3-3h14m-4-4 4 4-4 4M21 14v2a3 3 0 0 1-3 3H4m4-4-4 4 4 4',
      single:'M5 7a8 8 0 1 1-1 8M5 2v5h5M11 10l2-1v6',
      random:'M3 6h2c6 0 8 12 14 12h2m-3-3 3 3-3 3M3 18h2q3 0 5-4m4-5q2-3 5-3h2m-3-3 3 3-3 3',
      prev:'M5 5v14M19 5 8 12l11 7Z',next:'M19 5v14M5 5l11 7-11 7Z',
      play:'M7 4.5 19 12 7 19.5Z',pause:'M7 5h3v14H7zM14 5h3v14h-3z',
      moon:'M21 14A9 9 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z',
      x:'M6 6 18 18M6 18 18 6',heart:'M12 21 3.8 13C-2 6 7 0 12 7c5-7 14-1 8.2 6Z'
    };
    return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
  }
  for(const name of ['prev','next'])$('jhm-'+name).innerHTML=glyph(name);
  $('jhm-close').innerHTML=glyph('x');
  function playing(on){
    $('jhm-pp').innerHTML=glyph(on?'pause':'play');
    ball.classList.toggle('playing',on);
  }
  playing(false);
  let deadline=0,clockId,undoId,removed,onlyLiked=false;
  const sleepBtn=$('jhm-sleep'),menu=$('jhm-snooze'),undo=$('jhm-undo');
  sleepBtn.innerHTML=glyph('moon');
  sleepBtn.onclick=()=>{menu.hidden=!menu.hidden};
  p.addEventListener('click',e=>{if(!sleepBtn.contains(e.target))menu.hidden=true});
  function checkSleep(){
    if(!deadline)return;
    const left=deadline-Date.now();
    if(left>0){sleepBtn.textContent=Math.ceil(left/60000)+' 分';return}
    deadline=0;W.clearInterval(clockId);sleepBtn.innerHTML=glyph('moon');
    track++;audio.pause();playing(false);$('jhm-credit').textContent='定时已到 · 已暂停';
  }
  menu.onclick=e=>{
    const b=e.target.closest('[data-min]');if(!b)return;
    W.clearInterval(clockId);deadline=0;sleepBtn.innerHTML=glyph('moon');
    if(+b.dataset.min){deadline=Date.now()+60000*Number(b.dataset.min);checkSleep();clockId=W.setInterval(checkSleep,1000)}
  };
  D.addEventListener('visibilitychange',checkSleep);
  $('jhm-liked').onclick=()=>{seq++;onlyLiked=!onlyLiked;mode='queue';render()};
  undo.onclick=()=>{
    if(!removed)return;
    const {song,index}=removed;
    if(!queue.some(t=>ident(t)===ident(song))){
      queue.splice(index,0,song);if(cur>=index)cur++;saveQueue();
    }
    removed=null;undo.hidden=true;seq++;mode='queue';render();
  };
  let queue = [], cur = -1, mode = 'queue', results = [];
  let lrcLines = [], lrcIdx = -1, lrcToken = 0;

  /* ---------- 歌单持久化 ---------- */
  const localKey='jhm-player-queue-v2', scope={type:'global'}, field='jhm_playlist_v2';
  const ident=t=>(t.source||'netease')+':'+t.id;
  let localOK=true, cloudOK=true, stamp=0, warning='', seq=0, track=0;
  function decode(raw){
    if(raw==null) return null;
    const v=typeof raw==='string'?JSON.parse(raw):raw;
    const list=Array.isArray(v)?v:v.queue;
    if(!Array.isArray(list)||!list.every(t=>t&&['number','string'].includes(typeof t.id)&&typeof t.name==='string'&&(!t.source||typeof t.source==='string'))) throw Error('无效歌单');
    return {queue:list,currentIndex:Number.isInteger(v.currentIndex)&&v.currentIndex>=0&&v.currentIndex<list.length?v.currentIndex:-1,time:Number.isSafeInteger(v.time)?v.time:0};
  }
  function status(){
    $('jhm-save').textContent=queue.length+' 首 · '+(localOK?'本地可用':'本地异常')+' · '+(cloudOK?'酒馆变量可用':'酒馆未写入')+warning;
  }
  function saveQueue(){
    stamp=Math.max(Date.now(),stamp+1);
    const raw=JSON.stringify({queue,currentIndex:cur,time:stamp});
    if(localOK)try{W.localStorage.setItem(localKey,raw)}catch(e){localOK=false;console.warn(e)}
    if(cloudOK)try{
      const shared=JSON.stringify({queue:queue.filter(t=>t.source!=='local'),currentIndex:queue[cur]?.source==='local'?-1:queue.slice(0,cur+1).filter(t=>t.source!=='local').length-1,time:stamp});
      updateVariablesWith(v=>{v[field]=shared;return v},scope);
      if(getVariables(scope)[field]!==shared)throw Error('未写入');
    }catch(e){cloudOK=false;console.warn(e)}
    status();
  }
  function merge(list){
    const seen=new Set(queue.map(ident));
    for(const t of list)if(!seen.has(ident(t))){queue.push(t);seen.add(ident(t))}
  }
  function loadQueue(){
    let a,b,old;
    try{a=decode(W.localStorage.getItem(localKey))}catch(e){localOK=false;console.warn(e)}
    try{b=decode(getVariables(scope)[field])}catch(e){cloudOK=false;console.warn(e)}
    if(!a)try{old=decode(W.localStorage.getItem(QUEUE_KEY))}catch(e){warning=' · 旧记录异常，已保留'}
    const best=b&&(!a||b.time>a.time)?b:a;
    if(best){queue=best.queue.slice();cur=best.currentIndex;stamp=best.time}
    const before=queue.length;
    if(best===b&&a&&b)merge(a.queue.filter(t=>t.source==='local'));
    if(old&&!best){queue=old.queue;cur=old.currentIndex}
    else if(old&&best&&localOK)merge(old.queue);
    if((queue.length!==before&&old)||(a&&!b&&cloudOK))saveQueue();
    else if(b&&best===b&&localOK&&(!a||a.time<b.time)){
      try{W.localStorage.setItem(localKey,JSON.stringify({queue,currentIndex:cur,time:stamp}))}catch(e){localOK=false}
    }
    status();
  }
  $('jhm-out').onclick=()=>{
    const a=D.createElement('a');a.href=W.URL.createObjectURL(new W.Blob([JSON.stringify({queue,currentIndex:cur})],{type:'application/json'}));
    a.download='听曲歌单-'+Date.now()+'.json';a.click();setTimeout(()=>W.URL.revokeObjectURL(a.href),30000);
  };
  $('jhm-in').onclick=()=>$('jhm-file').click();
  $('jhm-file').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{const data=decode(await f.text());if(cleaned)return;merge(data.queue);saveQueue();seq++;mode='queue';render()}
    catch(err){W.alert('无法读取歌单，请选择导出的 JSON 文件。')}
    finally{e.target.value=''}
  };
  loadQueue();

  /* ---------- 播放模式 ---------- */
  const PLAY_MODES = ['list', 'single', 'random'];
  const PLAY_MODE_META = {
    list:   { icon: '🔁', label: '列表循环' },
    single: { icon: '🔂', label: '单曲循环' },
    random: { icon: '🔀', label: '随机播放' }
  };
  let playMode = 'list';
  try {
    const saved = W.localStorage.getItem(PLAY_MODE_KEY);
    if (PLAY_MODE_META[saved]) playMode = saved;
  } catch (e) {}

  function paintPlayMode() {
    const btn = $('jhm-modebtn');
    const meta = PLAY_MODE_META[playMode];
    btn.innerHTML = glyph(playMode);
    btn.title = meta.label + '（点击切换）';
    btn.setAttribute('aria-label', '播放模式：' + meta.label);
    btn.dataset.mode = playMode;
    audio.loop = playMode === 'single';
  }

  function setPlayMode(nextMode) {
    if (!PLAY_MODE_META[nextMode]) return;
    playMode = nextMode;
    try { W.localStorage.setItem(PLAY_MODE_KEY, playMode); } catch (e) {}
    paintPlayMode();
  }

  function cyclePlayMode() {
    const current = PLAY_MODES.indexOf(playMode);
    setPlayMode(PLAY_MODES[(current + 1) % PLAY_MODES.length]);
  }

  $('jhm-modebtn').onclick = cyclePlayMode;
  $('jhm-modebtn').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    cyclePlayMode();
  });
  paintPlayMode();

  /* ---------- 音源选择 ---------- */
  let curSrc = DEFAULT;
  try {
    const saved = W.localStorage.getItem(SRC_KEY);
    if (saved && SOURCES.some(s => s.id === saved)) curSrc = saved;
  } catch (e) {}
  $('jhm-sel').value = curSrc;

  $('jhm-sel').addEventListener('change', e => {
    curSrc = e.target.value;
    try { W.localStorage.setItem(SRC_KEY, curSrc); } catch (err) {}
    /* 换源后如果搜索框里还有词，直接用新源再找一遍 */
    if ($('jhm-kw').value.trim()) doSearch();
  });

  /* ---------- 歌词开关 ---------- */
  let lrcOn = true;
  try { lrcOn = W.localStorage.getItem(LRC_KEY) !== '0'; } catch (e) {}
  function paintLrcBtn() { $('jhm-lrcbtn').classList.toggle('muted', !lrcOn); }
  paintLrcBtn();
  $('jhm-lrcbtn').onclick = () => {
    lrcOn = !lrcOn;
    try { W.localStorage.setItem(LRC_KEY, lrcOn ? '1' : '0'); } catch (e) {}
    paintLrcBtn(); positionLyric();
  };

  /* ---------- 拖动与定位 ---------- */
  const EDGE = 8, GAP = 10, POS_KEY = 'jhm-player-position-v1';
  const dragCleanups = [];
  let suppressBallClick = false;

  const viewport = () => ({
    w: W.innerWidth || D.documentElement.clientWidth,
    h: W.innerHeight || D.documentElement.clientHeight
  });
  const clamp = (n, min, max) => Math.min(Math.max(n, min), Math.max(min, max));

  function applyBallPosition(x, y) {
    const v = viewport();
    x = clamp(x, EDGE, v.w - ball.offsetWidth - EDGE);
    y = clamp(y, EDGE, v.h - ball.offsetHeight - EDGE);
    ball.style.left = x + 'px';
    ball.style.top = y + 'px';
    ball.style.right = 'auto';
    ball.style.bottom = 'auto';
    positionLyric();
  }

  function positionPanel() {
    if (!p.classList.contains('on')) return;
    const v = viewport();
    const bw = ball.offsetWidth, bh = ball.offsetHeight;
    const pw = p.offsetWidth, ph = p.offsetHeight;
    const bx = ball.offsetLeft, by = ball.offsetTop;
    let x = bx + bw - pw;
    let y = by - ph - GAP;

    /* 上方放不下时改放在圆球下方。 */
    if (y < EDGE && by + bh + GAP + ph <= v.h - EDGE) y = by + bh + GAP;
    x = clamp(x, EDGE, v.w - pw - EDGE);
    y = clamp(y, EDGE, v.h - ph - EDGE);
    p.style.left = x + 'px';
    p.style.top = y + 'px';
    p.style.right = 'auto';
    p.style.bottom = 'auto';
  }

  /* 词条挨着圆球放：哪边宽往哪边贴，两边都窄就压在圆球上方。 */
  function positionLyric() {
    if (!lrcOn || !lrcLines.length) { L.classList.remove('on'); return; }
    const v = viewport();
    const bx = ball.offsetLeft, by = ball.offsetTop;
    const bw = ball.offsetWidth, bh = ball.offsetHeight;
    const roomL = bx - EDGE - GAP;
    const roomR = v.w - (bx + bw) - EDGE - GAP;
    let side;
    if (Math.max(roomL, roomR) < 150) side = 'top';
    else side = roomL >= roomR ? 'left' : 'right';

    /* 压在上方时会和面板打架，面板开着就先让位。 */
    if (side === 'top' && p.classList.contains('on')) { L.classList.remove('on'); return; }

    L.classList.add('on');
    L.classList.remove('at-left', 'at-right', 'at-top');
    L.classList.add('at-' + side);

    const w = side === 'top'
      ? Math.min(300, v.w - 2 * EDGE)
      : Math.min(260, side === 'left' ? roomL : roomR);
    L.style.width = w + 'px';

    const h = L.offsetHeight;
    let x, y;
    if (side === 'left')  { x = bx - GAP - w;  y = by + bh / 2 - h / 2; }
    if (side === 'right') { x = bx + bw + GAP; y = by + bh / 2 - h / 2; }
    if (side === 'top')   { x = bx + bw / 2 - w / 2; y = by - GAP - h; }
    L.style.left = clamp(x, EDGE, v.w - w - EDGE) + 'px';
    L.style.top  = clamp(y, EDGE, v.h - h - EDGE) + 'px';

    scrollLyric();
  }

  function setBallPosition(x, y) {
    applyBallPosition(x, y);
    positionPanel();
  }

  function setPanelPosition(x, y) {
    const v = viewport();
    const pw = p.offsetWidth, ph = p.offsetHeight;
    const bw = ball.offsetWidth, bh = ball.offsetHeight;

    /* 标题栏拖动时，圆球跟在面板右下方。 */
    x = clamp(x, EDGE, v.w - pw - EDGE);
    y = clamp(y, EDGE, v.h - ph - GAP - bh - EDGE);
    p.style.left = x + 'px';
    p.style.top = y + 'px';
    p.style.right = 'auto';
    p.style.bottom = 'auto';
    applyBallPosition(x + pw - bw, y + ph + GAP);
  }

  function savePosition() {
    try {
      W.localStorage.setItem(POS_KEY, JSON.stringify({
        x: ball.offsetLeft,
        y: ball.offsetTop
      }));
    } catch (e) {}
  }

  function bindDrag(handle, readPosition, movePosition, isBall) {
    let drag = null;

    const onDown = e => {
      if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const start = readPosition();
      drag = {
        id: e.pointerId,
        px: e.clientX,
        py: e.clientY,
        x: start.x,
        y: start.y,
        moved: false
      };
      try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    };
    const onMove = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.px, dy = e.clientY - drag.py;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      e.preventDefault();
      handle.classList.add('jhm-dragging');
      movePosition(drag.x + dx, drag.y + dy);
    };
    const onEnd = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      handle.classList.remove('jhm-dragging');
      try { handle.releasePointerCapture(e.pointerId); } catch (err) {}
      if (moved) {
        savePosition();
        if (isBall) {
          suppressBallClick = true;
          W.setTimeout(() => { suppressBallClick = false; }, 0);
        }
      }
    };

    handle.addEventListener('pointerdown', onDown);
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onEnd);
    handle.addEventListener('pointercancel', onEnd);
    dragCleanups.push(() => {
      handle.removeEventListener('pointerdown', onDown);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onEnd);
      handle.removeEventListener('pointercancel', onEnd);
    });
  }

  const initialRect = ball.getBoundingClientRect();
  let initialPosition = { x: initialRect.left, y: initialRect.top };
  try {
    const saved = JSON.parse(W.localStorage.getItem(POS_KEY));
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) initialPosition = saved;
  } catch (e) {}
  setBallPosition(initialPosition.x, initialPosition.y);

  bindDrag(ball, () => ({
    x: ball.offsetLeft,
    y: ball.offsetTop
  }), setBallPosition, true);
  bindDrag(p.querySelector('.jhm-hd'), () => ({
    x: p.offsetLeft,
    y: p.offsetTop
  }), setPanelPosition, false);

  const onViewportResize = () => setBallPosition(ball.offsetLeft, ball.offsetTop);
  W.addEventListener('resize', onViewportResize);

  /* ---------- 接口 ---------- */
  const API_TARGETS = [
    { url: 'https://music.gdstudio.xyz/api.php', origin: 'https://music.gdstudio.xyz', signed: true, label: 'GD 国际版' },
    { url: 'https://music.gdstudio.org/api.php', origin: 'https://music.gdstudio.org', signed: true, label: 'GD 国内版' },
    { url: 'https://music-api.gdstudio.xyz/api.php', origin: 'https://music-api.gdstudio.xyz', signed: true, label: 'GD 备用接口' }
  ];
  const API_TIME = 'https://music.gdstudio.xyz/time';
  // JOOX 单独走旧版公开接口。这样 GD 新接口熔断或签名失败时，JOOX 仍能独立工作。
  const JOOX_API = 'https://music-api.gdstudio.xyz/api.php';
  const API_TIMEOUT = 6000;
  let preferredApiTarget = 0;
  const signatureVersionCache = new Map();
  const serverTimeCache = new Map();

  function fetchTimed(url, options, timeout) {
    if (typeof AbortController === 'undefined') return fetch(url, options);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    return fetch(url, Object.assign({}, options, { signal: controller.signal }))
      .finally(() => clearTimeout(timer));
  }

  function md5(input) {
    const binary = unescape(encodeURIComponent(String(input)));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const size = (((bytes.length + 8) >>> 6) + 1) * 64;
    const data = new Uint8Array(size);
    data.set(bytes); data[bytes.length] = 0x80;
    const view = new DataView(data.buffer);
    const bitLength = bytes.length * 8;
    view.setUint32(size - 8, bitLength >>> 0, true);
    view.setUint32(size - 4, Math.floor(bitLength / 0x100000000), true);
    const shifts = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    ];
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const rotate = (value, amount) => (value << amount) | (value >>> (32 - amount));
    for (let offset = 0; offset < size; offset += 64) {
      const words = new Uint32Array(16);
      for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, true);
      let a = a0, b = b0, c = c0, d = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (b & c) | ((~b) & d); g = i; }
        else if (i < 32) { f = (d & b) | (c & (~d)); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        else { f = c ^ (b | (~d)); g = (7 * i) % 16; }
        const k = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
        const next = (b + rotate((a + f + k + words[g]) >>> 0, shifts[i])) >>> 0;
        a = d; d = c; c = b; b = next;
      }
      a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0;
      c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
    }
    const word = value => [0, 8, 16, 24].map(shift =>
      ((value >>> shift) & 0xff).toString(16).padStart(2, '0')).join('');
    return word(a0) + word(b0) + word(c0) + word(d0);
  }

  function encodeForSign(value) {
    return encodeURIComponent(String(value)).replace(/[!'()*]/g,
      c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  }

  async function getServerTime(origin) {
    const cached = serverTimeCache.get(origin);
    if (cached && cached.until > Date.now()) return cached.value;
    const response = await fetchTimed(origin + '/time', { headers: { accept: 'text/plain' }, cache: 'no-store' }, 5000);
    if (!response.ok) throw Error('time endpoint HTTP ' + response.status);
    const value = (await response.text()).trim();
    if (!/^\d{9,13}$/.test(value)) throw Error('time endpoint 返回异常');
    const bucket = String(Math.floor(Number(value))).slice(0, 9);
    const until = Date.now() + Math.max(1000, 10000 - (Number(value) % 10) * 1000) - 400;
    serverTimeCache.set(origin, { value: bucket, until });
    return bucket;
  }

  function getSignatureVersion(origin) {
    const cached = signatureVersionCache.get(origin);
    if (cached) return Promise.resolve(cached);
    return new Promise((resolve, reject) => {
      const frame = D.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
      (D.body || D.documentElement).appendChild(frame);
      const doc = frame.contentDocument;
      let done = false;
      const timer = setTimeout(() => finish(Error('音乐签名版本读取超时')), 9000);
      const cleanup = () => { clearTimeout(timer); try { frame.remove(); } catch (e) {} };
      const finish = error => { if (done) return; done = true; cleanup(); error ? reject(error) : resolve(signatureVersionCache.get(origin)); };
      if (!doc) return finish(Error('音乐签名环境初始化失败'));
      const script = doc.createElement('script');
      script.onload = () => {
        const version = String(frame.contentWindow?.mkPlayer?.version || '').replace(/\D/g, '');
        if (!/^\d{8,}$/.test(version)) return finish(Error('音乐签名版本无效'));
        signatureVersionCache.set(origin, version); finish();
      };
      script.onerror = () => finish(Error('音乐签名脚本加载失败'));
      script.src = origin + '/js/player.js?v=' + Date.now();
      (doc.head || doc.documentElement).appendChild(script);
    });
  }

  async function apiPayload(q, target) {
    if (!target.signed) return new URLSearchParams(q).toString();
    const field = ['url', 'pic', 'lyric', 'userlist', 'playlist'].includes(q.types) ? 'id' : 'name';
    const value = q[field];
    if (value == null || value === '') return new URLSearchParams(q).toString();
    const [timeBucket, version] = await Promise.all([getServerTime(target.origin), getSignatureVersion(target.origin)]);
    const payload = encodeForSign(value);
    const signature = md5(timeBucket + '|' + new URL(target.url).hostname + '|' + version + '|' + payload).slice(-8).toUpperCase();
    return new URLSearchParams(Object.assign({}, q, { s: signature })).toString();
  }

  async function requestApi(target, q) {
    const body = await apiPayload(q, target);
    const rawUrl = target.url + '?' + body;
    const url = PROXY ? PROXY + encodeURIComponent(rawUrl) : rawUrl;
    const response = await fetchTimed(url, { headers: { accept: 'application/json, text/javascript, */*; q=0.01' } }, API_TIMEOUT);
    const bodyText=await response.text();
    let data;
    try{data=JSON.parse(bodyText)}catch{}
    if(response.status===429||Number(data?.code)===429||(!Array.isArray(data)&&/限频|请求过于频繁|too many requests|rate limit/i.test(String(data?.message||data?.msg||data?.error||(!data?bodyText.slice(0,300):''))))){
      const delay=response.headers.get('Retry-After');
      until=Date.now()+(Number(delay)>0?Number(delay)*1000:Math.max(0,Date.parse(delay)-Date.now())||60000);
      throw Error('服务限频');
    }
    if(!response.ok)throw Error(response.status===521?'GD 服务暂不可用 (521)':'接口 HTTP '+response.status);
    if(!data||typeof data!=='object'||(q.types==='search'&&!Array.isArray(data)))throw Error('接口返回异常');
    if(data.error||data.code===-1)throw Error('音源返回错误');
    return data;
  }
  let until=0;
  const pending=new Map();
  function explain(e){
    if(e?.message?.includes('GD 暂停'))return e.message;
    if(until>Date.now())return '服务限频，'+Math.ceil((until-Date.now())/1000)+' 秒后再试';
    return e?.name==='AbortError'?'请求超时，请稍后重试':e instanceof TypeError?'GD 连接失败，稍后重试':e?.message||'请求失败';
  }
  let failures=0,blocked=0;
  const health=new Map();
  function reason(e){
    if(e?.name==='AbortError')return '请求超时';
    if(e?.name==='TypeError')return '连接或跨域失败';
    return (e?.message||'未知错误').slice(0,65);
  }
  function record(id,start,error){
    const last=health.get(id);
    health.set(id,{ms:Math.round(performance.now()-start),ok:!error,why:error?reason(error):last?.why});
    paintHealth();
  }
  function paintHealth(){
    const rows=['GD','JOOX','QJQQ','Apple','Injahow歌词','七杰歌词','Injahow','七杰','酒馆上传'].map(id=>{
      const m=health.get(id);
      const wait=id==='GD'?Math.ceil((Math.max(blocked,until)-Date.now())/1000):0;
      return id+' · '+(wait>0?'暂停 '+wait+' 秒':m?(m.ok?'正常':'失败'):'未检测')+(m?' · '+m.ms+' ms':'')+(m?.why?' · 上次失败 '+m.why:'');
    });
    $('nc-health').textContent=rows.join('\n');
  }
  async function timed(id,fn){
    const start=performance.now();
    try{const data=await fn();record(id,start);return data}
    catch(e){record(id,start,e);throw e}
  }
  async function gdApi(q,probe=false){
    if(!probe&&q.types==='search'&&['qj','catalog'].includes(provider.value))return [];
    if(Date.now()<blocked)throw Error('GD 暂停中，请稍后再试');
    if(Date.now()<until)throw Error('服务限频');
    const k=JSON.stringify(q);
    if(pending.has(k))return pending.get(k);
    const job=timed('GD',async()=>{
      try{const data=await gdAttempt(q);failures=0;blocked=0;return data}
      catch(e){
        if(Date.now()>=until&&++failures>=2){blocked=Date.now()+300000;failures=0}
        throw e;
      }
    }).finally(()=>pending.delete(k));
    pending.set(k,job);return job;
  }
  async function jooxApi(q){
    const start=performance.now();
    try{
      let data,last;
      const targets=[API_TARGETS[preferredApiTarget],...API_TARGETS.filter((_,i)=>i!==preferredApiTarget)];
      for(const target of targets){
        try{data=await requestApi(target,q);break}catch(e){last=e}
      }
      if(!data)throw last||Error('JOOX 暂不可用');
      record('JOOX',start);return data;
    }catch(e){record('JOOX',start,e);throw e}
  }
  async function gdAttempt(q){
      try{return await requestApi(API_TARGETS[preferredApiTarget],q)}
      catch(e){
        if(until>Date.now()||/HTTP 4/.test(e.message))throw e;
        const next=(preferredApiTarget+1)%API_TARGETS.length;
        let result;
        try{result=await requestApi(API_TARGETS[next],q)}
        catch(second){throw until>Date.now()||!e.message.includes('521')?second:e}
        preferredApiTarget=next;return result;
      }
  }
  const routes={inj:'https://api.injahow.cn/meting/',qi:'https://api.qijieya.cn/meting/'};
  const names={inj:'Injahow',qi:'七杰',gd:'GD 音乐台',qj:'QJQQ'};
  const route=$('jhm-route'),report=$('jhm-report'),credit=$('jhm-credit');
  const log={},cool=new Map(),jobs=new Map();
  let generation=0;
  try{route.value=W.localStorage.getItem('jhm-route-v1')||'auto'}catch{}
  if(!route.value)route.value='auto';
  const provider=$('nc-search-provider'),srcSelect=$('jhm-sel');
  try{provider.value=W.localStorage.getItem('nc-search-v1')||(route.value==='gd'?'gd':'auto')}catch{}
  if(!provider.value)provider.value='auto';
  function syncProvider(){
    const locked=['qj','catalog'].includes(provider.value);
    srcSelect.disabled=locked;srcSelect.value=locked?'netease':curSrc;
    srcSelect.querySelector('option[value="catalog"]')?.remove();
    if(provider.value==='catalog'){srcSelect.add(new W.Option('Apple','catalog'));srcSelect.value='catalog';note('搜索','Apple 官方目录 · 点击结果打开官方页');return}
    srcSelect.querySelector('option[value="catalog"]')?.remove();
    note('搜索',locked?'QJQQ · 仅网易云，最多 100 首':provider.value==='gd'?'仅 GD':'网易云优先 QJQQ，其他音源和翻页用 GD');
  }
  provider.onchange=()=>{
    generation++;seq++;browse=null;cache.clear();cool.delete('qj搜索');
    try{W.localStorage.setItem('nc-search-v1',provider.value)}catch{}
    syncProvider();mode='queue';render();
  };
  function note(kind,msg){
    log[kind]=msg;
    report.textContent=Object.entries(log).map(([k,v])=>k+' · '+v).join(' ｜ ');
  }
  syncProvider();
  route.onchange=()=>{
    generation++;seq++;browse=null;if(mode==='search'){mode='queue';render()}cache.clear();lrcCache.clear();cool.clear();
    try{W.localStorage.setItem('jhm-route-v1',route.value)}catch{}
    syncProvider();
    note('播放','下次点歌生效');
  };
  async function requestPublic(url){
    const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),6000);
    try{
      const res=await fetch(url,{signal:ctl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
      if(!res.ok)throw Error('HTTP '+res.status);
      return await res.text();
    }finally{clearTimeout(timeout)}
  }
  function lookupQj(q){return timed('QJQQ',async()=>{
            const raw=JSON.parse(await requestPublic('https://metings.qjqq.cn/Search?'+new URLSearchParams({keywords:q.name,limit:q.count===20?100:Math.min(100,q.count||12)})));
            if(!Array.isArray(raw.data))throw Error('搜索格式异常');
            return raw.data.filter(x=>x&&/^\d+$/.test(x.id)&&typeof x.name==='string').map(x=>({name:x.name,id:x.id,artist:x.artist_string||x.artists||'',source:'netease'}));
  })}
  async function catalog(term,limit=100){
    return timed('Apple',async()=>{
      const data=JSON.parse(await requestPublic('https://itunes.apple.com/search?'+new URLSearchParams({term,country:'tw',entity:'song',limit})));
      if(!Array.isArray(data.results))throw Error('目录格式异常');
      return data.results.filter(x=>x.trackId&&x.trackName).map(x=>({id:x.trackId,source:'catalog',name:x.trackName,artist:x.artistName||'',page:x.trackViewUrl}));
    });
  }
  async function api(q){
    if(q.source==='joox')return jooxApi(q);
    const onlyQ=q.types==='search'&&provider.value==='qj';
    if(onlyQ&&q.source!=='netease')return [];
    if(q.types==='search'?(q.source!=='netease'||provider.value==='gd'):(q.types==='url'||q.source!=='netease'||route.value==='gd'))return gdApi(q);
    const k=generation+JSON.stringify(q);
    if(jobs.has(k))return jobs.get(k);
    const job=(async()=>{
      const kind=q.types==='search'?'搜索':q.types==='lyric'?'歌词':'播放';
      const ids=q.types==='search'?(onlyQ?['qj']:['qj','gd']):[...(route.value==='qi'?['qi','inj']:['inj','qi']),'gd'];
      let empty=false,last;
      for(const id of ids){
        if(cleaned)throw Error('已关闭');
        const slot=id+kind;
        if(cool.get(slot)>Date.now()&&id!=='gd')continue;
        try{
          let data;
          if(id==='gd')data=await gdApi(q);
          else if(id==='qj'){
            data=await lookupQj(q);
          }else{
            const lyric=await requestPublic(routes[id]+'?server=netease&type=lrc&id='+encodeURIComponent(q.id));
            if(!/\[\d+:\d+/.test(lyric))continue;
            data={lyric};
          }
          if(q.types==='search'&&!data.length){empty=true;continue}
          if(q.types==='search')data.via=id;note(kind,names[id]);return data;
        }catch(err){last=err;cool.set(slot,Date.now()+60000);note(kind,names[id]+' 暂不可用')}
      }
      if(empty)return [];
      throw last||Error('线路暂不可用');
    })().finally(()=>jobs.delete(k));
    jobs.set(k,job);return job;
  }
  async function startTrack(t,ticket){
    const isCurrent=()=>!cleaned&&ticket===track&&queue[cur]===t;
    releaseBlob();
    if(['local','cloud'].includes(srcOf(t))){
      try{
        let url;
        if(t.source==='local'){
          const data=await dbOp('get',t.id);
          if(!isCurrent())return;
          if(!data?.file)throw Error('此设备没有该文件，请重新导入');
          url=blobURL=W.URL.createObjectURL(data.file);
        }else url=privateURL(t.id);
        audio.loop=playMode==='single';audio.src=url;
        credit.textContent=LABEL(t.source);$('jhm-now').textContent=t.name+' · '+artist(t);
        await audio.play();if(isCurrent())playing(true);
      }catch(e){if(isCurrent())$('jhm-now').textContent=e.name==='NotAllowedError'?'点播放键继续':e.name==='NotSupportedError'?'文件不可用或格式不支持':reason(e)}
      return;
    }
    const ids=srcOf(t)==='netease'&&route.value!=='gd'&&/^\d+$/.test(t.id)
      ?(route.value==='qi'?['qi','inj','gd']:['inj','qi','gd']):['gd'];
    let last;
    for(const id of ids){
      if(!isCurrent())return;
      if(id!=='gd'&&cool.get(id+'播放')>Date.now())continue;
      const began=performance.now();credit.textContent='连接中 · '+names[id];
      try{
        const url=id==='gd'?await resolve(t):routes[id]+'?server=netease&type=url&id='+encodeURIComponent(t.id);
        if(!isCurrent())return;
        if(!url)throw Error('没有可用链接');
        audio.loop=playMode==='single';
        audio.src=url;
        let timer;
        try{
          await Promise.race([audio.play(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('音频超时')),8500)})]);
        }finally{clearTimeout(timer)}
        if(!isCurrent())return;
        if(id!=='gd')record(names[id],began);note('播放',names[id]);credit.textContent='播放 · '+names[id];
        $('jhm-now').textContent=t.name+' · '+artist(t);
        playing(true);ball.classList.add('playing');
        if(lrcOn)loadLyric(t);
        return;
      }catch(e){
        if(!isCurrent())return;
        if(e.name==='NotAllowedError'){
          credit.textContent=names[id];$('jhm-now').textContent='点一下播放键继续';if(lrcOn)loadLyric(t);return;
        }
        if(id!=='gd')record(names[id],began,e);last=e;cool.set(id+'播放',Date.now()+45000);
        audio.pause();audio.removeAttribute('src');audio.load();
      }
    }
    if(isCurrent()){credit.textContent='线路暂不可用';$('jhm-now').textContent=last?explain(last):'请稍后重试'}
  }
  const artist = t => Array.isArray(t.artist) ? t.artist.join(' / ') : (t.artist || '');
  const srcOf  = t => t.source || 'netease';
  const key    = t => srcOf(t) + ':' + t.id;

  const cache = new Map();

  /* 单源搜索。空结果不写缓存 —— 否则一次限频就把这个关键词钉死了。 */
  async function searchOne(src, kw, n) {
    const ck = generation+'|'+src + '|' + kw + '|' + n;
    if (cache.has(ck)) return cache.get(ck);
    const r = await api({ types: 'search', source: src, name: kw, count: n, pages: 1 });
    const list = (Array.isArray(r) ? r : [])
      .filter(x => x && x.id)
      .map(x => Object.assign({}, x, { source: x.source || src }));
    list.sourceId=src;list.term=kw;list.via=r?.via||'gd';
    if(list.length){
      if(cache.size>=60)cache.delete(cache.keys().next().value);
      cache.set(ck,list);
    }
    return list;
  }

  async function searchAll(kw,n){
    const sources=AUTO.slice(0,2);
    const settled=await Promise.allSettled(sources.map(source=>searchOne(source,kw,n)));
    if(cleaned)throw Error('已关闭');
    const merged=[];const seen=new Set();let firstError;
    settled.forEach((item,index)=>{
      if(item.status==='fulfilled')for(const song of item.value||[]){
        // 同名曲保留不同音源版本，用户可以直接挑 JOOX 的完整音频。
        const k=key(song);
        if(!seen.has(k)){seen.add(k);merged.push(song)}
      }
      else if(!firstError)firstError=item.reason;
    });
    if(!merged.length&&firstError)throw firstError;
    // 自动模式把网易云和 JOOX 的首批结果合并，避免网易云一有结果就把 JOOX 截掉。
    merged.sourceId='auto';merged.term=kw;merged.via='auto';
    return merged.slice(0,Math.min(100,Math.max(n,n*2)));
  }
  const search = (kw, n = 20) => provider.value==='qj'?searchOne('netease',kw,n):curSrc === 'auto' ? searchAll(kw, n) : searchOne(curSrc, kw, n);

  /* 原词搜不到时，去掉括注、破折号再试一次 */
  const simplify = kw => kw
    .replace(/[（(【\[《].*?[）)】\]》]/g, ' ')
    .replace(/\s*[-—–~～|｜/]\s*/g, ' ')
    .replace(/\s+/g, ' ').trim();

  async function searchSmart(kw, n) {
    let r = await search(kw, n);
    if (r.length) return r;
    const s = simplify(kw);
    if (s && s !== kw) r = await search(s, n);
    return r;
  }

  const BRS = [BR, '128'];

  async function urlOf(t, brs) {
    for (const br of (brs || BRS)) {
      try {
        const r = await api({ types: 'url', source: srcOf(t), id: t.id, br });
        if (r && r.url) return r.url.replace(/^http:/, 'https:');
      } catch (err) { throw err; }
    }
    return '';
  }

  const norm = s => String(s || '').replace(/[\s（）()【】\[\]·・,，.。!！?？'"“”]/g, '').toLowerCase();

  /* 本源拿不到链接 → 换别的源找同名曲再试 */
  async function resolve(t) {
    let u, failure;
    try {u=await urlOf(t)} catch(e){
      if(Date.now()<until||cleaned||queue[cur]!==t) throw e;
      failure=e;
      $('jhm-now').textContent='正在尝试其他音源…';
    }
    if (u) return u;
    const kw = (t.name + ' ' + artist(t)).trim();
    const others = AUTO.filter(s => s !== srcOf(t));
    if(curSrc!=='auto'&&curSrc!==srcOf(t)){const at=others.indexOf(curSrc);if(at>=0)others.splice(at,1);others.unshift(curSrc)}
    for (const s of others.slice(0,1)) {
      try {
        const r = await api({ types: 'search', source: s, name: kw, count: 5, pages: 1 });
        if (!Array.isArray(r) || !r.length) continue;
        const cand = r.find(x => norm(x.name) === norm(t.name) && (!artist(t)||norm(artist(x))===norm(artist(t))));
        if(!cand) continue;
        cand.source = cand.source || s;
        u = await urlOf(cand, ['320']);
        if (u) { console.info('[听曲] 本源无链，改用 ' + s); return u; }
      } catch (err) { throw err; }
    }
    if(failure)throw failure;
    return '';
  }

  /* ---------- 歌词 ---------- */
  const lrcCache = new Map();

  /* [mm:ss.xx] 一行可能挂好几个时间戳；[ti:] [by:] 这类元信息不匹配数字，自然被滤掉 */
  function parseLrc(txt) {
    const out = [];
    if (!txt) return out;
    const re = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
    String(txt).split(/\r?\n/).forEach(line => {
      const stamps = [];
      let m; re.lastIndex = 0;
      while ((m = re.exec(line)) !== null) {
        stamps.push(+m[1] * 60 + parseFloat(String(m[2]).replace(':', '.')));
      }
      if (!stamps.length) return;
      const text = line.replace(/\[[^\]]*\]/g, '').trim();
      stamps.forEach(t => out.push({ t, text }));
    });
    return out.sort((a, b) => a.t - b.t);
  }

  /* 翻译按时间戳对齐，差 0.1 秒以内算同一句 */
  function mergeLrc(lyric, tlyric) {
    const a = parseLrc(lyric);
    if (!LRC_TRANS) return a;
    const b = parseLrc(tlyric);
    if (!b.length) return a;
    const map = new Map();
    b.forEach(x => { if (x.text) map.set(Math.round(x.t * 10), x.text); });
    return a.map(x => {
      const k = Math.round(x.t * 10);
      const tr = map.get(k) || map.get(k + 1) || map.get(k - 1) || '';
      return (tr && tr !== x.text) ? { t: x.t, text: x.text, tr } : x;
    });
  }

  async function fetchLyric(t) {
    if(['local','cloud'].includes(srcOf(t)))return [];
    const id = t.lyric_id || t.id;
    const ck = srcOf(t) + ':' + id;
    if (lrcCache.has(ck)) return lrcCache.get(ck);
    let lines = [];
    try {
      const r = await api({ types: 'lyric', source: srcOf(t), id });
      lines = mergeLrc(r && r.lyric, r && r.tlyric);
    } catch (err) { console.warn('[听曲] 取词失败', err); }
    if (lines.length) lrcCache.set(ck, lines);
    return lines;
  }

  function paintLyric() {
    $('jhm-lrc-in').innerHTML = lrcLines.map((l, i) =>
      `<div class="jhm-lrc-l" data-l="${i}">${esc(l.text) || '&nbsp;'}` +
      (l.tr ? `<span class="tr">${esc(l.tr)}</span>` : '') + '</div>').join('');
  }

  /* 把当前句挪到词条正中 */
  function scrollLyric() {
    const inner = $('jhm-lrc-in');
    const el = inner.querySelector('[data-l="' + lrcIdx + '"]') || inner.firstElementChild;
    inner.querySelectorAll('.on').forEach(n => n.classList.remove('on'));
    if (!el) { inner.style.transform = 'none'; return; }
    if (lrcIdx >= 0) el.classList.add('on');
    inner.style.transform =
      'translateY(' + (L.clientHeight / 2 - (el.offsetTop + el.offsetHeight / 2)) + 'px)';
  }

  function syncLyric() {
    if (!lrcLines.length) return;
    const t = audio.currentTime + LRC_OFFSET;
    let i = lrcIdx;
    if (i < 0 || i >= lrcLines.length || t < lrcLines[i].t) i = -1;   // 拖过进度条就从头找
    while (i + 1 < lrcLines.length && lrcLines[i + 1].t <= t) i++;
    if (i === lrcIdx) return;
    lrcIdx = i;
    scrollLyric();
  }

  async function loadLyric(t) {
    const token = ++lrcToken;
    lrcLines = []; lrcIdx = -1;
    paintLyric(); positionLyric();
    const lines = await fetchLyric(t);
    if (token !== lrcToken) return;
    lrcLines = lines;
    if (!lines.length) console.info('[听曲] 此曲无逐句歌词：' + t.name);
    paintLyric(); positionLyric(); syncLyric();
  }

  function clearLyric() {
    lrcToken++; lrcLines = []; lrcIdx = -1;
    paintLyric(); positionLyric();
  }

  /* ---------- 渲染 ---------- */
  let browse=null;
  function footer(){
    if(!browse||mode!=='search'||!results.length)return;
    const b=D.createElement('button');
    b.id='jhm-more';b.type='button';
    b.textContent=provider.value==='qj'?'QJQQ · 已显示本次返回的全部结果':browse.done?'本线路暂无更多结果':browse.error||('继续搜索 · GD 第 '+browse.page+' 页');
    b.disabled=browse.done||provider.value==='qj';
    b.onclick=moreSongs;
    $('jhm-box').appendChild(b);
  }
  async function moreSongs(){
    const state=browse,id=seq,btn=$('jhm-more'),box=$('jhm-box');
    if(!btn||btn.disabled||!state||state.done||mode!=='search')return;
    btn.disabled=true;btn.textContent='正在查找更多歌曲…';
    const active=()=>!cleaned&&state===browse&&seq===id&&mode==='search';
    try{
      const known=new Set(results.map(key));
      let added=0;
      for(let attempt=0;attempt<2&&!state.done&&!added;attempt++){
        const rows=await gdApi({types:'search',source:state.src,name:state.term,count:20,pages:state.page});
        if(!active())return;
        if(!Array.isArray(rows))throw Error('接口返回异常');
        const list=rows.filter(t=>t&&t.id!=null&&typeof t.name==='string').map(t=>({...t,source:t.source||state.src}));
        const signature=JSON.stringify(list.map(key));
        if(!list.length||state.pages.has(signature)){state.done=true;break}
        state.pages.add(signature);state.page++;
        for(const song of list)if(!known.has(key(song))){results.push(song);known.add(key(song));added++}
      }
      note('搜索','GD · '+LABEL(state.src));
      const top=box.scrollTop;
      state.error=added?'':'本批已收录 · 继续搜索';
      render();box.scrollTop=top;
    }catch(e){
      if(!active())return;
      btn.disabled=false;btn.textContent=state.error=explain(e)+' · 点此重试';
    }
  }
  const bond=$('nc-bond'),tab=$('nc-tab');
  function closeBond(){
    leaveTalk();p.classList.remove('nc-bond-open');tab.classList.remove('active');bond.hidden=true;bond.replaceChildren();
  }
  function room(){
    const st=typeof SillyTavern!=='undefined'?SillyTavern:W.SillyTavern?.getContext?.();
    if(!st)return null;
    const group=st.groupId!=null&&st.groupId!=='';
    const actor=group?null:st.characters?.[st.characterId];
    const id=group?'g:'+st.groupId:actor?.avatar?'a:'+actor.avatar:null;
    if(!id)return null;
    const chatId=st.getCurrentChatId?.()||'';
    const base=['nc-1',st.user?.handle||st.userHandle||'',id];
    return {group,name:group?'当前群聊':actor.name||st.name2,theme:JSON.stringify(base),chat:chatId?JSON.stringify([...base,chatId]):null,messages:st.chat||[]};
  }
  // 共听对话仅保存在本次运行的内存中，各聊天和曲目独立。
  const conversations=new Map();
  let activeTalk=null,inFlight=null,roomVersion=0;
  function leaveTalk(){
    if(activeTalk&&conversations.has(activeTalk))conversations.get(activeTalk).paint=null;
    activeTalk=null;p.classList.remove('nc-whisper');
  }
  function talkKey(ctx,t){return JSON.stringify([ctx.chat,ident(t)])}
  function openTalk(ctx,t){
    if(!ctx.chat||ctx.group||!t)return showBond('请在单人对话中先选择一首歌');
    const k=talkKey(ctx,t);
    if(!conversations.has(k))conversations.set(k,{turns:[],draft:'',context:false});
    const state=conversations.get(k);
    activeTalk=k;p.classList.add('nc-whisper');
    bond.innerHTML=`<div class="nc-wh-head"><button id="nc-return">‹ 共听</button><strong></strong><button id="nc-empty">清空</button></div>
      <div class="nc-info" id="nc-song"></div>
      <div class="nc-talk" role="log" aria-live="polite"></div>
      <div class="nc-actions"><button id="nc-feel">听后感</button><button id="nc-memory">想起我们</button></div>
      <label class="nc-consent"><input type="checkbox" id="nc-history">带上最近 6 条可见对话</label>
      <div class="nc-compose"><textarea rows="1" maxlength="1200" placeholder="想对你说…" aria-label="共听回复"></textarea><button id="nc-send">发送</button></div>
      <div class="nc-info">调用酒馆模型，可能计费 · 私语仅本次保留</div>`;
    const log=bond.querySelector('.nc-talk'),box=bond.querySelector('textarea'),history=$('nc-history');
    const feel=$('nc-feel'),memory=$('nc-memory'),send=$('nc-send'),empty=$('nc-empty');
    bond.querySelector('strong').textContent=ctx.name+' · 耳边私语';
    $('nc-song').textContent='♫ '+t.name+' · '+artist(t);
    box.value=state.draft;history.checked=state.context;
    box.oninput=()=>state.draft=box.value;
    history.onchange=()=>state.context=history.checked;
    $('nc-return').onclick=()=>{showBond();positionPanel()};
    function paint(){
      if(!log.isConnected||activeTalk!==k)return;
      log.replaceChildren();
      function line(value,cl){
        const el=D.createElement('div');el.className=cl;el.textContent=value;log.appendChild(el);
      }
      if(!state.turns.length&&!state.pending)line('想听听'+ctx.name+'的感受吗？也可以先说说这首歌让你想起了什么。','nc-info');
      for(const item of state.turns)line(item.content,item.role==='user'?'nc-line nc-mine':'nc-line');
      if(state.pending){line(state.pending,'nc-line nc-mine');line(ctx.name+' 正在想…','nc-info')}
      if(state.error)line(state.error,'nc-info');
      for(const btn of [feel,memory,send,empty])btn.disabled=!!state.pending;
      log.scrollTop=log.scrollHeight;
    }
    state.paint=paint;
    empty.onclick=()=>{
      if(state.pending||!W.confirm('清空这首歌在本次对话中的共听私语？'))return;
      state.turns=[];state.draft=box.value='';state.error='';state.context=history.checked=false;paint();
    };
    async function ask(text,typed=false){
      if(!text.trim()||state.pending||cleaned)return;
      if(inFlight){state.error='上一条共听回复还在生成，请稍等。';paint();return}
      const live=room();
      if(!live||live.chat!==ctx.chat||!queue[cur]||talkKey(live,queue[cur])!==k)return showBond();
      if(typeof generateRaw!=='function'){state.error='当前酒馆助手没有提供生成接口，请检查版本和模型连接。';paint();return}
      const version=roomVersion,request={};
      inFlight=request;state.pending=text;state.error='';
      if(typed)state.draft=box.value='';
      paint();
      try{
        const prompts=[
          {role:'system',content:'按以下角色卡扮演'+live.name+'，在音乐播放器的小窗和用户聊天。'},
          'char_description','char_personality','scenario',
          {role:'system',content:'正在共听《'+t.name+'》演唱者：'+artist(t)+'。你只有曲目信息，没有音频和歌词。用角色自然的口吻回应，贴近双方关系，可以写一个小动作。不要捏造听见的细节、歌词或共同经历，不替用户说话。不输出思考、标签、标题或主线剧情。中文一到三句。'}
        ];
        if(history.checked){
          const recent=live.messages.filter(m=>!m.is_system&&!m.is_hidden&&typeof m.mes==='string'&&m.mes.trim()).slice(-6);
          for(const m of recent)prompts.push({role:m.is_user?'user':'assistant',content:m.mes.slice(-1600)});
          prompts.push({role:'system',content:'以上是主聊天背景，下面继续共听小窗的对话。'});
        }
        prompts.push(...state.turns.slice(-10),'user_input');
        const result=await generateRaw({ordered_prompts:prompts,user_input:text,should_silence:true,should_stream:false,max_chat_history:0});
        const reply=typeof result==='string'?result.replace(/<think>[\s\S]*?<\/think>/gi,'').trim():'';
        if(cleaned)return;
        if(version!==roomVersion||room()?.chat!==ctx.chat)throw Error('changed');
        if(!reply)throw Error('empty');
        state.turns.push({role:'user',content:text},{role:'assistant',content:reply});
      }catch(e){
        if(typed&&!state.draft){state.draft=text;if(box.isConnected)box.value=text}
        state.error=e?.message==='changed'?'聊天已切换，未使用上一次回复。':'没有收到回复，请检查酒馆的模型连接后重试。';
      }finally{
        if(inFlight===request)inFlight=null;
        state.pending='';state.paint?.();
      }
    }
    feel.onclick=()=>ask('一起听这首歌的时候，你心里在想什么？');
    memory.onclick=()=>ask('这首歌会让你想到我们之间的什么？也可以告诉我你想和我一起做的事。');
    send.onclick=()=>ask(box.value.trim(),true);
    box.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send.click()}};
    paint();positionPanel();
  }
  function showBond(message=''){
    leaveTalk();
    p.classList.add('nc-bond-open');bond.hidden=false;bond.replaceChildren();
    for(const id of ['jhm-liked','jhm-back'])$(id).classList.remove('active');
    tab.classList.add('active');
    function node(parent,tag,text,cls,action){
      const el=D.createElement(tag);el.className=cls||'';el.textContent=text;parent.appendChild(el);
      if(action)el.onclick=()=>{try{
        const live=room();
        if(!live||live.chat!==ctx.chat||live.theme!==ctx.theme){showBond();return}
        action(live);
      }catch{showBond('操作失败，请检查浏览器存储。')}};
      return el;
    }
    let ctx,theme,marks;
    try{
      ctx=room();
      if(!ctx){node(bond,'div','打开角色卡或群聊后，就可以一起听歌了。','nc-info');return}
      theme=JSON.parse(W.localStorage.getItem(ctx.theme)||'null');
      marks=ctx.chat?JSON.parse(W.localStorage.getItem(ctx.chat)||'[]'):[];
      if(!Array.isArray(marks))throw Error();
    }catch{node(bond,'div','暂时无法读取角色或本地记录。','nc-info');return}
    const song=queue[cur];
    const snapshot=song&&{name:song.name,artist:artist(song),source:srcOf(song),id:song.id,lyric_id:song.lyric_id};
    const playSaved=t=>{
      if(!t||!t.name||t.id==null)return;
      merge([t]);onlyLiked=false;play(queue.findIndex(q=>ident(q)===ident(t)));
    };
    node(bond,'div','与 '+ctx.name+' 共听 · '+(song?song.name:'请先选择一首歌'));
    node(bond,'button','耳边私语 · 听后感与对话','nc-entry',live=>openTalk(live,queue[cur]));
    const actions=node(bond,'div','','nc-actions');
    node(actions,'button',theme?'更换专曲':'设为专曲','',()=>{
      if(!snapshot)return showBond('请先从曲单选一首歌');
      W.localStorage.setItem(ctx.theme,JSON.stringify(snapshot));showBond('已记住这首专曲');
    });
    node(actions,'button','标记最新对话','',live=>{
      if(!snapshot||!ctx.chat)return showBond('请先选歌并打开对话');
      let i=live.messages.length-1;
      while(i>=0&&(live.messages[i].is_system||!live.messages[i].mes))i--;
      if(i<0)return showBond('还没有可标记的对话');
      const m=live.messages[i],time=String(m.send_date??'');
      const next=[{i,time,t:snapshot},...marks.filter(x=>x.i!==i||x.time!==time)];
      W.localStorage.setItem(ctx.chat,JSON.stringify(next));showBond('已标记第 '+i+' 楼');
    });
    node(bond,'div',message||'仅本机保存 · 点击歌名播放，点击楼层回看','nc-info');
    if(theme){
      const row=node(bond,'div','','nc-mark');
      node(row,'button','♪ 专曲 · '+theme.name,'',()=>playSaved(theme));
      node(row,'button','解除','',()=>{W.localStorage.removeItem(ctx.theme);showBond()});
    }
    for(const [idx,mark] of marks.entries()){
      const row=node(bond,'div','','nc-mark');
      node(row,'button',mark.t.name,'',()=>playSaved(mark.t));
      node(row,'button','#'+mark.i,'',live=>{
        let i=mark.i;
        if(mark.time&&String(live.messages[i]?.send_date)!==mark.time){
          const matches=live.messages.map((m,j)=>String(m.send_date)===mark.time?j:-1).filter(j=>j>=0);
          if(matches.length!==1)return showBond('原楼层已变动，无法确定位置');
          i=matches[0];
        }
        const el=D.querySelector('#chat .mes[mesid="'+Number(i)+'"]');
        if(!el)return showBond('请先向上加载这段历史对话');
        el.scrollIntoView({block:'center',behavior:'smooth'});p.classList.remove('on');positionLyric();
      });
      node(row,'button','移除','',()=>{W.localStorage.setItem(ctx.chat,JSON.stringify(marks.filter((_,j)=>j!==idx)));showBond()});
    }
  }
  tab.onclick=()=>{seq++;if(!bond.hidden){mode='queue';render()}else showBond()};
  function render() {
    closeBond();
    paintCard();
    const box = $('jhm-box'), arr = mode === 'queue' ? queue : results;
    $('jhm-lbl').textContent = mode === 'queue' ? '曲单 · '+queue.length : '搜索 · '+results.length;
    const liked=queue.filter(t=>t.jhmLiked===true).length;
    $('jhm-liked').textContent='收藏 '+liked;
    $('jhm-liked').classList.toggle('active',onlyLiked&&mode==='queue');
    $('jhm-back').classList.toggle('active',!onlyLiked&&mode==='queue');
    if(mode==='queue'&&onlyLiked&&!liked){box.innerHTML='<div class="jhm-tip">还没有收藏<br>点曲目旁的爱心，把喜欢的歌留在这里。</div>';return}
    if (!arr.length) {
      box.innerHTML = `<div class="jhm-tip">${mode === 'queue'
        ? '曲单空空。<br>搜一首，或等他哼一句。'
        : (curSrc === 'auto'
            ? '自动搜索无结果。<br>换个写法，或单点某个源试试。'
            : '「' + esc(LABEL(curSrc)) + '」没有这首。<br>右上角换个源再找。')}</div>`;
      return;
    }
    box.innerHTML = arr.map((t, i) => mode==="queue"&&onlyLiked&&!t.jhmLiked?"":`
      <div class="jhm-row ${mode === 'queue' && i === cur ? 'cur' : ''}"
           style="animation-delay:${Math.min(i, 9) * .035}s" data-i="${i}">
        <div class="n">${esc(t.name)}</div>
        <div class="a">${esc(artist(t))}<span class="jhm-tag">${esc(LABEL(srcOf(t)))}</span></div>
        ${mode === 'queue' ? '<button aria-label="切换收藏" class="star '+(t.jhmLiked?'liked':'')+'" data-star="'+i+'">'+glyph('heart')+'</button><button aria-label="移出曲单" class="x" data-x="' + i + '">'+glyph('x')+'</button>' : ''}
      </div>`).join('');
    footer();
  }
  render();
  $('jhm-now').textContent=queue[cur]?queue[cur].name+' · '+artist(queue[cur]):'';
  $('jhm-box').addEventListener('click', e => {
    const star=e.target.closest('[data-star]');
    if(star){const song=queue[+star.dataset.star];song.jhmLiked=!song.jhmLiked;saveQueue();render();return}
    const x = e.target.closest('[data-x]');
    if (x) {
      e.stopPropagation();
      const i = +x.dataset.x;
      removed={song:queue[i],index:i};undo.hidden=false;W.clearTimeout(undoId);
      undoId=W.setTimeout(()=>{undo.hidden=true;removed=null},8000);
      queue.splice(i, 1);
      if (cur === i) {
        cur = -1; track++; audio.pause();audio.removeAttribute("src");audio.load(); $('jhm-now').textContent = '—';
        ball.classList.remove('playing'); clearLyric();
      } else if (cur > i) cur--;
      saveQueue();
      render(); return;
    }
    const row = e.target.closest('[data-i]'); if (!row) return;
    const i = +row.dataset.i;
    if (mode === 'queue') play(i);
    else {
      if(browse)browse.top=$('jhm-box').scrollTop;
      onlyLiked=false;const t = results[i];
      if(t.source==='catalog'){
        const url=/^https:\/\/music\.apple\.com\//.test(t.page)?t.page:'https://music.apple.com/tw/search?term='+encodeURIComponent(t.name+' '+artist(t));
        W.open(url,'_blank','noopener,noreferrer');return;
      }
      const at = queue.findIndex(q => key(q) === key(t));
      if (at >= 0) { mode = 'queue'; render(); play(at); }
      else { queue.push(t); saveQueue(); mode = 'queue'; render(); play(queue.length - 1); }
    }
  });

  /* ---------- 播放 ---------- */
  async function play(i) {
    if (i < 0 || i >= queue.length) return;
    seq++; cur = i;
    saveQueue();
    const t = queue[i];
    $('jhm-now').textContent = '⟨载⟩ ' + t.name;
    $('jhm-t1').textContent = $('jhm-t2').textContent = '00:00';
    $('jhm-fill').style.width = '0%';
    mode = 'queue'; render();
    const ticket=++track;
    playing(false);ball.classList.remove('playing');
    audio.pause(); audio.removeAttribute('src');audio.load();clearLyric();
    await startTrack(t,ticket);
  }
  function randomTrackIndex() {
    if (queue.length < 2) return queue.length ? 0 : -1;
    let index;
    do { index = Math.floor(Math.random() * queue.length); } while (index === cur);
    return index;
  }

  function next(fromEnded = false) {
    if(fromEnded&&deadline&&Date.now()>=deadline){checkSleep();return}
    if (!queue.length) return;
    if (fromEnded && playMode === 'single') {
      audio.currentTime = 0;
      audio.play().catch(err => console.warn('[听曲] 单曲循环续播失败', err));
      return;
    }
    const index = playMode === 'random' ? randomTrackIndex() : (cur + 1) % queue.length;
    play(index);
  }

  function prev() {
    if (!queue.length) return;
    const index = playMode === 'random'
      ? randomTrackIndex()
      : (cur - 1 + queue.length) % queue.length;
    play(index);
  }

  $('jhm-pp').onclick = () => {
    if (!audio.src) { if (queue.length) play(cur < 0 ? 0 : cur); return; }
    if (audio.paused) { audio.play().catch(()=>{if(!cleaned){playing(false);$('jhm-now').textContent='请重新点选曲目'}}); playing(true); ball.classList.add('playing'); }
    else { audio.pause(); playing(false); ball.classList.remove('playing'); }
  };
  $('jhm-next').onclick = () => next(false);
  $('jhm-prev').onclick = prev;
  $('jhm-back').onclick = () => { onlyLiked=false;seq++; mode = 'queue'; render(); };
  audio.addEventListener('error',()=>{if(cleaned||!audio.getAttribute('src'))return;
    $('jhm-now').textContent='音频加载失败，点曲目重试或换源';ball.classList.remove('playing');$('jhm-pp').textContent='▷'});
  audio.addEventListener('ended', () => next(true));
  const fmt = s => {
    if (!isFinite(s) || s < 0) return '00:00';
    const m = Math.floor(s / 60), q = Math.floor(s % 60);
    return (m < 10 ? '0' : '') + m + ':' + (q < 10 ? '0' : '') + q;
  };
  function tick() {
    $('jhm-t1').textContent = fmt(audio.currentTime);
    $('jhm-t2').textContent = fmt(audio.duration);
    $('jhm-fill').style.width = (audio.duration ? audio.currentTime / audio.duration * 100 : 0) + '%';
    syncLyric();
  }
  audio.addEventListener('timeupdate', tick);
  audio.addEventListener('loadedmetadata', tick);
  audio.addEventListener('durationchange', tick);
  audio.addEventListener('seeked', syncLyric);
  $('jhm-bar').onclick = e => {
    if (!audio.duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    audio.currentTime = (e.clientX - r.left) / r.width * audio.duration;
  };

  /* ---------- 搜索 ---------- */
  async function doSearch() {
    if($('jhm-kw').value.trim())closeBond();
    const kw = $('jhm-kw').value.trim(); if (!kw) return;
    if(browse&&browse.kw===kw&&browse.selected===curSrc&&results.length&&mode==='queue'){
      seq++;mode='search';render();$('jhm-box').scrollTop=browse.top;return;
    }
    browse=null;
    $('jhm-box').innerHTML = '<div class="jhm-tip">寻曲中……</div>';
    const id=++seq;
    try{
      if(provider.value==='catalog'){await showCatalog(kw,id);return}
      const rows=await searchSmart(kw,20);
      if(cleaned||id!==seq)return;
      const unique=new Map();
      for(const t of rows)if(!unique.has(key(t)))unique.set(key(t),t);
      results=[...unique.values()];
      note('搜索',rows.via==='qj'||provider.value==='qj'?'QJQQ · 网易云':'GD · '+LABEL(rows.sourceId||curSrc));
      const first=rows.via==='qj'?1:2;
      browse={kw,selected:curSrc,src:rows.sourceId,term:rows.term,page:first,pages:new Set(first===1?[]:[JSON.stringify(rows.map(key))]),done:rows.sourceId==='auto',top:0};
      mode='search';render();$('jhm-box').scrollTop=0;
    }catch(e){
      if(cleaned||id!==seq)return;
      $('jhm-box').innerHTML='<div class="jhm-tip">'+esc(provider.value==='qj'?'QJQQ 连接失败或暂不可用，请稍后重试':explain(e))+'</div>';
    }
  }
  $('jhm-go').onclick = doSearch;
  $('jhm-kw').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });

  /* ---------- 标签自动点曲 ---------- */
  async function addByName(kw, autoplay) {
    if (!kw||provider.value==='catalog') return;
    try {
      const r = await searchSmart(kw, 5);
      if (!r.length) { console.warn('[听曲] 未找到：' + kw); return; }
      const t = r[0];
      if (queue.some(q => key(q) === key(t))) return;
      if(cleaned)return;
      queue.push(t);
      saveQueue();
      if (mode === 'queue') render();
      if (autoplay && (audio.paused || !audio.src)) play(queue.length - 1);
      else {
        ball.classList.add('playing');
        setTimeout(() => { if (audio.paused) ball.classList.remove('playing'); }, 3000);
      }
    } catch (err) { console.warn('[听曲] 自动点曲失败', err); }
  }

  function scan(text) {
    if (!text) return;
    TAG.lastIndex = 0;
    let m, first = audio.paused || !audio.src;
    while ((m = TAG.exec(text)) !== null) {
      addByName(m[1].trim().replace(/[《》“”"']/g, ''), first);
      first = false;
    }
  }

  async function scanMessage(id) {
    try {
      const msgs = await getChatMessages(id);
      scan(msgs && msgs[0] && msgs[0].message);
    } catch (err) { console.warn('[听曲]', err); }
  }

  if (typeof eventOn === 'function' && typeof tavern_events !== 'undefined') {
    if(tavern_events.CHAT_CHANGED)eventOn(tavern_events.CHAT_CHANGED,()=>{roomVersion++;if(!cleaned&&!bond.hidden)showBond()});
    eventOn(tavern_events.MESSAGE_RECEIVED, scanMessage);
    if (tavern_events.MESSAGE_SENT) {
      eventOn(tavern_events.MESSAGE_SENT, scanMessage);
    } else {
      console.warn('[听曲] 当前酒馆助手没有用户消息事件，只有 AI 回复可自动点曲。');
    }
  } else {
    console.warn('[听曲] 未取到酒馆助手事件接口，自动点曲不可用，手动搜索仍正常。');
  }

  /* 私人音乐库 */
  const shelf=$('nc-shelf'),notice=$('nc-notice'),lib=$('nc-library'),picker=$('nc-pick');
  const indexField='nc_private_files_v1';
  let blobURL='',uploadMode=false,libraryEpoch=0;
  function releaseBlob(){if(blobURL)W.URL.revokeObjectURL(blobURL);blobURL=''}
  function dbOp(action,value){
    return new Promise((ok,fail)=>{
      const open=W.indexedDB.open('nocturne-audio-v1',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('tracks',{keyPath:'id'});
      open.onerror=()=>fail(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('tracks',action==='put'?'readwrite':'readonly');
        const store=tx.objectStore('tracks'),req=action==='list'?store.getAllKeys():store[action](value);
        tx.oncomplete=()=>{ok(req.result);db.close()};
        tx.onabort=()=>{fail(tx.error);db.close()};
      };
    });
  }
  function privateURL(id){
    if(!/^nc-[0-9a-f]{32}\.(mp3|flac|m4a)$/.test(id))throw Error('文件标识无效');
    return new URL('/user/files/'+id,W.location.origin).href;
  }
  function uploadSong(file,ext){
    return timed('酒馆上传',async()=>{
      const ctx=typeof SillyTavern!=='undefined'?SillyTavern:W.SillyTavern?.getContext?.();
      if(!ctx?.getRequestHeaders||typeof updateVariablesWith!=='function')throw Error('请在酒馆助手中打开');
      const id='nc-'+Array.from(W.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')+'.'+ext;
      const raw=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=()=>fail(reader.error);reader.readAsDataURL(file)});
      const res=await W.fetch('/api/files/upload',{method:'POST',credentials:'same-origin',headers:{...ctx.getRequestHeaders(),'Content-Type':'application/json'},body:JSON.stringify({name:id,data:raw})});
      if(!res.ok)throw Error(res.status===413?'文件超过酒馆或反代上传限制':'上传 HTTP '+res.status);
      const data=await res.json();
      if(!['/user/files/'+id,'user/files/'+id].includes(data.path))throw Error('返回的文件路径不匹配');
      const song={id,source:'cloud',name:file.name.replace(/\.[^.]+$/,''),artist:'私人音乐库'};
      updateVariablesWith(v=>{v[indexField]=[...(v[indexField]||[]),song];return v},scope);
      if(!getVariables(scope)[indexField]?.some(t=>t.id===id))throw Error('文件已上传，目录未写入');
      return song;
    });
  }
  function localSong(id){return {id,source:'local',name:id.split('|').slice(2).join('|').replace(/\.[^.]+$/,''),artist:'本机音乐'}}
  async function refreshLibrary(){
    const version=++libraryEpoch;let rows=[],errors=[];
    try{rows=(getVariables(scope)[indexField]||[]).filter(x=>x.source==='cloud'&&typeof x.name==='string')}catch{errors.push('酒馆目录不可用')}
    try{rows.push(...(await dbOp('list')).map(localSong))}catch{errors.push('本机存储不可用')}
    if(cleaned||version!==libraryEpoch)return;
    lib.replaceChildren();
    for(const t of rows){
      const b=D.createElement('button');b.type='button';b.textContent=LABEL(t.source)+' · '+t.name;
      b.onclick=()=>{merge([t]);onlyLiked=false;shelf.open=false;play(queue.findIndex(x=>key(x)===key(t)))};
      lib.appendChild(b);
    }
    if(!rows.length)lib.textContent='还没有音乐文件';
    if(errors.length)lib.append(D.createTextNode(' · '+errors.join(' · ')));
  }
  $('nc-local').onclick=()=>{uploadMode=false;picker.click()};
  $('nc-upload').onclick=()=>{uploadMode=true;picker.click()};
  $('nc-refresh').onclick=refreshLibrary;
  picker.onchange=async()=>{
    const files=Array.from(picker.files),cloud=uploadMode;picker.value='';
    if(!files.length)return;
    if(cloud&&!W.confirm('将 '+files.length+' 个文件上传至当前酒馆账号，共 '+(files.reduce((a,f)=>a+f.size,0)/1048576).toFixed(1)+' MB。请确认你有权保存，且该账号仅供本人使用。'))return;
    const errors=[];let count=0;
    $('nc-local').disabled=$('nc-upload').disabled=true;
    try{
      for(const file of files){
        if(cleaned)return;
        notice.textContent=(cloud?'上传':'保存')+'中 · '+file.name;
        try{
          const ext=file.name.split('.').pop().toLowerCase();
          if(!['mp3','flac','m4a'].includes(ext)||!file.size)throw Error('格式不支持或文件为空');
          if(cloud)await uploadSong(file,ext);
          else{const id=[file.size,file.lastModified,file.name].join('|');await dbOp('put',{id,file})}
          count++;
        }catch(e){errors.push(file.name+' · '+reason(e))}
      }
      notice.textContent='已保存 '+count+' 首，点下方歌名加入曲单并播放。'+errors.join('；');
      await refreshLibrary();
    }finally{if(!cleaned)$('nc-local').disabled=$('nc-upload').disabled=false}
  };
  async function showCatalog(term,id){
    try{
      const songs=await catalog(term);
      if(cleaned||seq!==id)return;
      browse=null;mode='search';results=songs;render();$('jhm-box').scrollTop=0;
      if(!songs.length)$('jhm-box').textContent='Apple 目录没有匹配结果';
    }catch(e){if(!cleaned&&id===seq)$('jhm-box').textContent='Apple 目录 · '+reason(e)}
  }
  function links(){
    const song=queue[cur],term=(song?song.name+' '+artist(song):$('jhm-kw').value).trim();
    $('nc-lookup').textContent=term?'查找 · '+term:'先选歌，或先在搜索框输入关键词';
    const list=$('nc-links');list.replaceChildren();
    for(const [label,base] of Object.entries({'Apple 目录':'','街声':'https://streetvoice.com/search/?q=','Spotify':'https://open.spotify.com/search/','YouTube Music':'https://music.youtube.com/search?q=','SoundCloud':'https://soundcloud.com/search/sounds?q='})){
      const b=D.createElement('button');b.type='button';b.textContent=label;b.disabled=!term;
      b.onclick=()=>{
        if(base)W.open(base+encodeURIComponent(term),'_blank','noopener,noreferrer');
        else{shelf.open=false;closeBond();$('jhm-kw').value=term;$('jhm-box').textContent='查询 Apple 目录…';showCatalog(term,++seq)}
      };list.append(b,D.createTextNode(' '));
    }
  }
  shelf.ontoggle=()=>{if(cleaned)return;if(shelf.open){closeBond();links();refreshLibrary();paintHealth()}positionPanel()};
  audio.addEventListener('play',()=>{if(shelf.open)links()});
  const healthTick=W.setInterval(()=>{if(shelf.open)paintHealth()},1000);
  $('nc-retry').onclick=()=>{blocked=failures=0;paintHealth();$('nc-check').click()};
  $('nc-check').onclick=async()=>{
    const b=$('nc-check');b.disabled=true;b.textContent='检测中…';
    const q={types:'search',source:'netease',name:'许飞',pages:1,count:3};
    await Promise.allSettled([lookupQj(q),catalog('许飞',3),gdApi(q,true),...Object.entries(routes).map(([id,base])=>timed(names[id]+'歌词',async()=>{
      const l=await requestPublic(base+'?server=netease&type=lrc&id=306675');
      if(!/\[\d+:\d+/.test(l))throw Error('未返回时间轴');
    }))]);
    if(!cleaned){b.disabled=false;b.textContent='检测线路';paintHealth()}
  };
  /* ---------- 开关 ---------- */
  ball.onclick = () => {
    if (suppressBallClick) return;
    menu.hidden=true;p.classList.toggle('on');
    if (p.classList.contains('on')) {
      seq++;mode='queue';render();status();
      positionPanel();
      showPrefs(false);
    }
    positionLyric();
  };

  /* ---------- 重载/条目卸载清理 ----------
     条目通常运行在一个沙箱 iframe 中，而播放器 DOM 和 Audio 在父页面里。
     条目关闭时 iframe 会被卸载，因此要在当前窗口的卸载生命周期里主动清理父页面。
  */
  const statusWatch=new W.MutationObserver(paintCard);
  statusWatch.observe($('jhm-now'),{childList:true,characterData:true,subtree:true});
  paintCard();
  for(const event of ['playing','pause','ended','error','waiting'])audio.addEventListener(event,()=>p.classList.toggle('nc-playing',event==='playing'));
  let cleaned=false, watcher, timer;
  const owner=window.frameElement, doc=document;
  function cleanup(){
    if(cleaned)return;
    conversations.clear();cleaned=true; ++track; ++seq; ++lrcToken;
    const safe=fn=>{try{fn()}catch(e){console.warn('[听曲]',e)}};
    D.removeEventListener('visibilitychange',checkSleep);W.clearTimeout(undoId);W.clearInterval(clockId);
    statusWatch.disconnect();safe(()=>watcher?.disconnect());
    safe(()=>W.clearInterval(timer));
    for(const el of [ball,L,p,css])safe(()=>el.remove());
    safe(()=>audio.pause());safe(releaseBlob);W.clearInterval(healthTick);
    safe(()=>{audio.removeAttribute('src');audio.load()});
    dragCleanups.forEach(safe);
    safe(()=>W.removeEventListener('resize',onViewportResize));
    if(W.__jhmCleanup===cleanup)W.__jhmCleanup=null;
    for(const name of ['pagehide','beforeunload','unload'])safe(()=>window.removeEventListener(name,cleanup));
  }
  W.__jhmCleanup=cleanup;
  for(const name of ['pagehide','beforeunload','unload'])window.addEventListener(name,cleanup,{once:true});
  if(owner){
    const check=()=>{if(!owner.isConnected||owner.contentDocument!==doc||W.__jhmCleanup!==cleanup)cleanup()};
    watcher=new W.MutationObserver(check);
    watcher.observe(D.documentElement,{childList:true,subtree:true});
    timer=W.setInterval(check,1500);
    check();
  }
})();
