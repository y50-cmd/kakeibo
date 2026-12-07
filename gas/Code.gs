/**
 * 家計簿アプリ用 Googleドライブ自動バックアップ（Google Apps Script）
 *
 * - あなたのGoogleドライブに「家計簿バックアップ」フォルダを作り、そこに保存します。
 *   kakeibo-latest.json …… 最新のデータ（毎回上書き）
 *   kakeibo-YYYY-MM-DD.json … 日ごとの控え（直近60日分を残す）
 * - 最初にアプリから届いた「キー」を記憶し、以後そのキーを持つアプリからしか読み書きできません。
 *   キーはアプリの中にだけあり、このコードには書かれていません。
 */
const FOLDER_NAME = '家計簿バックアップ';
const KEEP_DAYS = 60;

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    if (!req.key || String(req.key).length < 20) return out_({ ok: false, error: 'badkey' });
    const props = PropertiesService.getScriptProperties();
    let key = props.getProperty('KEY');
    if (!key) { props.setProperty('KEY', req.key); key = req.key; }   // 最初の1回だけキーを登録
    if (req.key !== key) return out_({ ok: false, error: 'auth' });

    const folder = folder_();
    if (req.action === 'ping') return out_({ ok: true });
    if (req.action === 'save') {
      const text = JSON.stringify(req.data);
      write_(folder, 'kakeibo-latest.json', text);
      const tz = Session.getScriptTimeZone() || 'Asia/Tokyo';
      write_(folder, 'kakeibo-' + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd') + '.json', text);
      cleanup_(folder);
      return out_({ ok: true, savedAt: Date.now() });
    }
    if (req.action === 'load') {
      const it = folder.getFilesByName('kakeibo-latest.json');
      if (!it.hasNext()) return out_({ ok: false, error: 'nodata' });
      return out_({ ok: true, data: JSON.parse(it.next().getBlob().getDataAsString('UTF-8')) });
    }
    return out_({ ok: false, error: 'action' });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

function doGet() { return out_({ ok: true, app: 'kakeibo-backup' }); }

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function folder_() {
  const it = DriveApp.getFoldersByName(FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
}

function write_(folder, name, text) {
  const it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(text);
  else folder.createFile(name, text, 'application/json');
}

function cleanup_(folder) {
  const limit = Date.now() - KEEP_DAYS * 864e5;
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (/^kakeibo-\d{4}-\d{2}-\d{2}\.json$/.test(f.getName()) && f.getLastUpdated().getTime() < limit) f.setTrashed(true);
  }
}

/** 初回の承認用：エディタでこの関数を1回実行すると、ドライブへのアクセス許可の画面が出ます */
function setup() { folder_(); Logger.log('OK: フォルダ「' + FOLDER_NAME + '」を用意しました'); }
