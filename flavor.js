import {
  exportPreset,
  importPreset,
  migratePriority,
  normalizeKeyword,
  resolveYouTube,
} from "./yt-rules.js";

function fragment(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content;
}

const CARD_HEAD = `
<label class="default-toggle" title="YouTube の配信の映像が縦長(高さが幅より大きい)なら、この設定を当てる">
  縦長の配信
  <span class="switch"><input type="checkbox" class="portrait" /><span class="slider"></span></span>
</label>
<label class="default-toggle" title="どの設定にも当たらない YouTube の配信で使う">
  デフォルトを有効
  <span class="switch"><input type="checkbox" class="is-default" /><span class="slider"></span></span>
</label>`;

const CARD_BODY = `
<label class="caption">YouTube の配信のタイトルに含まれるキーワード(1行に1つ)</label>
<textarea class="keywords" rows="3" spellcheck="false" placeholder="例: #縦型配信"></textarea>`;

const POPUP = `
<section>
  <div class="row">
    <span>適用したときに通知を出す</span>
    <label class="switch" title="YouTube の配信画面に「設定を適用しました」と出す">
      <input type="checkbox" id="notify" />
      <span class="slider"></span>
    </label>
  </div>
</section>`;

export default {
  name: "YouTube Window Presets",
  format: "yt-window-presets",
  defaults: { notify: true },
  labels: { title: "タイトル", portrait: "縦長の映像", default: "デフォルト" },
  namePlaceholder: "名前(例: 縦型配信)",
  urlPlaceholder: "例: https://www.youtube.com/@channel/live",

  resolve: resolveYouTube,
  migrate: migratePriority,
  newPreset: () => ({ keywords: [] }),

  statusText(r) {
    if (r.notLive) return "YouTube の配信中のページではないので対象外です";
    if (r.pending) return "配信かどうか・映像の向きを確認中です";
    return undefined;
  },
  badges: (p) => (p.isDefault ? ["デフォルト"] : []),
  countText: (p) => `URL ${p.urls.length}件・キーワード ${(p.keywords || []).length}件`,

  exportSettings: (s) => ({ notify: s.notify !== false }),
  importSettings: (d) => ({ notify: d.notify !== false }),
  exportPreset,
  importPreset,

  shape: (p) => `${(p.keywords || []).length}:${!!p.isDefault}:${!!p.portrait}`,

  card(el, p, { update, presets, replaceAll }) {
    el.querySelector(".head-extra").replaceWith(fragment(CARD_HEAD));
    el.querySelector(".body-extra").replaceWith(fragment(CARD_BODY));

    const keywords = el.querySelector(".keywords");
    keywords.value = (p.keywords || []).join("\n");
    keywords.addEventListener("change", () => {
      const list = [...new Set(keywords.value.split("\n").map(normalizeKeyword).filter(Boolean))];
      keywords.value = list.join("\n");
      update({ keywords: list });
    });

    const portrait = el.querySelector(".portrait");
    portrait.checked = !!p.portrait;
    portrait.addEventListener("change", () => update({ portrait: portrait.checked }));

    const isDefault = el.querySelector(".is-default");
    isDefault.checked = !!p.isDefault;
    isDefault.addEventListener("change", () => {
      const on = isDefault.checked;
      replaceAll(presets().map((x) => ({ ...x, isDefault: on && x.id === p.id })));
    });
  },

  popup(container, { save }) {
    container.replaceWith(fragment(POPUP));
    const notify = document.getElementById("notify");
    notify.addEventListener("change", () => save({ notify: notify.checked }));
    return (settings) => {
      notify.checked = settings.notify;
    };
  },

  async onApplied({ tabId, preset, settings }) {
    if (tabId == null || !settings.notify) return;
    await chrome.tabs.sendMessage(tabId, { type: "applied-toast", name: preset.name });
  },
};
