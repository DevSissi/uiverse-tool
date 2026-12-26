const $ = selector => document.querySelector(selector);
let english = new URLSearchParams(location.search).get('lang') === 'en';
const t = (zh, en) => english ? en : zh;
const components = document.querySelectorAll('.components button');
const targets = document.querySelectorAll('.targets button');
const dialog = $('dialog');
const keys = $('.keys');
const artwork = new URL(keys.src);
// 单文件版重复选中同一格式时，浏览器会沿用 data URL 的动画进度。
// 共用同一份 SVG 数据，每次切换只创建新的播放地址。
const embeddedArt = artwork.protocol === 'data:'
  ? new Blob([Uint8Array.from(atob(artwork.pathname.split(',')[1]), c => c.charCodeAt(0))], { type: 'image/svg+xml' })
  : null;
let playbackUrl;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const language = $('.language');
const translations = Array.from(document.querySelectorAll('[data-en]'), el => [el, el.textContent]);
const labels = Array.from(document.querySelectorAll('[data-label]'), el => [el, el.getAttribute('aria-label')]);
const hints = {
  switch: ['点击切换昼夜', 'Toggle day and night'],
  button: ['悬停查看动效', 'Hover over the button'],
  rating: ['点击星星评分', 'Choose a rating'],
  input: ['试着输入文字', 'Type in the field'],
  checkbox: ['点击勾选', 'Click to select'],
  loader: ['', ''],
};

function animate(el, frames, duration = 270, delay = 0) {
  if (reduced.matches) return;
  for (const animation of el.getAnimations()) {
    if (animation.id === 'uivs') animation.cancel();
  }
  el.animate(frames, {
    id: 'uivs', duration, delay, fill: 'backwards',
    easing: 'cubic-bezier(.2,.72,.25,1)',
  });
}

function reveal(el, delay = 0) {
  animate(el, [
    { opacity: .1, transform: 'translateY(6px)' },
    { opacity: 1, transform: 'none' },
  ], 260, delay);
}

// SVG 作为图片载入时，浏览器不一定会向它传递页面的动态效果偏好。
let languageTimer;
function lightKeys(all = false) {
  clearTimeout(languageTimer);
  const format = target.textContent.toLowerCase();
  const burst = all && !reduced.matches;
  const id = burst ? 'language' : format + (reduced.matches ? '-still' : '');
  if (artwork.hash !== '#' + id || burst) {
    if (embeddedArt) {
      if (playbackUrl) URL.revokeObjectURL(playbackUrl);
      playbackUrl = URL.createObjectURL(embeddedArt);
      artwork.href = playbackUrl;
    }
    artwork.hash = id;
    keys.src = artwork.href;
  }
  if (burst) languageTimer = setTimeout(lightKeys, 1150);
}

function setPreviewLabels(id, host) {
  const shadow = host.shadowRoot;
  if (id === 'loader') {
    $('#playback').textContent = host.hasAttribute('data-paused')
      ? t('播放动画', 'Play animation')
      : t('暂停动画', 'Pause animation');
  } else if (id === 'rating') {
    shadow.querySelectorAll('input').forEach(input => {
      const rating = input.value + t(' 星', ' / 5');
      input.setAttribute('aria-label', rating);
      input.nextElementSibling.title = rating;
    });
  } else if (id === 'switch' || id === 'input') {
    shadow.querySelector('input').setAttribute('aria-label', t(...hints[id]));
  }
}

function translate() {
  document.documentElement.lang = t('zh-CN', 'en');
  for (const [el, text] of translations) el.textContent = t(text, el.dataset.en);
  for (const [el, label] of labels) el.setAttribute('aria-label', t(label, el.dataset.label));
  language.hreflang = t('en', 'zh-CN');
  language.href = '?lang=' + language.hreflang;
  language.setAttribute('aria-label', t('Switch to English', '切换到中文'));
  $('.targets').setAttribute('aria-label', t('输出格式', 'Output format'));
  $('meta[name="description"]').content = $('.intro p').textContent;
  document.querySelectorAll('.docs').forEach(link => {
    link.href = link.href.replace(/README(?:\.zh-CN)?\.md/, t('README.zh-CN.md', 'README.md'));
    if (link.hash) link.hash = t('安装', 'install');
  });
  for (const button of document.querySelectorAll('button[title]')) button.title = button.getAttribute('aria-label');
  for (const [id, host] of previews) setPreviewLabels(id, host);
  $('#hint').textContent = t(...hints[selected.dataset.id]);
}

// 示例有各自的 button、input 和 SVG 样式。独立的 Shadow DOM 让它们互不影响，也能保留交互状态。
function createPreview(id) {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const { html, css } = samples[id].files;
  const style = document.createElement('style');
  style.textContent = css + `
    .theme-switch__checkbox {
      display: block;
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
    }
    .theme-switch__checkbox:focus-visible + div, .rating input:focus-visible + label {
      outline: 3px solid var(--purple);
      outline-offset: 3px;
    }
    .rating label { line-height: 1.3; }
    @media (prefers-color-scheme: dark) {
      #wifi-loader { --text-color: var(--text); --front-color: var(--purple); }
    }
    :host([data-paused]) *, :host([data-paused]) *::before, :host([data-paused]) *::after {
      animation-play-state: paused !important;
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::after, *::before { transition: none !important; }
    }
  `;
  shadow.innerHTML = html;
  shadow.prepend(style);
  if (id === 'loader') {
    host.toggleAttribute('data-paused', reduced.matches);
    $('#playback').addEventListener('click', () => {
      host.toggleAttribute('data-paused');
      setPreviewLabels(id, host);
    });
  }
  setPreviewLabels(id, host);
  $('#stage').append(host);
  return host;
}

const previews = new Map();
let selected = $('.components [aria-pressed=true]');
let target = $('.targets [aria-pressed=true]');
let sourceCode;

function highlight(element, text) {
  const tokens = /("[^"\n]*"|'[^'\n]*'|<\/?[\w-]+|\b(?:const|class|return|render|import|from|export|default|extends)\b|#[\da-fA-F]{3,8}\b|[\d.]+(?:px|em|rem)\b)/g;
  for (const [index, part] of text.split(tokens).entries()) {
    if (index % 2 === 0) {
      element.append(part);
    } else {
      const token = document.createElement(part.startsWith('<') ? 'b' : /^["'#\d.]/.test(part) ? 'i' : 'em');
      token.textContent = part;
      element.append(token);
    }
  }
}

function showExcerpt(format) {
  const excerpt = $('#excerpt');
  const lines = sourceCode.trimEnd().split('\n');
  // Vue 与 Lit 把样式放在模板之前。节选从组件结构开始，行号仍指向完整文件。
  const start = { react: 'const ', vue: '<template>', lit: '  render()' }[format];
  const offset = start ? lines.findIndex(line => line.startsWith(start)) : 0;
  excerpt.replaceChildren();
  lines.slice(offset, offset + 9).forEach((line, index) => {
    const row = document.createElement('span');
    row.className = 'line';
    row.dataset.n = offset + index + 1;
    highlight(row, line);
    excerpt.append(row);
  });
}

function update() {
  clearFeedback();
  const id = selected.dataset.id;
  const format = target.textContent.toLowerCase();
  const { ref, files } = samples[id];
  const filename = id[0].toUpperCase() + id.slice(1) + '.' + target.dataset.ext;
  sourceCode = files[format];
  if (!previews.has(id)) previews.set(id, createPreview(id));
  for (const [key, host] of previews) host.hidden = key !== id;
  $('#hint').hidden = id === 'loader';
  $('#hint').textContent = t(...hints[id]);
  $('#playback').hidden = id !== 'loader';
  $('.credit').href = 'https://uiverse.io/' + ref;
  $('.credit span').textContent = ref;
  $('#target').textContent = format;
  $('#source').textContent = ref;
  document.querySelectorAll('.filename').forEach(el => el.textContent = filename);
  $('#search-command').textContent = 'uivs search ' + id + ' --limit 5';
  $('#info-command').textContent = 'uivs info ' + ref;
  $('#tags-command').textContent = 'uivs tags ' + ref;
  $('#json-command').textContent = 'uivs ' + format + ' ' + ref;
  showExcerpt(format);
}

// 复用同一个选中标记，快速连点时从当前可见位置继续滑动。
function moveMarker(current, next) {
  const marker = current.querySelector('.marker');
  const from = marker.getBoundingClientRect();
  marker.getAnimations().forEach(animation => animation.cancel());
  current.setAttribute('aria-pressed', false);
  next.setAttribute('aria-pressed', true);
  next.append(marker);
  const to = marker.getBoundingClientRect();
  animate(marker, [
    { transform: `translateX(${from.left - to.left}px) scaleX(${from.width / to.width})` },
    { transform: 'none' },
  ], 310);
}

function showConversion() {
  update();
  $('#excerpt').querySelectorAll('.line').forEach((line, index) => reveal(line, index * 16));
  reveal($('.output .filename'));
  animate($('.flow path'), [
    { transform: 'translateX(-5px)', opacity: .2 },
    { transform: 'translateX(3px)', opacity: 1, offset: .55 },
    { transform: 'none', opacity: 1 },
  ], 360);
  animate($('.export code'), [
    { opacity: .5, transform: 'translateX(-7px)' },
    { opacity: 1, transform: 'none' },
  ]);
}

for (const button of components) {
  button.addEventListener('click', () => {
    if (selected === button) return;
    moveMarker(selected, button);
    selected = button;
    showConversion();
    const host = previews.get(button.dataset.id);
    animate(host, [
      { opacity: .15, transform: 'translateY(8px) scale(.92)' },
      { opacity: 1, transform: 'translateY(-1px) scale(1.02)', offset: .68 },
      { opacity: 1, transform: 'none' },
    ], 360);
    reveal($('.credit'), 50);
  });
}
for (const button of targets) {
  button.addEventListener('click', () => {
    if (target === button) return;
    moveMarker(target, button);
    target = button;
    lightKeys();
    showConversion();
  });
}

language.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  clearFeedback();
  english = !english;
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.set('lang', t('zh-CN', 'en'));
    history.replaceState(null, '', url);
  }
  translate();
  lightKeys(true);
  animate(language.querySelector('svg'), [
    { transform: 'rotateY(0deg)' },
    { transform: 'rotateY(360deg)' },
  ], 520);
  reveal($('#headline'));
  reveal($('.intro p'), 45);
  reveal($('.examples-heading'), 80);
  reveal($('#features'));
});

reduced.addEventListener('change', () => {
  lightKeys();
  if (!reduced.matches) return;
  for (const animation of document.getAnimations()) {
    if (animation.id === 'uivs') animation.cancel();
  }
  const loader = previews.get('loader');
  if (loader) {
    loader.setAttribute('data-paused', '');
    setPreviewLabels('loader', loader);
  }
});

function openCode() {
  const full = $('#full-code');
  full.replaceChildren();
  highlight(full, sourceCode);
  // 保留末尾空行，否则 Chromium 在手动复制选区时会去掉最后一个换行符。
  if (sourceCode.endsWith('\n')) full.append(document.createElement('br'));
  dialog.showModal();
  full.scrollTo(0, 0);
}

$('#show-code').addEventListener('click', openCode);
$('#close-code').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', clearFeedback);

let feedbackTimer;
function clearFeedback() {
  clearTimeout(feedbackTimer);
  $('use[href="#check"]')?.setAttribute('href', '#copy');
  document.querySelectorAll('.notice').forEach(el => el.textContent = '');
}

for (const button of document.querySelectorAll('.command button, .copy-source')) {
  const command = button.closest('.command')?.querySelector('code');
  if (!button.textContent.trim()) button.title = button.getAttribute('aria-label');
  button.addEventListener('click', async () => {
    clearFeedback();
    try {
      await navigator.clipboard.writeText(command ? command.textContent : sourceCode);
    } catch {
      if (!command && !dialog.open) openCode();
      window.getSelection().selectAllChildren(command || $('#full-code'));
      $(dialog.open ? 'dialog .notice' : 'body > .notice').textContent = t('已选中内容，请按 Ctrl+C 或 ⌘C 复制', 'Selection ready. Copy with Ctrl+C or ⌘C.');
      feedbackTimer = setTimeout(clearFeedback, 3500);
      return;
    }
    button.querySelector('use').setAttribute('href', '#check');
    animate(button.querySelector('svg'), [
      { transform: 'scale(.6) rotate(-20deg)' },
      { transform: 'scale(1.18) rotate(3deg)', offset: .55 },
      { transform: 'none' },
    ], 320);
    $(dialog.open ? 'dialog .notice' : 'body > .notice').textContent = command
      ? t('已复制命令', 'Command copied')
      : t('已复制完整代码', 'Full code copied');
    feedbackTimer = setTimeout(clearFeedback, 1800);
  });
}

translate();
lightKeys();
update();
