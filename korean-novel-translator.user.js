// ==UserScript==
// @name         韓国小説 丸ごと翻訳
// @name:ja      イカ墨翻訳
// @namespace    ikasumi-novel-tl
// @author       イカ墨
// @version      10.7.2
// @description  韓国語・中国語・英語の小説を、ページを開いたまま自然な日本語に翻訳。漫画・ウェブトゥーンの吹き出しも翻訳（WTモード）
// @match        *://*.ridibooks.com/*
// @match        *://page.kakao.com/*
// @match        *://*.page.kakao.com/*
// @match        *://*.kakao.com/*
// @match        *://*/*
// @exclude      *://accounts.google.com/*
// @exclude      *://*.google.com/*
// @exclude      *://console.anthropic.com/*
// @exclude      *://aistudio.google.com/*
// @contributionURL https://ofuse.me/ikasumi
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM.xmlHttpRequest
// @grant        unsafeWindow
// @connect      generativelanguage.googleapis.com
// @connect      api.anthropic.com
// @connect      api.deepseek.com
// @connect      api.upstage.ai
// @connect      127.0.0.1
// @connect      localhost
// @connect      api.github.com
// @connect      gist.githubusercontent.com
// @connect      fonts.googleapis.com
// @connect      fonts.gstatic.com
// @connect      kakao.com
// @connect      kakaocdn.net
// @connect      ridibooks.com
// @connect      ridicdn.net
// @connect      naver.com
// @connect      pstatic.net
// @connect      *
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/ikazu23/novel-translator/main/korean-novel-translator.user.js
// @updateURL    https://raw.githubusercontent.com/ikazu23/novel-translator/main/korean-novel-translator.user.js
// ==/UserScript==

const KZ_SET = GM_setValue;
const KZ_DEL = GM_deleteValue;
const KZ_MENU = typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : () => {};
const KZ_ALERT = (m) => window.alert(m), KZ_CONFIRM = (m) => window.confirm(m);
(function () {
  'use strict';
  // ---------- 英語版・中国語版（画面の文字と訳す言語）----------
  // 日本語のときは何も変えない：trUI・trHTML はそのまま返し、ほかの英語・中国語用の分かれ道も通らない
  // はじめて入れた人（設定がまだない）だけ、ブラウザの言語で決める（中国語→中国語、日本語以外→英語）。今まで使っている人は日本語のまま
  const OUT_LANG = (() => {
    try {
      const c = GM_getValue('cfg', null);
      if (c && typeof c === 'object' && Object.keys(c).length) return c.outLang === 'en' || c.outLang === 'zh' ? c.outLang : 'ja';
      const nl = String((navigator.languages && navigator.languages[0]) || navigator.language || 'ja');
      return /^ja\b/i.test(nl) ? 'ja' : /^zh\b/i.test(nl) ? 'zh' : 'en';
    } catch { return 'ja'; }
  })();
  const OUT_EN = OUT_LANG === 'en', OUT_ZH = OUT_LANG === 'zh', OUT_X = OUT_LANG !== 'ja';
  // 訳文のコピー・HTML保存・ZIP保存：配布版では使えない（訳文の再配布などの悪用を防ぐため）
  const EXPORT_OK = false;
  const EN_MAP = {
    // ボタン・パネル
    '閉じる': 'Close', '再翻訳': 'Retranslate', 'コピー': 'Copy', '設定': 'Settings', '作品ごとに保存': 'Save by work',
    '小説': 'Novel', '翻訳エンジン': 'Translation engine', '表示方法': 'Display', '元のページに上書き（サイトの見た目のまま）': 'Replace text on the page (keeps the site layout)',
    '別画面で読む': 'Read in a separate panel', '原文の言語（自動なら本文の文字から判定）': 'Source language (Auto detects from the text)',
    '自動': 'Auto', '韓国語': 'Korean', '中国語': 'Chinese', '英語': 'English', 'エンジン': 'Engine', 'OpenAI互換（DeepSeekなど）': 'OpenAI-compatible (DeepSeek etc.)',
    'APIキー（エンジンごとに保存）': 'API key (saved per engine)', 'モデル名（空欄で既定）': 'Model name (blank = default)', '一覧から選ぶ': 'Pick from list',
    '（選ぶとモデル名に入ります）': '(pick to fill the model name)', '（選ぶとモデル名に入ります・取得済み）': '(pick to fill the model name · loaded)',
    '予備モデル（混雑時に順番に切り替え。カンマ区切り、空欄で既定）': 'Fallback models (used in order when busy; comma-separated, blank = default)',
    '表示と送り方': 'Display & sending', '文の中の小さな画像（絵文字・アイコン）の代わりに入れる文字（空欄なら画像のまま）': 'Text to use for small inline images (emoji/icons) (blank = keep images)',
    '例：😄': 'e.g. 😄', '挿絵の中の文字も訳す（「訳」を押したとき。Geminiのキーを使い、挿絵1枚ごとに料金）': 'Also translate text inside illustrations (when you press TL; uses your Gemini key, billed per image)',
    '開いたページに合わせて小説／WTモードを自動で切り替える': 'Switch between Novel / WT mode automatically for each page',
    '訳文の漢字を日本の字形で表示（韓国風の漢字に違和感があるとき）': 'Show kanji in Japanese glyph style (Japanese output only)',
    '成人向け表現のブロックを外す（Geminiのみ）': 'Turn off blocking of adult content (Gemini only)', 'ベースURL（OpenAI互換のみ）': 'Base URL (OpenAI-compatible only)',
    '冒頭を先に表示する（オフにすると1話を1回で送れて安くなるが、表示まで待つ）': 'Show the beginning first (off = send a whole chapter at once; cheaper but you wait longer)',
    '同時に送る数（1で順番に。多いほど速いが回数制限に当たりやすい）': 'Parallel requests (1 = one at a time; more is faster but hits rate limits)',
    '1回に送る文字数': 'Characters per request', '用語・作品メモ': 'Glossary & notes', '用語集（1行に「原語=訳語」）': 'Glossary (one "original=translation" per line)',
    '作品メモを自動で作る（人物・一人称・口調を話をまたいで統一）': 'Build work notes automatically (keeps names, pronouns and tone consistent across chapters)',
    '作品メモの更新に使うモデル（空欄で既定。ClaudeはHaikuで安く）': 'Model for updating notes (blank = default; Claude uses Haiku to save cost)',
    'この作品のメモ': 'Notes for this work', '（自動更新・手で直してもOK。作品のページで開いたときに表示）': '(updated automatically; you can edit it. Shown when opened on a page of the work)',
    '追加の指示・韓国語のサイト用（1行に1つ。作品ごとに書き分けてOK）': 'Extra instructions for Korean sites (one per line; can be per work)',
    '追加の指示・中国語のサイト用（起点・晋江など）': 'Extra instructions for Chinese sites (Qidian, Jinjiang, etc.)',
    '中国語の人名の書き方': 'How to write Chinese names',
    '漢字のまま（林動）': 'Keep kanji (林動)',
    '漢字＋最初だけ読み（林動（リン・ドン））': 'Kanji + reading the first time',
    'カタカナ（リン・ドン）': 'Katakana (リン・ドン)',
    '例：『作品名』主人公ソン・ユハン（男）の一人称は地の文・台詞とも「俺」': 'e.g. In "Title", the protagonist Song Yuhan (male) speaks casually and bluntly',
    '保存': 'Save', '戻る': 'Back', '記録の引っ越し・バックアップ': 'Move / back up your data', '訳の記録（ほかの端末へ移すとき。APIキーは含まれません）': 'Translation records (to move to another device; API keys are not included)',
    '記録を書き出す': 'Export records', '記録を読み込む': 'Import records',
    'クラウドに自動バックアップ（GitHubのトークン。gist の権限だけでOK。スマホを無くしても別の端末で戻せます）': 'Automatic cloud backup (GitHub token with gist permission only; restore on another device even if you lose your phone)',
    '訳すたびに自動でクラウドへ保存（最後の変更から1分後）': 'Save to the cloud automatically after translating (1 minute after the last change)',
    '今すぐクラウドに保存': 'Save to cloud now', 'クラウドから戻す': 'Restore from cloud', '訳を消す': 'Delete translations',
    'この話の訳を消す': 'Delete this chapter\'s translation', '小説の訳を全部消す': 'Delete all novel translations',
    '漫画・ウェブトゥーンの吹き出しを読み取って、訳を吹き出しの上に重ねます。WTモードでは「WT」ボタンを押すと、そのページの翻訳が始まります（訳したことのある画像は、押さなくても最初から表示）。': 'Reads the speech bubbles of comics/webtoons and lays the translation over them. In WT mode, press the WT button to translate the page (images translated before are shown without pressing).',
    'Gemini APIキー（空欄なら小説と同じキー）': 'Gemini API key (blank = same key as Novel)', 'モデル（混雑時は左から順に切り替え。カンマ区切り）': 'Models (switched left to right when busy; comma-separated)',
    '訳す言語': 'Target language', '同時に送る数（多いほど速いが回数制限に当たりやすい）': 'Parallel requests (more is faster but hits rate limits)',
    '縦書き': 'Vertical text', '縦長の吹き出しは縦書き': 'Vertical in tall bubbles', '常に横書き': 'Always horizontal', '文字の大きさ：': 'Text size: ',
    '絵の上の文字の隠し方': 'How to hide text on the art', '文字の形だけ消す（絵が残る）': 'Erase only the letters (keeps the art)', '白い札で隠す（読みやすい）': 'Cover with white labels (easier to read)',
    'セリフの文字': 'Dialogue font', '漫画風（かなは明朝・漢字はゴシック）': 'Comic style', 'ゴシック（原文に近い）': 'Sans (close to the original)', '丸ゴシック（やわらかい）': 'Rounded (soft)',
    '効果音も訳す': 'Also translate sound effects', '無視する小さい画像（px未満）': 'Ignore small images (under px)',
    '確認モード（読んだ画像をピンクの点線、見つけた文字を青枠で表示）': 'Debug mode (pink dashed line = images read, blue box = text found)',
    '全作品共通の固定訳（1行に「原語=訳語」）': 'Fixed translations for all works (one "original=translation" per line)', '訳した内容から作品メモを自動で更新': 'Update work notes automatically from translations',
    '（人物の訳名・性別・一人称・口調、用語）': '(character names, gender, pronouns, tone, terms)', 'これまでのあらすじ（自動。直してもOK）': 'Story so far (automatic; you can edit it)',
    '今すぐメモを更新': 'Update notes now', 'この作品を書き出す': 'Export this work', 'この作品の記録を消す': 'Delete this work\'s records', '訳し直し': 'Retranslate',
    'この画面を訳し直す': 'Retranslate this screen', 'この話を全部訳し直す': 'Retranslate the whole chapter',
    'クラウドに自動バックアップ（GitHubのトークン。空欄なら小説と同じ）': 'Automatic cloud backup (GitHub token; blank = same as Novel)', '訳が増えたら自動でクラウドへ保存': 'Save to the cloud automatically when translations are added',
    'この話の保存した訳を消す': 'Delete saved translations for this chapter', '保存したWTの訳を全部消す': 'Delete all saved WT translations',
    '☕ 作者を応援する（OFUSE）': '☕ Support the author (OFUSE)', 'このスクリプトは無料です。気に入ったら応援してもらえるとうれしいです': 'This script is free. If you like it, your support is appreciated!',
    '訳したページを保存': 'Save the translated page', '訳文をコピー': 'Copy translation', 'この話を翻訳（ドラッグで移動）': 'Translate this chapter (drag to move)', '翻訳パネル': 'Translation panel',
    '保': 'Save', '写': 'Copy', '訳': 'TL', '原': 'RAW', '原文に戻す': 'Back to original', 'この画面を翻訳': 'Translate this screen', 'この話を翻訳': 'Translate this chapter',
    '表示・翻訳の言語 / Language': 'Language / 表示・翻訳の言語',
    'なし': 'none', '翻訳と同じモデル': 'same model as translation', '（名前なし）': '(no title)',
    // WTの小さな設定画面
    '吹き出し翻訳（WT）': 'Bubble translation (WT)', 'まんが吹き出し翻訳': 'Comic bubble translation', 'Gemini APIキー（空欄なら小説翻訳の設定のキーを使う）': 'Gemini API key (blank = use the Novel key)',
    'モデル（混雑時は左から順に切り替え）': 'Models (switched left to right when busy)', '全作品共通の固定訳（1行に1つ）': 'Fixed translations for all works (one per line)',
    '同時に送る数（多いほど速い。無料枠だと回数制限に当たりやすい）': 'Parallel requests (more is faster; free tier hits rate limits easily)', 'この作品': 'This work',
    '翻訳メモ（人物の訳名・性別・一人称・口調、用語。作品ごと）': 'Translation notes (character names, gender, pronouns, tone, terms; per work)', '訳した内容からメモを自動で更新': 'Update notes automatically from translations',
    '訳の記録・バックアップ（全作品）': 'Records & backup (all works)', 'クラウドに自動バックアップ（GitHubのトークン。空欄なら小説翻訳の設定のトークンを使う）': 'Automatic cloud backup (GitHub token; blank = use the Novel token)',
    '訳が増えたら自動でクラウドに保存': 'Save to the cloud automatically when translations are added', 'クラウドに保存': 'Save to cloud', 'ファイルに書き出す': 'Export to file', 'ファイルを読み込む': 'Import file',
    'ボタンのタップ＝このサイトで翻訳ON/OFF、ドラッグ＝移動。設定は⚙ボタン。訳をタップすると原文が見える。': 'Tap the button = translation ON/OFF, drag = move. Settings: ⚙ button. Tap a translation to see the original.',
    '保存した訳を全部消す': 'Delete all saved translations',
    // メニュー
    '設定を開く': 'Open settings', 'おかしい段落だけ訳し直す（安い）': 'Retranslate only broken paragraphs (cheap)', 'この話を翻訳し直す（上書き表示）': 'Retranslate this chapter', '訳したページをHTMLで保存': 'Save translated page as HTML', 'ボタンの位置をリセット': 'Reset button position',
    '下まで読み込んでから翻訳（本文が途中までしか訳されないとき）': 'Load to the end, then translate (if only part is translated)', '本文エリアを手動で選ぶ': 'Pick the text area manually',
    'このサイトでボタンを常に表示（切り替え）': 'Always show the button on this site (toggle)', 'このサイトではボタンを出さない（切り替え）': 'Hide the button on this site (toggle)',
    '診断（ボタンが出ないとき）': 'Diagnose (if the button does not appear)', '本文エリア設定をリセット': 'Reset text area setting',
    'この話の並びを記録し直す（話が書き直されたとき・訳は残す）': 'Re-record this chapter\'s order (if it was rewritten; keeps translations)',
    'この作品の「前の話の続き」をリセット': 'Reset "previous chapter" context for this work', '訳の記録を書き出す（ほかの端末へ）': 'Export records (to another device)',
    'エンジンを切り替え（Claude ⇄ Gemini）': 'Switch engine (Claude ⇄ Gemini)', '原文の言語を切り替え（自動→韓→中→英）': 'Switch source language (Auto→KO→ZH→EN)',
    '作品ごとに全話まとめて保存（ZIP）': 'Save all chapters of a work (ZIP)', 'クラウドに今すぐ保存': 'Save to cloud now',
    'WT（まんが・ウェブトゥーン）翻訳をこのサイトで使う（切り替え）': 'Use WT (comics/webtoon) translation on this site (toggle)', '保存済みの訳を全削除': 'Delete all saved translations',
    // お知らせ
    'この話の訳がまだありません': 'No translation for this chapter yet', '先にこの話を「訳」で翻訳してください': 'Translate this chapter with TL first',
    'この話をHTMLファイルで保存しました（ダウンロードを確認してください）': 'Saved this chapter as an HTML file (check your downloads)',
    '本文が見つかりません。拡張メニューの「本文エリアを手動で選ぶ」を使ってください': 'Text not found. Use "Pick the text area manually" in the extension menu',
    '本文が見つかりません。拡張メニューの「本文エリアを手動で選ぶ」か「診断」を使ってください': 'Text not found. Use "Pick the text area manually" or "Diagnose" in the extension menu',
    'Postypeの自動翻訳（日本語）が表示されています。ページの「原文を見る」で韓国語に切り替えてから「訳」を押してください': 'Postype is showing its own machine translation. Switch the page to the original (Korean) text, then press the button again',
    'APIキーを設定してください': 'Please set your API key', '原文に戻しました': 'Back to the original', '今の画面に訳せる文が見つかりません': 'No text to translate on this screen',
    'まだ訳した文がありません': 'Nothing translated yet', 'この作品の控えがまだありません。訳した話を一度開いて「訳」を押すと控えられます': 'No saved chapters for this work yet. Open a translated chapter and press TL to save it',
    '作品を選ぶと、訳した話をまとめてZIPで保存します': 'Pick a work to save its translated chapters as a ZIP', 'まだ控えた話がありません': 'No saved chapters yet',
    '保存済みの訳を表示中（段落ごとの記録から）': 'Showing saved translation (from paragraph records)', '設定でGitHubのトークンを入れてください': 'Enter your GitHub token in Settings',
    'クラウドに保存中です': 'Saving to the cloud…', 'クラウドにバックアップが見つかりません': 'No backup found in the cloud',
    '読み込めません：ファイルの形式が違います': 'Cannot import: wrong file format', '読み込めません：このスクリプトの書き出しファイルではありません': 'Cannot import: not an export file of this script',
    'このページではWTの設定を変えられません（ページの中の小さな画面のため）': 'WT settings cannot be changed here (this is a frame inside the page)',
    'WTの設定を保存しました': 'WT settings saved', 'WTの設定を反映しました': 'WT settings applied', '設定を保存しました': 'Settings saved',
    'このサイトでは常にボタンを表示します': 'The button will always be shown on this site', '自動に戻しました': 'Back to automatic',
    'このサイトではボタンを出しません（メニューの「設定を開く」などはそのまま使えます）': 'The button is hidden on this site (menu items like "Open settings" still work)',
    'このサイトでもボタンを出すように戻しました': 'The button will be shown on this site again', 'リセットしました': 'Reset', 'この話の記録はまだありません': 'No records for this chapter yet',
    'この話の「場面と行の並び」だけを消します。訳そのものは残るので、もう一度「訳」を押しながら読めば、変わっていない文は料金なしで出ます。よろしいですか？': 'This deletes only the scene/line order of this chapter. Translations are kept, so unchanged lines appear for free when you read with TL again. Continue?',
    '並びをリセットしました。最初から「訳」を押しながら読み進めてください': 'Order reset. Read from the start while pressing TL',
    'リセットしました（人物・用語メモはそのまま）': 'Reset (character/term notes are kept)', 'この話の訳（本文と挿絵）を消します。よろしいですか？': 'Delete this chapter\'s translation (text and illustrations)?',
    'この端末に保存した小説の訳を全部消します（作品メモ・設定は残ります）。元に戻せません。よろしいですか？': 'Delete all novel translations saved on this device (notes and settings are kept)? This cannot be undone.',
    'WTモードにしました。ページを開き直してください': 'Switched to WT mode. Please reload the page', 'WTモード': 'WT mode', '小説モード': 'Novel mode',
    'このサイトはWTモードにしました（WTボタンを押すと翻訳）': 'This site is now in WT mode (press WT to translate)', 'このサイトは小説モードにしました': 'This site is now in Novel mode',
    'APIキーを入れてね': 'Please enter your API key', 'メモに足す新しいセリフがまだない': 'No new lines to add to the notes yet', '翻訳メモを更新中…': 'Updating translation notes…',
    '翻訳メモを更新した': 'Translation notes updated', '設定でGitHubのトークンを入れてね': 'Enter your GitHub token in Settings', 'クラウドに保存中': 'Saving to the cloud…',
    'クラウドにバックアップが見つからない': 'No backup found in the cloud', '読み込めない：ファイルの形式が違う': 'Cannot import: wrong file format',
    '読み込めない：このスクリプトの書き出しファイルじゃない': 'Cannot import: not an export file of this script', 'APIキー未設定（⚙ボタンから設定）': 'No API key (open settings with the ⚙ button)',
    'モデル未設定': 'No model set', '回数制限のため待機中…': 'Waiting for rate limit…', '翻訳待ち…': 'Waiting…', '翻訳中…': 'Translating…', '止めました': 'Stopped',
    '原文に戻した': 'Back to the original', '先にGeminiのAPIキーを入れてね': 'Enter your Gemini API key first', 'このページを翻訳する': 'Translating this page',
    '保存した': 'Saved', 'この話の画像（挿絵）の保存した訳を消す？（ほかの話・クラウドのバックアップは残る）': 'Delete saved translations for this chapter\'s images? (other chapters and cloud backup are kept)',
    '全作品の保存した訳を全部消す？（クラウドのバックアップは残る）': 'Delete all saved translations for all works? (cloud backup is kept)', '保存した訳を全部消した。ページを読み直します': 'All saved translations deleted. Reloading the page',
    '通信エラー': 'Network error', 'タイムアウト': 'Timed out', '時間切れ': 'Timed out', '画像のデコード失敗': 'Could not decode the image', '画像を読めません': 'Cannot read the image',
    '画像を読めません（サイトの保護）': 'Cannot read the image (site protection)', '使えるモデルがありません。設定のモデル名を確認してください': 'No usable model. Check the model name in Settings',
    'まだ一度も更新されていない': 'never updated yet', '空の返事': 'empty response',
    '例：\n김독자=キム・ドクシャ\n도깨비=トッケビ': 'e.g.\n김독자=Kim Dokja\n도깨비=Dokkaebi', '例：\n김독자=キム・ドクチャ': 'e.g.\n김독자=Kim Dokja',
    '김독자=キム・ドクチャ｜男｜俺｜ぶっきらぼう': '김독자=Kim Dokja｜male｜blunt', '김독자 = キム・ドクチャ\n유중혁 = ユ・ジュンヒョク': '김독자 = Kim Dokja\n유중혁 = Yoo Joonghyuk',
    '（今開いている作品）': '(current work)', 'サイトの保護': 'site protection',
  };
  const ZH_MAP = {
    "閉じる": "关闭",
    "再翻訳": "重新翻译",
    "コピー": "复制",
    "設定": "设置",
    "作品ごとに保存": "按作品保存",
    "小説": "小说",
    "翻訳エンジン": "翻译引擎",
    "表示方法": "显示方式",
    "元のページに上書き（サイトの見た目のまま）": "直接替换页面文字（保持网站原样）",
    "別画面で読む": "在单独面板中阅读",
    "原文の言語（自動なら本文の文字から判定）": "原文语言（自动=根据正文判断）",
    "自動": "自动",
    "韓国語": "韩语",
    "中国語": "中文",
    "英語": "英语",
    "エンジン": "引擎",
    "OpenAI互換（DeepSeekなど）": "OpenAI兼容（DeepSeek等）",
    "APIキー（エンジンごとに保存）": "API密钥（按引擎分别保存）",
    "モデル名（空欄で既定）": "模型名（留空=默认）",
    "一覧から選ぶ": "从列表选择",
    "（選ぶとモデル名に入ります）": "（选择后填入模型名）",
    "（選ぶとモデル名に入ります・取得済み）": "（选择后填入模型名、已获取）",
    "予備モデル（混雑時に順番に切り替え。カンマ区切り、空欄で既定）": "备用模型（繁忙时依次切换。逗号分隔，留空=默认）",
    "表示と送り方": "显示与发送",
    "文の中の小さな画像（絵文字・アイコン）の代わりに入れる文字（空欄なら画像のまま）": "用来代替正文中小图片（表情、图标）的文字（留空=保留图片）",
    "例：😄": "例：😄",
    "挿絵の中の文字も訳す（「訳」を押したとき。Geminiのキーを使い、挿絵1枚ごとに料金）": "同时翻译插图中的文字（按“译”时。使用Gemini密钥，每张插图计费）",
    "開いたページに合わせて小説／WTモードを自動で切り替える": "根据打开的页面自动切换小说／WT模式",
    "訳文の漢字を日本の字形で表示（韓国風の漢字に違和感があるとき）": "译文汉字使用日本字形（仅日语译文）",
    "成人向け表現のブロックを外す（Geminiのみ）": "解除成人内容的屏蔽（仅Gemini）",
    "ベースURL（OpenAI互換のみ）": "Base URL（仅OpenAI兼容）",
    "冒頭を先に表示する（オフにすると1話を1回で送れて安くなるが、表示まで待つ）": "先显示开头部分（关闭后整章一次发送，更便宜但要等更久）",
    "同時に送る数（1で順番に。多いほど速いが回数制限に当たりやすい）": "同时发送数（1=依次发送。越多越快，但容易触发频率限制）",
    "1回に送る文字数": "每次发送的字数",
    "用語・作品メモ": "术语、作品笔记",
    "用語集（1行に「原語=訳語」）": "术语表（每行一个“原文=译文”）",
    "作品メモを自動で作る（人物・一人称・口調を話をまたいで統一）": "自动生成作品笔记（跨章节统一人名、称呼、语气）",
    "作品メモの更新に使うモデル（空欄で既定。ClaudeはHaikuで安く）": "更新笔记用的模型（留空=默认。Claude用Haiku更省钱）",
    "この作品のメモ": "本作品的笔记",
    "（自動更新・手で直してもOK。作品のページで開いたときに表示）": "（自动更新，也可手动修改。在作品页面打开时显示）",
    "追加の指示（1行に1つ。作品ごとに書き分けてOK）": "额外指示（每行一条，可按作品分别写）",
    "例：『作品名』主人公ソン・ユハン（男）の一人称は地の文・台詞とも「俺」": "例：《作品名》主角宋宇翰（男）说话直率、冷淡",
    "保存": "保存",
    "戻る": "返回",
    "記録の引っ越し・バックアップ": "迁移、备份记录",
    "訳の記録（ほかの端末へ移すとき。APIキーは含まれません）": "翻译记录（迁移到其他设备时使用。不包含API密钥）",
    "記録を書き出す": "导出记录",
    "記録を読み込む": "导入记录",
    "クラウドに自動バックアップ（GitHubのトークン。gist の権限だけでOK。スマホを無くしても別の端末で戻せます）": "自动云端备份（GitHub令牌，只需gist权限。手机丢了也能在其他设备恢复）",
    "訳すたびに自動でクラウドへ保存（最後の変更から1分後）": "每次翻译后自动保存到云端（最后一次修改1分钟后）",
    "今すぐクラウドに保存": "立即保存到云端",
    "クラウドから戻す": "从云端恢复",
    "訳を消す": "删除译文",
    "この話の訳を消す": "删除本章译文",
    "小説の訳を全部消す": "删除全部小说译文",
    "漫画・ウェブトゥーンの吹き出しを読み取って、訳を吹き出しの上に重ねます。WTモードでは「WT」ボタンを押すと、そのページの翻訳が始まります（訳したことのある画像は、押さなくても最初から表示）。": "读取漫画、条漫的对话框，把译文叠加在对话框上。在WT模式下按“WT”按钮即开始翻译该页（翻译过的图片无需按键也会直接显示）。",
    "Gemini APIキー（空欄なら小説と同じキー）": "Gemini API密钥（留空=与小说相同）",
    "モデル（混雑時は左から順に切り替え。カンマ区切り）": "模型（繁忙时从左依次切换。逗号分隔）",
    "訳す言語": "翻译成的语言",
    "同時に送る数（多いほど速いが回数制限に当たりやすい）": "同时发送数（越多越快，但容易触发频率限制）",
    "縦書き": "竖排",
    "縦長の吹き出しは縦書き": "竖长对话框用竖排",
    "常に横書き": "始终横排",
    "文字の大きさ：": "文字大小：",
    "絵の上の文字の隠し方": "图上文字的遮盖方式",
    "文字の形だけ消す（絵が残る）": "只擦除文字（保留图画）",
    "白い札で隠す（読みやすい）": "用白色标签遮住（更易读）",
    "セリフの文字": "台词字体",
    "漫画風（かなは明朝・漢字はゴシック）": "漫画风",
    "ゴシック（原文に近い）": "黑体（接近原文）",
    "丸ゴシック（やわらかい）": "圆体（柔和）",
    "効果音も訳す": "同时翻译拟声词",
    "無視する小さい画像（px未満）": "忽略的小图片（小于px）",
    "確認モード（読んだ画像をピンクの点線、見つけた文字を青枠で表示）": "检查模式（粉色虚线=读取的图片，蓝框=找到的文字）",
    "全作品共通の固定訳（1行に「原語=訳語」）": "所有作品通用的固定译名（每行一个“原文=译文”）",
    "訳した内容から作品メモを自動で更新": "根据译文自动更新作品笔记",
    "（人物の訳名・性別・一人称・口調、用語）": "（人物译名、性别、称呼、语气、术语）",
    "これまでのあらすじ（自動。直してもOK）": "前情提要（自动，也可修改）",
    "今すぐメモを更新": "立即更新笔记",
    "この作品を書き出す": "导出本作品",
    "この作品の記録を消す": "删除本作品的记录",
    "訳し直し": "重新翻译",
    "この画面を訳し直す": "重新翻译此画面",
    "この話を全部訳し直す": "重新翻译整章",
    "クラウドに自動バックアップ（GitHubのトークン。空欄なら小説と同じ）": "自动云端备份（GitHub令牌。留空=与小说相同）",
    "訳が増えたら自動でクラウドへ保存": "译文增加时自动保存到云端",
    "この話の保存した訳を消す": "删除本章已保存的译文",
    "保存したWTの訳を全部消す": "删除全部已保存的WT译文",
    "☕ 作者を応援する（OFUSE）": "☕ 支持作者（OFUSE）",
    "このスクリプトは無料です。気に入ったら応援してもらえるとうれしいです": "本脚本免费。如果喜欢，欢迎支持作者",
    "訳したページを保存": "保存译文页面",
    "訳文をコピー": "复制译文",
    "この話を翻訳（ドラッグで移動）": "翻译本章（拖动可移动）",
    "翻訳パネル": "翻译面板",
    "保": "存",
    "写": "复",
    "訳": "译",
    "原": "原",
    "原文に戻す": "恢复原文",
    "この画面を翻訳": "翻译此画面",
    "この話を翻訳": "翻译本章",
    "表示・翻訳の言語 / Language": "语言 / Language / 表示・翻訳の言語",
    "なし": "无",
    "翻訳と同じモデル": "与翻译相同的模型",
    "（名前なし）": "（无标题）",
    "吹き出し翻訳（WT）": "对话框翻译（WT）",
    "まんが吹き出し翻訳": "漫画对话框翻译",
    "Gemini APIキー（空欄なら小説翻訳の設定のキーを使う）": "Gemini API密钥（留空=使用小说翻译设置中的密钥）",
    "モデル（混雑時は左から順に切り替え）": "模型（繁忙时从左依次切换）",
    "全作品共通の固定訳（1行に1つ）": "所有作品通用的固定译名（每行一个）",
    "同時に送る数（多いほど速い。無料枠だと回数制限に当たりやすい）": "同时发送数（越多越快。免费额度容易触发频率限制）",
    "この作品": "本作品",
    "翻訳メモ（人物の訳名・性別・一人称・口調、用語。作品ごと）": "翻译笔记（人物译名、性别、称呼、语气、术语。按作品）",
    "訳した内容からメモを自動で更新": "根据译文自动更新笔记",
    "訳の記録・バックアップ（全作品）": "翻译记录、备份（全部作品）",
    "クラウドに自動バックアップ（GitHubのトークン。空欄なら小説翻訳の設定のトークンを使う）": "自动云端备份（GitHub令牌。留空=使用小说翻译设置中的令牌）",
    "訳が増えたら自動でクラウドに保存": "译文增加时自动保存到云端",
    "クラウドに保存": "保存到云端",
    "ファイルに書き出す": "导出到文件",
    "ファイルを読み込む": "导入文件",
    "ボタンのタップ＝このサイトで翻訳ON/OFF、ドラッグ＝移動。設定は⚙ボタン。訳をタップすると原文が見える。": "点按按钮＝本网站翻译开/关，拖动＝移动。设置：⚙按钮。点按译文可查看原文。",
    "保存した訳を全部消す": "删除全部已保存的译文",
    "設定を開く": "打开设置",
    "おかしい段落だけ訳し直す（安い）": "只重译有问题的段落（省钱）",
    "この話を翻訳し直す（上書き表示）": "重新翻译本章",
    "訳したページをHTMLで保存": "将译文页面保存为HTML",
    "ボタンの位置をリセット": "重置按钮位置",
    "下まで読み込んでから翻訳（本文が途中までしか訳されないとき）": "加载到底部后再翻译（只翻译了一部分时）",
    "本文エリアを手動で選ぶ": "手动选择正文区域",
    "このサイトでボタンを常に表示（切り替え）": "在本网站始终显示按钮（切换）",
    "このサイトではボタンを出さない（切り替え）": "在本网站不显示按钮（切换）",
    "診断（ボタンが出ないとき）": "诊断（按钮不显示时）",
    "本文エリア設定をリセット": "重置正文区域设置",
    "この話の並びを記録し直す（話が書き直されたとき・訳は残す）": "重新记录本章顺序（章节被改写时、保留译文）",
    "この作品の「前の話の続き」をリセット": "重置本作品的“上一章接续”",
    "訳の記録を書き出す（ほかの端末へ）": "导出翻译记录（迁移到其他设备）",
    "エンジンを切り替え（Claude ⇄ Gemini）": "切换引擎（Claude ⇄ Gemini）",
    "原文の言語を切り替え（自動→韓→中→英）": "切换原文语言（自动→韩→中→英）",
    "作品ごとに全話まとめて保存（ZIP）": "保存作品全部章节（ZIP）",
    "クラウドに今すぐ保存": "立即保存到云端",
    "WT（まんが・ウェブトゥーン）翻訳をこのサイトで使う（切り替え）": "在本网站使用WT（漫画、条漫）翻译（切换）",
    "保存済みの訳を全削除": "删除全部已保存的译文",
    "この話の訳がまだありません": "本章还没有译文",
    "先にこの話を「訳」で翻訳してください": "请先按“译”翻译本章",
    "この話をHTMLファイルで保存しました（ダウンロードを確認してください）": "已将本章保存为HTML文件（请查看下载）",
    "本文が見つかりません。拡張メニューの「本文エリアを手動で選ぶ」を使ってください": "找不到正文。请使用扩展菜单中的“手动选择正文区域”",
    "本文が見つかりません。拡張メニューの「本文エリアを手動で選ぶ」か「診断」を使ってください": "找不到正文。请使用扩展菜单中的“手动选择正文区域”或“诊断”",
    "Postypeの自動翻訳（日本語）が表示されています。ページの「原文を見る」で韓国語に切り替えてから「訳」を押してください": "Postype 正在显示自动翻译。请先切换到原文（韩语），再按按钮",
    "APIキーを設定してください": "请设置API密钥",
    "原文に戻しました": "已恢复原文",
    "今の画面に訳せる文が見つかりません": "当前画面没有可翻译的文字",
    "まだ訳した文がありません": "还没有翻译过的文字",
    "この作品の控えがまだありません。訳した話を一度開いて「訳」を押すと控えられます": "本作品还没有保存的章节。打开翻译过的章节并按“译”即可保存",
    "作品を選ぶと、訳した話をまとめてZIPで保存します": "选择作品后，将翻译过的章节打包为ZIP保存",
    "まだ控えた話がありません": "还没有保存的章节",
    "保存済みの訳を表示中（段落ごとの記録から）": "正在显示已保存的译文（来自段落记录）",
    "設定でGitHubのトークンを入れてください": "请在设置中填入GitHub令牌",
    "クラウドに保存中です": "正在保存到云端…",
    "クラウドにバックアップが見つかりません": "云端没有找到备份",
    "読み込めません：ファイルの形式が違います": "无法导入：文件格式不对",
    "読み込めません：このスクリプトの書き出しファイルではありません": "无法导入：不是本脚本导出的文件",
    "このページではWTの設定を変えられません（ページの中の小さな画面のため）": "此处无法更改WT设置（这是页面中的小框架）",
    "WTの設定を保存しました": "WT设置已保存",
    "WTの設定を反映しました": "WT设置已应用",
    "設定を保存しました": "设置已保存",
    "このサイトでは常にボタンを表示します": "将在本网站始终显示按钮",
    "自動に戻しました": "已恢复为自动",
    "このサイトではボタンを出しません（メニューの「設定を開く」などはそのまま使えます）": "本网站不再显示按钮（“打开设置”等菜单仍可使用）",
    "このサイトでもボタンを出すように戻しました": "本网站已恢复显示按钮",
    "リセットしました": "已重置",
    "この話の記録はまだありません": "本章还没有记录",
    "この話の「場面と行の並び」だけを消します。訳そのものは残るので、もう一度「訳」を押しながら読めば、変わっていない文は料金なしで出ます。よろしいですか？": "只删除本章的“场景与行顺序”。译文会保留，再次一边按“译”一边阅读时，未改动的文字不会再计费。确定吗？",
    "並びをリセットしました。最初から「訳」を押しながら読み進めてください": "顺序已重置。请从头一边按“译”一边阅读",
    "リセットしました（人物・用語メモはそのまま）": "已重置（人物、术语笔记保留）",
    "この話の訳（本文と挿絵）を消します。よろしいですか？": "删除本章的译文（正文和插图）。确定吗？",
    "この端末に保存した小説の訳を全部消します（作品メモ・設定は残ります）。元に戻せません。よろしいですか？": "删除本设备上保存的全部小说译文（作品笔记、设置保留）。无法恢复。确定吗？",
    "WTモードにしました。ページを開き直してください": "已切换到WT模式。请重新打开页面",
    "WTモード": "WT模式",
    "小説モード": "小说模式",
    "このサイトはWTモードにしました（WTボタンを押すと翻訳）": "本网站已切换到WT模式（按WT按钮开始翻译）",
    "このサイトは小説モードにしました": "本网站已切换到小说模式",
    "APIキーを入れてね": "请填入API密钥",
    "メモに足す新しいセリフがまだない": "还没有可加入笔记的新台词",
    "翻訳メモを更新中…": "正在更新翻译笔记…",
    "翻訳メモを更新した": "翻译笔记已更新",
    "設定でGitHubのトークンを入れてね": "请在设置中填入GitHub令牌",
    "クラウドに保存中": "正在保存到云端…",
    "クラウドにバックアップが見つからない": "云端没有找到备份",
    "読み込めない：ファイルの形式が違う": "无法导入：文件格式不对",
    "読み込めない：このスクリプトの書き出しファイルじゃない": "无法导入：不是本脚本导出的文件",
    "APIキー未設定（⚙ボタンから設定）": "未设置API密钥（点⚙按钮打开设置）",
    "モデル未設定": "未设置模型",
    "回数制限のため待機中…": "等待频率限制…",
    "翻訳待ち…": "等待翻译…",
    "翻訳中…": "翻译中…",
    "止めました": "已停止",
    "原文に戻した": "已恢复原文",
    "先にGeminiのAPIキーを入れてね": "请先填入Gemini API密钥",
    "このページを翻訳する": "正在翻译此页",
    "保存した": "已保存",
    "この話の画像（挿絵）の保存した訳を消す？（ほかの話・クラウドのバックアップは残る）": "删除本章图片（插图）已保存的译文？（其他章节、云端备份保留）",
    "全作品の保存した訳を全部消す？（クラウドのバックアップは残る）": "删除全部作品已保存的译文？（云端备份保留）",
    "保存した訳を全部消した。ページを読み直します": "已删除全部已保存的译文。正在重新加载页面",
    "通信エラー": "网络错误",
    "タイムアウト": "超时",
    "時間切れ": "超时",
    "画像のデコード失敗": "无法解码图片",
    "画像を読めません": "无法读取图片",
    "画像を読めません（サイトの保護）": "无法读取图片（网站保护）",
    "使えるモデルがありません。設定のモデル名を確認してください": "没有可用的模型。请检查设置中的模型名",
    "まだ一度も更新されていない": "还没有更新过",
    "空の返事": "空回复",
    "例：\n김독자=キム・ドクシャ\n도깨비=トッケビ": "例：\n김독자=金独子\n도깨비=鬼怪",
    "例：\n김독자=キム・ドクチャ": "例：\n김독자=金独子",
    "김독자=キム・ドクチャ｜男｜俺｜ぶっきらぼう": "김독자=金独子｜男｜冷淡",
    "김독자 = キム・ドクチャ\n유중혁 = ユ・ジュンヒョク": "김독자 = 金独子\n유중혁 = 刘众赫",
    "（今開いている作品）": "（当前作品）",
    "サイトの保護": "网站保护",
  };
  // 文の中に数などが入るもの：[正規表現, 英語, 中国語]（文字列なら $1…、関数なら組み立て）
  const TR_PAT = [
    [/^エラー: ([\s\S]*)$/, (m, a) => 'Error: ' + trUI(a), (m, a) => '错误：' + trUI(a)],
    [/^失敗：([\s\S]*?)（タップで再試行）$/, (m, a) => 'Failed: ' + trUI(a) + ' (tap to retry)', (m, a) => '失败：' + trUI(a) + '（点按重试）'],
    [/^通信エラー（([\s\S]*)）$/, 'Network error ($1)', '网络错误（$1）'],
    [/^応答を読めません \(([\s\S]*)\)$/, 'Could not read the response ($1)', '无法读取响应（$1）'],
    [/^画像を読み込めませんでした（([\s\S]*)）$/, (m, a) => 'Could not load the image (' + trUI(a) + ')', (m, a) => '无法加载图片（' + trUI(a) + '）'],
    [/^画像ではなくページが返ってきた（(\d+)）$/, 'A web page came back instead of an image ($1)', '返回的不是图片而是网页（$1）'],
    [/^クラウド保存に失敗：([\s\S]*)$/, 'Cloud save failed: $1', '云端保存失败：$1'],
    [/^クラウドから読み込めません：([\s\S]*)$/, 'Cannot read from the cloud: $1', '无法从云端读取：$1'],
    [/^クラウドから読み込めない：([\s\S]*)$/, 'Cannot read from the cloud: $1', '无法从云端读取：$1'],
    [/^メモの更新に失敗：([\s\S]*)$/, 'Failed to update notes: $1', '更新笔记失败：$1'],
    [/^モードの切り替えでエラー：([\s\S]*)$/, 'Error while switching mode: $1', '切换模式时出错：$1'],
    [/^回数制限中… (\d+)秒後に再試行（(\d+)回目）。頻繁に出るなら「同時に送る数」を減らしてください$/, 'Rate limited… retrying in $1s (attempt $2). If this happens often, lower "Parallel requests"', '触发频率限制…$1秒后重试（第$2次）。经常出现时请减少“同时发送数”'],
    [/^(全モデル)?混雑中… (\d+)秒後に再試行（(\d+)回目）$/, (m, a, s, n) => (a ? 'All models busy' : 'Busy') + `… retrying in ${s}s (attempt ${n})`, (m, a, s, n) => (a ? '所有模型繁忙' : '繁忙') + `…${s}秒后重试（第${n}次）`],
    [/^今日の無料枠を使い切りました（(.+)）。明日また使えます$/, 'Free quota for today used up ($1). Available again tomorrow', '今天的免费额度已用完（$1）。明天可再次使用'],
    [/^訳文をコピーしました（(\d+)字）$/, 'Copied the translation ($1 characters)', '已复制译文（$1字）'],
    [/^保存済みの(.+?)版の訳を表示中$/, 'Showing saved $1 translation', '正在显示已保存的$1译文'],
    [/^保存済みの(.+?)版の訳を表示中（(\d+)段落は(.+?)のまま。「再翻訳」で訳し直せます）$/, (m, p, n, l) => `Showing saved ${p} translation (${n} paragraphs still in ${trUI(l)}; use Retranslate)`, (m, p, n, l) => `正在显示已保存的${p}译文（${n}段仍为${trUI(l)}，可用“重新翻译”）`],
    [/^保存済みの訳を表示中（(\d+)段落は(.+?)のまま([\s\S]*)）$/, (m, n, l, e) => `Showing saved translation (${n} paragraphs still in ${trUI(l)}${e.replace('／エラー: ', ' / error: ')})`, (m, n, l, e) => `正在显示已保存的译文（${n}段仍为${trUI(l)}${e.replace('／エラー: ', '／错误：')}）`],
    [/^保存済みの訳の(.+?)部分を直しました$/, (m, l) => `Fixed the ${trUI(l)} parts of the saved translation`, (m, l) => `已修正已保存译文中的${trUI(l)}部分`],
    [/^本文(\d+)字・(\d+)段落 \/ 翻訳中 (\d+) \/ (\d+)$/, '$1 chars · $2 paragraphs / translating $3 / $4', '正文$1字、$2段 / 翻译中 $3 / $4'],
    [/^完了（(\d+)段落はブロックされ原文のまま）$/, 'Done ($1 paragraphs were blocked and kept original)', '完成（$1段被屏蔽，保留原文）'],
    [/^完了（(\d+)段落 \/ (\d+)回）$/, 'Done ($1 paragraphs / $2 requests)', '完成（$1段 / $2次）'],
    [/^完了（(\d+)段落）$/, 'Done ($1 paragraphs)', '完成（$1段）'],
    [/^完了（([\s\S]*)）$/, (m, a) => 'Done (' + a.split('／').map(trUI).join(' / ') + ')', (m, a) => '完成（' + a.split('／').map(trUI).join('／') + '）'],
    [/^(\d+)段落はブロックされ原文のまま$/, '$1 paragraphs were blocked and kept original', '$1段被屏蔽，保留原文'],
    [/^(\d+)段落は(.+?)のまま。「再翻訳」を試してください$/, (m, n, l) => `${n} paragraphs still in ${trUI(l)}. Try Retranslate`, (m, n, l) => `${n}段仍为${trUI(l)}。请试试“重新翻译”`],
    [/^(.+?)が残った(\d+)段落を自動で訳し直し中…(（2回目）)?$/, (m, l, n, r) => `Retranslating ${n} paragraphs with ${trUI(l)} left…${r ? ' (2nd try)' : ''}`, (m, l, n, r) => `正在自动重译残留${trUI(l)}的${n}段…${r ? '（第2次）' : ''}`],
    [/^(.+?)が残った(\d+)文を訳し直し中…(（2回目）)?$/, (m, l, n, r) => `Retranslating ${n} lines with ${trUI(l)} left…${r ? ' (2nd try)' : ''}`, (m, l, n, r) => `正在重译残留${trUI(l)}的${n}句…${r ? '（第2次）' : ''}`],
    [/^本文を読み込み中…（(\d+)）$/, 'Loading text… ($1)', '正在加载正文…（$1）'],
    [/^翻訳中…（(\d+)段落）$/, 'Translating… ($1 paragraphs)', '翻译中…（$1段）'],
    [/^翻訳中… (\d+) \/ (\d+)段落$/, 'Translating… $1 / $2 paragraphs', '翻译中… $1 / $2段'],
    [/^（(\d+)文は未訳）$/, '($1 lines untranslated)', '（$1句未翻译）'],
    [/^完了（(\d+)文は(.+?)のまま。メニューの「この話を翻訳し直す」で再挑戦できます）$/, (m, n, l) => `Done (${n} lines still in ${trUI(l)}. Use "Retranslate this chapter" in the menu)`, (m, n, l) => `完成（${n}句仍为${trUI(l)}。可用菜单中的“重新翻译本章”再试）`],
    [/^翻訳完了（この場面 (\d+)文・これまで (\d+)文）$/, 'Translated ($1 lines in this scene · $2 so far)', '翻译完成（本场景$1句，累计$2句）'],
    [/^(\d+)場面・(\d+)文を保存しました（最後：「([\s\S]*)」）$/, 'Saved $1 scenes · $2 lines (last: "$3")', '已保存$1个场景、$2句（最后：“$3”）'],
    [/^「(.+)」(\d+)話をまとめて保存しました([\s\S]*)$/, (m, w, n, r) => `Saved ${n} chapters of "${w}"${r.replace(/（(\d+)〜(\d+)話）/, ' (ch. $1–$2)')}`, (m, w, n, r) => `已保存《${w}》${n}章${r.replace(/（(\d+)〜(\d+)話）/, '（第$1〜$2章）')}`],
    [/^記録にある(\d+)段落はそのまま表示、残り(\d+)段落を翻訳します$/, 'Showing $1 saved paragraphs, translating the remaining $2', '已显示记录中的$1段，翻译剩余$2段'],
    [/^クラウドに保存しました（(\d+)件）$/, 'Saved to the cloud ($1 items)', '已保存到云端（$1条）'],
    [/^クラウドに保存した（(\d+)件）$/, 'Saved to the cloud ($1 items)', '已保存到云端（$1条）'],
    [/^訳の記録と設定を書き出しました（(\d+)件）。APIキーは含まれません$/, 'Exported records and settings ($1 items). API keys are not included', '已导出翻译记录和设置（$1条）。不包含API密钥'],
    [/^訳の記録と設定を書き出した（(\d+)件）。APIキーは入ってない$/, 'Exported records and settings ($1 items). API keys are not included', '已导出翻译记录和设置（$1条）。不包含API密钥'],
    [/^訳の記録を読み込みました（(\d+)件(・設定も反映)?）。APIキーは含まれていません$/, (m, n, s) => `Imported records (${n} items${s ? ', settings applied' : ''}). API keys are not included`, (m, n, s) => `已导入翻译记录（${n}条${s ? '，设置也已应用' : ''}）。不包含API密钥`],
    [/^訳の記録を読み込んだ（(\d+)件(・設定も反映)?）$/, (m, n, s) => `Imported records (${n} items${s ? ', settings applied' : ''})`, (m, n, s) => `已导入翻译记录（${n}条${s ? '，设置也已应用' : ''}）`],
    [/^この作品のメモ【([\s\S]*)】$/, 'Notes for this work [$1]', '本作品的笔记【$1】'],
    [/^このタブのまま閉じると、このサイトは(WT|小説)モードになります$/, (m, a) => `Closing on this tab sets this site to ${a === 'WT' ? 'WT' : 'Novel'} mode`, (m, a) => `在此标签页关闭后，本网站将设为${a === 'WT' ? 'WT' : '小说'}模式`],
    [/^(.+)　— (\d+)話(（今開いている作品）)?$/, (m, w, n, h) => `${trUI(w)} — ${n} chapters${h ? ' (current work)' : ''}`, (m, w, n, h) => `${trUI(w)} — ${n}章${h ? '（当前作品）' : ''}`],
    [/^(.+)に切り替えました。ページを開き直すので「訳」を押してください（(.+)版の訳があればそれが出ます）$/, 'Switched to $1. The page will reload; press TL (saved $2 translations will be shown)', '已切换到$1。页面将重新打开，请按“译”（如有$2版译文会直接显示）'],
    [/^原文の言語：(.+?)(（今のページは(.+)と判定）)?$/, (m, a, b, c) => `Source language: ${trUI(a)}${b ? ` (this page: ${trUI(c)})` : ''}`, (m, a, b, c) => `原文语言：${trUI(a)}${b ? `（当前页面判断为${trUI(c)}）` : ''}`],
    [/^この話の訳を消しました(（挿絵(\d+)枚分も）)?。ページを読み直します$/, (m, a, n) => `Deleted this chapter's translation${a ? ` (and ${n} illustrations)` : ''}. Reloading`, (m, a, n) => `已删除本章译文${a ? `（含${n}张插图）` : ''}。正在重新加载页面`],
    [/^(\d+)件削除しました。ページを読み直します$/, 'Deleted $1 items. Reloading', '已删除$1条。正在重新加载页面'],
    [/^この話の保存した訳を消した（(\d+)枚分）。ページを読み直します$/, 'Deleted saved translations for this chapter ($1 images). Reloading', '已删除本章已保存的译文（$1张）。正在重新加载页面'],
    [/^「(.+)」の訳・話の記録・メモを消す？$/, 'Delete translations, records and notes of "$1"?', '删除《$1》的译文、章节记录和笔记？'],
    [/^この作品の記録を消した（(\d+)件）$/, 'Deleted this work\'s records ($1 items)', '已删除本作品的记录（$1条）'],
    [/^この話の画像を全部訳し直す？（今読み込まれている(\d+)枚＋この後読み込まれる分。API代がかかる）$/, 'Retranslate all images of this chapter? ($1 loaded now + those loaded later; API costs apply)', '重新翻译本章全部图片？（当前已加载$1张＋之后加载的部分。会产生API费用）'],
    [/^(.+): 返事を止められた（(.+)）$/, '$1: response was blocked ($2)', '$1：回复被拦截（$2）'],
    [/^(.+) はこのキーでは使えないので、(.+) で訳すね（設定も変えた）$/, '$1 is not available with this key, using $2 (settings updated)', '此密钥无法使用$1，改用$2翻译（已更新设置）'],
    [/^モデルを (.+) に切り替えた$/, 'Switched model to $1', '已将模型切换为$1'],
    [/^無料枠（1分(\d+)回）なので間隔をあけて訳すね$/, 'Free tier ($1 per minute), spacing out requests', '免费额度（每分钟$1次），将间隔发送'],
    [/^保存から(\d+)枚表示／新しく(\d+)枚翻訳$/, 'Showed $1 from saved / translated $2 new', '从保存中显示$1张／新翻译$2张'],
    [/^この作品：(.+?)(（(\d+)話ぶん記録）)?$/, (m, w, a, n) => `This work: ${w}${a ? ` (${n} chapters recorded)` : ''}`, (m, w, a, n) => `本作品：${w}${a ? `（已记录${n}章）` : ''}`],
    [/^最終更新：([\s\S]*)$/, (m, a) => 'Last updated: ' + trUI(a), (m, a) => '最后更新：' + trUI(a)],
    [/^本文エリアを保存しました（([\s\S]*)）$/, 'Saved the text area ($1)', '已保存正文区域（$1）'],
    [/^未反映のセリフ：(\d+)行$/, '$1 lines not yet in notes', '未加入笔记的台词：$1行'],
    [/^前回の失敗：([\s\S]*)$/, 'last failure: $1', '上次失败：$1'],
    // 「／」で区切った複数のお知らせは、1つずつ訳す
    [/^[^／]+(／[^／]+)+$/, (m) => m.split('／').map((x) => trUI(x)).join(' / '), (m) => m.split('／').map((x) => trUI(x)).join('／')],
  ];
  function trUI(s) {
    if (!OUT_X || s == null || typeof s !== 'string') return s;
    const MAP = OUT_ZH ? ZH_MAP : EN_MAP;
    if (Object.prototype.hasOwnProperty.call(MAP, s)) return MAP[s];
    const t = s.trim();
    if (t !== s && Object.prototype.hasOwnProperty.call(MAP, t)) return s.replace(t, MAP[t]);
    for (const [re, en, zh] of TR_PAT) if (re.test(t)) return t.replace(re, OUT_ZH ? zh : en);
    return s;
  }
  // HTMLの中の文字（タグの間・title・placeholder・aria-label）だけ英語にする。日本語のときはそのまま
  // コピー・作品ごとの保存のボタンを外す（使えないとき）
  function noExport(h) { return EXPORT_OK ? h : h.replace('<button data-a="copy">コピー</button>', '').replace('<button data-a="works">作品ごとに保存</button>', ''); }
  function trHTML(h) {
    if (!OUT_X) return h;
    const JP = /[぀-ヿ一-鿿]/;
    return h
      .replace(/>([^<>]+)</g, (m, t) => { const k = t.trim(); if (!k || !JP.test(k)) return m; const e = trUI(k); return e === k ? m : '>' + t.replace(k, e) + '<'; })
      .replace(/\b(title|placeholder|aria-label)="([^"]*)"/g, (m, a, v) => (JP.test(v) ? `${a}="${trUI(v.replace(/&#10;/g, '\n')).replace(/\n/g, '&#10;')}"` : m));
  }
  // お知らせ・確認・メニューの文字も英語にする（日本語のときはそのまま）
  const alert = (m) => KZ_ALERT(trUI(m));
  const confirm = (m) => KZ_CONFIRM(trUI(m));
  // Safari版Tampermonkeyなどで、同じメニューが続けて何度も呼ばれることがあるので、前の実行が終わってから2秒以内の呼び出しは無視する
  const menuLast = {};
  const GM_registerMenuCommand = (name, fn) => KZ_MENU(trUI(name), (...a) => {
    if (Date.now() - (menuLast[name] || 0) < 2000) return;
    menuLast[name] = Date.now();
    try { return fn(...a); } finally { menuLast[name] = Date.now(); }
  });
  // 訳の記録が変わったら、クラウドへの自動バックアップの印を付ける
  let backupDirty = false, backupTimer = 0;
  // ドライブ同期の「変わった印」：同期するデータ（訳・メモ・設定など）が変わったときだけ付ける。
  // アプリに戻るたびに全部を読み直して比べると重いので、印がなければ（向こうも変わっていなければ）同期しない
  const SYNC_MARK_RE = /^(cfg$|cache2?:|live:|para:|sheet:|gloss:|tail:|ilmark:|ezc_(c|p|w|a|h|e|t):)/;
  const markSync = k => {
    if (!SYNC_MARK_RE.test(String(k))) return;
    try { KZ_SET('kzsync:dirty', Date.now()); } catch { /* 印を付けられなくても、同期は前と同じように動く */ }
  };
  const GM_deleteValue = (k) => { KZ_DEL(k); markSync(k); };
  const GM_setValue = (k, v) => {
    KZ_SET(k, v);
    markSync(k);
    if (/^(cache2?:|live:|para:|sheet:|gloss:|tail:|ep:)/.test(k)) { backupDirty = true; scheduleBackup(); }
    // ノベルへ渡すものの「変わった印」（ノベルを開くたびに全部を読み直さないように、変わった分だけ調べる）
    if (k.startsWith('ep:') || k.startsWith('live:')) {
      try { const dk = k.startsWith('ep:') ? 'epdirty' : 'livedirty'; const d = GM_getValue(dk, {}) || {}; if (!d[k]) { d[k] = 1; KZ_SET(dk, d); } } catch { /* 印を付けられなくても、1日1回は全部調べる */ }
    }
  };

  // ---------- 原文の言語（韓国語・中国語・英語）----------
  // ko(s)：原文の言語の文字数。中国語は漢字が日本語と重なるので「漢字 − かな×3」、英語は「英字 − (かな+漢字)×5」で数える
  //   （日本語の文はかながあるので0になる＝訳し終わった文・日本語のメニューは原文として数えない）
  const KO = /[\uAC00-\uD7A3]/g, HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g, KANA = /[\u3041-\u30FF]/g, LAT = /[A-Za-z]/g;
  const cnt = (s, re) => ((s || '').match(re) || []).length;
  const countAs = (lang, s) => {
    s = String(s || '');
    if (lang === 'zh') return Math.max(0, cnt(s, HAN) - cnt(s, KANA) * 3);
    if (lang === 'en') { s = s.replace(/<\/?t\d+\/?>/g, ''); return Math.max(0, cnt(s, LAT) - (cnt(s, KANA) + cnt(s, HAN)) * 5); }
    return cnt(s, KO);
  };
  const LANGS = {
    ko: { name: '韓国語', novel: '韓国語ウェブ小説', min: 2,
      names: '人名はカタカナ表記。店名・施設名・組織名・スキル名・アイテム名など意味のある固有名詞は、音をそのままカタカナにせず、意味が伝わる日本語にする（例：책방=本屋、固有の部分だけカタカナ）。' },
    zh: { name: '中国語', novel: '中国語ウェブ小説', min: 4,
      names: '人名・地名は原文の漢字を日本の字体（新字体）に直して使う。簡体字・繁体字のまま残さない。門派・組織・功法・スキル・アイテムなどの固有名詞は漢字を活かしつつ、日本の読者に意味が伝わる表記にする。' },
    en: { name: '英語', novel: '英語のウェブ小説', min: 8,
      names: '人名はカタカナ表記。店名・施設名・組織名・スキル名・アイテム名など意味のある固有名詞は、音をそのままカタカナにせず、意味が伝わる日本語にする（例：The Rusty Anchor=錆びた錨亭）。' },
  };
  const LANG_OPT = { auto: '自動', ko: '韓国語', zh: '中国語', en: '英語' };
  // 中国語の人名の書き方（設定で選ぶ）
  const ZH_NAMES = {
    kanji: '人名・地名は原文の漢字を日本の字体（新字体）に直して使う（例：林动→林動）。カタカナにしない。簡体字・繁体字のまま残さない。門派・組織・功法・スキル・アイテムなどの固有名詞は漢字を活かしつつ、日本の読者に意味が伝わる表記にする。',
    kanji1: '人名・地名は原文の漢字を日本の字体（新字体）に直して使う。その話で初めて出たときだけ、漢字のすぐ後に（ ）でカタカナの読みを付ける（例：林動（リン・ドン））。2回目からは漢字だけ。簡体字・繁体字のまま残さない。門派・組織・功法・スキル・アイテムなどの固有名詞は漢字を活かしつつ、日本の読者に意味が伝わる表記にする。',
    kana: '人名・地名は中国語の読みのカタカナにする（例：林动→リン・ドン）。姓と名の間は「・」。門派・組織・功法・スキル・アイテムなどの固有名詞は、音をそのままカタカナにせず、漢字を活かして日本の読者に意味が伝わる表記にする。',
  };
  const ZH_NAMES_MEMO = { kanji: '人名の訳語は日本の字体の漢字で書く（カタカナにしない）。', kanji1: '人名の訳語は日本の字体の漢字で書く（カタカナにしない。読みは書かない）。', kana: '人名の訳語は中国語の読みのカタカナで書く。' };
  // 日本語に訳すときの名前の決まり（中国語は設定の書き方）
  const namesJa = (l) => (curLang() === 'zh' ? (ZH_NAMES[cfg().zhNames] || ZH_NAMES.kanji) : l.names);
  // 自動のときは本文の文字から判定（ページが変わるか数秒たつと判定し直す）
  // small=true：本文の場所が分かっている（イカ墨ノベルなど）ので、短い文でも判定する
  // 文字のまとまり（テキストノード）ごとに数えて足す：日本語のメニューやボタンが混ざっていても引きずられない
  const textsOf = root => {
    const out = [];
    try {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n, i = 0; (n = w.nextNode()) && i < 20000; i++) {
        const p = n.parentElement;
        if (p && (p.closest('#kztl-host') || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName))) continue;
        if (n.nodeValue.trim()) out.push(n.nodeValue);
      }
    } catch { /* 読めない */ }
    return out;
  };
  const koNodes = root => (root ? textsOf(root).reduce((a, t) => a + ko(t), 0) : 0);
  function detectLang(texts, small) {
    const sc = { ko: 0, zh: 0, en: 0 };
    for (const t of texts) {
      sc.ko += cnt(t, KO);
      sc.zh += Math.max(0, countAs('zh', t));
      sc.en += Math.max(0, countAs('en', t)) / 4; // 英語は4文字≒1字として比べる
    }
    const min = small ? { ko: 2, zh: 4, en: 3 } : { ko: 20, zh: 50, en: 75 };
    const best = Object.keys(sc).filter(x => sc[x] >= min[x]).sort((x, y) => sc[y] - sc[x])[0];
    return { lang: best || 'ko', sure: !!best };
  }
  // 一度はっきり判定できた話は、その話の間は言語を変えない（訳して日本語になった後に判定がずれないように）
  const langSticky = new Map();
  const resetLang = () => { langCache.at = 0; langSticky.clear(); };
  let langCache = { at: 0, id: '', lang: 'ko' };
  function curLang() {
    const now = Date.now();
    let id = '';
    try { id = pageId(); } catch { /* 準備前 */ }
    if (now - langCache.at < 2500 && langCache.id === id) return langCache.lang;
    let set = 'auto';
    try { set = (GM_getValue('cfg', {}) || {}).lang || 'auto'; } catch { /* 準備前 */ }
    let lang = set;
    if (set === 'auto') {
      if (langSticky.has(id)) lang = langSticky.get(id);
      else if (/ridibooks|kakao\.com/.test(location.host)) lang = 'ko'; // 韓国のサイトはいつも韓国語
      else if (/(^|\.)(jjwxc\.(net|com)|qidian\.com)$/.test(location.host)) lang = 'zh'; // 晋江・起点はいつも中国語
      else {
        let mb = null, texts = [];
        try {
          mb = document.querySelector('[data-kztl-body]');
          // シャドウDOM・iframeの中の本文も見る
          texts = mb ? textsOf(mb) : deepRoots().filter(r => r !== document.body).concat(document.body ? [document.body] : []).flatMap(textsOf);
        } catch { /* 準備前 */ }
        const r = detectLang(texts, !!mb);
        lang = r.lang;
        if (r.sure) langSticky.set(id, lang);
      }
    }
    langCache = { at: now, id, lang: LANGS[lang] ? lang : 'ko' };
    return langCache.lang;
  }
  const L = () => LANGS[curLang()];
  // 英語版：原文の言語の英語名と、固有名詞の扱い
  const LANGS_EN = {
    ko: { name: 'Korean', novel: 'a Korean web novel', names: 'Romanize Korean personal names the way they are usually written in English translations (e.g. 김독자 → Kim Dokja, 유중혁 → Yoo Joonghyuk). Translate meaningful proper nouns (shops, places, organizations, skills, items) into natural English instead of transliterating them.' },
    zh: { name: 'Chinese', novel: 'a Chinese web novel', names: 'Write personal and place names in pinyin (e.g. 林动 → Lin Dong). Translate sect names, techniques, skills and items into meaningful English.' },
    en: { name: 'English', novel: 'an English web novel', names: 'Keep names as they are.' },
  };
  const LE = () => LANGS_EN[curLang()] || LANGS_EN.ko;
  // 中国語版：原文の言語の中国語名と、固有名詞の扱い
  const LANGS_ZH = {
    ko: { name: '韩语', novel: '韩国网络小说', names: '韩国人名使用中文读者常用的汉字写法（例：김독자→金独子，유중혁→刘众赫）。店名、地名、组织、技能、道具等有意义的专有名词，按意思译成自然的中文，不要音译。' },
    en: { name: '英语', novel: '英文网络小说', names: '人名使用通行的中文音译。有意义的专有名词按意思翻译。' },
    zh: { name: '中文', novel: '中文网络小说', names: '人名保持原样。' },
  };
  const LZ = () => LANGS_ZH[curLang()] || LANGS_ZH.ko;
  const ko = s => countAs(curLang(), s);
  // 訳文に原文の言語が残っているか（残りの文字数。少しなら0）
  // 文字化けの中のハングル（前後がどちらも空白・ハングル・数字・句読点以外の文字に挟まれた短い並び。例：u뀞Ⅵ）
  const GLITCH_SIDE = /[^\s\uAC00-\uD7A3\u3130-\u318F0-9.,!?…·~'"“”‘’()\[\]「」『』<>\-]/;
  function glitchRuns(src) {
    const out = new Set(), s = String(src || '');
    for (const m of s.matchAll(/[\uAC00-\uD7A3\u3130-\u318F]{1,3}/g)) {
      const a = s[m.index - 1], b = s[m.index + m[0].length];
      if (a && b && GLITCH_SIDE.test(a) && GLITCH_SIDE.test(b)) out.add(m[0]);
    }
    return out;
  }
  // 訳文から、原文の文字化けをそのまま写したハングルを除く（わざと残したものは「訳し忘れ」にしない）
  function dropGlitch(t, src) {
    if (!src || curLang() !== 'ko') return t;
    const runs = glitchRuns(src);
    if (!runs.size) return t;
    return String(t).replace(/[\uAC00-\uD7A3\u3130-\u318F]+/g, r => (runs.has(r) ? '' : r));
  }
  const leftIn = (t, src) => { const n = ko(src ? dropGlitch(t, src) : t); return n >= L().min ? n : 0; };
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + s.length; };

  // イカ墨ノベルなど、ページ側が作品・話の目印を出しているときはそれを使う
  //   <html data-kztl-work="作品ID" data-kztl-title="作品名" data-kztl-ep="話ID" data-kztl-ep-title="話のタイトル">
  //   本文の入れ物には data-kztl-body
  const mark = () => document.documentElement.dataset;
  const onKzNovel = () => location.host === 'ikazu23.github.io' || !!mark().kztlEp; // イカ墨ノベルの画面か
  // イカ墨ノベルが本文に付ける飾り：単語帳の下線（kw）・知らない単語の色（ko-new）・自分の訳がまだの段落のうす字（ko-untr）・検索の色（sh）は
  // 本の装飾ではないので、ただの文字として扱う。単語メモの印（ko-note-mark）・自分の訳の欄（ko-tr）は訳す文字に入れない
  const KZN_PLAIN = ['kw', 'ko-new', 'ko-untr', 'sh'];
  const KZN_SKIP = ['ko-note-mark', 'ko-tr', 'ko-tr-input'];
  // 起点：作品名は《》の中、話の名前は「第◯章 …」（スマホ版は今訳している章の見出し）
  const qdClean = t => String(t || '').replace(/《[^》]*》/, '').replace(/\s*[_\-–|｜]\s*(小说在线阅读|起点中文网|起点女生网|阅文).*$/, '').replace(/\s+/g, ' ').trim();
  function qdTitle() {
    const CH = /第\s*[〇零一二两三四五六七八九十百千万\d]+\s*[章节回话卷]/;
    try {
      if (qdOn()) {
        const hit = e => e && /^H[1-6]$|title|chapter/i.test(e.tagName + ' ' + (e.className || '')) && CH.test(e.textContent || '') && (e.textContent || '').trim().length < 80;
        const inner = qdCur.querySelector('h1,h2,h3,[class*=title]');
        if (inner && CH.test(inner.textContent || '') && inner.textContent.trim().length < 80) return qdClean(scrText(inner));
        for (let e = qdCur, up = 0; e && up < 3; e = e.parentElement, up++) {
          for (let p = e.previousElementSibling, n = 0; p && n < 6; p = p.previousElementSibling, n++) {
            if (hit(p)) return qdClean(scrText(p)); // 見出しのうしろのコメント数（999 など）は入れない
            const h = p.querySelector && [...p.querySelectorAll('h1,h2,h3,[class*=title]')].reverse().find(x => CH.test(x.textContent || '') && x.textContent.trim().length < 80);
            if (h) return qdClean(scrText(h));
          }
        }
      }
    } catch { /* 見つからなければページの題名 */ }
    return qdClean(document.title);
  }
  const pageTitle = () => {
    const d = mark();
    if (!d.kztlWork && isQidian()) return [workName(), qdTitle()].filter(Boolean).join(' ');
    return d.kztlWork ? [d.kztlTitle, d.kztlEpTitle].filter(Boolean).join(' ') || document.title : document.title;
  };

  const MODELS = { gemini: 'gemini-3.5-flash', claude: 'claude-sonnet-5', openai: 'deepseek-flash', plamo: 'plamo', solar: 'solar-pro4' };
  // 一覧に出す候補
  const CANDIDATES = { claude: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-opus-5-5', 'claude-haiku-4-5-20251001'], openai: ['deepseek-flash', 'deepseek-v4-pro'], solar: ['solar-pro4'] };
  // 訳し方：読みやすさ寄り（今まで通り）・バランス・忠実寄り。temp は文のばらつき（null なら今まで通り）
  const STYLES = {
    read: { temp: null, note: '' },
    bal: { temp: 0.5, note: '原文にない表現や、感情の強調を付け足さない。意訳は、直訳では訳文として不自然になるときだけにする。' },
    faith: { temp: 0.3, note: '原文にない表現や、感情の強調を付け足さない。意訳は、直訳では訳文として不自然になるときだけにする。文の順番や言い回しはできるだけ原文どおりにし、言葉の意味を変えない。' },
  };
  const styleOf = c => STYLES[c && c.style] || STYLES.read;
  // 1回に送る文字数：Solarは大きく渡すと形が崩れやすいので最大3000字（設定の値は変えない）
  const chunkOf = c => (c && c.provider === 'solar' ? Math.min(+c.chunk || 4000, 3000) : c.chunk);
  // 混雑時の予備（賢いモデルのみ。Lite系は入れない）
  const FALLBACKS = { gemini: 'gemini-3-flash-preview, gemini-2.5-flash', claude: '', openai: '', plamo: '', solar: '' };
  // 作品メモの更新に使う安いモデル（空欄なら翻訳と同じモデル）
  const SHEET_MODELS = { claude: 'claude-haiku-5-5', gemini: '', openai: '', plamo: '', solar: '' };
  const DEF = {
    mode: 'inplace', style: 'read', think: '', provider: 'gemini', key: '', model: '', baseUrl: 'https://api.deepseek.com', chunk: 4000, instructions: '', instructionsZh: '', zhNames: 'kanji', fallback: '', parallel: 2, adult: true, autoSheet: true, quickStart: true,
    glossary: '', bili: false,
  };
  // APIキー・モデル・予備モデルはエンジンごとに別々に保存（切り替えても入れ直さなくていい）
  const cfg = () => {
    const c = Object.assign({}, DEF, GM_getValue('cfg', {}));
    const p = c.provider;
    c.keys = Object.assign({}, c.keys); c.models = Object.assign({}, c.models); c.fallbacks = Object.assign({}, c.fallbacks); c.sheetModels = Object.assign({}, c.sheetModels);
    // 旧バージョンの保存形式から引き継ぎ
    if (c.key && !(p in c.keys)) c.keys[p] = c.key;
    if (c.model && !(p in c.models)) c.models[p] = c.model;
    if (c.fallback && !(p in c.fallbacks)) c.fallbacks[p] = c.fallback;
    // DeepSeekの古いモデル名（2026年7月で終了）は新しい名前に読み替える
    const dsOld = { 'deepseek-chat': 'deepseek-flash', 'deepseek-reasoner': 'deepseek-v4-pro' };
    for (const o of [c.models, c.fallbacks, c.sheetModels]) if (typeof o.openai === 'string') o.openai = o.openai.replace(/(^|[,\s])(deepseek-chat|deepseek-reasoner)(?=$|[,\s])/g, (m, a, b) => a + dsOld[b]);
    c.key = c.keys[p] || ''; c.model = c.models[p] || ''; c.fallback = c.fallbacks[p] || ''; c.sheetModel = c.sheetModels[p] || '';
    if (p === 'plamo' && !c.key) c.key = 'local'; // PLaMoはキー不要
    return c;
  };

  const sysEn = () => { const l = LE(); return `You are a literary translator translating ${l.novel} into English.
Rules:
- Do not summarize, omit or add anything. Translate all of the content.
- Keep the paragraph structure: output the same number of paragraphs as the input, separated by one blank line.
- Write natural, fluent English prose like a published novel, not a literal translation.
- Dialogue should fit each character's personality and relationships.
- Use the given context (the whole original chapter and the previous translation) to keep names, forms of address, pronouns and tone consistent.
- If a glossary or character notes are given, always follow them.
- ${l.names}
- Output only the translation. No preface, notes or headings.
- Mojibake (an unreadable jumble of random CJK characters, symbols, Hangul and Latin letters) must not be translated: copy it exactly as it is, character for character.
- Reproduce mechanical voices, chants, broken sentences, repetitions and spacing effects in English with the same feel; do not leave them in ${l.name}.
- Do not include the original text. Do not use formats like "original -> translation" or "original (translation)". Leave no ${l.name} at all, including in-story rules, system messages, slogans and quotations. Keep the layout of tables and symbols (such as |) and translate only the ${l.name} inside.`; };
  const sysZh = () => { const l = LZ(); return `你是一名文学翻译，负责将${l.novel}翻译成简体中文。
规则：
- 不要概括、省略或添加内容。翻译全部内容。
- 保持段落结构：输出与输入相同的段落数，段落之间空一行。
- 不要直译，要写成自然流畅、像正式出版的小说一样的中文。
- 对话要符合人物的性格和关系。
- 根据给出的上下文（整章原文、之前的译文），保持人名、称呼、人称和语气一致。
- 如果给出了术语表或作品笔记，必须遵守。
- ${l.names}
- 只输出译文。不要加前言、注释或标题。
- 乱码（汉字、符号、韩文、英文字母胡乱混在一起、无法阅读的字符串）不要翻译，原样一字不改地输出。
- 机械音、咒语般的句子、重复、字间空格等效果，要用中文以相同的感觉再现，不要保留${l.name}。
- 不要在输出中包含原文。不要使用“原文 -> 译文”或“原文（译文）”的对照格式。包括作品中的规则文、系统消息、标语、引文在内，一个${l.name}字也不要留下。表格和符号（如 |）的形式保持不变，只翻译其中的${l.name}。`; };
  const sys = () => { if (OUT_EN) return sysEn(); if (OUT_ZH) return sysZh(); const l = L(); return `あなたは${l.novel}を日本語に訳す文芸翻訳者です。
ルール:
- 要約・省略・加筆をしない。原文の内容をすべて訳す。
- 段落構成を保つ。入力と同じ段落数で出力し、段落の間は空行1つ。
- 直訳ではなく、日本の小説として自然な文体にする。語順・主語の省略・語尾は日本語として自然に整える。
- 会話文は人物の性格・関係性に合った口語にする。
${curLang() === 'ko' ? '- 敬語かタメ口かは、人物の設定やメモではなく、セリフごとに原文の文末で決める。-습니다／-ㅂ니다／-습니까・-요・-죠／-지요・-네요・-군요・-거든요・-ㄹ게요・-세요・-ㄹ까요・-는데요・-잖아요で終わるセリフは丁寧語（です・ます）、-아／-어・-야・-지・-냐・-니・-자・-거든・-잖아で終わるセリフはタメ口にする。해요体（요で終わる）は柔らかめの「です・ます」（〜ですよ、〜ますね）にして、「〜だよ」「〜じゃん」にしない。同じ人物でも、相手や場面で切り替わるのは原文どおりにする。\n' : ''}- 与えられた文脈（話全体の原文、直前の訳文）を踏まえ、呼称・一人称・口調・代名詞を一貫させる。
- 用語集・作品メモがある場合、その訳語に必ず従う。用語集と作品メモ・前の訳文で訳語が違うときは、用語集を優先する。『』［］【】の中の名前・称号でも、用語集の語は用語集の訳語にする（意味を訳したり漢字を当てたりしない）。
- ${namesJa(l)}
- 出力は訳文のみ。前置き、注釈、見出しは一切付けない。
- 文字化け（漢字・記号・ハングル・英字などがでたらめに混ざった、読めない文字の羅列）は訳さず、原文の文字を一字も変えずにそのまま出す。
- 機械音声・呪文のような崩れた文や繰り返し、文字の間の空白などの演出は、${l.name}のまま残さず、同じ雰囲気の日本語で再現する。
- 原文の□・■などの伏せ字（文字が消えていく演出）は、訳でも消えた字に当たる所を□にし、□の数と割合を原文に近づける。消えた字を推測して補わない（読めない所は、訳でも読めないままにする）。□だけの行・ほとんど□の行は、□を残してそのまま出す。
- 原文を出力に含めない。「原文 -> 訳文」や「原文（訳文）」のような対訳形式にしない。作中のルール文・システムメッセージ・標語・引用文なども含め、${l.name}の文は一文字も残さない（文字化けの羅列だけは例外）。表や記号（| など）の形はそのまま保ち、中の${l.name}だけを日本語にする。`; };

  const sysNum = () => OUT_ZH ? sys() + `
- 输入的每个段落开头都有 [[编号]]。输出时每个段落开头也要按相同顺序加上相同的 [[编号]]。一个编号对应一个段落。不要增加、删除、合并或拆分编号。
- 段落中的 <t1>…</t1> 或 <t2/> 等标签是粗体、斜体、删除线、文字颜色等格式的标记。译文中也要用相同编号的标签包住对应的词语。不要改变标签的编号、数量和嵌套，不要删除，也不要新建。<t2/> 这样的单独标签放在对应的位置。` : OUT_EN ? sys() + `
- Each input paragraph starts with [[number]]. In the output, start each paragraph with the same [[number]] in the same order. One paragraph per number. Do not add, remove, merge or split numbers.
- Tags like <t1>…</t1> or <t2/> inside a paragraph mark formatting (bold, italic, strikethrough, color, etc.). In the translation, wrap the corresponding words with the same numbered tags. Do not change the numbers, count or nesting of tags, do not remove them and do not create new ones. Put standalone tags like <t2/> in the matching place.` : sys() + `
- 入力の各段落の先頭には [[番号]] が付いている。出力でも各段落の先頭に同じ [[番号]] を同じ順で付ける。1つの番号に1段落。番号の追加・削除・統合・分割をしない。
- 「그래.」「네.」「……」のような短い一言だけの段落も、必ずその番号の段落として1つずつ訳す。前後の段落とくっつけたり、訳を隣の番号にずらしたりしない。
- 段落内の <t1>…</t1> や <t2/> のようなタグは、太字・斜体・取り消し線・文字色などの装飾の目印。訳文でも、対応する語句を同じ番号のタグで囲む。タグの番号・数・入れ子を変えず、消さず、新しく作らない。<t2/> のような単独タグは対応する位置に置く。`;

  // ---------- 本文検出 ----------
  // 本文が入っていそうな場所をすべて集める：ページ本体・シャドウDOM・同じドメインのiframe
  function deepRoots() {
    const roots = [];
    const scan = (node, depth) => {
      for (const el of node.querySelectorAll('*')) {
        if (el.id === 'kztl-host') continue;
        if (el.shadowRoot) { roots.push(el.shadowRoot); scan(el.shadowRoot, depth); }
        if (el.tagName === 'IFRAME' && depth < 2) {
          try {
            const d = el.contentDocument;
            if (d && d.body) { roots.push(d.body); scan(d, depth + 1); }
          } catch { /* 別ドメインのiframeは読めない */ }
        }
      }
    };
    if (document.body) { roots.push(document.body); scan(document, 0); }
    return roots;
  }
  const koDeep = () => {
    const quick = ko(document.body?.textContent);
    if (quick > 300) return quick;
    // 本文が小さなグループに分かれている場合もあるので合計で数える
    return deepRoots().reduce((sum, r) => sum + ko(r.textContent), 0);
  };

  // その場所の中で、韓国語の85%以上を含むいちばん内側の要素
  function narrow(root, total) {
    const isFrag = root.nodeType === 11;
    let best = isFrag ? null : root, bestLen = isFrag ? Infinity : (root.innerText || root.textContent || '').length;
    for (const el of root.querySelectorAll('div,section,article,main')) {
      if (el.id === 'kztl-host' || ko(el.textContent) < total * 0.85) continue;
      const t = el.innerText || el.textContent;
      if (t && t.length <= bestLen && ko(t) >= total * 0.85) { best = el; bestLen = t.length; }
    }
    return best || root;
  }

  // 本文のまとまり（グループ）をすべて返す。カカオのように本文が小さなグループに分かれていても全部まとめて訳す
  // 本文ではない場所（コメント・前後の話へのリンク・おすすめ作品・メニューなど）
  const NON_BODY = /comment|reply|review|recommend|related|banner|footer|header|(^|[\s_-])nav|gnb|lnb|toolbar|sidebar|share|ranking|popular|advert|(^|[\s_-])ad([\s_-]|$)|episode[-_]?list|series[-_]?list|other[-_]?(book|work)|댓글|추천|리뷰/i;
  // 名前に comment などが入っていても本文の入れ物（晋江の段落コメント付き本文など）
  const BODY_OK = /paragraph_?comment_?content|noveltext|novelbody|userstuff|chapter[-_]?(content|text|body)|read[-_]?content/i;
  // 起点中文網：本文の外（本章说＝章のコメント、段落コメントの吹き出し、アプリへの案内など）
  function isQidian() { return /(^|\.)qidian\.com$/.test(location.hostname); }
  const QD_UI = /^(本章说|讨论热烈|上起点App|同人创作|下载txt|听书|书友圈|菜单|目录|上一章|下一章|投月票|打赏|推荐票|月票|加入书架|段评|章评|全部评论|\d+条评论|热门评论)/;
  function qdNoise(el, stopAt) {
    if (QD_UI.test((el.textContent || '').trim())) return true;
    for (let e = el; e && e.nodeType === 1 && e !== stopAt; e = e.parentElement) {
      const t = (e.textContent || '').trim();
      if (e !== el && QD_UI.test(t)) return true; // 「本章说」などで始まるまとまりの中
      // 段落コメントの吹き出し（アイコンの画像＋短い文）
      if (t.length < 400 && e.querySelector && e.querySelector('img') && !(e.tagName === 'MAIN' || /read-content|chapter-content/.test(e.className || ''))) return true;
    }
    return false;
  }
  // 起点：段落のうしろのコメント数（「357」のような数字だけの印）は訳す文字に入れない
  const qdBadge = ch => isQidian() && (ch.matches('.review, .review-count, .comment-count, [class*="review"], [data-segid]') || /^\s*\d{1,6}\s*$/.test(ch.textContent || ''));
  // ---------- 文字をわざと崩して表示している章か（AIを使わずに調べる・料金なし）----------
  // 起点・晋江の有料章などは、HTMLの文字を別の字にすり替えて、専用フォントで正しい字の形に見せていることがある。
  // そのまま送ると、すり替えた字を訳してしまう（意味のない訳に料金がかかる）。訳す前に見つけて、送らずに知らせる
  const ZH_COMMON = new Set('的一是不了人我在有他这中大来上个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对可她里后小么心多天而能好都然没日于起还发成事只作当想看文无开手十用主行方又如前所本见经头面公同三已老从动两长知样现分将外但身些与高意进把法此实回二理点月明其种声全工己话儿者向情部正名定女问力机给等几很最间新什打便位因重被走四第门相次东口使西再真听气信少关并内加化由却先山五太水万眼体别处总才场书比住九笑通目报立马命张活难神数件安表原车白应路期叫死常提感金何更反合放做系计或利受光王果亲界及今务制解各任至清物台象记边共风战干接它许八特觉望直服林题建南度色字请交爱让认算论百吃义怎元术结六功指思非流每青管夫连远资跟带花快条变联言往展该领传近留红决周保达办运半候七必城父强步完深即求品士转量空甚众轻程告江语英满式李息写呢识极令黄德收脸钱倒未持取始双越史千片容像找友孩站改议形早房音火际则首单据导影失拿网香似专石若兵弟谁校读志飞观争究包组造落视离虽坏兴切团跑尔群叶奶');
  const ZH_BI = '一个 没有 什么 自己 我们 他们 知道 这个 那个 起来 时候 就是 不是 可以 已经 还是 现在 这样 出来 一下 怎么 看着 一样 一点 因为 所以 但是 如果 虽然 然后 只是 不过 这么 那么 这些 那些 之后 之前 的时候 下来 过来 回来 一些 一种 一次 一直 东西 事情 心中 心里 身上 脸上 眼中 眼睛 声音 地方 问题 意思 不能 不会 不要 可能 应该 觉得 看到 听到 开始 还有 也是 都是 只能 一声 一眼 之中 之间 所有 而是 便是 却是 有些 这里 那里 哪里 准备 发现 感觉 突然 似乎 当然 其中 两人 众人 少女 父亲 母亲 主角 世界'.split(' ');
  function scrambled(els, src) {
    try {
      // ①私用領域の文字（専用フォントでだけ字になる記号）
      const pua = (src.match(/[\uE000-\uF8FF]|[\uDB80-\uDBFF][\uDC00-\uDFFF]/g) || []).length;
      if (pua >= 3) return '専用フォントの記号の字';
      // ②飾り（::before / ::after）で本文の字を足している
      // （並べ替えは見た目の作りだけでは決めない：起点のふつうの章でも並べ替えの作りが使われていて、まちがえて止めていた。
      //   本当に字が並べ替えられていれば、③の「よく使う2字の言葉」がなくなるのでそちらで見つかる）
      let pse = 0;
      for (const el of els.slice(0, 80)) {
        for (const n of [el, ...el.querySelectorAll('*')].slice(0, 60)) {
          for (const ps of ['::before', '::after']) {
            const c = getComputedStyle(n, ps).content;
            if (c && c !== 'none' && c !== 'normal' && /[\u4E00-\u9FFF]/.test(c)) pse++;
          }
        }
      }
      if (pse >= 3) return '飾りで足された字';
      // ③字の並びが中国語の文章になっていない（よく使う字・よく使う2字の言葉の割合）
      const han = (src.match(/[\u4E00-\u9FFF]/g) || []);
      if (han.length >= 150) {
        const common = han.filter(c => ZH_COMMON.has(c)).length / han.length;
        if (common < 0.4) return 'よく使う字がほとんどない';
      }
      if (han.length >= 300) {
        const h = han.join('');
        let n = 0;
        for (const b of ZH_BI) for (let i = h.indexOf(b); i >= 0; i = h.indexOf(b, i + 1)) n++;
        if (n * 100 / h.length < 1) return 'ふつうの言葉の並びがない';
      }
    } catch { /* 調べられないときは止めない */ }
    return '';
  }
  function inNonBody(el, stopAt) {
    if (isQidian() && qdNoise(el, stopAt)) return true;
    for (let e = el; e && e.nodeType === 1 && e !== stopAt; e = e.parentElement) {
      if (/^(A|BUTTON|NAV|HEADER|FOOTER|ASIDE|FORM|TEXTAREA|INPUT|SELECT)$/.test(e.tagName)) return true;
      const role = e.getAttribute('role');
      if (role && /navigation|button|banner|complementary|contentinfo|dialog|form|search/.test(role)) return true;
      const idc = (e.id || '') + ' ' + (typeof e.className === 'string' ? e.className : '');
      if (idc.trim() && NON_BODY.test(idc) && !BODY_OK.test(idc)) return true;
    }
    return false;
  }
  // 本文の段落がいちばん集まっている入れ物を選ぶ（コメント欄やおすすめ欄に韓国語が多くても引きずられない）
  function bestContainer(root) {
    const paras = collectParas(root).filter(p => !inNonBody(p, root) && !isUiWord(p.textContent));
    if (!paras.length) return null;
    const score = new Map();
    for (const p of paras) {
      const k = ko(p.textContent) + (p.textContent.length > 20 ? 20 : 0);
      let e = p.parentElement, lvl = 0;
      while (e && lvl < 4 && (root.nodeType === 11 ? root.contains(e) : (e === root || root.contains(e)))) {
        score.set(e, (score.get(e) || 0) + k * [1, 0.8, 0.6, 0.4][lvl]);
        e = e.parentElement; lvl++;
      }
    }
    let best = null, bs = 0;
    for (const [e, v] of score) if (v > bs) { bs = v; best = e; }
    return best;
  }

  const markedBody = () => {
    const el = document.querySelector('[data-kztl-body]');
    return el && koNodes(el) > 0 ? el : null;
  };
  // おすすめ作品の一覧（「作品名／作者／(2,537)」の並び）っぽいか。本文が読み込まれる前に、これを本文と間違えないように
  // 行の並びがおすすめ一覧か：①「(2,537)」のような数字だけの行がある ②「作品名 (作者名)」の行ばかり（訳された（）も含む）
  const TA_LINE = /^\S.{0,60}[(（][^()（）\n]{1,20}[)）]$/;
  function listLines(lines) {
    if (lines.length < 4) return false;
    const num = lines.filter(s => /^\(\s*[\d,]+\s*\)$/.test(s)).length;
    if (num >= 2 && num >= lines.length * 0.12) return true;
    const ta = lines.filter(s => TA_LINE.test(s)).length;
    return ta >= 4 && ta >= lines.length * 0.6;
  }
  function looksLikeList(el) {
    try {
      return listLines(String(el.innerText || el.textContent || '').split('\n').map(s => s.trim()).filter(Boolean));
    } catch { return false; }
  }
  function findBodies() {
    return findBodiesRaw().filter(el => !looksLikeList(el));
  }
  function findBodiesRaw() {
    const mb = markedBody();
    if (mb) return mark().kztlEp ? [mb] : []; // 目印のあるアプリで話をひらいていないとき（本棚・目次）は訳さない
    const sb = siteBody();
    if (sb && isQidian()) {
      // 起点：1章だけ（「訳」を押したときに画面に出ていた章）
      const c = qdOn() ? qdCur : qdPick();
      if (c) return [c];
    }
    if (sb && ko(sb.textContent) > 0) return [sb];
    const saved = GM_getValue('sel:' + location.host);
    if (saved) {
      const el = document.querySelector(saved);
      if (el && ko(el.innerText || el.textContent) > 100) return [el];
    }
    const roots = deepRoots().map(r => [r, ko(r.textContent)]).filter(([, k]) => k > 0);
    const total = roots.reduce((a, [, k]) => a + k, 0);
    if (total < 30) return [];
    const [top, topK] = roots.slice().sort((a, b) => b[1] - a[1])[0];
    // 1か所にほぼ全部あるなら、今まで通りその1か所だけ
    if (topK >= total * 0.8 && topK >= 300) {
      // カカオ以外（Ridiなど）は、コメントやおすすめ作品を避けて本文の入れ物を選ぶ
      if (!/kakao/.test(location.host)) { const b = bestContainer(top); if (b) return [b]; }
      return [narrow(top, topK)];
    }
    // 複数のグループ：韓国語が少しでもあるまとまりを、ページの順番どおりに全部使う
    // ページ本体（メニューやボタンの文字が多い）は、本文が十分あるときだけ含める
    return roots.filter(([r, k]) => k >= 2 && !(r === document.body && k < total * 0.2)).map(([r, k]) => narrow(r, k));
  }

  function findBody() {
    const el = findBodyRaw();
    return el && looksLikeList(el) ? null : el;
  }
  function findBodyRaw() {
    const mb = markedBody();
    if (mb) return mark().kztlEp ? mb : null;
    const sb = siteBody();
    if (sb && ko(sb.textContent) > 0) return sb;
    const saved = GM_getValue('sel:' + location.host);
    if (saved) {
      const el = document.querySelector(saved);
      if (el && ko(el.innerText) > 100) return el;
    }
    // 韓国語がいちばん多い場所（ページ本体・シャドウDOM・iframe）を選ぶ
    const [root, total] = deepRoots().map(r => [r, ko(r.textContent)]).sort((a, b) => b[1] - a[1])[0] || [];
    if (!root || total < 300) return null;
    const isFrag = root.nodeType === 11;
    let best = isFrag ? null : root, bestLen = isFrag ? Infinity : (root.innerText || '').length;
    for (const el of root.querySelectorAll('div,section,article,main')) {
      if (el.id === 'kztl-host' || ko(el.textContent) < total * 0.85) continue;
      const t = el.innerText || el.textContent;
      if (t && t.length <= bestLen && ko(t) >= total * 0.85) { best = el; bestLen = t.length; } // 同じ長さなら内側の要素を優先
    }
    return best || (isFrag ? root.firstElementChild : root);
  }

  function cssPath(el) {
    const parts = [];
    while (el && el.nodeType === 1 && el !== document.body) {
      if (el.id) { parts.unshift('#' + CSS.escape(el.id)); return parts.join(' > '); }
      let s = el.tagName.toLowerCase();
      const sib = [...el.parentNode.children].filter(c => c.tagName === el.tagName);
      if (sib.length > 1) s += `:nth-of-type(${sib.indexOf(el) + 1})`;
      parts.unshift(s);
      el = el.parentElement;
    }
    parts.unshift('body');
    return parts.join(' > ');
  }

  function pick() {
    let cur = null;
    const over = e => { if (cur) cur.style.outline = ''; cur = e.target; cur.style.outline = '3px solid #d0406f'; };
    const click = e => {
      e.preventDefault(); e.stopPropagation();
      if (cur) cur.style.outline = '';
      document.removeEventListener('mouseover', over, true);
      document.removeEventListener('click', click, true);
      GM_setValue('sel:' + location.host, cssPath(cur));
      alert('本文エリアを保存しました（' + ko(cur.innerText) + '文字の' + L().name + 'を検出）');
    };
    document.addEventListener('mouseover', over, true);
    document.addEventListener('click', click, true);
  }

  // ---------- API ----------
  // ストリーミングの返事の「ここで終わり」の印（Gemini：finishReason、DeepSeek・Solar：[DONE]、Claude：message_stop、PLaMo：stop:true）
  // iPhone（Safari・Orion）やモバイル回線では、訳が全部届いたのに「通信終わり」の合図が来ず、🌀が回り続けることがある。
  // 印が届いて1.5秒なにも来なければ、こちらから受信を閉じて「終わった」にする（印のあとに届く分も待つ）
  const SSE_END_RE = /"finishReason"\s*:\s*"[A-Z_]+"|^data:\s*\[DONE\]|"type"\s*:\s*"message_stop"|"stop"\s*:\s*true/m;
  const sseEnded = t => !!t && SSE_END_RE.test(String(t).slice(-4000));
  const SSE_END_WAIT = 1500;
  // sse：{ parse, onText } を渡すと、ストリーミングで届いた途中の訳文を onText に流す（料金は同じ）
  function req(url, headers, body, sse) {
    return new Promise((res, rej) => {
      let lastLen = 0, lastAt = 0, handled = false;
      const progress = t => {
        if (!sse || !sse.onText || !t || t.length === lastLen) return;
        const now = Date.now();
        if (now - lastAt < 250) return;
        lastLen = t.length; lastAt = now;
        try { sse.onText(sse.parse(t).text); } catch { /* 途中の表示に失敗しても本体には影響しない */ }
      };
      const finish = (status, txt, headersText) => {
        // ストリーム受信ではステータスが取れないことがあるので、中身から判断する
        if (!status) {
          status = 200;
          try {
            const j = JSON.parse(txt);
            if (j.error) status = j.error.code || (j.error.type === 'rate_limit_error' ? 429 : j.error.type === 'overloaded_error' ? 529 : 400);
          } catch { /* SSEなら正常 */ }
        }
        if (status >= 400) {
          let msg = txt.slice(0, 200);
          try { msg = JSON.parse(txt).error?.message || msg; } catch { /* JSONでない */ }
          const err = new Error(status + ': ' + msg);
          const ra = /retry-after:\s*(\d+)/i.exec(headersText || '');
          err.retryAfter = ra ? +ra[1] : 0; // サーバーが指定した待ち時間（秒）
          return rej(err);
        }
        if (sse) {
          try { return res(sse.parse(txt)); } catch { return rej(new Error('応答を読めません (' + status + ')')); }
        }
        try { res(JSON.parse(txt)); } catch { rej(new Error('応答を読めません (' + status + ')')); }
      };
      // Firefox以外（Chrome・Edge・Safari）では拡張経由だと最後にまとめて届くことがあるので、まずブラウザの通信で直接受け取る
      if (sse && sse.onText && !noDirect && !/Firefox\//.test(navigator.userAgent)) {
        directStream(url, headers, body, progress).then(r => {
          if (r) finish(r.status, r.txt, r.headers); else viaGM();
        }, e => { if (e && e.partialRaw) { try { e.partialText = sse.parse(e.partialRaw).text || ''; } catch { /* 読めなければなし */ } } rej(e); });
        return;
      }
      viaGM();
      function viaGM() {
      // Tampermonkeyは「stream」で受け取ると途中経過が届く。ほかの拡張は onprogress で届く場合だけ途中表示
      const useStream = !!(sse && sse.onText) && typeof GM_info !== 'undefined' && /tampermonkey/i.test(GM_info.scriptHandler || '');
      let gmEndT = 0, gmReq = null;
      const gmWatch = r => {
        if (handled || !sse || !r) return;
        const t = r.responseText;
        clearTimeout(gmEndT);
        if (!sseEnded(t)) return;
        gmEndT = setTimeout(() => {
          if (handled) return;
          handled = true;
          finish(r.status || 0, r.responseText || t || '', r.responseHeaders);
          try { gmReq && gmReq.abort && gmReq.abort(); } catch { /* 閉じられなくても */ }
        }, SSE_END_WAIT);
      };
      gmReq = GM_xmlhttpRequest({
        method: 'POST', url, timeout: 300000,
        headers: Object.assign({ 'content-type': 'application/json' }, headers),
        data: JSON.stringify(body),
        ...(useStream ? { responseType: 'stream' } : {}),
        onloadstart: async r => {
          const stream = r && r.response;
          if (!useStream || !stream || typeof stream.getReader !== 'function') return;
          handled = true;
          const reader = stream.getReader(), dec = new TextDecoder();
          let txt = '', endT = 0, ended = false;
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              txt += typeof value === 'string' ? value : dec.decode(value, { stream: true });
              progress(txt);
              clearTimeout(endT);
              if (sseEnded(txt)) endT = setTimeout(() => { ended = true; try { reader.cancel(); } catch { /* 閉じられなくても */ } }, SSE_END_WAIT);
            }
          } catch (e) {
            if (!ended) {
              clearTimeout(endT);
              const er = new Error('通信エラー（' + (e && e.message) + '）');
              try { er.partialText = sse.parse(txt).text || ''; } catch { /* 読めなければなし */ }
              return rej(er);
            }
          }
          clearTimeout(endT);
          finish(r.status, txt, r.responseHeaders);
        },
        onprogress: r => { if (!handled) { progress(r && r.responseText); gmWatch(r); } },
        onreadystatechange: r => { if (!handled && r.readyState === 3) { progress(r.responseText); gmWatch(r); } },
        onload: r => { clearTimeout(gmEndT); if (!handled) { handled = true; finish(r.status, r.responseText || '', r.responseHeaders); } },
        onerror: r => { clearTimeout(gmEndT); if (!handled) rej(new Error('通信エラー（' + [r && r.status, r && (r.error || r.statusText)].filter(Boolean).join(' ') + '）')); },
        ontimeout: () => { clearTimeout(gmEndT); if (!handled) rej(new Error('タイムアウト')); },
      });
      }
    });
  }

  // ブラウザの通信（fetch）で直接ストリーミング受信。サイトの制限で使えなければ null を返して拡張経由に切り替える
  let noDirect = false;
  async function directStream(url, headers, body, progress) {
    let r, timedOut = false, timer = 0;
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    // 何も届かないまま4分たったら止める（電波の切り替えなどで固まらないように）
    const arm = () => { clearTimeout(timer); if (ac) timer = setTimeout(() => { timedOut = true; ac.abort(); }, 240000); };
    arm();
    try {
      r = await fetch(url, {
        method: 'POST', mode: 'cors', credentials: 'omit', signal: ac ? ac.signal : undefined,
        headers: Object.assign({ 'content-type': 'application/json' }, headers),
        body: JSON.stringify(body),
      });
    } catch { clearTimeout(timer); if (timedOut) throw new Error('タイムアウト'); noDirect = true; return null; } // ページ側の制限（CSPなど）で送れない
    const hs = [...r.headers].map(([k, v]) => k + ': ' + v).join('\n');
    if (!r.body || !r.body.getReader) { try { return { status: r.status, txt: await r.text(), headers: hs }; } finally { clearTimeout(timer); } }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let txt = '', endT = 0, ended = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        arm();
        txt += dec.decode(value, { stream: true });
        progress(txt);
        clearTimeout(endT);
        if (r.ok && sseEnded(txt)) endT = setTimeout(() => { ended = true; clearTimeout(timer); try { reader.cancel(); } catch { /* 閉じられなくても */ } }, SSE_END_WAIT);
      }
    } catch (e) {
      if (!ended) {
        const er = new Error(timedOut ? 'タイムアウト' : '通信エラー（' + (e && e.message) + '）');
        er.partialRaw = r.ok ? txt : ''; // 途中まで届いた訳（料金はもうかかっている）を捨てないように
        throw er;
      }
    }
    finally { clearTimeout(timer); clearTimeout(endT); }
    return { status: r.status, txt, headers: hs };
  }

  // メインのモデル → 混雑時は予備モデルへ
  function modelList(c) {
    const main = c.model.trim() || MODELS[c.provider];
    const fb = (c.fallback.trim() || FALLBACKS[c.provider]).split(/[,\s]+/).filter(Boolean);
    return [...new Set([main, ...fb])];
  }

  // Geminiで今使えるモデル一覧（Lite・画像・音声系は除外）
  function listGeminiModels(key) {
    return new Promise((res, rej) => GM_xmlhttpRequest({
      method: 'GET', url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
      headers: { 'x-goog-api-key': key }, timeout: 30000,
      onload: r => {
        try {
          const j = JSON.parse(r.responseText);
          if (r.status >= 400) return rej(new Error(r.status + ': ' + (j.error?.message || '')));
          res((j.models || [])
            .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
            .map(m => m.name.replace(/^models\//, ''))
            .filter(n => /^gemini-\d/.test(n) && !/lite|image|tts|audio|live|embed|robotics|computer|nano/i.test(n))
            .sort().reverse());
        } catch (e) { rej(e); }
      },
      onerror: () => rej(new Error('通信エラー')), ontimeout: () => rej(new Error('タイムアウト')),
    }));
  }

  // Claude・OpenAI互換（DeepSeekなど）・Solarの、今使えるモデルの一覧を取る（新しいモデルが出ても選べるように）
  function listOtherModels(prov, key, baseUrl) {
    const claude = prov === 'claude';
    const url = claude ? 'https://api.anthropic.com/v1/models?limit=100'
      : (prov === 'solar' ? 'https://api.upstage.ai/v1' : String(baseUrl || DEF.baseUrl).trim().replace(/\/+$/, '')) + '/models';
    const headers = claude ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
      : { Authorization: 'Bearer ' + key };
    return new Promise((res, rej) => GM_xmlhttpRequest({
      method: 'GET', url, headers, timeout: 30000,
      onload: r => {
        try {
          const j = JSON.parse(r.responseText);
          if (r.status >= 400) return rej(new Error(r.status + ''));
          const ids = (j.data || j.models || []).map(m => (typeof m === 'string' ? m : m.id || m.name || '')).filter(Boolean)
            // 翻訳に使えないもの（画像・音声・埋め込みなど）は出さない
            .filter(n => !/embed|tts|whisper|dall-e|image|audio|realtime|moderation|transcribe|speech|rerank|ocr|parse|vision-exp/i.test(n));
          res(claude ? ids : ids.sort().reverse());
        } catch (e) { rej(e); }
      },
      onerror: () => rej(new Error('通信エラー')), ontimeout: () => rej(new Error('タイムアウト')),
    }));
  }

  // 作品メモ用：いちばん新しいHaiku（Anthropicの一覧は新しい順）。1日1回だけ確かめ、取れなければ前回の値か既定
  const haikuOf = ids => ids.find(n => /^claude-haiku-/.test(n) && !/-\d{8}$/.test(n)) || ids.find(n => /^claude-haiku-/.test(n)) || '';
  function rememberHaiku(ids) {
    const h = haikuOf(ids || []);
    if (h) try { GM_setValue('claudeHaiku', { id: h, at: Date.now() }); } catch { /* 覚えられなくても既定で動く */ }
    return h;
  }
  async function newestHaiku(c) {
    let v = null;
    try { v = GM_getValue('claudeHaiku', null); } catch { /* なし */ }
    if (v && v.id && Date.now() - (v.at || 0) < 864e5) return v.id;
    try { const h = rememberHaiku(await listOtherModels('claude', c.key)); if (h) return h; } catch { /* 取れなければ下へ */ }
    return (v && v.id) || SHEET_MODELS.claude;
  }

  // ---------- ストリーミング応答の読み取り ----------
  const sseEvents = t => t.split(/\r?\n/).filter(l => l.startsWith('data:'))
    .map(l => { try { return JSON.parse(l.slice(5).trim()); } catch { return null; } }).filter(Boolean);
  const parseClaude = t => {
    let text = '', stop = '', err = null;
    for (const e of sseEvents(t)) {
      if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') text += e.delta.text;
      else if (e.type === 'message_delta' && e.delta?.stop_reason) stop = e.delta.stop_reason;
      else if (e.type === 'error') err = e.error || { message: 'error' };
    }
    return { text, stop, err };
  };
  const parseGemini = t => {
    let text = '', block = '', finish = '', err = null;
    for (const e of sseEvents(t)) {
      if (e.error) err = e.error;
      if (e.promptFeedback?.blockReason) block = e.promptFeedback.blockReason;
      const cand = e.candidates?.[0];
      for (const p of cand?.content?.parts || []) if (!p.thought) text += p.text || '';
      if (cand?.finishReason) finish = cand.finishReason;
    }
    return { text, block, finish, err };
  };
  const parseOpenAI = t => {
    let text = '';
    for (const e of sseEvents(t)) text += e.choices?.[0]?.delta?.content || '';
    return { text };
  };

  // ---------- PLaMo（自分のスマホ・PCで動かす翻訳専用AI。llama.cpp の llama-server を使う） ----------
  // 翻訳専用なので「番号を付けて返す」などの指示は使えない。1段落ずつ、前の訳・用語集・文脈を付けて訳し、いつもの形にして返す
  const PLAMO_URL = 'http://127.0.0.1:8080';
  let plamoQ = Promise.resolve(); // スマホの負担を減らすため、同時に1つずつ
  const plamoRun = fn => { const p = plamoQ.then(fn, fn); plamoQ = p.catch(() => {}); return p; };
  const plamoLang = l => (l === 'zh' ? 'zh-hans' : l === 'en' ? 'en' : l === 'ja' ? 'ja' : 'ko');
  // 訳を少しずつ受け取る（onPart があれば、届いた分の訳をそのたびに渡す）
  const plamoSSE = t => String(t || '').split('\n').filter(l => l.startsWith('data: ')).map(l => { try { return JSON.parse(l.slice(6)).content || ''; } catch { return ''; } }).join('');
  function plamoPost(url, body, onPart) {
    const stream = !!onPart;
    // Tampermonkeyは「stream」で受け取ると途中経過が届く（ほかの拡張は onprogress で）
    const tmStream = stream && typeof GM_info !== 'undefined' && /tampermonkey/i.test(GM_info.scriptHandler || '');
    let handled = false;
    const part = txt => { if (stream && txt) { try { onPart(plamoSSE(txt)); } catch { /* 途中の表示だけ */ } } };
    return new Promise((res, rej) => GM_xmlhttpRequest({
      method: 'POST', url: url.replace(/\/$/, '') + '/completion', timeout: 300000,
      headers: { 'content-type': 'application/json' }, data: JSON.stringify(Object.assign({}, body, { stream })),
      ...(tmStream ? { responseType: 'stream' } : {}),
      onloadstart: async r => {
        const st = r && r.response;
        if (!tmStream || !st || typeof st.getReader !== 'function') return;
        handled = true;
        const reader = st.getReader(), dec = new TextDecoder();
        let txt = '';
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            txt += typeof value === 'string' ? value : dec.decode(value, { stream: true });
            part(txt);
          }
        } catch (e) { return rej(new Error('PLaMoにつながりません（' + (e && e.message) + '）')); }
        if (r.status >= 400) return rej(new Error(r.status + ': PLaMo ' + txt.slice(0, 120)));
        res(plamoSSE(txt));
      },
      onprogress: r => { if (!handled) part(r && r.responseText); },
      onreadystatechange: r => { if (!handled && r && r.readyState === 3) part(r.responseText); },
      onload: r => {
        if (handled) return;
        if (r.status >= 400) return rej(new Error(r.status + ': PLaMo ' + String(r.responseText || '').slice(0, 120)));
        if (stream) return res(plamoSSE(r.responseText));
        try { res(String(JSON.parse(r.responseText).content || '')); } catch { rej(new Error('PLaMoの返事を読めません')); }
      },
      onerror: () => rej(new Error('PLaMoにつながりません。llama-server を起動してから（スマホならTermux、PCならコマンドの画面で）、もう一度押してください。PCで動かしているときは、設定の「PLaMoのアドレス」も確認してください')),
      ontimeout: () => rej(new Error('PLaMoの返事が5分来ません。スマホが重すぎるかもしれません')),
    }));
  }
  // 用語集と作品メモから「原語=訳語」を拾う（その段落に出てくる語だけ渡す）
  function plamoTerms(c) {
    const out = [];
    const add = line => {
      const m = String(line).match(/^\s*([^=＝｜|\n]{1,40}?)\s*[=＝]\s*([^｜|\n]{1,40})/);
      if (m && m[1].trim() && m[2].trim()) out.push([m[1].trim(), m[2].trim()]);
    };
    String(getWorkGloss() + '\n' + (c.glossary || '')).split('\n').forEach(add);
    try { sheetPlain(getSheet()).split('\n').forEach(add); } catch { /* メモなし */ }
    return out;
  }
  const PT = k => '<|plamo:' + k + '|>';
  // 前の頼み方の続きになるように組み立てる（同じ書き出しなら、PLaMoが前に読んだ分を覚えていて読み直さないので速い）
  // 先頭：翻訳の指定・文脈・用語集（この回で同じ）→ これまでの原文と訳 → 今回の原文
  function plamoPrompt(src, hist, head, sl, tl) {
    const outTag = PT('tag') + 'output' + PT('key') + 'lang' + PT('val') + tl + (tl === 'ja' ? PT('key') + 'form' + PT('val') + 'plain' : '') + PT('msg');
    let p = head;
    for (const [s, t] of hist) p += PT('tag') + 'input' + PT('key') + 'lang' + PT('val') + sl + PT('msg') + s + '\n' + outTag + t + '\n';
    return p + PT('tag') + 'input' + PT('key') + 'lang' + PT('val') + sl + PT('msg') + src + '\n' + outTag;
  }
  async function llmPlamo(c, msg, ref, onText) {
    const url = (c.plamoUrl || '').trim() || PLAMO_URL;
    const body = String(msg).split('【今回訳す部分】\n').pop();
    // 番号付き（[[1]] 文）なら番号ごと、番号なしなら空行で区切られた段落ごと
    const numbered = /\[\[\d+\]\]/.test(body);
    const items = numbered
      ? [...body.matchAll(/\[\[(\d+)\]\]\s*([\s\S]*?)(?=\s*\[\[\d+\]\]|$)/g)].map(m => [m[1], m[2].split(/\n\s*\n/)[0].trim()])
      : body.split(/\n\s*\n/).map(t => [null, t.trim()]).filter(([, t]) => t);
    const sl = plamoLang(curLang()), tl = plamoLang(OUT_LANG);
    const terms = plamoTerms(c);
    let context = pageTitle() ? '作品：' + pageTitle().slice(0, 80) : '';
    if (ref) context += (context ? '\n' : '') + '直前の訳：' + String(ref).slice(-400);
    // 速くするため、短い段落は何個かまとめて（改行でつないで）送り、返ってきた訳を改行で分ける。数が合わなければ1段落ずつ送り直す
    const units = items.map(([n, raw]) => ({ n, src: stripTags(raw).trim(), t: null }));
    const hist = [];
    const show = () => { const out = []; for (const u of units) { if (u.t == null) break; out.push(u.n ? `[[${u.n}]] ${u.t}` : u.t); } return out.join('\n\n'); };
    // 先頭部分：この回の原文に出てくる用語だけ（毎回同じ書き出しにして、読み直しを減らす）
    const allSrc = units.map(u => u.src).join('\n');
    const use = terms.filter(([a]) => allSrc.includes(a)).slice(0, 40);
    let head = PT('tag') + 'dataset' + PT('msg') + 'translation\n';
    if (context) head += PT('tag') + 'context' + PT('msg') + context.replace(/<\|plamo:[a-z]+\|>/g, '') + '\n';
    if (use.length) head += PT('tag') + 'glossary' + use.map(([a, b]) => PT('index') + a + PT('item') + b).join('') + '\n';
    // これまでの原文と訳は、長くなりすぎたら古い方から半分捨てる（そのときだけ読み直しになる）
    const histLen = () => hist.reduce((n, [s, t]) => n + s.length + t.length, 0);
    const one = async (src, maxHist, onPart) => {
      if (histLen() > 3500) hist.splice(0, Math.ceil(hist.length / 2));
      const prompt = plamoPrompt(src, hist, head, sl, tl);
      const r = await plamoRun(() => plamoPost(url, {
        prompt, n_predict: Math.min(3072, src.length * 3 + 64), temperature: 0.1, cache_prompt: true,
        stop: [PT('tag'), PT('bos')],
      }, onPart));
      return r.replace(/<\|plamo:[a-z]+\|>/g, '').trim();
    };
    // 1段落ずつ送って、訳し終わったらすぐ画面に出す（前の分は読み直さないので、まとめなくても遅くならない）
    let maxG = 1, sawPart = false;
    const groups = { list: [], at: 0 };
    const nextGroup = () => {
      const g = []; let len = 0;
      while (groups.at < units.length) {
        const u = units[groups.at];
        if (!/\p{L}/u.test(u.src)) { u.t = u.src; groups.at++; continue; } // 「◇」など文字のない段落は送らない
        const alone = /\n/.test(u.src) || u.src.length > 500;
        if (g.length && (alone || g.length >= maxG || len + u.src.length > 700)) break;
        g.push(u); len += u.src.length; groups.at++;
        if (alone) break;
      }
      return g.length ? g : null;
    };
    const tick = () => { if (onText) { try { const s = show(); const k = units.findIndex(u => u.t == null); onText(s + (numbered && k >= 0 ? `\n\n[[${units[k].n}]]` : '')); } catch { /* 途中の表示だけ */ } } };
    for (let grp; (grp = nextGroup());) {
      if (grp.length > 1) {
        const joined = grp.map(u => u.src).join('\n');
        // 1行訳し終わるごとに、すぐ画面に出す（最後の行は書いている途中なので出さない）
        const onPart = part => {
          const ls = String(part).split('\n'); ls.pop();
          const done = ls.map(s => s.trim()).filter(Boolean);
          let ch = false;
          // 次の行が始まっていて、長さが原文とかけ離れていない行だけ（行がくっついた・分かれたときに、ずれた訳を出さないように）
          if (done.length > grp.length) return;
          grp.forEach((u, i) => {
            if (i >= done.length || u.t != null) return;
            const r = done[i].length / Math.max(1, u.src.length);
            if (r < 0.3 || r > 3) return;
            u.t = done[i]; u.tmp = true; ch = true;
          });
          if (ch) { sawPart = true; tick(); }
        };
        const lines = (await one(joined, 2, onPart)).split(/\n+/).map(s => s.trim()).filter(Boolean);
        maxG = 1;
        if (lines.length === grp.length) {
          grp.forEach((u, i) => { u.t = lines[i]; u.tmp = false; });
          hist.push([joined, lines.join('\n')]);
          tick();
          continue;
        }
        grp.forEach(u => { if (u.tmp) { u.t = null; u.tmp = false; } }); // 数が合わなかったので、先に出した分も1段落ずつやり直す
      }
      // 1段落ずつ（まとめて送ったら数が合わなかったときも）
      for (const u of grp) {
        u.t = (await one(u.src, 4)) || u.src;
        hist.push([u.src, u.t]);
        tick();
      }
    }
    return show();
  }

  const THINK_LEVELS = ['low', 'medium', 'high', 'xhigh'];
  // 「モデル|考える量」→ 実際に使えた考える量（空＝指定なし）。ページを開き直しても覚えておく
  // Gemini 4 以降：キャッシュ書き込みは入力の1.25倍（2027/1/12〜）。同じ前置きを5分以内に使い回さない送り方では書き込みを止める
  // （「cacheControl を知らない」と言われたモデルは覚えておき、次から付けない）
  const cacheCtlBad = new Set((() => { try { return GM_getValue('cacheCtlBad', []) || []; } catch { return []; } })());
  const thinkFix = new Map(Object.entries((() => { try { return GM_getValue('thinkFix', {}) || {}; } catch { return {}; } })()));
  async function llm(c, system, user, modelOverride, onText) {
    const model = modelOverride || c.model.trim() || MODELS[c.provider];
    const ctx = user && typeof user === 'object' ? user.ctx : '';
    const msg = user && typeof user === 'object' ? user.msg : user;
    if (c.provider === 'plamo') return llmPlamo(c, msg, user && typeof user === 'object' ? user.ref : '', onText);
    const flat = ctx + msg; // 共通部分を先頭に置く（Geminiの自動キャッシュが効きやすい）
    if (c.provider === 'gemini') {
      // 翻訳に「考える時間」は不要なので思考をオフ／最小にして高速化
      const gc = { temperature: styleOf(c).temp ?? 0.8, maxOutputTokens: 32768 };
      const want = THINK_LEVELS.includes(c.think) ? c.think : '';
      if (want && !/gemini-[12]\./.test(model)) gc.thinkingConfig = { thinkingLevel: want }; // 設定で選んだ考える量（2系以前は対象外）
      else if (/gemini-2\.5-flash(?!-lite)/.test(model)) gc.thinkingConfig = { thinkingBudget: 0 };
      // 4系以降：最小（minimal）が無いので低（low）
      else if (/gemini-([4-9]|\d\d)/.test(model)) gc.thinkingConfig = { thinkingLevel: 'low' };
      // 3系：Flashは最小（minimal）、Proは最小がlow
      else if (/gemini-3/.test(model)) gc.thinkingConfig = { thinkingLevel: /pro/.test(model) ? 'low' : 'minimal' };
      // 前に「その考える量は使えない」と言われたモデルは、最初から使える量で送る（毎回エラーからやり直さない）
      const tk = model + '|' + (gc.thinkingConfig?.thinkingLevel || '');
      if (thinkFix.has(tk)) { const v = thinkFix.get(tk); if (v) gc.thinkingConfig = { thinkingLevel: v }; else delete gc.thinkingConfig; }
      // 小説の翻訳なので、成人向け表現のブロックを外せるようにする（未成年に関わる内容などはGoogle側で常にブロック）
      const safetySettings = c.adult ? ['HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_HATE_SPEECH',
        'HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_DANGEROUS_CONTENT'].map(category => ({ category, threshold: 'BLOCK_NONE' })) : undefined;
      const key = c.key;
      let noCache = /gemini-([4-9]|\d\d)/.test(model) && !(user && typeof user === 'object' && user.keepCache) && !cacheCtlBad.has(model);
      const call = () => req(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
        { 'x-goog-api-key': key }, {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: flat }] }],
          generationConfig: gc,
          safetySettings,
          ...(noCache ? { cacheControl: { mode: 'OFF' } } : {}),
        }, { parse: parseGemini, onText });
      let j;
      try { j = await call(); }
      catch (e) {
        // 通信が途中で切れた（アプリを切り替えた・電波など）：届いた所までの訳を使い、残りだけ訳し直す（全部を送り直すと二重に料金がかかる）
        if (e && e.partialText && e.partialText.trim().length > 200) { const er = new Error('CUT: ' + e.message); er.partial = e.partialText; throw er; }
        if (noCache && /^400/.test(e.message) && /cache_?control/i.test(e.message)) {
          noCache = false; cacheCtlBad.add(model);
          try { GM_setValue('cacheCtlBad', [...cacheCtlBad]); } catch { /* 覚えられなくても動く */ }
          try { j = await call(); } catch (e2) { e = e2; }
          if (j) e = null;
        }
        if (e && (!(/^400/.test(e.message) && /think/i.test(e.message)) || !gc.thinkingConfig)) throw e;
        if (e) {
        // 使えない考える量なら、近い量で再送（次からは最初からその量で送る）：minimal→low、xhigh→high、それ以外は指定なし
        if (gc.thinkingConfig.thinkingLevel === 'minimal') gc.thinkingConfig = { thinkingLevel: 'low' };
        else if (gc.thinkingConfig.thinkingLevel === 'xhigh') gc.thinkingConfig = { thinkingLevel: 'high' };
        else delete gc.thinkingConfig;
        thinkFix.set(tk, gc.thinkingConfig?.thinkingLevel || '');
        try { GM_setValue('thinkFix', Object.fromEntries(thinkFix)); } catch { /* 覚えられなくても動く */ }
        j = await call();
        }
      }
      if (j.err) throw new Error((j.err.code || 500) + ': ' + (j.err.message || 'error'));
      if (j.block) throw new Error('BLOCKED: ' + j.block);
      // 途中で安全フィルターに止められたとき：もう一度だけ試す（通ることがある）。だめなら、そこまでの訳を付けて「止められた」として返す
      const cut = x => !!x.finish && !/^(STOP|MAX_TOKENS|FINISH_REASON_UNSPECIFIED)$/.test(x.finish);
      if (j.text.trim() && cut(j)) {
        let j2 = null;
        try { j2 = await call(); } catch { /* 1回目の結果を使う */ }
        if (j2 && !j2.err && !j2.block && !cut(j2) && j2.text.trim()) return j2.text;
        const best = j2 && !j2.err && j2.text.length > j.text.length ? j2 : j;
        const e = new Error('BLOCKED: ' + j.finish); e.partial = best.text; throw e;
      }
      if (!j.text.trim() && j.finish && j.finish !== 'STOP') throw new Error('BLOCKED: ' + j.finish);
      if (!OUT_X && curLang() === 'ko') {
        const fixCall = (s, u) => req(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`,
          { 'x-goog-api-key': key }, {
            systemInstruction: { parts: [{ text: s }] },
            contents: [{ role: 'user', parts: [{ text: u }] }],
            generationConfig: { ...gc, temperature: 0.2 },
            safetySettings,
          }, { parse: parseGemini });
        return politeRepair(msg, j.text, fixCall);
      }
      return j.text;
    }
    if (c.provider === 'claude') {
      // 考える量：既定（空）は「考えない」＝すぐ訳が届き、考えた分の料金もかからない。
      // 低〜特高を選ぶと、考えてから訳す（effort）。使えないモデルは、使える送り方を覚えて次からそれで送る
      const want = THINK_LEVELS.includes(c.think) ? c.think : '';
      const tk = 'claude:' + model + '|' + want;
      let mode = thinkFix.has(tk) ? thinkFix.get(tk) : (want || 'off');
      const thinkBody = m => (m === 'off' ? { thinking: { type: 'disabled' } }
        : m ? { thinking: { type: 'adaptive' }, output_config: { effort: m } } : {});
      const send = m => req('https://api.anthropic.com/v1/messages', {
        'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
      }, {
        model, max_tokens: 32000, stream: true, ...thinkBody(m),
        // 話全体の原文などの共通部分をキャッシュ：2回目以降の塊は入力が約1/10の料金になり、回数制限にも当たりにくくなる
        system: [{ type: 'text', text: system },
          ...(ctx ? [{ type: 'text', text: ctx, cache_control: { type: 'ephemeral' } }] : [])],
        messages: [{ role: 'user', content: msg }],
      }, { parse: parseClaude, onText });
      let j;
      for (;;) {
        try { j = await send(mode); break; } catch (e) {
          // 「その考え方は使えない」と言われたら、1段ずつ弱めて送り直す（特高→高、オフ→低、それでもだめなら指定なし）
          if (!(e && /^400/.test(e.message) && /think|effort|output_config/i.test(e.message)) || mode === '') throw e;
          mode = mode === 'xhigh' ? 'high' : mode === 'off' ? 'low' : '';
          thinkFix.set(tk, mode);
          try { GM_setValue('thinkFix', Object.fromEntries(thinkFix)); } catch { /* 覚えられなくても動く */ }
        }
      }
      if (j.err) {
        // 途中で混雑・回数制限になった場合も、待って再試行できるようにする
        const code = j.err.type === 'overloaded_error' ? 529 : j.err.type === 'rate_limit_error' ? 429 : 500;
        throw new Error(code + ': ' + (j.err.message || j.err.type));
      }
      // 断られたか：止められた（refusal）か、訳す依頼なのに番号の付いた訳がなく、断りの文だけが返ってきた
      const refusedText = !j.text.includes('[[') && /\[\[\d+\]\]/.test(msg) && j.text.length < 1500
        && /I (?:can(?:'|’)?t|cannot|am not able|'m not able|won(?:'|’)t)|unable to|申し訳|できません|控えさせて|お手伝いでき/i.test(j.text);
      if (j.stop === 'refusal' || refusedText) {
        // 著作権（そのまま書き写す・全文の訳）を理由に断られたときは、ほかのAIで回避しない（いつも通り止まる）
        const copyright = /copyright|著作権|reproduc|verbatim|line-by-line|word-for-word|著作物|転載/i.test(j.text);
        const gk = (c.keys && c.keys.gemini) || '';
        if (!copyright && gk) {
          // 成人向けの場面などで断られた：その部分だけGeminiで訳す（Geminiの設定・モデルを使う）
          const g = Object.assign({}, c, { provider: 'gemini', key: gk, model: (c.models && c.models.gemini) || '', fallback: (c.fallbacks && c.fallbacks.gemini) || '' });
          try { ui.toast(trUI('Claudeに断られた部分をGeminiで訳しています'), 4000); } catch { /* 表示できなくても訳は続ける */ }
          return llm(g, system, user, '', onText);
        }
        throw new Error('BLOCKED: refusal' + (copyright ? ' (copyright)' : ''));
      }
      return j.text;
    }
    // Solar（韓国Upstage）：OpenAI互換。原文を書き写したり同じ文を繰り返したりしやすいので、指示を足す
    const solar = c.provider === 'solar';
    const base = solar ? 'https://api.upstage.ai/v1' : c.baseUrl;
    const sys2 = solar ? system + '\n\n【重要】原文をそのまま書き写さないこと。各段落は一度だけ訳し、同じ文を繰り返さないこと。訳文に原文の言葉や英語を混ぜないこと（原文で最初から英語で書かれている部分は英語のまま）。' + SOLAR_NOTE : system;
    const j = await req(base.replace(/\/$/, '') + '/chat/completions', { authorization: 'Bearer ' + c.key }, {
      model, max_tokens: 8192, temperature: styleOf(c).temp ?? 1.0, stream: true,
      messages: [{ role: 'system', content: sys2 }, { role: 'user', content: flat }],
    }, { parse: parseOpenAI, onText });
    if (solar) return solarRepair(c, base, model, msg, j.text);
    return j.text;
  }

  // Solar向けの追加の指示（Solarは英語の指示のほうが守りやすい）
  const SOLAR_NOTE = '\n\nIMPORTANT: Output Japanese only. Do not copy the source text. Translate each paragraph exactly once and never repeat sentences. '
    + 'Never leave Korean (Hangul) words untranslated, and never switch to English words — except words that are already written in English (Latin letters) in the source, which must stay exactly as they are. '
    + 'Common mistakes to avoid: 하필 = よりによって (not なぜなぜ), 자리를 비우다 = 席を外す/留守にする, 코빼기도 안 보이다 = 影も形も見えない, 곁 = そば, 뻔하다 = 分かりきっている, 대련 = 手合わせ, 주술사 = 呪術師.';
  // Solarの仕上げ：訳に韓国語や（原文にない）英語が混ざった段落だけを、もう一度Solarに直してもらう（直す段落だけ送るので安い）
  async function solarRepair(c, base, model, msg, text) {
    try {
      const body = String(msg).split('【今回訳す部分】\n').pop();
      if (!/\[\[\d+\]\]/.test(body) || !text) return text;
      const src = new Map([...body.matchAll(/\[\[(\d+)\]\]\s*([\s\S]*?)(?=\s*\[\[\d+\]\]|$)/g)].map(m => [+m[1], m[2].split(/\n\s*\n/)[0].trim()]));
      const tr = parseNum(text);
      const hangul = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/;
      const strayEn = (s, o) => (s.match(/[A-Za-z][A-Za-z'-]{2,}/g) || []).some(w => !o.toLowerCase().includes(w.toLowerCase()));
      const bad = [...tr].filter(([n, s]) => src.has(n) && (hangul.test(stripTags(s)) || strayEn(stripTags(s), stripTags(src.get(n))))).slice(0, 40);
      if (!bad.length) return text;
      const sys = '韓国語の小説を日本語に訳した文の、仕上げの直しをします。各段落の「訳」に混ざっている韓国語（ハングル）や英語の単語だけを、「原文」の意味に合う自然な日本語に直してください。'
        + 'ほかの部分は変えないこと。原文で最初から英語で書かれている言葉は英語のまま残すこと。返すのは直した訳だけで、「[[番号]] 直した訳」の形で、受け取った番号すべてについて返すこと。'
        + '\nFix only the stray Korean/English words in each translation; keep everything else unchanged. Keep words that are already in English in the source.';
      const user = bad.map(([n, s]) => `[[${n}]]\n原文：${src.get(n)}\n訳：${s}`).join('\n\n');
      const j = await req(base.replace(/\/$/, '') + '/chat/completions', { authorization: 'Bearer ' + c.key }, {
        model, max_tokens: 8192, temperature: 0.2, stream: true,
        messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
      }, { parse: parseOpenAI });
      const fix = parseNum(j.text || '');
      let changed = false;
      for (const [n] of bad) {
        const v = fix.get(n);
        if (v && !hangul.test(stripTags(v)) && stripTags(v).length >= stripTags(src.get(n)).length * 0.3) { tr.set(n, v); changed = true; } // 短すぎる返事（訳が抜けた）は使わない
      }
      if (!changed) return text;
      return [...tr].map(([n, s]) => `[[${n}]] ${s}`).join('\n\n');
    } catch { return text; } // 直しに失敗しても、最初の訳はそのまま使う
  }

  // ---------- 해요体（요で終わるセリフ）がタメ口に訳されたときの直し（Gemini用・1回だけ） ----------
  const HANGUL_RE = /[\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F]/;
  // 段落の中の最後のセリフ（かっこの中身）
  const lastQuote = (s, re) => { const m = [...String(s).matchAll(re)]; return m.length ? m[m.length - 1][1].trim() : ''; };
  const SRC_Q = /[“"「『]([^“”"「」『』]+)[”"」』]/g;
  const TR_Q = /[「『“"]([^「」『』“”"]+)[」』”"]/g;
  // 原文のセリフが요・죠で終わる丁寧語か（短い返事の 아니요・네요 や、필요 のような名詞は除く）
  function srcYo(s) {
    const q = lastQuote(stripTags(s), SRC_Q);
    if ((q.match(/[\uAC00-\uD7A3]/g) || []).length < 6) return false;
    // 「앉아 봐요, 우리.」のような倒置（最後に短い言葉が付く）は、その言葉を外して見る
    const e = q.replace(/[\s.,!?…~～·・'"’”)\]-]+$/, '').replace(/,\s*[\uAC00-\uD7A3\s]{1,6}$/, '').replace(/[\s.,!?…~～·・'"’”)\]-]+$/, '');
    if (/(필요|불필요|중요|주요|수요|강요|소요|요요)$/.test(e)) return false;
    return /(요|죠)$/.test(e);
  }
  // 訳のセリフが丁寧語で終わっているか
  const POLITE_END = /(です|ます|ません|でした|ました|でしょう|ましょう|ください|下さい|ございます|ございません)(か|かね|よ|ね|よね|わ|わね|けど|けれど|が|から|ので|し|って)?$/;
  function trPolite(s) {
    const q = lastQuote(stripTags(s), TR_Q);
    if (!q) return null; // セリフが見つからない
    const e = q.replace(/[\s。、.,!?！？…‥ー〜～―—)）]+$/, '').replace(/[、,]\s*[^、,。！？!?]{1,6}$/, '').replace(/[\s。、.,!?！？…‥ー〜～―—)）]+$/, '');
    return POLITE_END.test(e);
  }
  async function politeRepair(msg, text, fixCall) {
    try {
      const body = String(msg).split('【今回訳す部分】\n').pop();
      if (!text) return text;
      const numbered = /\[\[\d+\]\]/.test(body);
      let src, tr;
      if (numbered) {
        src = new Map([...body.matchAll(/\[\[(\d+)\]\]\s*([\s\S]*?)(?=\s*\[\[\d+\]\]|$)/g)].map(m => [+m[1], m[2].split(/\n\s*\n/)[0].trim()]));
        tr = parseNum(text);
      } else {
        // 番号なし（別画面で読む）：段落の数が同じときだけ、順番で原文と訳を組にする
        const sp = body.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
        const tp = String(text).split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
        if (!sp.length || sp.length !== tp.length) return text;
        src = new Map(sp.map((x, i) => [i + 1, x]));
        tr = new Map(tp.map((x, i) => [i + 1, x]));
      }
      const bad = [...tr].filter(([n, s]) => src.has(n) && srcYo(src.get(n)) && trPolite(s) === false).slice(0, 30);
      if (!bad.length) return text;
      const sys = '韓国語の小説を日本語に訳した文の、仕上げの直しをします。各段落のセリフは、原文では요・죠で終わる丁寧語（해요体）なのに、訳ではタメ口になっています。'
        + '意味と口調の雰囲気は変えずに、セリフの文末だけを柔らかめの丁寧語（です・ます。〜ですよ、〜ますね など）に直してください。地の文やほかの部分は変えないこと。'
        + '返すのは直した訳だけで、「[[番号]] 直した訳」の形で、受け取った番号すべてについて返すこと。';
      const user = bad.map(([n, s]) => `[[${n}]]\n原文：${src.get(n)}\n訳：${s}`).join('\n\n');
      const j = await fixCall(sys, user);
      if (!j || j.err || j.block) return text;
      const fix = parseNum(j.text || '');
      let changed = false;
      for (const [n, s] of bad) {
        const v = fix.get(n);
        if (!v || HANGUL_RE.test(stripTags(v))) continue;
        const a = stripTags(s).length, b = stripTags(v).length;
        if (b < a * 0.5 || b > a * 2) continue; // 長さが大きく変わった直しは使わない
        if (trPolite(v) !== true) continue; // 丁寧語になっていなければ使わない
        tr.set(n, v); changed = true;
      }
      if (!changed) return text;
      return numbered ? [...tr].map(([n, s]) => `[[${n}]] ${s}`).join('\n\n') : [...tr.values()].join('\n\n');
    } catch { return text; } // 直しに失敗しても、最初の訳はそのまま使う
  }

  // 混雑(503)・回数制限(429)は、まず予備モデルに即切り替え。全部だめなときだけ待って再試行
  // 待ち中の表示：429は回数制限、それ以外は混雑
  const waitMsg = (ms, n, code, count) => {
    const sec = Math.round(ms / 1000);
    if (code === 429) return `回数制限中… ${sec}秒後に再試行（${n}回目）。頻繁に出るなら「同時に送る数」を減らしてください`;
    return `${count > 1 ? '全モデル' : ''}混雑中… ${sec}秒後に再試行（${n}回目）`;
  };
  const badModels = new Set(); // 存在しなかったモデルは以後使わない
  async function withRetry(fn, models, onWait) {
    let list = models.filter(m => !badModels.has(m)), lastErr = new Error('使えるモデルがありません。設定のモデル名を確認してください');
    let lastCode = 0, retryAfter = 0;
    for (let round = 0; ; round++) {
      for (const m of [...list]) {
        try { return await fn(m); }
        catch (e) {
          if (e && e.partial) throw e; // 途中まで訳せている：同じものを送り直さず、届いた分を使う
          lastErr = e;
          const code = +((e.message.match(/^(\d{3})/) || [])[1] || 0);
          if (code === 404) { badModels.add(m); list = list.filter(x => x !== m); continue; }
          // 1日の無料枠切れは待っても戻らないので、そのモデルは今日は使わない
          if (code === 429 && /per ?day|PerDay|daily/i.test(e.message)) {
            badModels.add(m); list = list.filter(x => x !== m);
            lastErr = new Error(`今日の無料枠を使い切りました（${m}）。明日また使えます`);
            continue;
          }
          // 529はClaudeの混雑
          const temporary = [429, 500, 502, 503, 504, 529].includes(code) || /通信エラー|タイムアウト/.test(e.message);
          if (temporary) { lastCode = code; retryAfter = Math.max(retryAfter, e.retryAfter || 0); }
          if (!temporary) throw e;
        }
      }
      if (!list.length || round >= 4) throw lastErr;
      const wait = Math.min(90000, Math.max(5000 * 2 ** round, retryAfter * 1000 + 500));
      onWait(wait, round + 1, lastCode, list.length);
      retryAfter = 0;
      await new Promise(r => setTimeout(r, wait));
    }
  }

  // ---------- 分割・並列 ----------
  // 最初の塊は小さくしてすぐ表示、残りは並列で処理
  // quick=true：冒頭だけ先に小さく送ってすぐ表示。false：最初から上限まで詰める（1話1回で済むことが多く安い）
  function makeChunks(lens, limit, quick = true) {
    const first = quick ? Math.min(1200, limit) : limit, chunks = [];
    let buf = [], len = 0;
    lens.forEach((l, i) => {
      const lim = chunks.length ? limit : first;
      if (buf.length && len + l > lim) { chunks.push(buf); buf = []; len = 0; }
      buf.push(i); len += l + 8;
    });
    if (buf.length) chunks.push(buf);
    return chunks;
  }

  async function pool(n, count, worker) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(n, count) }, async () => {
      while (next < count) await worker(next++);
    }));
  }

  // ---------- 作品メモ（人物・用語・口調を話をまたいで共有） ----------
  // タイトルの数字（話数）を伏せたものを作品のキーにする
  // ---------- 作品ごとの記録（人物・用語メモと「前の話の最後」）----------
  // 作品の見分け方：カカオはアドレスの作品番号、それ以外はタイトルから話数やサイト名を除いたもの
  const workName = () => (!mark().kztlWork && isQidian() && /《(.+?)》/.test(document.title)) ? document.title.match(/《(.+?)》/)[1].trim() : workNameRaw();
  const workNameRaw = () => (mark().kztlWork ? mark().kztlTitle || mark().kztlWork : document.title)
    .replace(/\s*[|｜\-–:]\s*(카카오페이지|카카오 페이지|리디북스|리디|RIDI|RIDIBOOKS|네이버 ?시리즈|NAVER|문피아|MUNPIA|노벨피아|NOVELPIA|조아라|JOARA|포스타입|POSTYPE|블라이스|BLICE|원스토리|ONESTORE|밀리의 ?서재|북큐브|미스터블루|봄툰|레진|교보문고|예스24|알라딘)[^|｜]*$/i, '')
    .replace(/\d+\s*(화|話|권|편|회|부)?/g, '#').replace(/\s+/g, ' ').trim();
  function workKey() {
    if (mark().kztlWork) return 'ikasumi:' + mark().kztlWork;
    const m = location.pathname.match(/\/content\/(\d+)/);
    if (/kakao/.test(location.host) && m) return 'kakao:' + m[1];
    // 起点：本の番号（章ごとに別の作品にならないように）
    const q = isQidian() && location.pathname.match(/\/(?:chapter|book|info)\/(\d+)/);
    if (q) return 'qidian:' + q[1];
    return location.host + ':' + workName();
  }
  const oldSheetKey = () => 'sheet:' + location.host + ':' + document.title.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  const sheetKey = () => 'sheet:' + workKey();
  // この作品だけの用語集（作品メモと同じ作品の決め方。自動では書き換えない・消えない）
  const glossKey = () => 'gloss:' + workKey();
  const getWorkGloss = () => { try { return String(GM_getValue(glossKey(), '') || ''); } catch { return ''; } };
  // 送る用語集：この作品の用語集＋全作品共通の用語集のうち、訳す文に出てくる語だけ（同じ語は作品の方を使う）
  function glossFor(c, text) {
    const t = String(text || '');
    const seen = new Set(), out = [];
    for (const line of (getWorkGloss() + '\n' + String(c.glossary || '')).split('\n')) {
      const ln = line.trim();
      if (!ln) continue;
      const m = ln.match(/^([^=＝]+?)\s*[=＝]/);
      if (!m) continue; // 「原語=訳語」の形でない行は送らない
      const term = m[1].trim();
      if (!term || seen.has(term)) continue;
      if (!t.includes(term)) continue;
      seen.add(term); out.push(ln);
    }
    return out.join('\n');
  }
  // 用語集の行を「原語→訳語」の組にする
  const glossPairs = gl => String(gl || '').split('\n').map(l => l.trim().match(/^([^=＝]+?)\s*[=＝]\s*(.+)$/)).filter(Boolean).map(m => [m[1].trim(), m[2].trim()]);
  // メモの行の訳語（1つめの欄）が用語集と違えば、用語集の訳語に直す（AIが守らなくても必ずそろう）
  function glossFix(gl, memo) {
    const map = new Map(glossPairs(gl).map(([k, v]) => [k.replace(/\s+/g, ''), v]));
    if (!map.size) return memo;
    return String(memo || '').split('\n').map(line => {
      const mk = sheetMark(line), body = sheetStrip(line);
      const m = body.match(/^([^=＝]+?)\s*([=＝])\s*([^｜]*)(.*)$/);
      if (!m) return line;
      const v = map.get(m[1].replace(/\s+/g, ''));
      if (!v || m[3].trim() === v) return line;
      return mk + m[1] + m[2] + v + m[4];
    }).join('\n');
  }
  // 訳した段落に、用語集の訳語が入っているか（原文にその語があるのに訳語がない→直したい段落）。
  // 2文字以下の語は別の言葉の一部と間違えやすいので見ない。「キム・ドクジャ」は「ドクジャ」だけでもよい
  let glossOffCache = { key: null, pairs: [] };
  function glossOff(t, src) {
    if (t == null || !src) return '';
    let raw = '';
    try { raw = getWorkGloss() + '\n' + String(cfg().glossary || ''); } catch { return ''; }
    if (glossOffCache.key !== raw) {
      const seen = new Set();
      // 用語に空白がある所だけ、原文の空白のあるなしを問わない（「혹부리 왕」は「혹부리왕」にも当たる）。
      // 空白を全部消して比べると「이 설화의」が「이설화」（人名）に当たってしまうので、用語に無い空白は飛ばさない
      const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      glossOffCache = { key: raw, pairs: glossPairs(raw).filter(([k]) => { const n = k.replace(/\s+/g, ''); if (seen.has(n) || n.length < 3) return false; seen.add(n); return true; })
        .map(([k, v]) => [new RegExp(k.trim().split(/\s+/).map(esc).join('\\s*')), v, k]) };
    }
    const s = String(src).replace(/<[^>]+>/g, ''), tt = String(t).replace(/<[^>]+>/g, '');
    for (const [re, v, k] of glossOffCache.pairs) {
      if (!re.test(s)) continue;
      const last = v.split(/[・･]/).pop();
      if (tt.includes(v) || (last.length >= 2 && last !== v && tt.includes(last))) continue;
      return k;
    }
    return '';
  }
  // 伏せ字（□など）の割合。原文で字が消えていく演出なのに、訳で□がほとんどない（＝消えた字をAIが補った）段落を見つける
  const BOX_RE = /[□■▢▯◻◼⬜]/g;
  const boxRate = t => { const x = String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ''); return x ? (x.match(BOX_RE) || []).length / x.length : 0; };
  const boxOff = (t, src) => t != null && !!src && boxRate(src) >= 0.15 && boxRate(t) < boxRate(src) * 0.4;
  // メモが上限を超えたら、行の途中ではなく行の区切りで切る（1行まるごと残すか消すか）
  const cutLines = (t, max) => { if (t.length <= max) return t; let o = ''; for (const ln of t.split('\n')) { if ((o ? o.length + 1 : 0) + ln.length > max) break; o += (o ? '\n' : '') + ln; } return o || t.slice(0, max); };
  // ---------- メモの固定の印 ----------
  // 行の頭に 🔒：名前（訳語）・性別・一人称（1〜3つめの欄）を固定（話し方の説明は自動で更新される）
  // 行の頭に 📌：その行をまるごと固定。どちらの印の行も、自動の更新や長さの上限で消えない。
  // Geminiに頼むだけでなく、更新のあとにスクリプトが前のメモと見比べて必ず元に戻す
  const SHEET_MARK = /^\s*(📌|🔒)\s*/u;
  const sheetMark = l => (String(l).match(SHEET_MARK) || [])[1] || '';
  const sheetStrip = l => String(l).replace(SHEET_MARK, '');
  const sheetKeyOf = l => sheetStrip(l).split(/[｜|]/)[0].split(/[=＝]/)[0].replace(/\s+/g, ''); // 「김 독자」と「김독자」は同じ人
  const sheetPlain = t => String(t || '').split('\n').map(sheetStrip).join('\n'); // 訳すときに送る形（印は外す）
  // 長さの上限：印の行は数えず、必ず残す。印のない行だけ、上から入るだけ残す
  function cutMemo(t, max) {
    let used = 0;
    const out = [];
    for (const ln of String(t || '').split('\n')) {
      if (sheetMark(ln)) { out.push(ln); continue; }
      if (used + ln.length + 1 > max) continue;
      used += ln.length + 1; out.push(ln);
    }
    return out.join('\n').trim();
  }
  // 自動の更新のあと、印の行を前のメモどおりに戻す（📌は行まるごと、🔒は1〜3つめの欄）。消された印の行は戻す。同じ人の行は1つにまとめる
  function keepLocks(old, next) {
    const pin = new Map(), lock = new Map();
    for (const ln of String(old || '').split('\n')) {
      const m = sheetMark(ln), k = sheetKeyOf(ln);
      if (!m || !k) continue;
      if (m === '📌') pin.set(k, ln.trim()); else lock.set(k, sheetStrip(ln).trim());
    }
    const seen = new Set(), out = [];
    for (const raw of String(next || '').split('\n')) {
      const ln = sheetStrip(raw).trim(), k = sheetKeyOf(ln);
      if (!ln) continue;
      if (k && k !== '地の文') { if (seen.has(k)) continue; seen.add(k); }
      if (pin.has(k)) { out.push(pin.get(k)); continue; }
      if (lock.has(k)) {
        const of = lock.get(k).split('｜'), f = ln.split('｜');
        for (let i = 0; i < Math.min(3, of.length); i++) f[i] = of[i];
        out.push('🔒' + f.join('｜'));
        continue;
      }
      out.push(ln);
    }
    for (const [k, ln] of pin) if (!seen.has(k)) out.push(ln);
    for (const [k, ln] of lock) if (!seen.has(k)) out.push('🔒' + ln);
    return out.join('\n');
  }
  const getSheet = () => {
    let v = GM_getValue(sheetKey(), '');
    if (!v) { // 前のバージョンの保存場所から引き継ぐ
      const old = GM_getValue(oldSheetKey(), '');
      if (old) { GM_setValue(sheetKey(), old); v = old; }
    }
    return v;
  };

  // この作品で最後に訳した話の終わりの部分。次の話を訳すとき、話の続きとして文体・呼称をそろえるのに使う
  const tailKey = () => 'tail:' + workKey();
  function saveTail(text) {
    const t = String(text || '').replace(/<\/?t\d+\/?>/g, '').replace(/^【挿絵あり[^】]*】\n*/, '').trim(); // 挿絵ありの印は前の話の流れに入れない
    if (t) GM_setValue(tailKey(), { ep: pageId(), text: t.slice(-1500), at: Date.now() });
  }
  // 段落ごとの訳の記録（作品ごと）。ページの作りが端末で違っても、同じ段落なら記録から出せる
  // ---------- エンジンごとに訳を分けて保存（Claude版とGemini版を両方残す）----------
  const prov = () => cfg().provider || 'gemini';
  const PROV_NAME = { gemini: 'Gemini', claude: 'Claude', openai: 'DeepSeek', plamo: 'PLaMo', solar: 'Solar' };
  const provName = () => PROV_NAME[prov()] || prov();
  const legacyDone = new Set();
  // 前のバージョンの記録（エンジン名なし）は、そのエンジンでまだ訳していなければ引き継ぐ
  function tagged(base) {
    const k = base + '@' + prov() + (OUT_X ? '#' + OUT_LANG : '');
    if (!legacyDone.has(k)) {
      legacyDone.add(k);
      if (GM_getValue(k, null) == null) { const old = GM_getValue(base, null); if (old != null) GM_setValue(k, old); }
    }
    return k;
  }
  const paraKey = () => tagged('para:' + workKey());
  const getParaMap = () => GM_getValue(paraKey(), null) || {};
  function saveParas(srcs, tr) {
    const m = getParaMap();
    let n = 0;
    const changed = [];
    srcs.forEach((src, i) => { if (tr[i] != null && !needsFix(tr[i], src) && m[src] !== tr[i]) { m[src] = tr[i]; n++; changed.push(src); } });
    if (n) {
      GM_setValue(paraKey(), m);
      // イカ墨ノベルの原文の下に入れる訳：前に渡した作品なら、増えた・訳し直した原文を覚えておき、次はそこだけ渡す
      try {
        const pk = paraKey();
        if (GM_getValue('trsent:' + pk, false)) {
          const d = GM_getValue('trdirty:' + pk, {}) || {};
          changed.forEach(src => { d[src] = 1; });
          GM_setValue('trdirty:' + pk, d);
        }
      } catch { /* 覚えられなくても訳の保存は済んでいる */ }
    }
  }

  function prevTail() {
    const v = GM_getValue(tailKey(), null);
    return v && v.ep !== pageId() ? v.text : '';
  }

  // 自動のメモ更新で、もう書いてある一人称（3つめの欄）は変えさせない（手で「저=私」に直したのが「僕」に戻らないように）。
  // 一人称を変えたいときは、メモを手で書き換える
  function keepPronouns(old, next) {
    const pron = new Map();
    for (const line of String(old || '').split('\n')) {
      const f = line.split('｜');
      if (f.length < 3 || f[1].trim() === '用語') continue;
      const key = sheetKeyOf(line);
      const p = f[2].trim();
      if (key && p && !/^[?？]$/.test(p)) pron.set(key, f[2]);
    }
    if (!pron.size) return next;
    return String(next || '').split('\n').map(line => {
      const f = line.split('｜');
      if (f.length < 3 || f[1].trim() === '用語') return line;
      const key = sheetKeyOf(line);
      if (!pron.has(key) || f[2].trim() === pron.get(key).trim()) return line;
      f[2] = pron.get(key);
      return f.join('｜');
    }).join('\n');
  }
  // 訳し終わったあとに裏で更新する（読むのは待たせない）
  async function updateSheet(c0, src, trText) {
    let c = c0;
    // PLaMoは訳すことしかできないので、作品メモの更新だけGeminiのキーで行う（Geminiのキーがなければ更新しない）
    if (c0.provider === 'plamo') {
      const gk = (c0.keys && c0.keys.gemini) || '';
      if (!gk) return;
      c = Object.assign({}, c0, { provider: 'gemini', key: gk, model: (c0.models && c0.models.gemini) || '', fallback: (c0.fallbacks && c0.fallbacks.gemini) || '', sheetModel: (c0.sheetModels && c0.sheetModels.gemini) || '' });
    }
    if (!c.autoSheet || !trText.trim()) return;
    const k = sheetKey(), old = GM_getValue(k, '');
    const gl = glossFor(c, src); // この話に出てくる用語集の語（メモもこの訳語で書く）
    const user0 = OUT_ZH ? `【当前笔记】\n${old || '（无）'}\n\n【本章原文】\n${src.slice(0, 30000)}\n\n【本章译文】\n${trText.slice(0, 30000)}\n\n`
      + `请根据本章译文实际采用的译法更新笔记，并输出完整笔记。\n`
      + `人物每行一个：“原文=中文译名｜性别｜说话方式・称呼・关系”；术语：“原文=中文｜术语｜简短说明”。\n`
      + `只写登场人物和反复出现的专有名词，最多50行。已有条目如无矛盾不要改动。只输出笔记内容。` : OUT_EN ? `[Current notes]\n${old || '(none)'}\n\n[Original of this chapter]\n${src.slice(0, 30000)}\n\n[Translation of this chapter]\n${trText.slice(0, 30000)}\n\n`
      + `Update the notes to match how things were actually translated in this chapter, and output the full notes.\n`
      + `Characters: one per line as "original=English name｜gender｜how they speak / address others / relationships". Terms: "original=English｜term｜short description".\n`
      + `Only characters and recurring proper nouns, up to 50 lines. Keep existing entries unless they conflict. Output only the notes.` : `【現在のメモ】\n${old || '（なし）'}\n\n【今回の話の原文】\n${src.slice(0, 30000)}\n\n【今回の訳文】\n${trText.slice(0, 30000)}\n\n`
      + `今回の訳文で実際に使われた訳し方に合わせて、メモを更新した全文を出力してください。\n`
      + `人物は1行に「原語=訳語｜性別｜一人称｜話し方・呼び方・関係」、用語は「原語=訳語｜用語｜短い説明」。\n`
      + `「地の文=」で始まる行があれば、そのままいちばん上に残す（書き換えない・消さない）。\n`
      + `すでにメモにある人物の一人称（3つめの欄）は、書き換えない。\n`
      + `行の頭に「📌」がある行は、一字も変えずにそのまま書く。「🔒」がある行は、1〜3つめの欄（訳語・性別・一人称）を変えずに印も残す。\n`
      + (curLang() === 'zh' ? (ZH_NAMES_MEMO[c.zhNames] || ZH_NAMES_MEMO.kanji) + `今のメモの人名の訳語がこの書き方と違えば、この書き方に直す。\n` : '')
      + (curLang() === 'ko' ? `一人称は原文の言葉ごとに書く（例：나=俺／저=僕）。1つの言葉には訳を1つだけ書く（「나=俺、僕」のように2つ並べない。いちばんよく使う方を1つ選ぶ）。原文で나と저（우리と저희）を使い分ける人物は両方書き、片方しか使わない人物はその1つだけ書く。\n` : '')
      + `話し方は「タメ口」「敬語」と決めつけず、相手ごとに書く（例：ユハンには敬語、弟にはタメ口）。誰に対しても同じときだけ1語でよい。\n`
      + `1人1行・120字くらいまで。話し方は相手（またはグループ）ごとに「敬語／丁寧語／タメ口」とその種類（落ち着いた・親しげな・乱暴な など）、呼び方（二人称・呼び名）を書く。その人らしい語尾は1〜2個だけ書き（例：〜ないのか？、〜でしょ）、たくさん並べない。使わない言い方がはっきりしていれば書く（例：荒い言葉（〜ねえ）は使わない）。肩書き・異名は1〜2個まで。長すぎる既存の項目は、訳名・一人称・呼び方を変えずに短くまとめ直す。\n`
      + `登場人物と繰り返し出る固有名詞だけ、最大50行・全体で5000字以内。既存の項目は矛盾がない限り変えない（短くまとめ直すのはよい）。メモ本文のみ出力。`;
    // 用語集の語は、訳文の訳し方ではなく用語集の訳語でメモに書く（訳し間違いがメモに入って次の話に広がらないように）
    const user = gl ? (OUT_ZH ? `【术语表（笔记中的译名必须与此一致）】\n${gl}\n\n` : OUT_EN ? `[Glossary (use exactly these names in the notes)]\n${gl}\n\n` : `【用語集（メモの訳語は必ずこれに合わせる。訳文と違っていても用語集が正しい）】\n${gl}\n\n`) + user0 : user0;
    try {
      const sm = c.sheetModel.trim() || (c.provider === 'claude' ? await newestHaiku(c) : SHEET_MODELS[c.provider]);
      const models = sm ? [sm, ...modelList(c)] : modelList(c); // 安いモデルが使えなければ翻訳用のモデルで
      const res = await withRetry(m => llm(c, OUT_ZH ? `你是一名编辑，负责维护将${LZ().novel}翻译成中文所用的人物和术语笔记。` : OUT_EN ? `You are an editor who maintains character and term notes for translating ${LE().novel} into English.` : `あなたは${L().novel}を日本語に訳すための人物・用語メモを管理する編集者です。`, user, m), models, () => {});
      const sheet = cutMemo(keepLocks(old, glossFix(gl, keepPronouns(old, res.replace(/^```\w*\n?|```$/g, '').trim()))), 6000);
      if (sheet) GM_setValue(k, sheet);
    } catch { /* メモの更新に失敗しても翻訳には影響しない */ }
  }

  // ctx：その話の中で毎回同じ部分（キャッシュされる）／msg：塊ごとに変わる部分
  function buildUser(c, whole, ref, refLabel, body, wholeLabel) {
    let user = `【ページタイトル】${pageTitle()}\n\n`;
    const ins = (curLang() === 'zh' ? (c.instructionsZh || '') : (c.instructions || '')).trim(); // 中国語のサイトは中国語用の指示
    if (ins) user += `【追加の指示（必ず従う。作品名の指定がある行は、ページタイトルが一致する作品にだけ適用）】\n${ins}\n\n`;
    const sn = styleOf(c).note;
    if (sn) user += `【訳し方（必ず従う）】\n${sn}\n\n`;
    // 用語集は、この話（原文全体があればそれ、なければ今回の部分）に出てくる語だけ。分けて送っても毎回同じ内容になるので、キャッシュも効く
    const gl = glossFor(c, (whole || '') + '\n' + (body || ''));
    if (gl) user += `【用語集（原語=訳語。最優先：作品メモ・前の訳文と違っても、必ずこの訳語を使う。『』［］【】の中でも同じ）】\n${gl}\n\n`;
    const sheet = sheetPlain(getSheet()).trim(); // 固定の印は外して送る
    const ni = narrInfo();
    if (ni.strict) user += `【地の文の一人称（最優先・必ず守る）】\n台詞（「」“”などの中や、—で始まる行）の外の地の文では、「나・내」は必ず「${ni.pron}」と訳す（複数の「우리」は「${ni.pron}たち」）。前の訳文や、語り手がほかの人物の体にいることに引っぱられない。台詞の中の一人称は、話している人物のメモに合わせる。\n\n`;
    else if (ni.line) user += `【地の文の一人称（最優先・必ず守る）】\n台詞（「」“”などの中や、—で始まる行）の外の地の文の「나・내」は、次に合わせて訳す：${ni.line}\n前の訳文や、語り手がほかの人物の体にいることに引っぱられない。台詞の中の一人称は、話している人物のメモに合わせる。\n\n`;
    if (sheet) user += `【この作品の人物・用語メモ（訳語・一人称・呼び方はこれに合わせる。ただし用語集にある語は用語集の訳語を使う。${curLang() === 'ko' ? '一人称が「나=俺／저=僕」（「、」区切りでも同じ）のように原文の言葉ごとに書いてある人物は、その人物の台詞でも、その人物が語り手の地の文でも、原文が나（우리）なら나の訳、저（저희）なら저の訳を使う。1つの言葉に訳が2つ以上書いてあるとき（「나=俺、僕」など）は、最初の1つだけを使う。' : ''}ただし敬語かタメ口かは、メモではなく毎回原文の言い方に合わせる。例：韓国語の습니다体は丁寧語。요で終わる해요体も丁寧語なので、柔らかめの「です・ます」（〜ですよ、〜ますね）にして「〜だよ」「〜じゃん」にはしない。반말はタメ口）】\n${sheet}\n\n`;
    const tail = prevTail();
    if (tail) user += `【この作品の前に読んだ話の最後の訳文（話の続きとして、文体・呼称・一人称をそろえる。ただし一人称は、人物・用語メモに書いてあればメモを優先し、ここと違っていてもメモに合わせる。ここは訳さない）】\n${tail}\n\n`;
    if (whole) user += `【${wholeLabel || 'この話の原文全体'}（文脈把握用。ここは訳さない）】\n${whole}\n\n`;
    let msg = '';
    if (ref) msg += `【${refLabel}（文体・呼称・一人称を合わせる。一人称は人物・用語メモがあればメモを優先）】\n${ref.slice(-1500)}\n\n`;
    // 口調の念押し（訳す文のすぐ前に置くと守られやすい。ctx側に入れないのはキャッシュを壊さないため）
    if (!OUT_X && curLang() === 'ko') msg += '【口調の確認】セリフの敬語・タメ口は、メモではなく原文の文末で決める。요・죠・습니다で終わるセリフは「です・ます」（요は柔らかめ：〜ですよ、〜ますね）。반말（-아/-어・-야・-지・-냐・-자）はタメ口。\n\n';
    if (!OUT_X && curLang() === 'ko' && sheet && /\[\[\d+\]\]/.test(body))
      msg += '【語り手】訳文の前の最初の1行に「[[語り手]] 名前」と書く（この部分の地の文の「나」が誰か。人物・用語メモの訳語の名前で。わからなければ「?」）。改行して、次の行から [[番号]] を付けて訳す。地の文の「나」は、その語り手のメモの一人称（「나=…」）で訳す。\n\n';
    msg += `【今回訳す部分】\n${body}`;
    return { ctx: user, msg, ref: ref ? String(ref).slice(-1500) : '' };
  }

  // ---------- 晋江文学城など：本文の場所・<br>区切り ----------
  // サイトごとの本文の入れ物（見つからなければ自動で探す）
  const SITE_BODY = [
    [/(^|\.)jjwxc\.(net|com)$/, 'div.noveltext, #novelbody, .noveltext, #content'],
    [/(^|\.)qidian\.com$/, 'main, .read-content.j_readContent, #r-content, .chapter-content'], // 起点中文網（PC・スマホ・旧版）。章ごとの本文の入れ物
    [/(^|\.)(archiveofourown\.org|ao3\.org)$/, '#workskin, #chapters'], // AO3：題名・あらすじ・前書き・本文・後書き
    [/(^|\.)postype\.com$/, '#post-content, .post-content'], // Postype：投稿の本文（おすすめ投稿やコメントは入れない）
  ];
  const isPostype = () => /(^|\.)postype\.com$/.test(location.hostname);
  // Postypeの自動翻訳（日本語）が表示されているか：本文にハングルがほとんどなく、かなが多い
  function postypeShowsJa() {
    try {
      const pc = isPostype() && document.querySelector('#post-content, .post-content');
      if (!pc) return false;
      const s = pc.textContent || '';
      return (s.match(/[\uAC00-\uD7A3]/g) || []).length < 20 && (s.match(/[\u3040-\u30FF]/g) || []).length > 50;
    } catch { return false; }
  }
  const siteBody = () => {
    for (const [re, sel] of SITE_BODY) if (re.test(location.host)) { const el = document.querySelector(sel); if (el) return el; }
    return null;
  };
  const isJJ = () => /(^|\.)jjwxc\.(net|com)$/.test(location.host);

  // 「文<br>文<br><br>文」のように<br>だけで区切られた本文を、1行ずつの段落に分ける（見た目は同じ）
  const BLOCK_TAG = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|TABLE|SECTION|ARTICLE|HR|PRE|FIGURE|DL|DD|DT|FORM|CENTER)$/;
  function splitBr(root) {
    // 改行文字で行を分けている作り（white-space: pre など）は、先に<br>に直す
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.closest('#kztl-host') || !/^pre|break-spaces/.test(getComputedStyle(el).whiteSpace)) continue;
      for (const n of [...el.childNodes]) {
        if (n.nodeType !== 3 || !n.nodeValue.includes('\n') || !ko(n.nodeValue)) continue;
        const frag = el.ownerDocument.createDocumentFragment();
        n.nodeValue.split('\n').forEach((line, i) => { if (i) frag.appendChild(el.ownerDocument.createElement('br')); if (line) frag.appendChild(el.ownerDocument.createTextNode(line)); });
        el.replaceChild(frag, n);
      }
    }
    const isInline = n => n.nodeType === 3 || (n.nodeType === 1 && !BLOCK_TAG.test(n.tagName) && n.tagName !== 'BR');
    const targets = [root, ...root.querySelectorAll('*')].filter(el => el.nodeType === 1 && !el.closest('#kztl-host') &&
      [...el.childNodes].filter(n => n.nodeName === 'BR').length >= 2 &&
      [...el.childNodes].some(n => isInline(n) && ko(n.textContent) > 0)); // 文字が<span>や<font>に入っていてもOK
    let made = 0;
    for (const el of targets) {
      let run = [];
      const flush = br => {
        const has = run.some(n => (n.textContent || '').trim());
        if (has) {
          const d = el.ownerDocument.createElement('div');
          d.className = 'kztl-line';
          el.insertBefore(d, run[0]);
          run.forEach(n => d.appendChild(n));
          if (br) br.remove(); // 行の終わりの<br>は段落が代わりをする（空行の<br>は残す）
          made++;
        }
        run = [];
      };
      for (const n of [...el.childNodes]) {
        if (n.nodeName === 'BR') flush(n);
        else if (!isInline(n)) flush(null);
        else run.push(n);
      }
      flush(null);
    }
    return made;
  }

  // 訳す前の下ごしらえ（晋江だけ：<br>区切りの段落分け・見えない字と透かしの文を消す）
  async function prepBodies(c, roots) {
    // <br>だけで区切られた本文は1行ずつの段落に。韓国語は今までどおり（保存済みの訳と段落がずれて訳し直しにならないように）
    if (curLang() !== 'ko' || isJJ()) roots.forEach(splitBr);
    if (!isJJ()) return { err: null };
    for (const root of roots) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) {
        const v = n.nodeValue.replace(/‌/g, '').replace(/@?无限好文，?尽在晋江文学城/g, '');
        if (v !== n.nodeValue) n.nodeValue = v;
      }
    }
    return { err: null };
  }

  // ---------- 翻訳 ----------
  let busy = false;
  const setBusy = v => { busy = v; try { ui.setBusy(v); } catch { /* 画面の準備前 */ } if (!v) try { snapLater(); if (keep) setTimeout(reapplyKeep, 50); } catch { /* 準備前 */ } };
  let lastText = '', lastHref = '';
  let copyCtx = null; // 上書きモードのとき：ページの並びどおりにコピーを組み立てるための情報
  // 話の見分けはアドレスの「?」「#」より前だけで行う（読み進めると末尾が変わるサイトがあるため）
  // 起点のスマホ版は1ページに何章も続けて出る。訳す・保存するのは「訳」を押したときに画面に出ていた1章だけ（qdCur）
  let qdCur = null;
  const qdPaths = new WeakMap();
  const QD_SEL = 'main, .read-content.j_readContent, #r-content, .chapter-content';
  function qdChapters() {
    const all = [...document.querySelectorAll(QD_SEL)].filter(e => ko(e.textContent) > 0);
    return all.filter(e => !all.some(o => o !== e && o.contains(e)));
  }
  // 画面にいちばん大きく出ている章
  function qdPick() {
    let best = null, bv = -1;
    for (const e of qdChapters()) {
      const r = e.getBoundingClientRect();
      const v = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      if (v > bv) { bv = v; best = e; }
    }
    return best;
  }
  // 章の住所：本のID＋章のID（見つからなければ章の書き出しから作る）。一度決めたら変えない（訳したあとの文字で変わらないように）
  function qdPathOf(e) {
    if (qdPaths.has(e)) return qdPaths.get(e);
    const book = (location.pathname.match(/\/chapter\/(\d+)/) || [])[1] || location.pathname;
    let cid = '';
    for (let x = e; x && x.nodeType === 1 && !cid; x = x.parentElement) {
      const m = String(x.id || '').match(/\d{5,}/) || Object.values(x.dataset || {}).join(' ').match(/\b\d{6,}\b/);
      if (m) cid = m[0];
      if (x === document.body) break;
    }
    if (!cid) cid = 'h' + hash((e.textContent || '').replace(/\s+/g, '').slice(0, 300));
    const p = '/chapter/' + book + '/' + cid + '/';
    qdPaths.set(e, p);
    return p;
  }
  const qdOn = () => isQidian() && qdCur && qdCur.isConnected;
  const pagePath = () => (qdOn() ? qdPathOf(qdCur) : location.pathname);
  const pageLoc = () => (qdOn() ? qdPathOf(qdCur) : location.pathname + location.search);
  const pageId = () => location.host + pagePath() + (mark().kztlEp ? '#' + mark().kztlEp : '');
  function setLast(t) { lastText = t || ''; lastHref = pageId(); ui.canCopy(!!lastText); }
  function copyText() {
    if (!EXPORT_OK) return;
    if (!lastText) {
      // 開き直した直後でも、この話で訳した記録があればそれをコピーする
      const ld = liveData && liveData.key === liveKey() ? liveData : GM_getValue(liveKey(), null);
      if (ld) { liveData = ld; liveData.key = liveKey(); if (liveEntries().length) setLast(liveText()); }
    }
    if (!lastText || lastHref !== pageId()) return ui.toast('この話の訳がまだありません', 2500);
    let text = lastText;
    if (copyCtx && copyCtx.href === pageId()) {
      try { text = buildCopy(copyCtx) || lastText; } catch { /* 失敗したら単純なコピー */ }
    }
    text = noWm(text);
    try { GM_setClipboard(text, 'text'); }
    catch { navigator.clipboard?.writeText(text); }
    ui.toast(`訳文をコピーしました（${text.length}字）`, 2500);
  }

  // ---------- 訳したページを見た目ごとHTMLファイルに保存 ----------
  const SAVE_PROPS = ['display', 'color', 'background-color', 'font-weight', 'font-style', 'font-size', 'font-family',
    'text-decoration-line', 'text-decoration-color', 'text-align', 'text-indent', 'line-height', 'letter-spacing', 'white-space',
    'vertical-align', 'margin-top', 'margin-bottom', 'margin-left', 'margin-right', 'padding-top', 'padding-bottom',
    'padding-left', 'padding-right', 'border-top', 'border-bottom', 'border-left', 'border-right', 'border-radius'];
  const BOX_PROPS = ['width', 'height']; // 黒塗りの箱など、中身のない装飾だけ大きさも残す

  function pageBackground(el) {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement || (e.getRootNode() && e.getRootNode().host)) {
      const bg = getComputedStyle(e).backgroundColor;
      if (bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg)) return bg;
    }
    return '#ffffff';
  }

  // 色の透明度（スクロール演出で薄くなっている文字など）は外して保存する
  const solid = v => String(v).replace(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*(0?\.\d+|1)\)/g, (m, r, g, b, a) => (+a > 0 ? `rgb(${r}, ${g}, ${b})` : m));

  // ---------- 囲み（段落の背景・枠）：イカ墨ノベルで同じ囲みにするため ----------
  // 段落そのもの、または近くの入れ物に「まわりと違う背景」か「四辺の枠」があれば {s:'bg'|'line'|'round', c:'#rrggbb'}
  const bxRgba = v => { const m = String(v || '').match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/); if (!m) return null; let a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]; return [+m[1], +m[2], +m[3], a]; };
  const bxHex = c => '#' + c.slice(0, 3).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const bxUp = e => e.parentElement || (e.getRootNode && e.getRootNode().host) || null;
  function bxBehind(el) {
    for (let p = bxUp(el); p && p.nodeType === 1; p = bxUp(p)) {
      const c = bxRgba(getComputedStyle(p).backgroundColor);
      if (c && c[3] > 0.05) return c;
    }
    return [255, 255, 255, 1];
  }
  function boxOf(e, all) {
    try {
      let el = e;
      for (let i = 0; i < 6 && el && el.nodeType === 1 && el !== document.body && el !== document.documentElement; i++, el = bxUp(el)) {
        const cs = getComputedStyle(el);
        const side = d => { const w = parseFloat(cs['border' + d + 'Width']) || 0, c = bxRgba(cs['border' + d + 'Color']); return w >= 1 && cs['border' + d + 'Style'] !== 'none' && cs['border' + d + 'Style'] !== 'hidden' && c && c[3] > 0.2 ? c : null; };
        const sides = ['Top', 'Right', 'Bottom', 'Left'].map(side);
        const border = sides.every(Boolean) ? sides[0] : null;
        const bg = bxRgba(cs.backgroundColor);
        let fill = null;
        if (bg && bg[3] > 0.05) {
          const under = bxBehind(el);
          fill = bg.slice(0, 3).map((v, k) => v * bg[3] + under[k] * (1 - bg[3]));
          if (fill.every((v, k) => Math.abs(v - under[k]) < 10)) fill = null; // まわりとほぼ同じ色は囲みではない
        }
        // 背景がグラデーション（例：上だけ黒・下は水色）のとき：最後の色を背景、最初の色の帯を上の線とみなす
        let gradTop = null;
        if (/^linear-gradient\(/.test(cs.backgroundImage || '') && !/to (left|right|top)|(90|270|0)deg/.test(cs.backgroundImage)) {
          const stops = [...cs.backgroundImage.matchAll(/(rgba?\([^)]*\))\s*([\d.]+)?(px|%)?/g)].map(m => ({ c: bxRgba(m[1]), pos: m[2] != null ? +m[2] : null, u: m[3] || '' }));
          if (stops.length >= 2 && stops.every(x => x.c)) {
            const last = stops[stops.length - 1].c, first = stops[0].c;
            if (!fill && last[3] > 0.5) { const under = bxBehind(el); fill = last.slice(0, 3); if (fill.every((v, k) => Math.abs(v - under[k]) < 10)) fill = null; }
            const diff = (a, b) => a.slice(0, 3).some((v, k) => Math.abs(v - b[k]) > 10);
            const ch = stops.find(x => diff(x.c, first));
            if (ch && ch.pos != null && first[3] > 0.5 && diff(first, last)) gradTop = { h: ch.u === '%' ? null : ch.pos, pct: ch.u === '%' ? ch.pos : null, c: bxHex(first) };
          }
        }
        if (!fill && !border) continue;
        // 本文全体の入れ物（たくさんの段落を含むもの）は囲みにしない
        let n = 0;
        for (const x of all) if (x && el.contains(x)) n++;
        const rc = el.getBoundingClientRect();
        // 画面の段落がぜんぶ入っていても、画面より小さい箱なら囲み（ページめくりで、その画面に囲みしかないとき）
        if (n > 12 || (n >= 4 && n === all.length && (rc.width >= innerWidth * 0.9 || rc.height >= innerHeight * 0.8))) return null;
        if (rc.height > innerHeight * 1.6 || (rc.height > innerHeight * 0.8 && rc.width > innerWidth * 0.9)) return null; // 画面いっぱいの入れ物
        // 囲みの中の文字の色と、囲みの内側の余白（文字の大きさに対する割合。イカ墨ノベルで同じ大きさの箱にするため）
        const extra = {};
        try {
          const ecs = getComputedStyle(e), tc = bxRgba(ecs.color), fs = parseFloat(ecs.fontSize) || 16;
          if (tc) extra.t = bxHex(tc);
          const er = e.getBoundingClientRect(), em = v => Math.max(0, Math.min(6, Math.round(v / fs * 10) / 10));
          if (er.height > 0 && rc.height > 0) { extra.pt = em(er.top - rc.top); extra.pb = em(rc.bottom - er.bottom); extra.px = em(er.left - rc.left); }
          // 線（上・右・下・左ごとの太さと色）・角の丸さ・箱の幅（イカ墨ノベルで同じ形の箱にするため）
          const emb = v => Math.max(0, Math.min(3, Math.round(v / fs * 100) / 100));
          const sw = ['Top', 'Right', 'Bottom', 'Left'].map(d => {
            const w = parseFloat(cs['border' + d + 'Width']) || 0, st = cs['border' + d + 'Style'], c = bxRgba(cs['border' + d + 'Color']);
            return w >= 1 && st !== 'none' && st !== 'hidden' && c && c[3] > 0.2 ? [emb(w), bxHex(c)] : null;
          });
          // 箱の上下にくっついた、文字のない色の帯（黒い棒など）も線として拾う
          const barOf = (n, top, inside) => {
            if (!n || n.nodeType !== 1 || (n.textContent || '').trim()) return null;
            const c = bxRgba(getComputedStyle(n).backgroundColor);
            if (!c || c[3] < 0.5 || (fill && c.slice(0, 3).every((v, k) => Math.abs(v - fill[k]) < 10))) return null;
            const r = n.getBoundingClientRect();
            if (r.height < 1 || r.height > rc.height * 0.6 || r.width < rc.width * 0.9) return null;
            const gap = top ? Math.abs((inside ? r.top : r.bottom) - rc.top) : Math.abs((inside ? r.bottom : r.top) - rc.bottom);
            return gap < 3 ? [r.height, bxHex(c)] : null;
          };
          const kids = [...el.children];
          let tIn = barOf(kids[0], true, true), bIn = barOf(kids[kids.length - 1], false, true);
          let tOut = tIn ? null : barOf(el.previousElementSibling, true, false), bOut = bIn ? null : barOf(el.nextElementSibling, false, false);
          // 箱の飾り（::before / ::after）が色の帯になっているとき
          const isBar = c => c && c[3] > 0.5 && !(fill && c.slice(0, 3).every((v, k) => Math.abs(v - fill[k]) < 10));
          for (const ps of ['::before', '::after']) {
            const pc = getComputedStyle(el, ps);
            if (!pc || !pc.content || pc.content === 'none' || pc.display === 'none') continue;
            const c = bxRgba(pc.backgroundColor), h = parseFloat(pc.height) || 0;
            if (!isBar(c) || h < 1 || h > rc.height * 0.6) continue;
            const atBottom = ps === '::after' ? pc.top === 'auto' || pc.position === 'static' : (pc.top === 'auto' && pc.bottom !== 'auto');
            if (atBottom) { if (!bIn) bIn = [h, bxHex(c)]; } else if (!tIn) tIn = [h, bxHex(c)];
          }
          // 外側の入れ物（同じ幅）が色付きで、箱の上や下にはみ出して見えているとき（中の箱を少しずらして入れてある作り）
          for (let an = bxUp(el), k = 0; an && an.nodeType === 1 && k < 2; an = bxUp(an), k++) {
            const ar = an.getBoundingClientRect();
            if (Math.abs(ar.left - rc.left) > 4 || Math.abs(ar.right - rc.right) > 4) break;
            if ((an.textContent || '').trim() !== (el.textContent || '').trim()) break;
            const acs = getComputedStyle(an), ac = bxRgba(acs.backgroundColor);
            const abt = parseFloat(acs.borderTopWidth) || 0, abb = parseFloat(acs.borderBottomWidth) || 0;
            const abtc = bxRgba(acs.borderTopColor), abbc = bxRgba(acs.borderBottomColor);
            const gt = rc.top - ar.top, gb = ar.bottom - rc.bottom;
            if (!tIn && !tOut) {
              if (gt >= 1 && gt <= rc.height * 0.6 && isBar(ac)) tOut = [gt, bxHex(ac)];
              else if (abt >= 1 && acs.borderTopStyle !== 'none' && isBar(abtc)) tOut = [abt + Math.max(0, gt - abt), bxHex(abtc)];
            }
            if (!bIn && !bOut) {
              if (gb >= 1 && gb <= rc.height * 0.6 && isBar(ac)) bOut = [gb, bxHex(ac)];
              else if (abb >= 1 && acs.borderBottomStyle !== 'none' && isBar(abbc)) bOut = [abb + Math.max(0, gb - abb), bxHex(abbc)];
            }
          }
          // グラデーションの上の帯
          if (!tIn && !tOut && gradTop) { const h = gradTop.h != null ? gradTop.h : rc.height * gradTop.pct / 100; if (h >= 1 && h <= rc.height * 0.6) tIn = [h, gradTop.c]; }
          if (tIn || tOut) sw[0] = [emb((tIn || tOut)[0]), (tIn || tOut)[1]];
          if (bIn || bOut) sw[2] = [emb((bIn || bOut)[0]), (bIn || bOut)[1]];
          if (tOut && extra.pt != null) extra.pt = Math.min(6, Math.round((extra.pt + tOut[0] / fs) * 10) / 10);
          if (bOut && extra.pb != null) extra.pb = Math.min(6, Math.round((extra.pb + bOut[0] / fs) * 10) / 10);
          if (sw.some(Boolean)) extra.b = sw;
          extra.r = emb(parseFloat(cs.borderTopLeftRadius) || 0);
          // 箱の幅：囲みの外の、ふつうの段落の幅（＝本文の幅）に対する割合。画面に囲みしかないときは入れ物の幅で
          let col = 0;
          for (const x of all) if (x && x.nodeType === 1 && !el.contains(x)) { const xw = x.getBoundingClientRect().width; if (xw > col) col = xw; }
          if (!col) for (let up = bxUp(el), k = 0; up && up.nodeType === 1 && k < 5; up = bxUp(up), k++) {
            const ucs = getComputedStyle(up), pw = up.clientWidth - (parseFloat(ucs.paddingLeft) || 0) - (parseFloat(ucs.paddingRight) || 0);
            if (pw > rc.width * 1.05) { col = pw; break; }
          }
          if (col > rc.width * 1.03) { const w = Math.round(rc.width / col * 20) / 20; if (w < 0.97) extra.w = Math.max(0.3, w); }
        } catch { /* 取れなければ色・余白なし */ }
        if (fill) return Object.assign({ s: 'bg', c: bxHex(fill) }, extra);
        return Object.assign({ s: (parseFloat(cs.borderTopLeftRadius) || 0) >= 8 ? 'round' : 'line', c: bxHex(border) }, extra);
      }
    } catch { /* 取れなければ囲みなし */ }
    return null;
  }
  const bxKey = b => b ? b.s + '|' + b.c : '';
  // 同じ囲みの段落にはさまれた空行も、同じ囲みに入れる（箱が途中で切れないように）
  function boxFillBlanks(paras) {
    let last = null, run = [];
    for (const p of paras) {
      if (p.blank) { run.push(p); continue; }
      if (last && p.box && bxKey(last) === bxKey(p.box)) run.forEach(b => { b.box = p.box; });
      run = [];
      last = p.box || null;
    }
    return paras;
  }
  const boxCss = b => !b ? '' : b.s === 'bg' ? `background:${b.c};padding:.4em 1em` : `border:2px solid ${b.c};padding:.4em 1em${b.s === 'round' ? ';border-radius:14px' : ''}`;

  function inlineClone(src) {
    const clone = src.cloneNode(true);
    const a = [src, ...src.querySelectorAll('*')], b = [clone, ...clone.querySelectorAll('*')];
    a.forEach((o, i) => {
      const c = b[i];
      if (!c) return;
      if (/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|BUTTON|INPUT)$/.test(o.tagName) || o.id === 'kztl-host') { c.remove(); return; }
      const cs = getComputedStyle(o);
      if (cs.display === 'none') { c.remove(); return; }
      const props = [...SAVE_PROPS];
      if (!o.textContent.trim()) props.push(...BOX_PROPS);
      c.setAttribute('style', props.map(p => `${p}:${solid(cs.getPropertyValue(p))}`).join(';'));
      for (const at of [...c.attributes]) if (/^on/i.test(at.name) || at.name === 'class' || at.name === 'id' || /^data-kztl-/.test(at.name)) c.removeAttribute(at.name);
      if (c.tagName === 'IMG' && o.src) c.setAttribute('src', o.src);
      if (c.tagName === 'IMG') { const ib = illustFor(o); if (ib && c.parentNode) { const d = document.createElement('div'); d.setAttribute('style', 'margin:.6em 0 1.2em;text-align:center'); d.innerHTML = ib.html; c.parentNode.insertBefore(d, c.nextSibling); } }
      if (c.tagName === 'A') c.removeAttribute('href');
    });
    return clone;
  }

  function saveHtml() {
    if (!EXPORT_OK) return;
    if (!copyCtx && (liveData?.key === liveKey() || GM_getValue(liveKey(), null))) {
      if (!liveData || liveData.key !== liveKey()) liveData = GM_getValue(liveKey(), null);
      return liveSaveHtml();
    }
    const ctx = copyCtx;
    if (!ctx || ctx.href !== pageId() || !inPlaceOn) return ui.toast('先にこの話を「訳」で翻訳してください', 3000);
    const roots = ctx.roots || [ctx.root];
    const firstEl = roots.map(r => (r.nodeType === 11 ? r.firstElementChild : r)).find(Boolean) || document.body;
    // グループごとに複製して、元の見た目（計算済みのスタイル）を直接書き込む
    const parts = roots.map(r => {
      const wrap = document.createElement('div');
      (r.nodeType === 11 ? [...r.children] : [r]).forEach(e => wrap.appendChild(inlineClone(e)));
      return wrap.innerHTML;
    });
    const src = firstEl;
    const bodyHtml = (ilMarked() ? `<p style="margin:0 0 1.5em;color:#999">${escHtml(IL_NOTE)}</p>\n` : '') + parts.join('\n<div style="height:2em"></div>\n');
    const title = pageTitle().replace(/\s+/g, ' ').trim() || 'translation';
    const esc = t => t.replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
    const w = Math.round(src.getBoundingClientRect().width) || 720;
    let data = null;
    try { data = episodeData(ctx); } catch { /* リーダー用データが作れなくても保存はする */ }
    snapshotEp();
    const dataTag = data ? `<script type="application/json" id="kztl-episode">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>\n` : '';
    const html = `<!doctype html>
<html lang="${OUT_EN ? 'en' : OUT_ZH ? 'zh-CN' : 'ja'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}（翻訳）</title>
${dataTag}</head>
<body style="margin:0;background:${pageBackground(src)}">
<main style="max-width:${Math.max(w, 320)}px;margin:0 auto;padding:16px;box-sizing:border-box">
${bodyHtml}
</main></body></html>`;
    const blob = new Blob([noWm(html)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) + '（' + provName() + '）.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    ui.toast('この話をHTMLファイルで保存しました（ダウンロードを確認してください）', 3500);
  }

  // ページの見た目どおりにコピー用テキストを作る：
  // ＊＊＊ などの区切りや韓国語のない行も含め、段落の間の空き具合を空行の数で再現する
  // グループごとに並べ、グループの間には空行を1つ以上入れる
  function layoutLines(ctx) {
    const roots = ctx.roots || [ctx.root];
    const out = [];
    roots.forEach((root, gi) => {
      const lines = layoutRoot({ ...ctx, root });
      if (gi > 0 && lines.length && out.length) lines[0].blanks = Math.max(1, lines[0].blanks);
      out.push(...lines);
    });
    return out;
  }

  function layoutRoot({ root, els, tr, srcs }) {
    const idx = new Map(els.map((e, i) => [e, i]));
    const isBlock = e => {
      const d = getComputedStyle(e).display;
      return d !== 'none' && d !== 'contents' && !d.startsWith('inline');
    };
    const inTranslated = e => { for (const p of idx.keys()) if (p !== e && p.contains(e)) return true; return false; };
    const items = []; // { el, text } または { empty: true }
    for (const e of root.querySelectorAll('*')) {
      if (e.closest('#kztl-host')) continue;
      if (idx.has(e)) {
        const i = idx.get(e);
        items.push({ el: e, text: toPlain(e, tr[i] ?? srcs[i]) });
        continue;
      }
      if (e.tagName === 'IMG') { const ib = illustFor(e); if (ib) items.push({ el: e, text: ib.text, illust: ib }); continue; }
      if (!isBlock(e) || inTranslated(e) || (!/kakao/.test(location.host) && inNonBody(e, root))) continue;
      const hasBlockChild = [...e.children].some(ch => isBlock(ch) && getComputedStyle(ch).display !== 'none');
      if (hasBlockChild) continue;
      const t = (e.innerText || e.textContent || '').replace(/\u00a0/g, ' ').trim();
      if (t && !isReadable(e, true)) continue; // 画面では見えない文字の行は入れない
      if (t) items.push({ el: e, text: t });
      else if (e.tagName !== 'IMG') items.push({ empty: true }); // 空の段落 = 空行
    }
    const lines = items.filter(x => !x.empty);
    if (!lines.length) return [];

    // 画面上の位置が取れるなら、段落の間の空きから空行の数を計算する
    const rects = lines.map(x => x.el.getBoundingClientRect());
    const gaps = [];
    for (let k = 1; k < lines.length; k++) {
      const a = rects[k - 1], b = rects[k];
      gaps.push(a.height > 0 && b.height > 0 && b.top >= a.bottom - 2 ? b.top - a.bottom : null);
    }
    const valid = gaps.filter(g => g != null).sort((x, y) => x - y);
    // 起点：段落ごとに大きく空けて見せるサイト。段落コメントの吹き出し（訳さない）の分の空きは空行にしない
    const qdSpaced = isQidian();
    const useRects = !qdSpaced && valid.length >= Math.max(1, gaps.length * 0.6);
    let g0 = 0, pitch = 1;
    if (useRects) {
      g0 = valid[Math.floor(valid.length / 4)]; // ふつうの段落間の空き（空行のある所より小さい側を採用）
      // 1行の高さ：いちばん低い段落（1行だけの段落）の高さ。取れなければCSSから
      const hs = rects.map(r => r.height).filter(h => h > 0);
      const cs = getComputedStyle(lines[0].el);
      const lh = (hs.length ? Math.min(...hs) : 0) || parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 16) * 1.6;
      // 空行がとても多い話（4分の3以上の間に空行）では、上の値が空行の空きになってしまうので、いちばん小さい空きを使う
      if (g0 - valid[0] >= lh * 0.6) g0 = valid[0];
      pitch = Math.max(8, lh + Math.max(0, g0));
    }

    // 並びどおりに、各行の前に入る空行の数を決める（空の段落の数、または見た目の空き）
    const res = [];
    let li = 0, emptyRun = 0;
    for (const x of items) {
      if (x.empty) { emptyRun++; continue; }
      let blanks = 0;
      if (li > 0) {
        blanks = qdSpaced ? Math.max(1, emptyRun) : emptyRun;
        // 空の段落（空行）があれば、その数より少なくしない
        if (useRects && gaps[li - 1] != null) blanks = Math.max(emptyRun, Math.round((gaps[li - 1] - g0) / pitch));
      }
      res.push({ el: x.el, text: x.text, blanks: Math.min(blanks, 10), illust: x.illust });
      li++; emptyRun = 0;
    }
    return res;
  }

  // 「挿絵あり」の印：自分で付けた話だけ、先頭に入れる（「訳」ボタンの長押しで切り替え。イカ墨ノベルに送る話・保存・コピー）
  const IL_NOTE = '【挿絵あり】';
  const ilKey = () => 'ilmark:' + workKey() + '|' + pageId();
  const ilMarked = () => { try { return !OUT_X && !!GM_getValue(ilKey(), false); } catch { return false; } };
  const ilNotePara = () => ({ html: escHtml(IL_NOTE), text: IL_NOTE, color: 'rgb(150, 150, 150)', ilNote: true });
  function toggleIlMark() {
    if (OUT_X) return; // 日本語に訳すときだけ（イカ墨ノベル用）
    const v = !ilMarked();
    if (v) GM_setValue(ilKey(), true); else GM_deleteValue(ilKey());
    try { ui.ilMark(v); } catch { /* ボタンなし */ }
    try { if (liveData && liveData.key === liveKey() && liveEntries().length) setLast(liveText()); } catch { /* まだ訳していない */ }
    snapLater();
    ui.toast(v ? (EXPORT_OK ? 'この話を「挿絵あり」にしました（保存・コピー・イカ墨ノベルに送る話の最初に入ります）' : 'この話を「挿絵あり」にしました（イカ墨ノベルに送る話の最初に入ります）') : '「挿絵あり」を解除しました', 3000);
  }
  function buildCopy(ctx) {
    const lines = layoutLines(ctx);
    return (ilMarked() ? IL_NOTE + '\n\n' : '') + lines.map((x, k) => (k ? '\n' + '\n'.repeat(x.blanks) : '') + x.text).join('');
  }

  // ---------- 小説リーダー用のデータ（保存したHTMLに埋め込む） ----------
  const escHtml = t => t.replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const INLINE_KEYS = [['fontWeight', 'font-weight'], ['fontStyle', 'font-style'], ['color', 'color'],
    ['backgroundColor', 'background-color'], ['textDecorationLine', 'text-decoration-line'], ['fontSize', 'font-size'],
    ['verticalAlign', 'vertical-align'], ['letterSpacing', 'letter-spacing']];

  // 段落の中身を、装飾をstyle付きのspanにしたHTMLにする（サイトのclassに頼らない形）
  function inlineHtml(el) {
    const walk = (node, base) => {
      let out = '';
      for (const ch of node.childNodes) {
        if (ch.nodeType === 3) { out += escHtml(ch.nodeValue); continue; }
        if (ch.nodeType !== 1) continue;
        const tag = ch.tagName;
        if (tag === 'BR') { out += '<br>'; continue; }
        if (tag === 'SCRIPT' || tag === 'STYLE') continue;
        if (qdBadge(ch)) continue;
        if (onKzNovel() && ch.classList) { // イカ墨ノベルの単語帳の下線・単語メモの印は、原文の装飾として写さない
          if (KZN_SKIP.some(c => ch.classList.contains(c))) continue;
          if (KZN_PLAIN.some(c => ch.classList.contains(c))) { out += walk(ch, base); continue; }
        }
        const cs = getComputedStyle(ch);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (tag === 'IMG') { out += inlineImgHtml(ch); continue; }
        const diff = INLINE_KEYS.filter(([k]) => solid(cs[k]) !== solid(base[k])).map(([k, css]) => `${css}:${solid(cs[k])}`);
        const inner = walk(ch, cs);
        if (!inner.trim()) {
          // 中身のない装飾（黒塗りの箱など）は大きさも含めて残す
          if (cs.backgroundColor && !/rgba\([^)]*,\s*0\)$|transparent/.test(cs.backgroundColor)) {
            out += `<span style="display:inline-block;width:${cs.width};height:${cs.height};background-color:${cs.backgroundColor};vertical-align:${cs.verticalAlign}"></span>`;
          } else out += inner;
          continue;
        }
        out += diff.length ? `<span style="${diff.join(';')}">${inner}</span>` : inner;
      }
      return out;
    };
    return walk(el, getComputedStyle(el)).replace(/\s+/g, ' ').trim();
  }

  function episodeData(ctx) {
    const lines = layoutLines(ctx);
    if (!lines.length) return null;
    // いちばん多い文字色・文字サイズを「ふつう」とみなし、違う段落だけ指定する
    const mode = arr => { const m = new Map(); arr.forEach(v => m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0]; };
    const styles = lines.map(x => getComputedStyle(x.el));
    const baseColor = mode(styles.map(c => solid(c.color)));
    const baseSize = parseFloat(mode(styles.map(c => c.fontSize))) || 16;
    const baseWeight = mode(styles.map(c => c.fontWeight)), baseStyle = mode(styles.map(c => c.fontStyle));
    const lineEls = lines.map(x => x.el);
    const paras = [];
    lines.forEach((x, k) => {
      for (let b = 0; b < x.blanks; b++) paras.push({ blank: true });
      if (x.illust) { paras.push({ html: x.illust.html, text: x.text, align: 'center' }); return; } // 挿絵の訳（色もそのまま）
      const cs = styles[k];
      let html = inlineHtml(x.el);
      const wrap = [];
      if (cs.fontWeight !== baseWeight) wrap.push('font-weight:' + cs.fontWeight);
      if (cs.fontStyle !== baseStyle) wrap.push('font-style:' + cs.fontStyle);
      if (cs.textDecorationLine && cs.textDecorationLine !== 'none') wrap.push('text-decoration-line:' + cs.textDecorationLine);
      if (wrap.length) html = `<span style="${wrap.join(';')}">${html}</span>`;
      const para = { html, text: x.text };
      const al = cs.textAlign === 'start' || cs.textAlign === 'justify' ? 'left' : cs.textAlign === 'end' ? 'right' : cs.textAlign;
      if (al && al !== 'left') para.align = al;
      if (solid(cs.color) !== baseColor) para.color = solid(cs.color);
      const ratio = (parseFloat(cs.fontSize) || baseSize) / baseSize;
      if (Math.abs(ratio - 1) > 0.05) para.sizeRatio = Math.round(ratio * 100) / 100;
      const bx = boxOf(x.el, lineEls);
      if (bx) para.box = bx;
      paras.push(para);
    });
    boxFillBlanks(paras);
    if (ilMarked()) paras.unshift(ilNotePara(), { blank: true });
    return { v: 1, title: pageTitle().replace(/\s+/g, ' ').trim(), source: location.href, baseSize, paras };
  }
  async function translate(force) {
    if (busy) return;
    if (OUT_X && curLang() === OUT_LANG) return ui.toast(OUT_ZH ? '此页面已经是中文' : 'This page is already in English');
    const el = findBody();
    ui.open();
    if (!el) return ui.status('本文が見つかりません。拡張メニューの「本文エリアを手動で選ぶ」を使ってください');
    await prepBodies(cfg(), [el]);
    const paras = el.innerText.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const src = paras.join('\n\n');
    const key = tagged('cache:' + hash(pageLoc() + src));

    const cached = !force && GM_getValue(key);
    if (cached) { const cc = cleanBlock(cached); ui.render(cc); setLast(cc); return ui.status(`保存済みの${provName()}版の訳を表示中`); }

    const c = cfg();
    if (!c.key) { ui.status('APIキーを設定してください'); return ui.settings(true, 'novel'); }

    const chunks = makeChunks(paras.map(p => p.length), chunkOf(c), c.quickStart);
    const whole = chunks.length > 1 && src.length <= 30000 ? src : '';
    const par = Math.max(1, +c.parallel || 1);

    setBusy(true);
    const out = new Array(chunks.length).fill(null);
    let finished = 0, blocked = 0;
    ui.render('');
    ui.status(`本文${src.length}字・${paras.length}段落 / 翻訳中 0 / ${chunks.length}`);
    const doChunk = async k => {
      const ref = par > 1 ? (k ? out[0] : '') : out.slice(0, k).join('\n\n');
      const user = buildUser(c, whole, ref, par > 1 ? 'この話の冒頭の訳文' : '直前までの訳文の末尾',
        chunks[k].map(i => paras[i]).join('\n\n'));
      user.keepCache = chunks.length > 1; // 分けて送るときだけ共通部分をキャッシュに残す（2回目以降が95%引き）
      try {
        const onText = part => {
          if (out.slice(0, k).some(t => t == null)) return; // 前の塊が終わっていなければ表示しない
          ui.render([...out.slice(0, k), part].join('\n\n'));
        };
        out[k] = cleanBlock(await withRetry(m => llm(c, sys(), user, m, onText), modelList(c),
          (...a) => ui.status(waitMsg(...a)))).trim();
      } catch (e) {
        if (!/^BLOCKED/.test(e.message)) throw e;
        const orig = chunks[k].map(i => paras[i]).join('\n\n');
        // 途中で止められたときは、そこまでの訳のあとに原文を付ける（訳が途中で消えて気づかないのを防ぐ）
        const partial = e.partial ? cleanBlock(e.partial).trim() : '';
        out[k] = partial ? partial + '\n\n' + trUI('（ここから先はGoogleの安全フィルターで止められました。以下は原文）') + '\n\n' + orig : orig;
        blocked += chunks[k].length;
      }
      finished++;
      const prefix = [];
      for (const t of out) { if (t == null) break; prefix.push(t); }
      ui.render(prefix.join('\n\n'));
      setLast(prefix.join('\n\n'));
      ui.status(`本文${src.length}字・${paras.length}段落 / 翻訳中 ${finished} / ${chunks.length}`);
    };
    try {
      await doChunk(0);
      await pool(par, chunks.length - 1, i => doChunk(i + 1));
      GM_setValue(key, out.join('\n\n'));
      saveTail(out.join('\n\n'));
      updateSheet(c, src, out.join('\n\n'));
      ui.status(blocked ? `完了（${blocked}段落はブロックされ原文のまま）` : `完了（${paras.length}段落 / ${chunks.length}回）`);
    } catch (e) {
      ui.status('エラー: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  // ---------- 元のページに上書き ----------
  const applied = new Map(); // 要素 → 元のHTML
  let inPlaceOn = false;

  function collectParas(root) {
    const set = new Set();
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (!ko(n.nodeValue)) continue;
      const b = n.parentElement.closest('p,div,li,h1,h2,h3,h4,h5,h6,blockquote,td,dd');
      if (b && root.contains(b) && !b.closest('#kztl-host')) set.add(b);
    }
    const list = [...set];
    return list.filter(el => !list.some(o => o !== el && el.contains(o)));
  }

  // モデルが「原文 -> 訳文」や原文の繰り返しを返したときに原文部分を取り除く
  function clean(t, src = '') {
    if (t == null) return t;
    t = stripGloss(dropBrokenTags(t.trim()));
    if (src && t.startsWith(src) && t.length > src.length) t = t.slice(src.length).replace(/^\s*(?:->|→|⇒|=>)?\s*/, '');
    const parts = t.split(/\s*(?:->|→|⇒)\s*/);
    if (parts.length > 1 && (curLang() === 'ko' ? ko(parts[0]) > 0 : leftIn(parts[0]) > 0)) {
      const rest = parts.slice(1).join(' → ');
      if (ko(rest) < ko(parts[0]) / 2) t = rest.trim();
    }
    return t;
  }
  // 崩れた装飾の目印（<2/ や </t3 など）は文字として出さずに消す。正しい目印・<3 のような顔文字・<スキル> のようなかっこは残す
  function dropBrokenTags(t) {
    return String(t).replace(/<\/?t?\d{1,3}\/?>?/g, m => (/^<\/?t\d+\/?>$/.test(m) || !/[t\/]/.test(m) ? m : ''));
  }
  // 「韓国語（日本語訳）」の形で返ってきたら訳の部分だけ残す
  const KO_GLOSS = /((?:[\u4E00-\u9FFF](?=[\uAC00-\uD7A3]))?[\uAC00-\uD7A3][\uAC00-\uD7A3\u3130-\u318F0-9A-Za-z\s.,!?~·…'"\-]*?)\s*[（(]([^）)\uAC00-\uD7A3]+)[）)]/g;
  const stripGloss = t => t.replace(KO_GLOSS, (m, kor, ja) => (ko(kor) ? ja.trim() : m));
  const cleanBlock = text => text.split(/\n\s*\n/).map(p => clean(p)).join('\n\n');

  // 語り手：訳の最初の1行「[[語り手]] 名前」を読んで覚え（このページの間だけ）、訳からは消す
  let narrNow = { name: '', href: '' };
  function takeNarrator(text) {
    text = String(text || '');
    const m = text.match(/\[\[語り手\]\]\s*([^\n\[]*)/);
    if (m) {
      const name = m[1].replace(/[「」『』"“”]/g, '').trim();
      if (name && !/^[?？]+$/.test(name)) narrNow = { name, href: location.href };
    }
    // 名前だけ消す（同じ行に続けて書かれた「[[1]] 訳…」は消さない）
    return text.replace(/\[\[語り手\]\][^\n\[]*\n?/g, '');
  }
  // 語り手の、作品メモに書いてある「나」の一人称（「나=俺／저=私」→ 俺、「俺」だけ → 俺。はっきりしないときは空）
  function narratorPron() {
    if (!narrNow.name || narrNow.href !== location.href) return '';
    const nm = narrNow.name;
    for (const line of sheetPlain(getSheet()).split('\n')) {
      const f = line.split(/[｜|]/);
      if (f.length < 3) continue;
      const eq = f[0].split(/[=＝]/);
      const orig = (eq[0] || '').trim(), tr = (eq[1] || '').trim();
      if (!orig || !tr) continue;
      const hit = orig === nm || tr === nm || (tr.length >= 2 && (nm.includes(tr) || tr.includes(nm)));
      if (!hit) continue;
      const fp = f[2].trim();
      const na = fp.match(/나\s*[=＝]\s*([^／/、,\s（(）)]+)/);
      if (na) return na[1];
      const bare = fp.replace(/[（(][^）)]*[）)]/g, '').trim();
      return /^[^、,／/\s]+$/.test(bare) ? bare : '';
    }
    return '';
  }

  function parseNum(text) {
    const m = new Map();
    // 全角で書かれた番号（［［１］］）も読む
    text = String(text || '').replace(/［［\s*([0-9０-９]+)\s*］］/g, (_, d) => `[[${d.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))}]]`);
    text = takeNarrator(text);
    for (const x of text.matchAll(/\[\[(\d+)\]\]\s*([\s\S]*?)(?=\s*\[\[\d+\]\]|\s*$)/g)) m.set(+x[1], x[2].trim());
    return m;
  }
  // 途中で止められた訳の、止められた段落の番号（最後の番号）
  const cutNum = t => { const m = parseNum(t || ''); return m.size ? Math.max(...m.keys()) : 1; };

  // ---------- 装飾（太字・斜体・取り消し線・色など）の保持 ----------
  const TAG_RE = /<\/?t\d+\/?>/g;
  const stripTags = t => (t == null ? t : t.replace(TAG_RE, ''));
  const tplMap = new WeakMap(); // 段落要素 → { 番号: 元の装飾要素 }
  const STYLE_KEYS = ['fontWeight', 'fontStyle', 'color', 'backgroundColor', 'fontSize', 'fontFamily', 'textDecorationLine', 'verticalAlign'];

  // 段落を「<t1>太字</t1>」のような目印付きテキストにする。見た目が親と同じだけの<span>などは目印にしない
  // 画面で読める文字か：透明・背景と同じ色・極小の文字・画面の横の外にある文字は、見えないので記録しない
  function colorDist(a, b) {
    const p = v => {
      const h = String(v).match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (h) { const x = h[1].length === 3 ? h[1].split('').map(c => c + c) : h[1].match(/../g); return x.map(c => parseInt(c, 16)); }
      return (String(v).match(/[\d.]+/g) || []).map(Number);
    };
    const x = p(a), y = p(b);
    if (x.length < 3 || y.length < 3) return 999;
    return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]);
  }
  function isReadable(el, strict) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (cs.fontSize && parseFloat(cs.fontSize) < 5) return false;
    const a = (String(cs.color).match(/rgba\([^)]*,\s*([\d.]+)\)/) || [])[1];
    if (a != null && +a < 0.1) return false;
    if (cs.color && colorDist(solid(cs.color), pageBackground(el)) < 12) return false;
    if (!strict) return true;
    // 行としての判定：画面の横の外に置かれた文字や、重ねて透明にした文字も除く
    const r = el.getBoundingClientRect(), vw = el.ownerDocument.defaultView || window;
    if (r.width && (r.right < -5 || r.left > vw.innerWidth + 5)) return false;
    let op = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement || (e.getRootNode() && e.getRootNode().host)) {
      const o = getComputedStyle(e).opacity;
      if (o !== '') op *= +o;
    }
    return op >= 0.05;
  }

  function serialize(el) {
    const tpl = {};
    let count = 0;
    const walk = node => {
      let out = '';
      for (const ch of node.childNodes) {
        if (ch.nodeType === 3) { out += ch.nodeValue; continue; }
        if (ch.nodeType !== 1) continue;
        const tag = ch.tagName;
        if (tag === 'BR' || tag === 'WBR') { out += ' '; continue; }
        if (tag === 'SCRIPT' || tag === 'STYLE') continue;
        if (qdBadge(ch)) continue;
        // イカ墨ノベルの単語帳の下線（.kw）は装飾ではないので、ただの文字として送る。単語メモの印は訳す文字に入れない
        if (onKzNovel() && ch.classList) {
          if (KZN_SKIP.some(c => ch.classList.contains(c))) continue;
          if (KZN_PLAIN.some(c => ch.classList.contains(c))) { out += walk(ch); continue; }
        }
        const cs = getComputedStyle(ch);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (!isReadable(ch) || (cs.opacity !== '' && +cs.opacity === 0)) continue; // 見えない文字は入れない
        const ps = getComputedStyle(ch.parentElement);
        const styled = tag === 'IMG' || tag === 'A' || STYLE_KEYS.some(k => cs[k] !== ps[k]);
        if (!styled) { out += walk(ch); continue; }
        const n = ++count;
        tpl[n] = ch;
        const inner = walk(ch);
        out += inner.trim() ? `<t${n}>${inner}</t${n}>` : `<t${n}/>`;
      }
      return out;
    };
    // Ridiなどの見えない透かし文字は開くたびに変わることがあるので、訳の記録と照らし合わせる前に消す
    let text = walk(el).replace(WM_RE, '').replace(/\s+/g, ' ').trim();
    // 1文字ずつ装飾されている演出などで目印が多すぎると訳が崩れるので、その段落は装飾なしで訳す
    if (count > 12) { text = stripTags(text); count = 0; }
    if (count) tplMap.set(el, tpl); else tplMap.delete(el);
    return text;
  }

  // 文の中の小さな画像（絵文字・アイコン）は、画像のアドレスを参照して表示する（画像のデータ自体は保存しない）
  function inlineImgHtml(img) {
    const r = img.getBoundingClientRect ? img.getBoundingClientRect() : { height: 0 };
    // 設定で「代わりに入れる文字」を決めていれば、小さな画像はその文字（絵文字など）にする
    const ch = (cfg().imgChar || '').trim();
    if (ch && !(r.height && r.height > 64)) return escHtml(img.alt || ch);
    const src = img.currentSrc || img.src || '';
    if (!/^https?:/i.test(src) || (r.height && r.height > 64)) return img.alt ? escHtml(img.alt) : '■■■';
    return `<img src="${escHtml(src)}" alt="${escHtml(img.alt || '')}" style="height:1.2em;width:auto;vertical-align:-0.2em">`;
  }

  // コピー用の文字列：中身のない装飾（黒塗り・伏せ字のブロックなど）は ■■■ にして残す。画像は代替テキスト
  function toPlain(el, t) {
    if (t == null) return t;
    const tpl = tplMap.get(el) || {};
    return t.replace(/<t(\d+)\/>/g, (m, n) => {
      const src = tpl[n];
      if (src && src.tagName === 'IMG' && src.alt) return src.alt;
      return '■■■';
    }).replace(TAG_RE, '');
  }

  // 目印付きの訳文から、元の装飾要素を複製して段落を組み立て直す
  function rebuild(el, t) {
    const tpl = tplMap.get(el);
    if (!tpl || !/<\/?t\d+\/?>/.test(t)) { el.textContent = stripTags(t); return; }
    const frag = document.createDocumentFragment();
    const stack = [{ node: frag, n: 0 }];
    const re = /<(\/?)t(\d+)(\/?)>/g;
    let last = 0, m;
    while ((m = re.exec(t))) {
      const top = stack[stack.length - 1].node;
      if (m.index > last) top.append(t.slice(last, m.index));
      last = re.lastIndex;
      const n = +m[2], src = tpl[n];
      if (!src) continue;
      if (m[3]) { top.append(src.cloneNode(true)); continue; }
      if (!m[1]) {
        const c = src.cloneNode(false);
        top.append(c);
        stack.push({ node: c, n });
      } else {
        let idx = -1;
        for (let j = stack.length - 1; j > 0; j--) if (stack[j].n === n) { idx = j; break; }
        if (idx > 0) stack.length = idx;
      }
    }
    stack[stack.length - 1].node.append(t.slice(last));
    el.replaceChildren(frag);
  }

  // ---------- 訳文の漢字を日本の字形で表示 ----------
  // 韓国のサイトは韓国語用フォントなので、漢字だけ韓国風の形になる。訳した部分の漢字・かなだけ日本語フォントに切り替える
  const JA_RANGE = 'U+3000-30FF, U+3190-319F, U+31F0-31FF, U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF, U+FF00-FFEF';
  const JA_SERIF = ['Hiragino Mincho ProN', 'HiraMinProN-W3', 'Yu Mincho', 'YuMincho', 'Noto Serif CJK JP', 'NotoSerifCJKjp-Regular', 'Noto Serif JP', 'Source Han Serif JP', 'SourceHanSerifJP-Regular', 'MS PMincho'];
  const JA_SANS = ['Hiragino Sans', 'HiraginoSans-W3', 'Hiragino Kaku Gothic ProN', 'HiraKakuProN-W3', 'Yu Gothic', 'YuGothic', 'Noto Sans CJK JP', 'NotoSansCJKjp-Regular', 'Noto Sans JP', 'Source Han Sans JP', 'SourceHanSansJP-Regular', 'Meiryo'];
  let jaStyleDone = false;
  function jaStyle() {
    if (jaStyleDone) return; jaStyleDone = true;
    const face = (name, list) => `@font-face { font-family: "${name}"; src: ${list.map(n => `local("${n}")`).join(', ')}; unicode-range: ${JA_RANGE}; }`;
    const st = document.createElement('style');
    st.id = 'kztl-ja-font';
    st.textContent = face('kzja-serif', JA_SERIF) + '\n' + face('kzja-sans', JA_SANS);
    (document.head || document.documentElement).appendChild(st);
  }
  const jaOrig = new Map();
  const isSerif = ff => {
    const first = String(ff || '').split(',')[0];
    return /(serif|明朝|명조|바탕|batang|myeongjo|mincho|song)/i.test(first) && !/(sans|gothic|고딕|돋움|dotum|gulim|굴림)/i.test(first);
  };
  function markJa(el) {
    if (!el || !el.isConnected || cfg().jaFont === false || OUT_X) return;
    jaStyle();
    const one = e => {
      if (jaOrig.has(e)) return;
      const ff = getComputedStyle(e).fontFamily || '';
      if (/kzja-/.test(ff)) return;
      jaOrig.set(e, { lang: e.getAttribute('lang'), ff: e.style.fontFamily });
      e.setAttribute('lang', 'ja');
      // サイトの韓国語フォントは後ろに回さない（漢字の一部だけ韓国フォントで混ざるのを防ぐ）。lang="ja" で端末の日本語フォントが選ばれる
      const serif = isSerif(ff);
      e.style.setProperty('font-family', serif ? '"kzja-serif", "Noto Serif CJK JP", "Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif' : '"kzja-sans", "Noto Sans CJK JP", "Noto Sans JP", "Hiragino Sans", "Yu Gothic", sans-serif', 'important');
    };
    one(el);
    // 中の装飾で別のフォントが指定されている部分も
    for (const d of el.querySelectorAll('*')) {
      if (d.parentElement && getComputedStyle(d).fontFamily !== getComputedStyle(d.parentElement).fontFamily) one(d);
    }
  }
  function unmarkJa() {
    for (const [e, o] of jaOrig) {
      if (!e.isConnected) continue;
      if (o.lang == null) e.removeAttribute('lang'); else e.setAttribute('lang', o.lang);
      e.style.removeProperty('font-family'); if (o.ff) e.style.fontFamily = o.ff;
    }
    jaOrig.clear();
  }

  // ---------- 対訳表示：訳の段落の下に原文を小さく並べる ----------
  // 原文は data-kztl-src に入れて CSS の ::after で見せるだけ（ページの中身は増やさない）。保存・コピー・イカ墨ノベルには入らない
  const WM_RE = /[\u200B\u2060-\u2064\uFEFF]/g; // Ridiなどが本文に入れる見えない透かし文字
  const noWm = s => String(s == null ? '' : s).replace(WM_RE, '');
  let biliStyleDone = false;
  function biliStyle() {
    if (biliStyleDone) return; biliStyleDone = true;
    const st = document.createElement('style');
    st.id = 'kztl-bili';
    st.textContent = 'html.kztl-bi [data-kztl-src]::after{content:attr(data-kztl-src);display:block;white-space:pre-wrap;'
      + 'font-size:.8em;line-height:1.6;font-weight:normal;font-style:normal;text-indent:0;text-align:left;letter-spacing:normal;'
      + 'opacity:.55;border-left:2px solid currentColor;padding:.1em 0 .1em .7em;margin:.35em 0 .5em;}'
      // 両端揃えのサイト（Ridiなど）は日本語の文字の間が空いて見えるので、対訳表示中だけ左揃えにする
      + 'html.kztl-bi [data-kztl-just]{text-align:start!important;}';
    (document.head || document.documentElement).appendChild(st);
  }
  const biliOn = () => { try { return !!cfg().bili; } catch { return false; } };
  function syncBili() {
    const on = biliOn();
    if (on) biliStyle();
    document.documentElement.classList.toggle('kztl-bi', on);
  }
  function setSrcAttr(el, src) {
    const s = noWm(src).trim();
    if (!s || !/\p{L}/u.test(s)) return;
    el.setAttribute('data-kztl-src', s);
    try { if (getComputedStyle(el).textAlign === 'justify') el.setAttribute('data-kztl-just', ''); } catch { /* 測れない */ }
  }
  // 位置や大きさを測るあいだだけ原文を隠す（保存・イカ墨ノベル用の空行や囲みの判定が変わらないように）
  const biliOff = fn => function (...a) {
    const h = document.documentElement, on = h.classList.contains('kztl-bi');
    if (on) h.classList.remove('kztl-bi');
    try { return fn.apply(this, a); } finally { if (on) h.classList.add('kztl-bi'); }
  };

  function applyTr(els, tr) {
    els.forEach((el, i) => {
      if (tr[i] == null || !el.isConnected) return;
      if (!applied.has(el)) { applied.set(el, el.innerHTML); setSrcAttr(el, el.textContent); }
      rebuild(el, tr[i]);
      el.setAttribute('data-kztl-tr', ''); // 訳文を表示中の印（ページ側が編集前に確認できるように）
      markJa(el);
    });
    if (!applied.size) return; // まだ1段落も訳せていないときは「原」にしない
    inPlaceOn = true;
    ui.fabLabel('原');
    startKeep();
  }

  function restore() {
    stopLive();
    clearOverlays();
    restoreText();
    unmarkJa();
    for (const [el, html] of applied) if (el.isConnected) { el.innerHTML = html; el.removeAttribute('data-kztl-tr'); el.removeAttribute('data-kztl-src'); el.removeAttribute('data-kztl-just'); }
    applied.clear();
    inPlaceOn = false;
    ui.fabLabel('訳');
    stopKeep();
  }

  // ---------- 訳の表示を保つ（数秒ごとに本文を描き直すサイト向け：晋江など）----------
  // 訳を表示中にサイトが本文を元に戻したら、段落ごとの訳の記録からすぐ入れ直す（料金なし）。「原」を押すと止まる
  let keep = null, keepBusy = false;
  function startKeep() {
    if (keep && keep.id === pageId()) return;
    stopKeep();
    const id = pageId();
    const obs = new MutationObserver(recs => {
      if (busy || keepBusy || !keep || pageId() !== id) return;
      // 本文の中で何か変わったときだけ（広告や時計など本文の外の変化は無視）
      const roots = keep.roots || [];
      const inBody = !roots.length || roots.some(r => !r.isConnected) ||
        recs.some(m => roots.some(r => r.contains(m.target)));
      if (inBody) reapplyKeep();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    keep = { id, obs, roots: null, visionAt: 0 };
  }
  function stopKeep() { if (keep) keep.obs.disconnect(); keep = null; }
  async function reapplyKeep() {
    if (!keep || keepBusy || busy) return;
    keepBusy = true;
    try {
      for (const el of [...applied.keys()]) if (!el.isConnected) applied.delete(el); // 描き直しで消えた要素の記録は捨てる
      const roots = findBodies();
      if (!roots.length) return;
      keep.roots = roots;
      if (roots.reduce((a, r) => a + koNodes(r), 0) < 4) return; // 原文がほぼ無い＝訳を表示中のまま
      await prepBodies(cfg(), roots, true);
      const els = roots.flatMap(r => collectParas(r).filter(el => !inNonBody(el, r) && !isUiWord(el.textContent)));
      const srcs = els.map(serialize);
      const pm = getParaMap();
      const tr = srcs.map(x => (pm[x] != null ? pm[x] : null));
      if (!tr.some(t => t != null)) return;
      applyTr(els, tr);
      copyCtx = { roots, els, tr, srcs, href: pageId() };
      setLast(tr.map((t, i) => toPlain(els[i], t ?? srcs[i])).join('\n\n'));
    } catch { /* 入れ直せなくても次の変化でまた試す */ } finally {
      // 自分で書き換えた分の通知は無視する
      setTimeout(() => { keepBusy = false; }, 0);
    }
  }

  // 訳と原文の組み合わせがずれていそうか（「그래.」のような短い行の訳に隣の段落の訳が入った、長い段落に一言だけの訳が付いた）
  // 韓国語→日本語のときだけ。長さがふつうではありえないほど違うときだけ「ずれ」とみなす
  const oddLen = (t, src) => {
    if (t == null || src == null || OUT_X || curLang() !== 'ko') return false;
    const n = x => String(stripTags(String(x))).replace(/\s+/g, '').length;
    const a = n(src), b = n(t), h = ko(src);
    if (!a || !b) return false;
    const words = String(stripTags(String(src))).trim().split(/\s+/).length; // 「ㅋㅋㅋㅋ」のような繰り返しは、短く訳しても正しいので見ない
    return b > a * 4 + 20 || (h >= 15 && words >= 4 && b < h * 0.3);
  };
  // 地の文の一人称（作品メモに「地の文=俺」の行があるときだけ。「나=俺｜用語｜…」の行でもよい）
  // 「地の文=俺（ユ・サンア視点の回は私）」のように例外が書いてあるときは、その文をそのまま最優先で伝えるだけにして、自動の訳し直しはしない
  let narrMemo = { at: 0, v: null };
  function narrInfo() {
    if (OUT_X || curLang() !== 'ko') return { pron: '', line: '', strict: false };
    const now = Date.now();
    if (narrMemo.v && now - narrMemo.at < 2000) return narrMemo.v;
    let v = { pron: '', line: '', strict: false };
    try {
      const sh = sheetPlain(getSheet());
      let m = sh.match(/^\s*地の文\s*[=＝]\s*(.+)$/m);
      if (m) {
        const rest = m[1].trim();
        const p = rest.match(/^[^｜|\s（(、,／/]+/);
        v = { pron: p ? p[0] : '', line: rest, strict: !!p && p[0] === rest };
      } else if ((m = sh.match(/^\s*나\s*[=＝]\s*([^｜|\s／/（(、,]+)\s*[｜|]\s*用語/m))) {
        v = { pron: m[1].trim(), line: m[1].trim(), strict: true };
      }
    } catch { }
    narrMemo = { at: now, v };
    return v;
  }
  // 確かめるときの地の文の一人称：「地の文=俺」があればそれ。例外つきの書き方なら確かめない。なければ、Geminiが書いた語り手のメモの一人称
  const narrPron = () => { const i = narrInfo(); if (i.strict) return i.pron; if (i.line) return ''; return narratorPron(); };
  const NARR_SRC = /(^|[^가-힣])(나는|나도|나를|나의|나만|나와|나에게|나한테|내가|내게|내\s)/;
  // 台詞・メッセージで始まる文は地の文ではない（【】［］〈〉《》〔〕などの、人外・システムの台詞も）
  const QUOTE_START = /^\s*[“"「『‘'—–【［\[〈《〔<＜(（]/;
  // 地の文で原文が「나는／내가…」なのに、訳が「私」で決めた一人称がない
  const pronounOff = (t, src) => {
    const n = narrPron();
    if (!n || n === '私' || t == null || !src) return false;
    const so = stripTags(String(src));
    if (QUOTE_START.test(so) || !NARR_SRC.test(so)) return false;
    const x = stripTags(String(t));
    return /私(?![的立服用生物])/.test(x) && !x.includes(n);
  };
  // 日本語にくっついた韓国語が1文字だけ漏れた（「だろうか있」）。韓国語→日本語のときだけ。原文の文字化けを写したものは見ない
  const JA_KO = /[\u3040-\u30FF\u4E00-\u9FFF][\uAC00-\uD7A3]|[\uAC00-\uD7A3][\u3040-\u30FF\u4E00-\u9FFF]/;
  const strayKo = (t, src) => t != null && !OUT_X && curLang() === 'ko' && JA_KO.test(stripTags(String(src ? dropGlitch(t, src) : t)));
  // 前の訳より今度の訳のほうがよいか（韓国語が少ない、または同じでずれ・1文字の漏れが直った）
  const betterTr = (t, old, src) => old == null || leftIn(t, src) < leftIn(old, src) || (leftIn(t, src) <= leftIn(old, src) && ((oddLen(old, src) && !oddLen(t, src)) || (strayKo(old, src) && !strayKo(t, src) && !oddLen(t, src)) || (pronounOff(old, src) && !pronounOff(t, src) && !oddLen(t, src)) || (glossOff(old, src) && !glossOff(t, src) && !oddLen(t, src) && !strayKo(t, src) && !pronounOff(t, src)) || (boxOff(old, src) && !boxOff(t, src) && !strayKo(t, src))));
  // 韓国語が残っている（または訳が抜けた・ずれた・1文字漏れた）段落か
  const needsFix = (t, src) => t == null || leftIn(t, src) > 0 || oddLen(t, src) || strayKo(t, src) || pronounOff(t, src) || !!glossOff(t, src) || boxOff(t, src);
  // 直したい理由（お知らせと印に出す）
  const fixWhy = (t, src) => t == null ? '訳なし' : leftIn(t, src) > 0 ? L().name : strayKo(t, src) ? '1文字漏れ' : oddLen(t, src) ? '長さ' : pronounOff(t, src) ? '一人称' : glossOff(t, src) ? '用語' : boxOff(t, src) ? '伏せ字' : '';
  // 「◯段落は韓国語のまま」：理由がみんな韓国語・訳なしならそのまま。ほかの理由があれば中身を書く（例：直したい段落9個：一人称7・長さ2）
  function badMsg(tr, srcs) {
    const cnt = {};
    let n = 0;
    tr.forEach((t, i) => { const w = fixWhy(t, srcs[i]); if (w) { n++; cnt[w] = (cnt[w] || 0) + 1; } });
    const other = Object.keys(cnt).filter(k => k !== L().name && k !== '訳なし');
    if (!other.length) return `${n}段落は${L().name}のまま`;
    return `直したい段落${n}個：` + Object.entries(cnt).map(([k, v]) => `${k === '訳なし' ? '訳なし' : k === L().name ? k + 'のまま' : k}${v}`).join('・');
  }
  // 直したい段落に印（オレンジの点線）。押すと理由が出る
  function markBad(els, tr, srcs) {
    for (const e of document.querySelectorAll('[data-kztl-why]')) { e.removeAttribute('data-kztl-why'); e.style.outline = ''; e.removeAttribute('title'); }
    els.forEach((e, i) => {
      const w = fixWhy(tr[i], srcs[i]);
      if (!w || !e.isConnected) return;
      e.dataset.kztlWhy = w; e.title = '直したい理由：' + (w === '長さ' ? '訳の長さが原文と合わない（抜け・ずれかも）' : w === '一人称' ? '地の文の一人称がメモと違う' : w === '用語' ? '用語集の訳語が入っていない（' + glossOff(tr[i], srcs[i]) + '）' : w === '伏せ字' ? '原文の□（消えた字）が、訳では補われている' : w === '1文字漏れ' ? '韓国語が1文字まじっている' : w === '訳なし' ? '訳がない' : L().name + 'が残っている');
      e.style.outline = '2px dotted #e8913a'; e.style.outlineOffset = '2px';
    });
  }

  // 1回目の送信で、まとめて訳せなかったときの理由（お知らせに出す）
  let chunkFail = null;
  // Geminiが途中で止めた・通信が切れたときの理由（日本語で）
  const stopWhy = m => /RECITATION/.test(m) ? '途中で止められた：既存の本の文章に似ているとGeminiが判断（RECITATION）'
    : /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(m) ? '途中で止められた：Geminiの安全フィルター（' + m.replace(/^BLOCKED:\s*/, '') + '）'
    : /refusal \(copyright\)/.test(m) ? 'Claudeに断られた（著作権が理由）'
    : /refusal/.test(m) ? 'Claudeに断られた（Geminiのキーも入れておくと、断られた部分だけGeminiで訳します）'
    : /^CUT/.test(m) ? '途中で通信が切れた（' + m.replace(/^CUT:\s*/, '') + '）。届いた所までは使いました'
    : '途中で止められた（' + m.replace(/^BLOCKED:\s*/, '') + '）';
  const failWhy = () => chunkFail ? (chunkFail.label ? chunkFail.label : chunkFail.err ? 'エラー: ' + chunkFail.err : `返事が読み取れなかった：「${chunkFail.head.replace(/\s+/g, ' ').slice(0, 60)}」`) : '';
  // 韓国語が残った段落だけ、小さく分けて最大2回まで訳し直す
  async function fixLeftovers(c, els, srcs, tr, whole, ref, skip) {
    let err = null;
    for (let round = 1; round <= 2; round++) {
      const redo = srcs.map((_, i) => i).filter(i => !skip.has(i) && needsFix(tr[i], srcs[i]));
      if (!redo.length) break;
      // ほとんど訳せていない（1回目の送信が失敗した）とき：「残り」の直しではなく、訳せなかった所をふつうにもう一度訳す。
      // 小さく分けて毎回原文全体を付けると、全文を何回も送ることになり高くつくので、ふつうの大きさで、原文全体は付けずに送る
      const big = redo.length >= 30 && redo.length >= srcs.length * 0.5;
      if (big) {
        const why = failWhy();
        if (round > 1) { ui.toast(`訳せない段落が${redo.length}個残りました${why ? '（' + why + '）' : ''}。時間をおいて「その段落だけ直す」を試してください`, 10000); break; }
        ui.toast(`1回目の送信で${redo.length}段落が訳せなかったので、もう一度送ります${why ? '（' + why + '）' : ''}`, 8000);
        const groups = makeChunks(redo.map(i => srcs[i].length), chunkOf(c), false).map(g => g.map(j => redo[j]));
        for (const ids of groups) {
          const done = tr.map((t, i) => (t != null && !needsFix(t, srcs[i]) && i < ids[0] ? stripTags(t) : null)).filter(t => t != null);
          const user = buildUser(c, '', done.slice(-8).join('\n\n'), '直前までの訳文の末尾', ids.map(i => `[[${i + 1}]] ${srcs[i]}`).join('\n\n'));
          try {
            const res = await withRetry(mm => llm(c, sysNum(), user, mm), modelList(c), (...a) => ui.toast(waitMsg(...a)));
            const m = parseNum(res);
            const got = ids.filter(i => m.has(i + 1)).length;
            if (got < ids.length * 0.5) chunkFail = { err: '', head: String(res || '') };
            for (const i of ids) if (m.has(i + 1)) { const t = clean(m.get(i + 1), srcs[i]); if (t && betterTr(t, tr[i], srcs[i])) tr[i] = t; }
          } catch (e) { err = e; chunkFail = { err: e.message, head: '' }; }
          applyTr(els, tr);
        }
        continue;
      }
      const onlyKo = redo.every(i => { const w = fixWhy(tr[i], srcs[i]); return w === L().name || w === '訳なし'; });
      ui.toast(onlyKo ? `${L().name}が残った${redo.length}段落を自動で訳し直し中…${round > 1 ? '（2回目）' : ''}` : `直したい${redo.length}段落を自動で訳し直し中（${badMsg(redo.map(i => tr[i]), redo.map(i => srcs[i])).replace(/^直したい段落\d+個：/, '')}）…${round > 1 ? '（2回目）' : ''}`);
      const groups = makeChunks(redo.map(i => srcs[i].length), Math.min(chunkOf(c), 3000)).map(g => g.map(j => redo[j]));
      await pool(Math.max(1, +c.parallel || 1), groups.length, async g => {
        const ids = groups[g];
        // 直す段落が少ないときは、原文全体の代わりに前後の段落だけを付ける（同じ文脈で、送る量を減らす）
        let w = whole, r = ref, rl = 'この話の冒頭の訳文', wl = '';
        try {
          if (whole) {
            const near = new Set();
            for (const i of ids) {
              for (let j = i - 1, n = 0; j >= 0 && n < 500 && i - j <= 8; j--) { near.add(j); n += srcs[j].length; }
              near.add(i);
              for (let j = i + 1, n = 0; j < srcs.length && n < 500 && j - i <= 8; j++) { near.add(j); n += srcs[j].length; }
            }
            const idx = [...near].sort((a, b) => a - b);
            const ctxSrc = idx.map(j => srcs[j]).join('\n\n');
            if (ctxSrc.length < whole.length * 0.7) {
              w = ctxSrc; wl = '直す段落の前後の原文';
              const done = idx.filter(j => !ids.includes(j) && tr[j] != null && !needsFix(tr[j], srcs[j])).map(j => stripTags(tr[j]));
              if (done.length) { r = done.join('\n\n'); rl = '前後の段落の訳文'; }
            }
          }
        } catch { w = whole; r = ref; rl = 'この話の冒頭の訳文'; wl = ''; }
        const user = buildUser(c, w, r, rl, ids.map(i => `[[${i + 1}]] ${srcs[i]}`).join('\n\n'), wl);
        user.msg += OUT_ZH ? `\n\n（注意：上次这些段落以${LZ().name}返回。请务必在每个段落开头加上 [[编号]]，全部译成中文，不要留下任何${LZ().name}。）` : OUT_EN ? `\n\n(Note: last time these paragraphs came back in ${LE().name}. Always start each paragraph with its [[number]] and translate everything into English, leaving no ${LE().name}.)` : `\n\n（注意：前回これらの段落は${L().name}のまま返ってきたか、訳が隣の段落とずれていました。必ず各段落の先頭に [[番号]] を付け、短い一言の段落も含めて1つの番号に1段落ずつ、${L().name}を一文字も残さず日本語だけで訳してください）`;
        try {
          const m = parseNum(await withRetry(mm => llm(c, sysNum(), user, mm), modelList(c), (...a) => ui.toast(waitMsg(...a))));
          for (const i of ids) {
            if (!m.has(i + 1)) continue;
            const t = clean(m.get(i + 1), srcs[i]);
            if (t && betterTr(t, tr[i], srcs[i])) tr[i] = t;
          }
        } catch (e) {
          if (/^BLOCKED/.test(e.message) && e.partial) {
            // 途中で止められた：訳せた段落は使い、止められた段落だけ諦める（後ろの段落は次の回でもう一度）
            const pm = parseNum(e.partial), cn = cutNum(e.partial);
            for (const i of ids) {
              if (i + 1 < cn && pm.has(i + 1)) { const t = clean(pm.get(i + 1), srcs[i]); if (t && betterTr(t, tr[i], srcs[i])) tr[i] = t; }
              else if (i + 1 === cn) skip.add(i);
            }
          } else if (/^BLOCKED/.test(e.message)) ids.forEach(i => skip.add(i));
          else err = e;
        }
        applyTr(els, tr);
        setLast(tr.map((t, i) => toPlain(els[i], t ?? srcs[i])).join('\n\n'));
      });
    }
    return { left: srcs.filter((_, i) => !skip.has(i) && needsFix(tr[i], srcs[i])).length, err };
  }

  // 下までスクロールして、あとから読み込まれる本文を全部読み込ませる（終わったら元の位置に戻す）
  async function preloadAll() {
    const cands = [document.scrollingElement || document.documentElement,
      ...[...document.querySelectorAll('div,main,section')].filter(e => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY))];
    const sc = cands.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
    if (!sc) return;
    const start = sc.scrollTop;
    let last = -1, same = 0;
    autoScrolling = true; // ライブ翻訳は自動スクロール中の文を拾わない
    for (let i = 0; i < 300 && same < 3; i++) {
      sc.scrollTop += sc.clientHeight * 0.9;
      ui.toast(`本文を読み込み中…（${i + 1}）`);
      await new Promise(r => setTimeout(r, 180));
      if (sc.scrollTop === last) same++; else same = 0;
      last = sc.scrollTop;
    }
    sc.scrollTop = start;
    await new Promise(r => setTimeout(r, 300));
    autoScrolling = false;
  }


  // ---------- 表示中の文だけ訳す（カカオの演出ビューアなど、1文ずつ表示される作り向け） ----------
  let liveOn = false, liveBusy = false, autoScrolling = false;
  let liveData = null;          // { order: [原文...], map: { 原文: 訳 }, meta: { 原文: {group, html, align} } }
  const liveQueue = new Map();  // 原文 → 要素（訳待ち）
  const groupIds = new WeakMap();
  let groupSeq = 0;
  const liveKey = () => tagged('live:' + location.host + pagePath());
  const liveSave = () => { try { if (liveData) GM_setValue(liveData.key || liveKey(), liveData); } catch { /* 保存できなくても続ける */ } };

  function groupOf(el) {
    const r = el.getRootNode();
    const g = r && r.host ? r.host : el.parentElement || el;
    if (!groupIds.has(g)) groupIds.set(g, ++groupSeq);
    return groupIds.get(g);
  }

  // 読んだ順の並び。「訳」を押したときに見えていた文のまとまりを1場面として記録する
  // （同じ文が別の場面でくり返し出てきても、その場面の分としてちゃんと残る）
  // ビューアのボタンなどでよく出る言葉（本文ではない）
  const UI_WORDS = /^(다음|이전|다음화|이전화|다음 화|이전 화|목록|댓글|홈|설정|보기 ?설정|자동 ?스크롤|자동|스크롤|관심 ?작품 ?목록|구매|대여|닫기|확인|취소|공유|메뉴|더보기|이어보기|첫화 ?보기|아래 ?화살표|위 ?화살표)$/;
  const isUiWord = t => UI_WORDS.test(String(t || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());

  // 2つの場面で同じ行がいくつあるか（くり返しの行も数える）
  function overlapCount(a, b) {
    const m = new Map();
    b.forEach(x => m.set(x, (m.get(x) || 0) + 1));
    let c = 0;
    for (const x of a) { const n = m.get(x); if (n) { c++; m.set(x, n - 1); } }
    return c;
  }
  // 同じ場面の行を、順番を保ったまま1つにまとめる。
  // 今回見えていた行は見た目（空行・大きさなど）を新しい記録で更新し、まだ記録にない行は正しい位置に差し込む
  function mergeLines(oldS, oldL, newS, newL) {
    const resS = oldS.slice(), resL = (oldL || []).slice();
    while (resL.length < resS.length) resL.push(undefined);
    let pos = -1;
    for (let j = 0; j < newS.length; j++) {
      let k = -1;
      for (let q = pos + 1; q < resS.length && q <= pos + 60; q++) if (resS[q] === newS[j]) { k = q; break; }
      let lay = newL ? newL[j] : undefined;
      if (k >= 0) {
        // 今回の最初の行は、その前の行が画面になかったので空行の数は前の記録を使う
        if (j === 0 && lay && resL[k]) lay = Object.assign({}, lay, { blanks: resL[k].blanks });
        // 新しい記録で上書きする（前のバージョンで重複して記録された古い場面が、あとから新しい見た目（囲みなど）を消さないように）
        if (lay && !(resL[k] && (resL[k].at || 0) > (lay.at || 0))) resL[k] = lay;
        pos = k;
      } else {
        resS.splice(pos + 1, 0, newS[j]);
        resL.splice(pos + 1, 0, lay);
        pos++;
      }
    }
    return [resS, resL];
  }

  // 同じ場面の押し直し・行が増えた・行が順番に表示される・ボタンの文字が混ざった、などは同じ場面として1つにまとめる
  function mergeScene(list, lays, srcs, lay) {
    let best = -1, bestOv = 0;
    list.forEach((sc, i) => { const ov = overlapCount(srcs, sc); if (ov > bestOv) { bestOv = ov; best = i; } });
    if (best >= 0) {
      const small = Math.min(srcs.length, list[best].length);
      const same = small < 3 ? srcs.join('\u0001') === list[best].join('\u0001') : bestOv >= small * 0.5;
      if (same) {
        const [ms, ml] = mergeLines(list[best], lays[best], srcs, lay);
        list[best] = ms; lays[best] = ml;
        return best;
      }
    }
    list.push(srcs); lays.push(lay);
    return list.length - 1;
  }


  function liveSeq() {
    if (!liveData) return [];
    if (Array.isArray(liveData.scenes) && liveData.scenes.length) {
      // 前のバージョンで重複して記録された場面も、ここでまとめ直す
      const list = [], lays = [];
      liveData.scenes.forEach((sc, i) => {
        const L = (liveData.layouts || [])[i] || [];
        const keep = sc.map((src, j) => [src, L[j]]).filter(([src]) => !isUiWord(src));
        if (keep.length) mergeScene(list, lays, keep.map(x => x[0]), keep.map(x => x[1]));
      });
      return list.flatMap((sc, i) => sc.map((src, j) => ({ src, scene: i, lay: (lays[i] || [])[j] })));
    }
    return liveData.order.filter(src => !isUiWord(src)).map(src => ({ src, scene: liveData.meta[src]?.group ?? 0 }));
  }
  function liveEntries() {
    return liveSeq().filter(x => liveData.map[x.src] != null).map(x => x.src);
  }


  // 場面を記録して、その場面の番号を返す。layout は各行の見た目（空行の数・文字サイズ・色など）
  function recordScene(srcs, layout) {
    const keep = srcs.map((src, j) => [src, layout[j]]).filter(([src]) => !isUiWord(src));
    if (!keep.length) return -1;
    const sc = liveData.scenes || (liveData.scenes = []);
    const L = liveData.layouts || (liveData.layouts = []);
    return mergeScene(sc, L, keep.map(x => x[0]), keep.map(x => x[1]));
  }

  // 今見えている行の見た目を記録：行の前の空行の数（画面上の空き具合から）、段落全体の文字サイズ・太さ・斜体・線・色・配置・フォント
  function sceneLayout(els) {
    const rects = els.map(e => e.getBoundingClientRect());
    const gaps = rects.map((r, k) => {
      if (!k) return null;
      const a = rects[k - 1];
      return a.height > 0 && r.height > 0 && r.top >= a.bottom - 2 ? r.top - a.bottom : null;
    });
    const valid = gaps.filter(g => g != null).sort((x, y) => x - y);
    const g0 = valid.length ? valid[Math.floor(valid.length / 4)] : 0;
    const hs = rects.map(r => r.height).filter(h => h > 0);
    const pitch = Math.max(8, (hs.length ? Math.min(...hs) : 24) + Math.max(0, g0));
    return els.map((e, k) => {
      const cs = getComputedStyle(e);
      return {
        blanks: gaps[k] != null && valid.length ? Math.min(10, Math.max(0, Math.round((gaps[k] - g0) / pitch))) : 0,
        fs: cs.fontSize, fw: cs.fontWeight, fst: cs.fontStyle, ff: cs.fontFamily.replace(/"/g, "'"), lh: cs.lineHeight, ls: cs.letterSpacing,
        col: solid(cs.color), td: cs.textDecorationLine, tdc: solid(cs.textDecorationColor), tds: cs.textDecorationStyle,
        al: cs.textAlign === 'start' || cs.textAlign === 'justify' ? 'left' : cs.textAlign === 'end' ? 'right' : cs.textAlign,
        ti: cs.textIndent,
        at: Date.now(), // いつ記録したか（新しい記録を優先するため）
        ...((b => b ? { bx: b } : {})(boxOf(e, els))),
      };
    });
  }
  const layStyle = l => !l ? '' : [
    `font-size:${l.fs}`, `font-weight:${l.fw}`, `font-style:${l.fst}`, `font-family:${l.ff}`, `color:${l.col}`,
    l.lh && l.lh !== 'normal' ? `line-height:${l.lh}` : '', l.ls && l.ls !== 'normal' ? `letter-spacing:${l.ls}` : '',
    l.td && l.td !== 'none' ? `text-decoration-line:${l.td};text-decoration-color:${l.tdc};text-decoration-style:${l.tds}` : '',
    l.al && l.al !== 'left' ? `text-align:${l.al}` : '', l.ti && parseFloat(l.ti) ? `text-indent:${l.ti}` : '',
  ].filter(Boolean).join(';').split(';').filter(d => /:\s*\S/.test(d)).join(';'); // 値が空の指定は落とす

  // 読んだ順に、グループの切れ目には空行を入れたテキスト
  // 場面（グループ）の区切りに入れる印。本文の「＊＊＊」と見分けやすい形にしてある
  const SCENE_MARK = '◇　◇　◇';

  // 挿絵の訳（小説モードで訳した挿絵）：直前に読んだ文の後ろに入れる
  const illustAt = anchor => Object.values((liveData && liveData.illust) || {}).filter(x => x && x.anchor === anchor && x.text).sort((a, b) => (a.at || 0) - (b.at || 0));
  // ページの挿絵の画像に付いている訳（文字と、色付きのHTML）。なければ null
  function illustFor(img) { try { return window.top === window.self && wtApi ? wtApi.illustFor(img) : null; } catch { return null; } }
  // 挿絵のすぐ前にある本文の段落（記録にある文）。見つからなければ null
  let anchorHow = '';
  function anchorFor(img) {
    anchorHow = '';
    try {
      const all = deepRoots().flatMap(r => collectParas(r));
      // ① 画面上で挿絵より前にある本文（位置で見る）。縦に続くページなら挿絵の上、横にめくるページなら左のページ
      const ir = img.getBoundingClientRect(), vw = innerWidth || 1;
      let best = null, bk = null;
      for (const el of all) {
        if (el.ownerDocument !== img.ownerDocument) continue;
        const r = el.getBoundingClientRect();
        if (!r.height) continue;
        const above = r.bottom <= ir.top + 4 && r.right > ir.left && r.left < ir.right && ir.top - r.bottom < innerHeight * 1.5;
        const left = r.right <= ir.left + 4 && ir.left - r.right < vw * 1.2;
        if (!above && !left) continue;
        const k = [Math.floor((r.left - ir.left) / vw), r.bottom]; // 右のページほど・下ほど後ろ
        if (bk && (k[0] < bk[0] || (k[0] === bk[0] && k[1] <= bk[1]))) continue;
        const src = serialize(el);
        if (liveData.map[src] != null) { best = src; bk = k; }
      }
      if (best) { anchorHow = '位置'; return best; }
      // ② 直前に訳が出た文のうち、いちばん後ろの文（順番に読んでいれば、挿絵の直前の文）
      if (lastSeenSrc && liveData.map[lastSeenSrc] != null) { anchorHow = '直前に読んだ文'; return lastSeenSrc; }
      // ③ ページの並び順
      const els = all.filter(el => el.ownerDocument === img.ownerDocument && (el.compareDocumentPosition(img) & 4) && !(el.compareDocumentPosition(img) & 1));
      for (let i = els.length - 1; i >= 0; i--) {
        const src = serialize(els[i]);
        if (liveData.map[src] != null) { anchorHow = '並び順'; return src; }
      }
    } catch { /* 探せない */ }
    return null;
  }
  const hamHex = (a, b) => { let n = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n + Math.abs(a.length - b.length) * 4; };
  function onIllustShown(img, blk, dh) {
    try {
      if (!blk || !blk.text || !liveData || liveData.key !== liveKey()) return;
      const il = liveData.illust || (liveData.illust = {});
      // 前の版の記録の片付け：画像の番号で見分けていたもの、場所が分からず最後に付けていたもの
      for (const k of Object.keys(il)) if (k.includes('#') || (!il[k].dh && !il[k].sure)) delete il[k];
      // 挿絵は画像そのもの（見た目の指紋）で見分ける。訳し直して訳が変わっても同じ挿絵として置き換える
      let id = dh ? 'd' + dh : 'i' + hash(blk.text);
      if (dh) {
        const same = Object.keys(il).filter(k => il[k].dh && hamHex(il[k].dh, dh) <= 8);
        if (same.length) { id = same[0]; same.slice(1).forEach(k => delete il[k]); }
        // 同じ訳で記録された前の版の項目（指紋なし）も、この挿絵として引き継ぐ
        const old = 'i' + hash(blk.text);
        if (il[old] && !il[old].dh && old !== id) { if (!il[id]) il[id] = il[old]; delete il[old]; }
      }
      const cur0 = il[id];
      // 場所が決まっていて訳も同じなら、何もしない（本文の段落を全部調べる処理は重いので）
      if (cur0 && cur0.sure && cur0.text === blk.text && cur0.html === blk.html && (!dh || cur0.dh === dh)) return;
      const anc = anchorFor(img);
      const cur = il[id];
      if (cur && dh) cur.dh = dh;
      if (cur) {
        // 画面の並びから場所が分かったら、そちらを使う（前は「最後に読んだ文」の後ろだった）
        const anchor = anc != null ? anc : cur.anchor;
        if (cur.text === blk.text && cur.html === blk.html && cur.anchor === anchor) return;
        Object.assign(cur, { text: blk.text, html: blk.html, anchor, sure: anc != null || cur.sure, how: anc != null ? anchorHow : cur.how });
      } else {
        const ents = liveEntries();
        il[id] = { anchor: anc != null ? anc : ents.length ? ents[ents.length - 1] : '', sure: anc != null, how: anc != null ? anchorHow : '最後（不明）', text: blk.text, html: blk.html, at: Date.now(), dh: dh || '' };
      }
      liveSave(); snapLater();
      if (liveEntries().length) setLast(liveText());
    } catch { /* 記録できなくても表示は続ける */ }
  }

  function liveText() {
    let out = '', lastS = null;
    // 挿絵の訳は、場面の区切りと同じ印ではさむ
    const addIllust = anchor => { for (const x of illustAt(anchor)) out += (out ? `\n\n${SCENE_MARK}\n\n` : '') + x.text + `\n\n${SCENE_MARK}\n`; };
    addIllust('');
    for (const { src, scene, lay } of liveSeq()) {
      if (liveData.map[src] == null) continue;
      if (out) out += lastS != null && scene !== lastS ? `\n\n${SCENE_MARK}\n\n` : '\n' + '\n'.repeat(lay?.blanks || 0);
      out += stripTags(String(liveData.map[src]).replace(/<t\d+\/>/g, '■'));
      lastS = scene;
      addIllust(src);
    }
    return (ilMarked() && out ? IL_NOTE + '\n\n' : '') + out.replace(/\n+$/, '');
  }

  // ページは書き換えず、保存用に装飾つきの訳文HTMLと配置だけ記録する
  function applyLive(el, src) {
    const t = liveData.map[src];
    if (t == null) return;
    noteSeen(el, src);
    const cs = el.isConnected ? getComputedStyle(el) : null;
    liveData.meta[src] = Object.assign(liveData.meta[src] || {}, {
      html: el.isConnected ? tagsToHtml(el, t) : escHtml(stripTags(t)),
      align: cs && (cs.textAlign === 'center' || cs.textAlign === 'right') ? cs.textAlign : liveData.meta[src]?.align,
    });
  }

  // 目印付きの訳文を、元の装飾（色・太字など）を style に書いたHTMLにする
  function tagsToHtml(el, t) {
    const tpl = tplMap.get(el) || {};
    const base = getComputedStyle(el);
    const esc = escHtml(t).replace(/&lt;(\/?)t(\d+)(\/?)&gt;/g, '<$1t$2$3>');
    return esc.replace(/<(\/?)t(\d+)(\/?)>/g, (m, close, n, self) => {
      const src = tpl[n];
      if (!src) return '';
      if (close) return '</span>';
      const cs = getComputedStyle(src);
      if (self) {
        if (src.tagName === 'IMG') return inlineImgHtml(src);
        return `<span style="display:inline-block;width:${cs.width};height:${cs.height};background-color:${solid(cs.backgroundColor)}"></span>`;
      }
      const diff = INLINE_KEYS.filter(([k]) => solid(cs[k]) !== solid(base[k])).map(([k, css]) => `${css}:${solid(cs[k])}`);
      return `<span style="${diff.join(';')}">`;
    });
  }

  // 読み上げ用の隠し文字（1pxの要素や切り抜き）だけ除く。
  // 画面の外にある行や、演出でまだ透明な行も、同じ場面の本文なのでまとめて訳す
  function isOnScreen(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    if (/rect\(0|inset\(50%/.test(cs.clip + ' ' + cs.clipPath)) return false;
    return true;
  }


  // ボタン・ナビ・固定表示の部品（「다음」など）は本文ではないので除く
  function isUiText(el) {
    if (el.closest('button,a,nav,header,footer,[role="button"],[role="navigation"],[role="dialog"]')) return true;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (isUiWord(txt)) return true;
    // 押せる部品（指のカーソルになる要素）の短い文字も、ボタン扱いで除く
    if (txt.length <= 10) {
      for (let e = el, k = 0; e && e.nodeType === 1 && k < 4; e = e.parentElement, k++) {
        if (getComputedStyle(e).cursor === 'pointer') return true;
      }
    }
    // 画面に固定された細いバー（上下のメニューなど）の中の文字も除く。画面いっぱいの固定ビューアは本文なので除かない
    for (let e = el; e && e.nodeType === 1; e = e.parentElement || (e.getRootNode() && e.getRootNode().host)) {
      const pos = getComputedStyle(e).position;
      if ((pos === 'fixed' || pos === 'sticky') && e.getBoundingClientRect().height < 150) return true;
    }
    return false;
  }


  // 今表示されている文を集める：訳し済みならすぐ反映、未訳なら訳す列に入れる
  // 場面の記録用に、本文の行を全部（韓国語のない行「♪♪♪」「……!」「＊＊＊」なども）ページの順番どおりに集める
  function sceneBlocks() {
    const out = [];
    const isBlock = e => { const d = getComputedStyle(e).display; return d !== 'none' && d !== 'contents' && !d.startsWith('inline'); };
    for (const root of deepRoots()) {
      const kor = new Set(collectParas(root));
      const list = [];
      for (const e of root.querySelectorAll('*')) {
        if (e.id === 'kztl-host' || e.closest('#kztl-host')) continue;
        if (kor.has(e)) { list.push(e); continue; }
        if (!isBlock(e) || [...kor].some(k => k.contains(e) || e.contains(k))) continue;
        if ([...e.children].some(ch => isBlock(ch) && (ch.textContent || '').trim())) continue;
        const t = (e.textContent || '').replace(/\u00a0/g, ' ').trim();
        if (!t || /^\d+\s*\/\s*\d+$/.test(t) || /^\d+(\.\d+)?\s*%$/.test(t)) continue; // 空・ページ番号（「16 / 21」「35%」）だけ除く。「3.」のようなカウントダウンや「-----」は残す
        if (!isReadable(e, true)) continue; // 画面では見えない文字の行は記録しない
        list.push(e);
      }
      out.push(...list.filter(e => !isUiText(e) && isOnScreen(e)));
    }
    return out;
  }

  // 今表示されている本文の文を集める（ページは書き換えない）
  function scanShown(force) {
    const items = [];
    const els = deepRoots().flatMap(r => collectParas(r)).filter(el => !isUiText(el) && isOnScreen(el));
    for (const el of els) {
      const src = serialize(el);
      if (ko(src) < 1) continue;
      if (force) delete liveData.map[src];
      if (!liveData.order.includes(src)) {
        liveData.order.push(src);
        liveData.meta[src] = { group: groupOf(el) };
      }
      items.push({ el, src });
      if (liveData.map[src] == null) liveQueue.set(src, el);
    }
    if (items.length) { lastSeenSrc = items[items.length - 1].src; lastSeenEl = items[items.length - 1].el; } // 最後に読んでいた画面の最後の文（挿絵の場所を決める手がかり）
    return items;
  }
  var lastSeenSrc; if (lastSeenSrc === undefined) lastSeenSrc = '';
  var lastSeenEl; if (lastSeenEl === undefined) lastSeenEl = null;
  // 画面に訳が出た文のうち、読む順でいちばん後ろのもの（挿絵の場所を決める手がかり）
  function noteSeen(el, src) {
    try {
      if (!el || !el.isConnected || !isOnScreen(el)) return;
      const r = el.getBoundingClientRect();
      const o = lastSeenEl && lastSeenEl.isConnected && isOnScreen(lastSeenEl) ? lastSeenEl.getBoundingClientRect() : null;
      if (!o || r.left > o.right - 4 || r.bottom > o.bottom) { lastSeenEl = el; lastSeenSrc = src; }
    } catch { /* 位置が取れない */ }
  }


  let liveErr = null;
  const liveSolo = new Set(); // 途中で止められた段落：次は1つだけで送る
  const liveShownVal = new WeakMap(); // 訳している途中で画面に出した訳（最後の訳と違えば出し直す）
  async function liveTranslate(note, limit) {
    const c = cfg();
    if (!c.key) { ui.open(); ui.status('APIキーを設定してください'); ui.settings(true, 'novel'); return false; }
    liveBusy = true;
    // 1回に送る量は設定の「1回に送る文字数」まで（段落数の上限はなし）
    const batch = [];
    let len = 0;
    for (const e of liveQueue.entries()) {
      if (liveSolo.has(e[0])) { if (batch.length) continue; batch.push(e); break; }
      if (batch.length && len + e[0].length > (limit || +chunkOf(c) || 4000)) break;
      batch.push(e); len += e[0].length + 8;
    }
    batch.forEach(([k]) => liveQueue.delete(k));
    const srcs = batch.map(([k]) => k);
    // 直前に訳した文を文脈として一緒に送る
    const prev = liveEntries().slice(-25).map(k => stripTags(liveData.map[k])).join('\n');
    const user = buildUser(c, '', prev, '直前までの訳文', srcs.map((t, i) => `[[${i + 1}]] ${t}`).join('\n\n'));
    if (note) user.msg += '\n\n' + note;
    try {
      ui.toast(`翻訳中…（${srcs.length}段落）`);
      // 訳し終わった段落から順に、その場で差し替える
      const onText = part => {
        const pm = parseNum(part);
        if (!pm.size) return;
        const maxN = Math.max(...pm.keys());
        srcs.forEach((src, i) => {
          if (i + 1 < maxN && pm.has(i + 1) && liveData.map[src] == null) {
            liveData.map[src] = clean(pm.get(i + 1), src);
            applyText(batch[i][1], liveData.map[src], src);
            liveShownVal.set(batch[i][1], liveData.map[src]);
          }
        });
      };
      const m = parseNum(await withRetry(mm => llm(c, sysNum(), user, mm, onText), modelList(c), (...a) => ui.toast(waitMsg(...a))));
      srcs.forEach((src, i) => {
        if (m.has(i + 1)) liveData.map[src] = clean(m.get(i + 1), src);
        else liveQueue.set(src, batch[i][1]); // 抜けたら次でもう一度
      });
      // 途中で出した訳が、最後の訳と違っていたら（まとめて訳した行の数がずれたときなど）出し直す
      batch.forEach(([src, el]) => { if (liveData.map[src] != null && (el.textContent !== textApplied.get(el) || (liveShownVal.has(el) && liveShownVal.get(el) !== liveData.map[src]))) applyText(el, liveData.map[src], src); liveShownVal.delete(el); });
      batch.forEach(([src, el]) => applyLive(el, src));
      liveSave();
      setLast(liveText());
    } catch (e) {
      if (/^BLOCKED/.test(e.message) && e.partial && srcs.length > 1) {
        // 途中で止められた：最後まで訳せた段落は使い、止められた段落は次に1つだけで、その後ろはもう一度まとめて
        const pm = parseNum(e.partial), cn = cutNum(e.partial);
        srcs.forEach((src, i) => {
          if (liveData.map[src] != null) return;
          if (i + 1 < cn && pm.has(i + 1)) liveData.map[src] = clean(pm.get(i + 1), src);
          else { if (i + 1 === cn) liveSolo.add(src); liveQueue.set(src, batch[i][1]); }
        });
        batch.forEach(([src, el]) => { if (liveData.map[src] != null && el.textContent !== textApplied.get(el)) applyText(el, liveData.map[src], src); });
        batch.forEach(([src, el]) => applyLive(el, src));
        liveSave();
        setLast(liveText());
      } else if (/^BLOCKED/.test(e.message)) {
        srcs.forEach(src => { liveSolo.delete(src); liveData.map[src] = src; });
        ui.toast('Googleの安全フィルターで止められた段落は、原文のままです', 4000);
      }
      else { liveErr = e; ui.toast('エラー: ' + e.message, 4000); liveQueue.clear(); }
    } finally {
      liveBusy = false;
    }
    return true;
  }

  // 「訳」を押したときに表示されている文だけを訳す。1文だけでもOK。訳した文は記録して、あとでまとめて保存できる
  // 「訳」を押したときに表示されている文だけを訳して、画面下のカードに出す。1文だけでもOK
  // ページ自体は書き換えないので、スクロールなどサイトの動きは邪魔しない
  let lastCardKey = '';
  // ---------- 重ね表示：元の文の真上に、同じ見た目（大きさ・太さ・色・配置）で訳文を重ねる ----------
  // サイトの要素は一切書き換えないので、ビューアの演出やスクロールは壊れない
  const overlays = []; // { el, src, text, node }
  let ovRaf = 0;
  const OV_KEYS = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
    'text-align', 'text-indent', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'writing-mode', 'word-break'];

  function frameOffset(el) {
    let x = 0, y = 0;
    for (let w = el.ownerDocument.defaultView; w && w !== window && w.frameElement; w = w.parent) {
      const r = w.frameElement.getBoundingClientRect();
      x += r.left; y += r.top;
    }
    return { x, y };
  }

  function placeOverlays() {
    ovRaf = 0;
    for (let i = overlays.length - 1; i >= 0; i--) {
      const o = overlays[i];
      // サイトが次の文に切り替えた・消えたら、その重ね表示は外す
      if (!o.el.isConnected || o.el.textContent !== o.text) { o.node.remove(); overlays.splice(i, 1); continue; }
      const r = o.el.getBoundingClientRect(), off = frameOffset(o.el);
      Object.assign(o.node.style, { left: r.left + off.x + 'px', top: r.top + off.y + 'px', width: r.width + 'px', minHeight: r.height + 'px' });
    }
    if (overlays.length) ovRaf = requestAnimationFrame(placeOverlays);
  }

  function clearOverlays() {
    overlays.splice(0).forEach(o => o.node.remove());
    if (ovRaf) cancelAnimationFrame(ovRaf), ovRaf = 0;
  }

  function showOverlay(el, src) {
    const t = liveData.map[src];
    if (t == null || !el.isConnected) return;
    const old = overlays.findIndex(o => o.el === el);
    if (old >= 0) { overlays[old].node.remove(); overlays.splice(old, 1); }
    const cs = getComputedStyle(el);
    const node = document.createElement('div');
    node.className = 'ov';
    node.style.cssText = OV_KEYS.map(k => `${k}:${cs.getPropertyValue(k)}`).join(';')
      + `;color:${solid(cs.color)};background:${pageBackground(el)}`;
    node.innerHTML = tagsToHtml(el, t);
    ui.layer().appendChild(node);
    overlays.push({ el, src, text: el.textContent, node });
    if (!ovRaf) ovRaf = requestAnimationFrame(placeOverlays);
    placeOverlays();
  }

  // ---------- 文字だけ差し替え：要素の作りはそのままに、中の文字（テキスト）だけ訳文に入れ替える ----------
  // カカオのビューアは要素を作り替えると画面が壊れるので、サイトの部品・装飾・演出は全部残して文字だけ替える
  const textOrig = new Map();   // テキストノード → 元の文字
  const textApplied = new Map(); // 要素 → 差し替え後の文字（サイトが文を切り替えたか判定用）

  function textSlots(el) {
    const tpl = tplMap.get(el) || {};
    const rev = new Map(Object.entries(tpl).map(([n, e]) => [e, +n]));
    const slots = new Map(); // 0 = 装飾なしの部分、n = <tn> の部分
    const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      let id = 0;
      for (let p = n.parentElement; p && p !== el; p = p.parentElement) if (rev.has(p)) { id = rev.get(p); break; }
      if (!slots.has(id)) slots.set(id, []);
      slots.get(id).push(n);
    }
    return slots;
  }

  const elSrc = new WeakMap(); // 差し替えた要素 → 元の原文（場面の記録用）
  let curSrc = null;
  function applyText(el, t, src) {
    curSrc = src || null;
    if (t == null || !el.isConnected) return;
    // 訳文を「どの装飾の中の文字か」ごとに分ける
    const segs = new Map();
    const stack = [0];
    let buf = '', last = 0, m;
    const flush = () => { const id = stack[stack.length - 1]; if (!segs.has(id)) segs.set(id, []); segs.get(id).push(buf); buf = ''; };
    const re = /<(\/?)t(\d+)(\/?)>/g;
    while ((m = re.exec(t))) {
      buf += t.slice(last, m.index); last = re.lastIndex;
      if (m[3]) continue;
      flush();
      if (!m[1]) stack.push(+m[2]); else if (stack.length > 1) stack.pop();
    }
    buf += t.slice(last); flush();
    if (!textApplied.has(el)) setSrcAttr(el, src ? stripTags(src) : el.textContent);
    const slots = textSlots(el);
    let leftover = '';
    for (const [id, parts0] of segs) if (!slots.has(id)) leftover += parts0.join('');
    for (const [id, nodes] of slots) {
      const textNodes = nodes.filter(n => n.nodeValue.trim());
      let parts = (segs.get(id) || []).filter(x => x.trim());
      if (id === 0 && leftover) parts = parts.concat(leftover);
      textNodes.forEach((n, i) => {
        if (!textOrig.has(n)) textOrig.set(n, n.nodeValue);
        let v = i < parts.length ? parts[i] : '';
        if (i === textNodes.length - 1 && parts.length > textNodes.length) v += parts.slice(textNodes.length).join('');
        n.nodeValue = v;
      });
    }
    textApplied.set(el, el.textContent);
    if (curSrc) elSrc.set(el, curSrc);
    markJa(el);
  }

  function restoreText() {
    for (const [n, v] of textOrig) if (n.isConnected) n.nodeValue = v;
    for (const el of textApplied.keys()) { try { el.removeAttribute('data-kztl-src'); el.removeAttribute('data-kztl-just'); } catch { /* 消えた要素 */ } }
    textOrig.clear();
    textApplied.clear();
    unmarkJa();
  }

  // 一度差し替えた要素を、元の文字に戻してから新しい訳で入れ直す
  function reapplyText(el, t) {
    if (!el.isConnected || t == null) return;
    const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) if (textOrig.has(n)) n.nodeValue = textOrig.get(n);
    applyText(el, t, elSrc.get(el));
  }

  const shownTranslated = () => [...textApplied].filter(([el, txt]) => el.isConnected && el.textContent === txt).map(([el]) => el);

  // 「訳」を押したときに表示されている文だけを、その場で訳文に差し替える（見た目はページのまま）。1文だけでもOK
  // 訳待ちの文を「同時に送る数」に分けて並列で送る（Claudeなど出力が遅いモデルで速くなる）
  async function runParallel(note) {
    const c = cfg();
    const par = Math.max(1, +c.parallel || 1);
    const total = [...liveQueue.keys()].reduce((a, k) => a + k.length + 8, 0);
    const limit = Math.min(+chunkOf(c) || 4000, Math.max(1200, Math.ceil(total / par)));
    const worker = async () => {
      while (liveQueue.size && !liveErr) { if (!(await liveTranslate(note, limit))) break; }
    };
    await Promise.all(Array.from({ length: Math.min(par, Math.ceil(total / 1200) || 1) }, worker));
  }

  async function translateShown(force) {
    if (liveBusy) return;
    if (OUT_X && curLang() === OUT_LANG) return ui.toast(OUT_ZH ? '此页面已经是中文' : 'This page is already in English');
    liveData = liveData && liveData.key === liveKey() ? liveData : (GM_getValue(liveKey(), null) || { order: [], map: {}, meta: {} });
    liveData.key = liveKey();
    copyCtx = null;
    const items = scanShown(force);
    // 新しい韓国語がなく、訳を表示中の文があるなら、押すと原文に戻す
    if (!items.length) {
      // 本文は訳してあって、まだ訳していない挿絵がある画面：挿絵を訳す（本文を原文に戻さない）
      if (illustPendingNow() && illustTap()) return;
      if (shownTranslated().length) { restoreText(); ui.fabLabel('訳'); return ui.toast('原文に戻しました', 1500); }
      if (illustTap()) return;
      return ui.toast('今の画面に訳せる文が見つかりません', 2500);
    }
    // 場面の記録：韓国語の行に加えて、韓国語のない行（記号や「……!」など）もそのまま入れる
    const blocks = sceneBlocks();
    const bSrcs = blocks.map(el => {
      const it = items.find(x => x.el === el);
      if (it) return it.src;
      if (elSrc.has(el) && textApplied.get(el) === el.textContent) return elSrc.get(el); // 訳を表示中の行は元の原文で
      const src = serialize(el);
      if (!ko(src) && liveData.map[src] == null) { liveData.map[src] = src; liveData.meta[src] = Object.assign(liveData.meta[src] || {}, { html: tagsToHtml(el, src) }); }
      return src;
    });
    if (bSrcs.length) recordScene(bSrcs, sceneLayout(blocks));
    else recordScene(items.map(x => x.src), sceneLayout(items.map(x => x.el)));
    items.forEach(({ el, src }) => { applyLive(el, src); applyText(el, liveData.map[src], src); });
    liveErr = null;
    const hasKo = src => liveData.map[src] == null || leftIn(liveData.map[src], src) > 0;
    let didWork = false;
    if (liveQueue.size) {
      setBusy(true); didWork = true;
      try {
        await runParallel();
        items.forEach(({ el, src }) => { if (el.textContent !== textApplied.get(el)) applyText(el, liveData.map[src], src); });
        // 韓国語が残った文・抜けた文は、最大2回まで自動で訳し直す
        for (let round = 1; round <= 2 && !liveErr; round++) {
          const bad = items.filter(({ src }) => hasKo(src) || oddLen(liveData.map[src], src));
          if (!bad.length) break;
          ui.toast(`${L().name}が残った${bad.length}文を訳し直し中…${round > 1 ? '（2回目）' : ''}`);
          const before = {};
          bad.forEach(({ el, src }) => { before[src] = liveData.map[src]; delete liveData.map[src]; liveQueue.set(src, el); });
          await runParallel(OUT_ZH ? `（注意：上次这些句子残留了${LZ().name}。请务必在每个段落开头加上 [[编号]]，全部译成中文，不要留下任何${LZ().name}。）` : OUT_EN ? `(Note: last time ${LE().name} was left in these lines. Always start each paragraph with its [[number]] and translate everything into English, leaving no ${LE().name}.)` : `（注意：前回これらの文は${L().name}が残ったか、訳が隣の段落とずれていました。必ず各段落の先頭に [[番号]] を付け、短い一言の段落も含めて1つの番号に1段落ずつ、${L().name}を一文字も残さず日本語だけで訳してください）`);
          bad.forEach(({ el, src }) => {
            const old = before[src], cur = liveData.map[src];
            if (old != null && (cur == null || leftIn(cur, src) > leftIn(old, src) || (oddLen(cur, src) && !oddLen(old, src)))) liveData.map[src] = old; // 前より悪くなったら前の訳を使う
            reapplyText(el, liveData.map[src], src);
          });
        }
      } finally {
        setBusy(false);
      }
    }
    items.forEach(({ el, src }) => applyLive(el, src));
    if (textApplied.size) ui.fabLabel('原');
    liveSave();
    setLast(liveText());
    snapLater(); // 保存済みの訳を出しただけでも、見た目（囲み・色など）を記録し直したので控えも作り直す（イカ墨ノベルに送り直せるように）
    if (didWork) {
      saveTail(liveText());
      // 作品メモ（人物・用語）も、新しく40文ほど訳すごとに裏で更新する
      liveData.sheetPending = (liveData.sheetPending || 0) + items.length;
      if (liveData.sheetPending >= 40) {
        const recent = liveEntries().slice(-liveData.sheetPending);
        liveData.sheetPending = 0;
        liveSave();
        updateSheet(cfg(), recent.map(stripTags).join('\n'), recent.map(k => stripTags(liveData.map[k])).join('\n'));
      }
    }
    const left = items.filter(({ src }) => hasKo(src)).length;
    if (liveErr) ui.toast('エラー: ' + liveErr.message + (left ? `（${left}文は未訳）` : ''), 6000);
    else if (left) ui.toast(`完了（${left}文は${L().name}のまま。メニューの「この話を翻訳し直す」で再挑戦できます）`, 6000);
    else ui.toast(didWork ? `翻訳完了（この場面 ${items.length}文・これまで ${liveEntries().length}文）${!OUT_X && location.host !== 'ikazu23.github.io' ? '・次にイカ墨ノベルを開くと送ります' : ''}` : `保存済みの${provName()}版の訳を表示中`, didWork ? 4000 : 3000);
  }




  const canSave = () => inPlaceOn || !!(liveData && liveData.key === liveKey() && liveEntries().length);

  function stopLive() {
    liveQueue.clear();
    if (liveData) liveSave();
  }

  // ライブ翻訳で読んだ分を、グループをまとめて1つのHTMLに
  function liveSaveHtml() {
    const b = liveBuild();
    if (!b) return ui.toast('まだ訳した文がありません', 3000);
    downloadHtml(b.html, b.title);
    ui.toast(`${b.scenes}場面・${b.keys.length}文を保存しました（最後：「${stripTags(liveData.map[b.keys[b.keys.length - 1]]).slice(0, 20)}」）`, 6000);
  }
  function liveBuild() {
    if (!liveData) return null;
    const seq = liveSeq().filter(x => liveData.map[x.src] != null);
    const keys = seq.map(x => x.src);
    if (!keys.length) return null;
    // いちばん多い文字サイズ・色などを「ふつう」とし、リーダー用データではそれと違う所だけ指定する
    const mode = arr => { const m = new Map(); arr.forEach(v => v != null && m.set(v, (m.get(v) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0]; };
    const lays = seq.map(x => x.lay).filter(Boolean);
    const base = { fs: mode(lays.map(l => l.fs)), col: mode(lays.map(l => l.col)), fw: mode(lays.map(l => l.fw)), fst: mode(lays.map(l => l.fst)), ff: mode(lays.map(l => l.ff)), lh: mode(lays.map(l => l.lh)) };
    const baseSize = parseFloat(base.fs) || 18;
    const blankH = base.lh && base.lh !== 'normal' ? base.lh : '1.9em';
    const paras = [];
    let lastG = null, body = '';
    const addIllust = anchor => {
      for (const x of illustAt(anchor)) {
        const mark = { html: SCENE_MARK, text: SCENE_MARK, align: 'center', color: 'rgb(150, 150, 150)' };
        const markHtml = `<p style="margin:0;height:${blankH}"></p>\n<p style="margin:0;text-align:center;color:#999;letter-spacing:.2em">${SCENE_MARK}</p>\n<p style="margin:0;height:${blankH}"></p>\n`;
        paras.push({ blank: true }, mark, { blank: true }, { html: x.html, text: x.text, align: 'center' }, { blank: true }, mark, { blank: true });
        body += markHtml + `<div style="margin:1em 0;text-align:center">${x.html}</div>\n` + markHtml;
      }
    };
    if (ilMarked()) {
      paras.push(ilNotePara(), { blank: true });
      body += `<p style="margin:0 0 .6em;color:#999">${escHtml(IL_NOTE)}</p>\n<p style="margin:0;height:${blankH}"></p>\n`;
    }
    addIllust('');
    for (const { src: k, scene, lay } of seq) {
      const meta = liveData.meta[k] || {};
      if (lastG != null && scene !== lastG) {
        paras.push({ blank: true }, { html: SCENE_MARK, text: SCENE_MARK, align: 'center', color: 'rgb(150, 150, 150)' }, { blank: true });
        body += `<p style="margin:0;height:${blankH}"></p>\n<p style="margin:0;text-align:center;color:#999;letter-spacing:.2em">${SCENE_MARK}</p>\n<p style="margin:0;height:${blankH}"></p>\n`;
      } else if (lay && lay.blanks) {
        for (let b = 0; b < lay.blanks; b++) { paras.push({ blank: true }); body += `<p style="margin:0;height:${blankH}"></p>\n`; }
      }
      const inner = meta.html || escHtml(stripTags(liveData.map[k]));
      // HTML：ページで見えていた段落の見た目をそのまま
      body += `<p style="margin:0 0 .6em;${lay ? layStyle(lay) : (meta.align ? 'text-align:' + meta.align : '')}${lay && lay.bx ? ';' + boxCss(lay.bx) : ''}">${inner}</p>\n`;
      // リーダー用：段落全体の太字・斜体・線は span で包み、色・大きさ・配置は段落の設定に
      let html = inner;
      const para = { text: stripTags(liveData.map[k]) };
      if (lay) {
        const wrap = [];
        if (lay.fw !== base.fw) wrap.push('font-weight:' + lay.fw);
        if (lay.fst !== base.fst) wrap.push('font-style:' + lay.fst);
        if (lay.td && lay.td !== 'none') wrap.push(`text-decoration-line:${lay.td};text-decoration-color:${lay.tdc}`);
        if (lay.ff !== base.ff) wrap.push('font-family:' + lay.ff);
        if (wrap.length) html = `<span style="${wrap.join(';')}">${html}</span>`;
        if (lay.al && lay.al !== 'left') para.align = lay.al;
        if (lay.col !== base.col) para.color = lay.col;
        const r = (parseFloat(lay.fs) || baseSize) / baseSize;
        if (Math.abs(r - 1) > 0.05) para.sizeRatio = Math.round(r * 100) / 100;
        if (lay.bx) para.box = lay.bx;
      } else if (meta.align) para.align = meta.align;
      para.html = html;
      paras.push(para);
      lastG = scene;
      addIllust(k);
    }
    boxFillBlanks(paras);
    const title = pageTitle().replace(/\s+/g, ' ').trim() || 'translation';
    const data = { v: 1, title, source: location.href, baseSize, paras };
    const html = `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}（翻訳）</title>
<script type="application/json" id="kztl-episode">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
</head>
<body style="margin:0;background:#fff;color:${base.col || '#1a1a1a'};font-size:${base.fs || '18px'};font-family:${(base.ff || "'Noto Serif JP',serif").replace(/"/g, "'")};line-height:${base.lh && base.lh !== 'normal' ? base.lh : 1.9}">
<main style="max-width:720px;margin:0 auto;padding:24px 16px;box-sizing:border-box">
${body}</main></body></html>`;
    return { html, title, data, keys, scenes: new Set(seq.map(x => x.scene)).size };
  }

  // ---------- 作品ごとに全話まとめて保存 ----------
  // 訳した話は「リーダー用データ」をこの端末に控えておく（ページを開かなくても後でまとめて書き出せる）
  const epKey = () => 'ep:' + workKey() + '|' + pageId() + '@' + prov() + (OUT_X ? '#' + OUT_LANG : '');
  // 漢数字（第一百三十二章 など）を数にする
  const cnNum = s => {
    if (/^\d+$/.test(s)) return +s;
    const D = { 〇: 0, 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }, U = { 十: 10, 百: 100, 千: 1000 };
    let total = 0, sec = 0, num = 0;
    for (const c of s) {
      if (c in D) num = D[c];
      else if (c in U) { sec += (num || 1) * U[c]; num = 0; }
      else if (c === '万') { total += (sec + num) * 10000; sec = 0; num = 0; }
    }
    return total + sec + num;
  };
  const epNum = t => { const cn = String(t || '').match(/第\s*([〇零一二两三四五六七八九十百千万\d]+)\s*[章节回话]/); if (cn) return cnNum(cn[1]); const m = String(t || '').match(/(\d+)\s*(?:화|話|회|回)/) || String(t || '').match(/(\d+)(?!.*\d)/); return m ? +m[1] : null; };
  let snapTimer = 0;
  // 本文の段落の6割以上が訳されていない（原文のまま）なら「ほとんど訳されていない」
  // ページの言語には頼らず、訳文（日本語）そのものを見る：ハングルが残る／かなが無く漢字だけ（中国語）／かな・漢字が無く英字だけ（英語）
  const notJa = s => {
    const t = String(s || '');
    if ((t.match(/[가-힣]/g) || []).length >= 2) return true;
    if (/[぀-ヿ]/.test(t)) return false;
    if ((t.match(/[一-鿿]/g) || []).length >= 4) return true;
    return !/[一-鿿]/.test(t) && (t.match(/[A-Za-z]/g) || []).length >= 10;
  };
  function mostlyUntranslated(data) {
    if (OUT_X) return false; // 英語・中国語に訳す版は対象外
    const items = ((data && data.paras) || []).filter(x => x && !x.blank && !x.ilNote && x.text && x.text !== SCENE_MARK);
    if (!items.length) return false;
    if (listLines(items.map(x => String(x.text).trim()))) return true; // 訳されていても、おすすめ一覧なら送らない
    return items.filter(x => notJa(x.text)).length >= items.length * 0.6;
  }
  const snapLater = () => { clearTimeout(snapTimer); snapTimer = setTimeout(snapshotEp, 800); };
  // ---------- イカ墨ノベルの中で訳したとき：どの話のどの段落に、どんな訳を表示しているかをイカ墨ノベルに知らせる ----------
  // イカ墨ノベルが「訳だけの本を作る／原文の下の訳に入れる」を選べるように。訳はイカ墨ノベルの段落（data-pi・data-qi）ごとに渡す。
  // 本棚に送る「send」とは別の知らせ（inapp）なので、訳した話がまた送られてくる、のくり返しにはならない。
  // 古いイカ墨ノベルは inapp を知らないので、何も起きない（今まで通り）
  let inAppLast = '';
  function inAppReport() {
    if (OUT_X || location.host !== 'ikazu23.github.io' || window.top !== window.self) return;
    const d = mark();
    if (!d.kztlWork || !d.kztlEp) return;
    const body = document.querySelector('[data-kztl-body]');
    if (!body) return;
    const els = new Set(shownTranslated());
    for (const el of applied.keys()) if (el.isConnected && el.hasAttribute('data-kztl-tr')) els.add(el);
    const ps = new Set();
    for (const el of els) {
      if (!el || !el.closest) continue;
      const p = el.closest('[data-qi][data-pi]');
      if (p && body.contains(p)) { ps.add(p); continue; }
      if (el.querySelectorAll) el.querySelectorAll('[data-qi][data-pi]').forEach(q => { if (body.contains(q)) ps.add(q); });
    }
    const items = [];
    for (const p of ps) {
      if (p.dataset.type && p.dataset.type !== 'text') continue;
      const c = p.cloneNode(true);
      c.querySelectorAll('.ko-tr, rt, rp, script, style, textarea, button').forEach(x => x.remove());
      [c, ...c.querySelectorAll('*')].forEach(x => { for (const a of [...x.attributes]) if (/^(data-|on|class$|id$|contenteditable$|lang$)/i.test(a.name)) x.removeAttribute(a.name); });
      const text = noWm(c.textContent).replace(/\s+/g, ' ').trim();
      if (!text) continue;
      items.push({ pi: +p.dataset.pi, qi: +p.dataset.qi, text, html: noWm(c.innerHTML) });
    }
    if (!items.length) return;
    const msg = { type: 'inapp', v: 1, nid: d.kztlWork, eid: d.kztlEp, eng: provName(), items };
    const sig = hash(JSON.stringify(msg));
    if (sig === inAppLast) return; // 同じ内容は1回だけ
    inAppLast = sig;
    try { (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).postMessage('kztlNovel:' + JSON.stringify(msg), location.origin); } catch { /* 渡せない */ }
  }
  function snapshotEp() {
    try { inAppReport(); } catch { /* 知らせられなくても、ほかはいつも通り */ }
    try {
      let data = null;
      const live = !!(liveData && liveData.key === liveKey());
      if (live) data = liveBuild()?.data || null;
      else if (copyCtx && copyCtx.href === pageId() && inPlaceOn) data = episodeData(copyCtx);
      if (!data || !data.paras || !data.paras.length) return;
      if (mostlyUntranslated(data)) return;
      const k = epKey(), old = GM_getValue(k, null);
      // 本文の文だけを数える（空行・「挿絵あり」の印・場面の区切り「◇　◇　◇」は数えない）
      const count = d => ((d && d.paras) || []).filter(x => x && !x.blank && !x.ilNote && x.text !== SCENE_MARK && !/^【挿絵あり[^】]*】$/.test(String(x.text || ''))).length;
      const n = count(data), oldN = old ? (old.slim ? (old.n || 0) : count(old.data)) : 0; // 軽くした控えは、覚えておいた文の数で比べる
      // 途中までしか表示されていないときは、前の多い方を残す。
      // カカオ（読んだ文を全部記録してある）は、場面のまとまり方で数文減ることがあるので、大きく減ったときだけ残す
      if (old && (live ? n < oldN - Math.max(3, Math.round(oldN * 0.1)) : n < oldN)) return;
      GM_setValue(k, { work: workName(), wk: workKey(), title: data.title, num: epNum(data.title), prov: prov(), at: Date.now(), n, data });
    } catch { /* 控えられなくても翻訳は続ける */ }
  }
  function epHtml(data) {
    const blankH = '1.9em';
    let body = '';
    for (const p of data.paras) {
      if (p.blank) { body += `<p style="margin:0;height:${blankH}"></p>\n`; continue; }
      const st = [];
      if (p.align) st.push('text-align:' + p.align);
      if (p.color) st.push('color:' + p.color);
      if (p.sizeRatio) st.push('font-size:' + p.sizeRatio + 'em');
      if (p.box) st.push(boxCss(p.box));
      body += `<p style="margin:0 0 .6em;${st.join(';')}">${p.html || escHtml(p.text || '')}</p>\n`;
    }
    return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(data.title || '')}（翻訳）</title>
<script type="application/json" id="kztl-episode">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
</head>
<body style="margin:0;background:#fff;color:#1a1a1a;font-size:${data.baseSize || 18}px;font-family:'Noto Serif JP','Hiragino Mincho ProN','Yu Mincho',serif;line-height:1.9">
<main style="max-width:720px;margin:0 auto;padding:24px 16px;box-sizing:border-box">
${body}</main></body></html>`;
  }
  // 圧縮なしのZIPを作る（外部ライブラリなし）
  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    const d = new Date();
    const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosD = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(h.buffer, name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dosT, true); c.setUint16(14, dosD, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, off, true);
      central.push(c.buffer, name);
      off += 30 + name.length + data.length;
    }
    const cSize = central.reduce((a, b) => a + (b.byteLength ?? b.length), 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, cSize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
  }
  // 作品の一覧（この端末に控えた話の数つき）
  function epWorks() {
    const works = new Map();
    for (const k of GM_listValues()) {
      if (!k.startsWith('ep:')) continue;
      const v = GM_getValue(k, null); if (!v || !v.data) continue; // 中身を消した（軽くした）控えは入れない
      const w = works.get(v.wk) || { wk: v.wk, work: v.work, pages: new Map() };
      const page = k.slice(3).replace(/@[^@]*$/, '');
      const list = w.pages.get(page) || []; list.push(v); w.pages.set(page, list);
      works.set(v.wk, w);
    }
    return [...works.values()].sort((a, b) => a.work.localeCompare(b.work));
  }
  function saveWorkZip(wk) {
    if (!EXPORT_OK) return;
    const w = epWorks().find(x => x.wk === wk);
    if (!w) return ui.toast('この作品の控えがまだありません。訳した話を一度開いて「訳」を押すと控えられます', 5000);
    const eps = [...w.pages.values()].map(list => list.find(v => v.prov === prov()) || list.sort((a, b) => b.at - a.at)[0]);
    eps.sort((a, b) => (a.num ?? 1e9) - (b.num ?? 1e9) || a.at - b.at);
    const safe = t => String(t || '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 70);
    const files = eps.map((v, i) => ({ name: String(v.num ?? i + 1).padStart(4, '0') + '_' + safe(v.title) + '.html', text: noWm(epHtml(v.data)) }));
    const blob = makeZip(files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = safe(w.work || 'novel') + '（' + eps.length + '話）.zip';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    const nums = eps.map(v => v.num).filter(n => n != null);
    ui.toast(`「${w.work}」${eps.length}話をまとめて保存しました${nums.length ? `（${Math.min(...nums)}〜${Math.max(...nums)}話）` : ''}`, 5000);
  }
  function showWorkList() {
    if (!EXPORT_OK) return;
    ui.open();
    const ws = epWorks();
    ui.workList(ws.map(w => ({ wk: w.wk, work: w.work, n: w.pages.size, here: w.wk === workKey() })));
    ui.status(ws.length ? '作品を選ぶと、訳した話をまとめてZIPで保存します' : 'まだ控えた話がありません');
  }

  function downloadHtml(html, title) {
    const blob = new Blob([noWm(html)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) + '（' + provName() + '）.html';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // 「おかしい段落だけ訳し直す」：保存済みの訳の、韓国語が残った・ずれた段落だけを直す（1話に1回の自動の直しを使ったあとでも）
  let fixBadOnce = false;
  // ---------- 崩された字を自分で直す（AIは使わない）----------
  // 崩れていそうな段落に印をつけ、押すと直す欄が出る。直した文は章ごとに保存し、次に開いたときも使う。訳すときは直した文を送る
  let skipScrOnce = false;
  const scrKey = () => 'scrfix:' + pageId();
  // 段落の文字（コメント数などの印は除く）
  function scrText(el) {
    const c = el.cloneNode(true);
    for (const n of [...c.querySelectorAll('*')]) { try { if (qdBadge(n)) n.remove(); } catch { /* なし */ } }
    return (c.textContent || '').trim();
  }
  function scrBad(t) {
    if (/[\uE000-\uF8FF]/.test(t)) return true;
    const han = t.match(/[\u4E00-\u9FFF]/g) || [];
    return han.length >= 12 && han.filter(c => ZH_COMMON.has(c)).length / han.length < 0.4;
  }
  // 保存してある直しを本文に入れる
  function scrApply(els) {
    const m = GM_getValue(scrKey(), null);
    if (!m) return;
    for (const el of els) {
      if (el.dataset.kztlFixed != null) continue;
      const k = scrText(el);
      if (m[k] != null) { el.textContent = m[k]; el.dataset.kztlFixed = k; el.removeAttribute('data-kztl-bad'); el.style.outline = ''; }
    }
  }
  let scrEls = [];
  function scrMark(els) {
    scrEls = els;
    let n = 0;
    for (const el of els) {
      if (el.dataset.kztlFixed == null && scrBad(scrText(el))) { el.dataset.kztlBad = '1'; el.style.outline = '2px dashed #e0457b'; el.style.outlineOffset = '3px'; n++; }
      else if (el.dataset.kztlFixed != null) { el.style.outline = '2px solid #11b8b8'; el.style.outlineOffset = '3px'; }
    }
    if (!scrMark.on) {
      scrMark.on = true;
      document.addEventListener('click', (e) => {
        const el = e.target && e.target.closest && e.target.closest('[data-kztl-bad], [data-kztl-fixed]');
        if (!el || !scrEls.includes(el)) return;
        e.preventDefault(); e.stopPropagation();
        scrEdit(el);
      }, true);
    }
    ui.toastAct(n ? `崩れていそうな段落：${n}個（赤い点線）。段落を押すと直せます` : '崩れていそうな段落は見つかりませんでした', 'このまま訳す', () => { skipScrOnce = true; translateInPlace(false); }, 12000);
  }
  // 直す欄
  let scrBox = null;
  function scrEdit(el) {
    if (!scrBox) {
      const h = document.createElement('div');
      h.style.cssText = 'all:initial;position:fixed;left:0;right:0;bottom:0;z-index:2147483646;';
      const r = h.attachShadow({ mode: 'open' });
      r.innerHTML = `<style>
        .b{box-sizing:border-box;margin:0 8px 8px;padding:12px;background:#fff;border-radius:14px;box-shadow:0 6px 30px rgba(0,0,0,.25);font:14px/1.5 system-ui,sans-serif;color:#2b3a3a}
        .t{font-weight:700;margin-bottom:4px}.s{font-size:12px;color:#6b7a7a;margin-bottom:6px}
        textarea{box-sizing:border-box;width:100%;height:30vh;font:16px/1.7 system-ui,sans-serif;padding:8px;border:1px solid #cfdede;border-radius:10px}
        .r{display:flex;gap:8px;justify-content:flex-end;margin-top:8px}
        button{border:0;border-radius:999px;padding:8px 16px;font:600 14px system-ui,sans-serif}
        .ok{background:#11b8b8;color:#fff}.no{background:#eef5f5;color:#2b3a3a}.re{background:none;color:#c4613a;margin-right:auto;padding-left:0}
      </style><div class=b><div class=t>崩れた字を直す</div><div class=s>画面の字を見ながら、正しい字に直してください（□や見慣れない字が崩れた字です）</div>
      <textarea spellcheck=false></textarea><div class=r><button class=re type=button>元に戻す</button><button class=no type=button>やめる</button><button class=ok type=button>保存</button></div></div>`;
      document.documentElement.appendChild(h);
      scrBox = { h, ta: r.querySelector('textarea'), ok: r.querySelector('.ok'), no: r.querySelector('.no'), re: r.querySelector('.re'), el: null };
      scrBox.no.onclick = () => { scrBox.h.hidden = true; };
      scrBox.ok.onclick = () => {
        const el = scrBox.el, v = scrBox.ta.value.trim();
        scrBox.h.hidden = true;
        if (!el || !v) return;
        const k = el.dataset.kztlFixed != null ? el.dataset.kztlFixed : scrText(el);
        const m = GM_getValue(scrKey(), {}) || {};
        m[k] = v; GM_setValue(scrKey(), m);
        el.textContent = v; el.dataset.kztlFixed = k; el.removeAttribute('data-kztl-bad');
        el.style.outline = '2px solid #11b8b8';
        const left = scrEls.filter(x => x.isConnected && x.dataset.kztlBad).length;
        ui.toastAct(left ? `保存しました（崩れていそうな段落：あと${left}個）` : '保存しました。崩れていそうな段落はもうありません', '訳す', () => { skipScrOnce = true; translateInPlace(false); }, 8000);
      };
      scrBox.re.onclick = () => {
        const el = scrBox.el;
        scrBox.h.hidden = true;
        if (!el || el.dataset.kztlFixed == null) return;
        const k = el.dataset.kztlFixed;
        const m = GM_getValue(scrKey(), {}) || {};
        delete m[k]; GM_setValue(scrKey(), m);
        el.textContent = k; el.removeAttribute('data-kztl-fixed');
        if (scrBad(k)) { el.dataset.kztlBad = '1'; el.style.outline = '2px dashed #e0457b'; } else el.style.outline = '';
      };
    }
    scrBox.el = el;
    scrBox.ta.value = el.dataset.kztlFixed != null ? el.textContent.trim() : scrText(el);
    scrBox.re.hidden = el.dataset.kztlFixed == null;
    scrBox.h.hidden = false;
    setTimeout(() => { try { scrBox.ta.focus(); } catch { /* なし */ } }, 50);
  }
  async function translateInPlace(force) {
    if (busy) { fixBadOnce = false; return; }
    if (OUT_X && curLang() === OUT_LANG) return ui.toast(OUT_ZH ? '此页面已经是中文' : 'This page is already in English');
    // カカオの演出ビューアのように、表示中の数文だけが文字になっている作りなら「表示中の文だけ訳す」
    // カカオページは、グループの大小に関係なくいつも「表示中の文を文字だけ差し替え」で訳す
    // （要素を作り替えるとビューアが壊れるため。訳した文は全グループ分まとめて記録・保存される）
    if (/page\.kakao/.test(location.host)) return translateShown(force);
    if (isQidian() && siteBody()) {
      // 起点：画面の章が、訳している章と違えば、その章を新しく訳す（前の章の訳はそのまま残す）
      const pick = qdPick();
      if (pick && pick !== qdCur) {
        if (inPlaceOn) { stopLive(); stopKeep(); applied.clear(); inPlaceOn = false; ui.fabLabel('訳'); }
        qdCur = pick;
      }
    }
    const live = [...applied.keys()].some(e => e.isConnected);
    if (inPlaceOn && live && !force && !fixBadOnce) return restore();
    if (inPlaceOn && (!live || force || fixBadOnce)) restore();
    const fixNow = fixBadOnce; fixBadOnce = false;

    if (postypeShowsJa()) return ui.toast('Postypeの自動翻訳（日本語）が表示されています。ページの「原文を見る」で韓国語に切り替えてから「訳」を押してください', 8000);
    const roots = findBodies();
    if (!roots.length) return ui.toast('本文が見つかりません。拡張メニューの「本文エリアを手動で選ぶ」か「診断」を使ってください');
    await prepBodies(cfg(), roots);
    // コメント・前後の話へのリンク・おすすめ作品などの段落は訳さない
    const els = roots.flatMap(r => collectParas(r).filter(el => !inNonBody(el, r) && !isUiWord(el.textContent)));
    if (curLang() === 'zh') scrApply(els); // 自分で直した字を入れる
    copyCtx = null;
    const srcs = els.map(serialize);
    const src = srcs.map(stripTags).join('\n\n');
    lastCacheBase = 'cache2:' + hash(pageLoc() + src); // 「この話の訳を消す」で使う
    lastSrcs = srcs;
    const key = tagged(lastCacheBase);

    if (force) GM_deleteValue(key + ':fx');
    let cached = !force && GM_getValue(key);
    if (cached) cached = cached.map((t, i) => clean(t, srcs[i]));
    if (cached) {
      saveParas(srcs, cached);
      applyTr(els, cached);
      copyCtx = { roots, els, tr: cached, srcs, href: pageId() };
      setLast(cached.map((t, i) => toPlain(els[i], t ?? srcs[i])).join('\n\n'));
      snapLater(); // 保存済みの訳を出したときも控えを作り直す
      const c0 = cfg();
      const bad = cached.filter((t, i) => needsFix(t, srcs[i])).length;
      // 自動修正は1話につき1回だけ（わざと韓国語の演出などで毎回料金がかかるのを防ぐ）
      // 自動の直しを使ったあと：お知らせのボタンで、その段落だけ直せる（イカ墨ノベルの中など、メニューが出せない画面でも）
      if (bad) markBad(els, cached, srcs);
      if (bad && c0.key && GM_getValue(key + ':fx') && !fixNow)
        return ui.toastAct(`保存済みの${provName()}版の訳を表示中（${badMsg(cached, srcs)}）`, 'その段落だけ直す', () => { fixBadOnce = true; translateInPlace(false); });
      if (!bad || !c0.key || (GM_getValue(key + ':fx') && !fixNow)) return ui.toast(bad ? `保存済みの${provName()}版の訳を表示中（${bad}段落は${L().name}のまま。メニューの「おかしい段落だけ訳し直す」で、その段落だけ直せます）` : fixNow ? '直す段落はありませんでした' : `保存済みの${provName()}版の訳を表示中`, bad ? 5000 : 2500);
      GM_setValue(key + ':fx', 1);
      // 保存済みの訳に韓国語が残っていたら、その段落だけ自動で直す
      setBusy(true);
      try {
        const tr0 = cached.slice();
        copyCtx.tr = tr0;
        const fx = await fixLeftovers(c0, els, srcs, tr0, src.length <= 30000 ? src : '', tr0.slice(0, 10).filter(Boolean).map(stripTags).join('\n\n'), new Set());
        GM_setValue(key, tr0);
        markBad(els, tr0, srcs);
        if (fx.left) ui.toastAct(`保存済みの訳を表示中（${badMsg(tr0, srcs)}${fx.err ? '／エラー: ' + fx.err.message : ''}）`, 'その段落だけ直す', () => { fixBadOnce = true; translateInPlace(false); });
        else ui.toast(`保存済みの訳の${L().name}部分を直しました`, 5000);
      } catch (e) {
        ui.toast('エラー: ' + e.message);
      } finally {
        setBusy(false);
      }
      return;
    }

    const c = cfg();
    if (!c.key) { ui.open(); ui.status('APIキーを設定してください'); return ui.settings(true, 'novel'); }
    // 文字が崩されている章は送らない（中国語のときだけ調べる。AIは使わない）
    const skipScr = skipScrOnce; skipScrOnce = false;
    if (curLang() === 'zh' && !force && !skipScr) {
      const why = scrambled(els, src);
      if (why) return ui.toastAct(`この章は文字が崩されています（${why}）。送っていないので料金はかかっていません`, '崩れた所を見る', () => scrMark(els), 12000);
    }

    // 段落ごとの記録にある段落は、そのまま使う（料金なし）
    const pm = force ? {} : getParaMap();
    const tr = srcs.map(x => (pm[x] != null ? pm[x] : null));
    const need = srcs.map((_, i) => i).filter(i => tr[i] == null);
    if (!need.length) {
      applyTr(els, tr);
      copyCtx = { roots, els, tr, srcs, href: pageId() };
      GM_setValue(key, tr);
      setLast(tr.map((t, i) => toPlain(els[i], t ?? srcs[i])).join('\n\n'));
      return ui.toast('保存済みの訳を表示中（段落ごとの記録から）', 2500);
    }
    if (need.length < srcs.length) { applyTr(els, tr); ui.toast(`記録にある${srcs.length - need.length}段落はそのまま表示、残り${need.length}段落を翻訳します`, 2500); }
    const chunks = makeChunks(need.map(i => srcs[i].length), chunkOf(c), c.quickStart).map(g => g.map(j => need[j]));
    // 原文全体（文脈用）は、分けて送るときか、一部だけ訳すときに付ける。訳す部分が原文の7割以上なら、それ自体がほぼ原文全体なので付けない（同じ文を二重に送らない）
    const ctxWhole = src.length <= 30000 ? src : '';
    const needLen = need.reduce((a, i) => a + srcs[i].length, 0), allLen = srcs.reduce((a, s) => a + s.length, 0) || 1;
    const whole = (chunks.length > 1 || (need.length < srcs.length && needLen < allLen * 0.7)) ? ctxWhole : '';
    const fixWhole = (chunks.length > 1 || need.length < srcs.length) ? ctxWhole : ''; // 韓国語の残りの直しは今まで通り
    const par = Math.max(1, +c.parallel || 1);

    copyCtx = { roots, els, tr, srcs, href: pageId() };
    let finished = 0, blocked = 0, lastErr = null;
    const blockedSet = new Set();
    chunkFail = null;
    setBusy(true);
    ui.toast(`本文${src.length}字・${els.length}段落 / 翻訳中 0 / ${chunks.length}`);
    const joinIdx = ids => ids.map(i => tr[i]).filter(t => t != null).map(stripTags).join('\n\n');
    const doChunk = async k => {
      const ref = par > 1 ? (k ? joinIdx(chunks[0]) : '') : joinIdx(chunks.slice(0, k).flat());
      const user = buildUser(c, whole, ref, par > 1 ? 'この話の冒頭の訳文' : '直前までの訳文の末尾',
        chunks[k].map(i => `[[${i + 1}]] ${srcs[i]}`).join('\n\n'));
      user.keepCache = chunks.length > 1; // 分けて送るときだけ共通部分をキャッシュに残す（2回目以降が95%引き）
      let res, why = '';
      try {
        // 訳し終わった段落から順に、その場でページに反映する
        const onText = part => {
          const m = parseNum(part);
          if (!m.size) return;
          const maxN = Math.max(...m.keys());
          let changed = false;
          for (const i of chunks[k]) {
            const n = i + 1;
            if (n < maxN && m.has(n) && tr[i] == null) { tr[i] = clean(m.get(n), srcs[i]); changed = true; }
          }
          if (changed) {
            applyTr(els, tr);
            ui.toast(`翻訳中… ${tr.filter(t => t != null).length} / ${els.length}段落`);
          }
        };
        res = await withRetry(m => llm(c, sysNum(), user, m, onText), modelList(c),
          (...a) => ui.toast(waitMsg(...a)));
      } catch (e) {
        res = '';
        // 途中で止められたときは、最後まで訳せた段落だけ使う（残りはあとで小さく分けて訳し直す）
        if (/^(BLOCKED|CUT)/.test(e.message) && e.partial) { const cn = cutNum(e.partial); res = [...parseNum(e.partial)].filter(([n]) => n < cn).map(([n, t]) => `[[${n}]] ${t}`).join('\n\n'); why = stopWhy(e.message); }
        else if (/^BLOCKED/.test(e.message)) { blocked += chunks[k].length; chunks[k].forEach(i => blockedSet.add(i)); }
        else { lastErr = e; why = 'エラー: ' + e.message; } // 1つの塊が失敗しても止めず、あとで訳し直す
      }
      const m = parseNum(res);
      for (const i of chunks[k]) if (m.has(i + 1)) tr[i] = clean(m.get(i + 1), srcs[i]);
      // 半分も読み取れなかった塊は、理由を覚えておく（お知らせに出す）
      if (chunks[k].filter(i => m.has(i + 1)).length < chunks[k].length * 0.5 && !chunks[k].every(i => blockedSet.has(i)))
        chunkFail = why ? { err: why.replace(/^エラー: /, ''), head: '', label: why } : { err: '', head: String(res || '') };
      finished++;
      applyTr(els, tr);
      setLast(tr.map((t, i) => toPlain(els[i], t ?? srcs[i])).join('\n\n'));
      ui.toast(`本文${src.length}字・${els.length}段落 / 翻訳中 ${finished} / ${chunks.length}`);
    };
    try {
      await doChunk(0);
      await pool(par, chunks.length - 1, i => doChunk(i + 1));
      // 1段落も訳せなかった（キー間違いなど）ときは保存せずにエラーを出す
      if (lastErr && !need.some(i => tr[i] != null)) throw lastErr;

      // 韓国語が残った段落・抜けた段落だけ自動で訳し直す
      const fx = await fixLeftovers(c, els, srcs, tr, fixWhole, joinIdx(chunks[0]), blockedSet);
      const left = fx.left;
      if (fx.err) lastErr = fx.err;
      GM_setValue(key, tr);
      saveParas(srcs, tr);
      saveTail(tr.filter(t => t != null).join('\n'));
      updateSheet(c, src, tr.filter(t => t != null).map(stripTags).join('\n\n'));
      const msgs = [];
      if (blockedSet.size) msgs.push(`${blockedSet.size}段落はブロックされ原文のまま`);
      markBad(els, tr, srcs);
      if (left) msgs.push(badMsg(tr, srcs));
      if (left && lastErr) msgs.push('エラー: ' + lastErr.message);
      if (left) ui.toastAct(`完了（${msgs.join('／')}）`, 'その段落だけ直す', () => { fixBadOnce = true; translateInPlace(false); });
      else ui.toast(msgs.length ? `完了（${msgs.join('／')}）` : `完了（${els.length}段落）`, msgs.length ? 6000 : 3000);
    } catch (e) {
      ui.toast('エラー: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  // ---------- 訳の記録の書き出し・読み込み（ほかの端末へ移す） ----------
  const DATA_PREFIX = /^(cache2?:|live:|para:|sheet:|gloss:|tail:|sel:|pos:|force:|ep:)/;
  function backupJson(remote) {
    const data = {};
    for (const k of GM_listValues()) if (DATA_PREFIX.test(k)) data[k] = GM_getValue(k);
    // クラウドにだけある記録（ほかの端末で訳した分など）も残す
    if (remote && typeof remote === 'object') for (const [k, v] of Object.entries(remote)) if (DATA_PREFIX.test(k)) data[k] = mergeValue(k, data[k] ?? null, v);
    // 設定（用語集・指示・モデルなど）も一緒に。APIキーとGitHubの鍵は入れない
    const settings = Object.assign({}, GM_getValue('cfg', {}));
    delete settings.keys; delete settings.key; delete settings.gistToken; delete settings.gistId;
    return { json: JSON.stringify({ kztl: 1, exportedAt: new Date().toISOString(), data, settings }), n: Object.keys(data).length };
  }

  // ---------- クラウド（GitHub Gist・非公開）への自動バックアップ ----------
  const GIST_FILE = 'novel-translator-backup.json';
  function gh(method, url, token, body) {
    return new Promise((ok, ng) => GM_xmlhttpRequest({
      method, url, data: body ? JSON.stringify(body) : undefined,
      headers: Object.assign({ Accept: 'application/vnd.github+json' }, token ? { Authorization: 'Bearer ' + token } : {}, body ? { 'Content-Type': 'application/json' } : {}),
      onload: r => (r.status >= 200 && r.status < 300 ? ok(r.responseText) : ng(new Error(r.status + ' ' + (r.responseText || '').slice(0, 120)))),
      onerror: () => ng(new Error('通信エラー')), ontimeout: () => ng(new Error('時間切れ')), timeout: 60000,
    }));
  }
  // 自分のGistからバックアップを探す（新しい端末でも、前のバックアップに足していく）
  async function findGist(token) {
    const list = JSON.parse(await gh('GET', 'https://api.github.com/gists?per_page=100', token));
    const g = Array.isArray(list) ? list.find(x => x && x.files && x.files[GIST_FILE]) : null;
    return g ? g.id : '';
  }
  async function readGist(id, token) {
    const g = JSON.parse(await gh('GET', 'https://api.github.com/gists/' + id, token));
    const file = g.files && g.files[GIST_FILE];
    if (!file) return null;
    return file.truncated ? await gh('GET', file.raw_url, token) : file.content;
  }
  let backupRunning = false, backupAgain = false;
  async function backupNow(manual) {
    const c = GM_getValue('cfg', {});
    const token = (c.gistToken || '').trim();
    if (!token) { if (manual) ui.toast('設定でGitHubのトークンを入れてください', 4000); return; }
    if (backupRunning) { backupAgain = true; if (manual) ui.toast('クラウドに保存中です', 2000); return; }
    backupRunning = true;
    backupDirty = false; // 送っている間に増えた訳は、次の回で送る
    try {
      let id = c.gistId || await findGist(token);
      // クラウドの記録と合わせてから上書きする（ほかの端末の訳を消さない）
      let remote = null;
      if (id) {
        try { const t = await readGist(id, token); remote = t ? JSON.parse(t).data : null; }
        catch (e) { if (/^404/.test(e.message)) id = ''; else throw e; }
      }
      const { json, n } = backupJson(remote);
      const body = { description: '韓国小説 丸ごと翻訳のバックアップ', files: { [GIST_FILE]: { content: json } } };
      if (id) await gh('PATCH', 'https://api.github.com/gists/' + id, token, body);
      else id = JSON.parse(await gh('POST', 'https://api.github.com/gists', token, Object.assign({ public: false }, body))).id;
      if (id !== c.gistId) KZ_SET('cfg', Object.assign({}, GM_getValue('cfg', {}), { gistId: id }));
      KZ_SET('backupAt', Date.now());
      if (manual) ui.toast(`クラウドに保存しました（${n}件）`, 3000);
    } catch (e) {
      backupDirty = true;
      if (manual) ui.toast('クラウド保存に失敗：' + e.message, 5000);
    } finally {
      backupRunning = false;
      // 保存中に増えた訳は、少し待ってからもう一度送る
      if (backupAgain) { backupAgain = false; if (backupDirty) scheduleBackup(); }
    }
  }
  function scheduleBackup() {
    clearTimeout(backupTimer);
    // 訳が続いている間はまとめて、最後の変更から1分後に1回だけ送る
    backupTimer = setTimeout(() => {
      const c = GM_getValue('cfg', {});
      if (backupDirty && c.gistToken && c.autoBackup !== false) backupNow(false);
    }, 60000);
  }
  async function restoreFromCloud() {
    const c = GM_getValue('cfg', {});
    const token = (c.gistToken || '').trim();
    if (!token) return ui.toast('設定でGitHubのトークンを入れてください', 4000);
    try {
      let id = c.gistId;
      if (!id) { // 新しい端末ではIDが無いので、自分のGistから探す
        id = await findGist(token);
        if (!id) return ui.toast('クラウドにバックアップが見つかりません', 4000);
        KZ_SET('cfg', Object.assign({}, GM_getValue('cfg', {}), { gistId: id }));
      }
      const text = await readGist(id, token);
      if (!text) return ui.toast('クラウドにバックアップが見つかりません', 4000);
      importData(text);
    } catch (e) { ui.toast('クラウドから読み込めません：' + e.message, 5000); }
  }

  function exportData() {
    const { json } = backupJson();
    const data = JSON.parse(json).data;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'novel-translator-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    ui.toast(`訳の記録と設定を書き出しました（${Object.keys(data).length}件）。APIキーは含まれません`, 4000);
  }

  // 同じ話の記録が両方にあるときは合わせる（訳は多い方・新しい方を残す）
  function mergeValue(k, cur, inc) {
    if (cur == null) return inc;
    if (k.startsWith('para:') && typeof cur === 'object') return Object.assign({}, cur, inc);
    if (k.startsWith('live:') && typeof cur === 'object') {
      const out = Object.assign({}, cur);
      out.map = Object.assign({}, inc.map || {}, cur.map || {});
      out.meta = Object.assign({}, inc.meta || {}, cur.meta || {});
      const cnt = v => (v.scenes || []).reduce((a, x) => a + x.length, 0);
      if (cnt(inc) > cnt(cur)) { out.scenes = inc.scenes; out.layouts = inc.layouts; }
      out.order = [...new Set([...(cur.order || []), ...(inc.order || [])])];
      return out;
    }
    if (k.startsWith('tail:')) return (inc.at || 0) > (cur.at || 0) ? inc : cur;
    if (Array.isArray(cur) && Array.isArray(inc)) return cur.map((t, i) => t ?? inc[i]);
    return cur; // 作品メモなど：今の端末のものを優先
  }

  function importData(text) {
    let j;
    try { j = JSON.parse(text); } catch { return ui.toast('読み込めません：ファイルの形式が違います', 4000); }
    if (!j || !j.data || typeof j.data !== 'object') return ui.toast('読み込めません：このスクリプトの書き出しファイルではありません', 4000);
    let n = 0;
    for (const [k, v] of Object.entries(j.data)) {
      if (!DATA_PREFIX.test(k)) continue;
      GM_setValue(k, mergeValue(k, GM_getValue(k, null), v));
      n++;
    }
    let setMsg = '';
    if (j.settings && typeof j.settings === 'object') {
      const cur = GM_getValue('cfg', {});
      const inc = Object.assign({}, j.settings); delete inc.keys; delete inc.key; delete inc.gistToken; delete inc.gistId;
      // こっちの端末のAPIキー・GitHubの鍵はそのまま残す
      KZ_SET('cfg', Object.assign({}, cur, inc, { keys: cur.keys || {} }));
      setMsg = '・設定も反映';
    }
    liveData = null;
    ui.toast(`訳の記録を読み込みました（${n}件${setMsg}）。APIキーは含まれていません`, 5000);
  }

  // ---------- アプリ版：イカ墨翻訳のデータを、イカ墨ノベルのドライブ同期で一緒に同期する ----------
  // 同期するもの：訳の記録（cache・para・live）・作品メモ（sheet）・前の話の続き（tail）・挿絵ありの印（ilmark）・
  //   まんが（WT）の記録（ezc_*）・設定（APIキー・GitHubの鍵は入れない）。訳した話をノベルに送る記録（ep:）や、ボタンの位置などは入れない。
  // 前回の同期のときの中身の印（kzsync:h）と比べて、こっちで変わった・向こうで変わった・消した を見分ける（両方で変わったら合わせる）
  const SYNC_RE = /^(cache2?:|live:|para:|sheet:|gloss:|tail:|ilmark:|ezc_(c|p|w|a|h|e|t):)/;
  const SECRET_CFG = ['keys', 'key', 'gistToken', 'gistId'];
  const cfgForSync = () => { const c = Object.assign({}, GM_getValue('cfg', {}) || {}); SECRET_CFG.forEach(k => delete c[k]); return c; };
  const syncHash = v => hash(JSON.stringify(v));
  let syncBusy = false;
  async function kzTrSync(io) {
    if (syncBusy) return { busy: true };
    syncBusy = true;
    const mark0 = GM_getValue('kzsync:dirty', 0); // 同期を始めたときの印（同期中に変わったら、印は残す）
    let yT = performance.now();
    const breathe = async () => { if (performance.now() - yT > 30) { await new Promise(r => setTimeout(r, 0)); yT = performance.now(); } }; // 画面を止めないように休む
    try {
      let R = null;
      const raw = await io.read();
      if (raw) { try { R = JSON.parse(raw); } catch { R = null; } }
      if (R && (R.kzsync !== 1 || typeof R.data !== 'object' || !R.data)) R = null;
      const Rd = R ? R.data : {}, Rh = R ? (R.h || {}) : {};
      const S = (R && GM_getValue('kzsync:h', null)) || {};   // 向こうのファイルがないときは、前回の印を使わない（向こうの「消した」と間違えない）
      const fresh = !GM_getValue('kzsync:h', null);   // この端末で初めての同期：両方にあるものは、向こう（今までの端末）を優先して合わせる
      const L = {}, Lh = {};
      for (const k of GM_listValues()) {
        if (!SYNC_RE.test(k)) continue;
        const v = GM_getValue(k, null);
        if (v == null) continue;
        L[k] = v; Lh[k] = syncHash(v);
        await breathe();
      }
      L.cfg = cfgForSync(); Lh.cfg = syncHash(L.cfg);
      const out = {}, outH = {};
      let pulled = 0;
      for (const k of new Set([...Object.keys(L), ...Object.keys(Rd), ...Object.keys(S)])) {
        if (k !== 'cfg' && !SYNC_RE.test(k)) continue;
        await breathe();
        const inL = k in L, inR = k in Rd, s = S[k];
        const lCh = inL ? Lh[k] !== s : s !== undefined;        // こっちで変えた（または消した）
        const rCh = !R ? false : inR ? Rh[k] !== s : s !== undefined;   // 向こうで変えた（または消した）
        let res;
        if (!rCh) res = inL ? L[k] : undefined;
        else if (!lCh) res = inR ? Rd[k] : undefined;
        else if (inL && inR) {
          if (k === 'cfg') res = fresh ? Rd[k] : L[k];
          else if (/^ezc_w:/.test(k) && L[k] && Rd[k] && typeof L[k] === 'object') res = (Rd[k].at || 0) > (L[k].at || 0) ? Rd[k] : L[k];
          else res = fresh ? mergeValue(k, Rd[k], L[k]) : mergeValue(k, L[k], Rd[k]);   // 訳は両方を合わせる。作品メモなどはこっちを優先（初めての端末は向こうを優先）
        } else res = inL ? L[k] : Rd[k];             // 片方で消して、もう片方で書き換えた → 書き換えた方を残す
        if (res === undefined) {
          if (inL && k !== 'cfg') { GM_deleteValue(k); pulled++; }
          continue;
        }
        const hs = syncHash(res);
        if (!inL || hs !== Lh[k]) {
          if (k === 'cfg') {
            const cur = GM_getValue('cfg', {}) || {};
            const next = Object.assign({}, res);
            SECRET_CFG.forEach(f => { if (cur[f] !== undefined) next[f] = cur[f]; else delete next[f]; });
            KZ_SET('cfg', next);
          } else KZ_SET(k, res);
          pulled++;
        }
        out[k] = res; outH[k] = hs;
      }
      const ks = Object.keys(outH);
      const same = !!R && ks.length === Object.keys(Rh).length && ks.every(k => Rh[k] === outH[k]);
      if (!same) await io.write(JSON.stringify({ kzsync: 1, at: Date.now(), h: outH, data: out }));
      KZ_SET('kzsync:h', outH);
      // 同期の間に変わったものがなければ、印を消す（同期で取り込んだ分は KZ_SET なので印は付かない）
      try { if (GM_getValue('kzsync:dirty', 0) === mark0) KZ_DEL('kzsync:dirty'); } catch { /* 次も同期するだけ */ }
      if (pulled) liveData = null;
      return { pulled, pushed: !same, keys: ks.length };
    } finally {
      syncBusy = false;
    }
  }
  // イカ墨ノベル（アプリ版）の画面だけ：ノベルのドライブ同期から呼んでもらう
  try {
    if (typeof GM_info !== 'undefined' && GM_info && GM_info.scriptHandler === 'IkasumiApp' && onKzNovel() && window.top === window.self)
      window.__kzTrSync = kzTrSync;
      // この端末で、前の同期から変わったものがあるか（初めての同期なら、ある）
      // 設定は画面から直接保存されるので印が付かないことがある：前の同期の時の設定と見比べる（小さいので軽い）
      window.__kzTrSyncDirty = () => {
        try {
          if (GM_getValue('kzsync:dirty', 0)) return true;
          const h = GM_getValue('kzsync:h', null);
          return !h || h.cfg !== syncHash(cfgForSync());
        } catch { return true; }
      };
  } catch (e) { }

  // ---------- UI ----------
  const ui = (() => {
    const host = document.createElement('div');
    host.id = 'kztl-host';
    const root = host.attachShadow({ mode: 'open' });
    const STYLE = `<style>
      :host { all: initial; }
      [hidden] { display: none !important; }
      .dock { --ac: #5465e8; --ac2: #3b4bd0; --on: #12a58a; --on2: #0b8a73;
        position: fixed; right: 16px; bottom: 18px; z-index: 2147483647; display: grid;
        grid-template-columns: auto auto; gap: 10px; align-items: center; justify-items: center;
        touch-action: none; opacity: .88; transition: opacity .2s; }
      .dock:hover, .dock:active, .dock.dragging { opacity: 1; }
      .dock.dragging .fab { transform: scale(1.06); box-shadow: 0 10px 24px rgba(20,24,40,.3); }
      .fab { position: relative; width: 54px; height: 54px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
        background: linear-gradient(145deg, var(--ac), var(--ac2)); color: #fff;
        font: 700 19px/1 system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; letter-spacing: 0;
        box-shadow: 0 4px 14px rgba(59,75,208,.38), 0 1px 3px rgba(0,0,0,.18);
        transition: transform .12s ease, box-shadow .2s ease, filter .12s ease, background .25s ease;
        -webkit-tap-highlight-color: transparent; }
      .fab.sub { width: 42px; height: 42px; font-size: 15px; font-weight: 600; color: #2b3447;
        background: rgba(255,255,255,.94); border: 1px solid rgba(20,30,60,.08);
        box-shadow: 0 3px 10px rgba(20,24,40,.16); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
      @media (prefers-color-scheme: dark) {
        .fab.sub { color: #e7e9f2; background: rgba(38,42,56,.92); border-color: rgba(255,255,255,.08); }
      }
      .fab.main.on { background: linear-gradient(145deg, var(--on), var(--on2)); box-shadow: 0 4px 14px rgba(11,138,115,.38), 0 1px 3px rgba(0,0,0,.18); }
      /* 押した瞬間：沈み込む */
      .fab.pressed, .fab:active { transform: scale(.86); filter: brightness(.9); }
      /* 押した瞬間：光の輪が広がる／受け付けられないとき：小さく揺れる */
      .fab.tap::after { content: ""; position: absolute; inset: -3px; border-radius: 50%; border: 3px solid rgba(84,101,232,.55); animation: kz-tap .45s ease-out forwards; pointer-events: none; }
      @keyframes kz-tap { from { transform: scale(.9); opacity: 1; } to { transform: scale(1.45); opacity: 0; } }
      .fab.nope { animation: kz-nope .3s; }
      @keyframes kz-nope { 0%,100% { translate: 0 } 25% { translate: -4px 0 } 75% { translate: 4px 0 } }
      /* 押したあと：波紋が広がる */
      .fab.flash { animation: kz-ring .5s ease-out; }
      .fab.sub.flash { animation: kz-ring-sub .5s ease-out; }
      @keyframes kz-ring { 0% { box-shadow: 0 0 0 0 rgba(84,101,232,.55), 0 4px 14px rgba(59,75,208,.38); }
        100% { box-shadow: 0 0 0 16px rgba(84,101,232,0), 0 4px 14px rgba(59,75,208,.38); } }
      @keyframes kz-ring-sub { 0% { box-shadow: 0 0 0 0 rgba(84,101,232,.45), 0 3px 10px rgba(20,24,40,.16); }
        100% { box-shadow: 0 0 0 13px rgba(84,101,232,0), 0 3px 10px rgba(20,24,40,.16); } }
      /* 翻訳中：ボタンのまわりをくるくる */
      .fab.main.busy::before { content: ""; position: absolute; inset: -5px; border-radius: 50%;
        border: 3px solid rgba(84,101,232,.18); border-top-color: var(--ac); animation: kz-spin .8s linear infinite; }
      .fab.main.on.busy::before { border-color: rgba(18,165,138,.18); border-top-color: var(--on); }
      @keyframes kz-spin { to { transform: rotate(360deg); } }
      .fab:focus-visible, button:focus-visible { outline: 2px solid #7d8cf5; outline-offset: 2px; }
      .panel { --ac: #5465e8; --bg: #f3f4f8; --card: #fff; --line: rgba(20,30,60,.1); --mute: #6a7285;
        position: fixed; inset: 0; z-index: 2147483647; display: flex; flex-direction: column;
        background: var(--bg); color: #1d2330; }
      @media (prefers-color-scheme: dark) { .panel { --bg: #13151c; --card: #1c1f29; --line: rgba(255,255,255,.08); --mute: #9aa1b3; color: #e2e5ee; } }
      .bar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 10px 14px;
        background: var(--card); border-bottom: 1px solid var(--line); font: 14px system-ui, sans-serif;
        box-shadow: 0 1px 8px rgba(0,0,0,.04); }
      button { font: 500 14px system-ui, sans-serif; padding: 8px 14px; border-radius: 10px; border: 1px solid var(--line, rgba(127,127,127,.3));
        background: var(--card, transparent); color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent;
        transition: transform .1s ease, background .15s ease, box-shadow .15s ease; }
      button:hover { background: rgba(84,101,232,.08); }
      button:active, button.pressed { transform: scale(.95); background: rgba(84,101,232,.18); }
      button.primary { background: var(--ac); border-color: var(--ac); color: #fff; box-shadow: 0 2px 8px rgba(84,101,232,.3); }
      button.primary:hover { background: #4757da; }
      button.primary:active, button.primary.pressed { background: #3b4bd0; }
      .st { margin-left: auto; color: var(--mute); font-size: 13px; }
      .scroll { flex: 1; overflow: auto; }
      .text { max-width: 36em; margin: 0 auto; padding: 32px 20px 120px; letter-spacing: .02em;
        font: 18px/2 "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif; }
      .text p { margin: 0 0 1em; }
      .cfg { max-width: 36em; margin: 16px auto 40px; padding: 20px 18px; display: grid; gap: 16px; font: 14px/1.5 system-ui, sans-serif;
        background: var(--card); border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 2px 12px rgba(0,0,0,.04); }
      .cfg label { display: grid; gap: 6px; color: var(--mute); font-size: 13px; }
      .cfg label > input, .cfg label > select, .cfg label > textarea { color: #1d2330; font-size: 15px; }
      @media (prefers-color-scheme: dark) { .cfg label > input, .cfg label > select, .cfg label > textarea { color: #e2e5ee; } }
      input, select, textarea { font: inherit; padding: 10px 12px; border-radius: 10px; color: inherit;
        border: 1px solid var(--line, rgba(127,127,127,.35)); background: var(--bg, transparent); outline: none;
        transition: border-color .15s ease, box-shadow .15s ease; }
      input:focus, select:focus, textarea:focus { border-color: var(--ac); box-shadow: 0 0 0 3px rgba(84,101,232,.18); }
      input[type=checkbox] { width: 20px; height: 20px; padding: 0; accent-color: var(--ac); flex: none; }
      textarea { min-height: 10em; line-height: 1.6; }
      .row { display: flex; gap: 8px; flex-wrap: wrap; }
      .row button { flex: 1; }
      .cfg label.check { display: flex; gap: 10px; align-items: center; color: inherit; font-size: 14px; }
      .cfg-novel, .cfg-wt { display: grid; gap: 16px; }
      .cfg-novel[hidden], .cfg-wt[hidden], .wt-work[hidden] { display: none; }
      .wt-work { display: grid; gap: 16px; }
      .cfg .hint { color: var(--mute); font-size: 12px; margin-top: -8px; }
      .cfg .sheet-help { line-height: 1.7; margin-bottom: 8px; }
      .wtsw { display: flex !important; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 14px; border: 2px solid var(--line); background: var(--bg); cursor: pointer; color: inherit !important; transition: border-color .2s, background .2s; }
      .wtsw.on { border-color: var(--ac); background: rgba(84,101,232,.08); }
      .wtsw-text { flex: 1; display: grid; gap: 2px; }
      .wtsw-text b { font-size: 16px; }
      .wtsw-host { color: var(--mute); font-size: 12px; }
      .wtsw-st { font-size: 13px; font-weight: 700; color: var(--mute); }
      .wtsw.on .wtsw-st { color: var(--ac); }
      .wtsw input { position: absolute; opacity: 0; width: 1px; height: 1px; }
      .wtsw .sw { position: relative; flex: none; width: 52px; height: 30px; border-radius: 15px; background: #c3c7d4; transition: background .2s; }
      .wtsw .sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.25); transition: transform .2s; }
      .wtsw.on .sw { background: var(--ac); }
      .wtsw.on .sw::after { transform: translateX(22px); }
      .wtsw input:focus-visible + .sw { outline: 2px solid #7d8cf5; outline-offset: 2px; }
      .modesw { display: flex; gap: 4px; padding: 4px; border-radius: 14px; background: var(--bg); border: 1px solid var(--line); position: sticky; top: 0; z-index: 2; }
      .modesw button { flex: 1; border: 0; background: transparent; font: 700 15px system-ui, sans-serif; padding: 11px 8px; border-radius: 10px; color: var(--mute); box-shadow: none; }
      .modesw button:hover { background: rgba(84,101,232,.06); }
      .modesw button svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; vertical-align: -3.5px; margin-right: 6px; }
      .modesw button { letter-spacing: .04em; }
      .cfg .modehint { margin-top: -6px; text-align: center; }
      .modesw button.on { background: var(--card); color: var(--ac); box-shadow: 0 1px 6px rgba(0,0,0,.12); }
      .cfg .support { margin: 18px 0 4px; padding-top: 14px; border-top: 1px solid var(--line); text-align: center; }
      .cfg .support a { display: inline-block; padding: 9px 18px; border-radius: 999px; background: #fdecef; color: #c2185b; font-weight: 700; text-decoration: none; }
      @media (prefers-color-scheme: dark) { .cfg .support a { background: #3a1f2a; color: #ff8fb1; } }
      .cfg .support small { display: block; margin-top: 6px; opacity: .65; font-size: 11.5px; }
      .cfg .sec { margin: 10px 0 -4px; padding-top: 14px; border-top: 1px solid var(--line); font-weight: 700; font-size: 12px; letter-spacing: .08em; color: var(--ac); }
      .fab { -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; touch-action: none; }
      .fab.main { grid-column: 2; grid-row: 2; }
      .dock.wt .fab.main { visibility: hidden; pointer-events: none; }
      .dock.wt .fab.copy, .dock.wt .fab.save { display: none; }
      .fab.gear { grid-column: 1; grid-row: 2; font-size: 19px; }
      .fab.save { grid-column: 1; grid-row: 1; }
      .fab.copy { grid-column: 2; grid-row: 1; }
      .ildot { grid-column: 2; grid-row: 2; align-self: start; justify-self: end; width: 11px; height: 11px; margin: 1px; border-radius: 50%; background: #ff5a7a; box-shadow: 0 0 0 2px #fff; z-index: 2; pointer-events: none; }
      .ildot[hidden], .dock.wt .ildot { display: none; }
      .text { user-select: text; -webkit-user-select: text; }
      .card { position: fixed; left: 12px; right: 12px; bottom: calc(env(safe-area-inset-bottom, 0px) + 130px); z-index: 2147483646;
        max-height: 40vh; overflow: auto; padding: 14px 40px 14px 16px; border-radius: 12px; background: rgba(255,255,255,.97);
        color: #1a1a1a; box-shadow: 0 4px 18px rgba(0,0,0,.18); font: 17px/1.8 "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif; }
      @media (prefers-color-scheme: dark) { .card { background: rgba(28,32,40,.97); color: #e6e8ec; } }
      .card p { margin: 0 0 .4em; }
      .card p:last-child { margin-bottom: 0; }
      .card-x { position: absolute; top: 6px; right: 6px; width: 30px; height: 30px; padding: 0; border: 0; font-size: 18px; opacity: .6; }
      .ov-layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483645; overflow: hidden; }
      .ov { position: fixed; box-sizing: border-box; pointer-events: none; margin: 0; }
      .toast { position: fixed; left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 32px); box-sizing: border-box;
        top: calc(env(safe-area-inset-top, 0px) + 14px); z-index: 2147483647; padding: 10px 16px;
        border-radius: 14px; background: rgba(24,28,40,.9); color: #fff; font: 500 13.5px/1.55 system-ui, sans-serif;
        box-shadow: 0 8px 24px rgba(0,0,0,.22); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
        animation: kz-pop .22s ease-out; pointer-events: none; }
      .toast .tact { pointer-events: auto; display: inline-block; margin-left: 10px; padding: 4px 12px; border: 0; border-radius: 999px;
        background: #11b8b8; color: #fff; font: 600 13px/1.4 system-ui, sans-serif; cursor: pointer; vertical-align: middle; }
      @keyframes kz-pop { from { opacity: 0; transform: translate(-50%, -8px); } to { opacity: 1; transform: translate(-50%, 0); } }
      iframe.panel { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; padding: 0; margin: 0;
        z-index: 2147483647; background: transparent; display: block; }
    </style>`;
    // 設定・読書パネルはiframeの中に置く。サイト側のキー操作やタップ判定（ページ送りなど）に入力を奪われないようにするため
    const PANEL = trHTML(noExport(`<div class="panel">
      <div class="bar">
        <button data-a="close">閉じる</button>
        <button data-a="redo">再翻訳</button>
        <button data-a="copy">コピー</button>
        <button data-a="set">設定</button>
        <button data-a="works">作品ごとに保存</button>
        <span class="st"></span>
      </div>
      <div class="scroll">
        <div class="text"></div>
        <div class="cfg" hidden>
          <div class="modesw" role="tablist">
            <button data-a="mode-novel" class="on" role="tab"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5C4.7 19 4 18.3 4 17.5z"/><path d="M13 4h5.5c.8 0 1.5.7 1.5 1.5v12c0 .8-.7 1.5-1.5 1.5H13z"/></svg>小説</button>
            <button data-a="mode-wt" role="tab"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3.5" width="16" height="17" rx="2"/><path d="M4 11h16M12 11v9.5"/><path d="M8.5 6.8h5"/></svg>WT</button>
          </div>
          <div class="hint modehint"></div>
          <div class="cfg-novel">
          <label>表示・翻訳の言語 / Language
            <select name="outLang"><option value="ja">日本語</option><option value="en">English</option><option value="zh">中文（简体）</option></select></label>
          <div class="sec">翻訳エンジン</div>
          <label>表示方法
            <select name="mode">
              <option value="inplace">元のページに上書き（サイトの見た目のまま）</option>
              <option value="overlay">別画面で読む</option>
            </select></label>
          <label>原文の言語（自動なら本文の文字から判定）
            <select name="lang">
              <option value="auto">自動</option>
              <option value="ko">韓国語</option>
              <option value="zh">中国語</option>
              <option value="en">英語</option>
            </select></label>
          <label>エンジン
            <select name="provider">
              <option value="gemini">Gemini</option>
              <option value="claude">Claude</option>
              <option value="openai">OpenAI互換（DeepSeekなど）</option>
              <option value="solar">Solar（韓国Upstage・安い）</option>
              <option value="plamo">PLaMo（スマホ・PCで動かす無料の翻訳AI）</option>
            </select></label>
          <label>APIキー（エンジンごとに保存） <input name="key" type="password" autocomplete="off"></label>
          <label>モデル名（空欄で既定） <input name="model"></label>
          <label>一覧から選ぶ <select name="modelPick"><option value="">（選ぶとモデル名に入ります）</option></select></label>
          <label>予備モデル（混雑時に順番に切り替え。カンマ区切り、空欄で既定） <input name="fallback"></label>
          <div class="sec">表示と送り方</div>
          <label>文の中の小さな画像（絵文字・アイコン）の代わりに入れる文字（空欄なら画像のまま） <input name="imgChar" placeholder="例：😄"></label>
          <label class="check"><input type="checkbox" name="illust"> 挿絵の中の文字も訳す（「訳」を押したとき。Geminiのキーを使い、挿絵1枚ごとに料金）</label>
          <label class="check"><input type="checkbox" name="autoMode"> 開いたページに合わせて小説／WTモードを自動で切り替える</label>
          <label class="check"><input type="checkbox" name="jaFont"> 訳文の漢字を日本の字形で表示（韓国風の漢字に違和感があるとき）</label>
          <label class="check"><input type="checkbox" name="bili"> 対訳表示（訳の段落の下に原文を小さく並べる）</label>
          <label class="check"><input type="checkbox" name="adult"> 成人向け表現のブロックを外す（Geminiのみ）</label>
          <label>ベースURL（OpenAI互換のみ） <input name="baseUrl"></label>
          <label>PLaMoのアドレス（PLaMoのみ。空欄なら http://127.0.0.1:8080） <input name="plamoUrl" placeholder="http://127.0.0.1:8080"></label>
          <label class="check"><input type="checkbox" name="quickStart"> 冒頭を先に表示する（オフにすると1話を1回で送れて安くなるが、表示まで待つ）</label>
          <label>同時に送る数（1で順番に。多いほど速いが回数制限に当たりやすい） <input name="parallel" type="number" min="1" max="6"></label>
          <label>1回に送る文字数 <input name="chunk" type="number" min="1000" step="500"></label>
          <div class="sec">用語・作品メモ</div>
          <label>用語集・全作品共通（1行に「原語=訳語」。その話に出てくる語だけ送る） <textarea name="glossary" placeholder="例：&#10;도깨비=トッケビ"></textarea></label>
          <label><span class="gloss-title">この作品の用語集</span>（1行に「原語=訳語」。自動では消えない。その話に出てくる語だけ送る） <textarea name="glossWork" placeholder="例：&#10;김독자=キム・ドクジャ&#10;배후성=後見星"></textarea></label>
          <label class="check"><input type="checkbox" name="autoSheet"> 作品メモを自動で作る（人物・一人称・口調を話をまたいで統一）</label>
          <label>作品メモの更新に使うモデル（空欄で既定。ClaudeはHaikuで安く） <input name="sheetModel"></label>
          <label><span class="sheet-title">この作品のメモ</span>（自動更新・手で直してもOK。作品のページで開いたときに表示） <textarea name="sheet"></textarea></label>
          <div class="hint sheet-help"><b>メモの形</b>：1行に1人（または1語）。「原語=訳語｜性別｜一人称｜話し方などの説明」<br><b>自動の書き直し</b>：話を訳すたびに、AIがメモを書き直す。手で直した内容も書き換わることがある。<br><b>固定の印</b>：行の先頭に印を付けると、その行をAIの書き直しから守る。<br>・<b>🔒</b> 訳語・性別・一人称（1〜3つめの欄）だけを固定。話し方などの説明は自動で更新される。<br>・<b>📌</b> 行全体を固定。一字も変わらない。手で書いた説明をそのまま残したいとき。<br>印の付いた行は、メモの文字数の上限で削られず、AIが消しても元に戻る。印そのものはAIには送らない。<br>例：🔒이서준=イ・ソジュン｜男性｜나=俺／저=僕｜仲間に丁寧語<br>　　📌검은 탑의 주인=黒い塔の主｜男性｜一人称不明｜主人公に皮肉まじりの口調<br><b>用語集との違い</b>：名前の訳だけを決めたいときは、用語集の方が確実（用語集は自動で書き換わらず、メモより優先される）。</div>
          <label>追加の指示・韓国語のサイト用（1行に1つ。作品ごとに書き分けてOK） <textarea name="instructions" placeholder="例：『作品名』主人公ソン・ユハン（男）の一人称は地の文・台詞とも「俺」"></textarea></label>
          <label>追加の指示・中国語のサイト用（起点・晋江など） <textarea name="instructionsZh" placeholder="例：『作品名』主人公（男）の一人称は「俺」"></textarea></label>
          <label>中国語の人名の書き方 <select name="zhNames"><option value="kanji">漢字のまま（林動）</option><option value="kanji1">漢字＋最初だけ読み（林動（リン・ドン））</option><option value="kana">カタカナ（リン・ドン）</option></select></label>
          <label>訳し方（新しく訳す話から） <select name="style"><option value="read">読みやすさ寄り（今まで通り）</option><option value="bal">バランス（付け足しを控える）</option><option value="faith">忠実寄り（原文の言い回しどおり）</option></select></label>
          <label>考える量（Gemini・Claude。多いほど遅く高くなる） <select name="think"><option value="">最小（Claudeは考えない）</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option><option value="xhigh">特高（使えないモデルは高）</option></select></label>
          <div class="row"><button data-a="save" class="primary">保存</button><button data-a="cancel">戻る</button></div>
          <div class="sec">記録の引っ越し・バックアップ</div>
          <label>訳の記録（ほかの端末へ移すとき。APIキーは含まれません）</label>
          <div class="row"><button data-a="export">記録を書き出す</button><button data-a="import">記録を読み込む</button></div>
          <label>クラウドに自動バックアップ（GitHubのトークン。gist の権限だけでOK。スマホを無くしても別の端末で戻せます） <input name="gistToken" type="password" autocomplete="off" placeholder="github_pat_… / ghp_…"></label>
          <label class="check"><input type="checkbox" name="autoBackup"> 訳すたびに自動でクラウドへ保存（最後の変更から1分後）</label>
          <div class="row"><button data-a="cloudSave" class="primary">今すぐクラウドに保存</button><button data-a="cloudLoad">クラウドから戻す</button></div>
          <div class="sec">訳を消す</div>
          <div class="row"><button data-a="epClr">この話の訳を消す</button><button data-a="allClr">小説の訳を全部消す</button></div>
          <input type="file" name="importFile" accept=".json,application/json" hidden>
          </div>
          <div class="cfg-wt" hidden>
          <div class="hint">漫画・ウェブトゥーンの吹き出しを読み取って、訳を吹き出しの上に重ねます。WTモードでは「WT」ボタンを押すと、そのページの翻訳が始まります（訳したことのある画像は、押さなくても最初から表示）。</div>
          <div class="sec">翻訳エンジン</div>
          <label>Gemini APIキー（空欄なら小説と同じキー） <input name="wt_k" type="password" autocomplete="off"></label>
          <label>モデル（混雑時は左から順に切り替え。カンマ区切り） <input name="wt_m"></label>
          <label>訳す言語 <input name="wt_t"></label>
          <label>同時に送る数（多いほど速いが回数制限に当たりやすい） <input name="wt_par" type="number" min="1" max="6"></label>
          <div class="sec">表示と送り方</div>
          <label>縦書き <select name="wt_v"><option value="auto">縦長の吹き出しは縦書き</option><option value="off">常に横書き</option></select></label>
          <label>文字の大きさ：<span class="wt-tsv"></span>% <input name="wt_ts" type="range" min="70" max="130" step="5"></label>
          <label>絵の上の文字の隠し方 <select name="wt_am2"><option value="erase">文字の形だけ消す（絵が残る）</option><option value="label">白い札で隠す（読みやすい）</option></select></label>
          <label>セリフの文字 <select name="wt_fnt"><option value="manga">漫画風（かなは明朝・漢字はゴシック）</option><option value="gothic">ゴシック（原文に近い）</option><option value="maru">丸ゴシック（やわらかい）</option></select></label>
          <label class="check"><input type="checkbox" name="wt_sfx"> 効果音も訳す</label>
          <label>無視する小さい画像（px未満） <input name="wt_min" type="number" min="50" step="10"></label>
          <label class="check"><input type="checkbox" name="wt_dbg"> 確認モード（読んだ画像をピンクの点線、見つけた文字を青枠で表示）</label>
          <div class="sec">用語・作品メモ</div>
          <label>全作品共通の固定訳（1行に「原語=訳語」） <textarea name="wt_g" placeholder="例：&#10;김독자=キム・ドクチャ"></textarea></label>
          <label class="check"><input type="checkbox" name="wt_am"> 訳した内容から作品メモを自動で更新</label>
          <div class="wt-work">
            <label><span class="wt-wn">この作品のメモ</span>（人物の訳名・性別・一人称・口調、用語） <textarea name="wt_memo" placeholder="김독자=キム・ドクチャ｜男｜나=俺／저=僕｜ぶっきらぼう"></textarea></label>
            <div class="hint wt-memost"></div>
            <label>これまでのあらすじ（自動。直してもOK） <textarea name="wt_story"></textarea></label>
            <div class="row"><button data-a="wt-memoNow">今すぐメモを更新</button><button data-a="wt-wex">この作品を書き出す</button><button data-a="wt-wclr">この作品の記録を消す</button></div>
          </div>
          <div class="row"><button data-a="wt-save" class="primary">保存</button><button data-a="cancel">戻る</button></div>
          <div class="sec">訳し直し</div>
          <div class="row"><button data-a="wt-redo">この画面を訳し直す</button><button data-a="wt-redoAll">この話を全部訳し直す</button></div>
          <div class="sec">記録の引っ越し・バックアップ</div>
          <div class="row"><button data-a="wt-ex">記録を書き出す</button><button data-a="wt-im">記録を読み込む</button></div>
          <label>クラウドに自動バックアップ（GitHubのトークン。空欄なら小説と同じ） <input name="wt_gt" type="password" autocomplete="off" placeholder="github_pat_… / ghp_…"></label>
          <label class="check"><input type="checkbox" name="wt_ab"> 訳が増えたら自動でクラウドへ保存</label>
          <div class="row"><button data-a="wt-cs" class="primary">今すぐクラウドに保存</button><button data-a="wt-cl">クラウドから戻す</button></div>
          <div class="row"><button data-a="wt-pclr">この話の保存した訳を消す</button><button data-a="wt-clr">保存したWTの訳を全部消す</button></div>
          <input type="file" name="wt_imf" accept=".json,application/json" hidden>
          </div>
          <div class="support">
            <a href="https://ofuse.me/ikasumi" target="_blank" rel="noopener">☕ 作者を応援する（OFUSE）</a>
            <small>このスクリプトは無料です。気に入ったら応援してもらえるとうれしいです</small>
          </div>
        </div>
      </div>
    </div>`));
    root.innerHTML = STYLE + trHTML(`
    <div class="dock">
      <button class="fab sub save" title="訳したページを保存" hidden>保</button>
      <button class="fab sub copy" title="訳文をコピー" hidden>写</button>
      <button class="fab sub gear" title="設定">⚙</button>
      <button class="fab main" title="この話を翻訳（ドラッグで移動）">訳</button>
      <i class="ildot" hidden></i>
    </div>
    <div class="ov-layer"></div>
    <div class="toast" hidden></div>
    <div class="card" hidden><button class="card-x" title="閉じる">×</button><div class="card-body"></div></div>
    <iframe class="panel" hidden title="翻訳パネル"></iframe>`);
    document.documentElement.appendChild(host);
    const frame = root.querySelector('iframe.panel');
    let pd = frame.contentDocument;
    if (pd) {
      pd.open();
      pd.write(`<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${STYLE}</head><body style="margin:0">${PANEL}</body></html>`);
      pd.close();
    } else {
      // iframeが使えない環境では従来どおりシャドウDOM内に置く
      frame.remove();
      const t = document.createElement('template');
      t.innerHTML = PANEL.replace('<div class="panel">', '<div class="panel" hidden>');
      root.append(t.content);
      pd = root;
    }

    const $ = s => root.querySelector(s) || pd.querySelector(s);
    const copyBtn = $('.copy'), gearBtn = $('.gear'), saveBtn = $('.save');
    const fab = $('.fab.main'), dock = $('.dock'), panel = $('.panel'), text = $('.text'), form = $('.cfg'), st = $('.st');
    const f = n => form.querySelector(`[name=${n}]`);

    let draft = { keys: {}, models: {}, fallbacks: {}, sheetModels: {} }, curProv = 'gemini';
    // トークンだけ先に保存（保存ボタンを押さずにクラウドのボタンを押したとき用）
    const saveGist = () => KZ_SET('cfg', Object.assign({}, GM_getValue('cfg', {}), { gistToken: f('gistToken').value.trim() }));
    const stash = () => {
      draft.keys[curProv] = f('key').value.trim();
      draft.models[curProv] = f('model').value.trim();
      draft.fallbacks[curProv] = f('fallback').value.trim();
      draft.sheetModels[curProv] = f('sheetModel').value.trim();
    };
    let sheetLoaded = '', glossLoaded = '';
    function settings(show, tab) {
      if (!show && !form.hidden && typeof applyMode === 'function') { try { applyMode(curTab); } catch { /* 切り替えに失敗しても画面は戻す */ } } // 閉じたときのタブでモードを決める
      form.hidden = !show; text.hidden = show;
      if (!show) return;
      const c = cfg();
      draft = { keys: c.keys, models: c.models, fallbacks: c.fallbacks, sheetModels: c.sheetModels };
      curProv = c.provider;
      f('lang').value = c.lang || 'auto';
      for (const k of ['mode', 'provider', 'key', 'model', 'fallback', 'baseUrl', 'chunk', 'parallel', 'glossary', 'instructions']) f(k).value = c[k];
      f('instructionsZh').value = c.instructionsZh || ''; f('zhNames').value = ZH_NAMES[c.zhNames] ? c.zhNames : 'kanji';
      f('model').placeholder = MODELS[c.provider];
      f('fallback').placeholder = FALLBACKS[c.provider] || trUI('なし');
      f('adult').checked = !!c.adult;
      f('plamoUrl').value = c.plamoUrl || '';
      f('style').value = STYLES[c.style] ? c.style : 'read';
      f('think').value = THINK_LEVELS.includes(c.think) ? c.think : '';
      f('imgChar').value = c.imgChar || '';
      f('jaFont').checked = c.jaFont !== false;
      f('bili').checked = !!c.bili;
      f('outLang').value = OUT_LANG; f('illust').checked = c.illust !== false; f('autoMode').checked = c.autoMode !== false;
      f('gistToken').value = c.gistToken || ''; f('autoBackup').checked = c.autoBackup !== false;
      f('autoSheet').checked = !!c.autoSheet;
      f('quickStart').checked = c.quickStart !== false;
      f('sheet').value = sheetLoaded = getSheet();
      f('glossWork').value = glossLoaded = getWorkGloss();
      $('.gloss-title').textContent = trUI(`この作品の用語集【${workName().slice(0, 30) || workKey()}】`);
      {
        const fixedLen = String(sheetLoaded || '').split('\n').filter(l => sheetMark(l)).join('\n').length;
        $('.sheet-title').textContent = trUI(`この作品のメモ【${workName().slice(0, 30) || workKey()}】`) + (fixedLen > 4000 ? `（固定の行が多めです：${fixedLen}字。毎回送るので料金が少し増えます）` : '');
      }
      f('sheetModel').value = c.sheetModel;
      f('sheetModel').placeholder = SHEET_MODELS[c.provider] || trUI('翻訳と同じモデル');
      fillModels();
      try { setMode(typeof tab === 'string' ? tab : GM_getValue(wtKey(), false) ? 'wt' : 'novel'); } catch { setMode('novel'); } // 今のモードのタブで開く（閉じてもモードが勝手に変わらない）
    }

    // モデル一覧：キーがあれば実際に使えるものを取得（Gemini・Claude・OpenAI互換・Solar）、なければ既定の候補
    async function fillModels() {
      const sel = f('modelPick'), prov = f('provider').value, key = f('key').value.trim();
      const put = (list, note) => {
        sel.replaceChildren(new Option(trUI(note), ''), ...list.map(n => new Option(n, n)));
      };
      const base = [...new Set([MODELS[prov], ...(FALLBACKS[prov] || '').split(/[,\s]+/), ...(CANDIDATES[prov] || [])].filter(Boolean))];
      put(base, '（選ぶとモデル名に入ります）');
      if (!key || prov === 'plamo') return;
      try {
        const list = prov === 'gemini' ? await listGeminiModels(key) : await listOtherModels(prov, key, f('baseUrl').value);
        if (prov === 'claude') rememberHaiku(list);
        if (list.length && f('provider').value === prov) put(list, '（選ぶとモデル名に入ります・取得済み）');
      } catch { /* 取得できなければ既定の候補のまま */ }
    }
    f('importFile').addEventListener('change', async e => {
      const inp = e.currentTarget || e.target;
      const file = inp.files && inp.files[0];
      if (file) importData(await file.text());
      try { inp.value = ''; } catch { /* 同じファイルを選び直せるようにするだけ */ }
    });
    f('modelPick').addEventListener('change', e => { if (e.target.value) f('model').value = e.target.value; });
    f('key').addEventListener('change', fillModels);
    f('baseUrl').addEventListener('change', fillModels);
    f('provider').addEventListener('change', () => {
      stash();
      curProv = f('provider').value;
      f('key').value = draft.keys[curProv] || '';
      f('model').value = draft.models[curProv] || '';
      f('fallback').value = draft.fallbacks[curProv] || '';
      f('sheetModel').value = draft.sheetModels[curProv] || '';
      f('sheetModel').placeholder = SHEET_MODELS[curProv] || trUI('翻訳と同じモデル');
      f('model').placeholder = MODELS[curProv]; f('fallback').placeholder = FALLBACKS[curProv] || trUI('なし');
      fillModels();
    });

    // タップで翻訳。設定は ⚙ ボタン
    const openSettings = tab => {
      try { if (pd && pd.documentElement) pd.documentElement.style.zoom = uiScale > 1.05 ? String(uiScale) : ''; } catch { /* そのまま */ }
      panel.hidden = false; fab.hidden = true; copyBtn.hidden = true; saveBtn.hidden = true; gearBtn.hidden = true;
      if (wtApi) wtApi.show(false);
      settings(true, tab);
    };
    // ---- 設定画面：小説 ⇄ WT（まんが）の切り替え ----
    const wf = n => form.querySelector(`[name=wt_${n}]`);
    const wq = s => form.querySelector(s);
    const WT_VAL = ['k', 'm', 't', 'v', 'ts', 'am2', 'fnt', 'g', 'par', 'min', 'memo', 'story', 'gt'], WT_CHK = ['sfx', 'dbg', 'am', 'ab'];
    let curTab = 'novel';
    function setMode(m) {
      curTab = m === 'wt' ? 'wt' : 'novel';
      wq('.modehint').textContent = trUI(`このタブのまま閉じると、このサイトは${curTab === 'wt' ? 'WT' : '小説'}モードになります`);
      wq('.cfg-novel').hidden = m === 'wt'; wq('.cfg-wt').hidden = m !== 'wt';
      wq('[data-a="mode-novel"]').classList.toggle('on', m !== 'wt'); wq('[data-a="mode-wt"]').classList.toggle('on', m === 'wt');
      if (m === 'wt') fillWT();
    }
    function wtReady() { if (!wtApi && window.top === window.self) startWT(false); return wtApi; }
    function fillWT() {
      const api = wtReady();
      const v = api ? api.load() : wtStoredVals();
      WT_VAL.forEach(k => { if (v[k] != null) wf(k).value = v[k]; });
      WT_CHK.forEach(k => { wf(k).checked = !!v[k]; });
      wtMemoBase = { memo: wf('memo').value, story: wf('story').value };
      wq('.wt-tsv').textContent = wf('ts').value;
      wq('.wt-work').hidden = !api;
      if (api) { wq('.wt-wn').textContent = trUI(v.wn || 'この作品のメモ'); wq('.wt-memost').textContent = trUI(v.memost || ''); }
    }
    let wtMemoBase = { memo: null, story: null };
    // メモ・あらすじは手で書き換えたときだけ渡す（開いている間に裏で更新された新しいメモを、古い内容で上書きしない）
    const wtVals = () => {
      const o = {}; WT_VAL.forEach(k => { o[k] = wf(k).value; }); WT_CHK.forEach(k => { o[k] = wf(k).checked; });
      if (o.memo === wtMemoBase.memo) delete o.memo;
      if (o.story === wtMemoBase.story) delete o.story;
      return o;
    };
    function wtAction(a) {
      const api = wtReady();
      if (!api) return ui.toast('このページではWTの設定を変えられません（ページの中の小さな画面のため）', 4000);
      if (a === 'wt-save') {
        api.save(wtVals());
        settings(false); st.textContent = trUI('WTの設定を保存しました');
        check();
        return;
      }
      if (a === 'wt-im') return wf('imf').click();
      api.act(a.slice(3), wtVals());
      if (['wt-redo', 'wt-redoAll'].includes(a)) { panel.hidden = true; fab.hidden = false; check(); }
      else setTimeout(fillWT, 800);
    }
    // WTの設定は変えたらすぐ反映（保存ボタンを押し忘れても大丈夫なように）
    let wtAutoTimer = 0;
    form.querySelector('.cfg-wt').addEventListener('change', e => {
      const n = e.target && e.target.name;
      if (!n || !n.startsWith('wt_') || n === 'wt_imf') return;
      clearTimeout(wtAutoTimer);
      wtAutoTimer = setTimeout(() => { const api = wtReady(); if (api) { api.save(wtVals()); st.textContent = trUI('WTの設定を反映しました'); } }, 250);
    });
    wf('ts').addEventListener('input', () => { wq('.wt-tsv').textContent = wf('ts').value; if (wtApi) wtApi.preview(wf('ts').value); });
    wf('imf').addEventListener('change', async e => {
      const inp = e.currentTarget || e.target; const file = inp.files && inp.files[0];
      if (file && wtReady()) wtApi.importText(await file.text());
      inp.value = '';
    });
    // 長押し＝この話の「挿絵あり」を切り替え（設定は⚙ボタンから）
    let ilT = 0, ilLong = false, ilX = 0, ilY = 0;
    fab.addEventListener('pointerdown', e => { ilLong = false; ilX = e.clientX; ilY = e.clientY; clearTimeout(ilT); ilT = setTimeout(() => { if (!moved) { ilLong = true; toggleIlMark(); } }, 600); });
    fab.addEventListener('pointermove', e => { if (Math.abs(e.clientX - ilX) + Math.abs(e.clientY - ilY) > 10) clearTimeout(ilT); }); // 動かしたら長押しにしない
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => fab.addEventListener(ev, () => clearTimeout(ilT)));
    fab.addEventListener('click', e => {
      if (ilLong) { ilLong = false; e.preventDefault(); return; } // 長押しのあとの指離しでは翻訳しない
      // 押したことがすぐ分かるように：軽く振動して、光の輪を出す。訳している最中なら小さく揺れる
      try { navigator.vibrate && navigator.vibrate(12); } catch { /* 振動なし */ }
      const busyNow = busy || liveBusy;
      fab.classList.remove('tap', 'nope'); void fab.offsetWidth;
      fab.classList.add(busyNow ? 'nope' : 'tap');
      setTimeout(() => fab.classList.remove('tap', 'nope'), 500);
      if (cfg().mode === 'inplace') translateInPlace(false); else translate(false);
      setTimeout(syncLabel, 900);
    });
    fab.addEventListener('contextmenu', e => e.preventDefault());
    gearBtn.addEventListener('click', openSettings);

    // ドラッグで移動（位置はサイトごとに保存）
    const posKey = 'pos:' + location.host;
    function place(l, t) {
      const r = dock.getBoundingClientRect();
      l = Math.max(0, Math.min(innerWidth - r.width, l));
      t = Math.max(0, Math.min(innerHeight - r.height, t));
      Object.assign(dock.style, { left: l + 'px', top: t + 'px', right: 'auto', bottom: 'auto' });
      try { if (wtPageNow && wtApi) wtApi.placeAt(fab.getBoundingClientRect()); } catch { /* WTなし */ } // ⚙が動いたらWTボタンも一緒に
      return { l, t };
    }
    // パソコン用の広いページをスマホで縮めて見ているとき（晋江など）は、ボタン・お知らせ・設定画面を同じ割合で大きくする
    let uiScale = 1;
    function applyScale() {
      try {
        const vv = window.visualViewport;
        const sc = Math.min(3, Math.max(1, vv && vv.scale ? 1 / vv.scale : 1));
        if (Math.abs(sc - uiScale) < 0.05) return;
        uiScale = sc;
        const big = sc > 1.05;
        Object.assign(dock.style, { scale: big ? String(sc) : '', transformOrigin: '0 0' });
        Object.assign(toastEl.style, { scale: big ? String(sc) : '', transformOrigin: 'top center' });
        try { if (pd && pd.documentElement) pd.documentElement.style.zoom = big ? String(sc) : ''; } catch { /* 設定画面なし */ }
        // 右下に置いていたボタンは、大きくした分だけ内側に寄せる
        requestAnimationFrame(() => {
          const r = dock.getBoundingClientRect();
          if (!dock.style.left) place(innerWidth - r.width - 16 * sc, innerHeight - r.height - 18 * sc);
          else place(parseFloat(dock.style.left), parseFloat(dock.style.top));
        });
      } catch { /* そのまま */ }
    }
    if (window.visualViewport) visualViewport.addEventListener('resize', () => { clearTimeout(applyScale.t); applyScale.t = setTimeout(applyScale, 200); });
    setTimeout(applyScale, 300);
    let drag = null, moved = false;
    dock.addEventListener('pointerdown', e => {
      const r = dock.getBoundingClientRect();
      drag = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, id: e.pointerId };
      moved = false;
    });
    window.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true;
      dock.classList.add('dragging');
      drag.pos = place(drag.l + dx, drag.t + dy);
      if (wtPageNow && wtApi) wtApi.placeAt(fab.getBoundingClientRect()); // WTボタンも一緒に動かす
      e.preventDefault();
    }, { capture: true, passive: false });
    const endDrag = () => {
      if (drag && moved && drag.pos) GM_setValue(posKey, drag.pos);
      drag = null;
      dock.classList.remove('dragging');
    };
    window.addEventListener('pointerup', endDrag, true);
    window.addEventListener('pointercancel', endDrag, true);
    // ドラッグ直後はタップ扱いにしない
    dock.addEventListener('click', e => { if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); } }, true);
    const saved = GM_getValue(posKey);
    if (saved) requestAnimationFrame(() => place(saved.l, saved.t));
    addEventListener('resize', () => { if (dock.style.left) place(parseFloat(dock.style.left), parseFloat(dock.style.top)); });
    const onClick = e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'close') { panel.hidden = true; fab.hidden = false; if (!form.hidden) applyMode(curTab); }
      if (a === 'redo') {
        settings(false);
        if (cfg().mode === 'inplace') { panel.hidden = true; fab.hidden = false; translateInPlace(true); }
        else translate(true);
      }
      if (a === 'set') settings(form.hidden);
      if (a === 'copy') copyText();
      if (a === 'cancel') settings(false);
      if (a === 'mode-novel') setMode('novel');
      if (a === 'mode-wt') setMode('wt');
      if (a && a.startsWith('wt-')) wtAction(a);
      if (a === 'export') exportData();
      if (a === 'cloudSave') { saveGist(); backupNow(true); }
      if (a === 'cloudLoad') { saveGist(); restoreFromCloud(); }
      if (a === 'epClr') clearEpisode();
      if (a === 'allClr') clearAllNovel();
      if (a === 'zip') saveWorkZip(e.target.closest('[data-a]').dataset.wk);
      if (a === 'works') showWorkList();
      if (a === 'import') f('importFile').click();
      if (a === 'save') {
        stash();
        const prev = GM_getValue('cfg', {});
        KZ_SET('cfg', {
          gistId: prev.gistId || '', gistToken: f('gistToken').value.trim(), autoBackup: f('autoBackup').checked,
          mode: f('mode').value, provider: f('provider').value, lang: f('lang').value,
          keys: draft.keys, models: draft.models, fallbacks: draft.fallbacks, sheetModels: draft.sheetModels,
          baseUrl: f('baseUrl').value.trim(), plamoUrl: f('plamoUrl').value.trim(), chunk: Math.max(1000, +f('chunk').value || DEF.chunk),
          parallel: Math.min(6, Math.max(1, +f('parallel').value || DEF.parallel)),
          glossary: f('glossary').value, instructions: f('instructions').value, instructionsZh: f('instructionsZh').value, zhNames: ZH_NAMES[f('zhNames').value] ? f('zhNames').value : 'kanji', style: STYLES[f('style').value] ? f('style').value : 'read', think: THINK_LEVELS.includes(f('think').value) ? f('think').value : '', adult: f('adult').checked, imgChar: f('imgChar').value.trim(), jaFont: f('jaFont').checked, bili: f('bili').checked, illust: f('illust').checked, autoMode: f('autoMode').checked, outLang: f('outLang').value, autoSheet: f('autoSheet').checked, quickStart: f('quickStart').checked,
        });
        resetLang();
        if (illustOn() && !wtApi && window.top === window.self) { startWT(false); setTimeout(check, 0); } else if (wtApi) wtApi.setOn();
        // 作品メモは手で直したときだけ保存（開いている間に裏で更新された新しいメモを古い内容で上書きしない）
        if (f('sheet').value !== sheetLoaded) {
          if (f('sheet').value.trim()) GM_setValue(sheetKey(), f('sheet').value.trim());
          else GM_deleteValue(sheetKey());
        }
        if (f('glossWork').value !== glossLoaded) {
          if (f('glossWork').value.trim()) GM_setValue(glossKey(), f('glossWork').value.trim());
          else GM_deleteValue(glossKey());
          glossLoaded = f('glossWork').value;
        }
        settings(false); st.textContent = trUI('設定を保存しました');
        // 表示・翻訳の言語を変えたとき：WTの訳す言語も合わせて、ページを読み直す（画面の文字を切り替えるため）
        if (f('outLang').value !== OUT_LANG) {
          try {
            const raw = GM_getValue('ezc_settings', null), ws = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
            const TG = { ja: '日本語', en: 'English', zh: 'Chinese (Simplified)' };
            // 今の言語の決まりの訳し先のままなら、新しい言語の訳し先に変える（自分で別の言語にしていたらそのまま）
            if ((ws.target || '日本語') === TG[OUT_LANG]) ws.target = TG[f('outLang').value] || '日本語';
            KZ_SET('ezc_settings', typeof raw === 'string' ? JSON.stringify(ws) : ws);
          } catch { /* WTの設定なし */ }
          setTimeout(() => location.reload(), 300);
        }
      }
    };
    root.addEventListener('click', onClick);
    if (pd !== root) pd.addEventListener('click', onClick);
    const onKey = e => { if (e.key === 'Escape' && !panel.hidden) { panel.hidden = true; fab.hidden = false; if (!form.hidden) applyMode(curTab); } };
    document.addEventListener('keydown', onKey);
    if (pd !== root) pd.addEventListener('keydown', onKey);

    // 押したのが分かるように：押している間は沈み、離したら波紋
    const press = scope => {
      scope.addEventListener('pointerdown', e => {
        const b = e.target.closest && e.target.closest('button'); if (!b) return;
        b.classList.add('pressed');
        const up = () => { setTimeout(() => b.classList.remove('pressed'), 90); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); };
        window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
      }, true);
      scope.addEventListener('click', e => {
        const b = e.target.closest && e.target.closest('button.fab'); if (!b) return;
        b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
        setTimeout(() => b.classList.remove('flash'), 520);
      }, true);
    };
    press(root); if (pd !== root) press(pd);
    const toastEl = $('.toast');
    const cardEl = $('.card'), cardBody = $('.card-body');
    $('.card-x').addEventListener('click', () => { cardEl.hidden = true; });
    let hasCopy = false;
    copyBtn.addEventListener('click', copyText);
    saveBtn.addEventListener('click', saveHtml);
    let toastTimer;
    return {
      host,
      layer: () => $('.ov-layer'),
      card: html => { cardBody.innerHTML = html; cardEl.hidden = false; },
      cardOpen: () => !cardEl.hidden,
      cardClose: () => { cardEl.hidden = true; },
      toast: (m, hideMs) => {
        clearTimeout(toastTimer);
        if (toastEl.hidden) { toastEl.style.animation = 'none'; void toastEl.offsetWidth; toastEl.style.animation = ''; }
        m = trUI(m); toastEl.textContent = m; toastEl.hidden = false;
        // エラーなどは少し長めに出して消す（お知らせは押しても下のボタンに届くように、タップは受けない）
        if (!hideMs && /エラー|失敗|見つかりません|読み込めません|できません|Error|failed|not found|Cannot|错误|失败|找不到|无法/i.test(m)) hideMs = 8000;
        if (hideMs) toastTimer = setTimeout(() => { toastEl.hidden = true; }, hideMs);
      },
      // ボタン付きのお知らせ（ボタンだけ押せる。ほかはいつも通り下に届く）
      toastAct: (m, label, fn, hideMs) => {
        ui.toast(m, hideMs || 10000);
        const b = document.createElement('button');
        b.className = 'tact'; b.type = 'button'; b.textContent = trUI(label);
        b.addEventListener('click', e => { e.stopPropagation(); clearTimeout(toastTimer); toastEl.hidden = true; try { fn(); } catch (er) { console.warn(er); } });
        toastEl.appendChild(b);
      },
      // ボタン付きのお知らせが出ているか（裏のお知らせで消さないため）
      actShown: () => !toastEl.hidden && !!toastEl.querySelector('.tact'),
      fabText: () => fab.dataset.l || fab.textContent,
      uiScale: () => uiScale,
      // 表示だけ変える（挿絵の状態などは変えない）：今の画面で押すと何が起きるか
      fabShow: t => { if ((fab.dataset.l || fab.textContent) === t) return; fab.dataset.l = t; fab.textContent = trUI(t); fab.classList.toggle('on', t === '原'); fab.title = trUI(t === '原' ? '原文に戻す' : 'この画面を翻訳'); },
      fabLabel: t => { fab.dataset.l = t; fab.textContent = trUI(t); fab.classList.toggle('on', t === '原'); fab.title = trUI(t === '原' ? '原文に戻す' : 'この話を翻訳'); try { onNovelState(t === '原'); } catch { /* 挿絵なし */ } },
      // 小説の翻訳中、または挿絵の翻訳中は「訳/原」ボタンのまわりが回る
      setBusy: v => { fab.dataset.nb = v ? '1' : ''; fab.classList.toggle('busy', !!(v || fab.dataset.ib)); },
      setIllustBusy: v => { fab.dataset.ib = v ? '1' : ''; fab.classList.toggle('busy', !!(v || fab.dataset.nb)); },
      showFab: v => { if (panel.hidden) { fab.hidden = !v; gearBtn.hidden = !v; copyBtn.hidden = !v || !hasCopy; saveBtn.hidden = !v || !hasCopy || !canSave(); } },
      wtLayout: v => { dock.classList.toggle('wt', !!v); if (v) { copyBtn.hidden = true; saveBtn.hidden = true; } },
      mainRect: () => fab.getBoundingClientRect(),
      // WTボタンをドラッグしたときは、⚙ごと（ボタン一式）動かす
      dockDrag: (() => {
        let st = null;
        return {
          start: () => { const r = dock.getBoundingClientRect(); st = { l: r.left, t: r.top, pos: null }; },
          move: (dx, dy) => { if (!st) return; st.pos = place(st.l + dx, st.t + dy); if (wtApi) wtApi.placeAt(fab.getBoundingClientRect()); },
          end: () => { if (st && st.pos) GM_setValue(posKey, st.pos); st = null; },
        };
      })(),
      ilMark: v => { const d = root.querySelector('.ildot'); if (d) d.hidden = !v; },
      canCopy: v => { hasCopy = v && EXPORT_OK; copyBtn.hidden = !hasCopy || fab.hidden; saveBtn.hidden = !hasCopy || fab.hidden || !canSave(); },
      openSettings: tab => openSettings(tab),
      isOpen: () => !panel.hidden,
      open: () => { panel.hidden = false; fab.hidden = true; settings(false); $('.scroll').scrollTop = 0; },
      status: m => { st.textContent = trUI(m); },
      workList: list => {
        settings(false);
        text.replaceChildren(...list.map(w => {
          const b = document.createElement('button');
          b.dataset.a = 'zip'; b.dataset.wk = w.wk; b.className = w.here ? 'primary' : '';
          b.style.cssText = 'display:block;width:100%;text-align:left;margin:0 0 10px;font:500 15px/1.5 system-ui,sans-serif;padding:12px 14px';
          b.textContent = trUI(`${w.work || '（名前なし）'}　— ${w.n}話${w.here ? '（今開いている作品）' : ''}`);
          return b;
        }));
      },
      settings,
      render: s => {
        text.replaceChildren(...s.split(/\n\s*\n/).filter(Boolean).map(t => {
          const p = document.createElement('p'); p.textContent = t; return p;
        }));
      },
    };
  })();

  let scanId = '', scanLeft = 0, scanHit = false, scanTick = 0;
  const snapDone = new Set();
  const check = () => {
    try { syncBili(); } catch { /* 対訳表示なし */ }
    try { ui.ilMark(ilMarked()); } catch { /* ボタンなし */ }
    if ((inPlaceOn || textApplied.size) && !busy && !snapDone.has(pageId() + prov())) { snapDone.add(pageId() + prov()); snapLater(); }
    if (liveData && liveData.key !== liveKey()) clearOverlays(); // 別の話に移ったら重ね表示を外す
    if (!overlays.length && !inPlaceOn && !shownTranslated().length && ui.fabText() === '原' && !illustByTap) ui.fabLabel('訳');
    if (lastText && lastHref !== pageId()) setLast('');
    if (inPlaceOn && !liveOn && !(keep && keep.id === pageId()) && ![...applied.keys()].some(e => e.isConnected)) { applied.clear(); inPlaceOn = false; ui.fabLabel('訳'); }
    // Ridi・カカオページ以外の kakao.com では、iframeの中（ビューア）か、手動で有効にしたときだけ出す
    const reader = /ridibooks|page\.kakao/.test(location.host);
    const hiddenSite = GM_getValue('hide:' + location.host, false);
    const forced = !hiddenSite && GM_getValue('force:' + location.host, false); // 「出さない」がオンなら「常に表示」より優先
    const active = inPlaceOn || textApplied.size > 0 || !!(liveData && liveData.key === liveKey() && liveEntries().length) || forced;
    let many;
    if (mark().kztlEp) many = koNodes(markedBody()) > 0; // イカ墨ノベルなど：短い文でもボタンを出す
    else if (siteBody()) many = koNodes(siteBody()) > 0; // 晋江など本文の場所が分かっているサイト
    else if (reader) many = koDeep() > 20; // Ridi・カカオページは本文が少しずつ出る作りでも出す
    else {
      // その他のサイト：重くならないよう、ページが変わった直後の数回だけ韓国語の量を数える
      if (scanId !== pageId()) { scanId = pageId(); scanLeft = 6; scanHit = false; }
      if (!scanHit && (scanLeft > 0 || ++scanTick % 4 === 0)) { scanLeft = Math.max(0, scanLeft - 1); scanHit = koDeep() > 300; } // あとから本文が出るページも、ゆっくり見続ける
      many = scanHit;
    }
    if (hiddenSite && !active) many = false; // このサイトでは出さない設定
    // 小説のページでは、挿絵の保存した訳を出せるようにWTの仕組みを裏で動かしておく（ボタンは小説のまま）
    if (!wtStarted && (active || (reader && many)) && illustOn() && window.top === window.self) { startWT(false); if (wtApi) { wtApi.show(false); if (novelOn) wtApi.illust(true); } }
    // WTモードのサイトでは、小説の「訳」の代わりにWTボタンを出す
    const wtPage = !!(wtApi && GM_getValue(wtKey(), false));
    wtPageNow = wtPage;
    if (wtApi) wtApi.sync();
    // 漫画のページ：小説の「訳」の場所にWTボタンを置き、設定ボタンは残す（先に⚙を出してから、その横にWTボタンを出す）
    ui.wtLayout(wtPage);
    ui.showFab(wtPage || active || many);
    if (wtApi) wtApi.show(wtPage && !ui.isOpen()); // 設定画面を開いている間はWTボタンを隠す
    if (wtPage) syncWT();
  };
  check();
  // 対訳表示中でも、保存用の測り方は今まで通りに
  episodeData = biliOff(episodeData); buildCopy = biliOff(buildCopy); saveHtml = biliOff(saveHtml); layoutLines = biliOff(layoutLines);
  sceneLayout = biliOff(sceneLayout); liveBuild = biliOff(liveBuild); snapshotEp = biliOff(snapshotEp); liveSaveHtml = biliOff(liveSaveHtml);
  try { syncBili(); } catch { /* 対訳表示なし */ }
  setInterval(check, 3000);

  // ---------- メニュー ----------
  GM_registerMenuCommand('設定を開く', () => { ui.open(); ui.settings(true); });
  GM_registerMenuCommand('おかしい段落だけ訳し直す（安い）', () => { fixBadOnce = true; translateInPlace(false); });
  GM_registerMenuCommand('この話を翻訳し直す（上書き表示）', () => translateInPlace(true));
  GM_registerMenuCommand('対訳表示（原文を下に並べる）の切り替え', () => {
    const c = GM_getValue('cfg', {}); c.bili = !c.bili; GM_setValue('cfg', c); syncBili();
    ui.toast(c.bili ? '対訳表示：オン（訳の下に原文を並べます）' : '対訳表示：オフ', 2500);
  });
  if (EXPORT_OK) { GM_registerMenuCommand('訳文をコピー', copyText); GM_registerMenuCommand('訳したページをHTMLで保存', saveHtml); }
  GM_registerMenuCommand('ボタンの位置をリセット', () => { GM_deleteValue('pos:' + location.host); location.reload(); });
  GM_registerMenuCommand('下まで読み込んでから翻訳（本文が途中までしか訳されないとき）', async () => {
    if (busy) return;
    await preloadAll();
    translateInPlace(true);
  });
  GM_registerMenuCommand('本文エリアを手動で選ぶ', pick);
  // サイトごとの切り替えは、ページ本体と同じサイトの枠（iframe）では出さない（1回押しただけで枠の数だけ切り替わらないように）
  const sameSiteFrame = (() => { if (window.top === window.self) return false; try { return window.top.location.host === location.host; } catch { return false; } })();
  // お知らせは alert ではなく画面下の表示で（alert で止まっている間に同じメニューがもう一度呼ばれることがあるため）
  if (!sameSiteFrame) GM_registerMenuCommand('このサイトでボタンを常に表示（切り替え）', () => {
    const k = 'force:' + location.host, v = !GM_getValue(k, false);
    GM_setValue(k, v);
    if (v) GM_setValue('hide:' + location.host, false); // 「出さない」とは同時にオンにしない
    ui.toast(v ? 'このサイトでは常にボタンを表示します' : '自動に戻しました', 4000);
    check();
  });
  if (!sameSiteFrame) GM_registerMenuCommand('このサイトではボタンを出さない（切り替え）', () => {
    const k = 'hide:' + location.host, v = !GM_getValue(k, false);
    GM_setValue(k, v);
    if (v) GM_setValue('force:' + location.host, false); // 「常に表示」とは同時にオンにしない
    ui.toast(v ? 'このサイトではボタンを出しません（メニューの「設定を開く」などはそのまま使えます）' : 'このサイトでもボタンを出すように戻しました', 4000);
    check();
  });
  GM_registerMenuCommand('診断（ボタンが出ないとき）', () => {
    const L = [];
    L.push('場所: ' + location.host + location.pathname.slice(0, 40));
    L.push('フレーム: ' + (window.top === window.self ? 'ページ本体' : 'iframeの中'));
    L.push('本体の韓国語: ' + ko(document.body?.textContent) + '字');
    let sh = 0, shk = 0;
    const walk = n => { for (const el of n.querySelectorAll('*')) if (el.shadowRoot && el.id !== 'kztl-host') { sh++; shk += ko(el.shadowRoot.textContent); walk(el.shadowRoot); } };
    walk(document);
    L.push('シャドウDOM: ' + sh + '個（韓国語 ' + shk + '字）');
    const frames = [...document.querySelectorAll('iframe')];
    L.push('iframe: ' + frames.length + '個');
    frames.slice(0, 5).forEach((f, i) => {
      let info;
      try { info = f.contentDocument ? '同じドメイン・韓国語 ' + ko(f.contentDocument.body?.textContent) + '字' : '読めない'; }
      catch { info = '別ドメイン'; }
      let host = '';
      try { host = new URL(f.src || 'about:blank', location.href).host || (f.src || 'srcdoc'); } catch { host = f.src || ''; }
      L.push('  ' + (i + 1) + ': ' + (host || 'about:blank') + '（' + info + '）');
    });
    L.push('canvas: ' + document.querySelectorAll('canvas').length + '個 / 画像: ' + document.querySelectorAll('img').length + '枚');
    if (window.top !== window.self) L.push('挿絵: ページ本体の方で訳します（小説の状態: ' + (novelOn ? '訳' : '原文') + '）');
    else if (!illustOn()) L.push('挿絵: 設定でオフ');
    else if (!wtApi) L.push('挿絵: まだ動いていません（「訳」を押すと動きます）');
    else { try { L.push(...wtApi.diag()); } catch (e) { L.push('挿絵: 確認エラー ' + e.message); } }
    try {
      const ld = liveData && liveData.key === liveKey() ? liveData : GM_getValue(liveKey(), null);
      const il = Object.values((ld && ld.illust) || {});
      if (il.length) {
        L.push('保存用の挿絵の記録: ' + il.length + '件');
        il.forEach((x, i) => L.push(`  ${i + 1}: 「${stripTags(String(x.anchor || '（最初）')).slice(0, 14)}」の後（${x.how || '?'}）`));
      }
    } catch { /* なし */ }
    try {
      const bodies = findBodies();
      const n = bodies.reduce((a, r) => a + ko(r.textContent), 0);
      L.push('見つかった本文: ' + bodies.length + 'グループ・韓国語 ' + n + '字');
      const els = bodies.flatMap(r => collectParas(r));
      L.push('段落: ' + els.length + '個');
      if (els[0]) L.push('最初の段落: ' + els[0].tagName.toLowerCase() + '.' + String(els[0].className || '').slice(0, 30));
    } catch (e) { L.push('本文検出エラー: ' + e.message); }
    try {
      const ld = GM_getValue(liveKey(), null);
      if (ld) {
        const saved = liveData && liveData.key === liveKey() ? liveData : ld;
        const seqAll = (Array.isArray(saved.scenes) && saved.scenes.length) ? saved.scenes.flat() : saved.order;
        const done = seqAll.filter(k => saved.map[k] != null);
        L.push('この話の記録: ' + (saved.scenes ? saved.scenes.length + '場面・' : '') + done.length + '文（未訳 ' + (seqAll.length - done.length) + '）');
        if (done.length) L.push('記録の最後: ' + stripTags(saved.map[done[done.length - 1]]).slice(0, 24));
      }
      const shownNow = deepRoots().flatMap(r => collectParas(r));
      L.push('今のページの韓国語の段落: ' + shownNow.filter(e => ko(e.textContent) > 0).length + '個（除外 ' + shownNow.filter(e => ko(e.textContent) > 0 && (isUiText(e) || !isOnScreen(e))).length + '）');
    } catch (e) { L.push('記録確認エラー: ' + e.message); }
    alert(L.join('\n'));
  });
  // 囲みの作りを調べる（イカ墨ノベルで囲みの形が違うとき用）。結果はコピーされる
  GM_registerMenuCommand('この画面の囲みを調べる（イカ墨ノベル用）', () => {
    try {
      let els = [];
      try { els = sceneBlocks(); } catch { /* なし */ }
      if (!els.length) els = deepRoots().flatMap(r => collectParas(r));
      els = els.filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.bottom > 0 && r.top < innerHeight; });
      const desc = n => {
        const c = getComputedStyle(n), r = n.getBoundingClientRect();
        const bd = ['Top', 'Right', 'Bottom', 'Left'].map(d => (parseFloat(c['border' + d + 'Width']) || 0) ? `${d[0]}${parseFloat(c['border' + d + 'Width'])}px ${c['border' + d + 'Style']} ${c['border' + d + 'Color']}` : '').filter(Boolean).join(', ');
        const pse = ['::before', '::after'].map(ps => { const p = getComputedStyle(n, ps); return p && p.content && p.content !== 'none' ? `${ps}{bg:${p.backgroundColor};h:${p.height};pos:${p.position};top:${p.top};bottom:${p.bottom}}` : ''; }).filter(Boolean).join(' ');
        return `<${n.tagName.toLowerCase()}${n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}> ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} bg:${c.backgroundColor}${c.backgroundImage !== 'none' ? ' img:' + c.backgroundImage.slice(0, 120) : ''}${bd ? ' border:' + bd : ''}${parseFloat(c.borderTopLeftRadius) ? ' r:' + c.borderTopLeftRadius : ''}${c.boxShadow !== 'none' ? ' shadow:' + c.boxShadow.slice(0, 60) : ''}${pse ? ' ' + pse : ''} pad:${c.padding}`;
      };
      const L = ['画面 ' + innerWidth + 'x' + innerHeight + ' / ' + location.host];
      let shown = 0;
      for (const e of els) {
        const bx = boxOf(e, els);
        const deco = (() => { for (let n = e, k = 0; n && n.nodeType === 1 && n !== document.body && k < 6; n = bxUp(n), k++) { const c = getComputedStyle(n), bg = bxRgba(c.backgroundColor); if (c.backgroundImage !== 'none' || parseFloat(c.borderTopWidth) || parseFloat(c.borderBottomWidth)) return true; if (bg && bg[3] > 0.05) { const u = bxBehind(n); if (bg.slice(0, 3).some((v, i) => Math.abs(v - u[i]) > 10)) return true; } } return false; })();
        if (!bx && !deco) continue;
        if (++shown > 4) break;
        L.push('', '■「' + (e.textContent || '').trim().slice(0, 16) + '」→ ' + JSON.stringify(bx));
        for (let n = e, k = 0; n && n.nodeType === 1 && n !== document.body && k < 6; n = bxUp(n), k++) {
          L.push('  '.repeat(k + 1) + desc(n));
          if (k < 3) [n.previousElementSibling, n.nextElementSibling].forEach((sb, j) => { if (sb && !(sb.textContent || '').trim()) L.push('  '.repeat(k + 1) + (j ? '└次: ' : '└前: ') + desc(sb)); });
        }
      }
      if (!shown) L.push('この画面に囲みらしいものが見つかりませんでした');
      const text = L.join('\n');
      try { GM_setClipboard(text); } catch { /* コピーできない */ }
      alert(text.slice(0, 1500) + (text.length > 1500 ? '\n…' : '') + '\n\n（全部コピーしました。チャットに貼ってください）');
    } catch (err) { alert('調べられませんでした: ' + err.message); }
  });
  GM_registerMenuCommand('本文エリア設定をリセット', () => { GM_deleteValue('sel:' + location.host); alert('リセットしました'); });
  GM_registerMenuCommand('この話の並びを記録し直す（話が書き直されたとき・訳は残す）', () => {
    const ld = GM_getValue(liveKey(), null);
    if (!ld) return alert('この話の記録はまだありません');
    if (!confirm('この話の「場面と行の並び」だけを消します。訳そのものは残るので、もう一度「訳」を押しながら読めば、変わっていない文は料金なしで出ます。よろしいですか？')) return;
    ld.scenes = []; ld.layouts = []; ld.order = [];
    GM_setValue(liveKey(), ld);
    liveData = null;
    setLast('');
    alert('並びをリセットしました。最初から「訳」を押しながら読み進めてください');
  });
  GM_registerMenuCommand('この話の訳を消す', () => clearEpisode());
  if (location.host !== 'ikazu23.github.io') GM_registerMenuCommand('この作品をイカ墨ノベルに送り直す（外伝・番外編も）', askResend);
  if (location.host !== 'ikazu23.github.io') GM_registerMenuCommand('この話をイカ墨ノベルに送り直す（入れる本を選び直す）', askResendEp);
  GM_registerMenuCommand('この作品の「前の話の続き」をリセット', () => {
    GM_deleteValue(tailKey());
    alert('リセットしました（人物・用語メモはそのまま）');
  });
  GM_registerMenuCommand('訳の記録を書き出す（ほかの端末へ）', exportData);
  GM_registerMenuCommand('エンジンを切り替え（Claude ⇄ Gemini）', () => {
    const c = GM_getValue('cfg', {});
    const next = (c.provider || 'gemini') === 'gemini' ? 'claude' : 'gemini';
    KZ_SET('cfg', Object.assign({}, c, { provider: next }));
    alert(`${PROV_NAME[next]}に切り替えました。ページを開き直すので「訳」を押してください（${PROV_NAME[next]}版の訳があればそれが出ます）`);
    location.reload();
  });
  GM_registerMenuCommand('原文の言語を切り替え（自動→韓→中→英）', () => {
    const c = GM_getValue('cfg', {}), order = ['auto', 'ko', 'zh', 'en'];
    const next = order[(order.indexOf(c.lang || 'auto') + 1) % order.length];
    KZ_SET('cfg', Object.assign({}, c, { lang: next }));
    resetLang();
    const now = curLang();
    ui.toast(`原文の言語：${LANG_OPT[next]}${next === 'auto' ? `（今のページは${LANGS[now].name}と判定）` : ''}`, 3500);
  });
  if (EXPORT_OK) GM_registerMenuCommand('作品ごとに全話まとめて保存（ZIP）', showWorkList);
  // ---------- イカ墨ノベルへ訳した話を渡す ----------
  // イカ墨ノベル（ikazu23.github.io）を開くと、この端末で訳した話のうち、まだ渡していない話（または前より先まで訳した話）を渡す。
  // 受け取ったという返事が来た話だけ「渡した」と覚える。ほかのサイトでは何もしない
  const EP_SLIM_AFTER = 7 * 24 * 3600 * 1000; // ノベルに届いた控えを軽くするまでの日数（訳してから）
  const hashStr = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + ':' + t.length; };
  // ---------- 送り直す（外伝・番外編を入れ直したいときなど） ----------
  // 作品のキーは「サイト:タイトル（話数は#）」なので、外伝（…외전 #）・番外編（…캐릭터 프로필）は別の作品に見える。
  // 今の作品と、タイトルの頭が同じ作品（いちばん短いタイトルで始まるもの）をまとめて、次にイカ墨ノベルを開いたとき全部送る
  const wkBase = wk => { const i = String(wk).indexOf(':'); return i < 0 ? null : [String(wk).slice(0, i), String(wk).slice(i + 1).replace(/#.*$/, '').replace(/\s+/g, ' ').trim()]; };
  function relatedWks(wk) {
    const all = new Set([wk]);
    for (const k of GM_listValues()) { if (!k.startsWith('ep:')) continue; const v = GM_getValue(k, null); if (v && v.wk) all.add(v.wk); }
    const me = wkBase(wk);
    if (!me || /^(kakao|ikasumi)$/.test(me[0]) || me[1].replace(/\s/g, '').length < 4) return [wk]; // カカオ・ムンピアは作品番号で分かれているのでそのまま
    let root = me[1];
    for (const w of all) { const b = wkBase(w); if (b && b[0] === me[0] && b[1].replace(/\s/g, '').length >= 4 && me[1].startsWith(b[1]) && b[1].length < root.length) root = b[1]; }
    return [...all].filter(w => { const b = wkBase(w); return b && b[0] === me[0] && b[1].startsWith(root); });
  }
  function askResend() {
    const wks = relatedWks(workKey());
    let n = 0, slimN = 0;
    for (const k of GM_listValues()) {
      if (!k.startsWith('ep:')) continue;
      const v = GM_getValue(k, null);
      if (!v || !wks.includes(v.wk)) continue;
      if (v.slim) slimN++; else if (v.data) n++;
    }
    if (!n) { ui.toast(slimN ? `この作品の控えは、全部軽くしてあって送れません（訳し直すと送れます）` : 'この作品の訳の控えがありません（訳した話を開いて「訳」を押すと控えられます）', 5000); return; }
    const fs0 = GM_getValue('forceSend', null) || {};
    GM_setValue('forceSend', { wks: [...new Set([...(fs0.wks || []), ...wks])], pages: fs0.pages || [], at: Date.now() });
    ui.toast(`次にイカ墨ノベルを開いたとき、この作品（外伝・番外編も）の訳を送り直します（控え${n}件${slimN ? `・ほか${slimN}件は軽くしてあるので送れません` : ''}）`, 6000);
  }
  // この話だけ送り直す：イカ墨ノベルが「どの本に入れる？」を聞き直して、前に入れた本から移す（間違えてほかの本に入れたとき）
  function askResendEp() {
    if (OUT_X) { ui.toast('日本語以外に訳しているときは、イカ墨ノベルには送りません', 4000); return; }
    const page = workKey() + '|' + pageId();
    let ok = false, slim = false;
    for (const k of GM_listValues()) {
      if (!k.startsWith('ep:' + page + '@')) continue;
      const v = GM_getValue(k, null);
      if (v && v.slim) slim = true; else if (v && v.data) ok = true;
    }
    if (!ok) { ui.toast(slim ? 'この話の控えは軽くしてあって送れません（もう一度「訳」を押すと控えられて、送れます）' : 'この話の訳の控えがありません（「訳」を押すと控えられます）', 5000); return; }
    const fs0 = GM_getValue('forceSend', null) || {};
    GM_setValue('forceSend', { wks: fs0.wks || [], pages: [...new Set([...(fs0.pages || []), page])], at: Date.now() });
    ui.toast('次にイカ墨ノベルを開いたとき、この話を送り直します（入れる本を選べます）', 5000);
  }
  function novelHandoff() {
    if (OUT_X || window.top !== window.self || location.host !== 'ikazu23.github.io') return;
    const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const post = o => { try { W.postMessage('kztlNovel:' + noWm(JSON.stringify(o)), location.origin); } catch (e) { /* 渡せない */ } };
    // 訳の中身だけの指紋（空行の数・囲みの余白のような、画面の位置で少し変わるものは入れない）
    const sigOf = data => hashStr(JSON.stringify(((data && data.paras) || []).filter(x => x && !x.blank && !x.ilNote)
      .map(x => [x.html != null ? x.html : (x.text || ''), x.align || '', x.color || '', x.sizeRatio || '', x.box ? x.box.s + '|' + x.box.c + (x.box.b || x.box.r || x.box.w ? '|' + JSON.stringify([x.box.b || null, x.box.r || 0, x.box.w || 0]) : '') : ''])));
    let lastSend = 0, gotHello = false;
    // info：新しいイカ墨ノベルが教えてくれる「持っている話」{ have: {話のキー: [指紋, 残すにした版の指紋]}, skipWk: [入れない作品] }
    // これがあれば、ノベルに無い話（消した話も）と、ノベルのが古い話だけ送る。なければ前と同じく「まだ送っていない話」を送る
    let sendBusy = false;
    const sendAll = async (info) => {
      if (Date.now() - lastSend < 3000 || sendBusy) return; // 合図が続けて来ても1回だけ
      lastSend = Date.now();
      sendBusy = true;
      try { await sendAllRun(info); } finally { sendBusy = false; lastSend = Date.now(); }
    };
    // 画面を止めないように、長くかかる所は少しずつ（30ミリ秒ごとに休みを入れて）進める
    let yT = 0;
    const breathe = async () => { if (performance.now() - yT > 30) { await new Promise(r => setTimeout(r, 0)); yT = performance.now(); } };
    const sendAllRun = async (info) => {
      yT = performance.now();
      const have = info && info.have && typeof info.have === 'object' ? info.have : null;
      const skipWk = new Set(info && Array.isArray(info.skipWk) ? info.skipWk : []);
      const sent = GM_getValue('novelSent', {});
      // メニューの「送り直す」：その作品の話は、ノベルにあってもなくても全部送る（ノベルの側で、同じ話は入れ替えず・外伝は「後ろに足す」を選べる）
      const fs = GM_getValue('forceSend', null);
      const fresh = fs && Date.now() - (fs.at || 0) < 7 * 24 * 3600 * 1000;
      const forceW = new Set(fresh && Array.isArray(fs.wks) ? fs.wks : []), forceP = new Set(fresh && Array.isArray(fs.pages) ? fs.pages : []);
      const force = fs ? { has: v => forceW.has(v.wk) || forceP.has(v.page) } : null;
      const best = new Map(); // 話ごとに1つ（エンジン別に複数あれば新しい方）
      const slimAt = new Map(); // 中身を消した（軽くした）控えの、いちばん新しい時刻
      // 控えの目録（話ごとの指紋など）。ノベルを開くたびに全部の控えを読み直すと重いので、変わった控えだけ読み直す。
      // 1日1回・「送り直す」のときは、念のため全部を読み直す
      const qd = wk => /^qidian:/.test(wk || '');
      const entryOf = (k, v) => {
        const pg = k.slice(3).replace(/@[^@]*$/, '');
        if (v && v.slim) return { pg, at: v.at || 0, slim: 1 };
        if (!v || !v.data || !Array.isArray(v.data.paras) || !v.wk) return null;
        if (/ikazu23\.github\.io/.test(String(v.data.source || '') + k)) return null; // イカ墨ノベルの中で訳した話は送り返さない
        if (mostlyUntranslated(v.data)) return null; // おすすめ一覧などを間違えて控えた話は送らない
        // 起点の話は、空行と題名も見比べる（空行・題名だけ直した版も送り直す）。ほかのサイトは今まで通り
        const sig = qd(v.wk) ? hashStr(sigOf(v.data) + '|' + (v.title || '') + '|' + v.data.paras.map(x => (x && x.blank ? 'b' : 'p')).join('')) : sigOf(v.data);
        return { pg, at: v.at || 0, wk: v.wk, n: v.n || 0, h: hashStr(JSON.stringify(v.data)), sig };
      };
      let idx = GM_getValue('epidx', null);
      const dirtyNow = GM_getValue('epdirty', {}) || {};
      const fullScan = !idx || !idx.e || Date.now() - (idx.at || 0) > 24 * 3600 * 1000 || !!force;
      if (fullScan) {
        idx = { at: Date.now(), e: {} };
        for (const k of GM_listValues()) {
          if (!k.startsWith('ep:')) continue;
          const en = entryOf(k, GM_getValue(k, null));
          if (en) idx.e[k] = en;
          await breathe();
        }
      } else {
        for (const k of Object.keys(dirtyNow)) {
          const en = entryOf(k, GM_getValue(k, null));
          if (en) idx.e[k] = en; else delete idx.e[k];
          await breathe();
        }
      }
      if (fullScan || Object.keys(dirtyNow).length) try {
        KZ_SET('epidx', idx);
        // 読み直した控えの印だけ消す（読み直している間に付いた印は残す）
        const d2 = GM_getValue('epdirty', {}) || {};
        for (const k of Object.keys(fullScan ? d2 : dirtyNow)) delete d2[k];
        KZ_SET('epdirty', d2);
      } catch { /* 目録を残せなくても、送るのはいつも通り */ }
      for (const [k, en] of Object.entries(idx.e)) {
        if (en.slim) { slimAt.set(en.pg, Math.max(slimAt.get(en.pg) || 0, en.at || 0)); continue; }
        const o = best.get(en.pg);
        if (!o || (en.at || 0) > (o.at || 0)) best.set(en.pg, Object.assign({ page: en.pg, key: k }, en));
      }
      // いちばん新しい控えを軽くしてある話は送らない（古いほかのエンジンの控えで、ノベルの新しい版を上書きしない）
      for (const [pg, at] of slimAt) { const o = best.get(pg); if (o && at >= (o.at || 0)) best.delete(pg); }
      const eps = [], slim = [];
      for (const v of best.values()) {
        await breathe();
        const s0 = sent[v.page];
        const h = v.h, sig = v.sig; // 中身・見た目（囲みなど）が変わったら送り直す（目録の指紋）
        const sentBefore = () => s0 && (s0.h ? s0.h === h : (s0.n || 0) >= (v.n || 0) && s0.hv);
        if (force && force.has(v)) { /* 送り直す作品・話：下で必ず送る */ }
        else if (have && !skipWk.has(v.wk)) {
          const a = have[v.page];
          if (Array.isArray(a) && a[0]) {
            // ノベルにまったく同じ版がある話は、訳してから7日たったら控えの中身を消して軽くする（端末の保存が大きくなりすぎないように）
            if (a[0] === sig && Date.now() - (v.at || 0) > EP_SLIM_AFTER) slim.push(v);
            if (a[0] === sig || a[1] === sig) continue; // ノベルに同じ版がある・前に「残す」にした版
          }
          else if (a && sentBefore()) continue; // 指紋ができる前に入れた話：前と同じ決め方
          // ノベルに無い話（消した話・まだ入れていない話）は送る
        } else if (sentBefore()) continue;
        // 送る話だけ、控えの中身を読む
        const full = GM_getValue(v.key, null);
        if (!full || !full.data || full.slim) continue;
        eps.push({ key: v.page, wk: full.wk, work: full.work, title: full.title, num: full.num, n: full.n || 0, h, sig, at: full.at, data: full.data, ...(forceP.has(v.page) ? { pick: 1 } : {}) });
      }
      // 軽くする：話の名前・番号・文の数だけ残す（訳の表示・原文の下の訳には使っていないので、そちらはそのまま）
      for (const v of slim) {
        await breathe();
        try {
          const cur = GM_getValue(v.key, null);
          if (!cur || cur.slim || (cur.at || 0) !== (v.at || 0)) continue; // 途中で訳し直された控えはそのまま
          GM_setValue(v.key, { work: cur.work, wk: cur.wk, title: cur.title, num: cur.num, prov: cur.prov, at: cur.at, n: cur.n || 0, slim: Date.now() });
        } catch (e) { /* 軽くできなくても、送るのはいつも通り */ }
      }
      if (force) GM_deleteValue('forceSend'); // 送り直しは1回だけ
      if (eps.length) { post({ type: 'send', eps }); try { if (!ui.actShown()) ui.toast(`イカ墨翻訳：${eps.length}話を送りました`, 3000); } catch (e) { /* 表示できない */ } }
      else if (!best.size && !sendAll.told) { sendAll.told = true; try { if (!ui.actShown()) ui.toast('イカ墨翻訳：この端末で訳した話の控えがまだありません（訳した話を開いて「訳」を押すと控えられます）', 5000); } catch (e) { /* 表示できない */ } }
    };
    // ---------- 原文の下に入れる訳（イカ墨原文から入れた原文の本へ） ----------
    // イカ墨ノベル（新しい版）は hello に trWant: { pages: [原文を持っている話のページ（サイト＋パス）] } を付けてくる。
    // その話の「原文 → 訳」のうち、まだ渡していない分（はじめては全部、2回目からは増えた・訳し直した分）だけを渡す（trpairs）。
    // 作品ごとの訳（para:作品）は、控え（ep:作品|ページ）から、その話の作品を調べて渡す。話ごとの訳（live:ページ）はページで選ぶ
    let trLast = { at: 0, sig: '' };
    const sendTrPairs = want => {
      try {
        if (OUT_X) return;
        const pages = new Set(((want && want.pages) || []).map(String));
        if (!pages.size) return;
        const sig = hashStr([...pages].join('\n'));
        if (sig === trLast.sig && Date.now() - trLast.at < 60000) return; // 続けて届いたときは1分に1回
        trLast = { at: Date.now(), sig };
        const keys = GM_listValues();
        const works = new Map(); // 作品 → その作品の、原文がある話のページ
        for (const k of keys) {
          const m = k.match(/^ep:(.+)\|([^|]+?)(?:@[^@#|]*)?$/);
          if (!m) continue;
          const pg = m[2].replace(/#.*$/, '');
          if (!pages.has(pg)) continue;
          if (!works.has(m[1])) works.set(m[1], new Set());
          works.get(m[1]).add(pg);
        }
        const plain = t => noWm(stripTags(String(t == null ? '' : t))).replace(/\s+/g, ' ').trim();
        const cur = (() => { try { return prov(); } catch { return ''; } })();
        // いま使っているエンジンの訳をあとに（同じ原文なら、あとの訳が使われる）
        const ordered = keys.slice().sort((a, b) => (a.endsWith('@' + cur) ? 1 : 0) - (b.endsWith('@' + cur) ? 1 : 0));
        const liveDirty = GM_getValue('livedirty', {}) || {};
        const pairs = [], marks = [];
        const push = (s, t) => { const ps = plain(s), pt = plain(t); if (ps && pt && ps !== pt) pairs.push([ps, pt]); };
        for (const k of ordered) {
          let m = k.match(/^para:(.+?)(?:@([^@#]+))?$/);
          if (m && works.has(m[1])) {
            const sentK = 'trsent:' + k, dirtyK = 'trdirty:' + k, pagesK = 'trsentP:' + k;
            // 前に渡したときになかった話の原文が増えていたら、その作品の訳をもう一度全部渡す（文字で合わせるので、増えた話の分だけ入る）
            const before = new Set(GM_getValue(pagesK, []) || []);
            const now = works.get(m[1]);
            const grown = [...now].some(pg => !before.has(pg));
            const full = !GM_getValue(sentK, false) || grown;
            const dirty = full ? null : Object.keys(GM_getValue(dirtyK, {}) || {});
            if (dirty && !dirty.length) continue; // 渡していない訳がない：作品の訳（大きい）は読まない
            const map = GM_getValue(k, null);
            if (!map || typeof map !== 'object') continue;
            const srcs = full ? Object.keys(map) : dirty;
            srcs.forEach(src => { if (map[src] != null) push(src, map[src]); });
            marks.push(() => { GM_setValue(sentK, true); GM_deleteValue(dirtyK); GM_setValue(pagesK, [...new Set([...before, ...now])]); });
            continue;
          }
          m = k.match(/^live:(.+?)(?:@([^@#]+))?$/);
          if (m && pages.has(m[1])) {
            // 前に渡してから変わっていない話の訳は読まない（変わったら印が付く）
            if (GM_getValue('trsentL:' + k, '') && !liveDirty[k]) continue;
            const v = GM_getValue(k, null);
            if (!v || !v.map || typeof v.map !== 'object') continue;
            const h = hashStr(JSON.stringify(v.map)), sentK = 'trsentL:' + k;
            if (GM_getValue(sentK, '') === h) continue;
            Object.entries(v.map).forEach(([src, t]) => push(src, t));
            marks.push(() => GM_setValue(sentK, h));
          }
        }
        for (let i = 0; i < pairs.length; i += 2000) post({ type: 'trpairs', v: 1, pairs: pairs.slice(i, i + 2000), last: i + 2000 >= pairs.length });
        marks.forEach(f => f());
        // 読み直した話の訳の印を消す
        try { const d2 = GM_getValue('livedirty', {}) || {}; let ch = false; for (const k of Object.keys(liveDirty)) if (d2[k]) { delete d2[k]; ch = true; } if (ch) KZ_SET('livedirty', d2); } catch { /* 次に読み直すだけ */ }
      } catch (_) { /* 渡せなくても、ほかはいつも通り */ }
    };
    window.addEventListener('message', e => {
      if (e.origin !== location.origin || typeof e.data !== 'string' || !e.data.startsWith('kztlNovel:')) return;
      let d; try { d = JSON.parse(e.data.slice(10)); } catch (_) { return; }
      if (!d) return;
      if (d.type === 'hello') { gotHello = true; sendAll(d.v === 2 ? d : null); if (d.trWant) setTimeout(() => sendTrPairs(d.trWant), 1500); }
      if (d.type === 'ack' && Array.isArray(d.items)) {
        const sent = GM_getValue('novelSent', {});
        d.items.forEach(a => { if (a && a.key) sent[a.key] = { n: a.n || 0, h: a.h || '', sig: a.sig || '', hv: 1, at: Date.now() }; });
        GM_setValue('novelSent', sent);
      }
    });
    // ノベルに「持っている話」を聞く。古いノベルで返事がなければ、前と同じやり方で送る
    setTimeout(() => { if (!gotHello) post({ type: 'ping' }); }, 600);
    setTimeout(() => { if (!gotHello) sendAll(null); }, 2500);
    // ほかのタブで訳したあと、ノベルのタブに戻ってきたら、すぐ新しい版を送る（開き直さなくてよいように）
    const onBack = () => { if (document.visibilityState === 'visible') post({ type: 'ping' }); };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
  }
  try { novelHandoff(); } catch (e) { /* イカ墨ノベルに渡せなくても続ける */ }

  GM_registerMenuCommand('クラウドに今すぐ保存', () => backupNow(true));
  GM_registerMenuCommand('クラウドから戻す', restoreFromCloud);
  if (!sameSiteFrame) GM_registerMenuCommand('WT（まんが・ウェブトゥーン）翻訳をこのサイトで使う（切り替え）', toggleWT);
  GM_registerMenuCommand('保存済みの訳を全削除', () => clearAllNovel());
  GM_registerMenuCommand('イカ墨ノベルの原文の下に、訳を全部渡し直す', () => {
    GM_listValues().filter(k => k.startsWith('trsent:') || k.startsWith('trsentL:') || k.startsWith('trsentP:') || k.startsWith('trdirty:')).forEach(GM_deleteValue);
    alert('次にイカ墨ノベルを開いたとき、原文の下に入れる訳を全部渡し直します');
  });
  // この話の訳（本文・カカオの表示中翻訳・挿絵）を消して、ページを読み直す。ほかの話・作品メモ・クラウドは残す
  var lastCacheBase, lastSrcs; if (lastCacheBase === undefined) { lastCacheBase = ''; lastSrcs = []; }
  async function clearEpisode() {
    if (!confirm('この話の訳（本文と挿絵）を消します。よろしいですか？')) return;
    const drop = new Set();
    // base：エンジン名なしの古い形と、「base@エンジン」の形の両方を消す（古い形が残ると、また読み込まれてしまう）
    const del = (base) => GM_listValues().filter((k) => k === base || k.startsWith(base + '@')).forEach(GM_deleteValue);
    try {
      // その場で訳す読み方：本文から保存の番号を作り直して消す（どのエンジンの分も）
      const roots = findBodies();
      if (roots.length) {
        await prepBodies(cfg(), roots);
        const els = roots.flatMap((r) => collectParas(r).filter((el) => !inNonBody(el, r) && !isUiWord(el.textContent)));
        const srcs = els.map(serialize);
        const src = srcs.map(stripTags).join('\n\n');
        const base = 'cache2:' + hash(pageLoc() + src);
        del(base); del(base + ':fx');
        srcs.forEach((x) => drop.add(x));
      }
    } catch { /* 本文なし */ }
    if (lastCacheBase) del(lastCacheBase); // 訳した後（画面が日本語になっている）は、訳したときの番号で消す
    (lastSrcs || []).forEach((x) => drop.add(x));
    // 段落ごとの訳の控え（同じ作品の中で同じ段落を使い回す分）からも、この話の段落を外す。外さないと、訳し直さずにまた出てくる
    if (drop.size) {
      const pk = 'para:' + workKey();
      GM_listValues().filter((k) => k === pk || k.startsWith(pk + '@')).forEach((k) => {
        const m = GM_getValue(k, null); if (!m || typeof m !== 'object') return;
        let n = 0; for (const x of drop) if (x in m) { delete m[x]; n++; }
        if (n) GM_setValue(k, m);
      });
    }
    del('live:' + location.host + pagePath()); // カカオの表示中翻訳
    del('ep:' + workKey() + '|' + pageId()); // 話の控え
    liveData = null;
    let ni = 0; try { if (wtApi && wtApi.clearPage) ni = wtApi.clearPage(); } catch { /* 挿絵なし */ }
    alert('この話の訳を消しました' + (ni ? `（挿絵${ni}枚分も）` : '') + '。ページを読み直します');
    location.reload();
  }
  // 小説の訳を全部消す（作品メモ・設定・WTの訳は残す）
  function clearAllNovel() {
    if (!confirm('この端末に保存した小説の訳を全部消します（作品メモ・設定は残ります）。元に戻せません。よろしいですか？')) return;
    const keys = GM_listValues().filter(k => k.startsWith('cache') || k.startsWith('live:') || k.startsWith('para:') || k.startsWith('ep:') || k.startsWith('tail:'));
    keys.forEach(GM_deleteValue);
    GM_listValues().filter(k => k.startsWith('trsent:') || k.startsWith('trsentL:') || k.startsWith('trsentP:') || k.startsWith('trdirty:')).forEach(GM_deleteValue); // 原文の下に渡した記録も
    alert(keys.length + '件削除しました。ページを読み直します');
    location.reload(); // 画面に出ている訳・覚えている訳を、また保存してしまわないように
  }

  // ================= WT（まんが・ウェブトゥーン）翻訳モード =================
  // 画像の吹き出しを読み取って、訳を吹き出しの上に重ねる。サイトごとにオン／オフ（メニュー・設定から）
  function wtKey() { return 'wt:' + location.hostname; } // 起動中の check() からも呼ばれるので、先に使える形にしておく
  const novelGeminiKey = () => { try { const c = cfg(); return (c.keys && c.keys.gemini) || ''; } catch { return ''; } };
  const novelGistToken = () => { try { return GM_getValue('cfg', {}).gistToken || ''; } catch { return ''; } };
  // 起動中の check() が先にWTを動かしていることがあるので、ここでは上書きしない（上書きすると2つ目が動いてしまう）
  var wtStarted, wtApi, wtSeenPage, wtPageNow;
  if (wtStarted === undefined) { wtStarted = false; wtApi = null; wtSeenPage = ''; wtPageNow = false; }
  // WTボタンを⚙の横にぴったり合わせる。画面の大きさが変わったとき（アドレスバーの出し入れ・回転）もすぐ合わせ直す
  function syncWT() {
    if (!wtApi || !wtPageNow) return;
    const r = ui.mainRect();
    if (r && r.width) wtApi.placeAt(r);
  }
  let syncRaf = 0;
  const syncSoon = () => { cancelAnimationFrame(syncRaf); syncRaf = requestAnimationFrame(() => { syncWT(); setTimeout(syncWT, 250); }); };
  addEventListener('resize', syncSoon);
  setInterval(syncWT, 700); // 画面の高さが変わった・サイトが位置を変えたなど、どんなときでもWTボタンを⚙の横に戻す
  addEventListener('orientationchange', syncSoon);
  if (window.visualViewport) { visualViewport.addEventListener('resize', syncSoon); } // var：上の check() から先に参照されるため
  // WTが動いていないページ（iframeの中など）でも、保存してある設定は表示できるように
  function wtStoredVals() {
    let S = {};
    try { const r = GM_getValue('ezc_settings', null); S = typeof r === 'string' ? JSON.parse(r) : (r || {}); } catch { /* 読めない */ }
    return { k: S.apiKey || '', m: S.models || 'gemini-3.8-flash', t: S.target || '日本語', v: S.vertical || 'auto', ts: S.textScale || 100,
      am2: S.artMode || 'erase', fnt: S.font || 'manga', g: S.glossary || '', par: S.parallel || 3, min: S.minSize || 250,
      sfx: !!S.sfx, dbg: !!S.debug, am: S.autoMemo !== false, ab: S.autoBackup !== false, gt: S.gistToken || '' };
  }
  // 小説モード ⇄ WTモード（サイトごと）
  // 設定を閉じたときのモード切り替え。ここで何か失敗しても、設定画面は必ず閉じられるようにする
  function applyMode(tab, auto) {
    try { applyModeInner(tab, auto); }
    catch (e) { try { ui.toast('モードの切り替えでエラー：' + (e && e.message), 8000); } catch { /* 表示もできない */ } }
  }
  function applyModeInner(tab, auto) {
    const wt = tab === 'wt', was = !!GM_getValue(wtKey(), false);
    if (wt === was) return;
    if (!auto) amManual = true; // 自分で切り替えたページでは、自動で戻さない
    KZ_SET(wtKey(), wt);
    if (wt) {
      if (window.top !== window.self) { alert('WTモードにしました。ページを開き直してください'); return; }
      if (wtApi) wtApi.setOn(true); else startWT();
    } else if (wtApi) wtApi.setOn(false);
    ui.toast(auto ? (wt ? 'WTモード' : '小説モード') : wt ? 'このサイトはWTモードにしました（WTボタンを押すと翻訳）' : 'このサイトは小説モードにしました', auto ? 1200 : 3000);
    setTimeout(check, 50);
  }
  // 開いたページに合わせてモードを自動で切り替える：文が多ければ小説、大きな画像が並んでいればWT
  function autoModeOn() { try { return GM_getValue('cfg', {}).autoMode !== false; } catch { return true; } }
  var amPage, amTries, amManual, amLast; if (amPage === undefined) { amPage = ''; amTries = 0; amManual = false; amLast = null; }
  function pageKind() {
    const h = location.hostname;
    if (/(^|\.)comic\.naver\.com$/.test(h)) return 'wt';
    if (/jjwxc|qidian|archiveofourown|munpia/.test(h)) return 'novel';   // Munpia は本文が canvas の絵（文字）なので、漫画とまちがえない
    // Postype：トップや一覧は表紙の画像が多いので切り替えない。投稿のページだけ、本文の中身で決める
    if (/(^|\.)postype\.com$/.test(h)) {
      const pc = /\/post\//.test(location.pathname) && document.querySelector('#post-content, .post-content');
      if (!pc) return null;
      const n = (pc.textContent || '').replace(/\s+/g, '').length;
      let pics = 0;
      for (const im of pc.querySelectorAll('img,canvas')) { const b = im.getBoundingClientRect(); if (b.width >= Math.min(300, innerWidth * 0.6) && b.height >= 200) pics++; }
      if (n >= 300) return 'novel';
      if (pics >= 3) return 'wt';
      return null;
    }
    let txt = 0, big = 0, wide = 0;
    // Ridi・カカオページ：表紙やバナーを漫画と間違えないよう、画面幅いっぱいに近い画像だけ数える（スマホは画面が狭いので特に）
    const readerSite = /ridibooks|page\.kakao/.test(h);
    const minW = readerSite ? Math.min(600, innerWidth * 0.85) : Math.min(300, innerWidth * 0.6);
    for (const r of deepRoots()) {
      try { for (const el of collectParas(r)) { if (isUiText(el)) continue; txt += (el.textContent || '').trim().length; if (txt > 3000) break; } } catch { /* 数えられない */ }
      try { for (const im of r.querySelectorAll('img,canvas')) { const b = im.getBoundingClientRect(); if (b.width >= minW) { wide++; if (b.height >= 200) big++; } } } catch { /* 数えられない */ }
    }
    // 迷ったら切り替えない（今のモードのまま）。WTのページはコメントやあらすじで文字が多いこともあるので、
    // 画面幅の画像がたくさん並んでいたら（まだ読み込み中でも）小説にはしない
    if (readerSite && txt > 3000 && big <= 8) return 'novel'; // 小説の本文がたくさんある（挿絵が何枚かあっても小説）
    if (big >= 5 || (big >= 3 && txt < 1500)) return 'wt';
    if (wide >= 3) return null;
    if (txt >= 400 && big <= 2) return 'novel';
    return null;
  }
  function autoModeTick() {
    try {
      if (window.top !== window.self || !autoModeOn() || ui.isOpen() || document.hidden || busy || liveBusy) return;
      const k = location.host + location.pathname;
      if (k !== amPage) { amPage = k; amTries = 0; amManual = false; amLast = null; }
      if (amManual || amTries >= 25) return;
      if (/page\.kakao\.com$/.test(location.hostname) && !/\/viewer\//.test(location.pathname)) return; // 作品一覧などでは切り替えない（話を開いたときだけ）
      amTries++;
      const kind = pageKind();
      if (!kind || kind !== amLast) { amLast = kind; return; } // 2回続けて同じ結果になったら決める（読み込み途中で決めない）
      amTries = 99;
      if (kind !== (GM_getValue(wtKey(), false) ? 'wt' : 'novel')) applyMode(kind, true);
    } catch { /* 次のページで */ }
  }
  setInterval(autoModeTick, 1200);
  function toggleWT() { applyMode(GM_getValue(wtKey(), false) ? 'novel' : 'wt'); }
  // 小説モードの挿絵：小説の「訳」を押したら挿絵の文字も訳し、「原」で原文に戻す（WTの仕組みを使う）
  function illustOn() { try { return GM_getValue('cfg', {}).illust !== false; } catch { return false; } }
  var illustByTap; if (illustByTap === undefined) illustByTap = false;
  var lastTapKey; if (lastTapKey === undefined) lastTapKey = ''; // 最後に「訳」を押したときに見えていた挿絵 // 文のない画面（挿絵だけ）で「訳」を押して挿絵を訳しているところ
  // 文のない画面で「訳」を押したとき：見えている挿絵を訳す（もう一度押すと原文に戻す）。挿絵がなければ false
  function illustPendingNow() { try { return illustOn() && !GM_getValue(wtKey(), false) && window.top === window.self && wtApi ? wtApi.illustPending() : 0; } catch { return 0; } }
  // ボタンの字を「今の画面で押すと何が起きるか」に合わせる（訳していない文・挿絵があれば「訳」、全部訳してあれば「原」）
  function syncLabel() {
    try {
      if (busy || liveBusy || ui.isOpen() || document.hidden) return;
      if (!liveData || liveData.key !== liveKey()) return; // 画面ごとに訳す読み方（カカオなど）のときだけ
      const vis = deepRoots().flatMap(r => collectParas(r)).filter(el => !isUiText(el) && isOnScreen(el));
      const newText = vis.some(el => ko(serialize(el)) >= 1);
      const pend = illustPendingNow();
      const shownIll = window.top === window.self && wtApi && illustOn() ? wtApi.illustShownNow() : 0;
      const want = newText || pend ? '訳' : shownTranslated().length || shownIll ? '原' : '';
      if (want) ui.fabShow(want);
    } catch { /* そのまま */ }
  }
  setInterval(syncLabel, 1500);
  function illustTap() {
    try {
      if (!illustOn() || GM_getValue(wtKey(), false)) return false;
      const vk = window.top === window.self && wtApi ? wtApi.visibleIllustKey() : '';
      if (novelOn) {
        // 前に押したときと違う挿絵が出ている（次の場面に進んだ）なら、戻さずにその挿絵を訳す。続けて読めるように
        // 同じ挿絵の画面でもう一度押したときだけ原文に戻す
        // まだ訳していない挿絵が見えているなら訳す。全部訳してある画面で押したときは原文に戻す（ボタンの字のとおり）
        const pend = window.top === window.self && wtApi ? wtApi.illustPending() : 0;
        if (pend) { lastTapKey = vk; wtApi.illust(true); return true; }
        lastTapKey = '';
        ui.fabLabel('訳'); return true;
      }
      if (window.top === window.self && !wtApi) startWT(false);
      const n = window.top === window.self ? (wtApi ? wtApi.visibleIllust() : 0)
        : [...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width >= Math.min(300, innerWidth * 0.6) && r.height >= 100 && !i.closest('a'); }).length;
      if (!n) return false;
      illustByTap = true;
      lastTapKey = vk;
      ui.fabLabel('原');
      return true;
    } catch { return false; }
  }
  var novelOn; if (novelOn === undefined) novelOn = false;
  function onNovelState(v) {
    if (novelOn === v) return;
    novelOn = v;
    if (!v) illustByTap = false;
    if (window.top !== window.self) { try { window.top.postMessage({ kztlIllust: v }, location.origin); } catch { /* 外に送れない */ } }
    else if (wtApi) wtApi.illust(v);
  }
  // 本文がiframeの中にあるサイト：iframeの中の「訳」の状態を、挿絵を訳す外側に伝える（同じサイトのiframeからだけ受け取る）
  if (window.top === window.self) addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data || typeof e.data.kztlIllust !== 'boolean') return;
    if (!wtApi && e.data.kztlIllust && illustOn()) { startWT(false); setTimeout(check, 0); }
    if (wtApi) wtApi.illust(e.data.kztlIllust);
  });
  function startWT() {
    if (wtStarted || window.top !== window.self) return;
    wtStarted = true;

  /* ---------------- 設定・保存 ---------------- */
  const DEFAULTS = {
    apiKey: '',
    models: 'gemini-3.8-flash', // 混雑・エラー時は左から順に切り替え（カンマ区切り）
    target: OUT_EN ? 'English' : OUT_ZH ? 'Chinese (Simplified)' : '日本語',
    sfx: false,          // 効果音も訳す
    vertical: 'auto',    // auto: 縦長の吹き出しは縦書き / off: 常に横書き
    glossary: '',        // 固定訳（例: 김독자=キム・ドクチャ）
    minSize: 250,        // これより小さい画像は無視(px)
    autoHosts: {},       // サイトごとの自動翻訳ON
    gistToken: '',       // クラウドバックアップ用（GitHubのgist権限だけのトークン）
    gistId: '',
    autoBackup: true,
    autoMemo: true,      // 作品の翻訳メモ（人物・一人称・用語）を自動で更新
    debug: false,        // どの画像を読んだか・何を見つけたかを枠で表示
    textScale: 100,      // 文字の大きさ（%）
    parallel: 3,         // 同時に送る数
    artMode: 'erase',    // 絵の上の文字：erase=文字の形だけ消す / label=白い札で隠す
    font: 'manga',       // manga: セリフはアンチック風（かなは明朝・漢字はゴシック） / gothic / maru
    pos: { right: 16, bottom: 18 },
  };

  const store = {
    get(k, d) {
      try {
        let v;
        if (typeof GM_getValue === 'function') v = GM_getValue(k);
        else v = localStorage.getItem(k);
        if (v === undefined || v === null) return d;
        return typeof v === 'string' ? JSON.parse(v) : v;
      } catch (e) { return d; }
    },
    set(k, v) {
      try {
        const s = JSON.stringify(v);
        if (typeof GM_setValue === 'function') GM_setValue(k, s);
        else localStorage.setItem(k, s);
        return true;
      } catch (e) {
        // 保存に失敗した（容量いっぱいなど）：診断で分かるように記録する
        store.fails = (store.fails || 0) + 1; store.lastErr = String((e && e.message) || e).slice(0, 80);
        return false;
      }
    },
    fails: 0, lastErr: '', saved: 0, noKey: 0,
  };

  let S = Object.assign({}, DEFAULTS, store.get('ezc_settings', {}));
  const saveS = () => store.set('ezc_settings', S);
  if (/gemini-2\.5/.test(S.models)) { S.models = DEFAULTS.models; saveS(); } // 提供終了モデルを置き換え
  // 10.5.54〜56 は、一時的な混雑でも小説のモデル（3.5-flash）を先に使う設定に変えてしまうことがあった。一度だけ元に戻す
  // （本当にそのキーで使えないモデルなら、次に訳すときにまた自動で切り替わる）
  if (!S.modelsFix57) {
    if (/^\s*gemini-3\.5-flash\s*,\s*gemini-3\.8-flash\s*$/.test(S.models || '')) S.models = DEFAULTS.models;
    S.modelsFix57 = true; saveS();
  }
  const HOST = location.hostname;
  // キー・トークンが空欄なら、小説翻訳の設定のものを使う
  const keyOf = () => (S.apiKey || novelGeminiKey() || '').trim();
  const tokOf = () => (S.gistToken || novelGistToken() || '').trim();

  // 翻訳キャッシュ（画像ごと、最大20000件。古いものから消す）
  // 翻訳の保存：画像の「中身」から作った指紋で保存する。
  // RidiのようにURLが毎回変わる(blob:)サイトでも、同じ画像なら再翻訳しない（API代の節約）
  const CIDX = 'ezc_cidx', CMAX = 20000;
  // 保存した訳の一覧と見た目の索引は大きい（最大2万件）。画像1枚ごとに丸ごと書き直すとスマホでは重く、
  // 書き込みが追いつかずに保存が残らないことがあるので、メモリに持って数秒ごと・画面を離れるときにまとめて書く
  let cidxMem = null, cidxDirty = false, flushTimer = 0;
  const hDirty = new Set();
  function getIdx() { if (!cidxMem) cidxMem = store.get(CIDX, []); return cidxMem; }
  function setIdx(arr, now) { cidxMem = arr; cidxDirty = true; if (now) flushIdx(); else flushLater(); }
  function flushLater() { clearTimeout(flushTimer); flushTimer = setTimeout(flushIdx, 3000); }
  function flushIdx() {
    clearTimeout(flushTimer);
    if (cidxDirty && cidxMem) { if (store.set(CIDX, cidxMem)) cidxDirty = false; }
    for (const k of [...hDirty]) { if (store.set(k, hIdxMem.get(k) || [])) hDirty.delete(k); }
  }
  addEventListener('pagehide', flushIdx);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushIdx(); });
  function del(k) {
    try {
      if (typeof GM_deleteValue === 'function') GM_deleteValue(k);
      else if (typeof GM_setValue === 'function') GM_setValue(k, 'null');
      else localStorage.removeItem(k);
    } catch (e) {}
  }
  function cacheGet(k) { return k ? store.get('ezc_c:' + k, null) : null; }
  // 保存した順番（新しいほど大きい）
  let recency = null;
  function recencyMap() {
    if (!recency) { recency = new Map(); getIdx().forEach((k, i) => recency.set(k, i)); }
    return recency;
  }
  function cachePut(k, v) {
    if (!k) return;
    store.set('ezc_c:' + k, v);
    const idx = getIdx();
    const i = idx.indexOf(k);
    if (i >= 0) idx.splice(i, 1);
    idx.push(k);
    while (idx.length > CMAX) { const o = idx.shift(); del('ezc_c:' + o); del('ezc_t:' + o); del('ezc_e:' + o); }
    setIdx(idx);
    recency = null;
    markDirty();
  }
  // 別名：画像のURL・指紋 → 保存先。作品の見分け方が変わったり、画像の画素がわずかに変わったりしても見つけられる
  // 別名は「見た目の指紋」(dh) が近いときだけ使う。カカオのように別の画像が同じURLの形になるサイトで、違う画像の訳を出さないため
  function aliasKey(k, dh) {
    if (!k) return null;
    const v = store.get('ezc_a:' + k, null);
    if (!v) return null;
    if (typeof v === 'string') return k.startsWith('u:') ? null : v; // 古い形式のURL別名は信用しない
    return v.dh && dh && hamming(v.dh, dh) <= 6 ? v.fk : null;
  }
  function setAlias(k, fk, dh) { if (k && fk && dh) store.set('ezc_a:' + k, { fk, dh }); }
  // 見た目の指紋（縮小した画像の明るさの左右差、64ビット）。透かしなどの細かい違いでは変わらない
  const dcv = document.createElement('canvas');
  const dg = dcv.getContext('2d', { willReadFrequently: true });
  function dHash(d) {
    dcv.width = 9; dcv.height = 8;
    dg.drawImage(d.src, 0, 0, d.w, d.h, 0, 0, 9, 8);
    const p = dg.getImageData(0, 0, 9, 8).data;
    let bits = '';
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const o = (y * 9 + x) * 4, q = o + 4;
      bits += (p[o] * 3 + p[o + 1] * 6 + p[o + 2]) < (p[q] * 3 + p[q + 1] * 6 + p[q + 2]) ? '1' : '0';
    }
    let hex = '';
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  }
  // ---------- 見た目で探す索引 ----------
  // カカオのように画像に毎回ちがう見えない透かしが入るサイトでは、画素から作る指紋(imageKey)が毎回変わって再翻訳になる。
  // 細かい違いでは変わらない256ビットの見た目の指紋で、同じサイト・同じ大きさの画像の中から探す
  const rcv = document.createElement('canvas');
  const rg = rcv.getContext('2d', { willReadFrequently: true });
  function rHash(d) {
    rcv.width = 17; rcv.height = 16;
    rg.drawImage(d.src, 0, 0, d.w, d.h, 0, 0, 17, 16);
    const p = rg.getImageData(0, 0, 17, 16).data;
    const L = [];
    for (let i = 0; i < 17 * 16; i++) L.push(p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114);
    const mean = L.reduce((a, b) => a + b, 0) / L.length;
    const sd = Math.sqrt(L.reduce((a, b) => a + (b - mean) * (b - mean), 0) / L.length);
    if (sd < 8) return null; // ほぼ真っ黒・真っ白の画像は見分けられないので索引に使わない
    let bits = '';
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) bits += L[y * 17 + x] + 2 < L[y * 17 + x + 1] ? '1' : '0';
    let hex = '';
    for (let i = 0; i < 256; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  }
  const hIdxKey = (d) => 'ezc_h:' + strHash(location.hostname + '|' + d.w + 'x' + d.h);
  const hIdxMem = new Map(); // 読み込みは重いので、この画面の間は覚えておく
  function hIndexArr(d) {
    const k = hIdxKey(d);
    if (!hIdxMem.has(k)) hIdxMem.set(k, store.get(k, null) || []);
    return hIdxMem.get(k);
  }
  // 似ている順に候補の保存先を返す（本当に同じ画像かは、あとで縮小画像で確かめる）
  // 似ている候補が複数あるときは、新しく保存した方を先に試す。
  // （カカオなどは読み込むたびに見えない透かしで指紋が変わるので、訳し直した新しい訳より古い訳が先に見つかることがあった）
  function hIndexKeys(d) {
    if (!d.rh) return [];
    const rank = recencyMap();
    return hIndexArr(d).map((e) => [hamming(e.h, d.rh), e.k]).filter((x) => x[0] <= 24)
      .sort((a, b) => (rank.get(b[1]) ?? -1) - (rank.get(a[1]) ?? -1) || a[0] - b[0]).slice(0, 5).map((x) => x[1]);
  }
  // ---------- 本当に同じ画像かの確認 ----------
  // 幅16マスの白黒の縮小画像（明るさ16段階）。透かし・JPEGの劣化ではほぼ変わらず、
  // 文字や絵がちがえば、どこかのマスが大きく変わる
  const tcv = document.createElement('canvas');
  const tg = tcv.getContext('2d', { willReadFrequently: true });
  function thumbOf(d) {
    const TW = 24, TH = Math.max(4, Math.min(72, Math.round(24 * d.h / d.w)));
    tcv.width = TW * 4; tcv.height = TH * 4;
    tg.drawImage(d.src, 0, 0, d.w, d.h, 0, 0, TW * 4, TH * 4);
    const p = tg.getImageData(0, 0, TW * 4, TH * 4).data;
    let out = '';
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      let sum = 0;
      for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) {
        const o = ((y * 4 + yy) * TW * 4 + x * 4 + xx) * 4;
        sum += p[o] * 0.299 + p[o + 1] * 0.587 + p[o + 2] * 0.114;
      }
      out += Math.min(15, Math.round(sum / 16 / 17)).toString(16);
    }
    return out;
  }
  function thumbMatch(a, b) {
    if (!a || !b) return null; // 縮小画像が無い（バックアップから戻した直後など）ときは比べられない
    if (a.length !== b.length) return null; // 作り方が違う（前の版）ので比べられない
    let tot = 0;
    for (let i = 0; i < a.length; i++) {
      const df = Math.abs(parseInt(a[i], 16) - parseInt(b[i], 16));
      if (df > 2) return false; // 1マスでも大きく違えば別の画像
      tot += df;
    }
    return tot / a.length <= 0.6;
  }
  // 文字の部分だけの細かい縮小画像（訳1つごと）。背景が同じで文字だけ違う画像を見分けるのに使う
  const scv = document.createElement('canvas');
  const sg2 = scv.getContext('2d', { willReadFrequently: true });
  function boxSig(d, it) {
    const x0 = Math.max(0, it.x * d.w), y0 = Math.max(0, it.y * d.h);
    const x1 = Math.min(d.w, (it.x + it.w) * d.w), y1 = Math.min(d.h, (it.y + it.h) * d.h);
    if (x1 - x0 < 4 || y1 - y0 < 4) return null;
    const GW = 24, GH = Math.max(3, Math.min(24, Math.round(24 * (y1 - y0) / (x1 - x0))));
    scv.width = GW * 3; scv.height = GH * 3;
    sg2.drawImage(d.src, x0, y0, x1 - x0, y1 - y0, 0, 0, GW * 3, GH * 3);
    const p = sg2.getImageData(0, 0, GW * 3, GH * 3).data;
    let out = GW + 'x' + GH + ':';
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      let sum = 0;
      for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 3; xx++) {
        const o = ((y * 3 + yy) * GW * 3 + x * 3 + xx) * 4;
        sum += p[o] * 0.299 + p[o + 1] * 0.587 + p[o + 2] * 0.114;
      }
      out += Math.min(15, Math.round(sum / 9 / 17)).toString(16);
    }
    return out;
  }
  // 保存された訳の文字の部分が、今の画像と同じか。true/false、確かめる材料がなければ null
  function itemsMatch(items, d) {
    let checked = 0;
    for (const it of items) {
      if (!it.sig) continue;
      const now = boxSig(d, it);
      if (!now || now.split(':')[0] !== it.sig.split(':')[0]) return false;
      const a = it.sig.split(':')[1], b = now.split(':')[1];
      let big = 0, tot = 0;
      for (let i = 0; i < a.length; i++) { const df = Math.abs(parseInt(a[i], 16) - parseInt(b[i], 16)); tot += df; if (df > 3) big++; }
      if (big > a.length * 0.02 || tot / a.length > 0.8) return false;
      checked++;
    }
    return checked ? true : null;
  }

  // 同じURLの画像どうし用のゆるい比較（見えない透かしが少し強めでも通す。まったく別の絵なら通さない）
  function thumbClose(a, b) {
    if (!a || !b || a.length !== b.length) return null;
    let tot = 0, big = 0;
    for (let i = 0; i < a.length; i++) { const df = Math.abs(parseInt(a[i], 16) - parseInt(b[i], 16)); tot += df; if (df > 4) big++; }
    return big <= a.length * 0.03 && tot / a.length <= 1.2;
  }
  const thumbGet = (key) => (key ? store.get('ezc_t:' + key, null) : null);
  function thumbPut(key, d) { if (key && d.th && thumbGet(key) !== d.th) store.set('ezc_t:' + key, d.th); }
  function hIndexPut(d, key) {
    if (!d.rh || !key) return;
    const k = hIdxKey(d);
    const old = hIndexArr(d);
    if (old.some((e) => e.k === key && e.h === d.rh)) return; // もう入っている
    const arr = old.filter((e) => e.k !== key);
    arr.push({ h: d.rh, k: key });
    while (arr.length > 3000) arr.shift();
    hIdxMem.set(k, arr);
    hDirty.add(k); flushLater(); // まとめて書く
  }

  function hamming(a, b) {
    let n = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } }
    return n + Math.abs(a.length - b.length) * 4;
  }
  function cacheClear() {
    // 覚えている索引も空にする（そのままだと、ページを閉じるときに消した索引を書き戻してしまう）
    hIdxMem.clear(); hDirty.clear();
    for (const k of dataKeys()) del(k);
    for (const k of getIdx()) del('ezc_c:' + k);
    setIdx([], true);
  }
  if (store.get('ezc_cache', null)) del('ezc_cache'); // 旧形式の保存を片付け
  // この作品の記録だけ（訳・話の記録・メモ）
  function workDataKeys(h) {
    return dataKeys().filter((k) => k.startsWith('ezc_c:' + h + '|') || k.startsWith('ezc_e:' + h + '|') || k.startsWith('ezc_t:' + h + '|') || k === 'ezc_w:' + h
      || (k.startsWith('ezc_p:') && (store.get(k, null) || {}).wk === h));
  }
  function workClear(h) {
    const ks = workDataKeys(h);
    ks.forEach(del);
    const gone = new Set(ks.filter((k) => k.startsWith('ezc_c:')).map((k) => k.slice(6)));
    setIdx(getIdx().filter((k) => !gone.has(k)), true);
    return ks.length;
  }

  // ---------- 作品の見分け方（小説スクリプトと同じ：タイトルから話数やサイト名を除いたもの）----------
  const SITE_RE = /\s*[|｜\-–:]\s*(카카오페이지|카카오 페이지|카카오웹툰|리디북스|리디|RIDI|RIDIBOOKS|네이버 ?(웹툰|시리즈)|NAVER( WEBTOON)?|레진|봄툰|투믹스|탑툰|미스터블루|교보문고|예스24|알라딘|WEBTOON)[^|｜]*$/i;
  const cleanTitle = (t) => String(t || '').replace(SITE_RE, '').replace(/^\s*(네이버 ?웹툰|NAVER WEBTOON)\s*$/i, '')
    .replace(/\d+\s*(화|話|권|편|회|부)?/g, '#').replace(/\s+/g, ' ').trim();
  // 作品の番号がURLにあるサイトはそれで見分ける（タイトルが「네이버 웹툰」だけ、などでも分かれる）
  function workId() {
    const h = location.hostname;
    let m;
    if (/naver\.com$/.test(h) && (m = /[?&]titleId=(\d+)/.exec(location.search))) return 'naver:' + m[1];
    if (/kakao\.com$/.test(h) && (m = /\/content\/(\d+)/.exec(location.pathname))) return 'kakao:' + m[1];
    return null;
  }
  // 作品名：ページの共有用タイトル(og:title) → タブのタイトル → 見出し の順に、サイト名だけでないものを使う
  function workName() {
    const og = document.querySelector('meta[property="og:title"]');
    // 見出しなどページの中身は読み込みのタイミングで変わり、保存先がずれるので使わない
    const cands = [og && og.content, document.title];
    for (const c of cands) { const t = cleanTitle(c); if (t && t.replace(/[#\s]/g, '').length >= 2 && t.length < 80) return t; }
    return location.host;
  }
  const displayName = () => workName().replace(/\s*#\s*/g, ' ').replace(/[\s\-–:|｜]+$/, '').trim();
  const workKey = () => workId() || location.host + ':' + workName();
  const wkh = () => strHash(workKey());
  const workRecKey = () => 'ezc_w:' + wkh();
  function getWork() {
    const w = store.get(workRecKey(), null) || { name: displayName(), key: workKey(), memo: '', tail: null, eps: {} };
    if (!w.name || w.name === location.host) w.name = displayName(); // 作品名が取れていなかったら取り直す
    return w;
  }
  function putWork(w) { w.at = Date.now(); store.set(workRecKey(), w); markDirty(); }

  // ---------- 話ごとの記録（ページの何枚目の画像か → 訳）----------
  // 画像の指紋が端末やブラウザで微妙に変わっても、同じ話の同じ位置・同じ大きさの画像なら記録から出す
  function strHash(t) {
    let h = 0x811c9dc5;
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
    return h.toString(36);
  }
  // 話の記録の住所：パス＋話を表す項目だけ（ログインの印・時刻など日によって変わる項目が混ざると、次の日に前の記録が見つからなくなるため）
  const PKQ = /^(no|titleid|ep|episode|episodeid|episode_id|chapter|chapterid|chapter_id|seq|vol|volume|id|bookid|book_id|productid|product_id|novelid|novel_id|chapterno|page)$/i;
  const pageKey = () => {
    const q = [...new URLSearchParams(location.search)].filter(([k]) => PKQ.test(k)).map(([k, v]) => k + '=' + v).join('&');
    return 'ezc_p:' + strHash(location.host + location.pathname + (q ? '?' + q : ''));
  };
  const oldPageKey = () => 'ezc_p:' + strHash(location.host + location.pathname + location.search); // 前の版の住所
  // 画像の番号（保存した訳を「この話の何番目の画像か」で探すのに使う）。
  // ページ本体の画像は前と同じ数え方。iframe・シャドウDOMの中の画像だけ、後ろに別の番号を付ける
  const imgIndex = (img) => {
    const i = Array.prototype.indexOf.call(document.images, img);
    if (i >= 0) return i;
    const j = allImgs(true).indexOf(img);
    return j >= 0 ? 100000 + j : -1;
  };
  function pageKeyAt(img, d) {
    const i = imgIndex(img);
    let p = store.get(pageKey(), null);
    let e = p && p.idx && p.idx[i];
    if (!e && oldPageKey() !== pageKey()) { p = store.get(oldPageKey(), null); e = p && p.idx && p.idx[i]; } // 前の版で記録した話
    // 位置と大きさが同じでも、見た目の指紋が大きく違えば別の画像（古い記録で指紋がないものは使わない）。
    // 別のブラウザ・端末（クラウドから戻した記録）では画像の縮め方が少し違い、指紋が少しずれるので、少し広めに許す
    posDist = 99;
    if (!(e && e.w === d.w && e.h === d.h && e.dh && d.dh)) return null;
    posDist = hamming(e.dh, d.dh);
    return posDist <= 14 ? e.key : null;
  }
  let posDist = 99; // 最後に「位置」で見つけた記録との指紋のずれ
  const imgKeyMap = new WeakMap(); // 画像 → 表示している保存の訳の番号（この話の訳を消すときに使う）
  function pageRemember(img, d, key) {
    if (!key) return;
    imgKeyMap.set(img, key);
    const k = pageKey();
    const p = store.get(k, null) || { title: document.title, url: location.href, idx: {} };
    const i = imgIndex(img), old = p.idx[i];
    const same = old && old.key === key && old.w === d.w && old.h === d.h;
    p.title = document.title; p.at = Date.now(); p.wk = wkh();
    p.idx[i] = { w: d.w, h: d.h, key, dh: d.dh };
    store.set(k, p);
    if (!same) markDirty(); // 保存から表示しただけなら、バックアップは送り直さない
  }

  // この話で訳したセリフ（原文 → 訳）を読む順に記録。次の話への引き継ぎと翻訳メモの更新に使う
  const pageLines = () => (store.get(pageKey(), null) || {}).lines || [];
  let memoTimer = 0;
  function addLines(items) {
    const add = items.filter((it) => it.src).map((it) => `${String(it.src).replace(/\s+/g, ' ').slice(0, 80)} → ${it.tr.replace(/\s+/g, ' ').slice(0, 80)}`);
    if (!add.length) return;
    const k = pageKey();
    const p = store.get(k, null) || { title: document.title, url: location.href, idx: {} };
    const have = new Set(p.lines || []);
    p.lines = (p.lines || []).concat(add.filter((l) => !have.has(l))).slice(-400);
    p.wk = wkh();
    store.set(k, p);
    const w = getWork();
    w.tail = { ep: k, lines: p.lines.slice(-30) };
    w.eps = w.eps || {};
    w.eps[k] = document.title;
    putWork(w);
    // 前は「止まってから90秒後」だけだったので、読み続けたり次の話に移ったりすると一度も更新されなかった。
    // 新しいセリフが30行たまったらすぐ、そうでなければ45秒止まったら更新する
    clearTimeout(memoTimer);
    if (pendingMemoLines() >= 30) updateMemo(false);
    else memoTimer = setTimeout(() => updateMemo(false), 45000);
  }
  // この作品で、まだメモに反映していないセリフ（どの話の分も）
  function pendingMemoPages() {
    const w = getWork(), out = [];
    for (const k of Object.keys(w.eps || {})) {
      const p = store.get(k, null);
      if (!p || !p.lines) continue;
      const rest = p.lines.slice(p.memoAt || 0);
      if (rest.length) out.push({ k, rest, n: p.lines.length });
    }
    return out;
  }
  const pendingMemoLines = () => pendingMemoPages().reduce((a, x) => a + x.rest.length, 0);
  // 前の話の最後のセリフ（今の話と違う話のときだけ）
  function prevTail() {
    const w = getWork();
    return w.tail && w.tail.ep !== pageKey() ? w.tail.lines || [] : [];
  }

  // 作品の翻訳メモ：人物の訳名・性別・一人称・口調、用語。この話の訳を元にGeminiが裏で更新する
  let memoBusy = false, memoFailAt = 0;
  async function updateMemo(manual) {
    if ((!S.autoMemo && !manual) || memoBusy) return;
    if (!manual && illustMode()) return; // 小説の挿絵では作品メモを作らない（料金の節約。小説の作品メモは別にある）
    if (!manual && Date.now() - memoFailAt < 5 * 60000) return; // 失敗した直後は、画像ごとに何度も頼まない（翻訳の回数制限を食わないように）
    if (!keyOf()) { if (manual) toast('APIキーを入れてね'); return; }
    const pages = pendingMemoPages();
    const lines = pages.flatMap((x) => x.rest);
    if (lines.length < (manual ? 1 : 8)) { if (manual) toast('メモに足す新しいセリフがまだない'); return; }
    memoBusy = true;
    if (manual) toast('翻訳メモを更新中…');
    try {
      const w = getWork();
      const prompt = `あなたは「${w.name}」という漫画を${S.target}に訳すための人物・用語メモを管理する編集者です。
【現在のメモ】
${w.memo || '（なし）'}

【新しく訳したセリフ（原文 → 訳）】
${lines.join('\n').slice(-20000)}

【これまでのあらすじ】
${w.story || '（なし）'}

次の2つを、見出しの行も含めてこの形のまま出力してください（前置き・説明・コードブロックは不要）。
=== メモ ===
今回の訳で実際に使われた訳し方に合わせて更新したメモの全文。
人物は1行に「原語=訳語｜性別｜一人称｜話し方・呼び方・関係」、用語は「原語=訳語｜用語｜短い説明」。
原文が韓国語なら、一人称は原文の言葉ごとに書く（例：나=俺／저=僕）。1つの言葉には訳を1つだけ書く（「나=俺、僕」のように2つ並べない。いちばんよく使う方を1つ選ぶ）。原文で나と저（우리と저희）を使い分ける人物は両方書き、片方しか使わない人物はその1つだけ書く。
1人1行・120字くらいまで。話し方は相手（またはグループ）ごとに「敬語／丁寧語／タメ口」とその種類（落ち着いた・親しげな・乱暴な など）、呼び方（二人称・呼び名）を書く。その人らしい語尾は1〜2個だけ書き（例：〜ないのか？、〜でしょ）、たくさん並べない。使わない言い方がはっきりしていれば書く（例：荒い言葉（〜ねえ）は使わない）。肩書き・異名は1〜2個まで。長すぎる既存の項目は、訳名・一人称・呼び方を変えずに短くまとめ直す。
登場人物と繰り返し出る固有名詞だけ、最大50行・全体で5000字以内。分からない欄は「?」。既存の項目は矛盾がない限り変えない（短くまとめ直すのはよい）。
=== あらすじ ===
これまでのあらすじに今回の内容を足して、${S.target}で400字以内にまとめ直したもの。直近の出来事と、今どういう状況・関係で話が終わっているかを必ず含める。`;
      const res = await geminiRaw([{ text: prompt }], { temperature: 0.2, maxOutputTokens: 5000 });
      const clean = res.replace(/^```\w*\n?|```$/g, '').trim();
      const mm = /===\s*メモ\s*===\s*([\s\S]*?)(?:===\s*あらすじ\s*===\s*([\s\S]*))?$/.exec(clean);
      const memo = ((t, max) => { if (t.length <= max) return t; let o = ''; for (const ln of t.split('\n')) { if ((o ? o.length + 1 : 0) + ln.length > max) break; o += (o ? '\n' : '') + ln; } return o || t.slice(0, max); })((mm ? mm[1] : clean).trim(), 6000); // 上限を超えたら行の区切りで切る
      const story = mm && mm[2] ? mm[2].trim().slice(0, 1200) : '';
      if (!memo) throw new Error('空の返事');
      const w2 = getWork(); w2.memo = memo; if (story) w2.story = story; w2.memoAt = Date.now(); delete w2.memoErr; putWork(w2);
      for (const x of pages) { const p2 = store.get(x.k, null); if (p2) { p2.memoAt = x.n; store.set(x.k, p2); } }
      if (manual) toast('翻訳メモを更新した');
      $('memo').value = memo; if (story) $('story').value = story; // 設定欄も新しいメモにしておく（古い内容で上書きしないように）
    } catch (e) {
      memoFailAt = Date.now();
      const w3 = getWork(); w3.memoErr = String(e.message || e).slice(0, 120); putWork(w3);
      if (manual) toast('メモの更新に失敗：' + w3.memoErr);
    }
    memoBusy = false;
  }
  // 開いたときに、前の話で反映しそびれたセリフがあれば更新しておく
  setTimeout(() => updateMemo(false), 8000);

  // ---------- 記録の書き出し・読み込み・クラウド（GitHub Gist・非公開）バックアップ ----------
  const DATA_PREFIX = /^ezc_(c|p|w|a|h|e|t):/;
  let backupDirty = false, backupTimer = 0;
  function markDirty() {
    backupDirty = true;
    clearTimeout(backupTimer);
    // 訳が続いている間はまとめて、最後の変更から1分後に1回だけ送る
    backupTimer = setTimeout(() => { if (backupDirty && tokOf() && S.autoBackup) backupNow(false); }, 60000);
  }
  function dataKeys() {
    if (typeof GM_listValues === 'function') return GM_listValues().filter((k) => DATA_PREFIX.test(k));
    return Object.keys(localStorage).filter((k) => DATA_PREFIX.test(k));
  }
  function backupJson(onlyWork, remote) {
    const data = {};
    // 見た目の索引・別名・縮小画像は端末で作り直せるので、バックアップには入れない（大きくなりすぎるため）
    for (const k of onlyWork ? workDataKeys(onlyWork) : dataKeys()) {
      if (/^ezc_(h|a|t):/.test(k)) continue;
      const v = store.get(k, null); if (v != null) data[k] = v;
    }
    // クラウドにだけある記録（ほかの端末で訳した分など）も残す。両方にあるものはこの端末を優先して合わせる
    if (remote && typeof remote === 'object') {
      let nc = Object.keys(data).filter((k) => k.startsWith('ezc_c:')).length;
      for (const [k, rv] of Object.entries(remote)) {
        if (!DATA_PREFIX.test(k) || /^ezc_(h|a|t):/.test(k) || rv == null) continue;
        const cur = data[k];
        if (cur == null) {
          if (k.startsWith('ezc_c:')) { if (nc >= CMAX) continue; nc++; } // 増えすぎないように上限まで
          data[k] = rv; continue;
        }
        if (k.startsWith('ezc_p:') && typeof cur === 'object') {
          const v = Object.assign({}, cur, { idx: Object.assign({}, rv.idx || {}, cur.idx || {}) });
          if ((rv.lines || []).length > (cur.lines || []).length) v.lines = rv.lines;
          data[k] = v;
        } else if (k.startsWith('ezc_w:') && typeof cur === 'object') {
          data[k] = Object.assign({}, cur, { eps: Object.assign({}, rv.eps || {}, cur.eps || {}) });
        }
      }
    }
    const settings = Object.assign({}, S);
    delete settings.apiKey; delete settings.gistToken; delete settings.gistId; delete settings.pos;
    return { json: JSON.stringify({ ezc: 1, exportedAt: new Date().toISOString(), data, settings }), n: Object.keys(data).length };
  }
  const GIST_FILE = 'manga-bubble-translator-backup.json';
  function gh(method, url, body) {
    return xhr({
      method, url, data: body ? JSON.stringify(body) : undefined, timeout: 60000,
      headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + tokOf() },
        body ? { 'Content-Type': 'application/json' } : {}),
    }).then((r) => {
      if (r.status >= 200 && r.status < 300) return r.responseText;
      throw new Error(r.status + ' ' + (r.responseText || '').slice(0, 120));
    });
  }
  async function findGist() {
    const list = JSON.parse(await gh('GET', 'https://api.github.com/gists?per_page=100'));
    const g = Array.isArray(list) ? list.find((x) => x && x.files && x.files[GIST_FILE]) : null;
    return g ? g.id : '';
  }
  async function readGist(id) {
    const g = JSON.parse(await gh('GET', 'https://api.github.com/gists/' + id));
    const file = g.files && g.files[GIST_FILE];
    if (!file) return null;
    return file.truncated ? await gh('GET', file.raw_url) : file.content;
  }
  let backupRunning = false, backupAgain = false;
  async function backupNow(manual) {
    if (!tokOf()) { if (manual) toast('設定でGitHubのトークンを入れてね'); return; }
    if (backupRunning) { backupAgain = true; if (manual) toast('クラウドに保存中'); return; }
    backupRunning = true;
    backupDirty = false; // 送っている間に増えた訳は、次の回で送る
    try {
      let id = S.gistId || await findGist();
      // クラウドの記録と合わせてから上書きする（ほかの端末の訳を消さない）
      let remote = null;
      if (id) {
        try { const t = await readGist(id); remote = t ? JSON.parse(t).data : null; }
        catch (e) { if (/^404/.test(e.message)) id = ''; else throw e; }
      }
      const { json, n } = backupJson(null, remote);
      const body = { description: 'まんが吹き出し翻訳のバックアップ', files: { [GIST_FILE]: { content: json } } };
      if (id) await gh('PATCH', 'https://api.github.com/gists/' + id, body);
      else id = JSON.parse(await gh('POST', 'https://api.github.com/gists', Object.assign({ public: false }, body))).id;
      if (id !== S.gistId) { S.gistId = id; saveS(); }
      if (manual) toast(`クラウドに保存した（${n}件）`);
    } catch (e) {
      backupDirty = true;
      if (manual) toast('クラウド保存に失敗：' + e.message);
    } finally {
      backupRunning = false;
      if (backupAgain) { backupAgain = false; if (backupDirty) markDirty(); }
    }
  }
  async function restoreFromCloud() {
    if (!tokOf()) return toast('設定でGitHubのトークンを入れてね');
    try {
      if (!S.gistId) { // 新しい端末ではIDが無いので、自分のGistから探す
        const id = await findGist();
        if (!id) return toast('クラウドにバックアップが見つからない');
        S.gistId = id; saveS();
      }
      const text = await readGist(S.gistId);
      if (!text) return toast('クラウドにバックアップが見つからない');
      importData(text);
    } catch (e) { toast('クラウドから読み込めない：' + e.message); }
  }
  function exportData(onlyWork) {
    const { json, n } = backupJson(onlyWork);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = (onlyWork ? getWork().name.replace(/[\\/:*?"<>|]/g, '_') + '-' : 'manga-bubble-translator-backup-') + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(`訳の記録と設定を書き出した（${n}件）。APIキーは入ってない`);
  }
  function importData(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return toast('読み込めない：ファイルの形式が違う'); }
    if (!j || !j.data || typeof j.data !== 'object') return toast('読み込めない：このスクリプトの書き出しファイルじゃない');
    const idx = getIdx();
    const have = new Set(idx);
    let n = 0;
    for (const [k, v] of Object.entries(j.data)) {
      if (!DATA_PREFIX.test(k)) continue;
      const cur = store.get(k, null);
      if (k.startsWith('ezc_p:') && cur && cur.idx) {
        v.idx = Object.assign({}, v.idx || {}, cur.idx); // 話の記録は合わせる
        if ((cur.lines || []).length > (v.lines || []).length) v.lines = cur.lines;
      } else if (k.startsWith('ezc_w:') && cur) {
        v.eps = Object.assign({}, v.eps || {}, cur.eps || {});
        if (cur.memo) v.memo = cur.memo; // メモはこっちの端末のものを優先
        if (cur.tail && (cur.at || 0) > (v.at || 0)) v.tail = cur.tail;
      } else if (cur != null) continue; // 訳はこっちの端末のものを優先
      store.set(k, v);
      if (k.startsWith('ezc_c:') && !have.has(k.slice(6))) { idx.push(k.slice(6)); have.add(k.slice(6)); }
      n++;
    }
    setIdx(idx, true);
    recency = null;
    let setMsg = '';
    if (j.settings && typeof j.settings === 'object') {
      const inc = Object.assign({}, j.settings);
      delete inc.apiKey; delete inc.gistToken; delete inc.gistId; delete inc.pos;
      S = Object.assign({}, S, inc); saveS();
      setMsg = '・設定も反映';
    }
    toast(`訳の記録を読み込んだ（${n}件${setMsg}）`);
    waiting.clear(); // 読み込んだ訳で出せるようになった画像を、もう一度調べる
    if (isOn()) translateVisibleNow();
  }

  // 画像を小さく縮めた画素から指紋を作る（URLに依存しない）
  const hcv = document.createElement('canvas');
  const hg = hcv.getContext('2d', { willReadFrequently: true });
  function imageKey(d) {
    const tw = 32, th = Math.max(1, Math.min(512, Math.round((d.h / d.w) * 32)));
    hcv.width = tw; hcv.height = th;
    hg.drawImage(d.src, 0, 0, d.w, d.h, 0, 0, tw, th);
    const px = hg.getImageData(0, 0, tw, th).data;
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (let i = 0; i < px.length; i += 4) {
      // 色の誤差に強いよう上位ビットだけ使う
      const v = ((px[i] >> 3) << 10) | ((px[i + 1] >> 3) << 5) | (px[i + 2] >> 3);
      h1 = Math.imul(h1 ^ v, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (v + i), 0x85ebca6b) >>> 0;
    }
    return `${d.w}x${d.h}:${h1.toString(36)}${h2.toString(36)}`;
  }

  /* ---------------- 通信 ---------------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function xhr(opt) {
    return new Promise((res, rej) => {
      const f = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
        : (typeof GM !== 'undefined' && GM.xmlHttpRequest);
      if (!f) return rej(new Error('GM_xmlhttpRequest が使えません'));
      f(Object.assign({}, opt, {
        timeout: opt.timeout || 120000,
        onload: (r) => res(r),
        onerror: () => rej(new Error('通信エラー')),
        ontimeout: () => rej(new Error('タイムアウト')),
      }));
    });
  }

  function blobToB64(blob) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1]);
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
  }

  // 表示中の画像要素をそのまま使えるか（blob:/data: や同一オリジンなら描画・読み取りできる）
  function drawableFromImg(img) {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 1, 1);
      g.getImageData(0, 0, 1, 1); // 読み取れなければここで例外
      return { src: img, w: img.naturalWidth, h: img.naturalHeight, keep: true };
    } catch (e) { return null; }
  }

  // 読み取った画像と、ページに表示されている画像の縦横の比が違うとき（ブラウザ・取り方によって、サイトが別の大きさ・形式の画像を返すことがある。iPhoneのOrionなど）
  // は、表示されている形に合わせる。合わせないと、訳と消し板の位置が上下にずれて、後ろの原文が透けて見える
  async function getDrawable(img) {
    const d = await getDrawableRaw(img);
    try {
      const nw = img.naturalWidth, nh = img.naturalHeight;
      if (!d || d.keep || !nw || !nh || !d.w || !d.h) return d;
      const want = nh / nw, have = d.h / d.w;
      if (Math.abs(have - want) / want < 0.015) return d;
      const W = d.w, H = Math.max(1, Math.round(d.w * want));
      img.dataset.ezcFix = d.w + '×' + d.h + '→' + W + '×' + H; // 確認モードで見えるように
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      c.getContext('2d').drawImage(d.src, 0, 0, W, H);
      try { if (d.src.close) d.src.close(); } catch (e) { /* そのまま */ }
      return { src: c, w: W, h: H };
    } catch (e) { return d; }
  }
  async function getDrawableRaw(img) {
    const src = img.currentSrc || img.src;
    if (/^(blob|data):/.test(src)) {
      const d = drawableFromImg(img);
      if (d) return d;
      // 拡張の分離環境ではページのblobをfetchできないことがあるので、ページ側のfetchも試す
      const pf = (typeof unsafeWindow !== 'undefined' && unsafeWindow.fetch) ? unsafeWindow.fetch.bind(unsafeWindow) : fetch;
      const blob = await (await pf(src)).blob();
      return loadDrawable(blob);
    }
    // ほかのサイトの画像：まず読み込んだデータを絵にしてみる。だめなら（ブラウザが読めない形式・サイトの保護など）別の取り方を順に試す
    const errs = [];
    const why = []; // 原因調べ用：どの取り方が、なぜ失敗したか
    const em = (e) => String((e && e.message) || e || '?').slice(0, 60);
    try { return await loadDrawable(await getImageBlob(img, why)); } catch (e) { errs.push(e.message || String(e)); if (!/サイトの保護/.test(em(e))) why.push('①' + em(e)); }
    const d0 = drawableFromImg(img); // 同じドメイン・CORS許可の画像なら、表示中の絵をそのまま使える
    if (d0) return d0;
    why.push('②表示中:不可');
    try { // 画像形式をブラウザが確実に読めるものに指定して取り直す（AVIFなどを読めないブラウザ向け）
      let r = await xhr({ method: 'GET', url: src, responseType: 'blob', headers: { Referer: location.href, Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8' } });
      // 形式の指定を断るサイト（406。カカオページなど）は、指定なしで取り直す
      if (r.status === 406) r = await xhr({ method: 'GET', url: src, responseType: 'blob', headers: { Referer: location.href } });
      if (r.status >= 200 && r.status < 300 && r.response && r.response.size) return await loadDrawable(r.response);
      why.push('③blob:' + r.status + (r.response ? '' : ' 空'));
    } catch (e) { errs.push(e.message || String(e)); why.push('③blob:' + em(e)); }
    try { // データを「文字」として受け取る昔ながらの方法（arraybuffer・blobに対応していない拡張・ブラウザ向け。iPhoneのOrionなど）
      let r = await xhr({ method: 'GET', url: src, overrideMimeType: 'text/plain; charset=x-user-defined', headers: { Referer: location.href, Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8' } });
      if (r.status === 406) r = await xhr({ method: 'GET', url: src, overrideMimeType: 'text/plain; charset=x-user-defined', headers: { Referer: location.href } });
      if (r.status >= 200 && r.status < 300 && r.responseText) {
        const m = /content-type:\s*([^\r\n;]+)/i.exec(r.responseHeaders || '');
        return await loadDrawable(new Blob([binStrToBytes(r.responseText)], { type: m && /^image\//i.test(m[1]) ? m[1] : 'image/jpeg' }));
      }
      why.push('④文字:' + r.status + (r.responseText ? '' : ' 空'));
    } catch (e) { errs.push(e.message || String(e)); why.push('④文字:' + em(e)); }
    try { // ページ側のfetch（サイトのログイン情報つき）
      const pf = (typeof unsafeWindow !== 'undefined' && unsafeWindow.fetch) ? unsafeWindow.fetch.bind(unsafeWindow) : fetch;
      const res = await pf(src, { credentials: 'include' });
      if (res.ok) return await loadDrawable(await res.blob());
      why.push('⑤ページ:' + res.status);
    } catch (e) { errs.push(e.message || String(e)); why.push('⑤ページ:' + em(e)); }
    try { // CORSつきで読み込み直す（許可しているサイトなら読める）
      const im = new Image(); im.crossOrigin = 'anonymous';
      await new Promise((r, j) => { im.onload = r; im.onerror = j; im.src = src; });
      const d = drawableFromImg(im);
      if (d) return d;
      why.push('⑥CORS:不可');
    } catch (e) { why.push('⑥CORS:読込失敗'); }
    let env = '';
    try { const gi = typeof GM_info !== 'undefined' ? GM_info : null; if (gi) env = ' ' + (gi.scriptHandler || '?') + ' ' + (gi.version || ''); } catch (e) { /* なし */ }
    let host = ''; try { host = new URL(src, location.href).host; } catch (e) { /* なし */ }
    throw new Error('画像を読み込めませんでした［' + why.join(' ') + '｜' + host + env + '］');
  }

  async function getImageBlob(img, why) {
    const src = img.currentSrc || img.src;
    const note = (t) => { if (why) why.push(t); };
    try {
      const r = await xhr({ method: 'GET', url: src, responseType: 'arraybuffer', headers: { Referer: location.href } });
      if (r.status >= 200 && r.status < 300 && r.response && (r.response.byteLength || r.response.size || r.response.length)) {
        const m = /content-type:\s*([^\r\n;]+)/i.exec(r.responseHeaders || '');
        if (m && /text\/html|json/i.test(m[1])) throw new Error('画像ではなくページが返ってきた（' + r.status + '）'); // ログイン切れ・保護など
        // 拡張によっては（iPhoneのOrionなど）、データが文字列で返ってくる。1文字=1バイトとして戻す
        const body = typeof r.response === 'string' ? binStrToBytes(r.response) : r.response;
        return new Blob([body], { type: m ? m[1] : 'image/jpeg' });
      }
      note('①GM:' + r.status + (r.response ? '' : ' 空'));
    } catch (e) { note('①GM:' + String((e && e.message) || e).slice(0, 60)); }
    // 最後の手段: 表示中の画像から直接（同一オリジンかCORS許可時のみ）
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return await new Promise((r, j) => {
      try { c.toBlob((b) => (b ? r(b) : j(new Error('画像を読めません'))), 'image/jpeg', 0.9); }
      catch (e) { j(new Error('画像を読めません（サイトの保護）')); }
    });
  }

  function binStrToBytes(str) {
    const u = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) u[i] = str.charCodeAt(i) & 0xff;
    return u;
  }
  async function loadDrawable(blob) {
    if (typeof createImageBitmap === 'function') {
      try { const b = await createImageBitmap(blob); return { src: b, w: b.width, h: b.height }; } catch (e) {}
    }
    const url = URL.createObjectURL(blob);
    const im = new Image();
    await new Promise((r, j) => { im.onload = r; im.onerror = () => j(new Error('画像のデコード失敗')); im.src = url; });
    return { src: im, w: im.naturalWidth, h: im.naturalHeight };
  }

  /* ---------------- Gemini ---------------- */
  const SCHEMA = {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: {
        box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
        area_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
        lines_2d: { type: 'ARRAY', items: { type: 'ARRAY', items: { type: 'INTEGER' } } },
        src: { type: 'STRING' },
        tr: { type: 'STRING' },
        kind: { type: 'STRING', enum: ['speech', 'narration', 'sfx', 'sign'] },
        img: { type: 'INTEGER' },
        angle: { type: 'INTEGER' },
        bold: { type: 'BOOLEAN' },
        italic: { type: 'BOOLEAN' },
        strike: { type: 'BOOLEAN' },
        underline: { type: 'BOOLEAN' },
        color: { type: 'STRING' },
        stroke: { type: 'STRING' },
      },
      required: ['img', 'box_2d', 'src', 'tr', 'kind'],
    },
  };

  function buildPrompt() {
    const t = S.target;
    // 日本語に訳すときはこれまでと同じ決まり。ほかの言語のときは、その言語で普通の書き方にする
    const namesRule = langTag() === 'ja'
      ? '- 人名：韓国の人名は姓も名も全部カタカナにする（姓だけ漢字にしない。例：김독자→キム・ドクチャ、이현성→イ・ヒョンソン）。姓と名の間は「・」。中国の人名は日本の漢字（新字体）。英語の人名はカタカナ。\n- 会社・組織・場所・技・アイテムなど意味のある固有名詞は、音をそのままカタカナにせず意味が伝わる日本語にする（例：백일몽→白日夢）。\n'
      : /chinese|中国|中文|簡体|简体|繁体/i.test(t) ? `- 人名は${t}で一般的な書き方にする（韓国の人名は中国語圏で一般的な漢字表記：김독자→金独子、유중혁→刘众赫）。\n- 会社・組織・場所・技・アイテムなど意味のある固有名詞は、音をそのまま写さず${t}で意味が伝わる訳にする。\n`
      : `- 人名は${t}で一般的な書き方にする（英語なら韓国の人名はローマ字：김독자→Kim Dokja、中国の人名はピンイン）。\n- 会社・組織・場所・技・アイテムなど意味のある固有名詞は、音をそのまま写さず${t}で意味が伝わる訳にする。\n`;
    let p = `あなたは漫画・ウェブトゥーンのプロ翻訳者です。画像内の文字を見つけて${t}に翻訳してください。
- 吹き出し・テキスト枠ごとに1項目。同じ吹き出し・同じ枠の複数行は、画像の区切りをまたいでいても必ず1項目にまとめる（行ごとに分けない）。枠なしの文も、続いている1つの文なら行ごとに文字の大きさ・色・縁取りが違っても1項目にまとめ、box_2d は全部の行を囲む（途中の行だけ囲まない）。
- 画像は縦に続く1つの場面を上から順に区切ったもの（区切りの境目は少し重なっている）。各項目の img にその文字がある画像番号を入れる。
- box_2d は [ymin, xmin, ymax, xmax]、その画像に対する0〜1000の整数。原文の文字そのものだけをぴったり囲む（吹き出しの余白は含めない）。
- lines_2d：吹き出しの外の文（narration・sign）で3行以上あるときだけ、各行を1行ずつ囲んだ箱 [ymin, xmin, ymax, xmax] の配列。色や大きさが違う行（最後だけ赤字など）も漏らさず全部入れる。吹き出しのセリフや2行以下の文では省く（返事を短くするため）。
- area_2d も同じ形式で、訳を書いてよい範囲。吹き出しなら吹き出しの線の内側（線や外の絵は含めない）。枠の無い文字は box_2d と同じでいい。
- kind: speech=吹き出しのセリフ、narration=ナレーション・独白（四角い枠の文、枠なしで白地や絵の上に直接書かれた文、色付きの文字も含む）、sfx=擬音語・擬態語だけ（「ドン」「ザワ」など）、sign=看板・スマホ画面など作中の文字。
- 枠や吹き出しが無くても、文になっている文字は必ず拾う（見落とさない）。白地や絵の上に大きく書かれた文字、装飾文字、紫・緑など色付きの文字の独白も全部含める。文になっているものは sfx にしない。
- 画像の端で途中から始まる・途中で切れている文も、見えている部分を拾う。
- 大きな文字を1文字ずつ縦に並べた縦書きの文も、1つの文なら1項目。列が複数あって1つの文になっていれば、読む順につないで1項目にし、box_2d は全部の列を囲む。
- 1つの項目の中で一部の行・言葉だけ文字色が違う（黒い文の最後の行だけ赤字など）ときは、tr の中でその部分にあたる訳を ⟦#RRGGBB|訳⟧ で囲む（色はその部分の原文の色）。項目全体が同じ色なら使わない。灰色の文の中の一部の言葉だけ黒い、のような言葉ごとの色の違いも同じように囲む。
- 文字の見た目：項目全体が太字なら bold、斜体（字が斜めに傾いている）なら italic、字の上に横線（取り消し線）があれば strike、下線があれば underline を true に。文字の行そのものが斜めに置かれているときは angle にその傾き（度。右上がりはマイナス、右下がりはプラス）。水平なら0。
- 一部の言葉だけ見た目が違うときは、tr の中のその部分を ⟦印|訳⟧ で囲む。印は色 #RRGGBB と b（太字）・i（斜体）・s（取り消し線）・u（下線）をカンマでつなぐ（例：⟦#e8352a,b|訳⟧、⟦s|訳⟧）。
- color: 原文の文字色を #RRGGBB で。stroke: 原文の文字にフチ（縁取り）があればその色を #RRGGBB で、なければ空文字。
- 訳は漫画として自然な話し言葉にし、キャラの口調・感情・語尾のニュアンスを残す。説明的にしない。長さは原文と同程度に。
${namesRule}- 原文がすでに${t}なら tr は原文のまま。
- 日本語・中国語の訳では単語の間に空白を入れない。改行は意味の切れ目で入れてよい（原文の改行位置に合わせなくていい）。
- 読む順に並べる。文字が無ければ空配列。`;
    // 効果音も必ず返してもらい、表示するかはこっちで決める（「効果音は含めない」と頼むと、装飾文字の文まで丸ごと落とされることがある）
    const w = getWork();
    if (w.story) p += `\n\nこれまでのあらすじ（話の流れ・人間関係を踏まえて、続き物として自然に訳す）:\n${w.story}`;
    if (w.memo) p += `\n\nこの作品の翻訳メモ（人物の訳名・一人称・口調、用語。必ず従う。一人称が「나=俺／저=僕」の形なら、台詞の原文が나か저かで使い分ける）:\n${w.memo}`;
    if (S.glossary.trim()) p += `\n\n固定訳（必ずこの訳を使う）:\n${S.glossary.trim()}`;
    const cur = pageLines();
    const tail = cur.length < 20 ? prevTail() : [];
    if (tail.length) p += `\n\n前の話の最後のセリフ（この話はこの続き。口調・呼び方・話の流れをつなげる）:\n${tail.slice(-(30 - Math.min(cur.length, 20))).join('\n')}`;
    if (cur.length) p += `\n\nこの話のここまでの訳（口調・呼び方・用語をそろえる）:\n${cur.slice(-25).join('\n')}`;
    return p;
  }

  // 回数制限：429が来たら全体で待つ。無料枠の「1分N回」を検知したら自動で間隔をあける
  let pauseUntil = 0, minGap = 0, lastReq = 0, rpmNotified = false, freeSwitched = false;
  let gate = Promise.resolve();
  function waitTurn() {
    const p = gate.then(async () => {
      for (;;) {
        const now = Date.now();
        const t = Math.max(pauseUntil, lastReq + minGap);
        if (t <= now) break;
        await sleep(t - now + 50);
      }
      lastReq = Date.now();
    });
    gate = p.catch(() => {});
    return p;
  }

  async function callGemini(b64list, onWait) {
    const parts = [];
    b64list.forEach((b, i) => {
      parts.push({ text: `画像${i}:` });
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: b } });
    });
    parts.push({ text: buildPrompt() });
    // ふだんはぶれを小さく（毎回ほぼ同じ読み取り）。訳し直すときだけ少しぶれを大きくして、前と違う読み取りを試す
    const temp = typeof redoing !== 'undefined' && redoing ? 0.6 : 0.15;
    const text = await geminiRaw(parts, { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: temp }, onWait);
    const clean = text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    const arr = clean ? JSON.parse(clean) : [];
    return Array.isArray(arr) ? arr : [];
  }

  async function geminiRaw(parts, generationConfig, onWait) {
    if (!keyOf()) throw new Error('APIキー未設定（⚙ボタンから設定）');
    // 漫画の暴力表現・叫び（「살려」など）で返事を止められないように、安全フィルターをゆるめる
    const safetySettings = ['HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT']
      .map((category) => ({ category, threshold: 'BLOCK_NONE' }));
    const models = S.models.split(',').map((s) => s.trim()).filter(Boolean);
    // 最後の手段として、小説で使っているGeminiのモデルも試す（無料のキーだと、WTのモデルが使えないことがあるため）
    let novelModel = '';
    try { const c = cfg(); novelModel = ((c.models && c.models.gemini) || MODELS.gemini || '').trim(); } catch (e) { novelModel = ''; }
    if (novelModel && !models.includes(novelModel)) models.push(novelModel);
    const userCount = S.models.split(',').map((s) => s.trim()).filter(Boolean).length;
    // 考える時間を短くする（小説版と同じ）。文字の位置を出すのも、考えさせない方が速くて正確
    const thinkFor = (m) => (/gemini-2\.5-flash(?!-lite)/.test(m) ? { thinkingBudget: 0 } : /gemini-2\.5-pro/.test(m) ? { thinkingBudget: 128 }
      : /gemini-3/.test(m) ? { thinkingLevel: /pro/.test(m) ? 'low' : 'minimal' } : null);
    const bodyFor = (m, think) => JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: Object.assign({}, generationConfig, think ? { thinkingConfig: think } : {}), safetySettings });
    let last = new Error('モデル未設定');
    let unusable = false; // 設定のモデルが「このキーでは使えない」と言われた（混雑・一時的なエラーとは別）
    for (let mi = 0; mi < models.length; mi++) {
      const m = models[mi];
      let think = thinkFor(m);
      for (let attempt = 0; attempt < 6; attempt++) {
        await waitTurn();
        const r = await xhr({
          method: 'POST',
          url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': keyOf() },
          data: bodyFor(m, think),
          timeout: 180000,
        });
        if (r.status === 200) {
          const j = JSON.parse(r.responseText);
          const cand = j.candidates && j.candidates[0];
          const text = ((cand && cand.content && cand.content.parts) || []).map((p) => p.text || '').join('');
          // 返事を止められた（安全フィルター・著作物判定など）ときは「文字なし」ではなく失敗にする。
          // 前は空の返事を「0件」として保存してしまい、二度と訳されなかった
          const reason = (j.promptFeedback && j.promptFeedback.blockReason) || (cand && cand.finishReason);
          if (!text.trim() && reason && reason !== 'STOP') {
            last = new Error(`${m}: 返事を止められた（${reason}）`);
            if (/RECITATION|SAFETY|PROHIBITED|BLOCKLIST|OTHER/.test(reason) && mi < models.length - 1) break; // ほかのモデルなら通るかも
            throw last;
          }
          if (mi >= userCount && m === novelModel && !freeSwitched && unusable) { // 設定のモデルが使えず、小説のモデルで訳せた：次からはこのモデルを先に使う
            freeSwitched = true;
            S.models = [m].concat(models.slice(0, userCount)).join(', ');
            saveS();
            toast(`${models[0]} はこのキーでは使えないので、${m} で訳すね（設定も変えた）`);
          }
          return text;
        }
        let msg = '';
        try { msg = JSON.parse(r.responseText).error.message; } catch (e) {}
        last = new Error(`${m}: ${r.status} ${msg.split('\n')[0].slice(0, 160)}`.trim());
        // このモデルが「考える時間」の設定に対応していなければ、設定をゆるめて送り直す
        if (r.status === 400 && /think/i.test(msg) && think) {
          think = think.thinkingLevel === 'minimal' ? { thinkingLevel: 'low' } : null;
          continue;
        }
        // 提供終了モデル：エラー文の後継モデルに自動で切り替えて設定も更新
        const sug = r.status === 404 && /use models\/([\w.\-]+)/.exec(msg);
        if (sug && !models.includes(sug[1])) {
          models.splice(mi + 1, 0, sug[1]);
          S.models = models.filter((x) => x !== m).join(', ');
          saveS();
          toast(`モデルを ${sug[1]} に切り替えた`);
          break;
        }
        if (r.status === 404 && mi < models.length - 1) break;
        // このキーでは使えないモデル（有料のみ・権限なし）：ほかのモデルなら通るかも
        if ((r.status === 403 || r.status === 400) && /billing|paid|free[ _]tier|not (available|supported)|permission|access/i.test(msg) && !/API key not valid|API_KEY_INVALID/i.test(msg) && mi < models.length - 1) { unusable = true; break; }
        if (r.status === 429) {
          // 1日の上限は待っても無駄なので次のモデルへ
          if (/per[_ ]?day|PerDay|requests_per_day/i.test(msg)) break;
          const lim = /free_tier_requests, limit: (\d+)/.exec(msg);
          if (/limit: 0\b/.test(msg) || (lim && Number(lim[1]) === 0)) { unusable = true; break; } // 無料枠では使えないモデル（上限0回）：待っても無駄なので次のモデルへ
          if (lim) {
            minGap = Math.max(minGap, Math.ceil(60000 / Number(lim[1])) + 500);
            if (!rpmNotified) { rpmNotified = true; toast(`無料枠（1分${lim[1]}回）なので間隔をあけて訳すね`); }
          }
          const sec = /retry in ([\d.]+)s/i.exec(msg);
          pauseUntil = Math.max(pauseUntil, Date.now() + (sec ? Number(sec[1]) * 1000 + 500 : 8000));
          if (onWait) onWait();
          continue;
        }
        if (r.status >= 500) {
          if (attempt < 1) { await sleep(2500); continue; }
          break; // 次のモデルへ
        }
        throw last; // キー間違いなどは切り替えても無駄
      }
    }
    throw last;
  }

  /* ---------------- 画像の分割・解析 ---------------- */
  // 縦長ウェブトゥーンは座標精度のため分割。重なり部分は「担当範囲」で重複を除く
  function planChunks(W, H) {
    const ch = Math.round(W * 1.5), ov = Math.round(W * 0.3);
    if (H <= ch * 1.15) return [{ y: 0, h: H, own0: 0, own1: H }];
    const out = [];
    let y = 0;
    for (;;) {
      const h = Math.min(ch, H - y);
      out.push({ y, h });
      if (y + h >= H) break;
      y += ch - ov;
    }
    out.forEach((c, i) => {
      c.own0 = i === 0 ? 0 : c.y + ov / 2;
      c.own1 = i === out.length - 1 ? H : c.y + c.h - ov / 2;
    });
    return out;
  }

  // ---------- ページの奥の画像も探す（シャドウDOM・同じドメインのiframeの中。カカオの小説ビューアの挿絵など） ----------
  let deepCache = { at: 0, roots: [] };
  const hookedDocs = new WeakSet();
  function hookFrame(d) {
    try {
      // iframeの中のページが変わる（次の話）と文書も変わるので、文書ごとに付ける
      if (!d || hookedDocs.has(d)) return;
      hookedDocs.add(d);
      // iframeの中のスクロールは外に伝わらないので、そこでも訳の位置を追いかける
      d.addEventListener('scroll', () => {
        replaceVisible();
        if (isOn() && !pageActive()) { clearTimeout(nearTimer); nearTimer = setTimeout(translateVisibleNow, 250); }
      }, { passive: true, capture: true });
      if (d.defaultView) d.defaultView.addEventListener('resize', () => replaceVisible());
      d.addEventListener('click', blockZoom, true);
    } catch (e) { /* 触れないフレーム */ }
  }
  // 小説モードで挿絵の訳を表示しているときは、挿絵のタップで拡大表示にしない（拡大した絵と訳がずれて読みにくいため）。
  // 左右の端（ページめくりに使うサイトがある）はそのまま通す
  function blockZoom(e) {
    try {
      if (!illustMode() || document.documentElement.classList.contains('ezc-off')) return;
      const doc = (e.target && e.target.ownerDocument) || document, x = e.clientX, y = e.clientY;
      const hit = allImgs().some((i) => {
        if (i.ownerDocument !== doc || !(lastItems.get(i) || []).length) return false;
        const r = i.getBoundingClientRect();
        return y >= r.top && y <= r.bottom && x >= r.left + r.width * 0.2 && x <= r.right - r.width * 0.2;
      });
      if (!hit) return;
      e.preventDefault(); e.stopImmediatePropagation();
    } catch (er) { /* 何もしない */ }
  }
  addEventListener('click', blockZoom, true);
  function wtDeepRoots() {
    const now = Date.now();
    if (now - deepCache.at < 1500) return deepCache.roots;
    const roots = [];
    const scan = (node, depth) => {
      for (const el of node.querySelectorAll('*')) {
        if (el.id === 'kztl-host') continue;
        if (el.shadowRoot) { roots.push(el.shadowRoot); scan(el.shadowRoot, depth); }
        if (el.tagName === 'IFRAME' && depth < 2) {
          try { const d = el.contentDocument; if (d && d.documentElement) { roots.push(d); hookFrame(d); scan(d, depth + 1); } } catch (e) { /* 別ドメインのiframeは読めない */ }
        }
      }
    };
    try { scan(document, 0); } catch (e) { /* 準備前 */ }
    deepCache = { at: now, roots };
    return roots;
  }
  // ページの画像すべて（ページ本体の画像が先。並び順は今までと同じ）
  let imgsCache = { at: 0, list: [] };
  function allImgs(fresh) {
    // 何度も呼ばれるので、少しの間は前の結果を使う（ページ全体を毎回探すと重い）。
    // ただし画像が増えた・消えたときは作り直す（読み進めると画像が足されるサイトで、新しい画像を見落とさないように）
    const now = Date.now();
    if (!fresh && now - imgsCache.at < 800 && imgsCache.top === document.images.length && imgsCache.list.every((i) => i.isConnected)) return imgsCache.list;
    const out = [...document.images];
    for (const r of wtDeepRoots()) { try { out.push(...r.querySelectorAll('img')); } catch (e) { /* 消えた場所 */ } }
    imgsCache = { at: now, list: out, top: document.images.length };
    return out;
  }
  // 画面（いちばん外のページ）から見た位置。iframeの中の画像は、iframeの位置を足す
  const cvOf = new WeakMap(); // canvas の写しの画像 → もとの canvas
  function rectOf(el) {
    const pc = cvOf.get(el); if (pc && pc.isConnected) el = pc; // canvas の写しの画像は、もとの canvas の位置を使う
    const r = el.getBoundingClientRect();
    let dx = 0, dy = 0, clip = null;
    try {
      for (let w = el.ownerDocument.defaultView; w && w.frameElement; w = w.parent) {
        const f = w.frameElement, fr = f.getBoundingClientRect();
        const ox = fr.left + f.clientLeft, oy = fr.top + f.clientTop;
        // 見えているのはiframeの枠の中だけ（外側のiframeの枠とも重ねる）
        const box = { left: ox, top: oy, right: ox + f.clientWidth, bottom: oy + f.clientHeight };
        if (clip) clip = { left: Math.max(box.left, clip.left + ox), top: Math.max(box.top, clip.top + oy), right: Math.min(box.right, clip.right + ox), bottom: Math.min(box.bottom, clip.bottom + oy) };
        else clip = box;
        dx += ox; dy += oy;
      }
    } catch (e) { /* 外側に触れない */ }
    return dx || dy || clip ? { left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy, width: r.width, height: r.height, clip } : r;
  }

  // 上下に隙間なく並んだ画像（ウェブトゥーンの1枚が複数画像に分かれているもの）を探す
  function neighbors(img) {
    const r = rectOf(img);
    let prev = null, next = null;
    for (const o of allImgs()) {
      if (o === img || !o.complete || !o.naturalWidth || o.closest('.ezc-ov')) continue;
      const q = rectOf(o);
      if (Math.abs(q.left - r.left) > r.width * 0.05 || Math.abs(q.width - r.width) > r.width * 0.05) continue;
      if (Math.abs(q.bottom - r.top) <= 6) prev = o;
      else if (Math.abs(q.top - r.bottom) <= 6) next = o;
    }
    return { prev, next };
  }

  // 複数画像を縦につないだ「仮想の1枚」から、指定範囲を描く（巨大canvasを作らない）
  function drawStrip(g, st, vx, vy, vw, vh, dx, dy, dw, dh) {
    const sx = dw / vw, sy = dh / vh;
    for (const p of st.parts) {
      const a = Math.max(vy, p.vy), b = Math.min(vy + vh, p.vy + p.vh);
      if (b <= a) continue;
      const f = st.W / p.d.w; // 元画像→仮想座標の倍率
      g.drawImage(p.d.src,
        vx / f, p.sy + (a - p.vy) / f, vw / f, (b - a) / f,
        dx, dy + (a - vy) * sy, vw * sx, (b - a) * sy);
    }
  }

  async function chunkToB64(st, c) {
    const sc = Math.min(1, 1024 / st.W);
    const cw = Math.round(st.W * sc), chh = Math.max(1, Math.round(c.h * sc));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = chh;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cw, chh);
    drawStrip(g, st, 0, c.y, st.W, c.h, 0, 0, cw, chh);
    const bl = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.85));
    return blobToB64(bl);
  }

  const sampler = document.createElement('canvas');
  sampler.width = sampler.height = 24;
  const sg = sampler.getContext('2d', { willReadFrequently: true });

  // 吹き出しの地の色をとって、上に置く背景色・文字色を決める
  function sampleColors(st, vx, vy, vw, vh) {
    try {
      sg.fillStyle = '#fff'; sg.fillRect(0, 0, 24, 24);
      drawStrip(sg, st, vx, vy, Math.max(1, vw), Math.max(1, vh), 0, 0, 24, 24);
      const px = sg.getImageData(0, 0, 24, 24).data;
      const counts = new Map();
      for (let i = 0; i < px.length; i += 4) {
        const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      let best = 0, bk = 0xfff;
      counts.forEach((n, k) => { if (n > best) { best = n; bk = k; } });
      const r = ((bk >> 8) & 15) * 17, g = ((bk >> 4) & 15) * 17, b = (bk & 15) * 17;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // uni：いちばん多い色が占める割合。吹き出しの中は高く、絵の上の文字は低い
      return { bg: `rgb(${r},${g},${b})`, fg: lum > 140 ? '#141414' : '#fafafa', uni: best / (px.length / 4) };
    } catch (e) {
      return { bg: '#fff', fg: '#141414', uni: 1 };
    }
  }

  // 吹き出しの外の文字か（枠なしの文・看板・効果音など）
  // 判定は種類だけでなく、文字の下の色のばらつきでも見る（Geminiが絵の上の独白を「吹き出し」と言うこともある）
  function isFree(it) {
    const uni = it.uni == null ? 1 : it.uni;
    if (uni < 0.4) return true;              // 下が絵（色がばらばら）
    if (it.kind === 'speech') return false;
    const a = it.area;
    return uni < 0.6 || !a || a.w * a.h < it.w * it.h * 1.6;
  }

  // 周りの絵の色だけで文字の部分を埋めた、小さな色の板（8×8）を作る。
  // さらに、原文の文字が囲みより外まではみ出していないか（ロゴの飾り・フチ・光など）を画素で調べて、隠す範囲を広げる
  // 範囲は文字の3倍。戻り値の cb は「隠す範囲」（板に対する割合）
  function makePatch(st, vx, vy, vw, vh) {
    const G = 8, R = 72;
    const cv = document.createElement('canvas');
    cv.width = cv.height = R;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, R, R);
    // 画像の外にはみ出した部分は描かず、色も取らない（ずらして描くと色の位置がずれる）
    const sx0 = Math.max(0, vx), sx1 = Math.min(st.W, vx + vw), sy0 = Math.max(0, vy), sy1 = Math.min(st.H, vy + vh);
    if (sx1 <= sx0 || sy1 <= sy0) throw new Error('outside');
    const dx0 = (sx0 - vx) / vw * R, dx1 = (sx1 - vx) / vw * R, dy0 = (sy0 - vy) / vh * R, dy1 = (sy1 - vy) / vh * R;
    drawStrip(g, st, sx0, sy0, sx1 - sx0, sy1 - sy0, dx0, dy0, dx1 - dx0, dy1 - dy0);
    const px = g.getImageData(0, 0, R, R).data;
    const inside = (x, y) => x >= dx0 && x < dx1 && y >= dy0 && y < dy1;
    const cell = R / G;
    const buildGrid = (ex) => { // ex: 使わない範囲 [x0,y0,x1,y1]
      const sum = [], cnt = [];
      for (let i = 0; i < G * G; i++) { sum.push([0, 0, 0]); cnt.push(0); }
      for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
        if (!inside(x, y)) continue;
        if (x >= ex[0] && x < ex[2] && y >= ex[1] && y < ex[3]) continue;
        const k = Math.floor(y / cell) * G + Math.floor(x / cell), o = (y * R + x) * 4;
        sum[k][0] += px[o]; sum[k][1] += px[o + 1]; sum[k][2] += px[o + 2]; cnt[k]++;
      }
      const col = sum.map((v, i) => (cnt[i] ? v.map((c) => c / cnt[i]) : null));
      for (let pass = 0; pass < 16 && col.some((c) => !c); pass++) {
        const next = col.slice();
        for (let i = 0; i < G * G; i++) {
          if (col[i]) continue;
          const x = i % G, y = (i / G) | 0, acc = [0, 0, 0];
          let n = 0;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= G || yy >= G || !col[yy * G + xx]) continue;
            const c = col[yy * G + xx]; acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2]; n++;
          }
          if (n) next[i] = acc.map((v) => v / n);
        }
        col.splice(0, col.length, ...next);
      }
      return col.map((c) => c || [255, 255, 255]);
    };
    // 1回目：文字のあたり（真ん中の1/3を少し広げた範囲）を除いて色を取る
    const core = [R * 0.22, R * 0.22, R * 0.78, R * 0.78]; // 文字（板の真ん中半分）を少し広げた範囲
    let col = buildGrid(core);
    // 板の色と違う画素＝文字（の一部）
    const at = (x, y) => col[Math.min(G - 1, (y / cell) | 0) * G + Math.min(G - 1, (x / cell) | 0)];
    const diff = new Uint8Array(R * R);
    for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
      const o = (y * R + x) * 4, c = at(x, y);
      if (!inside(x, y)) continue;
      diff[y * R + x] = Math.max(Math.abs(px[o] - c[0]), Math.abs(px[o + 1] - c[1]), Math.abs(px[o + 2] - c[2])) > 48 ? 1 : 0;
    }
    // 囲みから外へ、文字っぽい画素が続く限り広げる（上限は文字の約1.5倍）。
    // ただし周りが細かい絵（板の色と違う画素だらけ）なら、絵まで消してしまうので広げない
    let t = R / 4, b = R * 3 / 4, l = R / 4, r = R * 3 / 4;
    const lim0 = R * 0.12, lim1 = R * 0.88;
    let ringN = 0, ringD = 0;
    for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
      if (!inside(x, y) || (x >= lim0 && x < lim1 && y >= lim0 && y < lim1)) continue;
      ringN++; ringD += diff[y * R + x];
    }
    const busy = ringN > 0 && ringD / ringN > 0.2;
    const rowFrac = (y) => { let n = 0; for (let x = l | 0; x < r; x++) n += diff[y * R + x]; return n / Math.max(1, r - l); };
    const colFrac = (x) => { let n = 0; for (let y = t | 0; y < b; y++) n += diff[y * R + x]; return n / Math.max(1, b - t); };
    for (let round = 0; round < (busy ? 0 : 2); round++) {
      while (t > lim0 && (rowFrac((t - 1) | 0) > 0.05 || rowFrac((t - 2) | 0) > 0.05)) t--;
      while (b < lim1 && (rowFrac(b | 0) > 0.05 || rowFrac((b + 1) | 0) > 0.05)) b++;
      while (l > lim0 && (colFrac((l - 1) | 0) > 0.05 || colFrac((l - 2) | 0) > 0.05)) l--;
      while (r < lim1 && (colFrac(r | 0) > 0.05 || colFrac((r + 1) | 0) > 0.05)) r++;
    }
    // 2回目：広げた範囲を除いて色を取り直す
    col = buildGrid([l - cell * 0.5, t - cell * 0.5, r + cell * 0.5, b + cell * 0.5]);
    const hex = col.map((c) => c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')).join('');
    return { hex, col, cb: { x: l / R, y: t / R, w: (r - l) / R, h: (b - t) / R } };
  }
  // 文字の形だけを消す板。四角ごとぼかすと絵（顔など）まで消えるので、
  // 「周りの色と違う画素」＝文字とフチの画素だけを、周りの色で塗った透明な画像を作る
  // st: 仮想の1枚 / pv: 色の板の範囲（仮想座標）/ col: 色の板 8×8 / cbv: 消す範囲（仮想座標）/ fg, stroke: 原文の文字色・フチ色
  function makeGlyphCover(st, pv, col, cbv, fg, stroke, more) {
    const G = 8;
    const MW = 140, MH = Math.max(8, Math.min(320, Math.round(MW * cbv.h / Math.max(1, cbv.w))));
    const cv = document.createElement('canvas');
    cv.width = MW; cv.height = MH;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.clearRect(0, 0, MW, MH);
    const sx0 = Math.max(0, cbv.x), sx1 = Math.min(st.W, cbv.x + cbv.w), sy0 = Math.max(0, cbv.y), sy1 = Math.min(st.H, cbv.y + cbv.h);
    if (sx1 <= sx0 || sy1 <= sy0) throw new Error('outside');
    const dx0 = (sx0 - cbv.x) / cbv.w * MW, dy0 = (sy0 - cbv.y) / cbv.h * MH;
    drawStrip(g, st, sx0, sy0, sx1 - sx0, sy1 - sy0, dx0, dy0, (sx1 - sx0) / cbv.w * MW, (sy1 - sy0) / cbv.h * MH);
    const im = g.getImageData(0, 0, MW, MH), px = im.data;
    // 色の板をなめらかに（双線形補間）
    const bil = (u, v) => { // u,v: 板の中の0〜1
      const fx = Math.min(G - 1.001, Math.max(0, u * G - 0.5)), fy = Math.min(G - 1.001, Math.max(0, v * G - 0.5));
      const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0;
      const c = (x, y) => col[Math.min(G - 1, y) * G + Math.min(G - 1, x)];
      const a = c(x0, y0), b = c(x0 + 1, y0), cc = c(x0, y0 + 1), d = c(x0 + 1, y0 + 1);
      return [0, 1, 2].map((k) => (a[k] * (1 - ax) + b[k] * ax) * (1 - ay) + (cc[k] * (1 - ax) + d[k] * ax) * ay);
    };
    const hexRGB = (h) => (h ? [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16)) : null);
    let tf = hexRGB(fg), ts = hexRGB(stroke);
    const near = (o, c) => c && Math.abs(px[o] - c[0]) + Math.abs(px[o + 1] - c[1]) + Math.abs(px[o + 2] - c[2]) < 150;
    const nearX = (o, c) => c && Math.abs(px[o] - c[0]) + Math.abs(px[o + 1] - c[1]) + Math.abs(px[o + 2] - c[2]) < 210; // 色付きの字のにじみまで
    const mask = new Uint8Array(MW * MH), fill = new Array(MW * MH), dif = new Uint8Array(MW * MH);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const i = y * MW + x, o = i * 4;
      if (px[o + 3] === 0) continue; // 画像の外
      const vx = cbv.x + (x + 0.5) / MW * cbv.w, vy = cbv.y + (y + 0.5) / MH * cbv.h;
      const c = bil((vx - pv.x) / pv.w, (vy - pv.y) / pv.h);
      fill[i] = c;
      dif[i] = Math.max(Math.abs(px[o] - c[0]), Math.abs(px[o + 1] - c[1]), Math.abs(px[o + 2] - c[2])) > 40 ? 1 : 0;
    }
    // 文字色が分からない（古い保存）ときは、真ん中あたりで周りと違う画素のうち、多い色2つを文字色・フチ色とみなす
    if (!tf && !ts) {
      const cnt = new Map();
      for (let y = (MH * 0.2) | 0; y < MH * 0.8; y++) for (let x = (MW * 0.2) | 0; x < MW * 0.8; x++) {
        const i = y * MW + x, o = i * 4;
        if (!dif[i]) continue;
        const k = ((px[o] >> 5) << 6) | ((px[o + 1] >> 5) << 3) | (px[o + 2] >> 5);
        cnt.set(k, (cnt.get(k) || 0) + 1);
      }
      const top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2);
      const tot = [...cnt.values()].reduce((a, b) => a + b, 0) || 1;
      const toRGB = (k) => [((k >> 6) & 7) * 32 + 16, ((k >> 3) & 7) * 32 + 16, (k & 7) * 32 + 16];
      if (top[0] && top[0][1] / tot > 0.15) tf = toRGB(top[0][0]);
      if (top[1] && top[1][1] / tot > 0.1) ts = toRGB(top[1][0]);
    }
    // 1つの文で行ごとに色が違う（黒い文の最後だけ赤など）ときのため、周りと違う画素に多い色も文字色に足す
    const extra = [];
    if (tf || ts) {
      const cnt = new Map(); let tot = 0;
      for (let i = 0; i < MW * MH; i++) {
        const o = i * 4;
        if (!dif[i] || px[o + 3] === 0 || near(o, tf) || near(o, ts)) continue;
        const k = ((px[o] >> 5) << 6) | ((px[o + 1] >> 5) << 3) | (px[o + 2] >> 5);
        cnt.set(k, (cnt.get(k) || 0) + 1); tot++;
      }
      let difN = 0; for (let i = 0; i < MW * MH; i++) if (dif[i]) difN++;
      const toRGB = (k) => [((k >> 6) & 7) * 32 + 16, ((k >> 3) & 7) * 32 + 16, (k & 7) * 32 + 16];
      for (const [k, n] of [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)) if (n / Math.max(1, difN) > 0.03) extra.push(toRGB(k));
    }
    // 行ごとの字の色（赤い最後の行など、全体の中では少ない色も確実に消す）
    for (const h of more || []) { const c = hexRGB(h); if (c && !extra.some((e) => Math.abs(e[0] - c[0]) + Math.abs(e[1] - c[1]) + Math.abs(e[2] - c[2]) < 60)) extra.push(c); }
    let on = 0, all = 0;
    for (let i = 0; i < MW * MH; i++) {
      if (px[i * 4 + 3] === 0) continue;
      all++;
      // 文字色・フチ色に近い画素だけ（絵の線を巻き込みにくい）
      if (dif[i] && (!tf && !ts || near(i * 4, tf) || near(i * 4, ts) || extra.some((c) => nearX(i * 4, c)))) { mask[i] = 1; on++; }
    }
    // ほとんど全部が「文字」になる＝見分けられていない。そのときは範囲全体をふちぼかしで塗る
    const solid = all > 0 && on / all > 0.55;
    if (solid) {
      mask.fill(1);
      // グラデーションの四角は汚く見えるので、平均の1色にする
      const avg = [0, 0, 0]; let n = 0;
      for (const c of fill) if (c) { avg[0] += c[0]; avg[1] += c[1]; avg[2] += c[2]; n++; }
      if (n) { const a = avg.map((v) => v / n); for (let i = 0; i < fill.length; i++) if (fill[i]) fill[i] = a; }
    }
    // 2画素ふくらませて（文字のにじみ・フチの外側まで）、少しぼかす
    const grow = (m) => { const n = new Uint8Array(m); for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (m[y * MW + x]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < MW && yy < MH) n[yy * MW + xx] = 1; } return n; };
    const m2 = extra.length ? grow(grow(grow(mask))) : grow(grow(mask)); // 色付きの字があるときは少し広めに消す
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const i = y * MW + x, o = i * 4;
      let a = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < MW && yy < MH) { a += m2[yy * MW + xx]; n++; } }
      const c = fill[i] || [255, 255, 255];
      // ふちに近いほど薄く（四角い切れ目が出ないように）
      const f = Math.max(2, Math.min(MW, MH) * (solid ? 0.22 : 0.08));
      // 縦横のふちの近さを掛け合わせる → 角が丸くふんわり消える
      const edge = Math.min(1, Math.min(x, MW - 1 - x) / f) * Math.min(1, Math.min(y, MH - 1 - y) / f);
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = Math.round(255 * a / n * edge);
    }
    g.putImageData(im, 0, 0);
    return cv.toDataURL('image/png');
  }

  // 絵の上の文字用の消し板を作って it に入れる（cimg：画像、crect：画像に対する位置）
  function buildCover(it, st, W, H, offY) {
    const pr = { x: it.x - it.w * 0.5, y: it.y - it.h * 0.5, w: it.w * 2, h: it.h * 2 };
    const pv = { x: pr.x * W, y: offY + pr.y * H, w: pr.w * W, h: pr.h * H };
    const mp = makePatch(st, pv.x, pv.y, pv.w, pv.h);
    const cb = mp.cb, pad = 0.09; // 文字のまわり（板の9%＝文字の約2割）まで見る。消すのは文字色の画素だけなので広くても絵は残る
    const cr = { x: pr.x + (cb.x - pad) * pr.w, y: pr.y + (cb.y - pad) * pr.h, w: (cb.w + pad * 2) * pr.w, h: (cb.h + pad * 2) * pr.h };
    const cbv = { x: cr.x * W, y: offY + cr.y * H, w: cr.w * W, h: cr.h * H };
    const more = [...(it.pal || []), ...(it.lb || []).map((x) => x.c), ...(it.cr || []).map((x) => x[2] || '')].filter((h) => /^#[0-9a-f]{6}$/i.test(h || ''));
    it.cimg = makeGlyphCover(st, pv, mp.col, cbv, it.fgHex, it.stroke, more);
    it.crect = cr;
    delete it.patch; delete it.pr; delete it.cb;
  }

  // 保存済みの訳に、新しい塗り方に必要な情報（下の色のばらつき・周りの色の板）を後から足す。画像を見るだけなのでAPI代なし
  // 戻り値：保存し直す必要があるか。消し板の画像(cimg)は大きいので保存せず、表示のたびにここで作る
  function enrichItems(items, d) {
    const st = { W: d.w, H: d.h, parts: [{ d, sy: 0, vy: 0, vh: d.h }] };
    let changed = false;
    for (const it of items) {
      if (it.cimg) changed = true; // 前の版は消し板の画像まで保存していた → 消して保存し直す
      try {
        if (!(it.v >= 7)) {
          if (!it.v && !it.area) it.old = 1; // v1.8より前の保存：枠が吹き出し全体
          const sc = sampleColors(st, it.x * d.w, it.y * d.h, it.w * d.w, it.h * d.h);
          it.uni = sc.uni;
          delete it.patch; delete it.pr; delete it.cb; // 前の版の板は捨てて作り直す
          if (!it.bg) { it.bg = sc.bg; it.fg = sc.fg; }
          it.v = 7;
          changed = true;
        }
        if (!it.sig) { try { it.sig = boxSig(d, it); if (it.sig) changed = true; } catch (e) { /* なし */ } }
        delete it.cimg; delete it.crect;
        if (isFree(it)) buildCover(it, st, d.w, d.h, 0);
      } catch (e) { /* 足せなければ今までの塗り方のまま */ }
    }
    return changed;
  }
  // 保存用：消し板の画像は外す
  const forSave = (items) => items.map((it) => { const o = Object.assign({}, it); delete o.cimg; return o; });

  const patchURL = new Map();
  function patchToURL(hex) {
    if (patchURL.has(hex)) return patchURL.get(hex);
    const G = 8, cv = document.createElement('canvas');
    cv.width = cv.height = G;
    const g = cv.getContext('2d'), im = g.createImageData(G, G);
    for (let i = 0; i < G * G; i++) {
      im.data[i * 4] = parseInt(hex.substr(i * 6, 2), 16);
      im.data[i * 4 + 1] = parseInt(hex.substr(i * 6 + 2, 2), 16);
      im.data[i * 4 + 2] = parseInt(hex.substr(i * 6 + 4, 2), 16);
      im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const u = cv.toDataURL('image/png');
    patchURL.set(hex, u);
    return u;
  }

  // ---------- Geminiの返事を、つないだ1枚（ストリップ）の座標にそろえる ----------
  function normalizeRaw(arr, c) {
    const raw = [];
    for (const a of arr) {
      if (!a || !Array.isArray(a.box_2d) || a.box_2d.length !== 4 || !a.tr) continue;
      // 文になっているのに効果音扱いされたものはナレーションとして拾う
      if (a.kind === 'sfx' && String(a.src || '').replace(/\s/g, '').length >= 6 && /\s|[.,!?…。、]/.test(String(a.src).trim())) a.kind = 'narration';
      if (!S.sfx && a.kind === 'sfx') continue;
      let [y0, x0, y1, x1] = a.box_2d.map(Number);
      if (y1 < y0) [y0, y1] = [y1, y0];
      if (x1 < x0) [x0, x1] = [x1, x0];
      // 行ごとの箱があれば、全部の行が入るように広げる（色の違う最後の行などが枠から漏れて、原文が消えずに残らないように）
      const lines = [];
      if (Array.isArray(a.lines_2d)) {
        for (const l of a.lines_2d) {
          if (!Array.isArray(l) || l.length !== 4) continue;
          let [ly0, lx0, ly1, lx1] = l.map(Number);
          if (![ly0, lx0, ly1, lx1].every(Number.isFinite)) continue;
          if (ly1 < ly0) [ly0, ly1] = [ly1, ly0];
          if (lx1 < lx0) [lx0, lx1] = [lx1, lx0];
          if (ly1 - ly0 <= 0 || lx1 - lx0 <= 0) continue;
          // 箱から遠く離れた行（別の吹き出しの行の取り違え）は使わない
          const gap = Math.max(0, ly0 - y1, y0 - ly1);
          if (gap > Math.max(60, (y1 - y0) * 0.5)) continue;
          y0 = Math.min(y0, ly0); y1 = Math.max(y1, ly1); x0 = Math.min(x0, lx0); x1 = Math.max(x1, lx1);
          lines.push({ x0: lx0 / 1000, x1: lx1 / 1000, y0: c.y + (ly0 / 1000) * c.h, y1: c.y + (ly1 / 1000) * c.h });
        }
      }
      const r = { a, x0: x0 / 1000, x1: x1 / 1000, y0: c.y + (y0 / 1000) * c.h, y1: c.y + (y1 / 1000) * c.h,
        src: String(a.src || '').trim(), tr: String(a.tr).trim(), kind: a.kind, ar: null, lines };
      if (Array.isArray(a.area_2d) && a.area_2d.length === 4) {
        let [ay0, ax0, ay1, ax1] = a.area_2d.map(Number);
        if (ay1 < ay0) [ay0, ay1] = [ay1, ay0];
        if (ax1 < ax0) [ax0, ax1] = [ax1, ax0];
        r.ar = { x0: ax0 / 1000, x1: ax1 / 1000, y0: c.y + (ay0 / 1000) * c.h, y1: c.y + (ay1 / 1000) * c.h };
      }
      if (r.x1 > r.x0 && r.y1 > r.y0) raw.push(r);
    }
    return raw;
  }

  // 1つの枠・吹き出しなのに行ごとに分けて返されたものを1つにまとめる
  function mergeRaw(raw, W) {
    const iou = (p, q) => {
      const ix = Math.max(0, Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0)), iy = Math.max(0, Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0)) / W;
      const A = (p.x1 - p.x0) * (p.y1 - p.y0) / W, B = (q.x1 - q.x0) * (q.y1 - q.y0) / W;
      return ix * iy / Math.max(1e-9, A + B - ix * iy);
    };
    const joinTr = (t1, t2) => {
      const cjk = /^(ja|zh)/.test(langTag());
      for (let k = Math.min(t1.length, t2.length, 12); k >= 2; k--) if (t1.endsWith(t2.slice(0, k))) return t1 + t2.slice(k); // 重なった言葉は1回に
      return t1 + (cjk ? '' : ' ') + t2;
    };
    const sameBox = (p, q) => {
      if (p.kind === 'sfx' || q.kind === 'sfx') return false;
      if (p.ar && q.ar && iou(p.ar, q.ar) > 0.5) return true; // 同じ枠の中
      const ov = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
      if (ov < 0.4 * Math.min(p.x1 - p.x0, q.x1 - q.x0)) return false;
      const [u, l] = p.y0 <= q.y0 ? [p, q] : [q, p];
      const gap = l.y0 - u.y1, lh = Math.min(u.y1 - u.y0, l.y1 - l.y0);
      const cxd = Math.abs((p.x0 + p.x1) / 2 - (q.x0 + q.x1) / 2);
      // 行と行のすき間が1行ぶんより狭く、中央がそろっている（または左がそろっている）
      return gap > -lh * 0.5 && gap < lh * 0.6 && (cxd < 0.08 || Math.abs(p.x0 - q.x0) < 0.04);
    };
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < raw.length && !changed; i++) for (let j = i + 1; j < raw.length && !changed; j++) {
        if (!sameBox(raw[i], raw[j])) continue;
        const [u, l] = raw[i].y0 <= raw[j].y0 ? [raw[i], raw[j]] : [raw[j], raw[i]];
        u.tr = joinTr(u.tr, l.tr);
        u.src = (u.src + ' ' + l.src).trim();
        u.x0 = Math.min(u.x0, l.x0); u.x1 = Math.max(u.x1, l.x1); u.y0 = Math.min(u.y0, l.y0); u.y1 = Math.max(u.y1, l.y1);
        u.lines = (u.lines || []).concat(l.lines || []);
        if (l.ar) u.ar = u.ar ? { x0: Math.min(u.ar.x0, l.ar.x0), x1: Math.max(u.ar.x1, l.ar.x1), y0: Math.min(u.ar.y0, l.ar.y0), y1: Math.max(u.ar.y1, l.ar.y1) } : l.ar;
        if (u.kind !== l.kind && (u.kind === 'narration' || l.kind === 'narration')) u.kind = 'narration';
        raw.splice(raw.indexOf(l), 1);
        changed = true;
      }
    }
    return raw;
  }

  // その行の字の色（周りの地の色と違う画素でいちばん多い色）。分からなければ ''
  const icv = document.createElement('canvas');
  const ig = icv.getContext('2d', { willReadFrequently: true });
  // モデルが行の位置（lines_2d）を返さなかったとき：画像を見て、文字の行を自分で探す（行ごとの字の濃さで区切る）
  // モデルや無料枠のモデルによって返ったり返らなかったりするので、ここで補う
  function detectLines(st, r) {
    try {
      const bw = r.x1 - r.x0, bh = r.y1 - r.y0;
      if (bw <= 0 || bh <= 0) return null;
      const MW = Math.max(32, Math.min(320, Math.round(bw * st.W))), MH = Math.max(24, Math.min(900, Math.round(bh)));
      icv.width = MW; icv.height = MH;
      ig.clearRect(0, 0, MW, MH);
      drawStrip(ig, st, r.x0 * st.W, r.y0, bw * st.W, bh, 0, 0, MW, MH);
      const px = ig.getImageData(0, 0, MW, MH).data;
      const all = new Uint32Array(512), keyAt = new Int16Array(MW * MH);
      for (let i = 0; i < MW * MH; i++) { const o = i * 4; if (px[o + 3] < 200) { keyAt[i] = -1; continue; } const k = ((px[o] >> 5) << 6) | ((px[o + 1] >> 5) << 3) | (px[o + 2] >> 5); keyAt[i] = k; all[k]++; }
      let bk = -1; for (let k = 0; k < 512; k++) if (all[k] && (bk < 0 || all[k] > all[bk])) bk = k;
      if (bk < 0 || all[bk] < MW * MH * 0.35) return null; // 地の色がはっきりしない（絵の上の文字など）は探さない
      const rgb = (k) => [((k >> 6) & 7) * 32 + 16, ((k >> 3) & 7) * 32 + 16, (k & 7) * 32 + 16];
      const bg = rgb(bk);
      const ink = new Uint8Array(512); for (let k = 0; k < 512; k++) { const c = rgb(k); ink[k] = all[k] && Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) >= 120 ? 1 : 0; }
      const rowInk = new Uint32Array(MH);
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const k = keyAt[y * MW + x]; if (k >= 0 && ink[k]) rowInk[y]++; }
      const th = Math.max(2, MW * 0.01);
      const bands = [];
      for (let y = 0; y < MH; y++) {
        if (rowInk[y] < th) continue;
        const last = bands[bands.length - 1];
        if (last && y - last.y1 <= Math.max(2, (last.y1 - last.y0) * 0.15)) last.y1 = y + 1; else bands.push({ y0: y, y1: y + 1 });
      }
      const hs = bands.map((b) => b.y1 - b.y0).sort((a, b) => a - b);
      const med = hs[hs.length >> 1] || 0;
      const good = bands.filter((b) => b.y1 - b.y0 >= Math.max(4, med * 0.45)); // 点や線のかけらは行にしない
      if (good.length < 3) return null;
      const s = bh / MH;
      return good.map((b) => {
        let x0 = MW, x1 = 0;
        for (let y = b.y0; y < b.y1; y++) for (let x = 0; x < MW; x++) { const k = keyAt[y * MW + x]; if (k >= 0 && ink[k]) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; } }
        if (x1 <= x0) return null;
        // 少しだけ外側まで含める（字だけの箱だと、太い字では字の色の方が多くなって色を取り違えるため）
        const ph = (b.y1 - b.y0) * 0.15, pw = (b.y1 - b.y0) * 0.4 * (MW / Math.max(1, bw * st.W)) * (bh / MH);
        return { x0: r.x0 + (Math.max(0, x0 - pw) / MW) * bw, x1: r.x0 + (Math.min(MW, x1 + pw) / MW) * bw, y0: r.y0 + Math.max(0, b.y0 - ph) * s, y1: r.y0 + Math.min(MH, b.y1 + ph) * s };
      }).filter(Boolean);
    } catch (e) { return null; }
  }

  function inkColor(st, l) {
    try {
      const MW = 64, MH = 12;
      icv.width = MW; icv.height = MH;
      ig.clearRect(0, 0, MW, MH);
      const vx = l.x0 * st.W, vw = (l.x1 - l.x0) * st.W, vh = l.y1 - l.y0;
      if (vw <= 0 || vh <= 0) return '';
      drawStrip(ig, st, vx, l.y0, vw, vh, 0, 0, MW, MH);
      const px = ig.getImageData(0, 0, MW, MH).data;
      // 地の色：いちばん多い色。字の色：地の色とはっきり違う色のうち、いちばん多い色
      const cnt = new Map();
      for (let i = 0; i < MW * MH; i++) {
        const o = i * 4;
        if (px[o + 3] < 200) continue;
        const k = ((px[o] >> 5) << 6) | ((px[o + 1] >> 5) << 3) | (px[o + 2] >> 5);
        cnt.set(k, (cnt.get(k) || 0) + 1);
      }
      const rgb = (k) => [((k >> 6) & 7) * 32 + 16, ((k >> 3) & 7) * 32 + 16, (k & 7) * 32 + 16];
      const sorted = [...cnt.entries()].sort((a, b) => b[1] - a[1]);
      if (!sorted.length) return '';
      const bg = rgb(sorted[0][0]);
      for (const k of [...cnt.keys()]) { const c = rgb(k); if (Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) < 140) cnt.delete(k); }
      const top = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!top || top[1] < 6) return '';
      const k = top[0], h2 = (v) => Math.min(255, v * 32 + 16).toString(16).padStart(2, '0');
      return '#' + h2((k >> 6) & 7) + h2((k >> 3) & 7) + h2(k & 7);
    } catch (e) { return ''; }
  }

  // 各行のどこに何色の字があるか（文字の色の並びで絵を描いている文：縄・模様など）。
  // pal：色の一覧、lp：行ごとに左から32マスの色番号（'-'は字なし）
  function lineProfiles(st, lines) {
    try {
      const K = 32;
      const rgb = (k) => [((k >> 6) & 7) * 32 + 16, ((k >> 3) & 7) * 32 + 16, (k & 7) * 32 + 16];
      const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      const pal = [], cols = [];
      const palIdx = (c) => {
        for (let i = 0; i < pal.length; i++) if (dist(pal[i], c) < 90) return i;
        if (pal.length >= 8) { let bi = 0, bd = 1e9; pal.forEach((p2, i) => { const d2 = dist(p2, c); if (d2 < bd) { bd = d2; bi = i; } }); return bi; }
        pal.push(c); return pal.length - 1;
      };
      const lp = lines.map((l) => {
        // 縮めると字の色が地の色と混ざって薄くなるので、なるべく元の大きさのまま見る
        const MW = Math.max(K * 3, Math.min(480, Math.round((l.x1 - l.x0) * st.W))), MH = Math.max(8, Math.min(64, Math.round(l.y1 - l.y0)));
        icv.width = MW; icv.height = MH;
        ig.clearRect(0, 0, MW, MH);
        const vx = l.x0 * st.W, vw = (l.x1 - l.x0) * st.W, vh = l.y1 - l.y0;
        if (vw <= 0 || vh <= 0) return '-'.repeat(K);
        drawStrip(ig, st, vx, l.y0, vw, vh, 0, 0, MW, MH);
        const px = ig.getImageData(0, 0, MW, MH).data;
        // 色を512通りにまとめて数える（軽くするため、箱の配列で数える）
        const keyAt = new Int16Array(MW * MH), all = new Uint32Array(512);
        for (let i = 0; i < MW * MH; i++) { const o = i * 4; if (px[o + 3] < 200) { keyAt[i] = -1; continue; } const k = ((px[o] >> 5) << 6) | ((px[o + 1] >> 5) << 3) | (px[o + 2] >> 5); keyAt[i] = k; all[k]++; }
        let bk = -1; for (let k = 0; k < 512; k++) if (all[k] && (bk < 0 || all[k] > all[bk])) bk = k;
        if (bk < 0) return '-'.repeat(K);
        const bg = rgb(bk);
        const ink = new Uint8Array(512); for (let k = 0; k < 512; k++) ink[k] = all[k] && dist(rgb(k), bg) >= 140 ? 1 : 0;
        const cnt = new Uint32Array(512);
        let out = '';
        for (let c = 0; c < K; c++) {
          const x0 = Math.floor((c * MW) / K), x1 = Math.floor(((c + 1) * MW) / K);
          cnt.fill(0);
          let tk = -1;
          for (let y = 0; y < MH; y++) for (let x = x0; x < x1; x++) {
            const k = keyAt[y * MW + x];
            if (k < 0 || !ink[k]) continue;
            if (++cnt[k] > (tk < 0 ? 0 : cnt[tk])) tk = k;
          }
          out += tk >= 0 && cnt[tk] >= Math.max(3, (x1 - x0) * MH * 0.03) ? String(palIdx(rgb(tk))) : '-';
        }
        return out;
      });
      if (!pal.length) return null;
      const h2 = (v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
      return { pal: pal.map((c) => '#' + c.map(h2).join('')), lp };
    } catch (e) { return null; }
  }

  // ストリップ座標の1項目を、その画像（span：ストリップ上の位置）用の表示データにする
  function makeItem(r, st, span, d) {
    const W = st.W, H = span.vh, a = r.a;
    const py0 = r.y0, py1 = r.y1;
    const it = {
      x: r.x0, w: r.x1 - r.x0,
      y: (py0 - span.vy) / H, h: (py1 - py0) / H, // 画像の外にはみ出す値もあり
      area: null, tr: r.tr, kind: r.kind, src: r.src,
    };
    if (it.w <= 0 || it.h <= 0) return null;
    { const pc = parseCR(it.tr); it.tr = pc.text; if (pc.runs.length) it.cr = pc.runs; } // 一部だけ色・見た目の違う訳
    // 項目全体の見た目：太字・斜体・取り消し線・下線・行の傾き
    if (a.bold === true) it.bd = 1;
    if (a.italic === true) it.itl = 1;
    if (a.strike === true) it.stk = 1;
    if (a.underline === true) it.ul = 1;
    { const an = Math.round(+a.angle || 0); if (Math.abs(an) >= 5 && Math.abs(an) <= 80) it.ang = an; }
    // 原文の各行の位置（文字の並びで形を作っている文：縄・波など。訳も同じ形に並べる）
    if (r.kind !== 'speech' && !(Array.isArray(r.lines) && r.lines.length >= 3)) { const dl = detectLines(st, r); if (dl && dl.length >= 3) r.lines = dl; }
    if (Array.isArray(r.lines) && r.lines.length >= 3 && r.kind !== 'speech') {
      const bw = r.x1 - r.x0, bh = r.y1 - r.y0, q = (v) => Math.round(v * 1000) / 1000;
      const sl = r.lines.slice().sort((p1, p2) => p1.y0 - p2.y0 || p1.x0 - p2.x0);
      it.lb = sl.map((l) => { const o = { x: q((l.x0 - r.x0) / bw), y: q((l.y0 - r.y0) / bh), w: q((l.x1 - l.x0) / bw), h: q((l.y1 - l.y0) / bh) }; const c = inkColor(st, l); if (c) o.c = c; return o; });
      const prof = lineProfiles(st, sl);
      if (prof) { it.pal = prof.pal; it.lp = prof.lp; }
    }
    if (r.ar) {
      // 文字を含まない・大きすぎる範囲は信用しない
      const ar = { x: r.ar.x0, w: r.ar.x1 - r.ar.x0, y: (r.ar.y0 - span.vy) / H, h: (r.ar.y1 - r.ar.y0) / H };
      const contains = ar.x <= it.x + it.w * 0.3 && ar.x + ar.w >= it.x + it.w * 0.7 && ar.y <= it.y + it.h * 0.3 && ar.y + ar.h >= it.y + it.h * 0.7;
      if (ar.w > 0 && ar.h > 0 && contains && ar.w * ar.h < it.w * it.h * 12) it.area = ar;
    }
    Object.assign(it, sampleColors(st, it.x * W, py0, it.w * W, py1 - py0));
    // 原文の文字色が背景と見分けられる色なら、その色で書く（色付きの独白など）
    const m = /^#?([0-9a-f]{6})$/i.exec(String(a.color || '').trim());
    if (m) {
      const n = parseInt(m[1], 16), lum = (c) => 0.299 * (c >> 16 & 255) + 0.587 * (c >> 8 & 255) + 0.114 * (c & 255);
      const bg = /rgb\((\d+),(\d+),(\d+)\)/.exec(it.bg);
      const bl = bg ? 0.299 * bg[1] + 0.587 * bg[2] + 0.114 * bg[3] : 255;
      if (Math.abs(lum(n) - bl) > 90) it.fg = '#' + m[1];
      it.fgHex = '#' + m[1]; // 原文の文字色（消す画素を見分ける用）
    }
    const sm = /^#?([0-9a-f]{6})$/i.exec(String(a.stroke || '').trim());
    if (sm) it.stroke = '#' + sm[1];
    // 吹き出しの外（絵の上）の文字は、周りの絵の色から埋める板を作る（表示用。保存はしない）
    if (isFree(it)) {
      try { buildCover(it, st, W, H, span.vy); } catch (e) { console.warn('[吹き出し翻訳] 消し板を作れません', e); }
    }
    it.v = 8; // 8 = つないで読む方式（v3）で訳したもの
    try { it.sig = boxSig(d, it); } catch (e) { /* 比べる材料なし */ }
    return it;
  }

  /* ---------------- 重ねて表示 ---------------- */
  const css = document.createElement('style');
  css.textContent = `
.ezc-layer{position:absolute!important;left:0!important;top:0!important;width:0!important;height:0!important;overflow:visible!important;z-index:2147483000!important;pointer-events:none!important;margin:0!important;padding:0!important;border:0!important;transform:none!important;}
.ezc-ov{position:absolute!important;left:0;top:0;pointer-events:none!important;z-index:10;container-type:inline-size;margin:0!important;padding:0!important;border:0!important;background:none!important;}
.ezc-off .ezc-ov{display:none!important}
.ezc-t{display:block;max-width:100%}
.ezc-b{position:absolute;box-sizing:border-box;display:flex;align-items:center;justify-content:center;text-align:center;pointer-events:none;
font-family:"Hiragino Sans","Noto Sans CJK JP","Noto Sans JP","Yu Gothic",system-ui,sans-serif;font-weight:700;line-height:1.22;letter-spacing:0;
line-break:strict;overflow-wrap:anywhere;word-break:auto-phrase;white-space:pre-wrap;padding:.25em .35em;transition:opacity .15s;-webkit-tap-highlight-color:transparent;text-shadow:none;}
.ezc-b.ezc-sp.ezc-fm{font-family:"ezc-kana","Hiragino Sans","Noto Sans CJK JP","Noto Sans JP","Yu Gothic",system-ui,sans-serif}
.ezc-b.ezc-fr{font-family:"ezc-maru","Hiragino Maru Gothic ProN","Noto Sans CJK JP",system-ui,sans-serif}
.ezc-c{position:absolute;pointer-events:none;transition:opacity .15s}
.ezc-c.ezc-peek{opacity:0}
.ezc-b.ezc-v{writing-mode:vertical-rl;text-orientation:mixed;line-height:1.3}
.ezc-b.ezc-peek{opacity:0}
.ezc-ov.ezc-dbg{outline:2px dashed rgba(255,0,140,.85)!important;outline-offset:-2px}
.ezc-dbg .ezc-b{outline:2px solid rgba(0,160,255,.9)}
.ezc-dbg .ezc-b[data-why]::before{content:attr(data-why) "　原文末：" attr(data-se);position:absolute;left:0;top:-15px;font:600 10px/1.3 system-ui,sans-serif;padding:0 4px;background:#ffe14d;color:#000;white-space:nowrap;z-index:1}
.ezc-dbg .ezc-c{outline:2px dotted rgba(255,160,0,.95)}
.ezc-dbgl{position:absolute;left:4px;top:4px;font:600 11px/1.2 system-ui,sans-serif;padding:3px 6px;border-radius:4px;background:rgba(255,0,140,.85);color:#fff}
.ezc-badge{position:absolute;top:8px;right:8px;pointer-events:auto;font:600 12px/1.2 system-ui,sans-serif;padding:6px 10px;border-radius:999px;background:rgba(24,24,32,.82);color:#fff;max-width:70%;}
`;
  document.head.appendChild(css);

  const overlays = new Map(); // img -> overlay div
  const doneSrc = new WeakMap(); // img -> 翻訳済みのsrc

  // 画像の箱の中で、絵が実際に描かれている範囲（object-fit: contain などで、箱の上下・左右に余白があるとき）。
  // iPhoneのカカオなどでは箱と絵の縦横の比が違い、箱いっぱいに訳を置くと上下にずれて後ろの原文が透けて見えたため
  function fitRect(img, r) {
    try {
      const nw = img.naturalWidth, nh = img.naturalHeight;
      if (!nw || !nh || !r.width || !r.height) return r;
      if (Math.abs(r.height / r.width - nh / nw) / (nh / nw) < 0.01) return r; // 比が同じ：そのまま
      const cs = getComputedStyle(img), fit = cs.objectFit || 'fill';
      if (fit === 'fill') return r; // 箱に合わせて絵も伸びている：箱どおりでよい
      let sc = fit === 'cover' ? Math.max(r.width / nw, r.height / nh) : Math.min(r.width / nw, r.height / nh);
      if (fit === 'none') sc = 1;
      if (fit === 'scale-down') sc = Math.min(1, Math.min(r.width / nw, r.height / nh));
      const w = nw * sc, h = nh * sc;
      // 位置（object-position）：ふつうは真ん中。「0% 0%」など左上寄せにも対応
      const pos = (cs.objectPosition || '50% 50%').split(/\s+/);
      const frac = (v, free) => { if (!v) return 0.5; if (/%$/.test(v)) return parseFloat(v) / 100; if (v === 'left' || v === 'top') return 0; if (v === 'right' || v === 'bottom') return 1; if (v === 'center') return 0.5; const px = parseFloat(v); return free ? (px / free) : 0.5; };
      const fx = frac(pos[0], r.width - w), fy = frac(pos[1] || pos[0], r.height - h);
      const left = r.left + (r.width - w) * fx, top = r.top + (r.height - h) * fy;
      const out = { left, top, width: w, height: h, right: left + w, bottom: top + h };
      if (r.clip) out.clip = r.clip;
      else if (w > r.width + 1 || h > r.height + 1) out.clip = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; // coverではみ出す分は見せない
      return out;
    } catch (e) { return r; }
  }
  function placeOverlay(img, ov) {
    if (!img.isConnected) { ov.remove(); overlays.delete(img); return; }
    if (ov.style.display) ov.style.display = '';
    if (!ov.isConnected) getLayer().appendChild(ov); // サイトが訳の層を消したときは付け直す
    // 位置は層（ページ左上）からの差で決める。変わっていなければ書き込まない（スクロール中のカクつき防止）
    const ir = fitRect(img, rectOf(img)), lr = (ov.parentNode || getLayer()).getBoundingClientRect();
    const st = ov.style, L = (ir.left - lr.left) + 'px', T = (ir.top - lr.top) + 'px', W = ir.width + 'px', H = ir.height + 'px';
    if (st.left !== L) st.left = L;
    if (st.top !== T) st.top = T;
    if (st.width !== W) st.width = W;
    if (st.height !== H) st.height = H;
    // iframeの中の画像：枠の外にはみ出した訳は見せない（サイトの上のバーなどに重ならないように）
    const cp = ir.clip ? `polygon(${ir.clip.left - ir.left}px ${ir.clip.top - ir.top}px, ${ir.clip.right - ir.left}px ${ir.clip.top - ir.top}px, ${ir.clip.right - ir.left}px ${ir.clip.bottom - ir.top}px, ${ir.clip.left - ir.left}px ${ir.clip.bottom - ir.top}px)` : '';
    if (st.clipPath !== cp) st.clipPath = cp;
    // 大きさが変わったら（読み込み中の仮の高さ→本当の高さ など）文字サイズを測り直す
    const fw = +ov.dataset.fw || 0, fh = +ov.dataset.fh || 0;
    if (ir.width > 0 && ir.height > 0 && (ov.dataset.fitted !== '1' || Math.abs(ir.width - fw) > 2 || Math.abs(ir.height - fh) > 2)) fitAll(ov);
  }

  // 訳はページの画像の箱の中ではなく、ページ全体に1枚かぶせた層に描く。
  // サイトの画像の箱は「はみ出しを切る」設定のことが多く、画像の境目をまたぐ訳が途中で切れてしまうため
  let layer = null;
  function getLayer() {
    if (!layer || !layer.isConnected) {
      layer = document.createElement('div');
      layer.className = 'ezc-layer';
      (document.body || document.documentElement).appendChild(layer);
    }
    return layer;
  }
  function getOverlay(img) {
    let ov = overlays.get(img);
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'ezc-ov';
      ov.lang = langTag(); // 漢字を日本の字形で出す（ページが韓国語だと中国・韓国風の字形になる）
      getLayer().appendChild(ov);
      overlays.set(img, ov);
      ro.observe(img);
    } else if (!ov.isConnected) getLayer().appendChild(ov); // サイトが画面を作り直したときは付け直す
    return ov;
  }

  function setBadge(img, text, onTap) {
    if (text && !onTap && !S.debug && /^(翻訳中|翻訳待ち|回数制限のため待機中)/.test(text)) text = null; // 途中経過は画像に出さない（WTボタンで分かる）
    if (text) text = trUI(text);
    const ov = getOverlay(img);
    let b = ov.querySelector('.ezc-badge');
    if (!text) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'ezc-badge'; ov.appendChild(b); }
    b.textContent = text;
    b.onclick = onTap ? (e) => { e.stopPropagation(); e.preventDefault(); onTap(); } : null;
    placeOverlay(img, ov);
  }

  // ---------- 漫画っぽいフォント（Google Fontsから、使う文字の分だけ取ってくる）----------
  const loadedChars = { kana: new Set(), maru: new Set() };
  let fontWant = '', fontTimer = 0;
  function loadFonts(text) {
    fontWant += text;
    clearTimeout(fontTimer);
    fontTimer = setTimeout(flushFonts, 250);
  }
  async function flushFonts() {
    const text = fontWant; fontWant = '';
    const isKana = (c) => /[　-ヿ！-～…―〜]/.test(c);
    const jobs = S.font === 'maru'
      ? [{ fam: 'ezc-maru', set: loadedChars.maru, gf: 'Zen+Maru+Gothic:wght@700', w: '700', chars: [...new Set(text)] }]
      : [{ fam: 'ezc-kana', set: loadedChars.kana, gf: 'Shippori+Mincho+B1:wght@800', w: '700', chars: [...new Set(text)].filter(isKana) }];
    for (const j of jobs) {
      const need = j.chars.filter((c) => !j.set.has(c) && c.trim());
      if (!need.length) continue;
      need.forEach((c) => j.set.add(c));
      try {
        const cssR = await xhr({ method: 'GET', url: `https://fonts.googleapis.com/css2?family=${j.gf}&text=${encodeURIComponent(need.join(''))}&display=swap` });
        const m = /url\((https:[^)]+)\)/.exec(cssR.responseText || '');
        if (!m) throw new Error('no font url');
        const fr = await xhr({ method: 'GET', url: m[1], responseType: 'arraybuffer' });
        const range = need.map((c) => 'U+' + c.codePointAt(0).toString(16)).join(',');
        // 取ってきた文字だけを担当させる（ほかの字は今までのフォントのまま）
        const face = new FontFace(j.fam, fr.response, { weight: j.w, unicodeRange: range });
        await face.load();
        document.fonts.add(face);
        overlays.forEach((ov) => { ov.dataset.fitted = '0'; fitAll(ov); });
      } catch (e) {
        need.forEach((c) => j.set.delete(c)); // 失敗したら次の機会にもう一度
      }
    }
  }

  // 訳の文字のフチ。絵の上の文字は、どんな背景でも読めるように必ず文字色と反対の色でフチを付ける
  function lumOf(c) {
    let m = /^#([0-9a-f]{6})$/i.exec(c || '');
    if (m) { const n = parseInt(m[1], 16); return 0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255); }
    m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(c || '');
    return m ? 0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3] : 128;
  }
  function outlineFor(it) {
    const free = !!(it.cimg || it.patch);
    const fgL = lumOf(it.fg);
    let st = it.stroke && Math.abs(lumOf(it.stroke) - fgL) >= 110 ? it.stroke : null; // 文字色に近いフチは潰れるので使わない
    if (!st && free) st = fgL > 128 ? '#111111' : '#ffffff';
    if (!st) return `0 0 2px ${it.bg}, 0 0 2px ${it.bg}`;
    const w = 0.06;
    return [[1, 0], [-1, 0], [0, 1], [0, -1], [.7, .7], [-.7, .7], [.7, -.7], [-.7, -.7]]
      .map(([x, y]) => `${(x * w).toFixed(3)}em ${(y * w).toFixed(3)}em 0 ${st}`).join(',') + `, 0 0 0.15em ${st}`;
  }

  function langTag() {
    const t = S.target;
    if (/日本|japan/i.test(t)) return 'ja';
    if (/韓国|korean/i.test(t)) return 'ko';
    if (/繁体|台湾|香港/.test(t)) return 'zh-Hant';
    if (/中国|簡体|chinese/i.test(t)) return 'zh-Hans';
    if (/英|english/i.test(t)) return 'en';
    return 'ja';
  }

  function render(img, items) {
    const ov = getOverlay(img);
    ov.querySelectorAll('.ezc-b, .ezc-c, .ezc-dbgl').forEach((n) => n.remove());
    ov.lang = langTag();
    if (S.font !== 'gothic' && langTag() === 'ja') loadFonts(items.map((it) => it.tr).join(''));
    ov.classList.toggle('ezc-dbg', !!S.debug);
    if (S.debug) {
      const l = document.createElement('div');
      l.className = 'ezc-dbgl';
      l.textContent = `#${imgIndex(img)} ${img.naturalWidth}×${img.naturalHeight} ／ ${items.length}件 ／ ${img.dataset.ezcHow || ''}${img.dataset.ezcFix ? ' ／ 比率補正 ' + img.dataset.ezcFix : ''}${(() => { try { const r = img.getBoundingClientRect(); const bx = r.height / r.width, nt = img.naturalHeight / img.naturalWidth; return Math.abs(bx - nt) / nt >= 0.01 ? ` ／ 箱${bx.toFixed(3)}・絵${nt.toFixed(3)}（${getComputedStyle(img).objectFit}）` : ''; } catch (e) { return ''; } })()}`;
      ov.appendChild(l);
    }
    const imgRatio = (img.naturalHeight || 1) / (img.naturalWidth || 1);
    for (const it of items) {
      // ① 原文の文字だけを、吹き出しの地の色でふんわり消す（吹き出し全体は塗らない）
      const hasArea = !!it.area;
      // 古い保存（v1.8より前）は枠が吹き出し全体なので、広げずに少し内側だけ塗る
      const ex = it.kind === 'sfx' ? 0.04 : it.old ? -0.06 : 0.12;
      const padX = it.old ? 0 : 0.008, padY = padX / imgRatio;      // 最低でも画像幅の0.8%は余白
      const cx = it.x - it.w * ex - padX, cy = it.y - it.h * ex - padY;
      const cw = it.w * (1 + ex * 2) + padX * 2, ch = it.h * (1 + ex * 2) + padY * 2;
      const c = document.createElement('div');
      c.className = 'ezc-c';
      if (it.crect && S.artMode === 'label') {
        // 白い札で隠す（読みやすさ優先）
        Object.assign(c.style, {
          left: it.crect.x * 100 + '%', top: it.crect.y * 100 + '%', width: it.crect.w * 100 + '%', height: it.crect.h * 100 + '%',
          background: 'rgba(255,255,255,.94)', borderRadius: '14px', boxShadow: '0 1px 6px rgba(0,0,0,.18)',
        });
      } else if (it.cimg && it.crect) {
        // 絵の上の文字：文字の形の部分だけを周りの色で消す（絵はそのまま残る）
        Object.assign(c.style, {
          left: it.crect.x * 100 + '%', top: it.crect.y * 100 + '%', width: it.crect.w * 100 + '%', height: it.crect.h * 100 + '%',
          backgroundImage: `url(${it.cimg})`, backgroundSize: '100% 100%',
        });
      } else if (it.patch && it.pr) {
        // 絵の上の文字：周りの色から作った板を、ふちをぼかして重ねる（中央＝文字の部分は完全に隠れる）
        // 隠す範囲(cb)を外接する楕円の内側は完全に隠し、その外へふんわり消える
        const cb = it.cb || { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
        // 楕円だと文字の四角より7割も広く消えてしまうので、四角のふちだけをぼかす（横と縦のぼかしを重ねる）
        const pad = 2.5, fe = 5; // 文字の外に2.5%だけ余白、そこから5%でふわっと消える（板に対する%）
        const xa = cb.x * 100 - pad, xb = (cb.x + cb.w) * 100 + pad, ya = cb.y * 100 - pad, yb = (cb.y + cb.h) * 100 + pad;
        const mx = `linear-gradient(to right, transparent ${xa - fe}%, #000 ${xa}%, #000 ${xb}%, transparent ${xb + fe}%)`;
        const my = `linear-gradient(to bottom, transparent ${ya - fe}%, #000 ${ya}%, #000 ${yb}%, transparent ${yb + fe}%)`;
        const m = `${mx}, ${my}`;
        Object.assign(c.style, {
          left: it.pr.x * 100 + '%', top: it.pr.y * 100 + '%', width: it.pr.w * 100 + '%', height: it.pr.h * 100 + '%',
          backgroundImage: `url(${patchToURL(it.patch)})`, backgroundSize: '100% 100%',
          maskImage: m, webkitMaskImage: m, maskComposite: 'intersect', webkitMaskComposite: 'source-in',
        });
      } else {
        Object.assign(c.style, {
          left: cx * 100 + '%', top: cy * 100 + '%', width: cw * 100 + '%', height: ch * 100 + '%',
          background: it.bg, boxShadow: it.old ? `0 0 3px 1px ${it.bg}` : `0 0 5px 3px ${it.bg}`,
          borderRadius: it.kind === 'speech' ? (it.old ? '50%' : '40%') : '18%',
        });
      }
      ov.appendChild(c);

      // ② 訳は吹き出しの内側（なければ原文の範囲）に組む。背景は塗らない
      // 絵の上の文字は、原文より少し広くまで使ってよい（板でにじませた範囲の中）
      let A = it.area || { x: cx, y: cy, w: cw, h: ch };
      if (it.cimg && it.crect) A = it.crect; // 消した範囲に書く
      else if (it.patch && it.pr) {
        const cb = it.cb || { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
        A = { x: it.pr.x + cb.x * it.pr.w, y: it.pr.y + cb.y * it.pr.h, w: cb.w * it.pr.w, h: cb.h * it.pr.h }; // 隠した範囲に書く
      }
      const b = document.createElement('div');
      b.className = 'ezc-b';
      // 日本の漫画のセリフはアンチック体（かな明朝＋漢字ゴシック）が定番。ナレーション・看板は原文に近いゴシックのまま
      if (it.kind === 'speech') b.classList.add('ezc-sp');
      if (S.font === 'manga') b.classList.add('ezc-fm');
      else if (S.font === 'maru') b.classList.add('ezc-fr');
      const tall = (A.h * imgRatio) > A.w * 1.25, veryTall = (A.h * imgRatio) > A.w * 2.2;
      if (S.vertical === 'auto' && tall && (it.kind !== 'narration' || veryTall)) b.classList.add('ezc-v'); // 縦に細長い枠は縦書き
      // 吹き出しの内側いっぱいだと線にかかるので、少し内側に
      const ix = hasArea ? A.w * 0.08 : 0, iy = hasArea ? A.h * 0.1 : 0;
      Object.assign(b.style, {
        left: (A.x + ix) * 100 + '%', top: (A.y + iy) * 100 + '%',
        width: (A.w - ix * 2) * 100 + '%', height: (A.h - iy * 2) * 100 + '%',
        color: it.fg,
        textShadow: outlineFor(it),
      });
      if (it.lb && !b.classList.contains('ezc-v') && /^(ja|zh)/.test(langTag())) {
        // 行の形を写すときは、原文の文字の範囲にぴったり重ねる
        Object.assign(b.style, { left: it.x * 100 + '%', top: it.y * 100 + '%', width: it.w * 100 + '%', height: it.h * 100 + '%' });
        b.dataset.lb = JSON.stringify(it.lb);
        if (it.lp && it.pal) b.dataset.lp = JSON.stringify({ pal: it.pal, lp: it.lp });
        if (!it.stroke) b.style.textShadow = 'none'; // 原文にフチがなければ、形を写す文にはフチを付けない（太く汚く見えるため）
      }
      b.dataset.fx = (it.bd ? 'b' : '') + (it.itl ? 'i' : '') + (it.stk ? 's' : '') + (it.ul ? 'u' : '');
      if (it.kind) b.dataset.kind = it.kind;
      if (S.debug && it.src) b.dataset.se = String(it.src).replace(/\s+/g, ' ').trim().slice(-10); // 確認モード：原文の最後（モデルが最後の行まで読んだか）
      // 斜めに置かれた文：箱の中に収まる長さで、同じ角度に傾けて置く
      if (it.ang && !b.dataset.lb) {
        const th = (it.ang * Math.PI) / 180, cs = Math.abs(Math.cos(th)), sn = Math.abs(Math.sin(th));
        const Wb = it.w, Hb = it.h * imgRatio, det = cs * cs - sn * sn; // 幅の単位にそろえる
        let w2 = 0, h2 = 0;
        if (Math.abs(det) > 0.25) { w2 = (Wb * cs - Hb * sn) / det; h2 = (Hb * cs - Wb * sn) / det; }
        if (!(w2 > 0 && h2 > 0)) { w2 = Math.hypot(Wb, Hb) * 0.85; h2 = Math.min(Wb, Hb) * 0.45; }
        const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
        Object.assign(b.style, { left: (cx - w2 / 2) * 100 + '%', top: (cy - h2 / imgRatio / 2) * 100 + '%', width: w2 * 100 + '%', height: (h2 / imgRatio) * 100 + '%', transform: `rotate(${it.ang}deg)` });
        b.classList.remove('ezc-v');
      }
      if (it.patch || it.cimg) b.dataset.free = '1';
      if (it.crect && S.artMode === 'label') { b.style.color = '#1a1a1a'; b.style.textShadow = 'none'; }
      b.dataset.tr = it.tr;
      b.dataset.cr = it.cr ? JSON.stringify(it.cr) : '';
      paintRuns(b, null);
      b.dataset.src = it.src || '';
      // 原文の文字の範囲（文字サイズの目安用）。古い保存は吹き出し全体なので、文字はその6割くらいとみなす
      b.dataset.tw = it.w * (it.old ? 0.75 : 1); b.dataset.th = it.h * (it.old ? 0.75 : 1);
      // 訳をタップしても何もしない（原文に戻すのはボタンだけ。読んでいる途中で勝手に戻らないように）
      ov.appendChild(b);
    }
    ov.dataset.fitted = '0';
    placeOverlay(img, ov);
  }

  // ---------- 漫画の写植っぽい改行 ----------
  // 文節（「俺が」「描いた」「絵の」「中だ。」）の切れ目でだけ改行し、行の長さをそろえて真ん中に寄せる
  const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  const CLOSE = /^[\s、。，．,.!！?？…‥ー〜～・」』）)】〉》"”’ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ]+$/;
  const OPEN = /[「『（(【〈《"“‘]$/;
  const HIRA = /^[ぁ-ゟ]+$/;
  const SENT_END = /[。！？!?]$|…$|」$|』$/;

  // 訳の中の ⟦#RRGGBB|…⟧（原文で色が違った部分）を取り出す → 文字と、色の範囲 [始まり, 終わり, 色]
  function parseCR(tr) {
    const runs = [];
    let text = '';
    const re = /⟦([^|｜⟦⟧]{0,40})[|｜]([\s\S]*?)⟧/g;
    let last = 0, m;
    while ((m = re.exec(String(tr || '')))) {
      text += tr.slice(last, m.index);
      const st = text.length;
      text += m[2];
      // 印：色 #RRGGBB と、b 太字・i 斜体・s 取り消し線・u 下線
      let col = '', fl = '';
      for (const t of m[1].split(/[,、\s]+/)) {
        if (/^#[0-9a-fA-F]{6}$/.test(t)) col = t.toLowerCase();
        else if (/^(b|bold)$/i.test(t)) fl += 'b';
        else if (/^(i|italic)$/i.test(t)) fl += 'i';
        else if (/^(s|strike)$/i.test(t)) fl += 's';
        else if (/^(u|underline)$/i.test(t)) fl += 'u';
      }
      if (m[2] && (col || fl)) runs.push(fl ? [st, text.length, col, fl] : [st, text.length, col]);
      last = re.lastIndex;
    }
    text += String(tr || '').slice(last);
    return { text: text.replace(/[⟦⟧]/g, ''), runs };
  }
  // 色の範囲どおりに文字を並べる（lines：改行した各行。なければそのまま）
  function paintRuns(b, lines, boxes) {
    let runs = [];
    try { runs = JSON.parse(b.dataset.cr || '[]'); } catch (e) { runs = []; }
    const plain = b.dataset.tr || '';
    const fx = b.dataset.fx || ''; // 項目全体の見た目（b 太字・i 斜体・s 取り消し線・u 下線）
    const colOf = (i) => { for (const r of runs) if (i >= r[0] && i < r[1]) return (r[2] || '') + '|' + (r[3] || ''); return '|'; };
    const styleOf = (key) => {
      const [col, fl0] = String(key || '|').split('|'), fl = fx + (fl0 || '');
      const st = [];
      if (col) st.push('color:' + col);
      if (fl.includes('b')) st.push('font-weight:900');
      if (fl.includes('i')) st.push('font-style:italic');
      const dl = [fl.includes('s') ? 'line-through' : '', fl.includes('u') ? 'underline' : ''].filter(Boolean).join(' ');
      if (dl) st.push('text-decoration:' + dl + ';text-decoration-thickness:.08em');
      return st.join(';');
    };
    b.textContent = '';
    // 中身は1つの入れ物にまとめる（枠は横並びで中身を置く作りなので、色ごとの部品がばらばらに横に並ばないように）
    const box = document.createElement('span');
    box.className = 'ezc-t';
    b.appendChild(box);
    // 行の形を写すとき：各行を原文の行の場所に置き、行の幅いっぱいに字を並べる
    if (boxes) box.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;max-width:none';
    let p = 0;
    (lines || [plain]).forEach((ln, li) => {
      let dst = box;
      if (boxes) {
        const bx = boxes[li], d = document.createElement('div');
        // 字が行の幅の8割以上を埋めるなら両端までそろえる。足りないときは真ん中に寄せる（字の間が空きすぎて読みにくくならないように）
        d.style.cssText = `position:absolute;left:${bx.x * 100}%;top:${bx.y * 100}%;width:${bx.w * 100}%;height:${bx.h * 100}%;display:flex;align-items:center;justify-content:center;line-height:1`;
        d.dataset.n = [...ln].length;
        box.appendChild(d);
        dst = d;
      } else if (li) box.appendChild(document.createElement('br'));
      let cur = '|', buf = '';
      const flush = () => {
        if (!buf) return;
        const css = styleOf(cur);
        if (boxes) { for (const ch of buf) { const sp = document.createElement('span'); if (css) sp.style.cssText = css; sp.textContent = ch; dst.appendChild(sp); } buf = ''; return; } // 1字ずつ均等に並べる
        if (css) { const sp = document.createElement('span'); sp.style.cssText = css; sp.textContent = buf; dst.appendChild(sp); }
        else dst.appendChild(document.createTextNode(buf));
        buf = '';
      };
      for (const ch of ln) {
        // 行の文字が、元の訳のどこにあたるか（改行・前後の空白は組み直しで消えている）
        let q = p; while (q < plain.length && plain[q] !== ch) q++;
        const key = q < plain.length ? colOf(q) : '|';
        if (q < plain.length) p = q + 1;
        if (key !== cur) { flush(); cur = key; }
        buf += ch;
      }
      flush();
    });
  }

  // 改行を組み直した訳（tr）を、色の違う長い部分の前後で区切る（短い強調は区切らない）
  function colorSegments(b, tr) {
    let runs = [];
    try { runs = JSON.parse(b.dataset.cr || '[]'); } catch (e) { runs = []; }
    if (!runs.length) return [tr];
    const plain = b.dataset.tr || '';
    // 元の訳の位置 → 組み直した訳の位置
    const keep = new Array(plain.length).fill(true);
    plain.replace(/\s*\n\s*/g, (m, off) => { for (let i = off; i < off + m.length; i++) keep[i] = false; return m; });
    let a = 0; while (a < plain.length && /\s/.test(plain[a])) keep[a++] = false;
    let z = plain.length - 1; while (z >= 0 && /\s/.test(plain[z])) keep[z--] = false;
    const pos = []; let k = 0;
    for (let i = 0; i <= plain.length; i++) { pos[i] = k; if (i < plain.length && keep[i]) k++; }
    const cuts = new Set();
    for (const [s0, e0, col] of runs) {
      if (!col || [...plain.slice(s0, e0).replace(/\s/g, '')].length < 6) continue;
      const ps = pos[s0], pe = pos[e0];
      if (ps > 0 && ps < tr.length) cuts.add(ps);
      if (pe > 0 && pe < tr.length) cuts.add(pe);
    }
    if (!cuts.size) return [tr];
    const at = [0, ...[...cuts].sort((x, y) => x - y), tr.length];
    const out = [];
    for (let i = 1; i < at.length; i++) { const sg = tr.slice(at[i - 1], at[i]).trim(); if (sg) out.push(sg); }
    return out.length ? out : [tr];
  }

  function phraseUnits(text) {
    let raw;
    if (SEG) raw = [...SEG.segment(text)].map((x) => x.segment);
    else raw = text.match(/[^ぁ-ゟ\s]*[ぁ-ゟ]*\s*|./g) || [text]; // 漢字・カナのかたまり＋後ろのひらがな
    const out = [];
    for (const u of raw) {
      if (!u) continue;
      const prev = out[out.length - 1];
      const attach = prev != null && (CLOSE.test(prev) && out.length === 1 // 先頭の「…」は次とくっつける
        || CLOSE.test(u) || OPEN.test(prev)
        || /^[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮーｰ]/.test(u) // 「参|った」→ 小さい字の前では切らない
        || /[0-9０-９]$/.test(prev) && /^[^\u3041-\u309f\s、。]/.test(u) // 「3」「時間」→「3時間」
        || (HIRA.test(u) && u.length <= 2 && !/[。！？!?]$/.test(prev) && !/[、,\s]$/.test(prev)));
      if (attach) out[out.length - 1] = prev + u;
      else out.push(u);
    }
    return out.map((u) => u.replace(/^\s+|\s+$/g, (m) => (m.includes('\n') ? '' : ''))).filter((u) => u);
  }

  const mcv = document.createElement('canvas').getContext('2d');
  function textW(str, font) { mcv.font = font; return mcv.measureText(str).width / 100; } // 1pxあたりの幅

  // units を n 行に分けて、いちばん長い行が最短になる分け方（文の途中で他の文と同じ行にならないように）
  function bestLines(units, widths, n, sentEnds, sepW) {
    const m = units.length;
    if (n > m) return null;
    const pre = [0];
    for (let i = 0; i < m; i++) pre.push(pre[i] + widths[i]);
    const lineW = (i, j) => pre[j] - pre[i];
    const crossOK = (i, j) => { for (let k = i; k < j - 1; k++) if (sentEnds[k]) return false; return true; };
    const strict = sentEnds.filter(Boolean).length + 1 <= n; // 文の数より行が多いなら、文の境目では必ず改行
    const INF = 1e9;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(INF));
    const back = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(-1));
    dp[0][0] = 0;
    for (let l = 1; l <= n; l++) {
      for (let j = l; j <= m; j++) {
        for (let i = l - 1; i < j; i++) {
          if (dp[l - 1][i] >= INF) continue;
          if (strict && !crossOK(i, j)) continue;
          const v = Math.max(dp[l - 1][i], lineW(i, j));
          if (v < dp[l][j]) { dp[l][j] = v; back[l][j] = i; }
        }
      }
    }
    if (dp[n][m] >= INF) return null;
    const lines = [];
    let j = m;
    for (let l = n; l > 0; l--) { const i = back[l][j]; lines.unshift(units.slice(i, j).join('')); j = i; }
    return { lines, maxW: dp[n][m] };
  }

  // 原文の文字の大きさの目安：枠の面積を原文の字数で割る（1字が約1.3em四方とみなす）。訳がこれより大きくならないように
  function origSize(b) {
    const n = [...(b.dataset.src || '').replace(/\s/g, '')].length;
    const ov = b.parentElement;
    if (!n || !ov) return Infinity;
    const tw = +b.dataset.tw * ov.clientWidth, th = +b.dataset.th * ov.clientHeight;
    const area = tw > 0 && th > 0 ? tw * th : b.clientWidth * b.clientHeight;
    return Math.sqrt(area / n) / 1.2 * 1.1; // 原文の文字の範囲÷字数＝1字ぶん（行間込み）
  }

  // 原文の行の形どおりに並べる：行の数・位置・長さを原文と同じにして、訳を行の長さに合わせて分ける
  function layoutShape(b, tr, minSize) {
    let lb;
    try { lb = JSON.parse(b.dataset.lb || 'null'); } catch (e) { b.dataset.why = '形✕行データ'; return false; }
    if (!Array.isArray(lb) || lb.length < 3) { b.dataset.why = '形✕行が少ない'; return false; }
    const W = b.clientWidth, H = b.clientHeight;
    if (!W || !H) { b.dataset.why = '形✕字が少ない'; return false; }
    const pic = isPicture(b);
    // ほかの項目の行（別に訳された赤い1行など）が混ざっていたら外す：まわりと全く違う色で、訳にもその色の部分がない行
    {
      let rr = []; try { rr = JSON.parse(b.dataset.cr || '[]').filter((r) => r[2]); } catch (e) { rr = []; }
      const hx = (h) => [1, 3, 5].map((i) => parseInt(String(h).substr(i, 2), 16) || 0);
      const dst = (a, c) => { const x = hx(a), y = hx(c); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]); };
      const cnt = {}; lb.forEach((bx) => { if (bx.c) cnt[bx.c] = (cnt[bx.c] || 0) + 1; });
      const main = Object.keys(cnt).sort((a, c) => cnt[c] - cnt[a])[0];
      if (main) {
        // 外すのは、赤など色のはっきりした行だけ（黒・灰色の違いは、字で絵を描いている行でよくあるので外さない）。しかも、はじめか終わりの行だけ
        const vivid = (h) => { const c = hx(h); return Math.max(...c) - Math.min(...c) >= 80; };
        const keep = lb.map((bx) => !bx.c || !vivid(bx.c) || dst(bx.c, main) < 170 || rr.some((r) => dst(bx.c, r[2]) < 170));
        for (let i = 1; i < keep.length - 1; i++) if (!keep[i] && keep.slice(0, i).some(Boolean) && keep.slice(i + 1).some(Boolean)) keep[i] = true;
        if (keep.some((k) => !k) && keep.filter(Boolean).length >= 3) {
          let prof0 = null; try { prof0 = JSON.parse(b.dataset.lp || 'null'); } catch (e) { prof0 = null; }
          if (prof0 && Array.isArray(prof0.lp)) { prof0.lp = prof0.lp.filter((_, i) => keep[i]); b.dataset.lp = JSON.stringify(prof0); }
          lb = lb.filter((_, i) => keep[i]);
          b.dataset.lb = JSON.stringify(lb);
        }
      }
    }
    if ([...tr].length < lb.length) { b.dataset.why = '形✕字が少ない'; return false; }
    // 字で絵を描いている文（原文は字が升目のように並んでいる）：行の左右をそろえて、升目のように並べる
    if (pic) {
      const x0 = Math.min(...lb.map((bx) => bx.x)), x1 = Math.max(...lb.map((bx) => bx.x + bx.w));
      lb = lb.map((bx) => (bx.w >= (x1 - x0) * 0.6 ? Object.assign({}, bx, { x: x0, w: x1 - x0 }) : bx));
    }
    // 色の違う部分（最後だけ赤字など）は、原文と同じく自分の行に置く
    const segs = colorSegments(b, tr);
    let plan = [{ text: tr, boxes: lb }];
    // 原文の行の字の色が分かっていれば、色の違う部分はその色の行に置く
    let runs = []; try { runs = JSON.parse(b.dataset.cr || '[]'); } catch (e) { runs = []; }
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16));
    const near = (a, c) => { const x = hex(a), y = hex(c); return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) < 170; };
    runs = runs.filter((r) => r[2]);
    const lbAll = lb;
    const lineCol = lb.map((bx) => (bx.c && runs.some((r) => near(bx.c, r[2])) ? 'c' : 'b'));
    const segCol = segs.map((sg) => { const i = tr.indexOf(sg); const plainI = (b.dataset.tr || '').indexOf(sg.slice(0, 4)); return runs.some((r) => plainI >= r[0] - 1 && plainI < r[1]) ? 'c' : 'b'; });
    let byColor = null;
    if (segs.length > 1 && lineCol.includes('c') && lineCol.includes('b')) {
      // 行を色ごとのまとまりに分けて、同じ並び・同じ色の部分を当てる
      const groups = [];
      lineCol.forEach((t, i) => { if (groups.length && groups[groups.length - 1].t === t) groups[groups.length - 1].boxes.push(lb[i]); else groups.push({ t, boxes: [lb[i]] }); });
      if (groups.length === segs.length && groups.every((g, i) => g.t === segCol[i])) byColor = segs.map((sg, i) => ({ text: sg, boxes: groups[i].boxes }));
    }
    if (byColor) plan = byColor;
    else if (segs.length > 1 && segs.length <= lb.length) {
      const lens = segs.map((x) => [...x].length), tot = lens.reduce((x, y) => x + y, 0) || 1;
      const alloc = lens.map((l) => Math.max(1, Math.round((l / tot) * lb.length)));
      while (alloc.reduce((x, y) => x + y, 0) > lb.length) { const i = alloc.indexOf(Math.max(...alloc)); alloc[i]--; }
      while (alloc.reduce((x, y) => x + y, 0) < lb.length) { const i = alloc.indexOf(Math.max(...alloc)); alloc[i]++; }
      let k = 0;
      plan = segs.map((x, i) => { const bx = lb.slice(k, k + alloc[i]); k += alloc[i]; return { text: x, boxes: bx }; });
    }
    const lines = [], boxes = [];
    for (const pl of plan) {
      const cs = [...pl.text], tw = pl.boxes.reduce((x, y) => x + y.w, 0) || 1;
      let used = 0, acc = 0;
      pl.boxes.forEach((bx, i) => {
        acc += bx.w;
        let e = i === pl.boxes.length - 1 ? cs.length : Math.max(used, Math.round(pic ? (cs.length * (i + 1)) / pl.boxes.length : (cs.length * acc) / tw));
        while (e < cs.length && e > used && /[、。，．,.!！?？…‥ー」』）)】〉》]/.test(cs[e])) e++; // 句読点で行を始めない
        const ln = cs.slice(used, e).join('');
        used = e;
        if (ln) { lines.push(ln); boxes.push(bx); }
      });
    }
    if (!lines.length) { b.dataset.why = '形✕並べられない'; return false; }
    // どの行も原文の行の幅に収まる大きさ（全部の行で同じ大きさ）
    let size = Infinity;
    lines.forEach((ln, i) => { size = Math.min(size, (boxes[i].w * W) / Math.max(1, [...ln].length), boxes[i].h * H * 0.95); });
    if (!isFinite(size) || size < 5) { b.dataset.why = '形✕字が5px未満'; return false; }
    if (minSize && size * (S.textScale || 100) / 100 < minSize) { b.dataset.why = '形✕小さい ' + Math.round(size) + '/' + Math.round(minSize) + 'px'; return false; } // 形どおりだと小さすぎて読みにくい
    paintRuns(b, lines, boxes);
    // 字が行の幅をほぼ埋める行だけ、両端までそろえる
    { const box = b.querySelector('.ezc-t'); [...(box ? box.children : [])].forEach((div, li) => { const n = +div.dataset.n || 1; if (n > 1 && n * size >= boxes[li].w * W * (pic ? 0.5 : 0.8)) div.style.justifyContent = 'space-between'; }); }
    // 原文の行の同じ場所の色で塗る（灰色の文の中の黒い字で縄を描いている、などの絵をそのまま写す）
    let prof = null;
    try { prof = JSON.parse(b.dataset.lp || 'null'); } catch (e) { prof = null; }
    if (prof && Array.isArray(prof.lp) && prof.pal) {
      const box = b.querySelector('.ezc-t');
      [...(box ? box.children : [])].forEach((div, li) => {
        const bi = lbAll.indexOf(boxes[li]);
        const row = prof.lp[bi];
        if (!row) return;
        const sp = [...div.children], n = sp.length;
        sp.forEach((el, i) => {
          const c = Math.min(row.length - 1, Math.floor(((i + 0.5) / n) * row.length));
          let ch = row[c];
          // 字のない所（字と字の間）は、近くの字の色
          for (let d = 1; ch === '-' && d < row.length; d++) ch = row[c - d] && row[c - d] !== '-' ? row[c - d] : row[c + d] && row[c + d] !== '-' ? row[c + d] : '-';
          if (ch !== '-' && prof.pal[+ch]) el.style.color = prof.pal[+ch];
        });
      });
    }
    b.style.whiteSpace = 'nowrap';
    b.style.fontSize = (size * (S.textScale || 100) / 100).toFixed(2) + 'px';
    b.dataset.why = '形○ ' + lb.length + '行' + (prof && prof.lp ? '・色' : '');
    return true;
  }

  function isPicture(b) {
    try {
      const prof = JSON.parse(b.dataset.lp || 'null');
      if (!prof || !Array.isArray(prof.lp) || prof.lp.length < 3) return false;
      // 半分以上の行で、2色以上がそれぞれ3マス以上ある
      const mixed = prof.lp.filter((row) => { const c = {}; for (const ch of row) if (ch !== '-') c[ch] = (c[ch] || 0) + 1; return Object.values(c).filter((n) => n >= 3).length >= 2; }).length;
      return mixed >= Math.ceil(prof.lp.length / 2);
    } catch (e) { return false; }
  }
  function layoutCJK(b, ow) {
    const tr = (b.dataset.tr || '').replace(/\s*\n\s*/g, '').trim(); // モデルの改行は捨てて、こっちで組み直す
    const vertical = b.classList.contains('ezc-v');
    const cs = getComputedStyle(b);
    const font = `${cs.fontWeight} 100px ${cs.fontFamily}`;
    const units = phraseUnits(tr);
    if (!units.length) { if (b.dataset.lb) layoutShape(b, tr, 0); return; }
    const widths = units.map((u) => (vertical ? [...u].length : textW(u, font)));
    const sentEnds = units.map((u) => SENT_END.test(u));
    const W = b.clientWidth, H = b.clientHeight;
    const lh = vertical ? 1.3 : 1.22;
    // 縦書きは「行の長さ」が高さ方向、「行を重ねる」のが幅方向
    const along = vertical ? H : W, across = vertical ? W : H;
    let best = null;
    for (let n = 1; n <= Math.min(8, units.length); n++) {
      const r = bestLines(units, widths, n, sentEnds);
      if (!r) continue;
      // 余白（左右 .35em×2、上下 .25em×2）込みで収まる最大の文字サイズ
      const padAlong = vertical ? 0.5 : 0.7, padAcross = vertical ? 0.7 : 0.5;
      const size = Math.min(along / (r.maxW + padAlong), across / (n * lh + padAcross));
      // 同じくらいの大きさなら、行の長さがそろっている方・行が少ない方を選ぶ
      if (!best || size > best.size * 1.04) best = { size, lines: r.lines };
    }
    // 色の違う長い部分（最後の行だけ赤字など）は、原文と同じように自分の行から始める
    const segs = colorSegments(b, tr);
    if (segs.length > 1) {
      const padAlong = vertical ? 0.5 : 0.7, padAcross = vertical ? 0.7 : 0.5;
      const parts = segs.map((sg) => { const u = phraseUnits(sg); return { u, w: u.map((x) => (vertical ? [...x].length : textW(x, font))), e: u.map((x) => SENT_END.test(x)) }; });
      const tryAt = (sz) => {
        const lim = along / sz - padAlong;
        const lines = [];
        for (const pt of parts) {
          let got = null;
          for (let n = 1; n <= pt.u.length; n++) { const r = bestLines(pt.u, pt.w, n, pt.e); if (r && r.maxW <= lim) { got = r.lines; break; } }
          if (!got) return null;
          lines.push(...got);
        }
        return lines.length * lh + padAcross <= across / sz ? lines : null;
      };
      let lo = 4, hi = Math.max(8, Math.min(along, across)), seg = null;
      for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2, r = tryAt(mid); if (r) { lo = mid; seg = r; } else hi = mid; }
      if (seg) best = { size: lo, lines: seg };
    }
    if (!best) { if (b.dataset.lb) layoutShape(b, tr, 0); return; }
    const fill = b.dataset.free ? 0.92 : 0.86; // 吹き出しの中は少し余白を残す
    // 絵の上に大きく書かれた文字（枠なし）は、原文と同じくらい大きく出す。吹き出しの中は控えめに
    const cap = ow * (b.dataset.free ? 0.14 : 0.075);
    const size = Math.max(6, Math.min(best.size * fill, cap, origSize(b)) * (S.textScale || 100) / 100);
    // 原文の行の形どおりに並べられるなら、そうする。ただし字がふつうの並べ方の7割より小さくなるときは読みやすさを優先
    // 行の中で色が混ざっている（灰色の文の中の黒い字で縄を描く、など）ときは、絵が大事なので少し小さくなっても形を優先する
    if (!b.dataset.lb && b.dataset.kind !== 'speech') b.dataset.why = '形✕行の位置なし';
    if (b.dataset.lb && layoutShape(b, tr, size * (isPicture(b) ? 0.5 : 0.7))) return;
    paintRuns(b, best.lines);
    b.style.whiteSpace = 'nowrap';
    b.style.fontSize = size.toFixed(2) + 'px';
  }

  // 吹き出しに収まる最大の文字サイズを探す
  function fitAll(ov) {
    const ow = ov.clientWidth, oh = ov.clientHeight;
    if (!ow || !oh) return;
    ov.dataset.fw = ow; ov.dataset.fh = oh;
    const cjk = /^(ja|zh)/.test(langTag());
    ov.querySelectorAll('.ezc-b').forEach((b) => {
      if (cjk) { try { layoutCJK(b, ow); return; } catch (e) { paintRuns(b, null); b.style.whiteSpace = ''; } }
      // 中央寄せのままだと上（縦書きは左）にはみ出した分が測れず、大きすぎても「収まった」と判定してしまう。
      // 測る間だけ端寄せにする
      b.style.overflow = 'hidden';
      b.style.alignItems = 'flex-start';
      b.style.justifyContent = 'flex-start';
      const W = b.clientWidth, H = b.clientHeight;
      let lo = 6, hi = Math.max(8, Math.min(Math.min(W, H) * 0.9, ow * 0.085));
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        b.style.fontSize = mid + 'px';
        if (b.scrollWidth <= W + 1 && b.scrollHeight <= H + 1) lo = mid; else hi = mid;
      }
      b.style.fontSize = Math.max(6, Math.min(lo * 0.82, origSize(b)) * (S.textScale || 100) / 100).toFixed(2) + 'px'; // 吹き出しのふちまで詰めない
      b.style.alignItems = '';
      b.style.justifyContent = '';
      b.style.overflow = 'visible';
    });
    ov.dataset.fitted = '1';
  }

  // フォントの読み込みが終わったら測り直す（読み込み前の代わりのフォントで測ると小さくなる）
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => overlays.forEach((ov) => { ov.dataset.fitted = '0'; fitAll(ov); }));

  const ro = new ResizeObserver((ents) => {
    for (const e of ents) { const ov = overlays.get(e.target); if (ov) placeOverlay(e.target, ov); }
  });
  let rafPending = false;
  function replaceVisible() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      const vh = innerHeight;
      overlays.forEach((ov, img) => {
        if (!img.isConnected) { ov.remove(); overlays.delete(img); return; }
        const r = rectOf(img);
        const near = r.bottom > -vh && r.top < vh * 2 && r.width > 0;
        if (near) placeOverlay(img, ov);
        else ov.style.display = 'none';
      });
    });
  }
  addEventListener('scroll', replaceVisible, { passive: true, capture: true });
  addEventListener('resize', replaceVisible);
  // 上の画像の読み込みなどでページの位置がずれたときにも追いかける
  setInterval(() => { if (!document.hidden) replaceVisible(); }, 1200); // 軽くするため間隔をあける・裏の画面では動かさない

  /* ---------------- 翻訳キュー ---------------- */
  const queue = [];
  const queued = new WeakSet();
  const failedAt = new WeakMap();
  let running = 0;
  const MAX_PAR = 2;

  function eligible(img) {
    if (!img.isConnected || img.closest('.ezc-ov')) return false;
    if (!img.complete || !img.naturalWidth) return false;
    if (illustMode()) {
      // 小説モードの挿絵：本文の幅いっぱいくらいの大きな絵（表紙の小さな絵・広告のリンク画像は訳さない）
      if (img.closest('a')) return false;
      const r = img.getBoundingClientRect();
      const big = img.naturalWidth >= S.minSize && img.naturalHeight >= S.minSize && r.width >= Math.min(300, innerWidth * 0.6) && r.height >= 100;
      // 文字を画像にした1行（「足音を立てるな」のような横長で背の低い画像。カカオページなど）。四角いアイコンは入れない
      const line = img.naturalWidth >= 120 && img.naturalHeight >= 16 && r.width >= Math.min(140, innerWidth * 0.3) && r.height >= 16 && r.width / r.height >= 2.5;
      return big || line;
    }
    if (img.naturalWidth < S.minSize || img.naturalHeight < S.minSize) return false;
    const r = img.getBoundingClientRect();
    if (r.width < 150 || r.height < 100) return false;
    return true;
  }

  function enqueue(img, force) {
    const src = img.currentSrc || img.src;
    if (!src || queued.has(img)) return;
    // 漫画のページ（大きな画像が画面の半分以上）と判断できるまでは送らない：小説の挿絵・表紙で料金がかからないように
    if (!force && doneSrc.get(img) === src) return;
    if (!force && Date.now() - (failedAt.get(img) || 0) < 10 * 60000) return;
    if (!force && !pageActive() && waiting.has(img) && waitSrc.get(img) === src) return; // ボタン待ち：調べ直さない
    queued.add(img);
    if (force) forced.add(img); else forced.delete(img);
    queue.push(img);
    updateButton();
    pump();
  }

  // ---------- 境目の重複をなくして表示 ----------
  // 上下にくっついた画像どうしで同じ文字を持っていたら、より完全な方（原文が長い・枠が大きい）だけを表示する
  const allItems = new WeakMap(); // 画像 → 保存されている全部の項目
  function toMine(img, nImg, side, q) {
    const H = img.naturalHeight, f = img.naturalWidth / nImg.naturalWidth, nH = nImg.naturalHeight * f;
    const y = side === 'prev' ? (q.y * nH - nH) / H : (H + q.y * nH) / H;
    return { x: q.x, w: q.w, y, h: q.h * nH / H };
  }
  const score = (q, hpx) => (q.src || '').replace(/\s/g, '').length * 1000 + q.w * q.h * hpx;
  // 原文が同じ文か（片方がもう片方に含まれる・半分以上の2文字の並びが同じ）。原文がないときは同じとみなす（前と同じ動き）
  function sameText(a, b) {
    const n = (t) => String(t || '').replace(/[\s.,!?！？。、…~～\-—"'“”‘’]/g, '');
    const x = n(a), y = n(b);
    if (!x || !y) return true;
    if (x.includes(y) || y.includes(x)) return true;
    const bg = (t) => { const s2 = new Set(); for (let i = 0; i < t.length - 1; i++) s2.add(t.slice(i, i + 2)); return s2; };
    const A = bg(x), B = bg(y); let k = 0; for (const g of A) if (B.has(g)) k++;
    return k >= Math.min(A.size, B.size) * 0.5;
  }
  function overlapFrac(a, b) {
    const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return ix * iy / Math.max(1e-9, Math.min(a.w * a.h, b.w * b.h));
  }
  function showItems(img, items, noPropagate) {
    allItems.set(img, items);
    let mine = items.slice();
    const nb = neighbors(img);
    for (const side of ['prev', 'next']) {
      const nImg = nb[side];
      const theirsAll = nImg && allItems.get(nImg);
      if (!theirsAll) continue;
      let theirs = (lastItems.get(nImg) || theirsAll).slice();
      let changedTheirs = false;
      mine = mine.filter((it) => {
        for (const q of theirs) {
          const qm = toMine(img, nImg, side, q);
          if (overlapFrac(it, qm) < 0.3) continue;
          if (!sameText(it.src, q.src)) continue; // 場所が重なっていても、別の文（大きな文の中の赤い1行など）は両方残す
          // 同じ文字：完全な方を残す
          if (score(it, img.naturalHeight) >= score(qm, img.naturalHeight)) {
            theirs = theirs.filter((x) => x !== q); changedTheirs = true;
          } else return false;
        }
        return true;
      });
      if (changedTheirs && !noPropagate) { lastItems.set(nImg, theirs); render(nImg, theirs); }
    }
    lastItems.set(img, mine);
    render(img, mine);
    // 小説モードの挿絵：コピー・保存に入れられるように、小説側の記録に渡す
    if (illustMode()) {
      try {
        const blk = illustBlock(img), sig = blk ? (img.currentSrc || img.src) + '|' + blk.text : '';
        if (blk && illustSig.get(img) !== sig) { illustSig.set(img, sig); onIllustShown(img, blk, imgDh.get(img) || ''); } // 同じ挿絵の描き直しでは記録し直さない（重いため）
      } catch (e) { /* 記録なし */ }
    }
  }
  // 挿絵の訳を、読む順（上から・左から）の文字と、色付きのHTMLにする
  function illustBlock(img) {
    const items = (lastItems.get(img) || allItems.get(img) || []).filter((it) => it && it.tr && it.kind !== 'sfx').slice().sort((a, b) => a.y - b.y || a.x - b.x);
    if (!items.length) return null;
    const esc = (t) => String(t).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
    const html = items.map((it) => {
      const t = it.tr, runs = it.cr || [];
      let h = '', i = 0;
      for (const [s0, e0, col, fl = ''] of runs) {
        if (s0 > i) h += esc(t.slice(i, s0));
        const st = [col ? 'color:' + col : '', fl.includes('b') ? 'font-weight:900' : '', fl.includes('i') ? 'font-style:italic' : '',
          /[su]/.test(fl) ? 'text-decoration:' + [fl.includes('s') ? 'line-through' : '', fl.includes('u') ? 'underline' : ''].filter(Boolean).join(' ') : ''].filter(Boolean).join(';');
        h += `<span style="${st}">${esc(t.slice(s0, e0))}</span>`; i = e0;
      }
      h += esc(t.slice(i));
      // 原文の文字色。白っぽい字（暗い絵の上の字）は白い紙の上では読めないので色なしにする
      let fg = /^#[0-9a-f]{6}$/i.test(it.fgHex || '') ? it.fgHex : '';
      if (fg) { const n = parseInt(fg.slice(1), 16); if (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255) > 190) fg = ''; }
      const ist = [it.bd ? 'font-weight:900' : '', it.itl ? 'font-style:italic' : '', it.stk || it.ul ? 'text-decoration:' + [it.stk ? 'line-through' : '', it.ul ? 'underline' : ''].filter(Boolean).join(' ') : ''].filter(Boolean).map((x) => ';' + x).join('');
      return `<p style="margin:0 0 .4em;text-align:center${fg ? ';color:' + fg : ''}${ist}">${h.replace(/\n/g, '<br>')}</p>`;
    }).join('');
    return { text: items.map((it) => it.tr).join('\n'), html };
  }

  const forced = new WeakSet();
  // 「この話を全部訳し直す」：この画面を開いている間、まだ訳し直していない画像は保存を無視して訳す
  let pageForce = false;
  const forceDone = new WeakSet();
  const lastItems = new WeakMap(); // 画像 → 表示中の訳（境目の重複チェック用）
  // ---------- 保存から探す ----------
  const scanning = new WeakSet(); // いま翻訳中のまとまりに入っている画像
  async function resolve(img) {
    const src = img.currentSrc || img.src;
    const d = await getDrawable(img);
    let ik = null;
    try { ik = imageKey(d); } catch (e) { /* 指紋が取れない画像はURLで */ }
    // 画像のURL（?以降は除く）。NAVERのように画像のURLが毎回同じサイトでは、これがいちばん確実
    let uk = null;
    if (!/^(blob|data):/.test(src)) { try { const u = new URL(src, location.href); uk = 'u:' + u.host + u.pathname; } catch (e) {} }
    const key = (ik || uk) && wkh() + '|' + (ik || uk); // 作品ごとに分けて保存
    try { d.dh = dHash(d); } catch (e) { d.dh = null; }
    try { d.rh = rHash(d); } catch (e) { d.rh = null; }
    try { d.th = thumbOf(d); } catch (e) { d.th = null; }
    const r = { img, src, d, key, ik, uk, hit: null, hitKey: null, how: '', why: [] };
    if (forced.has(img)) { r.why.push('訳し直し'); return r; }
    // 保存先の候補を順に試す。指紋が完全に一致したもの以外は「本当に同じ画像か」を確かめる
    const cands = [['指紋', key, 'exact'], ...hIndexKeys(d).map((k) => ['見た目', k, 'strict']),
      ['URL', aliasKey(uk, d.dh), 'loose'], ['別名', aliasKey(ik, d.dh), 'loose'], ['旧', ik, 'loose'], ['位置', pageKeyAt(img, d), 'loose']];
    for (const [name, k, mode] of cands) {
      if (!k) continue;
      const v = cacheGet(k);
      if (!v) continue;
      let ok = mode === 'exact';
      if (!ok && name === 'URL') {
        // URLが同じ画像（NAVERなど）：見えない透かしで画素が少し変わっても、ざっくり同じなら同じ画像
        const tc = thumbClose(thumbGet(k), d.th);
        if (tc === true || (tc === null && itemsMatch(v, d) !== false)) ok = true;
      }
      if (!ok) {
        const im = itemsMatch(v, d); // 文字の部分を細かく比べる（いちばん確か）
        const tm = thumbMatch(thumbGet(k), d.th); // 画像全体をざっくり比べる
        // クラウドから戻した記録（この端末に縮小画像がない）を「同じ話・同じ位置・同じ大きさ」で見つけたとき：
        // 別のブラウザでは細かい比べ方が少しずれるので、指紋がかなり違うときだけ別の画像とみなす
        if (name === '位置' && tm === null && posDist <= 14 && !(im === false && posDist > 8)) { r.hit = null; ok = true; }
        else if (im === false || tm === false) { r.why.push(name + '✕'); continue; }
        else if (name === '位置' && posDist > 6 && im !== true && tm !== true) { r.why.push(name + '?'); continue; } // この端末の記録なら前と同じ厳しさ
        ok = ok || im === true || tm === true || (tm === null && mode === 'loose');
        if (!ok) { r.why.push(name + '?'); continue; }
      }
      // 0件の保存は、v2.4より前だと「返事を止められた」失敗の可能性がある。確かめた印がなければ訳し直す
      if (Array.isArray(v) && !v.length && !store.get('ezc_e:' + k, null)) { r.why.push(name + '(0件)'); continue; }
      // 前の方式（1枚ずつ）で訳した訳のうち、画像の上下の端に接しているものは、境目で切れて半分しか訳せていない。
      // 隣に画像がつながっているなら、つないで読む方式で訳し直す（その画像だけ1回）
      const nb = neighbors(img);
      const cut = Array.isArray(v) && v.some((it) => !(it.v >= 8) && ((nb.prev && it.y < 0.08) || (nb.next && it.y + it.h > 0.92)));
      if (cut) { r.why.push('境目で切れた古い訳'); break; }
      r.hit = v; r.hitKey = k; r.how = name;
      break;
    }
    if (!r.hit && !r.why.length) r.why.push('保存なし');
    return r;
  }
  const closeD = (d) => { try { if (d && !d.keep && d.src && d.src.close) d.src.close(); } catch (e) { /* 閉じられなくてもよい */ } };
  // この画面で「保存から出した枚数／新しく翻訳した枚数（理由）」をまとめて知らせる
  const tally = { hit: 0, fresh: 0, why: {} };
  let tallyTimer = 0, tallyShown = '';
  function tallyUpdate() {
    clearTimeout(tallyTimer);
    tallyTimer = setTimeout(() => {
      if (queue.length || running || scanWait.length || scanBusy) return tallyUpdate();
      const why = Object.entries(tally.why).map(([k, n]) => `${k}${n}`).join('・');
      const msg = `保存から${tally.hit}枚表示／新しく${tally.fresh}枚翻訳` + (why ? `（${why}）` : '');
      if (msg !== tallyShown && (tally.hit || tally.fresh)) { tallyShown = msg; toast(msg); }
    }, 1500);
  }
  const imgDh = new WeakMap(); // 画像 → 見た目の指紋（挿絵の訳を保存用に見分ける）
  const illustSig = new WeakMap(); // 画像 → 最後に記録した挿絵の訳
  function finishHit(r) {
    tally.hit++; tallyUpdate();
    const { img, d, key, ik, uk, hit, hitKey, src } = r;
    if (d && d.dh) imgDh.set(img, d.dh);
    img.dataset.ezcHow = '保存(' + r.how + ')';
    hIndexPut(d, key);
    thumbPut(key, d);
    if (key && hitKey !== key && store.get('ezc_e:' + hitKey, null)) store.set('ezc_e:' + key, 1);
    const enriched = enrichItems(hit, d);
    if (key && (enriched || !cacheGet(key))) cachePut(key, forSave(hit));
    setAlias(uk, key, d.dh); setAlias(ik, key, d.dh);
    pageRemember(img, d, key);
    addLines(hit);
    doneSrc.set(img, src);
    setBadge(img, null);
    showItems(img, hit);
    closeD(d);
    spillCover(img, hit);
  }
  // 画像の境目をまたぐ大きな文字：保存から出したときは、その画像の画素だけでは消し板が作れず、
  // となりの画像に原文が残ってしまう。となりの画像もつないで、はみ出した部分まで消し直す（API代なし）
  async function spillCover(img, items) {
    const out = (items || []).filter((it) => it && (it.y < -0.01 || it.y + it.h > 1.01) && isFree(it));
    if (!out.length) return;
    const nb = neighbors(img);
    const needP = out.some((it) => it.y < -0.01) && nb.prev, needN = out.some((it) => it.y + it.h > 1.01) && nb.next;
    if (!needP && !needN) return;
    let dA = null, dP = null, dN = null;
    try {
      dA = await getDrawable(img);
      if (needP) { try { dP = await getDrawable(nb.prev); } catch (e) { dP = null; } }
      if (needN) { try { dN = await getDrawable(nb.next); } catch (e) { dN = null; } }
      if (!dP && !dN) return;
      const W = dA.w, parts = [];
      let vy = 0;
      if (dP) { const vh = dP.h * (W / dP.w); parts.push({ d: dP, sy: 0, vy: 0, vh }); vy = vh; }
      const offY = vy;
      parts.push({ d: dA, sy: 0, vy, vh: dA.h }); vy += dA.h;
      if (dN) { const vh = dN.h * (W / dN.w); parts.push({ d: dN, sy: 0, vy, vh }); vy += vh; }
      const st = { W, H: vy, parts };
      for (const it of out) {
        try { delete it.cimg; delete it.crect; buildCover(it, st, W, dA.h, offY); } catch (e) { /* 作れなければそのまま */ }
      }
      const cur = lastItems.get(img);
      if (cur && img.isConnected) render(img, cur);
    } catch (e) { /* 読めない画像はそのまま */ } finally { [dA, dP, dN].forEach((d) => d && closeD(d)); }
  }
  function finishNew(r, items) {
    tally.fresh++;
    const w0 = (r.why[r.why.length - 1] || '保存なし').replace(/[✕?]$/, '');
    tally.why[w0] = (tally.why[w0] || 0) + 1;
    tallyUpdate();
    const { img, d, key, ik, uk, src } = r;
    if (d && d.dh) imgDh.set(img, d.dh);
    doneSrc.set(img, src);
    if (key) store.saved++; else store.noKey++; // 指紋が取れない画像は保存できない（診断で分かるように数える）
    cachePut(key, forSave(items));
    if (key) { if (!items.length) store.set('ezc_e:' + key, 1); else del('ezc_e:' + key); } // 本当に文字がなかった印
    hIndexPut(d, key);
    thumbPut(key, d);
    img.dataset.ezcHow = '新規翻訳（' + r.why.join('・') + '）' + (key ? '' : '・保存できない画像');
    setAlias(uk, key, d.dh); setAlias(ik, key, d.dh);
    pageRemember(img, d, key);
    addLines(items);
    setBadge(img, null);
    if (forced.has(img)) { forceDone.add(img); forced.delete(img); }
    showItems(img, items);
  }

  // ---------- 前後の画像をつないで、まとめて読む ----------
  // 1枚ずつだと、画像の境目にかかった吹き出しが切れて読めない。
  // 上下にくっついた「まだ訳していない画像」をつないだ1枚（ストリップ）にして、上から順に読む。
  // 区切りの下の端で切れた文字があれば、次はその文字の上から読み直すので、どの文字も必ずどこかで丸ごと読める
  const needsScan = (p) => p && !scanning.has(p) && eligible(p) && (forced.has(p) || doneSrc.get(p) !== (p.currentSrc || p.src));
  async function scanRun(first) {
    const runs = [first];
    const rs = new Map([[first, null]]);
    // 上へ2枚・下へ6枚まで、まだ訳していない画像をつなぐ（保存があればそれを使って、そこで止める）
    for (const dir of ['prev', 'next']) {
      let cur = first;
      for (let n = 0; n < (dir === 'prev' ? 2 : 6); n++) {
        const p = neighbors(cur)[dir];
        if (!needsScan(p)) break;
        scanning.add(p);
        let r;
        try { r = await resolve(p); } catch (e) { scanning.delete(p); break; }
        if (r.hit) { scanning.delete(p); finishHit(r); break; }
        rs.set(p, r);
        if (dir === 'prev') runs.unshift(p); else runs.push(p);
        cur = p;
      }
    }
    return { runs, rs };
  }

  async function translateRun(runs, rs) {
    const W = rs.get(runs[0]).d.w;
    const tryD = async (o) => { try { return await getDrawable(o); } catch (e) { return null; } };
    const parts = [], spans = new Map();
    let vy = 0;
    const band = Math.round(W * 0.5);
    const ctxPrev = neighbors(runs[0]).prev, ctxNext = neighbors(runs[runs.length - 1]).next;
    // 前後の（もう訳してある）画像も丸ごとつなぐ。ふだん読むのは境目のまわりだけだが、
    // 何枚にもまたがる大きな文字は、そこまでさかのぼって（先まで）読み直せるように
    const pd = ctxPrev && await tryD(ctxPrev);
    if (pd) { const vh = pd.h * (W / pd.w); parts.push({ d: pd, sy: 0, vy: 0, vh }); vy = vh; }
    for (const img of runs) {
      const d = rs.get(img).d, vh = d.h * (W / d.w);
      parts.push({ d, sy: 0, vy, vh });
      spans.set(img, { vy, vh });
      vy += vh;
    }
    const nd = ctxNext && await tryD(ctxNext);
    if (nd) { const vh = nd.h * (W / nd.w); parts.push({ d: nd, sy: 0, vy, vh }); vy += vh; }
    const st = { W, H: vy, parts };
    const CH = Math.round(W * 2), EDGE = W * 0.015;
    const kept = [];
    const finished = new Set();
    const onWait = () => runs.forEach((img) => { if (!finished.has(img)) setBadge(img, '回数制限のため待機中…'); });
    const iouV = (p, q) => {
      const ix = Math.max(0, Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0)), iy = Math.max(0, Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0)) / W;
      const A = (p.x1 - p.x0) * (p.y1 - p.y0) / W, B = (q.x1 - q.x0) * (q.y1 - q.y0) / W;
      return ix * iy / Math.max(1e-9, Math.min(A, B));
    };
    // その文字をどの画像が受け持つか：中心がある画像。中心が前後の（もう訳してある）画像にあっても、
    // 今回の画像にかかっていれば今回の画像が受け持つ（前後の画像の古い訳が半分だけのことがあるため。表示は完全な方だけ残る）
    const owner = (r) => {
      const cy = (r.y0 + r.y1) / 2;
      for (const img of runs) { const sp = spans.get(img); if (cy >= sp.vy && cy < sp.vy + sp.vh) return img; }
      let best = null, bo = 0;
      for (const img of runs) {
        const sp = spans.get(img), ov = Math.min(r.y1, sp.vy + sp.vh) - Math.max(r.y0, sp.vy);
        if (ov > bo) { bo = ov; best = img; }
      }
      return best;
    };
    // 読み終わった（それより上の文字が確定した）画像から順に表示する
    const flush = (upTo) => {
      for (const img of runs) {
        if (finished.has(img)) continue;
        const sp = spans.get(img);
        if (sp.vy + sp.vh > upTo) break;
        const items = [];
        for (const r of kept) {
          if (owner(r) !== img) continue;
          const it = makeItem(r, st, sp, rs.get(img).d);
          if (it) items.push(it);
        }
        finished.add(img);
        finishNew(rs.get(img), items);
      }
    };
    try {
      // ① ストリップを、重なりを持たせた区切りに分けて、同時に何本か送る（速さのため）
      const P = Math.max(1, Math.min(6, +S.parallel || 3));
      const STEP = CH - Math.round(W * 0.5); // 隣の区切りと幅の半分だけ重ねる
      const runTop = spans.get(runs[0]).vy, runBot = spans.get(runs[runs.length - 1]).vy + spans.get(runs[runs.length - 1]).vh;
      const startY = Math.max(0, Math.round(runTop - band)), endY = Math.min(st.H, Math.round(runBot + band));
      const plan = [];
      for (let y = startY; ; y += STEP) {
        const h = Math.min(CH, endY - y);
        plan.push({ y, h, last: y + h >= st.H - 1 }); // last：これより下に絵がない（下の端で切れることがない）
        if (y + h >= endY - 1) break;
      }
      const runForced = runs.some((p) => forced.has(p)), runPid = pid();
      const readChunk = async (c) => {
        // 途中で止めたら、残りの区切りは一時停止。再開したら続きから送る（読み終わった区切りはそのまま使う）
        if (!pageActive() && !(runForced && !forceHold)) await waitResume(runPid);
        return mergeRaw(normalizeRaw(await callGemini([await chunkToB64(st, c)], onWait), c), W);
      };
      const defs = plan.map(() => { let res, rej; const p = new Promise((a, b) => { res = a; rej = b; }); p.catch(() => {}); return { p, res, rej }; });
      let next = 0, active = 0, stop = false;
      const launch = () => {
        while (!stop && active < P && next < plan.length) {
          const i = next++;
          active++;
          readChunk(plan[i]).then(defs[i].res, defs[i].rej).finally(() => { active--; launch(); });
        }
      };
      launch();
      // 重なった2つの読み取りの文が違う（大きな文字が区切りで分かれ、それぞれ一部だけ読めた）ときは、
      // 長い方だけ残すと残りが消えてしまうので、2つを合わせた範囲を丸ごと読み直す
      const conflicts = [];
      const norm = (t) => String(t || '').replace(/[\s\-—―~～…\.!?！？、。,]/g, '');
      const addKept = (r) => {
        const di = kept.findIndex((k) => iouV(k, r) > 0.35);
        if (di >= 0) {
          const k = kept[di], a = norm(k.src), b = norm(r.src);
          if (a && b && !a.includes(b) && !b.includes(a)) {
            conflicts.push({ x0: Math.min(k.x0, r.x0), x1: Math.max(k.x1, r.x1), y0: Math.min(k.y0, r.y0), y1: Math.max(k.y1, r.y1) });
          }
          if (b.length > a.length) kept[di] = r; // 重なり部分の二重読み
        } else kept.push(r);
      };
      const fixedConflicts = new Set();
      const fixConflicts = async () => {
        for (let t = 0; t < 3 && conflicts.length; t++) {
          for (const u of conflicts.splice(0)) {
            const sig = [u.x0, u.x1, u.y0, u.y1].map((v) => Math.round(v / 8)).join(':');
            // 合わせた範囲をほぼ丸ごと含む読み取りがもうあれば読み直さない（半分だけのものは数えない）
            const whole = kept.some((k) => k.y0 <= u.y0 + EDGE && k.y1 >= u.y1 - EDGE && covers(k, u));
            if (fixedConflicts.has(sig) || whole) continue;
            fixedConflicts.add(sig);
            await repair(u);
          }
        }
      };
      // 切れていた文字(f)を、丸ごと読めた文字(k)が含んでいるか
      const covers = (k, f) => {
        const ix = Math.max(0, Math.min(k.x1, f.x1) - Math.max(k.x0, f.x0)) / Math.max(1e-6, f.x1 - f.x0);
        const iy = Math.max(0, Math.min(k.y1, f.y1) - Math.max(k.y0, f.y0)) / Math.max(1e-6, f.y1 - f.y0);
        return ix > 0.6 && iy > 0.6;
      };
      // ② どの区切りでも切れてしまった文字だけ、その文字のまわりを広めに読み直す（まれ）。
      //    読み直しでも上や下で切れていたら、その方向へ広げてもう一度（前後の画像までさかのぼれる。最大で幅の4倍）
      const repair = async (f) => {
        let top = f.y0, bot = f.y1;
        const tried = new Set();
        for (let t = 0; t < 4; t++) {
          const extra = Math.max(W * 0.3, (bot - top) * 0.2);
          let y0 = Math.max(0, Math.round(top - extra)), y1 = Math.min(st.H, Math.round(bot + extra));
          if (y1 - y0 < CH) { const grow = CH - (y1 - y0); y0 = Math.max(0, Math.round(y0 - grow / 2)); y1 = Math.min(st.H, y0 + CH); y0 = Math.max(0, y1 - CH); }
          if (y1 - y0 > W * 4) { const mid = (top + bot) / 2; y0 = Math.max(0, Math.round(mid - W * 2)); y1 = Math.min(st.H, y0 + Math.round(W * 4)); }
          const sig = y0 + ':' + y1;
          if (tried.has(sig)) return;
          tried.add(sig);
          const raw = await readChunk({ y: y0, h: y1 - y0 });
          let ok = false, upMore = false, downMore = false;
          for (const r of raw) {
            const cT = y0 > 0 && r.y0 <= y0 + EDGE, cB = y1 < st.H - 1 && r.y1 >= y1 - EDGE;
            if (!cT && !cB) { addKept(r); if (covers(r, f)) ok = true; continue; }
            // 切れたままの文字がこの文字と重なっていたら、切れている方向へ広げる
            const ov = Math.min(r.y1, f.y1) - Math.max(r.y0, f.y0) > 0 && Math.min(r.x1, f.x1) - Math.max(r.x0, f.x0) > 0;
            if (ov) { if (cT) upMore = true; if (cB) downMore = true; }
          }
          if (ok) return;
          if (!upMore && !downMore) return;
          if (upMore) top = Math.max(0, y0 - W);
          if (downMore) bot = Math.min(st.H, y1 + W);
        }
      };
      // ③ 上の区切りから順に結果を受け取って、確定したところから表示する
      let pendingCuts = [];
      const upCuts = [];
      try {
        for (let i = 0; i < plan.length; i++) {
          const c = plan[i];
          const raw = await defs[i].p;
          const cutsHere = [];
          for (const r of raw) {
            const cutB = !c.last && r.y1 >= c.y + c.h - EDGE; // 下の端で切れている → 次の区切りで丸ごと読めるはず
            const cutT = c.y > 0 && r.y0 <= c.y + EDGE;        // 上の端で切れている → 前の区切りで読めている（読めていなければ下で直す）
            if (cutT && i === 0) { upCuts.push(r); continue; } // 最初の区切りの上で切れた：前の画像から始まる文字
            if (cutB) { cutsHere.push(r); continue; }
            if (cutT) continue;
            addKept(r);
          }
          for (const f of upCuts.splice(0)) if (!kept.some((k) => covers(k, f))) await repair(f);
          for (const f of pendingCuts) if (!kept.some((k) => covers(k, f))) { await repair(f); if (!kept.some((k) => covers(k, f))) addKept(f); } // 読み直せなくても、切れた分は捨てずに出す
          await fixConflicts();
          pendingCuts = cutsHere;
          const frontier = Math.min(i + 1 < plan.length ? plan[i + 1].y : Infinity, ...cutsHere.map((f) => f.y0)); // 切れた文字の上までは確定
          flush(frontier);
        }
        for (const f of pendingCuts) if (!kept.some((k) => covers(k, f))) { await repair(f); if (!kept.some((k) => covers(k, f))) addKept(f); }
        await fixConflicts();
      } finally { stop = true; }
      flush(Infinity);
    } finally {
      for (const p of parts) closeD(p.d);
    }
  }

  // 保存から探すのは並行でやる。翻訳（つないで読む）は1か所ずつ順番に：
  // 2か所で同時にやると、その間の境目で長い文字が分断されてしまうため
  const scanWait = [];
  let scanBusy = false;
  function requestScan(img, r) {
    if (!scanWait.some((x) => x.img === img)) scanWait.push({ img, r });
    setBadge(img, '翻訳待ち…');
    updateButton();
    runScanLoop();
  }
  async function runScanLoop() {
    if (scanBusy) return;
    scanBusy = true;
    updateButton();
    try {
      while (scanWait.length) {
        let { img, r } = scanWait.shift();
        const src = img.currentSrc || img.src;
        // 止めたら順番待ちも一時停止。再開したらそのまま送る。別の話に移ったら待つのをやめる
        if (!pageActive() && !forceRun(img)) {
          try { await waitResume(pid()); } catch (e) { waiting.add(img); setBadge(img, null); continue; }
        }
        if (!img.isConnected || (doneSrc.get(img) === src && !forced.has(img))) continue; // 前のまとまりで訳し済み
        let runs = [img];
        try {
          scanning.add(img);
          if (!r || r.src !== src) { r = await resolve(img); if (r.hit) { finishHit(r); continue; } }
          const sr = await scanRun(img);
          sr.rs.set(img, r);
          runs = sr.runs;
          for (const p of runs) { const i = scanWait.findIndex((x) => x.img === p); if (i >= 0) scanWait.splice(i, 1); }
          runs.forEach((p) => setBadge(p, '翻訳中…'));
          updateButton();
          await translateRun(runs, sr.rs);
        } catch (e) {
          if (e && e.message === '止めました') { // 止めただけ：失敗扱いにせず、次にボタンを押したら続きから
            for (const p of runs) { if (doneSrc.get(p) !== (p.currentSrc || p.src)) { waiting.add(p); setBadge(p, null); } }
            continue;
          }
          for (const p of runs) {
            if (doneSrc.get(p) === (p.currentSrc || p.src) && !forced.has(p)) continue; // 表示まで済んだ画像はそのまま
            failedAt.set(p, Date.now()); // 失敗した画像は、スクロールのたびに自動で再挑戦しない（API代の節約）。タップで再試行
            setBadge(p, '失敗：' + (e.message || e) + '（タップで再試行）', () => { setBadge(p, null); failedAt.delete(p); retryOne(p); });
          }
          if (/APIキー/.test(e.message)) toast(e.message);
        } finally {
          for (const p of runs) scanning.delete(p);
          scanning.delete(img);
          updateButton();
        }
      }
    } finally {
      scanBusy = false;
      updateButton();
    }
  }

  async function pump() {
    while (running < MAX_PAR && queue.length) {
      const img = queue.shift();
      queued.delete(img);
      if (scanning.has(img) || scanWait.some((x) => x.img === img)) continue; // 翻訳待ち・翻訳中
      running++;
      updateButton();
      (async () => {
        try {
          const r = await resolve(img);
          if (r.hit) finishHit(r);
          else if (pageActive() || forced.has(img)) requestScan(img, r);
          else { waiting.add(img); waitSrc.set(img, img.currentSrc || img.src); doneSrc.delete(img); } // ボタンを押すまで待つ
        } catch (e) {
          // ボタンを押す前（保存の表示だけ）の失敗は黙って待つ。押したときにもう一度試す
          if (!pageActive() && !forced.has(img) && !S.debug) { waiting.add(img); waitSrc.set(img, img.currentSrc || img.src); }
          else {
            failedAt.set(img, Date.now());
            setBadge(img, '失敗：' + (e.message || e) + '（タップで再試行）', () => { setBadge(img, null); failedAt.delete(img); retryOne(img); });
          }
        } finally {
          running--;
          updateButton();
          pump();
        }
      })();
    }
  }

  /* ---------------- 画像の監視 ---------------- */
  const io = new IntersectionObserver((ents) => {
    if (!isOn()) return;
    for (const e of ents) {
      if (!e.isIntersecting || !eligible(e.target)) continue;
      // 翻訳中でないとき（保存した訳を出すだけ）は、画面の近くの画像だけ読む。先の画像まで読み込むとサイトの表示が遅くなるため
      if (!pageActive() && rectOf(e.target).top > innerHeight * 1.5) continue;
      enqueue(e.target, pageForce && !forceDone.has(e.target));
    }
  }, { rootMargin: '0px 0px 2000px 0px' });

  const watched = new WeakSet();
  function watch(img) {
    if (watched.has(img)) return;
    watched.add(img);
    io.observe(img);
    img.addEventListener('load', () => {
      const ov = overlays.get(img);
      const src = img.currentSrc || img.src;
      if (doneSrc.has(img) && doneSrc.get(img) !== src) {
        // 同じ<img>に別の画像が入った（読み込み直し・使い回し）：前の訳を消して、境目の重複チェックからも外す
        if (ov) ov.querySelectorAll('.ezc-b, .ezc-c, .ezc-dbgl').forEach((n) => n.remove());
        allItems.delete(img); lastItems.delete(img); failedAt.delete(img);
      }
      if (isOn() && eligible(img)) { io.unobserve(img); io.observe(img); }
    });
  }
  // ---------- canvas に描かれた漫画（カカオページなど）----------
  // canvas の絵を写した見えない画像（写し）を canvas の上に置き、ふつうの画像と同じように訳す。
  // 訳の位置はもとの canvas に合わせる（rectOf）。canvas の絵が描き変わったら写しも作り直す。保存の名前は絵の中身から作るので、次に開いたときも保存済みの訳が出る
  const cvProxy = new Map(); // canvas → { img, fp, url, chg }
  let cvLayer = null;
  function cvLayerEl() {
    if (!cvLayer || !cvLayer.isConnected) {
      cvLayer = document.createElement('div');
      cvLayer.className = 'ezc-cvl';
      cvLayer.style.cssText = 'position:absolute!important;left:0!important;top:0!important;width:0!important;height:0!important;overflow:visible!important;pointer-events:none!important;z-index:-1!important;';
      (document.body || document.documentElement).appendChild(cvLayer);
    }
    return cvLayer;
  }
  const cvt = document.createElement('canvas'); cvt.width = cvt.height = 16;
  const cvg = cvt.getContext('2d', { willReadFrequently: true });
  // 絵の指紋（小さく縮めた色）。読めない（保護）ときは null、何も描かれていないときは ''
  function cvFinger(c) {
    try {
      if (!c.width || !c.height) return '';
      cvg.clearRect(0, 0, 16, 16);
      cvg.drawImage(c, 0, 0, c.width, c.height, 0, 0, 16, 16);
      const d = cvg.getImageData(0, 0, 16, 16).data;
      let mn = 255, mx = 0, h = 0x811c9dc5;
      for (let i = 0; i < d.length; i += 4) {
        const v = (d[i] + d[i + 1] + d[i + 2]) / 3;
        if (d[i + 3] > 0) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
        h = Math.imul(h ^ (((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4) | ((d[i + 3] >> 6) << 12)), 0x01000193) >>> 0;
      }
      if (mx - mn < 6) return ''; // 一色・透明：まだ描かれていない
      return c.width + 'x' + c.height + ':' + h.toString(36);
    } catch (e) { return null; }
  }
  function cvPlace(c, p) {
    const r = rectOf(c), lr = cvLayerEl().getBoundingClientRect(), st = p.img.style;
    const L = (r.left - lr.left) + 'px', T = (r.top - lr.top) + 'px', W = r.width + 'px', H = r.height + 'px';
    if (st.left !== L) st.left = L;
    if (st.top !== T) st.top = T;
    if (st.width !== W) st.width = W;
    if (st.height !== H) st.height = H;
  }
  function cvDrop(c) {
    const p = cvProxy.get(c); if (!p) return;
    cvProxy.delete(c);
    try { p.img.remove(); } catch (e) { /* もうない */ }
    if (p.url) setTimeout(() => URL.revokeObjectURL(p.url), 3000);
  }
  function cvSnap(c, p, fp) {
    p.fp = fp; p.busy = true;
    try {
      c.toBlob((b) => {
        p.busy = false;
        if (!b || !cvProxy.has(c) || cvFinger(c) !== fp) return; // 写している間に描き変わった：次の見回りで
        const old = p.url;
        p.url = URL.createObjectURL(b);
        p.img.src = p.url;
        if (old) setTimeout(() => URL.revokeObjectURL(old), 3000);
      }, 'image/png');
    } catch (e) { p.busy = false; p.bad = true; }
  }
  function cvRoots() { const out = [document]; try { for (const r of wtDeepRoots()) out.push(r); } catch (e) { /* なし */ } return out; }
  function cvTick() {
    if (!isOn() || illustMode() || document.hidden) {
      if (cvProxy.size && !isOn()) [...cvProxy.keys()].forEach(cvDrop);
      return;
    }
    const vh = innerHeight;
    for (const c of [...cvProxy.keys()]) if (!c.isConnected) cvDrop(c);
    let list = [];
    for (const r of cvRoots()) { try { list.push(...r.querySelectorAll('canvas')); } catch (e) { /* 消えた場所 */ } }
    for (const c of list) {
      if (c.closest && c.closest('.ezc-ov, .ezc-layer')) continue;
      const r = rectOf(c);
      const near = r.width >= 150 && r.height >= 100 && r.bottom > -vh * 2 && r.top < vh * 3;
      let p = cvProxy.get(c);
      if (!near) { if (p) cvDrop(c); continue; }
      if (c.width < S.minSize || c.height < S.minSize) continue;
      if (p && (p.bad || p.busy)) { cvPlace(c, p); continue; }
      const fp = cvFinger(c);
      if (fp === null) { if (p) p.bad = true; continue; } // 保護されていて読めない
      if (!fp) continue;
      if (!p) {
        const img = document.createElement('img');
        img.className = 'ezc-cvimg'; img.alt = ''; img.decoding = 'async'; img.setAttribute('aria-hidden', 'true');
        img.style.cssText = 'position:absolute;opacity:0;pointer-events:none;margin:0;padding:0;border:0;max-width:none;max-height:none;';
        p = { img, fp: '', url: '', chg: '' };
        cvProxy.set(c, p); cvOf.set(img, c);
        cvLayerEl().appendChild(img);
        cvPlace(c, p);
        watch(img);
        cvSnap(c, p, fp);
        continue;
      }
      cvPlace(c, p);
      if (fp !== p.fp) {
        // 描き変わった：前の訳はすぐ隠し、絵が落ち着いてから（次の見回りでも同じなら）写し直す
        const ov = overlays.get(p.img);
        if (ov) ov.querySelectorAll('.ezc-b, .ezc-c, .ezc-dbgl').forEach((n) => n.remove());
        if (p.chg === fp) { p.chg = ''; cvSnap(c, p, fp); } else p.chg = fp;
      } else p.chg = '';
    }
  }
  setInterval(cvTick, 700);
  addEventListener('scroll', () => { if (cvProxy.size) cvProxy.forEach((p, c) => { if (c.isConnected) cvPlace(c, p); }); }, { passive: true, capture: true });
  setTimeout(cvTick, 400);

  allImgs().forEach(watch);
  // シャドウDOM・iframeの中に増えた画像は下の監視では気づけないので、ときどき見に行く
  // 奥（iframe・シャドウDOM）が無いページでは、たまにだけ見る。画面が裏にあるときは見ない
  let deepTick = 0;
  setInterval(() => {
    if (!isOn() || document.hidden) return;
    deepTick++;
    if (!deepCache.roots.length && deepTick % 6) return;
    allImgs().forEach(watch);
  }, 3000);
  new MutationObserver((muts) => {
    for (const m of muts) {
      m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'IMG') watch(n);
        else if (n.querySelectorAll) n.querySelectorAll('img').forEach(watch);
      });
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  // 確認モード：画面に見えている漫画が <img> か canvas かを知らせる（canvas だと読めない）
  function diagnose() {
    const vh = innerHeight;
    const vis = (e) => { const r = rectOf(e); return r.bottom > 0 && r.top < vh && r.width > 150 && r.height > 100; };
    const roots = [document, ...wtDeepRoots()];
    const all = (sel) => roots.flatMap((r) => { try { return [...r.querySelectorAll(sel)]; } catch (e) { return []; } });
    const imgs = allImgs().filter(vis);
    const deep = imgs.filter((i) => i.ownerDocument !== document || i.getRootNode() !== document).length;
    const ok = imgs.filter((i) => eligible(i)).length;
    const cvEls = all('canvas').filter(vis), cvs = cvEls.length;
    // canvas の絵を読み出せるか（ページの canvas はさわらず、写しを作って確かめる）
    const cvInfo = cvEls.slice(0, 4).map((c) => {
      const sz = `${c.width}×${c.height}`;
      try {
        if (!c.width || !c.height) return sz + ' 空';
        const t = document.createElement('canvas'); t.width = 24; t.height = 24;
        const g = t.getContext('2d', { willReadFrequently: true });
        g.drawImage(c, 0, 0, c.width, c.height, 0, 0, 24, 24);
        const d = g.getImageData(0, 0, 24, 24).data;
        let mn = 255, mx = 0, op = 0;
        for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; if (d[i + 3] > 0) op++; mn = Math.min(mn, v / 3); mx = Math.max(mx, v / 3); }
        return sz + (!op ? ' 読める（透明）' : mx - mn < 8 ? ' 読める（一色）' : ' 読める（絵あり）');
      } catch (e) { return sz + (e && e.name === 'SecurityError' ? ' 読めない（保護）' : ' 読めない（' + ((e && e.name) || 'エラー') + '）'); }
    });
    const bgs = all('div,section,figure').filter((e) => vis(e) && /url\(/.test(getComputedStyle(e).backgroundImage)).length;
    let ng = 0; for (const f of all('iframe')) { try { if (!f.contentDocument) ng++; } catch (e) { ng++; } }
    toast(`確認：画像${imgs.length}枚（対象${ok}${deep ? '・奥' + deep : ''}）／canvas ${cvs}／背景画像 ${bgs}${ng ? '／読めないiframe ' + ng : ''}`);
    if (cvInfo.length) setTimeout(() => toast('canvas：' + cvInfo.join('／')), 2800);
    setTimeout(() => toast(saveSummary()), cvInfo.length ? 6500 : 2800);
  }

  // 保存の状態：全部で何枚分あるか・この話で何枚保存されているか・今回保存した枚数・失敗
  function saveSummary() {
    let all = 0, here = 0;
    try { all = getIdx().length; } catch (e) { /* 数えられない */ }
    try { here = Object.keys((store.get(pageKey(), null) || {}).idx || {}).length; } catch (e) { /* 数えられない */ }
    return `保存：全部で${all}枚分／この話${here}枚／今回の新規${store.saved}枚${store.noKey ? `（保存できない画像${store.noKey}枚）` : ''}${store.fails ? `／保存失敗${store.fails}回（${store.lastErr}）` : ''}`;
  }
  function translateVisibleNow() {
    const vh = innerHeight, reach = pageActive() ? 2 : 1.5;
    allImgs().forEach((img) => {
      const r = rectOf(img);
      if (r.bottom > 0 && r.top < vh * reach && eligible(img)) enqueue(img);
    });
  }
  // 翻訳中でないときは、スクロールで近づいた画像の保存した訳を、その都度出す
  let nearTimer = 0;
  addEventListener('scroll', () => {
    if (!isOn() || pageActive()) return;
    clearTimeout(nearTimer);
    nearTimer = setTimeout(translateVisibleNow, 250);
  }, { passive: true });

  /* ---------------- ボタン・設定画面 ---------------- */
  const illustMode = () => !GM_getValue(wtKey(), false) && illustOn(); // 小説モードで挿絵だけ訳す
  const isOn = () => !!GM_getValue(wtKey(), false) || illustMode(); // WTモードのサイト（または小説の挿絵）
  // 翻訳（API）は、そのページでWTボタンを押してから。保存してある訳は押さなくても表示する
  let activePage = '';
  // 話の見分け：URLのパス＋話を表す項目だけ（NAVERは ?titleId=…&no=… で話が変わる。読む位置などの項目は無視）
  const PID_Q = /^(no|titleid|ep|episode|episodeid|episode_id|chapter|chapterid|seq|vol|volume|id|bookid|book_id|productid|product_id)$/i;
  const pid = () => { const q = [...new URLSearchParams(location.search)].filter(([k]) => PID_Q.test(k)).map(([k, v]) => k + '=' + v).join('&'); return location.host + location.pathname + (q ? '?' + q : ''); };
  const pageActive = () => activePage === pid();
  const waiting = new Set(); // 保存がなくて、ボタン待ちの画像
  const waitSrc = new WeakMap(); // ボタン待ちになったときの画像のURL（同じなら、スクロールのたびに調べ直さない）
  // 一時停止：再開（同じページでもう一度押す）まで待つ。別の話に移ったら待つのをやめる
  async function waitResume(myPid) {
    while (!pageActive()) {
      if (pid() !== myPid) throw new Error('止めました');
      await sleep(400);
    }
  }
  let origPage = ''; // 原文に戻したページ
  let syncPid = '';
  const showOrig = (v) => { origPage = v ? pid() : ''; document.documentElement.classList.toggle('ezc-off', !!v); };
  // 訳し直し・再試行など、手で頼んだ翻訳も「翻訳中」として扱う（ボタンが回り、押せば一時停止できる）
  function activate() { showOrig(false); activePage = pid(); }
  // 失敗した画像だけやり直す（ページ全体の翻訳はオンにしない）
  function retryOne(img) { showOrig(false); if (!pageActive()) { forceHold = false; redoing = true; } enqueue(img, true); }
  let redoing = false, forceHold = false; // 訳し直し中（ページ全体の翻訳はオンにしない）／止めたら訳し直しも一時停止
  const forceRun = (img) => forced.has(img) && !forceHold;
  function togglePage() {
    try { navigator.vibrate && navigator.vibrate(12); } catch (e) { /* 振動なし */ }
    // 翻訳中に押したら：止めて原文に戻す（小説の「原」と同じ）
    if (pageActive() || (redoing && !forceHold)) { activePage = ''; pageForce = false; redoing = false; forceHold = true; showOrig(true); toast('原文に戻した'); updateButton(); return; }
    forceHold = false;
    if (!keyOf()) { openPanel(); toast('先にGeminiのAPIキーを入れてね'); return; }
    showOrig(false);
    activePage = pid();
    toast('このページを翻訳する');
    const list = [...waiting].filter((img) => img.isConnected); waiting.clear();
    list.forEach((img) => enqueue(img));
    translateVisibleNow();
    updateButton();
  }
  function setOn() {
    // モードが変わったとき：翻訳は止めて、保存してある訳だけ表示（翻訳はボタン／小説の「訳」を押してから）
    origPage = ''; activePage = ''; waiting.clear(); redoing = false; pageForce = false;
    const on = isOn();
    document.documentElement.classList.toggle('ezc-off', !on);
    if (on) translateVisibleNow();
    updateButton();
  }
  // 小説モードの挿絵：小説の「訳」で翻訳開始、「原」で原文に戻す
  function illust(v) {
    if (!illustMode()) return;
    if (v) {
      if (!keyOf()) return;
      forceHold = false;
      if (origPage) showOrig(false);
      activate();
      const list = [...waiting].filter((img) => img.isConnected); waiting.clear();
      list.forEach((img) => enqueue(img));
      translateVisibleNow();
    } else {
      if (!pageActive() && !redoing) return;
      activePage = ''; pageForce = false; redoing = false; forceHold = true; showOrig(true);
    }
    updateButton();
  }

  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = trHTML(`
<style>
  :host{all:initial}
  *{box-sizing:border-box;font-family:system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif}
  .fab{position:fixed;width:54px;height:54px;border-radius:50%;border:2px solid #2b2d42;background:#fff;color:#2b2d42;
    font-weight:800;font-size:17px;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,.28);
    touch-action:none;user-select:none;-webkit-user-select:none;opacity:.9}
  .fab.on{background:#2b2d42;color:#fff}
  .fab.busy::before{content:"";position:absolute;inset:-5px;border-radius:50%;border:3px solid rgba(84,101,232,.18);border-top-color:#5465e8;animation:ezc-spin .8s linear infinite}
  @keyframes ezc-spin{to{transform:rotate(360deg)}}
  .fab .n{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;border-radius:9px;background:#ef476f;color:#fff;font-size:11px;
    line-height:18px;text-align:center;padding:0 4px}
  .fab .n[hidden]{display:none}
  .sheet{position:fixed;left:0;right:0;bottom:0;max-height:88vh;overflow:auto;background:#fff;color:#1c1c24;border-radius:16px 16px 0 0;
    padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -6px 24px rgba(0,0,0,.25);font-size:14px}
  .sheet[hidden]{display:none}
  h2{margin:0 0 12px;font-size:16px}
  h3{margin:20px 0 4px;font-size:14px;border-top:1px solid #c9cbd6;padding-top:14px}
  label{display:block;margin:12px 0 4px;font-weight:600;font-size:13px}
  input[type=text],input[type=password],input[type=number],select,textarea{width:100%;padding:9px 10px;border:1px solid #c9cbd6;border-radius:8px;font-size:14px;background:#fff;color:inherit}
  textarea{min-height:72px;resize:vertical}
  .row{display:flex;gap:8px;align-items:center;margin-top:12px}
  .row label{margin:0;font-weight:500}
  .hint{color:#6b6e7f;font-size:12px;margin-top:3px}
  .btns{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap}
  button{padding:10px 14px;border-radius:8px;border:1px solid #2b2d42;background:#fff;color:#2b2d42;font-weight:700;font-size:14px}
  button.pri{background:#2b2d42;color:#fff}
  .toast{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 12px);transform:translateX(-50%);background:rgba(24,28,40,.78);color:#fff;
    padding:7px 13px;border-radius:999px;font-size:12px;font-weight:500;max-width:80vw;width:max-content;box-shadow:0 4px 14px rgba(0,0,0,.18);
    backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);pointer-events:none}
  .toast[hidden]{display:none}
  @media (prefers-color-scheme: dark){
    .sheet{background:#1e1f26;color:#ececf1}
    input[type=text],input[type=password],input[type=number],select,textarea{background:#2a2b33;border-color:#444756}
    button{background:#2a2b33;color:#ececf1;border-color:#6b6e7f}
    button.pri{background:#ececf1;color:#1e1f26}
    .hint{color:#9a9db0}
  }
</style>
<div class="fab" id="fab" role="button" aria-label="吹き出し翻訳（WT）">WT<span class="n" id="n" hidden></span></div>
<div class="sheet" id="sheet" hidden>
  <h2>まんが吹き出し翻訳</h2>
  <label for="k">Gemini APIキー（空欄なら小説翻訳の設定のキーを使う）</label>
  <input type="password" id="k" autocomplete="off">
  <label for="m">モデル（混雑時は左から順に切り替え）</label>
  <input type="text" id="m">
  <label for="t">訳す言語</label>
  <input type="text" id="t">
  <label for="v">縦書き</label>
  <select id="v"><option value="auto">縦長の吹き出しは縦書き</option><option value="off">常に横書き</option></select>
  <label for="ts">文字の大きさ：<span id="tsv"></span>%</label>
  <input type="range" id="ts" min="70" max="130" step="5" style="width:100%">
  <label for="am2">絵の上の文字の隠し方</label>
  <select id="am2"><option value="erase">文字の形だけ消す（絵が残る）</option><option value="label">白い札で隠す（読みやすい）</option></select>
  <label for="fnt">セリフの文字</label>
  <select id="fnt"><option value="manga">漫画風（かなは明朝・漢字はゴシック）</option><option value="gothic">ゴシック（原文に近い）</option><option value="maru">丸ゴシック（やわらかい）</option></select>
  <div class="row"><input type="checkbox" id="sfx"><label for="sfx">効果音も訳す</label></div>
  <label for="g">全作品共通の固定訳（1行に1つ）</label>
  <textarea id="g" placeholder="김독자 = キム・ドクチャ&#10;유중혁 = ユ・ジュンヒョク"></textarea>
  <label for="par">同時に送る数（多いほど速い。無料枠だと回数制限に当たりやすい）</label>
  <input type="number" id="par" min="1" max="6">
  <label for="min">無視する小さい画像（px未満）</label>
  <input type="number" id="min" min="50" step="10">
  <div class="row"><input type="checkbox" id="dbg"><label for="dbg">確認モード（読んだ画像をピンクの点線、見つけた文字を青枠で表示）</label></div>
  <h3 id="wn">この作品</h3>
  <label for="memo">翻訳メモ（人物の訳名・性別・一人称・口調、用語。作品ごと）</label>
  <textarea id="memo" style="min-height:120px" placeholder="김독자=キム・ドクチャ｜男｜나=俺／저=僕｜ぶっきらぼう"></textarea>
  <div class="row"><input type="checkbox" id="am"><label for="am">訳した内容からメモを自動で更新</label></div>
  <div class="hint" id="memost"></div>
  <label for="story">これまでのあらすじ（自動。直してもOK）</label>
  <textarea id="story" style="min-height:90px"></textarea>
  <div class="btns"><button id="memoNow">今すぐメモを更新</button></div>
  <div class="btns">
    <button id="wex">この作品を書き出す</button>
    <button id="wclr">この作品の記録を消す</button>
  </div>
  <h3>訳の記録・バックアップ（全作品）</h3>
  <label for="gt">クラウドに自動バックアップ（GitHubのトークン。空欄なら小説翻訳の設定のトークンを使う）</label>
  <input type="password" id="gt" autocomplete="off" placeholder="github_pat_… / ghp_…">
  <div class="row"><input type="checkbox" id="ab"><label for="ab">訳が増えたら自動でクラウドに保存</label></div>
  <div class="btns">
    <button id="cs">クラウドに保存</button>
    <button id="cl">クラウドから戻す</button>
    <button id="ex">ファイルに書き出す</button>
    <button id="im">ファイルを読み込む</button>
    <input type="file" id="imf" accept=".json,application/json" hidden>
  </div>
  <div class="hint">ボタンのタップ＝このサイトで翻訳ON/OFF、ドラッグ＝移動。設定は⚙ボタン。訳をタップすると原文が見える。</div>
  <div class="btns">
    <button class="pri" id="save">保存</button>
    <button id="redo">この画面を訳し直す</button>
    <button id="redoAll">この話を全部訳し直す</button>
    <button id="pclr">この話の保存した訳を消す</button>
    <button id="clr">保存した訳を全部消す</button>
    <button id="close">閉じる</button>
  </div>
</div>
<div class="toast" id="toast" hidden></div>`);
  document.documentElement.appendChild(host);
  host.style.display = 'none'; // 漫画の画像が見つかるまでは出さない
  let wtWant = false, wtPlaced = false;
  wtApi = {
    // 漫画のページ：大きな画像が画面の半分以上をうめている。一度そうなったら同じページの間はWTのまま（スクロールでちらつかない）
    hasImages: () => {
      const id = location.host + location.pathname;
      if (wtSeenPage === id) return true;
      const vh = innerHeight, vw = innerWidth;
      let area = 0;
      for (const img of allImgs()) {
        if (!eligible(img)) continue;
        const r = rectOf(img);
        const h = Math.max(0, Math.min(vh, r.bottom) - Math.max(0, r.top)), w = Math.max(0, Math.min(vw, r.right) - Math.max(0, r.left));
        area += h * w;
      }
      if (area >= vw * vh * 0.5) { wtSeenPage = id; return true; }
      return false;
    },
    // ⚙の横に置き終わるまでは出さない（開いた瞬間に右下の初期位置に一瞬出て、ボタンがばらばらに見えるため）
    show: (v) => {
      wtWant = !!v;
      if (!v) { host.style.display = 'none'; return; }
      if (!wtPlaced) { try { const r = ui.mainRect(); if (r && r.width) wtApi.placeAt(r); } catch (e) { /* あとで置く */ } }
      if (wtPlaced) host.style.display = '';
      else setTimeout(() => { if (wtWant && !wtPlaced) host.style.display = ''; }, 1500); // 置けないとき（小説のボタンがない）は初期位置に出す
    },
    setOn: () => setOn(),
    illust: (v) => illust(v),
    // この話（このページ）の画像の保存した訳を消す。ほかの話・作品の訳は残す
    clearPage: () => {
      const keys = new Set();
      for (const k of [pageKey(), oldPageKey()]) {
        const p = store.get(k, null);
        if (p && p.idx) Object.values(p.idx).forEach((e) => { if (e && e.key) keys.add(e.key); });
        del(k);
      }
      allImgs().forEach((img) => { const k = imgKeyMap.get(img); if (k) keys.add(k); });
      for (const k of keys) { del('ezc_c:' + k); del('ezc_e:' + k); del('ezc_t:' + k); }
      setIdx(getIdx().filter((k) => !keys.has(k)), true);
      return keys.size;
    },
    // 画面に出ている挿絵のうち、まだ訳を表示していない（または訳している最中の）枚数
    visibleIllustKey: () => { const vh = innerHeight; return allImgs().filter((i) => { const r = rectOf(i); return r.bottom > 0 && r.top < vh && eligible(i); }).map((i) => imgIndex(i) + ':' + hash(String(i.currentSrc || i.src))).join(','); }, // アドレス全体で見分ける（末尾だけだと同じになることがある）
    // 画面に出ている挿絵のうち、訳を表示しているもの
    illustShownNow: () => { if (document.documentElement.classList.contains('ezc-off')) return 0; const vh = innerHeight; return allImgs().filter((i) => { const r = rectOf(i); return r.bottom > 0 && r.top < vh && (lastItems.get(i) || []).length; }).length; },
    illustPending: () => { const vh = innerHeight; return allImgs().filter((i) => { const r = rectOf(i); return r.bottom > 0 && r.top < vh && eligible(i) && doneSrc.get(i) !== (i.currentSrc || i.src); }).length; },
    illustFor: (img) => illustBlock(img),
    visibleIllust: () => { const vh = innerHeight; return allImgs().filter((i) => { const r = rectOf(i); return r.bottom > 0 && r.top < vh && eligible(i); }).length; },
    // 診断用：挿絵が訳されないときの手がかり
    diag: () => {
      const vh = innerHeight;
      const imgs = allImgs(), deep = imgs.filter((i) => i.ownerDocument !== document || i.getRootNode() !== document).length;
      const vis = imgs.filter((i) => { const r = rectOf(i); return r.bottom > 0 && r.top < vh && r.width > 0; });
      const sized = vis.filter((i) => { const r = i.getBoundingClientRect(); return r.width >= 150 && r.height >= 100; });
      const inLink = sized.filter((i) => i.closest('a')).length;
      return [
        `挿絵: ${illustMode() ? '小説モードで動作中' : isOn() ? 'WTモード' : '止まっている'}／小説の状態: ${novelOn ? '訳' : '原文'}／翻訳中: ${pageActive() ? 'はい' : 'いいえ'}`,
        `挿絵の画像: 全部${imgs.length}枚（奥${deep}）・画面内${vis.length}・大きさOK ${sized.length}（リンクの中${inLink}）・対象${vis.filter((i) => eligible(i)).length}`,
        `挿絵のキー: ${keyOf() ? 'Geminiあり' : 'Geminiなし（訳せません）'}`,
        saveSummary(),
      ];
    },
    // 別の話に移ったら、原文表示を解除（保存してある訳はまた最初から出す）
    sync: () => {
      if (syncPid !== pid()) { syncPid = pid(); pageForce = false; updateButton(); } // 別の話に移ったら「全部訳し直す」は終わり。ボタンの見た目も戻す
      if (origPage && origPage !== pid()) { showOrig(false); if (isOn()) translateVisibleNow(); }
    },
    // 設定画面（小説と同じ画面のWTタブ）との受け渡し：元の設定欄に値を入れて、元の処理をそのまま使う
    load: () => {
      fillPanel();
      const o = {};
      ['k', 'm', 't', 'v', 'ts', 'am2', 'fnt', 'g', 'par', 'min', 'memo', 'story', 'gt'].forEach((k) => { o[k] = $(k).value; });
      ['sfx', 'dbg', 'am', 'ab'].forEach((k) => { o[k] = $(k).checked; });
      o.wn = $('wn').textContent; o.memost = $('memost').textContent;
      return o;
    },
    put: (o) => {
      ['k', 'm', 't', 'v', 'ts', 'am2', 'fnt', 'g', 'par', 'min', 'memo', 'story', 'gt'].forEach((k) => { if (o[k] != null) $(k).value = o[k]; });
      ['sfx', 'dbg', 'am', 'ab'].forEach((k) => { if (o[k] != null) $(k).checked = !!o[k]; });
    },
    save: (o) => { wtApi.put(o); $('save').onclick(); },
    act: (name, o) => { wtApi.put(o); const b = $(name); if (b && b.onclick) b.onclick(); },
    preview: (v) => { $('ts').value = v; $('ts').oninput(); },
    importText: (t) => importData(t),
    // 小説のボタンの「訳」の位置に重ねる
    // ⚙と同じ基準（画面の左上から）で置く。右下基準だと、スマホのアドレスバーの出し入れで画面の高さが変わったときにずれるため
    placeAt: (r) => {
      wtPlaced = true; if (wtWant) host.style.display = '';
      fab.style.right = 'auto'; fab.style.bottom = 'auto'; fab.style.left = Math.round(r.left) + 'px'; fab.style.top = Math.round(r.top) + 'px';
      // 縮めて見ているページでは、小説のボタンと同じ大きさにする
      let k = 1; try { k = ui.uiScale(); } catch (e) { k = 1; }
      const sc = k > 1.05 ? String(k) : '';
      if (fab.style.scale !== sc) { fab.style.scale = sc; fab.style.transformOrigin = '0 0'; const t = $('toast'); if (t) { t.style.scale = sc; t.style.transformOrigin = 'top center'; } }
    },
  };

  const $ = (id) => root.getElementById(id);
  const fab = $('fab');

  let toastTimer;
  // いつもの動き（翻訳開始・原文に戻す・保存から表示など）はボタンの見た目で分かるので出さない。確認モードのときだけ出す
  const QUIET = /^(このページを翻訳する|原文に戻した|保存した$|翻訳メモを更新(中…|した)|保存から\d+枚表示)/;
  function toast(msg) {
    if (QUIET.test(String(msg)) && !S.debug) return;
    if (ui.isOpen()) return ui.toast(String(msg), 3000); // 設定画面を開いている間はWTの表示が隠れるので、設定画面側に出す
    const t = $('toast');
    msg = trUI(String(msg)); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  function updateButton() {
    fab.classList.toggle('on', pageActive());
    const n = queue.length + running + scanWait.length + (scanBusy ? 1 : 0);
    if (!n) redoing = false;
    // 小説モードの挿絵：小説の「訳/原」ボタンを回す
    if (illustMode()) { try { ui.setIllustBusy(n > 0 && (pageActive() || redoing)); } catch (e) { /* ボタンなし */ } }
    fab.classList.toggle('busy', n > 0 && (pageActive() || (redoing && !forceHold))); // 翻訳中はボタンのまわりがくるくる回る
    $('n').hidden = n === 0 || !S.debug; // 残りの枚数は確認モードのときだけ
    $('n').textContent = n;
  }
  function applyPos() {
    fab.style.right = S.pos.right + 'px';
    fab.style.bottom = S.pos.bottom + 'px';
  }
  applyPos();

  function openPanel() { ui.openSettings('wt'); } // 設定は小説と同じ画面（WTタブ）に出す
  function fillPanel() {
    $('k').value = S.apiKey; $('m').value = S.models; $('t').value = S.target;
    $('ts').value = S.textScale || 100; $('tsv').textContent = $('ts').value;
    $('fnt').value = S.font; $('am2').value = S.artMode || 'erase'; $('v').value = S.vertical; $('sfx').checked = S.sfx; $('g').value = S.glossary; $('min').value = S.minSize; $('par').value = S.parallel || 3; $('dbg').checked = S.debug;
    $('gt').value = S.gistToken; $('ab').checked = S.autoBackup;
    const w = getWork();
    const eps = Object.keys(w.eps || {}).length;
    $('wn').textContent = `この作品：${w.name}${eps ? `（${eps}話ぶん記録）` : ''}`;
    $('memo').value = w.memo || ''; $('am').checked = S.autoMemo; $('story').value = w.story || '';
    const pend = pendingMemoLines();
    $('memost').textContent = (w.memoAt ? `最終更新：${new Date(w.memoAt).toLocaleString()}` : 'まだ一度も更新されていない')
      + `／未反映のセリフ：${pend}行` + (w.memoErr ? `／前回の失敗：${w.memoErr}` : '');
  }
  $('save').onclick = () => {
    S.apiKey = $('k').value.trim();
    S.models = $('m').value.trim() || DEFAULTS.models;
    S.target = $('t').value.trim() || '日本語';
    S.textScale = +$('ts').value || 100;
    overlays.forEach((ov) => { ov.dataset.fitted = '0'; fitAll(ov); });
    const artChanged = (S.artMode || 'erase') !== $('am2').value;
    S.artMode = $('am2').value;
    if (artChanged) overlays.forEach((ov, img) => { doneSrc.delete(img); enqueue(img); });
    const fontChanged = S.font !== $('fnt').value;
    S.font = $('fnt').value;
    if (fontChanged) overlays.forEach((ov, img) => { doneSrc.delete(img); enqueue(img); });
    S.vertical = $('v').value; S.sfx = $('sfx').checked; S.glossary = $('g').value;
    S.minSize = Math.max(50, parseInt($('min').value, 10) || DEFAULTS.minSize);
    S.parallel = Math.min(6, Math.max(1, parseInt($('par').value, 10) || 3));
    const dbgChanged = S.debug !== $('dbg').checked;
    S.debug = $('dbg').checked;
    // 表示だけ変えるときは保存済みの訳から描き直す（API代なし）
    if (dbgChanged) overlays.forEach((ov, img) => { doneSrc.delete(img); enqueue(img); });
    if (S.debug) setTimeout(diagnose, 600);
    S.gistToken = $('gt').value.trim(); S.autoBackup = $('ab').checked; S.autoMemo = $('am').checked;
    saveS();
    const w = getWork();
    if ((w.memo || '') !== $('memo').value.trim() || (w.story || '') !== $('story').value.trim()) { w.memo = $('memo').value.trim(); w.story = $('story').value.trim(); putWork(w); }
    $('sheet').hidden = true;
    toast('保存した');
    if (isOn()) translateVisibleNow();
  };
  $('close').onclick = () => ($('sheet').hidden = true);
  // 動かしている間もその場で大きさを確認できる
  $('ts').oninput = () => { $('tsv').textContent = $('ts').value; S.textScale = +$('ts').value; overlays.forEach((ov) => { ov.dataset.fitted = '0'; fitAll(ov); }); };
  $('pclr').onclick = () => {
    if (!confirm('この話の画像（挿絵）の保存した訳を消す？（ほかの話・クラウドのバックアップは残る）')) return;
    const n = wtApi.clearPage();
    toast(`この話の保存した訳を消した（${n}枚分）。ページを読み直します`);
    setTimeout(() => location.reload(), 900);
  };
  $('clr').onclick = () => {
    if (!confirm('全作品の保存した訳を全部消す？（クラウドのバックアップは残る）')) return;
    cacheClear(); toast('保存した訳を全部消した。ページを読み直します');
    // 画面に出ている訳や、覚えている訳が残らないように読み直す
    setTimeout(() => location.reload(), 900);
  };
  const saveGist = () => { S.gistToken = $('gt').value.trim(); S.autoBackup = $('ab').checked; saveS(); };
  $('cs').onclick = () => { saveGist(); backupNow(true); };
  $('cl').onclick = () => { saveGist(); restoreFromCloud(); };
  $('ex').onclick = () => exportData();
  $('wex').onclick = () => exportData(wkh());
  $('memoNow').onclick = () => {
    const w = getWork(); // 手で書き換えた内容を先に保存してから
    if ((w.memo || '') !== $('memo').value.trim() || (w.story || '') !== $('story').value.trim()) { w.memo = $('memo').value.trim(); w.story = $('story').value.trim(); putWork(w); }
    updateMemo(true);
  };
  $('wclr').onclick = () => {
    if (!confirm(`「${getWork().name}」の訳・話の記録・メモを消す？`)) return;
    toast(`この作品の記録を消した（${workClear(wkh())}件）`);
  };
  $('im').onclick = () => $('imf').click();
  $('imf').onchange = async () => {
    const f = $('imf').files[0];
    if (f) importData(await f.text());
    $('imf').value = '';
  };
  $('redoAll').onclick = () => {
    const imgs = allImgs().filter((img) => eligible(img));
    if (!confirm(`この話の画像を全部訳し直す？（今読み込まれている${imgs.length}枚＋この後読み込まれる分。API代がかかる）`)) return;
    $('sheet').hidden = true;
    showOrig(false); forceHold = false; redoing = true; pageForce = true;
    imgs.forEach((img) => { if (!forceDone.has(img)) enqueue(img, true); });
  };
  $('redo').onclick = () => {
    $('sheet').hidden = true;
    showOrig(false); forceHold = false; redoing = true;
    const vh = innerHeight;
    allImgs().forEach((img) => {
      const r = rectOf(img);
      if (r.bottom > 0 && r.top < vh && eligible(img)) enqueue(img, true);
    });
  };

  // タップ / 長押し / ドラッグ
  let pd = null, lpTimer = null;
  fab.addEventListener('pointerdown', (e) => {
    fab.setPointerCapture(e.pointerId);
    pd = { x: e.clientX, y: e.clientY, r: S.pos.right, b: S.pos.bottom, moved: false, long: false };
    ui.dockDrag.start();
    lpTimer = setTimeout(() => { if (pd && !pd.moved) pd.long = true; }, 550); // 長押しは何もしない（設定は⚙ボタン）
  });
  fab.addEventListener('pointermove', (e) => {
    if (!pd) return;
    const dx = e.clientX - pd.x, dy = e.clientY - pd.y;
    if (!pd.moved && Math.hypot(dx, dy) > 10) { pd.moved = true; clearTimeout(lpTimer); }
    if (pd.moved) ui.dockDrag.move(dx, dy); // ⚙と一緒に動く（位置は小説のボタンと共通）
  });
  fab.addEventListener('pointerup', () => {
    clearTimeout(lpTimer);
    if (!pd) return;
    if (pd.moved) ui.dockDrag.end();
    else if (!pd.long) togglePage();
    pd = null;
  });
  fab.addEventListener('pointercancel', () => { clearTimeout(lpTimer); pd = null; });

  document.documentElement.classList.toggle('ezc-off', !isOn());
  updateButton();
  if (isOn()) translateVisibleNow();
  if (S.debug) setTimeout(diagnose, 3000);
  }
  if (GM_getValue(wtKey(), false)) startWT(false);
})();
